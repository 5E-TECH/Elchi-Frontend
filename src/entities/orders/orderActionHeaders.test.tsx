import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useOrders } from "./index";
import { resetRollbackKeys } from "./rollbackIdempotency";
import { COURIER_ACTION_TIMEOUT_MS, resetCourierActionKeys } from "./courierActionIdempotency";

/**
 * j9KFyqlS — sotish/bekor qilish so'roviga qo'shimcha sarlavha (ommaviy yopish
 * `X-Request-Source: courier-bulk`, backend audit).
 *
 * 2026-12-07 (sekin tarmoq tahlili 2-sabab): sotish, bekor qilish va qisman sotish har doim barqaror
 * `Idempotency-Key`, 65 s kutish, javobsizlikda jim qayta yuborish (`retryIdempotent`) va oynadagi xabar
 * (`silentNetworkError`) bilan ketadi. Chaqiruvchining o'z kaliti (kunni yakunlash) o'zgarmaydi.
 */

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../../shared/api/api", () => ({ api: apiMock, LONG_REQUEST_TIMEOUT_MS: 120000 }));
/** Siqish o'zi — `shared/lib/compressProofImage.test.ts` da; bu yerda sukut — fayl o'zgarmaydi. */
const compressMock = vi.hoisted(() => vi.fn(async (file: File) => file));
vi.mock("../../shared/lib/compressProofImage", () => ({ compressProofImage: compressMock }));

const createWrapper = (client = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
})) => {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return Wrapper;
};

const BULK_HEADERS = { "X-Request-Source": "courier-bulk" };

type ActionConfig = {
  headers: Record<string, string>;
  timeout: number;
  retryIdempotent: boolean;
  silentNetworkError: boolean;
};
const configOf = (call: unknown[]) => call[2] as ActionConfig;
const actionKeyOf = (call: unknown[]) => configOf(call).headers["Idempotency-Key"];
const axiosHttpError = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const noResponse = () => Object.assign(new Error("Network Error"), { isAxiosError: true, code: "ERR_NETWORK" });

