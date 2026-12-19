// dizayn-v2: market-cashbox-my, courier-cashbox-my-all, courier-cashbox-my-transfers, courier-cashbox-my-transfers-ack, market-cashbox-my-corrected, courier-cashbox-my-transfers-corrected
// Menejer varianti: maket yo'q — eng yaqini market-cashbox-my (route-map roleNotes; «(maket yo'q) market-cashbox-my»).
import { memo, useCallback, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Eye,
  EyeOff,
  Inbox,
  Info,
  Landmark,
  MessageSquare,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import type { RootState } from "../../../app/config/store";
import { useCashBox } from "../../../entities/payments";
import { toDailyRange, useFinanceHistoryDaily } from "../../../entities/payments/financeDaily";
import {
  compareHistoryIdDesc,
  historyRowDate,
  isPaymentReversalRow,
  paymentCorrectionBadgeKind,
  toPaymentCorrection,
} from "../../../entities/payments/paymentCorrection";
import { cx } from "../../../shared/lib/cx";
import { toISODate } from "../../../shared/lib/dateRange";
import { businessToday } from "../../../shared/lib/businessDay";
import { formatDateTimeLocalized, toValidDate } from "../../../shared/lib/formatDateTime";
import {
  CURRENCY_LABEL,
  formatMoneyLocalized,
  formatNumberLocalized,
  formatPercentLocalized,
  formatSignedMoneyLocalized,
  resolveMoneyLanguage,
} from "../../../shared/lib/formatMoney";
import { useDashboard, type MarketSaleAmounts } from "../../../entities/dashboard";
import { useUrlDateRange, useUrlSort, useUrlState } from "../../../shared/lib/urlState";
import { scrollShellContentToTop, usePagination } from "../../../shared/lib/usePagination";
import {
  Badge,
  Button,
  Card,
  DataTable,
  DateRange,
  EmptyState,
  ErrorState,
  IconButton,
  PageHeader,
  Pagination,
  Pressable,
  QueryBoundary,
  Skeleton,
  SkeletonLines,
  SkeletonTable,
  Tabs,
  type DataTableColumn,
  type DataTableSort,
} from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";
import { ViewToggle, type ChartView } from "../../../shared/ui/charts";
import { formatRangeShort } from "../../../shared/ui/primitives/date/calendarMath";
import { readBranchName, readDisplayName } from "../../../widgets/header/model/userIdentity";
import FinanceHistoryDetailPopup from "./FinanceHistoryDetailPopup";
import { collapsePassThroughPairs, isPassThroughRow, passThroughView } from "./lib/passThrough";
import { PassThroughAmount, PassThroughBadge } from "./PassThroughBadge";
import type { PaymentHistoryActor, PaymentRow } from "./patmentHistoryTable";
import { getPaymentActorName } from "./paymentHistoryActor";
import {
  getPaymentMethodLabel,
  getPaymentSourceTitle,
  getViewerOperationType,
  isOrderLinkedSource,
} from "./paymentSourceType";
import { paymentAckAudienceOf, paymentAckKeys, toPaymentAck } from "./paymentAck";
import { PaymentAckBadge } from "./PaymentAckBadge";
import { PaymentCorrectionBadge } from "./PaymentCorrectionBadge";
import { correctionLabelTitle, replacementRefText, reversalRefText } from "./lib/paymentCorrectionView";
import ExpenseCategoryBadge from "./ExpenseCategoryBadge";
import { getExpenseCategoryName } from "./lib/expenseCategory";
import {
  ClosingSpark,
  MyBalanceDelta,
  MyBalanceTrend,
  MyCashFlow,
  isDailyAvailable,
  type DailyQueryState,
} from "./MyCashboxDaily";
import { BranchCashBreakdownCard, CourierCashBreakdownCard } from "./CashBreakdownCard";

/**
 * O'Z KASSAM — `/cash-box` (dizayn v2): market («To'lovlar»), kuryer («Kassa») va menejer (filial kassasi).
 *
 * Maketlar: `market-cashbox-my`, `courier-cashbox-my-all` / `courier-cashbox-my-transfers`; tafsilot oynasi —
 * `FinanceHistoryDetailPopup` (`market-cashbox-history-detail-dialog`, `courier-cashbox-history-detail`).
 * Menejerga maket yo'q — eng yaqini `market-cashbox-my` (ayni tuzilma, matnlari «Filial kassasi»).
 *
 * Tuzilma: sarlavha + sana oralig'i (bo'sh — «Barchasi»); «Umumiy balans» kartasi (balans + ko'z, izoh, «Kassa
 * egasi» / «Qarshi tomon» | «Kassa turi», «Bugun» kirim/chiqim chiziqlari); «Operatsiyalar tarixi» — tablar
 * «Barchasi» / «To'lov o'tkazmalari» (`sourceTypes`), jadval (telefonda kartalar), mijoz tomonida 10 tadan
 * sahifalash, qatordan tafsilot. Balans chizig'i, «kechaga nisbatan» / «davr boshiga nisbatan», «Kassa oqimi» / «Davr
 * oqimi» — `GET finance/history/daily` (qzjTMWPb, `MyCashboxDaily.tsx`); kuryerda chiziq telefonda yashirin (maket).
 * «Filialga topshirildi» grafigi («Taklif») API'da yo'q — chizilmaydi.
 *
 * Ma'lumot: `GET finance/cashbox/my-cashbox` — `{ cashbox, cashboxHistory }`; sana `YYYY-MM-DD` (backend Toshkent
 * kuni deb oladi, C2 / CODE-22). «Bugun» bloki filtrga bog'liq emas: asosiy so'rov bugunni to'liq qamrasa (tab
 * «Barchasi», oraliq bugunni o'z ichiga oladi) — o'sha javob, aks holda bugungi kun so'rovi (bir xil kalit —
 * React Query bitta so'rov yuboradi).
 *
 * Yo'nalish ko'ruvchi nuqtai nazaridan (`getViewerOperationType`, ega qarori D2, 2026-10-17): marketning o'z
 * kassasida HQ → market o'tkazmasi (`market_payment`) — «Chiqim −» (market balansi = Elchining qarzi, to'lov uni
 * kamaytiradi; backend ham market kassasiga `expense` yozadi). Tafsilot oynasi ham shu yo'nalishni ko'rsatadi.
 *
 * T6 «To'lov tuzatish» (XXyAZ9ge, maketlar `market-cashbox-my-corrected`, `courier-cashbox-my-transfers-corrected`;
 * menejer — maket yo'q, eng yaqini `market-cashbox-my-corrected`): tuzatish belgisi sarlavhadan keyin (kuryer
 * telefonida — uchinchi qator oxirida, kvitansiya javobidan oldin), teskari yozuv ostida izoh (= sabab) o'rniga
 * «#4498 · summa tahrirlandi» / «#4512 qaytarildi · {kim}», «Tuzatilgan» da « · #4498 o'rniga». «To'lov
 * o'tkazmalari» tabi `payment_reversal` ni ham so'raydi. «Tuzatilgan» sanasi va tartibi — tuzatish vaqti
 * (`historyRowDate`, C1). Summa va balans o'zgarmaydi (ega qarori).
 */

type CashboxRole = "market" | "manager" | "courier";
type HistoryTab = "all" | "payments";
type Direction = "income" | "expense";

/**
 * «To'lov o'tkazmalari» (Oldi-berdi) manbalari — backend `sourceTypes`. T6: teskari yozuv (`payment_reversal`) ham —
 * aks holda qaytarilgan to'lovning teskari yozuvi bu tabda ko'rinmaydi (maket `courier-cashbox-my-transfers-corrected`).
 */
const PAYMENT_HISTORY_SOURCE_TYPES = "courier_payment,market_payment,branch_to_main,payment_reversal";

const PAGE_SIZE = 10;
const MASK = "••••••";
const DEFAULT_SORT: DataTableSort = { key: "date", direction: "desc" };
const SORT_COLUMNS = ["date", "amount"] as const;
const HISTORY_TABS: readonly HistoryTab[] = ["all", "payments"];
const RESETS_PAGE = ["page"] as const;

const EXPECTED_CASHBOX_TYPE: Record<CashboxRole, string> = {
  market: "markets",
  manager: "branch",
  courier: "couriers",
};

const ROLE_ICON: Record<CashboxRole, LucideIcon> = {
  market: Store,
  manager: Landmark,
  courier: Truck,
};

const ROLE_CASHBOX_KEY: Record<CashboxRole, string> = {
  market: "v2Common.cashbox.market",
  manager: "v2Common.cashbox.branch",
  courier: "v2Common.cashbox.courier",
};

type CashboxResponse = {
  data?: {
    cashbox?: Record<string, unknown> | null;
    myCashbox?: Record<string, unknown> | null;
    cashboxHistory?: Record<string, unknown>[];
  };
};

const toNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toOptionalString = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined;
  const text = String(value);
  return text ? text : undefined;
};

