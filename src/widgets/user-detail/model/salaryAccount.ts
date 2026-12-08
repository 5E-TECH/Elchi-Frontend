import type { SalaryEntry } from "../../../entities/salary";

/**
 * Maosh hisobi bo'limi (ega 2026-12-07) — kimda va kimga ko'rinadi, qaysi yozuvni qaytarish mumkin.
 * Huquq backend'da (`GET finance/salaries/:user_id`: superadmin, admin, xodimning o'zi, menejer — o'z filiali
 * xodimlari); bu yerdagi tekshiruv faqat keraksiz so'rov yubormaslik va 403 da bo'limni jim yashirish uchun.
 */

/** Maoshli rollar — har birining maosh hisobi bor (adminlar ham). */
export const SALARIED_ROLES: ReadonlySet<string> = new Set([
  "superadmin",
  "admin",
  "manager",
  "registrator",
  "logist",
  "courier",
]);

/** Maosh hisobini so'rashga arziydigan ko'ruvchi: superadmin, admin, menejer (403 bo'lsa jim) yoki xodimning o'zi. */
export const canViewSalaryAccount = ({
  userRole,
  viewerRole,
  isSelf,
}: {
  userRole: string | null | undefined;
  viewerRole: string | null | undefined;
  isSelf: boolean;
}): boolean =>
  SALARIED_ROLES.has(String(userRole ?? "")) &&
  (isSelf || viewerRole === "superadmin" || viewerRole === "admin" || viewerRole === "manager");

/** Javobdagi HTTP status (axios xatosi); javob kelmagan bo'lsa `null`. */
export const salaryHttpStatus = (error: unknown): number | null => {
  if (typeof error !== "object" || error === null) return null;
  const status = (error as { response?: { status?: unknown } }).response?.status;
  return typeof status === "number" ? status : null;
};

/** 403 / 404 — ko'ruvchiga bu hisob ko'rinmaydi (yoki hisob yo'q): bo'lim umuman chizilmaydi. */
export const isHiddenSalaryError = (error: unknown): boolean => {
  const status = salaryHttpStatus(error);
  return status === 403 || status === 404;
};

/** Javob umuman kelmadi (tarmoq, vaqt tugadi) yoki 5xx — natija noma'lum, o'sha kalit bilan qayta urinish xavfsiz. */
export const isUnknownSalaryOutcome = (error: unknown): boolean => {
  const status = salaryHttpStatus(error);
  return status === null || status >= 500;
};

/**
 * «Qaytarish» — faqat qaytarilmagan TO'LOV. O'Z filial kassasidan to'langani qaytarilmaydi (backend 400): filial
 * kassasi faqat hamkor filialda qaytariladi; Asosiy kassa va bank — har doim.
 */
export const canReverseSalaryEntry = (entry: SalaryEntry, branchOwnership: string | null | undefined): boolean =>
  entry.kind === "payment" &&
  !entry.reversed &&
  (entry.cashboxType !== "branch" || branchOwnership === "partner");

export const SALARY_COMMENT_MIN = 3;
export const SALARY_COMMENT_MAX = 500;
/** Daftar yozuvi bilan bir xil yuqori chegara (`financial-balance/lib/manualEntry.ts`). */
export const SALARY_MAX_AMOUNT = 10_000_000_000;

/** Pul maydoni (`TextInput mode="money"`) qiymati — faqat raqamlar. */
export const parseSalaryAmount = (value: string): number => Number(value.replace(/\D/g, "") || 0);