describe("useOrders — sotish/bekor qilish sarlavhalari (j9KFyqlS) va kuryer amali kaliti", () => {
  beforeEach(() => {
    resetCourierActionKeys();
    apiMock.post.mockReset();
    apiMock.post.mockImplementation(async (url: string) =>
      url === "files/upload" ? { data: { data: { key: "proof/abc.jpg" } } } : { data: { statusCode: 200 } },
    );
  });

  it("SellOrder: sarlavha berilsa — so'rovda (kalit bilan); isbot avval yuklanadi (sarlavhasiz), so'ng proofFileKeys", async () => {
    const { result } = renderHook(() => useOrders(), { wrapper: createWrapper() });
    const proof = new File(["x"], "isbot.jpg", { type: "image/jpeg" });

    await act(() =>
      result.current.SellOrder.mutateAsync({
        orderId: "10",
        data: { comment: "izoh", extraCost: 0, proofs: [proof] },
        headers: BULK_HEADERS,
      }),
    );

    expect(apiMock.post).toHaveBeenCalledTimes(2);
    const [uploadUrl, , uploadConfig] = apiMock.post.mock.calls[0];
    expect(uploadUrl).toBe("files/upload");
    expect(uploadConfig).not.toHaveProperty("headers");
    const [url, body, config] = apiMock.post.mock.calls[1];
    expect([url, body]).toEqual(["orders/sell/10", { comment: "izoh", extraCost: 0, proofFileKeys: ["proof/abc.jpg"] }]);
    expect(config).toEqual({
      headers: { ...BULK_HEADERS, "Idempotency-Key": expect.any(String) },
      timeout: COURIER_ACTION_TIMEOUT_MS,
      retryIdempotent: true,
      silentNetworkError: true,
    });
  });

  it("isbot surati yuklashdan oldin siqiladi (5-qadam): serverga siqilgan fayl ketadi", async () => {
    const { result } = renderHook(() => useOrders(), { wrapper: createWrapper() });
    const proof = new File(["x"], "IMG_1.HEIC", { type: "image/heic" });
    const small = new File(["siqilgan"], "IMG_1.jpg", { type: "image/jpeg" });
    compressMock.mockResolvedValueOnce(small);

    await act(() => result.current.SellOrder.mutateAsync({ orderId: "12", data: { comment: "", extraCost: 0, proofs: [proof] } }));

    expect(compressMock).toHaveBeenCalledWith(proof);
    const form = apiMock.post.mock.calls[0][1] as FormData;
    expect(form.get("file")).toBe(small);
    expect(form.get("folder")).toBe("proof");
  });

  it("CancelOrder va PartlySellOrder: kalit, 65 s, jim qayta yuborish belgisi", async () => {
    const { result } = renderHook(() => useOrders(), { wrapper: createWrapper() });

    await act(() =>
      result.current.CancelOrder.mutateAsync({
        orderId: "11",
        data: { comment: "izoh", extraCost: 0 },
        headers: BULK_HEADERS,
      }),
    );
    await act(() =>
      result.current.PartlySellOrder.mutateAsync({
        orderId: "14",
        data: { order_item_info: [{ order_item_id: "1", quantity: 1 }], totalPrice: 1000, extraCost: 0, comment: "" },
      }),
    );

    expect(apiMock.post.mock.calls[0].slice(0, 2)).toEqual(["orders/cancel/11", { comment: "izoh", extraCost: 0 }]);
    expect(configOf(apiMock.post.mock.calls[0])).toMatchObject({
      headers: { ...BULK_HEADERS, "Idempotency-Key": expect.any(String) },
      timeout: COURIER_ACTION_TIMEOUT_MS,
      retryIdempotent: true,
    });
    expect(apiMock.post.mock.calls[1][0]).toBe("orders/partly-sell/14");
    expect(configOf(apiMock.post.mock.calls[1])).toMatchObject({
      headers: { "Idempotency-Key": expect.any(String) },
      timeout: COURIER_ACTION_TIMEOUT_MS,
      retryIdempotent: true,
      silentNetworkError: true,
    });
  });

  it("chaqiruvchining o'z kaliti (kunni yakunlash) o'zgarmaydi", async () => {
    const { result } = renderHook(() => useOrders(), { wrapper: createWrapper() });
    const headers = { ...BULK_HEADERS, "Idempotency-Key": "courier-bulk:run-1:sold:12" };

    await act(() => result.current.SellOrder.mutateAsync({ orderId: "12", data: { comment: "", extraCost: 0 }, headers }));

    expect(configOf(apiMock.post.mock.calls[0]).headers).toEqual(headers);
  });

  it("⭐ javob kelmadi / vaqt tugadi / 409 / 5xx — qayta bosishda AYNI kalit; muvaffaqiyatdan keyin — yangi", async () => {
    const { result } = renderHook(() => useOrders(), { wrapper: createWrapper() });
    const errors = [
      noResponse(),
      Object.assign(new Error("timeout of 65000ms exceeded"), { isAxiosError: true, code: "ECONNABORTED" }),
      axiosHttpError(409, { code: "IDEMPOTENCY_IN_PROGRESS" }),
      axiosHttpError(504),
    ];
    for (const error of errors) {
      apiMock.post.mockRejectedValueOnce(error);
      await act(() =>
        result.current.SellOrder.mutateAsync({ orderId: "20", data: { comment: "", extraCost: 0 } }).catch(() => undefined),
      );
    }
    await act(() => result.current.SellOrder.mutateAsync({ orderId: "20", data: { comment: "", extraCost: 0 } }));
    await act(() => result.current.SellOrder.mutateAsync({ orderId: "20", data: { comment: "", extraCost: 0 } }));

    const sent = apiMock.post.mock.calls.map(actionKeyOf);
    expect(sent).toHaveLength(6);
    expect(new Set(sent.slice(0, 5)).size).toBe(1);
    expect(sent[5]).not.toBe(sent[0]);
  });

  it("server aniq rad etsa (400, 422) — kalit tashlanadi; boshqa amal yoki buyurtma — boshqa kalit", async () => {
    const { result } = renderHook(() => useOrders(), { wrapper: createWrapper() });
    apiMock.post.mockRejectedValueOnce(axiosHttpError(400, { message: "Buyurtma kutilmoqda holatida emas" }));
    await act(() =>
      result.current.SellOrder.mutateAsync({ orderId: "21", data: { comment: "", extraCost: 0 } }).catch(() => undefined),
    );
    apiMock.post.mockRejectedValueOnce(axiosHttpError(422, { code: "IDEMPOTENCY_KEY_MISMATCH" }));
    await act(() =>
      result.current.SellOrder.mutateAsync({ orderId: "21", data: { comment: "", extraCost: 0 } }).catch(() => undefined),
    );
    await act(() => result.current.SellOrder.mutateAsync({ orderId: "21", data: { comment: "", extraCost: 0 } }));
    await act(() => result.current.CancelOrder.mutateAsync({ orderId: "22", data: { comment: "", extraCost: 0 } }));

    const [first, second, third, other] = apiMock.post.mock.calls.map(actionKeyOf);
    expect(second).not.toBe(first);
    expect(third).not.toBe(second);
    expect(other).not.toBe(third);
  });

  it("javobsiz qayta bosishda isbot QAYTA yuklanmaydi — tana va kalit o'sha", async () => {
    const { result } = renderHook(() => useOrders(), { wrapper: createWrapper() });
    const proof = new File(["x"], "isbot.jpg", { type: "image/jpeg" });
    apiMock.post.mockImplementationOnce(async () => ({ data: { data: { key: "proof/once.jpg" } } }));
    apiMock.post.mockRejectedValueOnce(noResponse());

    await act(() =>
      result.current.CancelOrder.mutateAsync({ orderId: "23", data: { comment: "", extraCost: 0, proofs: [proof] } }).catch(
        () => undefined,
      ),
    );
    await act(() => result.current.CancelOrder.mutateAsync({ orderId: "23", data: { comment: "", extraCost: 0, proofs: [proof] } }));

    const urls = apiMock.post.mock.calls.map(([url]) => url);
    expect(urls).toEqual(["files/upload", "orders/cancel/23", "orders/cancel/23"]);
    expect(apiMock.post.mock.calls[1][1]).toEqual(apiMock.post.mock.calls[2][1]);
    expect(apiMock.post.mock.calls[2][1]).toMatchObject({ proofFileKeys: ["proof/once.jpg"] });
    expect(actionKeyOf(apiMock.post.mock.calls[1])).toBe(actionKeyOf(apiMock.post.mock.calls[2]));
  });

  it("natija noma'lum (javob kelmadi) — buyurtmalar keshi eskiradi; aniq rad javobida — yo'q", async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useOrders(), { wrapper: createWrapper(client) });

    apiMock.post.mockRejectedValueOnce(axiosHttpError(400, { message: "rad" }));
    await act(() =>
      result.current.SellOrder.mutateAsync({ orderId: "24", data: { comment: "", extraCost: 0 } }).catch(() => undefined),
    );
    expect(invalidate).not.toHaveBeenCalled();

    apiMock.post.mockRejectedValueOnce(noResponse());
    await act(() =>
      result.current.SellOrder.mutateAsync({ orderId: "24", data: { comment: "", extraCost: 0 } }).catch(() => undefined),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["orders"] });
  });
});

