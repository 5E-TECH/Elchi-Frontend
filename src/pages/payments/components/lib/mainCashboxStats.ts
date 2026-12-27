import type { PaymentRow } from "../patmentHistoryTable";
import { historyRowDate } from "../../../../entities/payments/paymentCorrection";
import { isPassThroughRow } from "./passThrough";

/**
 * «ASOSIY KASSA» HISOBLARI — sahifadagi davr kartalari («Bugun / Bu hafta / Bu oy»), «Pul qayerdan keldi,
 * qayerga ketdi» bloki va «Kassa balansi» grafigi (kun oxiridagi qoldiq) uchun sof funksiyalar.
 *
 * Davr va manba JAMLARI serverda hisoblanadi (`entities/payments/financeHistorySummary`, 2026-12-24) — qoidasi eski
 * brauzer hisobi bilan AYNAN bir xil: sana — `payment_date` → `createdAt`, Toshkent kuni; hafta dushanbadan, oy
 * 1-kunidan; summa `|amount|`, yo'nalish `operation_type`. O'sha eski hisob testlarda namuna bo'lib qolgan
 * (`src/test/cashboxHistorySummary.ts`).
 */

export type PeriodKey = "today" | "week" | "month";

export const PERIOD_KEYS: readonly PeriodKey[] = ["today", "week", "month"];

export type FlowTotals = { income: number; expense: number };

export type PeriodStats = FlowTotals & {
  /** Davr boshi, `YYYY-MM-DD`. */
  from: string;
  /** Davr oxiri (bugun), `YYYY-MM-DD`. */
  to: string;
};

export const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** Mahalliy kalendar kuni, `YYYY-MM-DD`. */
export const toIsoDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/** `YYYY-MM-DD` → mahalliy yarim tun (noto'g'ri satr — `null`). */
export const parseIsoDate = (value: string): Date | null => {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
};

/**
 * Operatsiya sanasi (davr kartalari va jadval): `payment_date` → `createdAt` → `created_at`; «Tuzatilgan» (T6) —
 * tuzatish vaqti (`historyRowDate`, C1: yangi to'lov tuzatish paytida yozilgan, teskari yozuv bilan bir davrda).
 */
export const rowDateValue = (row: PaymentRow) => historyRowDate(row);

/** Davr boshi: bugun · shu hafta dushanbasi · oyning 1-kuni (eski `buildRangeStart`). */
export const buildRangeStart = (type: PeriodKey, now: Date = new Date()) => {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  if (type === "today") return toIsoDate(today);

  if (type === "week") {
    const weekStart = new Date(today);
    const weekday = weekStart.getDay();
    const diff = weekday === 0 ? 6 : weekday - 1;
    weekStart.setDate(weekStart.getDate() - diff);
    return toIsoDate(weekStart);
  }

  return toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1));
};

/** «Bugun / Bu hafta / Bu oy» oraliqlari (bugungacha), jamlarsiz — server javobi (`history/summary`) kelguncha. */
export const blankPeriods = (now: Date = new Date()): Record<PeriodKey, PeriodStats> => {
  const to = toIsoDate(now);
  const blank = (key: PeriodKey): PeriodStats => ({ income: 0, expense: 0, from: buildRangeStart(key, now), to });
  return { today: blank("today"), week: blank("week"), month: blank("month") };
};

export type SourceBucket = {
  sourceType: string;
  amount: number;
  /** Ulush, 0…100 (yo'nalish jamidan). */
  share: number;
};

/**
 * Manba summalari → ulushli qatorlar (kamayish tartibida; nol summa chizilmaydi). Ulush — shu yo'nalish jamidan.
 * Server hisobi (`history/summary` → `monthSources`) ham, qatorlardan yig'ilgani (`groupBySource`) ham shu yerdan.
 */
export const toSourceBuckets = (
  sources: readonly { sourceType: string; amount: number }[],
): SourceBucket[] => {
  const total = sources.reduce((sum, { amount }) => sum + amount, 0);
  return sources
    .filter(({ amount }) => amount > 0)
    .map(({ sourceType, amount }) => ({ sourceType, amount, share: total > 0 ? (amount / total) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount);
};

/**
 * «Pul qayerdan keldi, qayerga ketdi»: berilgan yo'nalishdagi qatorlar `source_type` bo'yicha, kamayish
 * tartibida. Kassalar orasidagi o'tkazmalar (`courier_payment`, `market_payment`, `branch_to_main`) o'z nomi
 * bilan qoladi — «xarajat» guruhiga qo'shilmaydi. O'tkazma izi (`pass_through` — pul kassaga kirmagan) kirmaydi.
 */
export const groupBySource = (rows: readonly PaymentRow[], operation: "income" | "expense"): SourceBucket[] => {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.operation_type !== operation || isPassThroughRow(row)) continue;
    const key = String(row.source_type ?? "").trim().toLowerCase() || "unknown";
    totals.set(key, (totals.get(key) ?? 0) + Math.abs(toNumber(row.amount)));
  }
  return toSourceBuckets([...totals.entries()].map(([sourceType, amount]) => ({ sourceType, amount })));
};