/** Saralash vaqti (xom qator): `payment_date` → `createdAt`; «Tuzatilgan» — tuzatish vaqti (T6, C1). */
const getHistoryDate = (item: Record<string, unknown>) =>
  historyRowDate({
    correction: item["correction"],
    payment_date: toOptionalString(item["payment_date"]),
    createdAt: toOptionalString(item["createdAt"]),
    created_at: toOptionalString(item["created_at"]),
  });

const rowDate = (row: PaymentRow) => historyRowDate(row);

const rowTime = (row: PaymentRow) => {
  const time = Date.parse(rowDate(row));
  return Number.isFinite(time) ? time : 0;
};

const asActor = (value: unknown): PaymentHistoryActor | null =>
  value && typeof value === "object" ? (value as PaymentHistoryActor) : null;

const getCashboxRecord = (response: CashboxResponse | undefined) =>
  response?.data?.cashbox ?? response?.data?.myCashbox ?? null;

/**
 * Javob qatorlari → `PaymentRow` (yangisi tepada). Boshqa kassa qatori tashlanadi (rol kassasi turi bo'yicha),
 * yo'nalish — ko'ruvchi nuqtai nazaridan (D2), summa — musbat (ishora yo'nalishda).
 */
const toPaymentRows = (response: CashboxResponse | undefined, role: CashboxRole): PaymentRow[] => {
  const cashbox = getCashboxRecord(response) as { id?: unknown; cashbox_type?: string } | null;
  const history = Array.isArray(response?.data?.cashboxHistory) ? response.data.cashboxHistory : [];
  const expectedType = EXPECTED_CASHBOX_TYPE[role];

  return [...history]
    .sort((left, right) => {
      const leftDate = Date.parse(getHistoryDate(left));
      const rightDate = Date.parse(getHistoryDate(right));
      // Teng vaqt (tuzatish: teskari yozuv va yangi to'lov bir tranzaksiyada) — katta ID tepada (T6, C1).
      return (
        (Number.isFinite(rightDate) ? rightDate : 0) - (Number.isFinite(leftDate) ? leftDate : 0) ||
        compareHistoryIdDesc(left["id"], right["id"])
      );
    })
    .filter((item) => {
      const rowCashbox = item["cashbox"] as { cashbox_type?: string } | undefined;
      const rowCashboxType = String(item["cashbox_type"] ?? rowCashbox?.cashbox_type ?? cashbox?.cashbox_type ?? "");
      return !rowCashboxType || rowCashboxType === expectedType;
    })
    .map((item, index): PaymentRow => {
      const amount = toNumber(item["amount"]);
      const sourceType = String(item["source_type"] ?? item["type"] ?? "");
      const operation =
        getViewerOperationType(
          { operation_type: toOptionalString(item["operation_type"]), source_type: sourceType },
          role,
        ) ?? (amount >= 0 ? "income" : "expense");
      const createdByUser = asActor(item["created_by_user"] ?? item["createdByUser"]);

      return {
        id: String(item["id"] ?? `${index}-${item["createdAt"] ?? item["payment_date"] ?? "row"}`),
        amount: Math.abs(amount),
        operation_type: operation,
        cashbox_id: toOptionalString(item["cashbox_id"]) ?? (cashbox?.id ? String(cashbox.id) : undefined),
        source_type: sourceType || undefined,
        source_id: toOptionalString(item["source_id"]),
        cashbox_type: toOptionalString(item["cashbox_type"]) ?? cashbox?.cashbox_type,
        created_by: toOptionalString(item["created_by"]),
        created_by_user: createdByUser,
        createdByUser,
        source_user: asActor(item["source_user"] ?? item["sourceUser"]),
        payment_method: toOptionalString(item["payment_method"] ?? item["method"]),
        payment_date:
          toOptionalString(item["payment_date"]) ??
          toOptionalString(item["createdAt"]) ??
          toOptionalString(item["created_at"]),
        comment: toOptionalString(item["comment"]),
        payment_ack: toPaymentAck(item["payment_ack"]),
        // T6 — tuzatish belgisi va tafsilotdagi blok uchun.
        transfer_id: toOptionalString(item["transfer_id"]) ?? null,
        reverses_history_id: toOptionalString(item["reverses_history_id"]) ?? null,
        correction: toPaymentCorrection(item["correction"]),
        // P0 63HO6cBU (BE PR-A): filial kassasi oyog'i — sarlavha (usul yashirilgan bo'lsa) uchun.
        branch_leg: item["branch_leg"] === true ? true : undefined,
        // O'tkazma izi (BE #800; menejer filial kassasida): jamilarga kirmaydi, ro'yxatda juft — bitta qator.
        pass_through: item["pass_through"] === true ? true : undefined,
        pass_through_pair_id: toOptionalString(item["pass_through_pair_id"]) ?? null,
        // Menejer (filial kassasi) qo'lda chiqimining xarajat kategoriyasi — Elchi Pochta №1.
        expense_category_id: toOptionalString(item["expense_category_id"]) ?? null,
        expense_category_name: toOptionalString(item["expense_category_name"]) ?? null,
        // J2LZT8tG: kechikkan tuzatish ta'sir qilgan qatorda qayta hisoblangan qoldiq.
        balance_after:
          item["restated_balance_after"] !== undefined && item["restated_balance_after"] !== null
            ? toNumber(item["restated_balance_after"])
            : item["balance_after"] === undefined || item["balance_after"] === null
              ? undefined
              : toNumber(item["balance_after"]),
        createdAt: item["createdAt"] as string | undefined,
        created_at: item["created_at"] as string | undefined,
        cashbox: item["cashbox"] as PaymentRow["cashbox"],
        user: null,
      };
    });
};

