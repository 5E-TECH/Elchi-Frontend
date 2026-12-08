import { describe, expect, it } from "vitest";
import {
  BULK_HANDOVER_CHUNK_SIZE,
  adminHandoverInputError,
  chunkItems,
  isAdminHandoverReason,
  resolveBulkHandoverMode,
} from "./bulkHandover";

describe("chunkItems — belgilanganlar 20 tadan yuboriladi (gateway ~8 s)", () => {
  it("bo'laklar tartibni saqlaydi, oxirgisi qisqa", () => {
    const ids = Array.from({ length: 45 }, (_, index) => String(index + 1));
    const chunks = chunkItems(ids);
    expect(BULK_HANDOVER_CHUNK_SIZE).toBe(20);
    expect(chunks.map((chunk) => chunk.length)).toEqual([20, 20, 5]);
    expect(chunks.flat()).toEqual(ids);
  });

  it("bo'sh ro'yxat — bo'lak yo'q; noto'g'ri o'lcham 1 ga tushadi", () => {
    expect(chunkItems([])).toEqual([]);
    expect(chunkItems(["a", "b"], 0)).toEqual([["a"], ["b"]]);
  });
});

describe("resolveBulkHandoverMode — qaysi yo'l bilan topshiriladi", () => {
  it("QR talab qilinmaydi → tokensiz", () => {
    expect(resolveBulkHandoverMode({ stage: "notRequired", role: "registrator", authorizationMethod: "qr" })).toEqual({
      kind: "noQr",
    });
  });

  it("ruxsat tirik → token bilan, usul QR yoki PIN", () => {
    expect(resolveBulkHandoverMode({ stage: "scanned", role: "admin", authorizationMethod: "pin" })).toEqual({
      kind: "token",
      method: "pin",
    });
    expect(resolveBulkHandoverMode({ stage: "scanned", role: "superadmin", authorizationMethod: "qr" })).toEqual({
      kind: "token",
      method: "qr",
    });
  });

  it("QR kerak, ruxsat yo'q: superadmin → sabab oynasi, qolganlar → o'chiq", () => {
    expect(resolveBulkHandoverMode({ stage: "required", role: "superadmin", authorizationMethod: "qr" })).toEqual({
      kind: "admin",
    });
    for (const role of ["admin", "manager", "registrator", null]) {
      expect(resolveBulkHandoverMode({ stage: "required", role, authorizationMethod: "qr" })).toEqual({
        kind: "blocked",
      });
    }
  });
});

describe("adminHandoverInputError — backend `adminHandoverOverrideError` bilan bir xil", () => {
  it.each([
    ["", "", "reason"],
    ["unknown", "izoh", "reason"],
    ["backfill", "", null],
    ["picked_up_no_qr", "  ", null],
    ["agreement", "Akt №12", null],
    ["other", "", "commentRequired"],
    ["other", "  abcd  ", "commentRequired"],
    ["other", "abcde", null],
    ["agreement", "x".repeat(201), "commentTooLong"],
    ["other", "x".repeat(200), null],
  ])("%s / %j → %s", (reason, comment, expected) => {
    expect(adminHandoverInputError(reason, comment)).toBe(expected);
  });

  it("isAdminHandoverReason — faqat yopiq ro'yxat", () => {
    expect(isAdminHandoverReason("agreement")).toBe(true);
    expect(isAdminHandoverReason("QR yirtilgan")).toBe(false);
  });
});
