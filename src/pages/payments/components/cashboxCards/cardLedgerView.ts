import type { CashboxCardLedgerDayTotal, CashboxCardLedgerRow } from "../../../../entities/payments/cashboxCards";
import { businessDayKey } from "../../../../shared/lib/businessDay";
import { getPaymentSourceTitle, isOrderLinkedSource } from "../paymentSourceType";

/**
 * KARTA KO'CHIRMASI QATORI (ega tasdiqlagan maket v3, 2026-12-19) — bank ko'chirmasi kabi:
 *
 *  - Sarlavha — KIMGA / NIMA: market yoki kuryer nomi, filial nomi, xarajat kategoriyasi, «Buyurtma №…»,
 *    ichki harakatda «X kartasiga» / «Naqd kassaga». Nomi kelmasa — manba yorlig'i.
 *  - Ostida — «tur · HH:MM · kim kiritgan» (tur sarlavhani takrorlasa tushib qoladi), izoh alohida qatorda.
 *  - Chapda rangli belgi — turi bo'yicha (market, kuryer, filial, xarajat, qaytarish, buyurtma, karta, naqd).
 */

type Translate = (key: string, options?: Record<string, unknown>) => string;

export type CardLedgerIcon = "market" | "courier" | "branch" | "expense" | "reversal" | "order" | "transfer" | "cash";

export type CardLedgerRowView = {
  icon: CardLedgerIcon;
  title: string;
  /** Manba / harakat turi; sarlavha bilan bir xil bo'lsa `null`. */
  typeLabel: string | null;
  /** Telefon qatori uchun qisqa tur (maket v3: «Filialdan o'tkazma»); yo'q bo'lsa `typeLabel`. */
  typeLabelShort: string | null;
  actor: string | null;
  comment: string | null;
};

export type CardLedgerViewer = {
  role?: string | null;
  /** Ko'chirma kassasi (`main` | `branch`) — `courier_payment` yorlig'i shunga qarab. */
  cashboxType?: string | null;
  /** Kartalar nomi (ichki harakat: `counterparty_card_id` → nom). */
  cardNames: ReadonlyMap<string, string>;
};

const HISTORY_ICON: Record<string, CardLedgerIcon> = {
  market_payment: "market",
  courier_payment: "courier",
  branch_to_main: "branch",
  payment_reversal: "reversal",
};

const historyView = (row: CashboxCardLedgerRow, t: Translate, viewer: CardLedgerViewer): CardLedgerRowView => {
  const source = row.source_type?.trim().toLowerCase() ?? "";
  const typeLabel = source
    ? getPaymentSourceTitle(source, t, {
        role: viewer.role,
        cashboxType: viewer.cashboxType,
        paymentMethod: row.payment_method,
      })
    : t(`cashboxCards.ledger.kind.${row.kind}`);
  const orderLinked = isOrderLinkedSource(source) && row.source_id;
  const counterparty =
    row.source_user?.name ??
    row.source_branch?.name ??
    (orderLinked ? t("v2Common.orderNumber", { id: row.source_id }) : null) ??
    row.expense_category_name;
  const title = counterparty ?? typeLabel;
  const reversalRef = source === "payment_reversal" && row.reverses_history_id ? `#${row.reverses_history_id}` : null;
  const type = title === typeLabel ? reversalRef : [typeLabel, reversalRef].filter(Boolean).join(" · ");
  const short =
    source === "branch_to_main" && type === typeLabel && row.payment_method !== "click_to_market"
      ? t("v2Common.sourceType.branchTransfer")
      : null;
  return {
    icon: HISTORY_ICON[source] ?? (orderLinked ? "order" : "expense"),
    title,
    typeLabel: type || null,
    typeLabelShort: short ?? (type || null),
    actor: row.created_by_user?.name ?? null,
    comment: row.comment,
  };
};