/** Mahalliy kalendar kuni (`formatDateTimeLocalized` dagi «Bugun» bilan bir xil qoida). */
const rowDay = (row: PaymentRow) => {
  const date = toValidDate(rowDate(row));
  return date ? toISODate(date) : "";
};

type TodayTotals = { income: number; expense: number };

/** «Bugun» kirim / chiqimi. O'tkazma izi (`pass_through` — pul kassaga kirmagan) kirmaydi. */
const sumToday = (rows: PaymentRow[], today: string): TodayTotals =>
  rows.reduce<TodayTotals>(
    (acc, row) => {
      if (rowDay(row) !== today || isPassThroughRow(row)) return acc;
      const amount = Math.abs(toNumber(row.amount));
      if (row.operation_type === "income") acc.income += amount;
      else if (row.operation_type === "expense") acc.expense += amount;
      return acc;
    },
    { income: 0, expense: 0 },
  );

/* ─── «Bugun» bloki: Kirim / Chiqim chiziqlari (maket `courier-cashbox-my-all`, telefon kartasi) ───────── */

const TodayBars = ({
  totals,
  unavailable = false,
  language,
}: {
  totals: TodayTotals | null;
  /** So'rov yiqildi va oldingi qiymat yo'q — summalar o'rnida «—» (0 deb ko'rsatilmaydi). */
  unavailable?: boolean;
  language: string;
}) => {
  const { t } = useTranslation("payments");

  if (!totals && unavailable) {
    return (
      <dl className="m-0 flex min-w-0 flex-col gap-2 text-[13px]">
        {(["income", "expense"] as const).map((key) => (
          <div key={key} className="flex items-center justify-between gap-2">
            <dt className="text-text-muted">{t(`v2MyCashbox.balance.${key}`)}</dt>
            <dd className="m-0 font-semibold text-text-muted">—</dd>
          </div>
        ))}
      </dl>
    );
  }

  if (!totals) {
    return (
      <div className="flex flex-col gap-3" aria-hidden="true">
        <Skeleton width="100%" height={8} />
        <Skeleton width="70%" height={8} />
      </div>
    );
  }

  const max = Math.max(totals.income, totals.expense, 1);
  const incomeText = formatSignedMoneyLocalized(totals.income, { language });
  const expenseText = formatSignedMoneyLocalized(-totals.expense, { language });
  const bars: Array<{ key: Direction; label: string; text: string; value: number; color: string; tone: string }> = [
    {
      key: "income",
      label: t("v2MyCashbox.balance.income"),
      text: incomeText,
      value: totals.income,
      color: "bg-chart-1",
      tone: "text-success-fg",
    },
    {
      key: "expense",
      label: t("v2MyCashbox.balance.expense"),
      text: expenseText,
      value: totals.expense,
      color: "bg-chart-8",
      tone: "text-danger-fg",
    },
  ];

  return (
    <div
      role="img"
      aria-label={t("v2MyCashbox.balance.todayLabel", { income: incomeText, expense: expenseText })}
      className="flex min-w-0 flex-col gap-3"
    >
      {bars.map((bar) => (
        <div key={bar.key} className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px] text-text-muted">
              <span aria-hidden="true" className={cx("size-2.5 shrink-0 rounded-[3px]", bar.color)} />
              {bar.label}
            </span>
            {/* Nol summa ishorasiz («0 so'm») — rangsiz: rang faqat yo'nalish bor bo'lsa. */}
            <span className={cx("whitespace-nowrap text-sm font-semibold", bar.value > 0 ? bar.tone : "text-text")}>
              {bar.text}
            </span>
          </div>
          <span
            aria-hidden="true"
            className={cx("block h-2 rounded-full", bar.color)}
            style={{ width: `max(${(bar.value / max) * 100}%, 4px)` }}
          />
        </div>
      ))}
    </div>
  );
};

/* ─── «Umumiy balans» kartasi ───────────────────────────────────────────────────────────────────────── */

type BalanceCardProps = {
  role: CashboxRole;
  balance: number;
  ownerName: string;
  today: TodayTotals | null;
  todayUnavailable: boolean;
  language: string;
  daily: DailyQueryState;
  /** Tarix qatorlari — sharshara manbalari uchun. */
  rows: readonly PaymentRow[];
  /**
   * Faqat market (Dilshod 2026-12-11, maket «Market To'lovlar», 1A + 2A): katta son — «Tasdiqlangan summa», ostida
   * «Sotilgan buyurtmalar summasi · N ta» va tasdiqlangan / kutmoqda chizig'i — HQ «Hisob-kitob holati» kartasi va
   * market bosh sahifasi bilan AYNI hisob (`myStat.amounts`). `undefined` — yuklanmoqda, `null` — olinmadi.
   * Kassa balansi grafigi va «kechaga nisbatan» marketda yo'q (3-xil raqam chiqmasin).
   */
  marketSale?: MarketSaleAmounts | null;
};

/** «48» yoki filiallar turlicha bo'lsa «24–72». */
const marketHoursText = (sale: MarketSaleAmounts) =>
  sale.confirmHoursMin === sale.confirmHoursMax
    ? String(sale.confirmHoursMax)
    : `${sale.confirmHoursMin}–${sale.confirmHoursMax}`;

/** Market kartasi: sotilganlar qatori va tasdiqlangan / kutmoqda chizig'i (HQ `HqMarketSaleSummary` bilan bir xil). */
const MarketSaleSummary = ({ sale, hidden, language }: { sale: MarketSaleAmounts; hidden: boolean; language: string }) => {
  const { t } = useTranslation("payments");
  const shown = (value: number) => (hidden ? MASK : formatMoneyLocalized(value, { language }));
  const confirmedPart = Math.min(Math.max(sale.confirmed, 0), Math.max(sale.soldNet, 0));
  const waiting = Math.max(0, sale.soldNet - confirmedPart);
  const share = sale.soldNet > 0 ? (confirmedPart / sale.soldNet) * 100 : 0;
  return (
    <div className="flex flex-col gap-2" data-testid="market-cashbox-sale">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm font-semibold text-text">
        <span>
          {t("v2CashDetail.settlement.hqMarket.sold", { count: formatNumberLocalized(sale.soldCount, { language }) })}
        </span>
        <span className="whitespace-nowrap" data-testid="market-cashbox-sold">
          {shown(sale.soldNet)}
        </span>
      </div>
      {sale.soldNet > 0 ? (
        <>
          <div
            role="meter"
            aria-label={t("v2CashDetail.settlement.hqMarket.meterLabel")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(share * 10) / 10}
            className="h-2.5 overflow-hidden rounded-full bg-action-soft"
          >
            <span className="block h-full rounded-full bg-chart-1" style={{ width: `${share}%` }} />
          </div>
          <ul className="m-0 flex list-none flex-wrap justify-between gap-x-4 gap-y-1 p-0 text-[13px] text-text-muted">
            <li className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-chart-1" />
              {t("v2CashDetail.settlement.hqMarket.confirmedShare", { share: formatPercentLocalized(share) })}
            </li>
            <li className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-action-soft ring-1 ring-inset ring-border" />
              {t("v2CashDetail.settlement.hqMarket.waiting", { hours: marketHoursText(sale), amount: shown(waiting) })}
            </li>
          </ul>
        </>
      ) : null}
    </div>
  );
};

