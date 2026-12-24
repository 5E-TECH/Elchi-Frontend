import type { PaymentRow } from "../pages/payments/components/patmentHistoryTable";
import { isPassThroughRow } from "../pages/payments/components/lib/passThrough";
import {
  buildRangeStart,
  groupBySource,
  rowDateValue,
  toIsoDate,
  toNumber,
  type FlowTotals,
  type PeriodKey,
  type PeriodStats,
} from "../pages/payments/components/lib/mainCashboxStats";

/**
 * `GET /finance/history/summary` namunasi: javob tarix qatorlaridan yasaladi — «Asosiy kassa» sahifasi 2026-12-24 gacha
 * butun ro'yxatni yuklab brauzerda qilgan hisob bilan AYNAN bir xil. Shu tufayli sahifa testlaridagi (unit, e2e,
 * ko'rinish) kutilgan raqamlar o'zgarmaydi: karta va manbalar o'sha qatorlardan chiqadi.
 *
 * Serverning o'zi (haqiqiy Postgres) xuddi shu qoida bilan Elchi-Backend `history-summary.pg.spec.ts` da solishtiriladi.
 */

/** Kirim / chiqim yig'indisi (`|amount|`, `operation_type` bo'yicha). O'tkazma izi (`pass_through`) kirmaydi. */
export const summarizeHistory = (items: readonly PaymentRow[] = []): FlowTotals =>
  items.reduce(
    (accumulator, item) => {
      if (isPassThroughRow(item)) return accumulator;
      const amount = Math.abs(toNumber(item.amount));
      if (item.operation_type === "income") accumulator.income += amount;
      else if (item.operation_type === "expense") accumulator.expense += amount;
      return accumulator;
    },
    { income: 0, expense: 0 },
  );

/** `fromDate` dan bugungacha (ikkala chet ham kiradi) bo'lgan qatorlar; sanasi yo'q yoki buzuq qator — kirmaydi. */
export const filterRowsFrom = (rows: readonly PaymentRow[], fromDate: string, now: Date = new Date()) => {
  const todayEnd = toIsoDate(now);
  return rows.filter((row) => {
    const rawDate = rowDateValue(row);
    if (!rawDate || !Number.isFinite(new Date(rawDate).getTime())) return false;
    const isoDate = toIsoDate(new Date(rawDate));
    return isoDate >= fromDate && isoDate <= todayEnd;
  });
};

/** «Bugun / Bu hafta / Bu oy» — har biri kirim, chiqim va sana oralig'i bilan. */
export const computePeriodStats = (
  rows: readonly PaymentRow[],
  now: Date = new Date(),
): Record<PeriodKey, PeriodStats> => {
  const to = toIsoDate(now);
  const stats = (key: PeriodKey): PeriodStats => {
    const from = buildRangeStart(key, now);
    return { ...summarizeHistory(filterRowsFrom(rows, from, now)), from, to };
  };
  return { today: stats("today"), week: stats("week"), month: stats("month") };
};

/** Server javobi (konvert bilan): `{ statusCode, message, data: { timezone, periods, month_sources } }`. */
export const historySummaryResponse = (rows: readonly unknown[] = [], now: Date = new Date()) => {
  const items = rows as readonly PaymentRow[];
  const periods = computePeriodStats(items, now);
  const monthRows = filterRowsFrom(items, periods.month.from, now);
  const sources = (operation: "income" | "expense") =>
    groupBySource(monthRows, operation).map(({ sourceType, amount }) => ({ source_type: sourceType, amount }));
  return {
    statusCode: 200,
    message: "Finance history summary",
    data: {
      timezone: "Asia/Tashkent",
      periods,
      month_sources: { income: sources("income"), expense: sources("expense") },
    },
  };
};

/** Sahifalangan ro'yxat javobi: `rows` — butun (iz juftlari yig'ilgan) ro'yxat, `page` / `limit` — so'rovdan. */
export const historyPageResponse = (
  rows: readonly unknown[],
  { page = 1, limit = 10 }: { page?: number | string; limit?: number | string } = {},
) => {
  const size = Number(limit);
  const current = Number(page);
  return {
    statusCode: 200,
    message: "Cashbox histories",
    data: {
      items: rows.slice((current - 1) * size, current * size),
      pagination: { total: rows.length, page: current, limit: size, totalPages: Math.ceil(rows.length / size) },
    },
  };
};