const movementView = (row: CashboxCardLedgerRow, t: Translate, viewer: CardLedgerViewer): CardLedgerRowView => {
  const kindLabel = t(`cashboxCards.ledger.kind.${row.kind}`);
  const transfer = row.kind === "transfer_in" || row.kind === "transfer_out";
  const cardName = row.counterparty_card_id ? (viewer.cardNames.get(row.counterparty_card_id) ?? null) : null;
  let title = kindLabel;
  let typeLabel: string | null = null;
  if (transfer && cardName) {
    title = t(row.kind === "transfer_out" ? "cashboxCards.ledger.toCard" : "cashboxCards.ledger.fromCard", { name: cardName });
    typeLabel = kindLabel;
  } else if (transfer && row.counterparty_card_id) {
    // Ro'yxatda yo'q (o'chirilgan) karta — sarlavha tur, ostida «o'chirilgan karta».
    typeLabel = t("cashboxCards.ledger.counterpartyUnknown");
  } else if (row.kind === "card_to_cash" || row.kind === "cash_to_card") {
    title = t(row.kind === "card_to_cash" ? "cashboxCards.ledger.toCash" : "cashboxCards.ledger.fromCash");
    // en: «To cash» / «To cash» — bir xil bo'lsa ostida takrorlanmaydi.
    typeLabel = title === kindLabel ? null : kindLabel;
  }
  return {
    icon: transfer ? "transfer" : "cash",
    title,
    typeLabel,
    typeLabelShort: typeLabel,
    actor: row.created_by_user?.name ?? null,
    comment: row.comment,
  };
};

export const cardLedgerRowView = (
  row: CashboxCardLedgerRow,
  t: Translate,
  viewer: CardLedgerViewer,
): CardLedgerRowView => (row.source === "movement" ? movementView(row, t, viewer) : historyView(row, t, viewer));

/** «Bekzod Ismatov» → «Bekzod I.» (telefon qatori, maket v3). */
export const shortPersonName = (name: string): string => {
  const [first, second] = name.trim().split(/\s+/);
  return second ? `${first} ${second.charAt(0).toUpperCase()}.` : (first ?? name);
};

export type CardLedgerDay = {
  key: string;
  rows: CashboxCardLedgerRow[];
  /** Kun jami (ishorali) — backend `day_totals` (butun davr); yo'q bo'lsa sahifadagi qatorlardan. */
  net: number;
};

const rowDayKey = (row: CashboxCardLedgerRow): string => {
  if (row.day_key) return row.day_key;
  const at = row.created_at ? new Date(row.created_at) : null;
  return at && !Number.isNaN(at.getTime()) ? businessDayKey(at) : "";
};

/** Qatorlarni ish kuni bo'yicha guruhlaydi (tartib saqlanadi — eng yangisi tepada). */
export const groupCardLedgerByDay = (
  rows: readonly CashboxCardLedgerRow[],
  dayTotals: Readonly<Record<string, CashboxCardLedgerDayTotal>>,
): CardLedgerDay[] => {
  const days: CardLedgerDay[] = [];
  for (const row of rows) {
    const key = rowDayKey(row);
    const last = days[days.length - 1];
    if (last && last.key === key) last.rows.push(row);
    else days.push({ key, rows: [row], net: 0 });
  }
  for (const day of days) {
    day.net = dayTotals[day.key]?.net ?? day.rows.reduce((sum, row) => sum + row.delta, 0);
  }
  return days;
};

const shiftDayKey = (key: string, days: number) => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/**
 * Kun sarlavhasi: «Bugun · 19 dekabr», «Kecha · 18 dekabr», «17 dekabr»; boshqa yil — «17 dekabr 2025».
 * `monthsOf` — `ui:date.monthsOf` (qaratqich kelishigi).
 */
export const cardLedgerDayLabel = (
  key: string,
  todayKey: string,
  t: Translate,
  labels: { today: string; yesterday: string; monthsOf: readonly string[] },
): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return "—";
  const [, year, month, day] = match;
  const monthName = labels.monthsOf[Number(month) - 1] ?? month;
  const date =
    year === todayKey.slice(0, 4)
      ? t("cashboxCards.ledger.dayLabel", { day: Number(day), month: monthName })
      : t("cashboxCards.ledger.dayLabelYear", { day: Number(day), month: monthName, year });
  if (key === todayKey) return `${labels.today} · ${date}`;
  if (key === shiftDayKey(todayKey, -1)) return `${labels.yesterday} · ${date}`;
  return date;
};
