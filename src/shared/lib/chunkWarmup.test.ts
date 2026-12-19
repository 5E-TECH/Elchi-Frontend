import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHUNK_MISSING_EVENT, ChunkLoadError } from "./chunkError";
import {
  CHUNK_RETRY_DELAYS_MS,
  CHUNK_STALL_MS,
  ownChunkUrls,
  resetChunkWarmupForTests,
  setChunkOutageReporter,
  warmChunks,
} from "./chunkWarmup";

const js = () =>
  new Response("export default 1", { status: 200, headers: { "content-type": "text/javascript; charset=utf-8" } });
const html = () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } });
const dropped = () => Promise.reject(new TypeError("Failed to fetch"));

describe("chunkWarmup — bo'lim fayli jim qayta urinish bilan", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  const report = vi.fn();
  const online = { current: true };

  beforeEach(() => {
    vi.useFakeTimers();
    resetChunkWarmupForTests();
    setChunkOutageReporter(report);
    fetchMock.mockReset();
    report.mockReset();
    online.current = true;
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online.current);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.head.querySelectorAll("[data-chunk-test]").forEach((node) => node.remove());
  });

  it("hamma fayl parallel olinadi, ikkinchi marta so'ralmaydi, hisobot yo'q", async () => {
    fetchMock.mockImplementation(async () => js());
    await warmChunks(["/assets/a.js", "/assets/b.js", "/assets/a.css"]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/assets/a.js", "/assets/b.js"]);
    await warmChunks(["/assets/a.js", "/assets/b.js"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(report).not.toHaveBeenCalled();
  });

  it("⭐ tarmoq uzilsa jim qayta uriniladi; tiklangani jurnalga yoziladi", async () => {
    fetchMock.mockImplementationOnce(dropped).mockImplementationOnce(dropped).mockImplementation(async () => js());
    const done = warmChunks(["/assets/a.js"]);
    await vi.advanceTimersByTimeAsync(CHUNK_RETRY_DELAYS_MS[0] + CHUNK_RETRY_DELAYS_MS[1]);
    await expect(done).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(report).toHaveBeenCalledWith({ kind: "network", result: "recovered", attempts: 3, ms: 4_000 });
  });

  it("aloqa qaytsa (`online`) kutish tugashini kutmaydi", async () => {
    fetchMock.mockImplementationOnce(dropped).mockImplementation(async () => js());
    const done = warmChunks(["/assets/a.js"]);
    await vi.advanceTimersByTimeAsync(10);
    window.dispatchEvent(new Event("online"));
    await expect(done).resolves.toBeUndefined();
  });

  it("tiklanmasa — `ChunkLoadError` (missing emas); keyingi chaqiruv yangidan urinadi", async () => {
    fetchMock.mockImplementation(dropped);
    const failed = warmChunks(["/assets/a.js"]).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10_000);
    const error = await failed;
    expect(error).toBeInstanceOf(ChunkLoadError);
    expect(error).toMatchObject({ name: "ChunkLoadError", missing: false });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ result: "failed", attempts: 4 }));

    fetchMock.mockImplementation(async () => js());
    await expect(warmChunks(["/assets/a.js"])).resolves.toBeUndefined();
  });

  it("brauzer oflayn — ~4 s dan keyin to'xtaydi", async () => {
    online.current = false;
    fetchMock.mockImplementation(dropped);
    const failed = warmChunks(["/assets/a.js"]).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await failed).toBeInstanceOf(ChunkLoadError);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ kind: "offline", attempts: 3 }));
  });

  it("⭐ fayl o'rniga HTML (yangi versiya): kesh chetlab bir marta tekshiriladi, keyin `missing` va xabar", async () => {
    const announced = vi.fn();
    window.addEventListener(CHUNK_MISSING_EVENT, announced);
    fetchMock.mockImplementation(async () => html());
    const error = await warmChunks(["/assets/old.js"]).catch((reason: unknown) => reason);
    window.removeEventListener(CHUNK_MISSING_EVENT, announced);
    expect(error).toMatchObject({ missing: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ cache: "reload" });
    expect(announced).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
  });

  it("keshda eski HTML qolgan, serverda fayl bor — yuklanadi", async () => {
    fetchMock.mockImplementationOnce(async () => html()).mockImplementation(async () => js());
    await expect(warmChunks(["/assets/a.js"])).resolves.toBeUndefined();
  });

  it("5xx — vaqtinchalik: qayta uriniladi, «yangi versiya» deb hisoblanmaydi", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("", { status: 503 })).mockImplementation(async () => js());
    const done = warmChunks(["/assets/a.js"]);
    await vi.advanceTimersByTimeAsync(CHUNK_RETRY_DELAYS_MS[0]);
    await expect(done).resolves.toBeUndefined();
  });

  it("osilib qolgan so'rov uziladi va qayta uriniladi", async () => {
    fetchMock
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
          }),
      )
      .mockImplementation(async () => js());
    const done = warmChunks(["/assets/a.js"]);
    await vi.advanceTimersByTimeAsync(CHUNK_STALL_MS + CHUNK_RETRY_DELAYS_MS[0]);
    await expect(done).resolves.toBeUndefined();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ kind: "timeout", result: "recovered" }));
  });

  it("bir vaqtda ikki chaqiruv — bitta so'rov", async () => {
    fetchMock.mockImplementation(async () => js());
    await Promise.all([warmChunks(["/assets/a.js"]), warmChunks(["/assets/a.js"])]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("index.html o'zi yuklayotgan fayl (`modulepreload`) ikkinchi marta so'ralmaydi", async () => {
    const link = document.createElement("link");
    link.rel = "modulepreload";
    link.setAttribute("href", "/assets/linked.js");
    link.setAttribute("data-chunk-test", "");
    document.head.append(link);
    await warmChunks(["/assets/linked.js"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("`ownChunkUrls` — bog'liqliksiz bo'lim nomi import matnidan; topilmasa bo'sh", () => {
    const loaderOf = (source: string) => Object.assign(() => undefined, { toString: () => source });
    const spy = vi.spyOn(Function.prototype, "toString").mockImplementation(function (this: { toString: () => string }) {
      return this.toString();
    });
    expect(ownChunkUrls(loaderOf('()=>import("./uzRest-X1_y-2.js")'), "https://x.uz/assets/index-1.js")).toEqual([
      "/assets/uzRest-X1_y-2.js",
    ]);
    expect(ownChunkUrls(loaderOf("()=>import(a)"), "https://x.uz/assets/index-1.js")).toEqual([]);
    spy.mockRestore();
  });
});
