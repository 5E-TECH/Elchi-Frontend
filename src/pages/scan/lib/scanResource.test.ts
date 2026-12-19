import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../../../shared/api/api", () => ({ api: apiMock }));

import { BATCH_KEY } from "../../../entities/batch";
import { queryKeys } from "../../../shared/config/queryKeys";
import { createScanNotFoundMemory } from "../../../shared/lib/scanner/notFoundMemory";
import {
  SCAN_ACTION_QUERY_PREFIXES,
  fetchScanDetail,
  getScanDetailQueryKey,
  getScanResourceType,
  invalidateAfterScanAction,
  normalizeScanToken,
} from "./scanResource";

const ok = (data: unknown) => Promise.resolve({ data });
const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: { message: "x" } } });

beforeEach(() => {
  apiMock.get.mockReset();
  apiMock.post.mockReset();
});

describe("getScanResourceType — token prefiksi", () => {
  it.each([
    ["BTB-a8c3d4e5", "package"],
    ["btr-a8c3d4e5", "returned-package"],
    // Backend pochta tokenini `POST-<base36>-<rand>` yaratadi (X4RzXk1H) — buyurtma deb ketmasin.
    ["POST-k1x2y3-ab12", "post"],
    ["PST-k1x2y3", "post"],
    ["MCR-eyJtIjo3fQ", "market-qr"],
    ["a1b2c3d4e5f60718293a4b5c", "order"],
    ["BP-778812", "order"],
    ["https://elchi.uz/scan/POST-k1x2-ab", "post"],
  ])("%s → %s", (token, type) => {
    expect(getScanResourceType(token)).toBe(type);
  });
});

describe("normalizeScanToken", () => {
  it("lowercases a 24-character internal hex token (Caps Lock scanner)", () => {
    expect(normalizeScanToken("A1B2C3D4E5F60718293A4B5C")).toBe("a1b2c3d4e5f60718293a4b5c");
  });

  it("keeps prefixed and provider tokens as they are (they may be case-sensitive)", () => {
    expect(normalizeScanToken("BTB-AbC123")).toBe("BTB-AbC123");
    expect(normalizeScanToken("BeePost-XY12")).toBe("BeePost-XY12");
  });

  it("extracts the token from a /scan/ link", () => {
    expect(normalizeScanToken(" https://elchi.uz/scan/A1B2C3D4E5F60718293A4B5C ")).toBe("a1b2c3d4e5f60718293a4b5c");
  });

  it("uses the normalised token in the query key (one cache entry for both cases)", () => {
    expect(getScanDetailQueryKey("A1B2C3D4E5F60718293A4B5C")).toEqual([
      "scan-detail",
      "order",
      "a1b2c3d4e5f60718293a4b5c",
    ]);
  });
});