export type DailyBalancePoint = {
  /** `YYYY-MM-DD` (mahalliy kun). */
  date: string;
  /** Kun oxiridagi qoldiq (shu kunning oxirgi yozuvidagi `balance_after`; yozuv bo'lmasa — oldingi kunniki). */
  balance: number;
  income: number;
  expense: number;
};

type HistoryEntry = {
  time: number;
  order: number;
  balance: number | null;
  operation: string;
  amount: number;
  /** O'tkazma izi — kunlik kirim / chiqimga qo'shilmaydi (qoldiq zanjiri baribir yuradi). */
  passThrough: boolean;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** Kassa tarixi qatori: yaratilgan vaqti (qoldiq `balance_after` shu tartibda yoziladi). */
const toHistoryEntry = (value: unknown, index: number): HistoryEntry | null => {
  const row = asRecord(value);
  const raw = row.createdAt ?? row.created_at ?? row.payment_date;
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const time = new Date(raw).getTime();
  if (!Number.isFinite(time)) return null;
  const balance = row.balance_after === null || row.balance_after === undefined ? null : toNumber(row.balance_after, NaN);
  const id = Number(row.id);
  return {
    time,
    // Bir lahzadagi yozuvlar: kattaroq ID keyin yozilgan; ID bo'lmasa — javob tartibi (yangisi tepada).
    order: Number.isFinite(id) ? id : -index,
    balance: balance !== null && Number.isFinite(balance) ? balance : null,
    operation: String(row.operation_type ?? ""),
    amount: Math.abs(toNumber(row.amount)),
    passThrough: row.pass_through === true,
  };
};

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/**
 * «Kassa balansi» grafigi — kun oxiridagi qoldiq (`GET finance/cashbox/main` → `cashboxHistory`).
 *
 * Davr: sana filtri (`from` / `to`, ikkalasi ham) bo'lsa — shu oraliq (oxiri bugundan oshmaydi), bo'lmasa — oxirgi
 * `windowDays` kun. Har kun: o'sha kunning oxirgi yozuvidagi `balance_after`; yozuvsiz kun — oldingi kun qoldig'i
 * (davr boshidan oldingi oxirgi yozuv ham hisobga olinadi). Hali qoldig'i ma'lum bo'lmagan kunlar chizilmaydi.
 */
export const buildDailyBalanceSeries = (
  history: readonly unknown[],
  options: { from?: string; to?: string; now?: Date; windowDays?: number } = {},
): DailyBalancePoint[] => {
  const now = options.now ?? new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const filterEnd = options.from && options.to ? parseIsoDate(options.to) : null;
  const filterStart = options.from && options.to ? parseIsoDate(options.from) : null;
  const end = filterEnd && filterEnd < today ? filterEnd : today;
  const start = filterStart ?? addDays(end, -((options.windowDays ?? 30) - 1));
  if (start > end) return [];

  const entries = history
    .map(toHistoryEntry)
    .filter((entry): entry is HistoryEntry => entry !== null)
    .sort((a, b) => a.time - b.time || a.order - b.order);

  const startKey = toIsoDate(start);
  const byDay = new Map<string, HistoryEntry[]>();
  let carry: number | null = null;
  for (const entry of entries) {
    const key = toIsoDate(new Date(entry.time));
    if (key < startKey) {
      if (entry.balance !== null) carry = entry.balance;
      continue;
    }
    const list = byDay.get(key);
    if (list) list.push(entry);
    else byDay.set(key, [entry]);
  }

  const points: DailyBalancePoint[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const key = toIsoDate(day);
    const dayEntries = byDay.get(key) ?? [];
    let income = 0;
    let expense = 0;
    for (const entry of dayEntries) {
      // O'tkazma izi — kirim ham, chiqim ham emas.
      if (entry.operation === "income" && !entry.passThrough) income += entry.amount;
      else if (entry.operation === "expense" && !entry.passThrough) expense += entry.amount;
      if (entry.balance !== null) carry = entry.balance;
    }
    if (carry === null) continue;
    points.push({ date: key, balance: carry, income, expense });
  }
  return points;
};
