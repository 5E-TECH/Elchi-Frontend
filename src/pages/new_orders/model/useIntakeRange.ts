import { useCallback, useMemo } from "react";
import { useBusinessToday } from "../../../shared/lib/businessDay";
import type { ISODateRange } from "../../../shared/lib/dateRange";
import { useUrlDateRange } from "../../../shared/lib/urlState";

/** Backend bitta so'rovda ko'pi bilan shuncha ish kunini beradi (`INTAKE_HISTORY_MAX_DAYS`). */
export const INTAKE_HISTORY_DAYS = 366;

const DAY_MS = 24 * 60 * 60 * 1000;
const shiftDay = (day: string, delta: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10);

/**
 * Tanlangan qabul kunlari `min … today` ichiga keltiriladi: bo'sh — bugun, bittasi berilgan — o'sha kun, teskari —
 * almashtiriladi, kelajak yoki bir yildan eski (eski havola) — chegaraga. Backend 400 bermaydi.
 */
export const normalizeIntakeRange = (raw: ISODateRange, today: string, min: string): ISODateRange => {
  const first = raw.from || raw.to || today;
  const last = raw.to || raw.from || today;
  const clamp = (day: string) => (day < min ? min : day > today ? today : day);
  const [from, to] = first <= last ? [first, last] : [last, first];
  return { from: clamp(from), to: clamp(to) };
};

export type IntakeRange = {
  range: ISODateRange;
  /** Sukut: faqat bugungi ish kuni — so'rovga sana qo'shilmaydi (kunni server belgilaydi, kesh umumiy). */
  isToday: boolean;
  /** So'rov parametrlari: `{}` yoki `{ start_day, end_day }`. */
  params: { start_day?: string; end_day?: string };
  min: string;
  max: string;
  setRange: (next: ISODateRange) => void;
  reset: () => void;
};

const NO_DAYS: IntakeRange["params"] = {};
const TODAY: ISODateRange = { from: "", to: "" };
const RESETS = ["page"] as const;

/**
 * rW9GHdyU — «Qabul va yaratish» dagi sana (`?from=&to=`, ish kunlari): «Marketlar» ro'yxati va market sahifasidagi
 * «Qabul qilingan» bir xil kalitdan o'qiydi. Bugun URL'da turmaydi — ertaga ham «bugun» bo'lib ochiladi.
 */
export const useIntakeRange = (): IntakeRange => {
  const today = useBusinessToday();
  const min = shiftDay(today, 1 - INTAKE_HISTORY_DAYS);
  const [raw, setRaw] = useUrlDateRange(TODAY, { resets: RESETS });
  const range = useMemo(() => normalizeIntakeRange(raw, today, min), [min, raw, today]);
  const isToday = range.from === today && range.to === today;
  const params = useMemo(
    () => (isToday ? NO_DAYS : { start_day: range.from, end_day: range.to }),
    [isToday, range.from, range.to],
  );
  const setRange = useCallback(
    (next: ISODateRange) => setRaw(next.from === today && next.to === today ? TODAY : next),
    [setRaw, today],
  );
  const reset = useCallback(() => setRaw(TODAY), [setRaw]);
  return { range, isToday, params, min, max: today, setRange, reset };
};

/** Market sahifasidagi bo'limlar (`?tab=`). */
export type MarketOrdersTab = "waiting" | "received";
export const MARKET_ORDERS_TABS: readonly MarketOrdersTab[] = ["waiting", "received"];

/** O'tgan kun tanlangan ro'yxatdan market sahifasiga — shu kunlar bilan «Qabul qilingan» ochiladi. */
export const intakeHistoryHref = (marketId: string, { from, to }: ISODateRange) =>
  `/new-orders/${marketId}?${new URLSearchParams({ tab: "received", from, to }).toString()}`;
