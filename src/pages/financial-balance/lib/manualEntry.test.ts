import { describe, expect, it } from "vitest";
import {
  MANUAL_ENTRY_SOURCES,
  buildManualEntryPayload,
  isLedgerEntrySource,
  manualEntrySourcesFor,
  type LedgerEntrySource,
} from "./manualEntry";

/** Ega 2026-12-07: «Maosh» — bank orqali maosh to'lovi (faqat superadmin), daftarga qo'lda `salary` yozilmaydi. */
describe("manualEntry — «Maosh» daftar yozuvi emas", () => {
  it("chiplar: superadmin — hammasi (maket tartibida), boshqalarda «Maosh» yo'q", () => {
    expect(manualEntrySourcesFor("superadmin")).toEqual(MANUAL_ENTRY_SOURCES);
    for (const role of ["admin", "manager", null, undefined]) {
      expect(manualEntrySourcesFor(role)).toEqual(["manual_expense", "manual_income", "bills", "correction"]);
    }
  });

  it("daftar manbalari — ishorali payload AYNAN `{ amount, source_type, comment }`", () => {
    expect(MANUAL_ENTRY_SOURCES.filter(isLedgerEntrySource)).toEqual([
      "manual_expense",
      "manual_income",
      "bills",
      "correction",
    ]);
    expect(buildManualEntryPayload("bills", 1000, 1, "  Internet ")).toStrictEqual({
      amount: -1000,
      source_type: "bills",
      comment: "Internet",
    });
    expect(buildManualEntryPayload("correction", -500, 1, "Xato")).toStrictEqual({
      amount: 500,
      source_type: "correction",
      comment: "Xato",
    });
  });

  it("`salary` — tip chetlab o'tilsa ham daftarga yuborilmaydi (xato)", () => {
    expect(() => buildManualEntryPayload("salary" as LedgerEntrySource, 1000, -1, "Maosh")).toThrow(
      /finance\/salaries\/pay/,
    );
  });
});
