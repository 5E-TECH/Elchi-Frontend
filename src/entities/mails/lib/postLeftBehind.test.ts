import { describe, expect, it } from "vitest";
import { HQ_DISPATCH_SELECTION_REJECTIONS, isPostLeftBehindReason, toHqDispatchSelectionBody } from "./postLeftBehind";

/** ZQ5cb1KC: Bosh ofis jo'natishi so'rovidagi tanlov maydonlari (backend `hqDispatchSelectionOf` bilan bir xil nomlar). */
describe("toHqDispatchSelectionBody", () => {
  it("tanlovsiz (boshqa rejimlar) — hech qanday maydon qo'shilmaydi", () => {
    expect(toHqDispatchSelectionBody(undefined)).toEqual({});
    expect(toHqDispatchSelectionBody(null)).toEqual({});
  });

  it("hammasi skanerlangan (TC3) — faqat skan / qo'lda ro'yxatlari", () => {
    expect(
      toHqDispatchSelectionBody({ scannedOrderIds: ["1", "2"], manualOrderIds: ["3"], unscannedReason: null, leftBehind: null }),
    ).toEqual({ scanned_order_ids: ["1", "2"], manual_order_ids: ["3"] });
  });

  it("qoldiq sababi va superadmin skansiz sababi — snake_case; bo'sh izoh yuborilmaydi", () => {
    expect(
      toHqDispatchSelectionBody({
        scannedOrderIds: ["1"],
        manualOrderIds: [],
        unscannedReason: "Skaner ishlamayapti",
        leftBehind: { orderIds: ["4", "5"], reason: "other", note: "Qop yirtilgan" },
      }),
    ).toEqual({
      scanned_order_ids: ["1"],
      manual_order_ids: [],
      unscanned_reason: "Skaner ishlamayapti",
      left_behind: { order_ids: ["4", "5"], reason: "other", note: "Qop yirtilgan" },
    });
    expect(
      toHqDispatchSelectionBody({
        scannedOrderIds: [],
        manualOrderIds: [],
        leftBehind: { orderIds: ["4"], reason: "damaged", note: null },
      }),
    ).toEqual({ scanned_order_ids: [], manual_order_ids: [], left_behind: { order_ids: ["4"], reason: "damaged" } });
  });

  it("sabab kodlari va rad etish sabablari backend bilan bir xil", () => {
    expect(["not_found", "damaged", "next_bag", "other"].every(isPostLeftBehindReason)).toBe(true);
    expect(isPostLeftBehindReason("lost")).toBe(false);
    expect([...HQ_DISPATCH_SELECTION_REJECTIONS].sort()).toEqual([
      "left_behind_reason_required",
      "post_orders_changed",
      "unscanned_reason_required",
      "unscanned_selection_forbidden",
    ]);
  });
});
