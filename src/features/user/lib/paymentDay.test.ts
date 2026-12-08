import { describe, expect, it } from "vitest";
import {
  fromSalaryPayerOption,
  hiredAtBounds,
  isHiredAtInRange,
  isSalaryPayerRole,
  isSalaryStaffRole,
  PAYMENT_DAY_OPTIONS,
  paymentDayFromHireDate,
  tashkentTodayISODay,
  toPaymentDayOption,
  toSalaryPayerOption,
} from "./paymentDay";

/** «To'lov kuni» — 1–30 ro'yxati (ega qarori 2026-10-16), forma qiymati satr. */
describe("paymentDay", () => {
  it("variantlar «1» … «30» (31 yo'q), qiymat = nom", () => {
    expect(PAYMENT_DAY_OPTIONS).toHaveLength(30);
    expect(PAYMENT_DAY_OPTIONS[0]).toEqual({ value: "1", label: "1" });
    expect(PAYMENT_DAY_OPTIONS[29]).toEqual({ value: "30", label: "30" });
    expect(PAYMENT_DAY_OPTIONS.some((option) => option.value === "31")).toBe(false);
  });

  it("saqlangan qiymat → ro'yxat qiymati; 31, 0, kasr, matn, bo'sh — null (maydon bo'sh)", () => {
    expect(toPaymentDayOption("5")).toBe("5");
    expect(toPaymentDayOption(5)).toBe("5");
    expect(toPaymentDayOption("05")).toBe("5");
    expect(toPaymentDayOption("30")).toBe("30");
    expect(toPaymentDayOption("31")).toBeNull();
    expect(toPaymentDayOption(31)).toBeNull();
    expect(toPaymentDayOption("0")).toBeNull();
    expect(toPaymentDayOption("15.5")).toBeNull();
    expect(toPaymentDayOption("abc")).toBeNull();
    expect(toPaymentDayOption("")).toBeNull();
    expect(toPaymentDayOption(null)).toBeNull();
    expect(toPaymentDayOption(undefined)).toBeNull();
  });
});

/** «Ishga kirgan sana» va undan to'lov kuni (ega 2026-12-07; backend `salary-terms.ts` bilan bir xil qoida). */
describe("ishga kirgan sana", () => {
  it("to'lov kuni — sananing kuni; 31 → 30; noto'g'ri yoki bo'sh sana — null", () => {
    expect(paymentDayFromHireDate("2026-12-07")).toBe("7");
    expect(paymentDayFromHireDate("2026-12-01")).toBe("1");
    expect(paymentDayFromHireDate("2026-12-30")).toBe("30");
    expect(paymentDayFromHireDate("2026-12-31")).toBe("30");
    expect(paymentDayFromHireDate("2027-02-28")).toBe("28");
    expect(paymentDayFromHireDate("2026-02-30")).toBeNull();
    expect(paymentDayFromHireDate("abc")).toBeNull();
    expect(paymentDayFromHireDate("")).toBeNull();
    expect(paymentDayFromHireDate(null)).toBeNull();
    expect(paymentDayFromHireDate(undefined)).toBeNull();
  });

  it("bugun — Toshkent kuni (UTC+5), brauzer mintaqasi emas", () => {
    expect(tashkentTodayISODay(new Date("2026-12-07T18:59:59Z"))).toBe("2026-12-07");
    // 00:00 Toshkent = 19:00 UTC — kun almashgan.
    expect(tashkentTodayISODay(new Date("2026-12-07T19:00:00Z"))).toBe("2026-12-08");
    expect(tashkentTodayISODay(new Date("2026-12-31T19:30:00Z"))).toBe("2027-01-01");
  });

  it("chegaralar: 2000-01-01 … bugun + 62 kun", () => {
    const now = new Date("2026-12-07T10:00:00Z");
    expect(hiredAtBounds(now)).toEqual({ min: "2000-01-01", max: "2027-02-07" });
    expect(isHiredAtInRange("2000-01-01", now)).toBe(true);
    expect(isHiredAtInRange("1999-12-31", now)).toBe(false);
    expect(isHiredAtInRange("2027-02-07", now)).toBe(true);
    expect(isHiredAtInRange("2027-02-08", now)).toBe(false);
    expect(isHiredAtInRange("2026-02-30", now)).toBe(false);
    expect(isHiredAtInRange("", now)).toBe(false);
  });
});

describe("maosh shartlari — rollar va «Maoshni kim to'laydi»", () => {
  it("ishga kirgan sana — xodim rollarida; to'lovchi — faqat filialda ishlay oladiganlarda", () => {
    for (const role of ["admin", "manager", "registrator", "logist", "courier"]) {
      expect(isSalaryStaffRole(role)).toBe(true);
    }
    for (const role of ["market", "marketing", "investor", "operator", "market_operator", "superadmin", "", null]) {
      expect(isSalaryStaffRole(role)).toBe(false);
    }
    expect(["courier", "manager", "registrator"].every(isSalaryPayerRole)).toBe(true);
    expect(isSalaryPayerRole("admin")).toBe(false);
    expect(isSalaryPayerRole("logist")).toBe(false);
  });

  it("API ⇄ forma: `null` / noma'lum — «auto», «auto» — `null`", () => {
    expect(toSalaryPayerOption("hq")).toBe("hq");
    expect(toSalaryPayerOption("branch")).toBe("branch");
    expect(toSalaryPayerOption(null)).toBe("auto");
    expect(toSalaryPayerOption(undefined)).toBe("auto");
    expect(toSalaryPayerOption("partner")).toBe("auto");
    expect(fromSalaryPayerOption("auto")).toBeNull();
    expect(fromSalaryPayerOption("hq")).toBe("hq");
    expect(fromSalaryPayerOption("branch")).toBe("branch");
    expect(fromSalaryPayerOption("")).toBeNull();
  });
});