/**
 * y2RarzlT — ortga qaytarish: maqsad holat body'da; kassa / moliya / dashboard keshlari yangilanadi.
 * BE #738 — `Idempotency-Key` (buyurtma + maqsad uchun bitta, qayta urinishda o'sha; muvaffaqiyat / 422 dan keyin
 * yangi) va ≥ 60 s kutish; xatoda ham buyurtmalar keshi eskiradi (`rollback` maydoni yangilanadi).
 */
describe("useOrders — RollbackOrder", () => {
  // Ega 2026-12-18 (BE #975): sabab majburiy — tanaga qo'shiladi.
  const MISTAKE = { reason: "mistake" } as const;
  const setup = () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useOrders(), { wrapper });
    const invalidatedKeys = () =>
      invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]);
    return { result, invalidate, invalidatedKeys };
  };
  const keyOf = (call: unknown[]) => (call[2] as { headers: Record<string, string> }).headers["Idempotency-Key"];
  const httpError = (status: number, data: Record<string, unknown>) =>
    Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });

  beforeEach(() => {
    resetRollbackKeys();
    apiMock.post.mockReset();
  });

  it("POST orders/rollback/:id { target_status } + Idempotency-Key, 60 s dan uzun kutish; muvaffaqiyatda pul keshlari eskiradi", async () => {
    apiMock.post.mockResolvedValue({ data: { statusCode: 200 } });
    const { result, invalidatedKeys } = setup();

    await act(() => result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "cancelled", reason: MISTAKE }));

    const [url, body, config] = apiMock.post.mock.calls[0];
    expect([url, body]).toEqual(["orders/rollback/95", { target_status: "cancelled", reason: "mistake" }]);
    expect(keyOf(apiMock.post.mock.calls[0])).toEqual(expect.any(String));
    expect(keyOf(apiMock.post.mock.calls[0]).length).toBeGreaterThan(8);
    expect((config as { timeout: number }).timeout).toBeGreaterThanOrEqual(60_000);
    const keys = invalidatedKeys();
    expect(keys).toEqual(expect.arrayContaining(["orders", "finance-cov", "cashbox", "dashboard"]));
    expect(keys.length).toBeGreaterThanOrEqual(4);
  });

  it("⭐ qayta urinish (503, 409, STATE_CHANGED, javob kelmadi) — AYNI kalit; muvaffaqiyatdan keyin — yangi kalit", async () => {
    const { result } = setup();
    const errors = [
      httpError(503, { statusCode: 503, message: "Kassa ma'lumotini o'qib bo'lmadi" }),
      httpError(409, { statusCode: 409, code: "IDEMPOTENCY_IN_PROGRESS", message: "Takroriy so'rov hali bajarilmoqda" }),
      httpError(400, { statusCode: 400, code: "STATE_CHANGED", message: "Rollback holati o'zgargan — qayta urinib ko'ring" }),
      Object.assign(new Error("timeout of 120000ms exceeded"), { isAxiosError: true, code: "ECONNABORTED" }),
    ];
    for (const error of errors) {
      apiMock.post.mockRejectedValueOnce(error);
      await act(() =>
        result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "waiting", reason: MISTAKE }).catch(() => undefined),
      );
    }
    apiMock.post.mockResolvedValueOnce({ data: { statusCode: 200 } });
    await act(() => result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "waiting", reason: MISTAKE }));
    apiMock.post.mockResolvedValueOnce({ data: { statusCode: 200 } });
    await act(() => result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "waiting", reason: MISTAKE }));

    const sent = apiMock.post.mock.calls.map(keyOf);
    expect(sent).toHaveLength(6);
    expect(new Set(sent.slice(0, 5)).size).toBe(1);
    expect(sent[5]).not.toBe(sent[0]);
  });

  it("422 (kalit boshqa tanaga bog'langan) — kalit tashlanadi; maqsad holat boshqa — boshqa kalit", async () => {
    const { result } = setup();
    apiMock.post.mockRejectedValueOnce(httpError(422, { statusCode: 422, code: "IDEMPOTENCY_KEY_MISMATCH" }));
    await act(() =>
      result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "waiting", reason: MISTAKE }).catch(() => undefined),
    );
    apiMock.post.mockResolvedValue({ data: { statusCode: 200 } });
    await act(() => result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "waiting", reason: MISTAKE }));
    await act(() => result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "cancelled", reason: MISTAKE }));
    const [first, second, third] = apiMock.post.mock.calls.map(keyOf);
    expect(second).not.toBe(first);
    expect(third).not.toBe(second);
  });

  it("⭐ (BE #975) «Boshqa» izohi tanada; sabab yoki izoh o'zgarsa — boshqa kalit, ayni sabab — ayni kalit", async () => {
    const { result } = setup();
    const other = (comment: string) => ({ reason: "other" as const, reason_comment: comment });
    for (const reason of [other("Mijoz ertaga oladi"), other("Mijoz ertaga oladi"), other("Boshqa izoh"), MISTAKE]) {
      apiMock.post.mockRejectedValueOnce(httpError(503, { statusCode: 503, message: "Xizmat javob bermadi" }));
      await act(() =>
        result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "waiting", reason }).catch(() => undefined),
      );
    }
    expect(apiMock.post.mock.calls[0][1]).toEqual({
      target_status: "waiting",
      reason: "other",
      reason_comment: "Mijoz ertaga oladi",
    });
    const [a, b, c, d] = apiMock.post.mock.calls.map(keyOf);
    expect(b).toBe(a);
    expect(new Set([a, c, d]).size).toBe(3);
  });

  it("⭐ (BE #1106) posilka joyi tanada (`parcel_place`); joy o'zgarsa — boshqa kalit, ayni joy — ayni kalit", async () => {
    const { result } = setup();
    for (const parcelPlace of ["hq", "hq", "current", undefined] as const) {
      apiMock.post.mockRejectedValueOnce(httpError(503, { statusCode: 503, message: "Xizmat javob bermadi" }));
      await act(() =>
        result.current.RollbackOrder.mutateAsync({
          orderId: "95",
          targetStatus: "cancelled",
          reason: MISTAKE,
          ...(parcelPlace ? { parcelPlace } : {}),
        }).catch(() => undefined),
      );
    }
    const bodies = apiMock.post.mock.calls.map((call) => call[1]);
    expect(bodies[0]).toEqual({ target_status: "cancelled", reason: "mistake", parcel_place: "hq" });
    expect(bodies[2]).toEqual({ target_status: "cancelled", reason: "mistake", parcel_place: "current" });
    // Joy aytilmasa — maydon umuman yo'q (menejer / kuryer, avvalgi tana).
    expect(bodies[3]).toEqual({ target_status: "cancelled", reason: "mistake" });
    const [a, b, c, d] = apiMock.post.mock.calls.map(keyOf);
    expect(b).toBe(a);
    expect(new Set([a, c, d]).size).toBe(3);
  });

  it("rad etilsa (SUPERADMIN_ONLY) ham buyurtmalar keshi eskiradi, pul keshlari tegilmaydi", async () => {
    const { result, invalidatedKeys } = setup();
    apiMock.post.mockRejectedValueOnce(
      httpError(400, { statusCode: 400, code: "SUPERADMIN_ONLY", message: "Faqat superadmin qaytara oladi" }),
    );
    await act(() =>
      result.current.RollbackOrder.mutateAsync({ orderId: "95", targetStatus: "waiting", reason: MISTAKE }).catch(() => undefined),
    );
    expect(invalidatedKeys()).toEqual(["orders"]);
  });
});