const BalanceCard = ({
  role,
  balance,
  ownerName,
  today,
  todayUnavailable,
  language,
  daily,
  rows,
  marketSale,
}: BalanceCardProps) => {
  const { t } = useTranslation("payments");
  const [visible, setVisible] = useState(true);
  const [view, setView] = useState<ChartView>("chart");
  const isMarket = role === "market";
  const dailyAvailable = !isMarket && isDailyAvailable(daily);
  const dailyRange = !isMarket && daily.data ? formatRangeShort({ from: daily.data.from, to: daily.data.to }) : null;
  const titleId = useId();
  const todayId = useId();
  const OwnerIcon = ROLE_ICON[role];
  const currency = CURRENCY_LABEL[resolveMoneyLanguage(language)];
  const note = role === "manager" || isMarket ? null : t(`v2MyCashbox.balance.note.${role}`);
  // Market: katta son — toggle yoqiq bo'lsa tasdiqlangan, o'chiq bo'lsa sotilgan (HQ kartasidagidek).
  const marketHeadline =
    marketSale == null ? null : marketSale.confirmEnabled ? marketSale.confirmed : marketSale.soldNet;
  const headline = isMarket ? marketHeadline : balance;

  return (
    <Card as="section" padding="none" aria-labelledby={titleId}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(280px,360px)] max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4 p-5 max-md:gap-3.5 max-md:p-4">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-0.5">
              <h2 id={titleId} className="text-base font-bold text-text">
                {t(isMarket ? "v2MyCashbox.balance.marketTitle" : "v2MyCashbox.balance.title")}
              </h2>
              <p className="text-[13px] text-text-muted">
                {t(isMarket ? "v2MyCashbox.balance.marketHint" : `v2MyCashbox.balance.hint.${role}`)}
                {dailyRange ? ` · ${t("v2Daily.my.balanceChart", { range: dailyRange })}` : ""}
              </p>
            </div>
            {dailyAvailable && daily.data ? (
              <span className={role === "courier" ? "max-md:hidden" : undefined}>
                <ViewToggle value={view} onChange={setView} ariaLabel={t("v2Daily.my.viewLabel")} />
              </span>
            ) : null}
          </div>

          {/* Yuklanayotganda (undefined) yorliq yo'q — toggle holati hali noma'lum. */}
          {isMarket && marketSale !== undefined ? (
            <span className="-mb-2 text-[13px] font-semibold text-text-muted" data-testid="market-cashbox-headline-label">
              {marketSale?.confirmEnabled === false
                ? t("v2MyCashbox.balance.marketSoldLabel", {
                    count: formatNumberLocalized(marketSale.soldCount, { language }),
                  })
                : t("v2MyCashbox.balance.marketConfirmedLabel")}
            </span>
          ) : null}

          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <span
              data-balance-value=""
              className="whitespace-nowrap text-[28px] leading-9 font-bold tracking-[-.01em] text-text proportional-nums max-md:text-[22px] max-md:leading-[30px]"
            >
              {isMarket && marketSale === undefined ? (
                <span data-testid="market-cashbox-headline-loading">
                  <Skeleton width={160} height={28} />
                </span>
              ) : headline === null ? (
                <span aria-label={t("v2CashDetail.settlement.hqMarket.unavailable")}>—</span>
              ) : visible ? (
                <>
                  {formatMoneyLocalized(headline, { language, withCurrency: false })}
                  <span className="ml-1 text-sm font-semibold tracking-normal text-text-muted max-md:text-[13px]">
                    {currency}
                  </span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">{MASK}</span>
                  <span className="sr-only">{t("v2MyCashbox.balance.hidden")}</span>
                </>
              )}
            </span>
            <IconButton
              size="sm"
              variant="secondary"
              icon={visible ? Eye : EyeOff}
              label={t(visible ? "v2MyCashbox.balance.hide" : "v2MyCashbox.balance.show")}
              aria-pressed={!visible}
              onClick={() => setVisible((value) => !value)}
            />
          </div>

          {isMarket ? (
            <>
              <span className="-mt-2 text-xs text-text-muted" data-testid="market-cashbox-headline-hint">
                {marketSale === undefined
                  ? null
                  : marketSale === null
                    ? t("v2CashDetail.settlement.hqMarket.unavailable")
                    : marketSale.confirmEnabled
                      ? t("v2MyCashbox.balance.marketConfirmedHint", { hours: marketHoursText(marketSale) })
                      : t("v2CashDetail.settlement.hqMarket.soldHint", {
                          count: formatNumberLocalized(marketSale.soldCount, { language }),
                        })}
              </span>
              {marketSale && marketSale.confirmEnabled ? (
                <MarketSaleSummary sale={marketSale} hidden={!visible} language={language} />
              ) : null}
            </>
          ) : (
            <>
              <MyBalanceDelta query={daily} role={role} hidden={!visible} language={language} />

              <div className={role === "courier" ? "min-w-0 max-md:hidden" : "min-w-0"}>
                <MyBalanceTrend query={daily} view={view} hidden={!visible} />
              </div>
            </>
          )}

          {/* Kuryer telefonda grafik o'rnida — chiziq (maket `courier-cashbox-my-all`, «kechaga nisbatan» ostida). */}
          {role === "courier" && visible && !daily.isError && daily.data ? (
            <ClosingSpark
              days={daily.data.days}
              name={t("v2MyCashbox.balance.title")}
              caption={t("v2Daily.sparkCaption")}
              language={language}
              className="md:hidden"
            />
          ) : null}

          {note ? (
            <p className="flex items-start gap-2 text-xs text-text-subtle">
              <Info aria-hidden="true" size={16} className="mt-px shrink-0" />
              <span>{note}</span>
            </p>
          ) : null}

          <dl className="m-0 grid grid-cols-[minmax(110px,40%)_minmax(0,1fr)] gap-x-4 gap-y-2.5 rounded-xl bg-sunken px-4 py-3 text-sm">
            <dt className="text-text-muted">{t("v2MyCashbox.balance.owner")}</dt>
            <dd className="m-0 flex min-w-0 items-center gap-2 font-semibold text-text">
              <OwnerIcon aria-hidden="true" size={16} className="shrink-0 text-text-muted" />
              <span className="min-w-0 break-words">{ownerName}</span>
            </dd>
            {role === "market" ? (
              <>
                <dt className="text-text-muted">{t("v2MyCashbox.balance.counterparty")}</dt>
                <dd className="m-0 min-w-0 font-semibold text-text">{t("v2MyCashbox.balance.counterpartyHq")}</dd>
              </>
            ) : (
              <>
                <dt className="text-text-muted">{t("v2MyCashbox.balance.cashboxType")}</dt>
                <dd className="m-0 min-w-0 font-semibold text-text">{t(ROLE_CASHBOX_KEY[role])}</dd>
              </>
            )}
          </dl>
        </div>

        <section
          aria-labelledby={todayId}
          className="flex min-w-0 flex-col gap-3 border-l border-border p-5 max-lg:border-l-0 max-lg:border-t max-md:p-4"
        >
          <h3 id={todayId} className="text-sm font-semibold text-text">
            {t("v2MyCashbox.balance.today")}
          </h3>
          <TodayBars totals={today} unavailable={todayUnavailable} language={language} />
          {isMarket ? null : (
            <MyCashFlow query={daily} rows={rows} role={role} hidden={!visible} language={language} />
          )}
        </section>
      </div>
    </Card>
  );
};

