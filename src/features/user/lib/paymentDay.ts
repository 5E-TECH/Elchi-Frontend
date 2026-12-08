import type { SalaryPayer } from "../../../entities/user/types/user";
import type { SelectOption } from "../../../shared/ui/primitives";
import { addDays, normalizeISODay, parseISODay } from "../../../shared/ui/primitives/date/calendarMath";

/**
 * XODIMNING «TO'LOV KUNI» (oylik maosh kuni) — 1 … 30.
 *
 * Ega qarori (2026-10-16): butun oylik kalendar o'rniga 1–30 kunlar ro'yxati (`Select`). Forma qiymati
 * avvalgidek satr («5», bo'sh — «»), API'ga avvalgidek `payment_day: Number(qiymat)` bo'lib ketadi
 * (`CreateUserForm`, `UpdateUserModal`). Saqlangan 31, 0, kasr yoki noto'g'ri qiymat ro'yxatda yo'q — maydon
 * bo'sh ko'rinadi, foydalanuvchi to'g'ri kunni tanlaydi (forma tekshiruvi 1–30 ni talab qiladi).
 */
export const PAYMENT_DAY_MIN = 1;
export const PAYMENT_DAY_MAX = 30;

/** «1» … «30» — qiymat va nom bir xil (forma qiymati satr). */
export const PAYMENT_DAY_OPTIONS: ReadonlyArray<SelectOption> = Array.from(
  { length: PAYMENT_DAY_MAX - PAYMENT_DAY_MIN + 1 },
  (_, index) => {
    const value = String(PAYMENT_DAY_MIN + index);
    return { value, label: value };
  },
);

/**
 * Forma / API qiymati → ro'yxatdagi qiymat: «5», 5, «05» → «5»; 31, 0, «15.5», «abc», bo'sh → `null`
 * (maydon bo'sh ko'rinadi, xato bermaydi).
 */
export const toPaymentDayOption = (raw: string | number | null | undefined): string | null => {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return null;
  const day = Number(text);
  return day >= PAYMENT_DAY_MIN && day <= PAYMENT_DAY_MAX ? String(day) : null;
};

/**
 * ─── ISHGA KIRGAN SANA (ega 2026-12-07) ─────────────────────────────────────
 *
 * Xodimning «Ishga kirgan sana» — kalendardan (`DateInput`), `YYYY-MM-DD`. Backend qoidasi bilan bir xil
 * (`identity-service/src/salary/salary-terms.ts`): 2000-01-01 dan bugun + 62 kungacha (yangi xodim keyingi oy
 * kelishi mumkin); «bugun» — Toshkent kuni (UTC+5, yozgi vaqt yo'q), brauzer mintaqasi emas. To'lov kuni sukut
 * bo'yicha shu sananing kuni (31 → 30) — `paymentDayFromHireDate`.
 */
export const HIRED_AT_MIN = "2000-01-01";
export const HIRED_AT_MAX_FUTURE_DAYS = 62;

/** Toshkent — doimiy UTC+5. */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Toshkentdagi bugungi kun `YYYY-MM-DD` (backend `tashkentDateKey` bilan bir xil). */
export const tashkentTodayISODay = (now: Date = new Date()): string =>
  new Date(now.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);

/** «Ishga kirgan sana» chegaralari: `min` — 2000-01-01, `max` — Toshkentdagi bugun + 62 kun. */
export const hiredAtBounds = (now: Date = new Date()): { min: string; max: string } => ({
  min: HIRED_AT_MIN,
  max: addDays(tashkentTodayISODay(now), HIRED_AT_MAX_FUTURE_DAYS),
});

/** Sana yaroqli va chegaralar ichida (bo'sh — `false`). */
export const isHiredAtInRange = (value: string | null | undefined, now: Date = new Date()): boolean => {
  const day = normalizeISODay(value);
  if (!day) return false;
  const { min, max } = hiredAtBounds(now);
  return day >= min && day <= max;
};

/**
 * Ishga kirgan sanadan to'lov kuni — forma qiymati («7»): oyning kuni, 31 → «30» (ro'yxat 1–30). Noto'g'ri yoki bo'sh
 * sana — `null` (to'lov kuni o'zgartirilmaydi). Backend `paymentDayFromHireDate` bilan bir xil.
 */
export const paymentDayFromHireDate = (hiredAt: string | null | undefined): string | null => {
  const parts = parseISODay(hiredAt);
  if (!parts) return null;
  return String(Math.min(Math.max(parts.d, PAYMENT_DAY_MIN), PAYMENT_DAY_MAX));
};

/**
 * ─── MAOSH SHARTLARI KIMDA (ega 2026-12-07) ─────────────────────────────────
 *
 * Maosh, to'lov kuni, «Maoshni kim to'laydi» va ishga kirgan sanani O'ZGARTIRISH — faqat superadmin (admin va
 * menejer yuborsa — 403). Yaratish va tahrirlash formasi shu ro'yxatlar bo'yicha maydonlarni ko'rsatadi.
 */

/** Maosh oladigan xodim rollari: «Ishga kirgan sana» shularda (market, investor, operator — yo'q). */
export const SALARY_STAFF_ROLES: readonly string[] = ["admin", "manager", "registrator", "logist", "courier"];

/** Filialda ishlay oladigan rollar — «Maoshni kim to'laydi» faqat shularda (admin va logist — doim HQ). */
export const SALARY_PAYER_ROLES: readonly string[] = ["courier", "manager", "registrator"];

export const isSalaryStaffRole = (role: string | null | undefined): boolean =>
  Boolean(role) && SALARY_STAFF_ROLES.includes(String(role));

export const isSalaryPayerRole = (role: string | null | undefined): boolean =>
  Boolean(role) && SALARY_PAYER_ROLES.includes(String(role));

/** Forma qiymati (`Select`): «auto» — API `null` (avtomatik: hamkor filial xodimi → filial, qolgani → HQ). */
export type SalaryPayerOption = "auto" | SalaryPayer;

export const SALARY_PAYER_OPTION_VALUES: readonly SalaryPayerOption[] = ["auto", "hq", "branch"];

/** API → forma: `hq` / `branch` o'zi, qolgani (`null`, yo'q, noma'lum) — «auto». */
export const toSalaryPayerOption = (value: unknown): SalaryPayerOption =>
  value === "hq" || value === "branch" ? value : "auto";

/** Forma → API: «auto» — `null`. */
export const fromSalaryPayerOption = (value: string | null | undefined): SalaryPayer | null =>
  value === "hq" || value === "branch" ? value : null;
