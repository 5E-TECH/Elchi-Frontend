import { describe, expect, it } from "vitest";
import { parseMarketConfirmResults, summarizeMarketConfirm } from "./marketConfirm";

/** Ega 2026-12-09: `POST /orders/market-confirm` javobi — har buyurtmaga alohida natija. */
describe("parseMarketConfirmResults", () => {
  it("`successRes` konverti → natijalar; raqamli id ham satrga", () => {
    expect(
      parseMarketConfirmResults({
        statusCode: 200,
        data: {
          results: [
            { order_id: "81", ok: true, status: "new" },
            { order_id: 82, ok: false, code: "not_pending", status: "new" },
            { order_id: "83", ok: false, code: "not_found" },
          ],
        },
      }),
    ).toEqual([
      { orderId: "81", ok: true, code: null },
      { orderId: "82", ok: false, code: "not_pending" },
      { orderId: "83", ok: false, code: "not_found" },
    ]);
  });

  it("shakl boshqacha — bo'sh ro'yxat; id'siz qator tashlanadi; noma'lum kod — `null`", () => {
    expect(parseMarketConfirmResults(null)).toEqual([]);
    expect(parseMarketConfirmResults({ data: { results: "x" } })).toEqual([]);
    expect(
      parseMarketConfirmResults({ data: { results: [{ ok: true }, { order_id: "9", ok: false, code: "boom" }] } }),
    ).toEqual([{ orderId: "9", ok: false, code: null }]);
  });
});

describe("summarizeMarketConfirm", () => {
  it("bajarilgan / allaqachon tasdiqlangan / topilmagan (noma'lum kod ham)", () => {
    expect(
      summarizeMarketConfirm([
        { orderId: "1", ok: true, code: null },
        { orderId: "2", ok: true, code: null },
        { orderId: "3", ok: false, code: "not_pending" },
        { orderId: "4", ok: false, code: "not_found" },
        { orderId: "5", ok: false, code: null },
      ]),
    ).toEqual({ done: 2, notPending: 1, notFound: 2 });
  });
});
