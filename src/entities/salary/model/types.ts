/**
 * Maosh hisobi (ega 2026-12-07, Bepost oqimi) — backend `/finance/salaries`.
 *
 * Har xodimning hisobi: oylik davri tugagan kuni hisoblanadi (+), to'lansa kamayadi (−). `balance` musbat — kompaniya
 * xodimga qarz, manfiy — avans (balansdan ortiq to'langan). Maoshni (summa, to'lov kuni, to'lovchi, ishga kirgan
 * sana) faqat superadmin o'zgartiradi — foydalanuvchi formasida; bu yerda faqat hisob va to'lov.
 */

/** `main` — maoshini HQ to'laydiganlar (Asosiy kassa); `branch` — maoshini filial to'laydigan filial xodimlari. */
export type SalaryScope = "main" | "branch";
/** Maoshni kim to'laydi. Belgilanmagan (`null`) — avtomatik: hamkor filial → filial, qolganlari → HQ. */
export type SalaryPayer = "hq" | "branch";
/** `bank` — kassasiz (faqat superadmin), daftarga yoziladi. */
export type SalaryPaymentMethod = "cash" | "click" | "bank";
export type SalaryEntryKind = "accrual" | "payment" | "reversal" | "adjustment";

export interface SalaryActor {
  id: string;
  name: string | null;
  role: string | null;
}

export interface SalaryBranch {
  id: string;
  name: string | null;
  ownership: string | null;
}

export interface SalaryListRow {
  userId: string;
  name: string;
  role: string;
  phoneNumber: string | null;
  status: string;
  isDeleted: boolean;
  salary: number;
  paymentDay: number | null;
  hiredAt: string | null;
  payer: SalaryPayer;
  payerExplicit: SalaryPayer | null;
  branch: SalaryBranch | null;
  balance: number;
  lastAccruedPeriod: string | null;
  nextPaymentDate: string | null;
  lastPayment: { amount: number; date: string | null; method: string | null } | null;
}

export interface SalaryList {
  scope: SalaryScope;
  branchId: string | null;
  rows: SalaryListRow[];
  totals: { count: number; balance: number; debt: number };
}

export interface SalaryListParams {
  scope: SalaryScope;
  /** Superadmin/admin `branch` ro'yxatida majburiy; menejerga kerak emas (o'z filiali — tokendan). */
  branchId?: string | null;
}

export interface SalaryEntry {
  id: string;
  kind: SalaryEntryKind;
  amount: number;
  balanceAfter: number;
  period: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  workedDays: number | null;
  periodDays: number | null;
  rate: number | null;
  paymentMethod: string | null;
  cashboxType: string | null;
  branchId: string | null;
  reversesEntryId: string | null;
  /** To'lov qaytarilgan (shu yozuvni qaytargan `reversal` bor). */
  reversed: boolean;
  comment: string | null;
  createdAt: string | null;
  createdBy: SalaryActor | null;
}

export interface SalaryAccountUser {
  id: string;
  name: string;
  role: string;
  status: string;
  salary: number;
  paymentDay: number | null;
  hiredAt: string | null;
  payer: SalaryPayer;
  payerExplicit: SalaryPayer | null;
  branch: SalaryBranch | null;
}

export interface SalaryAccount {
  user: SalaryAccountUser;
  balance: number;
  lastAccruedPeriod: string | null;
  nextPaymentDate: string | null;
  entries: SalaryEntry[];
}

export interface SalaryChange {
  id: string;
  kind: "initial" | "change";
  oldSalary: number | null;
  newSalary: number | null;
  oldPaymentDay: number | null;
  newPaymentDay: number | null;
  oldPayer: SalaryPayer | null;
  newPayer: SalaryPayer | null;
  oldHiredAt: string | null;
  newHiredAt: string | null;
  effectiveFrom: string | null;
  reason: string | null;
  createdAt: string | null;
  changedBy: SalaryActor | null;
}

export interface PaySalaryRequest {
  user_id: string;
  amount: number;
  method: SalaryPaymentMethod;
  /** Faqat `click` va Asosiy kassada (nomli karta); yo'q — Asosiy karta. */
  card_id?: string;
  comment?: string;
}

export interface AdjustSalaryRequest {
  user_id: string;
  /** Musbat — xodimga qo'shimcha (bonus, hisob xatosi), manfiy — ushlab qolish. 0 bo'lmaydi. */
  amount: number;
  comment: string;
}

export interface SalaryPaymentResult {
  entryId: string;
  userId: string;
  kind: SalaryEntryKind;
  amount: number;
  balanceAfter: number;
  /** Qoldiqdan ortiq to'landi — xodim avans oldi. */
  advance: boolean;
  /** Takroriy so'rov (o'sha `Idempotency-Key`) — to'lov ikkinchi marta yozilmadi. */
  idempotent: boolean;
}
