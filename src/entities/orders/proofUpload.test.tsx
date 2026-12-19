import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProofUploadCancelledError, ProofUploadInterruptedError } from "../../shared/lib/proofUploadErrors";
import { cancelProofUpload, CHUNK_RETRY_DELAYS_MS, uploadProofOnce, useProofUploadProgress } from "./proofUpload";

const apiMock = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock("../../shared/api/api", () => ({ api: apiMock, LONG_REQUEST_TIMEOUT_MS: 120000 }));
vi.mock("../../shared/lib/compressProofImage", () => ({ compressProofImage: async (file: File) => file }));

const MB = 1024 * 1024;
const video = (size: number) => new File([new Uint8Array(size)], "yetkazish.mp4", { type: "video/mp4" });
const noResponse = () => Object.assign(new Error("Network Error"), { isAxiosError: true, code: "ERR_NETWORK" });
const http = (status: number) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status } });
const chunkUrls = (...indexes: number[]) => indexes.map((index) => `files/uploads/s1/chunks/${index}`);

/** Soxta server: kelgan bo'laklarni eslab qoladi; `fail` xato qaytarsa so'rov yiqiladi. */
const server = (size: number, fail: (url: string, call: number) => unknown = () => undefined) => {
  const sessions: Map<number, number>[] = [];
  const calls: string[] = [];
  const answer = async (url: string, body?: FormData) => {
    calls.push(url);
    const error = fail(url, calls.length);
    if (error) throw error;
    if (url === "files/upload") return { data: { data: { key: "proof/kichik.mp4" } } };
    if (url === "files/uploads") {
      sessions.push(new Map());
      return {
        data: { data: { upload_id: `s${sessions.length}`, chunk_size: MB, total_chunks: Math.ceil(size / MB) } },
      };
    }
    const [, , id, action, index] = url.split("/");
    const chunks = sessions[Number(id.slice(1)) - 1];
    if (action === "chunks") {
      chunks.set(Number(index), (body!.get("chunk") as File).size);
      return { data: { data: { index: Number(index) } } };
    }
    if (action === "complete") return { data: { data: { key: "proof/katta.mp4" } } };
    return { data: { data: { received: [...chunks.keys()], key: null } } };
  };
  apiMock.post.mockImplementation(answer);
  apiMock.get.mockImplementation((url: string) => answer(url));
  return { calls, sessions };
};

describe("uploadProofOnce", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiMock.post.mockReset();
    apiMock.get.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("kichik fayl — bitta so'rov; qayta chaqirilsa yuklanmaydi", async () => {
    const { calls } = server(MB);
    const file = video(MB);
    expect(await uploadProofOnce(file)).toBe("proof/kichik.mp4");
    expect(await uploadProofOnce(file)).toBe("proof/kichik.mp4");
    expect(calls).toEqual(["files/upload"]);
  });

  it("⭐ katta video bo'laklab ketadi, foiz 100 da tugaydi", async () => {
    const file = video(2.5 * MB);
    const { calls, sessions } = server(file.size);
    const { result } = renderHook(() => useProofUploadProgress(file));
    expect(result.current).toBeNull();

    await act(async () => expect(await uploadProofOnce(file)).toBe("proof/katta.mp4"));

    expect(calls).toEqual(["files/uploads", ...chunkUrls(0, 1, 2), "files/uploads/s1/complete"]);
    expect([...sessions[0].values()]).toEqual([MB, MB, 0.5 * MB]);
    expect(result.current).toBe(100);
  });

  it("⭐ bir bo'lakda aloqa uzilsa faqat o'sha bo'lak qayta yuboriladi", async () => {
    const file = video(3 * MB);
    const { calls } = server(file.size, (_, call) => (call === 3 ? noResponse() : undefined));
    const upload = uploadProofOnce(file);
    await vi.advanceTimersByTimeAsync(CHUNK_RETRY_DELAYS_MS[0]);
    expect(await upload).toBe("proof/katta.mp4");
    expect(calls.filter((url) => url.includes("chunks"))).toEqual(chunkUrls(0, 1, 1, 2));
  });

  it("⭐ internet qaytmasa — aniq xato; qayta bosilganda to'xtagan joyidan davom etadi", async () => {
    const file = video(3 * MB);
    let online = true;
    const { calls } = server(file.size, (url) => (!online || url.endsWith("chunks/2") ? noResponse() : undefined));
    const { result } = renderHook(() => useProofUploadProgress(file));
    const first = expect(uploadProofOnce(file)).rejects.toBeInstanceOf(ProofUploadInterruptedError);
    await act(() => vi.advanceTimersByTimeAsync(CHUNK_RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0)));
    await first;
    expect(result.current).toBeNull();

    const tried = calls.length;
    online = false;
    const second = uploadProofOnce(file);
    await vi.advanceTimersByTimeAsync(100);
    // Aloqa qaytdi: kutish tugashini poylamaydi.
    apiMock.post.mockImplementation(async (url: string) => {
      calls.push(url);
      return { data: { data: { key: "proof/katta.mp4" } } };
    });
    online = true;
    window.dispatchEvent(new Event("online"));
    expect(await second).toBe("proof/katta.mp4");
    expect(calls.slice(tried)).toEqual([
      "files/uploads/s1",
      "files/uploads/s1",
      ...chunkUrls(2),
      "files/uploads/s1/complete",
    ]);
  });

  it("to'xtatish — kutish ham darhol uziladi", async () => {
    const file = video(2 * MB);
    server(file.size, (url) => (url.includes("chunks") ? noResponse() : undefined));
    const upload = expect(uploadProofOnce(file)).rejects.toBeInstanceOf(ProofUploadCancelledError);
    await vi.advanceTimersByTimeAsync(100);
    cancelProofUpload(file);
    await upload;
  });

  it("seans eskirgan (404) — yangisi bilan boshidan", async () => {
    const file = video(2 * MB);
    const { sessions } = server(file.size, (url) => (url === "files/uploads/s1/chunks/1" ? http(404) : undefined));
    expect(await uploadProofOnce(file)).toBe("proof/katta.mp4");
    expect([...sessions[1].keys()]).toEqual([0, 1]);
  });

  it("server rad etsa (400) — qayta urinilmaydi, uning javobi qaytadi", async () => {
    const file = video(2 * MB);
    const { calls } = server(file.size, () => http(400));
    await expect(uploadProofOnce(file)).rejects.toMatchObject({ response: { status: 400 } });
    expect(calls).toHaveLength(1);
  });
});