describe("fetchScanDetail — yo'naltirish", () => {
  it("sends POST- mail tokens to post/scan", async () => {
    apiMock.get.mockReturnValue(ok({ data: { id: "2493" } }));

    await expect(fetchScanDetail("POST-k1x2-ab")).resolves.toEqual({ type: "post", data: { data: { id: "2493" } } });
    expect(apiMock.get).toHaveBeenCalledWith("post/scan/POST-k1x2-ab", { failFast: true });
  });

  it("sends packages to the universal scan/:token resolver", async () => {
    apiMock.get.mockReturnValue(ok({ type: "batch", data: { id: "137" } }));

    await fetchScanDetail("BTB-a8c3d4e5");
    expect(apiMock.get).toHaveBeenCalledWith("scan/BTB-a8c3d4e5", { failFast: true });
  });

  it("never requests a market QR — the backend would consume it", async () => {
    await expect(fetchScanDetail("MCR-eyJtIjo3fQ")).resolves.toEqual({ type: "market-qr", data: null });
    expect(apiMock.get).not.toHaveBeenCalled();
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it("looks up orders by QR with an encoded, lowercased token", async () => {
    apiMock.get.mockReturnValue(ok({ data: { id: "10226" } }));

    await expect(fetchScanDetail("A1B2C3D4E5F60718293A4B5C")).resolves.toMatchObject({ type: "order" });
    expect(apiMock.get).toHaveBeenCalledWith("orders/qr-code/a1b2c3d4e5f60718293a4b5c", { failFast: true });
  });

  it("encodes provider tokens in the path", async () => {
    apiMock.get.mockReturnValue(ok({ data: { id: "1" } }));

    await fetchScanDetail("BP 77/12");
    expect(apiMock.get).toHaveBeenCalledWith("orders/qr-code/BP%2077%2F12", { failFast: true });
  });

  it("falls back to scan/:token on 404 and recognises a BeePost bag label", async () => {
    const bag = { external_batch_token: "BAG-77", is_external_batch: true, count: 2, members: [] };
    apiMock.get.mockImplementation((url: string) =>
      url.startsWith("orders/qr-code/") ? Promise.reject(httpError(404)) : ok({ type: "batch", data: bag }),
    );

    await expect(fetchScanDetail("BAG-77")).resolves.toEqual({ type: "external-bag", data: bag });
    expect(apiMock.get).toHaveBeenNthCalledWith(1, "orders/qr-code/BAG-77", { failFast: true });
    expect(apiMock.get).toHaveBeenNthCalledWith(2, "scan/BAG-77", { failFast: true });
  });

  it("keeps the original 404 when the fallback is not a bag either", async () => {
    const original = httpError(404);
    apiMock.get.mockImplementation((url: string) =>
      url.startsWith("orders/qr-code/") ? Promise.reject(original) : Promise.reject(httpError(404)),
    );

    await expect(fetchScanDetail("NOPE-1")).rejects.toBe(original);
  });

  it("skan auditi #8/#60/#61: `light` — `?view=light`, `orderOnly` — 404 da qop zaxirasi so'ralmaydi", async () => {
    const original = httpError(404);
    apiMock.get.mockReturnValue(Promise.reject(original));

    await expect(fetchScanDetail("a1b2c3", { light: true, orderOnly: true })).rejects.toBe(original);
    expect(apiMock.get).toHaveBeenCalledTimes(1);
    expect(apiMock.get).toHaveBeenCalledWith("orders/qr-code/a1b2c3", { failFast: true, params: { view: "light" } });
  });

  it("skan auditi 2026-11-28: `retryTransient` — 504/tarmoq xatosida bir marta qayta so'raydi, 404 da yo'q", async () => {
    apiMock.get.mockReturnValueOnce(Promise.reject(httpError(504))).mockReturnValueOnce(ok({ data: { id: "7" } }));
    await expect(fetchScanDetail("a1b2c3", { light: true, orderOnly: true, retryTransient: true })).resolves.toMatchObject({
      type: "order",
    });
    expect(apiMock.get).toHaveBeenCalledTimes(2);

    apiMock.get.mockReset();
    const notFound = httpError(404);
    apiMock.get.mockReturnValue(Promise.reject(notFound));
    await expect(fetchScanDetail("a1b2c3", { orderOnly: true, retryTransient: true })).rejects.toBe(notFound);
    expect(apiMock.get).toHaveBeenCalledTimes(1);
  });

  it("does not hide other errors behind the fallback (403, 5xx, timeout)", async () => {
    const forbidden = httpError(403);
    apiMock.get.mockReturnValue(Promise.reject(forbidden));

    await expect(fetchScanDetail("PARCEL-1")).rejects.toBe(forbidden);
    expect(apiMock.get).toHaveBeenCalledTimes(1);
  });
});

describe("fetchScanDetail — topilmagan kod xotirasi (prod o'lchovi: QR qidiruvining 43% i 404)", () => {
  const notFound = { response: { status: 404 } };

  it("404 bergan kod qayta so'ralmaydi — o'sha xato darhol; `fresh` (qo'lda) baribir so'raydi", async () => {
    const memory = createScanNotFoundMemory();
    const options = { orderOnly: true, notFound: memory };
    apiMock.get.mockRejectedValue(notFound);

    await expect(fetchScanDetail("BEEPOST-77", options)).rejects.toBe(notFound);
    await expect(fetchScanDetail("https://elchi.uz/scan/BEEPOST-77", options)).rejects.toBe(notFound);
    expect(apiMock.get).toHaveBeenCalledTimes(1);

    apiMock.get.mockResolvedValue({ data: { id: "5" } });
    await expect(fetchScanDetail("BEEPOST-77", { ...options, fresh: true })).resolves.toMatchObject({ type: "order" });
    // Qo'lda topilgan kod endi «topilmadi» emas.
    await expect(fetchScanDetail("BEEPOST-77", options)).resolves.toMatchObject({ type: "order" });
    expect(apiMock.get).toHaveBeenCalledTimes(3);
  });

  it("boshqa xatolar (403, 429, 5xx, tarmoq) eslab qolinmaydi", async () => {
    const memory = createScanNotFoundMemory();
    for (const error of [{ response: { status: 403 } }, { response: { status: 429 } }, { response: { status: 503 } }, new Error("x")]) {
      apiMock.get.mockReset().mockRejectedValue(error);
      await expect(fetchScanDetail("BEEPOST-77", { orderOnly: true, notFound: memory })).rejects.toBe(error);
      await expect(fetchScanDetail("BEEPOST-77", { orderOnly: true, notFound: memory })).rejects.toBe(error);
      expect(apiMock.get).toHaveBeenCalledTimes(2);
    }
  });

  it("qop zaxirasi ham 404 bo'lsagina eslab qolinadi (zaxira yiqilsa kod qop bo'lishi mumkin)", async () => {
    const memory = createScanNotFoundMemory();
    apiMock.get.mockRejectedValueOnce(notFound).mockRejectedValueOnce({ response: { status: 504 } });
    await expect(fetchScanDetail("QOP-1", { notFound: memory })).rejects.toBe(notFound);
    expect(memory.recall("QOP-1")).toBeNull();

    apiMock.get.mockRejectedValueOnce(notFound).mockRejectedValueOnce({ response: { status: 404 } });
    await expect(fetchScanDetail("QOP-1", { notFound: memory })).rejects.toBe(notFound);
    expect(memory.recall("QOP-1")).toEqual({ error: notFound });
  });

  it("pochta va paket kodlari ham", async () => {
    const memory = createScanNotFoundMemory();
    apiMock.get.mockRejectedValue(notFound);
    for (const code of ["POST-1", "BTB-1"]) {
      await expect(fetchScanDetail(code, { notFound: memory })).rejects.toBe(notFound);
      await expect(fetchScanDetail(code, { notFound: memory })).rejects.toBe(notFound);
    }
    expect(apiMock.get).toHaveBeenCalledTimes(2);
  });
});

describe("invalidateAfterScanAction (6qypMFeT)", () => {
  it("uses the batch entity's own cache key", () => {
    expect(SCAN_ACTION_QUERY_PREFIXES).toContainEqual([BATCH_KEY]);
  });

  it("marks orders, mails, batches, branch packages, dashboard and scan results stale without refetching the open result", async () => {
    const client = new QueryClient();
    const spy = vi.spyOn(client, "invalidateQueries");

    await invalidateAfterScanAction(client);

    expect(spy.mock.calls.map(([filters]) => filters)).toEqual([
      { queryKey: ["orders"], refetchType: "active" },
      { queryKey: ["mails"], refetchType: "active" },
      { queryKey: ["batches"], refetchType: "active" },
      { queryKey: ["branches", "with-sent-batches"], refetchType: "active" },
      { queryKey: ["dashboard"], refetchType: "active" },
      { queryKey: ["scan-detail"], refetchType: "none" },
    ]);
  });

  it("covers the «Filial paketlari» list key (prefix of queryKeys.branches.withSentBatches)", () => {
    const key = queryKeys.branches.withSentBatches({ page: 1 });
    expect(SCAN_ACTION_QUERY_PREFIXES.some((prefix) => prefix.every((part, index) => key[index] === part))).toBe(true);
  });
});