/* ─── Sahifa ────────────────────────────────────────────────────────────────────────────────────────── */

const MyCashboxPage = () => {
  const { t, i18n } = useTranslation("payments");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const roleState = useSelector((state: RootState) => state.role);
  const profile = useSelector((state: RootState) => state.user.user);
  const { useGetCashboxMyCashbox } = useCashBox();
  const isPhone = useIsPhone();

  const role: CashboxRole =
    roleState.role === "market" ? "market" : roleState.role === "manager" ? "manager" : "courier";
  const isCourier = role === "courier";

  // Market kartasi summalari — market bosh sahifasi bilan bitta manba (`myStat.amounts`, hamma vaqt bo'yicha).
  const { getDashboard } = useDashboard();
  // Kesh doirasi bosh sahifadagi bilan bir xil (`rol:userId`) — bir brauzerda boshqa market kirsa eski raqam chiqmaydi;
  // sahifa har ochilganda yangidan so'raladi (to'lovdan keyin 30 s eski raqam qolmasin).
  const marketSaleQuery = getDashboard(
    undefined,
    role === "market",
    `${roleState.role ?? "unknown"}:${profile?.id ?? "unknown"}`,
    { refetchOnMount: "always" },
  );
  const marketSale: MarketSaleAmounts | null | undefined =
    role !== "market" || marketSaleQuery.isPending
      ? undefined
      : (marketSaleQuery.data?.data?.myStat?.amounts ?? null);

  // Filtr, saralash va sahifa URL'da — buyurtma tafsilotidan qaytilganda joyida (ega 2026-12-19).
  const [{ from: dateFrom, to: dateTo }, changeDates] = useUrlDateRange(undefined, { resets: RESETS_PAGE });
  const [historyTab, changeTab] = useUrlState<HistoryTab>("history", "all", { allowed: HISTORY_TABS, resets: RESETS_PAGE });
  const [sort, changeSort] = useUrlSort("sort", DEFAULT_SORT, SORT_COLUMNS, { resets: RESETS_PAGE });
  const { page, setPage } = usePagination({ key: "cashbox", defaultLimit: PAGE_SIZE });
  const [selectedRow, setSelectedRow] = useState<PaymentRow | null>(null);
  // Sahifa almashganda tarix kartasining boshi ko'rinsin (D-03; karta balans kartasi ostida).
  const historyCardRef = useRef<HTMLElement>(null);
  const handlePageChange = (next: number) => {
    setPage(next);
    scrollShellContentToTop(historyCardRef.current);
  };

  // C2 / CODE-22: sana oddiy `YYYY-MM-DD` — backend uni Toshkent kuni
  // (00:00–23:59:59.999, +05:00) deb oladi. Ilgari `T00:00:00.000Z` (UTC)
  // qo'shilardi va Toshkent bo'yicha 00:00–05:00 dagi yozuv oldingi kunga tushardi.
  const params = useMemo(
    () => ({
      ...(dateFrom && { fromDate: dateFrom }),
      ...(dateTo && { toDate: dateTo }),
      ...(historyTab === "payments" && { sourceTypes: PAYMENT_HISTORY_SOURCE_TYPES }),
    }),
    [dateFrom, dateTo, historyTab],
  );

  // «Bugun» bloki: asosiy javob bugunni to'liq qamrasa — o'sha so'rov (kalit bir xil), aks holda bugungi kun.
  const today = businessToday();
  const coversToday = historyTab === "all" && (!dateFrom || dateFrom <= today) && (!dateTo || dateTo >= today);
  const todayParams = useMemo(
    () => (coversToday ? params : { fromDate: today, toDate: today }),
    [coversToday, params, today],
  );

  const historyQuery = useGetCashboxMyCashbox(params);
  const todayQuery = useGetCashboxMyCashbox(todayParams);
  const historyData = historyQuery.data as CashboxResponse | undefined;
  // Ro'yxat qatorlari (saralashsiz) — tafsilot oynasi «Bog'liq yozuv» ni shu yerdan topadi (kvitansiya javobi saqlanadi).
  const historyRows = useMemo(() => toPaymentRows(historyData, role), [historyData, role]);

  // qzjTMWPb: balans chizig'i va oqimi. Sana tanlanmasa — kuryerda 8 kun (maket), boshqalarda 14 kun.
  const dailyParams = useMemo(() => {
    const range = toDailyRange({ from: dateFrom, to: dateTo }, isCourier ? 8 : 14);
    return { from_date: range.from, to_date: range.to };
  }, [dateFrom, dateTo, isCourier]);
  // Market kartasida kunlik grafik/delta yo'q (ega 2026-12-11, 2A) — so'rov yuborilmaydi.
  const dailyQuery = useFinanceHistoryDaily(dailyParams, role !== "market");

  const todayData = todayQuery.data as CashboxResponse | undefined;
  const todayTotals = useMemo(
    () => (todayData ? sumToday(toPaymentRows(todayData, role), today) : null),
    [role, today, todayData],
  );
  // Kalit almashganda (filtr) oldingi bugungi qiymat turadi — blok skeletga sakramaydi.
  const [lastToday, setLastToday] = useState<TodayTotals | null>(null);
  if (
    todayTotals &&
    (!lastToday || lastToday.income !== todayTotals.income || lastToday.expense !== todayTotals.expense)
  ) {
    setLastToday(todayTotals);
  }
  const shownToday = todayTotals ?? lastToday;

  const ownerName = useCallback(
    (response: CashboxResponse) => {
      const cashbox = getCashboxRecord(response) as { user?: { name?: string } | null } | null;
      const cashboxOwner = cashbox?.user?.name?.trim();
      if (role === "manager") return readBranchName(profile) ?? cashboxOwner ?? t(ROLE_CASHBOX_KEY.manager);
      return cashboxOwner || readDisplayName(profile, roleState.name) || t(ROLE_CASHBOX_KEY[role]);
    },
    [profile, role, roleState.name, t],
  );

  /* ── Qator ko'rinishi ── */

  const dateText = useCallback(
    (row: PaymentRow) => {
      const value = rowDate(row);
      return value ? formatDateTimeLocalized(value, { language }) : "—";
    },
    [language],
  );
  const sourceTitle = useCallback(
    (row: PaymentRow) =>
      isPassThroughRow(row)
        ? passThroughView(row, t).title
        : getPaymentSourceTitle(row.source_type, t, {
            role,
            cashboxType: row.cashbox_type,
            paymentMethod: row.payment_method,
            branchLeg: row.branch_leg,
          }),
    [role, t],
  );
  const orderId = (row: PaymentRow) =>
    isOrderLinkedSource(row.source_type) ? String(row.source_id ?? "").trim() : "";
  const methodText = useCallback((row: PaymentRow) => getPaymentMethodLabel(row.payment_method, t), [t]);
  /** Kuryer → filial o'tkazmasini qabul qilgan xodim (kuryer kassasi yozuvini yaratgan). */
  const receiverName = (row: PaymentRow) =>
    isCourier && row.source_type === "courier_payment"
      ? getPaymentActorName(row.created_by_user ?? row.createdByUser)
      : "";
  const direction = (row: PaymentRow): Direction | null =>
    isPassThroughRow(row)
      ? null
      : row.operation_type === "income" || row.operation_type === "expense"
        ? row.operation_type
        : null;
  const signedAmount = (row: PaymentRow) => {
    const amount = Math.abs(toNumber(row.amount));
    return direction(row) === "expense" ? -amount : amount;
  };
  const amountText = (row: PaymentRow) =>
    isPassThroughRow(row)
      ? formatMoneyLocalized(Math.abs(toNumber(row.amount)), { language })
      : formatSignedMoneyLocalized(signedAmount(row), { language });
  // O'tkazma izi jufti qoldiqni o'zgartirmaydi — juftdan keyingi (keyin yozilgan oyoq) qoldig'i.
  const balanceText = (row: PaymentRow) => {
    const value = isPassThroughRow(row) ? passThroughView(row, t).balanceAfter : row.balance_after;
    return value === undefined ? "—" : formatMoneyLocalized(value, { language });
  };
  const isCorrection = (row: PaymentRow) => row.source_type === "cancel";

  const amountNode = (row: PaymentRow) => {
    if (isPassThroughRow(row)) return <PassThroughAmount amount={row.amount} language={language} />;
    const value = direction(row);
    return (
      <span
        className={cx(
          "whitespace-nowrap font-semibold",
          value === "income" ? "text-success-fg" : value === "expense" ? "text-danger-fg" : "text-text",
        )}
      >
        {amountText(row)}
      </span>
    );
  };

  const operationBadge = (row: PaymentRow) => {
    if (isPassThroughRow(row)) return <PassThroughBadge />;
    const value = direction(row);
    if (!value) return <span className="text-text-muted">—</span>;
    return (
      <Badge icon={value === "income" ? ArrowDownLeft : ArrowUpRight}>
        {t(value === "income" ? "v2Common.income" : "v2Common.expense")}
      </Badge>
    );
  };

  const correctionBadge = (row: PaymentRow) =>
    isCorrection(row) ? (
      <Badge variant="outline">
        {t("v2MyCashbox.history.correction")}
      </Badge>
    ) : null;

  /**
   * T6 to'lov tuzatish belgisi («Qaytarildi» · «Tahrirlangan» · «Teskari yozuv» · «Tuzatilgan») — «Tuzatish»
   * (bekor qilish, `correctionBadge`) dan alohida.
   */
  const paymentCorrectionBadge = (row: PaymentRow) => <PaymentCorrectionBadge kind={paymentCorrectionBadgeKind(row)} />;
  /** Teskari yozuv pastki qatori: kuryerda «#4512 qaytarildi», market / menejerda «#4512 · {tur} qaytarildi». */
  const reversalRef = (row: PaymentRow) =>
    reversalRefText(row, t, { role, cashboxType: row.cashbox_type }, isCourier ? "short" : "overview");
  /** Teskari yozuvni yaratgan (superadmin) — kuryer maketida havoladan keyin qalin. */
  const reversalActor = (row: PaymentRow) =>
    getPaymentActorName(row.created_by_user ?? row.createdByUser) || toPaymentCorrection(row.correction)?.created_by_name || "";

  /**
   * Kuryer kvitansiyasi javobi (2crjWf7v): faqat `courier_payment` qatorida, javob bo'lsa. Matn ko'ruvchiga qarab
   * (KI-S1): kuryer — o'z javobi («Siz tasdiqlagansiz» / «Siz: noto'g'ri», maket `courier-cashbox-my-transfers-ack`),
   * market va menejer — «Kuryer tasdiqladi» / «Kuryer: noto'g'ri». Balandligi «Tuzatish» bilan birga maketdagi
   * `.el-badge` — 24px (`md`).
   */
  const ackAudience = paymentAckAudienceOf(role);
  const ackBadge = (row: PaymentRow) => <PaymentAckBadge ack={row.payment_ack} audience={ackAudience} />;
  const categoryBadge = (row: PaymentRow) => {
    const category = getExpenseCategoryName(row);
    return category ? <ExpenseCategoryBadge name={category} /> : null;
  };
  const ackText = (row: PaymentRow) => {
    const keys = paymentAckKeys(row.payment_ack, ackAudience);
    return keys ? t(keys.label) : "";
  };

  const receivedByNode = (row: PaymentRow) => {
    const name = receiverName(row);
    if (!name) return null;
    return (
      <span>
        {t("v2MyCashbox.history.receivedBy")} <strong className="font-semibold text-text">{name}</strong>
      </span>
    );
  };

  /**
   * «Manba» ostidagi qator: «Buyurtma №…» · «Qabul qildi: …» · izoh (maket). T6: teskari yozuvda — havola (kuryerda
   * + yaratgan), izoh (= sabab) emas; «Tuzatilgan» da oxirida «#id o'rniga».
   */
  const subParts = (row: PaymentRow) => {
    const parts: ReactNode[] = [];
    if (isPassThroughRow(row)) {
      parts.push(passThroughView(row, t).route);
      return parts;
    }
    const reversal = reversalRef(row);
    if (reversal) {
      parts.push(reversal);
      const actor = isCourier ? reversalActor(row) : "";
      if (actor) parts.push(<strong className="font-semibold text-text">{actor}</strong>);
      return parts;
    }
    const id = orderId(row);
    if (id) parts.push(t("v2Common.orderNumber", { id }));
    const received = receivedByNode(row);
    if (received) parts.push(received);
    const comment = row.comment?.trim();
    if (comment) parts.push(comment);
    const insteadOf = replacementRefText(row, t);
    if (insteadOf) parts.push(<span className="whitespace-nowrap">{insteadOf}</span>);
    return parts;
  };

  const joinParts = (parts: ReactNode[]) =>
    parts.map((part, index) => (
      <span key={index}>
        {index > 0 ? " · " : null}
        {part}
      </span>
    ));

  const subPlainText = (row: PaymentRow) => {
    const id = orderId(row);
    const received = receiverName(row);
    // Telefon kartasining nomi (aria-label) belgilarni ham aytsin — «Tuzatish», kvitansiya javobi (2crjWf7v).
    // Kuryerda — kartadagi tartibda (maket `courier-cashbox-my-transfers-ack`): «Qabul qildi» → izoh → javob oxirida.
    const ack = ackText(row);
    const reversal = reversalRef(row);
    const comment = reversal ? "" : (row.comment?.trim() ?? "");
    if (isPassThroughRow(row)) return passThroughView(row, t).route;
    return [
      isCorrection(row) ? t("v2MyCashbox.history.correction") : "",
      isCourier ? "" : ack,
      id ? t("v2Common.orderNumber", { id }) : "",
      received ? `${t("v2MyCashbox.history.receivedBy")} ${received}` : "",
      reversal ?? "",
      reversal && isCourier ? reversalActor(row) : "",
      comment,
      replacementRefText(row, t) ?? "",
      isCourier ? ack : "",
    ]
      .filter(Boolean)
      .join(" · ");
  };

  /** Sarlavha + T6 belgisi: «HQ'dan marketga o'tkazma, Tuzatilgan» (tugma va karta nomi uchun). */
  const labelTitle = (row: PaymentRow) => correctionLabelTitle(sourceTitle(row), paymentCorrectionBadgeKind(row), t);
  const openTitle = (row: PaymentRow) => {
    const id = orderId(row);
    return id ? t("v2MyCashbox.history.openTitleWithOrder", { title: sourceTitle(row), id }) : labelTitle(row);
  };
  const openLabel = (row: PaymentRow) => t("v2Common.openDetail", { title: openTitle(row), date: dateText(row) });

  const cardLabel = (row: PaymentRow) => {
    const sub = subPlainText(row);
    const value = direction(row);
    const category = getExpenseCategoryName(row);
    const title = category ? `${labelTitle(row)} · ${category}` : labelTitle(row);
    return t("v2MyCashbox.history.cardLabel", {
      title: sub ? `${title} (${sub})` : title,
      method: methodText(row),
      direction: isPassThroughRow(row)
        ? t("v2Common.passThrough.badge")
        : value
          ? t(value === "income" ? "v2Common.income" : "v2Common.expense")
          : "",
      amount: amountText(row),
      balance: balanceText(row),
      date: dateText(row),
    });
  };

  const columns: DataTableColumn<PaymentRow>[] = [
    {
      id: "date",
      header: t("v2MyCashbox.history.columns.date"),
      sortable: true,
      firstDirection: "desc",
      sortTitle: t("v2MyCashbox.history.sortDate"),
      cell: (row) => (
        <>
          <div className="whitespace-nowrap">{dateText(row)}</div>
          {/* Planshetda «To'lov turi» ustuni yashirin: kuryer maketida sana ostida, market maketida «Manba» ostida. */}
          {isCourier ? (
            <div className="hidden whitespace-nowrap text-[13px] text-text-muted max-lg:block">{methodText(row)}</div>
          ) : null}
        </>
      ),
    },
    {
      id: "source",
      header: t(isCourier ? "v2MyCashbox.history.columns.operation" : "v2MyCashbox.history.columns.source"),
      cell: (row) => {
        const parts = subParts(row);
        return (
          <>
            <span className="inline-flex flex-wrap items-center gap-2">
              <Pressable
                aria-haspopup="dialog"
                onClick={() => setSelectedRow(row)}
                className="text-left font-semibold text-text hover:text-action-fg hover:underline"
              >
                {sourceTitle(row)}
              </Pressable>
              {paymentCorrectionBadge(row)}
              {categoryBadge(row)}
              {correctionBadge(row)}
              {ackBadge(row)}
            </span>
            {parts.length ? (
              <div className="text-[13px] text-text-muted [overflow-wrap:anywhere]">
                {joinParts(parts)}
                {isCourier ? null : <span className="hidden max-lg:inline">{` · ${methodText(row)}`}</span>}
              </div>
            ) : isCourier ? null : (
              <div className="hidden text-[13px] text-text-muted max-lg:block">{methodText(row)}</div>
            )}
          </>
        );
      },
    },
    {
      id: "method",
      header: t("v2MyCashbox.history.columns.paymentType"),
      hideBelow: "lg",
      className: "whitespace-nowrap",
      cell: (row) => methodText(row),
    },
    {
      id: "operation",
      header: t(isCourier ? "v2MyCashbox.history.columns.type" : "v2MyCashbox.history.columns.operation"),
      hideBelow: "lg",
      cell: operationBadge,
    },
    {
      id: "amount",
      header: t("v2MyCashbox.history.columns.amount"),
      align: "end",
      sortable: true,
      firstDirection: "desc",
      sortTitle: t("v2MyCashbox.history.sortAmount"),
      cell: amountNode,
    },
    {
      id: "balance",
      header: t("v2MyCashbox.history.columns.balance"),
      align: "end",
      cell: (row) => <span className="whitespace-nowrap text-text-muted">{balanceText(row)}</span>,
    },
    {
      id: "detail",
      header: <span className="sr-only">{t("v2MyCashbox.history.columns.detail")}</span>,
      className: "w-14",
      cellClassName: "text-right",
      cell: (row) => (
        <IconButton
          size="sm"
          variant="ghost"
          icon={ChevronRight}
          label={openLabel(row)}
          aria-haspopup="dialog"
          onClick={() => setSelectedRow(row)}
          className="text-text-muted"
        />
      ),
    },
  ];

  // Telefon kartasi. Kuryer (maket `courier-cashbox-my-*`): «Sotuv · №…» + summa / «to'lov turi · sana» +
  // «Balans: …» / «Tuzatish», «Qabul qildi: …», izoh, kvitansiya javobi (oxirida). Market va menejer (`market-cashbox-my`): sarlavha (+ badge)
  // + summa / «Buyurtma №… · izoh · to'lov turi» / sana + «Balans: …».
  const renderCard = (row: PaymentRow) => {
    const id = orderId(row);
    const balanceLine = (
      <span className="whitespace-nowrap text-xs text-text-muted">
        {t("v2MyCashbox.history.balanceAfter", { amount: balanceText(row) })}
      </span>
    );
    const body = isCourier ? (
      <>
        <span className="flex w-full min-w-0 items-baseline justify-between gap-3">
          <span className="min-w-0 font-semibold">
            {id ? t("v2MyCashbox.history.titleWithOrder", { title: sourceTitle(row), id }) : sourceTitle(row)}
          </span>
          {amountNode(row)}
        </span>
        <span className="flex w-full min-w-0 items-baseline justify-between gap-3">
          <span className="min-w-0 text-[13px] text-text-muted">
            {methodText(row)} · <span className="whitespace-nowrap">{dateText(row)}</span>
          </span>
          {balanceLine}
        </span>
        {isCorrection(row) ||
        row.payment_ack ||
        receiverName(row) ||
        row.comment?.trim() ||
        paymentCorrectionBadgeKind(row) ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-text-muted">
            {correctionBadge(row)}
            {isPaymentReversalRow(row) && reversalRef(row) ? (
              // T6 (maket `courier-cashbox-my-transfers-corrected`): «#4512 qaytarildi · **Shodiyor Ergashev**».
              <span className="min-w-0 [overflow-wrap:anywhere]">{joinParts(subParts(row))}</span>
            ) : (
              <>
                {receivedByNode(row)}
                {row.comment?.trim() ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
                    <span className="sr-only">{t("v2MyCashbox.history.comment")} </span>
                    <MessageSquare aria-hidden="true" size={14} className="shrink-0" />
                    {row.comment.trim()}
                  </span>
                ) : null}
                {replacementRefText(row, t) ? (
                  <span className="whitespace-nowrap">{replacementRefText(row, t)}</span>
                ) : null}
              </>
            )}
            {/* T6 belgisi — izohdan keyin, kvitansiya javobidan oldin (maketda ikkalasi birga chizilmagan; B3). */}
            {paymentCorrectionBadge(row)}
            {/* Kvitansiya javobi — oxirida (maket `courier-cashbox-my-transfers-ack`: «Qabul qildi» → izoh → belgi). */}
            {ackBadge(row)}
          </span>
        ) : null}
      </>
    ) : (
      <>
        <span className="flex w-full min-w-0 items-start justify-between gap-2">
          <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
            <span className="font-semibold">{sourceTitle(row)}</span>
            {paymentCorrectionBadge(row)}
            {categoryBadge(row)}
            {correctionBadge(row)}
            {ackBadge(row)}
          </span>
          {amountNode(row)}
        </span>
        <span className="text-[13px] text-text-muted [overflow-wrap:anywhere]">
          {joinParts([...subParts(row), methodText(row)])}
        </span>
        <span className="flex w-full min-w-0 items-center justify-between gap-3">
          <span className="whitespace-nowrap text-[13px] text-text-muted">{dateText(row)}</span>
          {balanceLine}
        </span>
      </>
    );
    return (
      <Pressable
        aria-haspopup="dialog"
        aria-label={cardLabel(row)}
        onClick={() => setSelectedRow(row)}
        className="flex min-h-14 w-full flex-col gap-1 px-4 py-3 text-left text-sm text-text hover:bg-row-hover"
      >
        {body}
      </Pressable>
    );
  };

  const sortRows = (rows: PaymentRow[]) => {
    if (!sort) return rows;
    const factor = sort.direction === "asc" ? 1 : -1;
    const value = sort.key === "amount" ? signedAmount : rowTime;
    // Teng sana — ID bo'yicha shu yo'nalishda (kamayishda katta ID tepada: «Tuzatilgan» «Teskari yozuv» ustida).
    return [...rows].sort(
      (left, right) =>
        (value(left) - value(right)) * factor ||
        (sort.key === "amount" ? 0 : compareHistoryIdDesc(left.id, right.id) * -factor),
    );
  };

  /* ── Holatlar ── */

  const loadingSkeleton = (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <Card padding="lg">
        <SkeletonLines lines={4} />
      </Card>
      <Card padding="none">
        <SkeletonTable
          framed={false}
          rows={6}
          columns={[
            t("v2MyCashbox.history.columns.date"),
            t("v2MyCashbox.history.columns.source"),
            t("v2MyCashbox.history.columns.amount"),
            t("v2MyCashbox.history.columns.balance"),
          ]}
        />
      </Card>
    </div>
  );

  const hasDateFilter = Boolean(dateFrom || dateTo);
  const emptyState = (
    <EmptyState
      icon={Inbox}
      title={t("v2MyCashbox.history.empty")}
      description={t(
        hasDateFilter
          ? "v2MyCashbox.history.filteredEmptyDescription"
          : historyTab === "payments"
            ? "v2MyCashbox.history.transfersEmptyDescription"
            : "v2MyCashbox.history.emptyDescription",
      )}
      action={
        hasDateFilter ? (
          <Button variant="secondary" onClick={() => changeDates({ from: "", to: "" })}>
            {t("v2MyCashbox.history.clearDates")}
          </Button>
        ) : undefined
      }
    />
  );

  const historyFooter = (total: number, currentPage: number) => {
    if (total <= 0) return undefined;
    const formatted = formatNumberLocalized(total, { language });
    if (total <= PAGE_SIZE) {
      return (
        <span className="text-[13px] text-text-muted tabular-nums">
          {t(
            historyTab === "payments" ? "v2MyCashbox.history.totalTransfers" : "v2MyCashbox.history.totalOperations",
            { total: formatted },
          )}
        </span>
      );
    }
    return (
      <Pagination
        page={currentPage}
        pageSize={PAGE_SIZE}
        total={total}
        onPageChange={handlePageChange}
        summary={(range) =>
          t(
            historyTab === "payments" ? "v2MyCashbox.history.paginationTransfers" : "v2Common.paginationOperations",
            range,
          )
        }
      />
    );
  };

  const historyQueryLike = {
    data: historyData,
    isLoading: historyQuery.isLoading,
    isFetching: historyQuery.isFetching,
    isError: historyQuery.isError,
    error: historyQuery.error,
    refetch: historyQuery.refetch,
  };

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader
        title={t(`v2MyCashbox.title.${role}`)}
        description={t(`v2MyCashbox.subtitle.${role}`)}
        // Kuryer telefon maketida izoh yo'q (`el-hide-mobile`).
        className={isCourier ? "max-md:[&_p]:hidden" : undefined}
        actions={
          <DateRange
            value={{ from: dateFrom, to: dateTo }}
            onChange={changeDates}
            placeholder={t("v2MyCashbox.dateAll")}
            className="w-[260px] max-md:w-full"
            triggerClassName="whitespace-nowrap"
          />
        }
      />

      <QueryBoundary
        query={historyQueryLike}
        isEmpty={() => false}
        loading={loadingSkeleton}
        loadingLabel={t("v2MyCashbox.loading")}
        error={(queryError, retry) => (
          <ErrorState framed error={queryError} title={t("v2MyCashbox.loadError")} onRetry={retry} />
        )}
        className="flex min-w-0 flex-col gap-6 max-md:gap-4"
      >
        {(response, { isRefetching }) => {
          // O'tkazma izi jufti — bitta qator (`lib/passThrough.ts`); tafsilot `historyRows` dan izlaydi.
          const rows = sortRows(
            collapsePassThroughPairs(response === historyData ? historyRows : toPaymentRows(response, role)),
          );
          const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
          const currentPage = Math.min(page, totalPages);
          const pageRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
          const balance = toNumber((getCashboxRecord(response) as { balance?: unknown } | null)?.balance);

          return (
            <>
              <BalanceCard
                role={role}
                balance={balance}
                ownerName={ownerName(response)}
                today={shownToday}
                todayUnavailable={todayQuery.isError}
                language={language}
                daily={dailyQuery}
                rows={rows}
                marketSale={marketSale}
              />

              {/* Ega 2026-12-07: «Kassa tarkibi» — summa qaysi buyurtmalardan iborat (market kassasida yo'q). */}
              {role === "courier" ? <CourierCashBreakdownCard /> : null}
              {role === "manager" ? <BranchCashBreakdownCard /> : null}

              <Card
                ref={historyCardRef}
                as="section"
                padding="none"
                title={t("v2MyCashbox.history.title")}
                description={
                  <span className={isCourier ? "max-md:hidden" : undefined}>
                    {t(isCourier ? "v2MyCashbox.history.subtitleCourier" : "v2MyCashbox.history.subtitle")}
                  </span>
                }
                footer={historyFooter(rows.length, currentPage)}
              >
                <Tabs<HistoryTab>
                  items={[
                    { value: "all", label: t("v2MyCashbox.history.all") },
                    { value: "payments", label: t("v2MyCashbox.history.transfers") },
                  ]}
                  value={historyTab}
                  onValueChange={changeTab}
                  ariaLabel={t("v2MyCashbox.history.tabs")}
                  fullWidth={isPhone}
                  listClassName="px-3 max-md:px-2"
                />
                {rows.length === 0 ? (
                  emptyState
                ) : (
                  <DataTable
                    rows={pageRows}
                    columns={columns}
                    getRowKey={(row, index) => String(row.id ?? index)}
                    label={t("v2MyCashbox.history.label")}
                    cardsLabel={t("v2MyCashbox.history.cardsLabel")}
                    sort={sort}
                    onSortChange={changeSort}
                    onRowClick={(row) => setSelectedRow(row)}
                    renderCard={renderCard}
                    busy={isRefetching}
                  />
                )}
              </Card>
            </>
          );
        }}
      </QueryBoundary>

      <FinanceHistoryDetailPopup
        row={selectedRow}
        rows={historyRows}
        onClose={() => setSelectedRow(null)}
        hideCashboxType={isCourier}
      />
    </div>
  );
};

export default memo(MyCashboxPage);
