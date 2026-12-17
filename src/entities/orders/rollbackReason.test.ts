import { describe, expect, it } from "vitest";
import {
  isRollbackReasonComplete,
  ROLLBACK_REASONS,
  rollbackReasonSignature,
  toRollbackReasonPayload,
} from "./rollbackReason";

describe("qaytarish sababi (BE #975)", () => {
  it("kodlar backend ro'yxati bilan bir xil", () => {
    expect(ROLLBACK_REASONS).toEqual(["mistake", "wrong_order", "wrong_amount", "customer_changed_mind", "other"]);
  });

  it("tanlanmagan — tayyor emas; oddiy sabab — izohsiz tayyor, izoh yuborilmaydi", () => {
    expect(isRollbackReasonComplete({ reason: "", comment: "" })).toBe(false);
    expect(toRollbackReasonPayload({ reason: "", comment: "abc" })).toBeNull();
    expect(toRollbackReasonPayload({ reason: "wrong_order", comment: "e'tiborsiz" })).toEqual({ reason: "wrong_order" });
  });

  it("«Boshqa» — izoh ≥3 belgi (bo'shliqlar siqiladi)", () => {
    expect(isRollbackReasonComplete({ reason: "other", comment: "  a  b " })).toBe(true);
    expect(isRollbackReasonComplete({ reason: "other", comment: " ab " })).toBe(false);
    expect(toRollbackReasonPayload({ reason: "other", comment: "  Mijoz   ertaga  " })).toEqual({
      reason: "other",
      reason_comment: "Mijoz ertaga",
    });
  });

  it("kalit imzosi: sabab va izohga bog'liq", () => {
    expect(rollbackReasonSignature({ reason: "mistake" })).toBe("mistake");
    expect(rollbackReasonSignature({ reason: "other", reason_comment: "x y" })).toBe("other:x y");
  });
});
