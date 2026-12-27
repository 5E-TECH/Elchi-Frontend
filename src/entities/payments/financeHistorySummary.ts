import { useQuery } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { shouldRetryQuery } from "../../shared/lib/queryRetry";

/**
 * KASSA TARIXI JAMLARI — `GET /finance/history/summary` (faqat o'qish; Elchi-Backend #1104).
 *
 * «Asosiy kassa» dagi «Bugun / Bu hafta / Bu oy» va «Pul qayerdan keldi, qayerga ketdi». Ilgari sahifa butun tarixni
 * (`limit=10000`) yuklab, jamlarni brauzerda hisoblardi; endi hisob serverda, ro'yxat esa sahifalab o'qiladi. Qoida
 * o'zgarmagan: sana — to'lov sanasi (bo'lmasa yaratilgan vaqti; «Tuzatilgan» yangi yozuv — tuzatish vaqti), Toshkent
 * kalendar kuni, hafta dushanbadan, oy 1-kunidan, bugungacha; `|amount|`; o'tkazma izi (`pass_through`) kirmaydi.
 *
 * Normalizator qat'iy: shakl buzuq bo'lsa — `null` (sahifa «—» ko'rsatadi, yolg'on nol chiqmaydi). So'rov
 * `silentError`: xatoni kartalarning o'zi ko'rsatadi. Kalit `cashbox` prefiksi ostida — to'lovdan keyin
 * `refreshCashboxQueries` yangilaydi.
 */

/** `entities/payments` dagi `cashbox` kaliti bilan bir xil (import — test mock'lari modulni butunlay almashtiradi). */
const CASHBOX_QUERY_KEY = "cashbox";

export type FinanceHistorySummaryParams = {
  from_date?: string;
  to_date?: string;
  cashbox_type?: string;
  payment_method?: string;
  card_id?: string;
};

export type HistoryPeriodKey = "today" | "week" | "month";

export type HistoryPeriodTotals = {
  /** Davr boshi va oxiri (bugun), `YYYY-MM-DD`. */
  from: string;
  to: string;
  income: number;
  expense: number;
};

export type HistorySourceAmount = { sourceType: string; amount: number };

export type FinanceHistorySummary = {
  periods: Record<HistoryPeriodKey, HistoryPeriodTotals>;
  /** Shu oy, yo'nalish bo'yicha: manba turlari summa kamayishi tartibida (nol summali manba yo'q). */
  monthSources: { income: HistorySourceAmount[]; expense: HistorySourceAmount[] };
};

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
  value && typeof value === "object" ? (value as UnknownRecord) : {};

const finite = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const parsePeriod = (value: unknown): HistoryPeriodTotals | null => {
  const row = asRecord(value);
  const income = finite(row.income);
  const expense = finite(row.expense);
  if (typeof row.from !== "string" || typeof row.to !== "string" || !row.from || !row.to) return null;
  return income === null || expense === null ? null : { from: row.from, to: row.to, income, expense };
};

const parseSources = (value: unknown): HistorySourceAmount[] | null => {
  if (!Array.isArray(value)) return null;
  const sources: HistorySourceAmount[] = [];
  for (const item of value) {
    const row = asRecord(item);
    const amount = finite(row.amount);
    if (typeof row.source_type !== "string" || !row.source_type || amount === null) return null;
    sources.push({ sourceType: row.source_type, amount });
  }
  return sources;
};

/** Shakl buzuq bo'lsa — `null` (bitta qiymat buzuq bo'lsa ham: yarim jamlar yolg'on xulosa beradi). */
export const normalizeHistorySummary = (response: unknown): FinanceHistorySummary | null => {
  const data = asRecord(asRecord(response).data);
  const periods = asRecord(data.periods);
  const sources = asRecord(data.month_sources);
  const today = parsePeriod(periods.today);
  const week = parsePeriod(periods.week);
  const month = parsePeriod(periods.month);
  const income = parseSources(sources.income);
  const expense = parseSources(sources.expense);
  if (!today || !week || !month || !income || !expense) return null;
  return { periods: { today, week, month }, monthSources: { income, expense } };
};

/** 403 da qayta urinilmaydi (ruxsat o'zgarmaydi), qolgani — ilova qoidasi (`shouldRetryQuery`). */
const retrySummary = (failures: number, error: unknown) =>
  asRecord(asRecord(error).response).status !== 403 && shouldRetryQuery(failures, error);

export const useFinanceHistorySummary = (params: FinanceHistorySummaryParams, enabled: boolean = true) =>
  useQuery({
    queryKey: [CASHBOX_QUERY_KEY, "history-summary", params],
    queryFn: () =>
      api.get(API_ENDPOINTS.FINANCE.HISTORY_SUMMARY, { params }).then((res) => res.data as unknown),
    select: normalizeHistorySummary,
    enabled,
    retry: retrySummary,
    meta: { silentError: true },
  });
