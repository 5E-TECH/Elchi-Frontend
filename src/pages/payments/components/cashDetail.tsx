// dizayn-v2: superadmin-payments-cash-detail-courier, superadmin-payments-cash-detail-market, superadmin-payments-cash-detail-branch, admin-payments-cash-detail-courier, admin-payments-cash-detail-market, admin-payments-cash-detail-branch, manager-payments-cash-detail-courier, manager-payments-cash-detail-branch, manager-payments-cash-detail-courier-shift-closed, manager-payments-cash-detail-branch-shift-closed, superadmin-payments-cash-detail-courier-corrected
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import {
  ArrowLeftRight,
  Banknote,
  Building2,
  ChartColumn,
  CircleCheck,
  Download,
  Eye,
  EyeOff,
  Info,
  List,
  Store,
  TriangleAlert,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { DeltaChip } from "../../../shared/ui/charts";
import { ClosingSpark } from "./MyCashboxDaily";
import type { PaymentRow } from "./patmentHistoryTable";
import {
  readLinkedReceiptStatus,
  useCashBox,
  type CashboxPaymentResponse,
  type ReceiptKind,
} from "../../../entities/payments";
import { toReceiptRef } from "../../../entities/payments/receipt";
import {
  compareHistoryIdDesc,
  historyRowDate,
  isPaymentReversalRow,
  PAYMENT_REVERSAL_SOURCE_TYPE,
  toPaymentCorrection,
} from "../../../entities/payments/paymentCorrection";
import { useFinanceCoverage } from "../../../entities/payments/financeCoverage";
import {
  dayOverDay,
  lastDaysRange,
  toDailyRange,
  useFinanceHistoryDaily,
  type FinanceDailyParams,
} from "../../../entities/payments/financeDaily";
import { useMarkets } from "../../../entities/markets";
import { useBranches } from "../../../entities/branch/api/useBranches";
import { useTranslation } from "react-i18next";
import i18n from "../../../i18n";
import { parseAmountInput } from "./lib/amountInput";
import {
  branchToMainPaymentFingerprint,
  courierPaymentFingerprint,
  isIdempotentReplay,
  isUncertainPaymentError,
  marketPaymentFingerprint,
  settlePaymentKey,
  takePaymentKey,
  type CourierPaymentIdentity,
} from "./lib/paymentIdempotency";
import { RECEIVE_BRANCHES_PARAMS, useManagerCourierReceivable } from "./lib/receiveOptions";
import { toPaymentAck } from "./paymentAck";
import CashboxActionFormCard, {
  type CashboxActionFormValues,
} from "./CashboxActionFormCard";
import PaymentHistoryList, { historyRowView } from "./PaymentHistoryList";
import { isPassThroughRow } from "./lib/passThrough";
import OpenShiftFlow from "./OpenShiftFlow";
import ShiftLockedCard from "./ShiftLockedCard";
import { useCashboxShift } from "./lib/useCashboxShift";
import HistoryMethodCardFilters from "./HistoryMethodCardFilters";
import { showsPaymentMethod } from "./paymentSourceType";
import { methodCardParams, useCardFilterOptions, useMethodCardUrlFilters } from "./lib/historyMethodCardFilter";
import ReceiptField, { ReceiptAttachedValue } from "./receipt/ReceiptField";
import { useReceiptField } from "./receipt/useReceiptField";
import { CashboxCardSelectField } from "./cashboxCards/CashboxCardPicker";
import { useCashboxCardPicker } from "./cashboxCards/useCashboxCardPicker";
import type { RootState } from "../../../app/config/store";
import { api, LONG_REQUEST_TIMEOUT_MS } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { isGenericForbiddenError } from "../../../shared/lib/forbiddenError";
import { getExportErrorMessage } from "../../../shared/lib/exportFile";
import { useGoBack } from "../../../shared/lib/navigationHistory";
import { notify } from "../../../shared/lib/notify";
import { cx } from "../../../shared/lib/cx";
import { useUrlDateRange, useUrlState, useUrlWriter } from "../../../shared/lib/urlState";
import { HISTORY_PAGE_PARAM, RESETS_HISTORY_PAGE } from "./historyUrl";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { toISODate } from "../../../shared/lib/dateRange";
import { formatDateLocalized, formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import {
  CURRENCY_LABEL,
  formatCompactMoneyLocalized,
  formatMoneyLocalized,
  formatNumberLocalized,
  formatPercentLocalized,
  formatSignedMoneyLocalized,
  resolveMoneyLanguage,
} from "../../../shared/lib/formatMoney";
import {
  Badge,
  Button,
  Card,
  DataTable,
  DateRange,
  ErrorState,
  IconButton,
  PageHeader,
  SegmentedControl,
  Skeleton,
  SkeletonLines,
  useConfirm,
  type ConfirmTransfer,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { FULL_LIST_LIMIT } from "../../../shared/config/listLimits";

const toNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
/** Tafsilot tarixi bitta sahifasi: qatorlar shu songa yetsa ro'yxat kesilgan bo'lishi mumkin (M5). */
const HISTORY_PAGE_LIMIT = 100;
const HISTORY_TABS = ["all", "payments"] as const;
/** Menejer kuryer kartasidagi chiziq davri (maket: 7 kun). */
const COURIER_TREND_DAYS = 7;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const toDataItems = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;

  const record = asRecord(value);
  if (Array.isArray(record.items)) return record.items;
  if (Array.isArray(record.data)) return record.data;

  const data = asRecord(record.data);
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.data)) return data.data;

  return [];
};

const toOptionalString = (value: unknown) => {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return undefined;
};

const toMeaningfulString = (value: unknown) => {
  const text = toOptionalString(value)?.trim();
  if (!text || text === "-" || text === "—" || /^\d+$/.test(text)) return undefined;
  return text;
};

const toActor = (value: unknown): PaymentRow["user"] => {
  if (!value || typeof value !== "object") return null;
  return value as PaymentRow["user"];
};

const getActorDisplayName = (actor: PaymentRow["user"]) =>
  actor?.name?.trim() ||
  actor?.full_name?.trim() ||
  [actor?.first_name, actor?.last_name].filter(Boolean).join(" ").trim();

/** Qator vaqti: `payment_date` → `createdAt`; «Tuzatilgan» — tuzatish vaqti (T6, C1 — `historyRowDate`). */
const getHistoryDate = (item: Record<string, unknown>) =>
  historyRowDate({
    correction: item["correction"],
    payment_date: toOptionalString(item["payment_date"]) ?? toOptionalString(item["paymentDate"]),
    createdAt: toOptionalString(item["createdAt"]) ?? toOptionalString(item["created_at"]),
  }) ||
  (toOptionalString(item["updatedAt"]) ?? toOptionalString(item["updated_at"]) ?? toOptionalString(item["date"]));

const reduceBalanceTowardsZero = (balance: number, amount: number) =>
  balance < 0 ? Math.min(0, balance + amount) : Math.max(0, balance - amount);

/**
 * HQ «Marketga to'lov» kartasi (Dilshod 2026-12-10, maket 2): SA/admin market kassasida GET cashbox/user javobidagi
 * `sale_amounts` — market bosh sahifasidagi «Sotuvdan sof tushum» / «Tasdiqlangan summa» bilan AYNI hisob (pochta puli,
 * qo'shimcha xarajat va marketga berilgan pul ayrilgan).
 * 2026-12-11: muddat — sotgan filialniki (`confirmHoursMin`…`confirmHoursMax`); `confirmEnabled: false` (market
 * toggle'i o'chiq) — «Tasdiqlangan» yo'q: katta son — «Sotilgan», chiziq chizilmaydi.
 */
type HqMarketSale = {
  soldNet: number;
  soldCount: number;
  confirmed: number;
  confirmHours: number;
  confirmHoursMin: number;
  confirmHoursMax: number;
  confirmEnabled: boolean;
};

/** Karta katta soni («Berilishi kerak»): toggle yoqiq — tasdiqlangan, o'chiq — sotilgan. */
const hqMarketHeadline = (sale: HqMarketSale) => (sale.confirmEnabled ? sale.confirmed : sale.soldNet);

/** «48 soat» yoki filiallar turlicha bo'lsa «24–72 soat» uchun i18n parametrlari. */
const hqMarketHoursText = (sale: HqMarketSale) =>
  sale.confirmHoursMin === sale.confirmHoursMax
    ? String(sale.confirmHoursMax)
    : `${sale.confirmHoursMin}–${sale.confirmHoursMax}`;

/** `undefined` — eski backend (maydon yo'q, karta avvalgidek); `null` — server summani hisoblay olmadi. */
const readHqMarketSale = (entry: unknown): HqMarketSale | null | undefined => {
  const record = asRecord(entry);
  if (!("sale_amounts" in record)) return undefined;
  const amounts = asRecord(record.sale_amounts);
  const soldNet = toOptionalNumber(amounts.sold_net);
  const confirmed = toOptionalNumber(amounts.confirmed);
  if (soldNet === undefined || confirmed === undefined) return null;
  const confirmHours = toOptionalNumber(amounts.confirm_hours) ?? 48;
  return {
    soldNet,
    soldCount: toOptionalNumber(amounts.sold_count) ?? 0,
    confirmed,
    confirmHours,
    confirmHoursMin: toOptionalNumber(amounts.confirm_hours_min) ?? confirmHours,
    confirmHoursMax: toOptionalNumber(amounts.confirm_hours_max) ?? confirmHours,
    // Maydonsiz eski javob — yoqiq (sukut).
    confirmEnabled: amounts.confirm_enabled !== false,
  };
};

/**
 * Marketga to'lovdan keyin buyurtmalarga taqsimot (finance FIFO) fonda — qayta o'qilgan summa bir necha soniya eski
 * bo'lishi mumkin: berilgan pul ekranda mahalliy ayriladi (musbat summa 0 dan pastga tushmaydi; manfiy — market qarzi —
 * to'lovdan kamaymaydi) va shuncha vaqtdan keyin kassa yana bir marta o'qiladi.
 */
const HQ_MARKET_FIFO_REFETCH_MS = 3000;
const lessPaidToMarket = (value: number, paid: number) => (value > 0 ? Math.max(0, value - paid) : value);

/** GET /branches qatoridan shu filialning HQ'ga qarzi (topilmasa — undefined). */
const findBranchPayable = (branches: unknown, branchId: string | undefined): number | undefined => {
  if (!branchId || !Array.isArray(branches)) return undefined;
  const row = branches.find((branch) => String(asRecord(branch).id ?? "") === String(branchId));
  if (!row) return undefined;
  const value = asRecord(row).berilishi_kerak;
  return value === undefined || value === null ? undefined : toNumber(value);
};

/**
 * GET /branches qatoridan HQ'ning shu filialga qarzi (`hq_qarzi`, ≥ 0): «Kassa qarzga ishlaydi» filialidan HQ qarzidan
 * ortiq qabul qilgan. Topilmasa — 0.
 */
const findBranchHqDebt = (branches: unknown, branchId: string | undefined): number => {
  if (!branchId || !Array.isArray(branches)) return 0;
  const row = branches.find((branch) => String(asRecord(branch).id ?? "") === String(branchId));
  return row ? Math.max(toNumber(asRecord(row).hq_qarzi), 0) : 0;
};

/**
 * GET /branches qatoridan «Kassa qarzga ishlaydi» sozlamasi (`cashbox_debt_enabled`). Qator topilmasa — `undefined`
 * (noma'lum: filialdan qabulda jami qoldiq tekshiruvi qilinmaydi, backend hal qiladi).
 */
const findBranchDebtEnabled = (branches: unknown, branchId: string | undefined): boolean | undefined => {
  if (!branchId || !Array.isArray(branches)) return undefined;
  const row = branches.find((branch) => String(asRecord(branch).id ?? "") === String(branchId));
  return row ? asRecord(row).cashbox_debt_enabled === true : undefined;
};

/** GET /branches qatoridan filial nomi (state'siz ochilganda sarlavha uchun). */
const findBranchName = (branches: unknown, branchId: string | undefined): string | undefined => {
  if (!branchId || !Array.isArray(branches)) return undefined;
  const row = branches.find((branch) => String(asRecord(branch).id ?? "") === String(branchId));
  return row ? toMeaningfulString(asRecord(row).name) : undefined;
};

/** Profil filiali nomi: menejer profilida `branch` — branch_users qatori, nom ichki `branch.branch.name` da. */
const readProfileBranchName = (profile: unknown): string | undefined => {
  const branch = asRecord(asRecord(profile).branch);
  return toMeaningfulString(asRecord(branch.branch).name) ?? toMeaningfulString(branch.name);
};

/** Raqamli qiymat (yo'q yoki raqam emas — `undefined`). */
const toOptionalNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * O'tkazma izining juft oyog'i — ekran ro'yxatida server uni kirim oyog'iga biriktiradi (`pass_through_partner`,
 * BE #800): ro'yxatda yo'q, lekin «Kuryer → Market» va tafsilot uchun kerak.
 */
const toPassThroughPartner = (value: unknown): PaymentRow | null => {
  const item = asRecord(value);
  const id = toOptionalString(item["id"]);
  if (!id) return null;
  return {
    id,
    amount: toNumber(item["amount"]),
    operation_type: toOptionalString(item["operation_type"]),
    source_type: toOptionalString(item["source_type"]),
    payment_method: toOptionalString(item["payment_method"]),
    balance_after: toOptionalNumber(item["balance_after"]),
    source_user: toActor(item["source_user"]),
    transfer_id: toOptionalString(item["transfer_id"]) ?? null,
    pass_through: true,
    pass_through_pair_id: toOptionalString(item["pass_through_pair_id"]) ?? null,
    payment_date: toOptionalString(item["payment_date"]),
    createdAt: toOptionalString(item["createdAt"]),
  };
};

/**
 * 63HO6cBU (BE PR-C) — menejerning marketga to'lovi xatolari (backend o'zbekcha matnlari):
 *  - 400 «Summa to'lash mumkin bo'lgan summadan oshib ketdi (To'lash mumkin: N so'm)» — summa maydoni ostida;
 *  - 503 «Filial ulushini tekshirib bo'lmadi — birozdan so'ng qayta urinib ko'ring» — ulush tekshirilmadi, pul
 *    ko'chmagan (javobi yo'qolgan so'rov emas: «natija noma'lum» ogohlantirishi chiqmaydi).
 */
const PAYABLE_EXCEEDED_MESSAGE = /to.lash mumkin/i;
const SHARE_CHECK_FAILED_MESSAGE = /ulushini tekshirib bo.lmadi/i;

const isPayableExceededError = (error: unknown) =>
  getErrorStatus(error) === 400 && PAYABLE_EXCEEDED_MESSAGE.test(getBackendErrorMessage(error) ?? "");

const isShareCheckFailedError = (error: unknown) =>
  getErrorStatus(error) === 503 && SHARE_CHECK_FAILED_MESSAGE.test(getBackendErrorMessage(error) ?? "");

/**
 * Menejer market kassasini ocholmadi: 403 (filialga aloqasi yo'q market) — backendning aniq sababi (umumiy inglizcha
 * «Forbidden resource» emas), 503 — ulushni tekshirib bo'lmadi. Boshqa holatda — `ErrorState` ning o'z matni.
 */
const managerMarketPageErrorText = (error: unknown): string | undefined => {
  const status = getErrorStatus(error);
  if (status === 403) return isGenericForbiddenError(error) ? undefined : getBackendErrorMessage(error);
  if (status === 503) return getBackendErrorMessage(error);
  return undefined;
};

const getArrayFromResponse = (value: unknown): Record<string, unknown>[] => {
  if (Array.isArray(value)) return value as Record<string, unknown>[];

  if (!value || typeof value !== "object") return [];

  const record = value as Record<string, unknown>;
  const data = record.data as Record<string, unknown> | Record<string, unknown>[] | undefined;

  if (Array.isArray(record.items)) return record.items as Record<string, unknown>[];
  if (Array.isArray(record.cashboxHistory)) return record.cashboxHistory as Record<string, unknown>[];
  if (Array.isArray(record.history)) return record.history as Record<string, unknown>[];
  if (Array.isArray(data)) return data;

  if (data && typeof data === "object") {
    if (Array.isArray(data.items)) return data.items as Record<string, unknown>[];
    if (Array.isArray(data.cashboxHistory)) return data.cashboxHistory as Record<string, unknown>[];
    if (Array.isArray(data.history)) return data.history as Record<string, unknown>[];
  }

  return [];
};

const mergeHistoryRows = (...groups: Record<string, unknown>[][]) => {
  const rows = new Map<string, Record<string, unknown>>();

  groups.flat().forEach((item, index) => {
    const id = toOptionalString(item["id"]);
    const key =
      id ??
      [
        item["source_type"],
        item["operation_type"],
        item["amount"],
        getHistoryDate(item),
        item["comment"],
        index,
      ].join("|");

    rows.set(key, item);
  });

  return Array.from(rows.values()).sort((left, right) => {
    const leftDate = Date.parse(getHistoryDate(left) ?? "");
    const rightDate = Date.parse(getHistoryDate(right) ?? "");

    // Teng vaqt (tuzatish: teskari yozuv va yangi to'lov bir tranzaksiyada) — katta ID tepada (T6, C1).
    return (
      (Number.isFinite(rightDate) ? rightDate : 0) -
        (Number.isFinite(leftDate) ? leftDate : 0) ||
      compareHistoryIdDesc(left["id"], right["id"])
    );
  });
};

const isBranchToHqHistoryItem = (item: Record<string, unknown>) => {
  const sourceType = toOptionalString(item["source_type"]) ?? toOptionalString(item["type"]);
  const normalizedSourceType = sourceType?.trim().toLowerCase().replaceAll("-", "_");

  return normalizedSourceType === "branch_to_main" || normalizedSourceType === "branch_to_hq";
};

const hasActualPaymentTimestamp = (item: Record<string, unknown>) =>
  Boolean(
    toOptionalString(item["payment_date"]) ||
      toOptionalString(item["paymentDate"]) ||
      toOptionalString(item["createdAt"]) ||
      toOptionalString(item["created_at"]),
  );

const isPendingSettlementHistoryItem = (item: Record<string, unknown>) => {
  const text = [
    item["comment"],
    item["description"],
    item["note"],
    item["status"],
    item["source_type"],
    item["type"],
  ]
    .map((value) => toOptionalString(value)?.toLowerCase() ?? "")
    .join(" ");

  return (
    text.includes("berilishi kerak") ||
    text.includes("berish kerak") ||
    text.includes("payable") ||
    text.includes("to_be_given") ||
    text.includes("expected")
  );
};

const isActualBranchToHqPaymentItem = (item: Record<string, unknown>) =>
  isBranchToHqHistoryItem(item) &&
  hasActualPaymentTimestamp(item) &&
  !isPendingSettlementHistoryItem(item);

const isCourierToBranchHistoryItem = (item: Record<string, unknown>) => {
  const sourceType = toOptionalString(item["source_type"]) ?? toOptionalString(item["type"]);
  const normalizedSourceType = sourceType?.trim().toLowerCase().replaceAll("-", "_");

  return [
    "courier_payment",
    "courier_to_branch",
    "courier_to_manager",
    "courier_to_branch_manager",
    // T6: kuryer to'lovining teskari yozuvi — menejerning «To'lov o'tkazmalari» tabida ham (maket `…-corrected`).
    PAYMENT_REVERSAL_SOURCE_TYPE,
  ].includes(normalizedSourceType ?? "");
};

const isIncomeHistoryItem = (item: Record<string, unknown>) =>
  String(item["operation_type"] ?? "").trim().toLowerCase() === "income";

/** «To'lov o'tkazmalari» manbalari; T6 — teskari yozuv (`payment_reversal`) ham (maket «To'lov o'tkazmalari · 3»). */
const PAYMENT_HISTORY_SOURCE_TYPES =
  "courier_payment,market_payment,branch_to_main,payment_reversal";

type CashDetailType = "market" | "courier" | "branch";

const CASH_DETAIL_TYPES: readonly CashDetailType[] = ["market", "courier", "branch"];

export const isCashDetailType = (value: unknown): value is CashDetailType =>
  CASH_DETAIL_TYPES.includes(value as CashDetailType);

/**
 * Ekran turi zaxirasi (state ham, `?type=` ham yo'q bo'lsa). ⚠️ Aniqlanmasa
 * `null` — ilgari default `"market"` edi va filial kassasi F5 dan keyin
 * "Marketga to'lov" formasi bo'lib ochilib, `market_id` ga filial ID sini
 * yuborardi. Pul ekranida noto'g'ri taxmindan ko'ra forma ko'rsatmaslik yaxshi.
 */
export const normalizeType = (
  cashboxType?: string | null,
  role?: string | null,
): CashDetailType | null => {
  if (cashboxType === "main" || cashboxType === "branch" || role === "branch") return "branch";
  if (cashboxType === "couriers" || role === "courier") return "courier";
  if (cashboxType === "markets" || role === "market") return "market";
  return null;
};

export interface DetailState {
  type: CashDetailType;
  entity?: {
    id?: string;
    name?: string;
    phone_number?: string;
    role?: string;
    amount?: number;
    type?: string;
    /** Filial qatori (superadmin/admin «Qabul qilinishi kerak» oynasi): filial nomi — sarlavha. */
    branch_name?: string;
    /** Market qatori: viloyat (bo'lsa — sarlavha izohida). */
    region?: string;
  };
}

/** Sahifa sarlavhasi badge'i (maket `.el-badge.el-tone-neutral` + ikonka). */
const TYPE_ICON: Record<CashDetailType, LucideIcon> = {
  courier: Truck,
  market: Store,
  branch: Building2,
};

const MASK = "••••••";

/** Tarix qatori ko'rinishi — ro'yxat (`PaymentHistoryList`) bilan bir manba. */
const {
  date: getHistoryRowDate,
  signedAmount: getHistoryRowSignedAmount,
  title: getHistoryRowTitle,
} = historyRowView;

const cashDetailSchema: yup.ObjectSchema<CashboxActionFormValues> = yup.object({
  amount: yup
    .string()
    .required(i18n.t("payments:amountRequired"))
    .test("positive-number", i18n.t("payments:amountPositiveValidation"), (value) =>
      parseAmountInput(value) > 0),
  // P0 63HO6cBU (ega 2026-11-17): filial kassasi bitta jami — menejer kuryerdan qabulda faqat summa kiritadi (usul yo'q,
  // server naqd yozadi). Boshqa hamma joyda (SA/A qabuli, marketga to'lov) usul majburiy — `useForm` `context`.
  paymentType: yup
    .string()
    .defined()
    .when("$methodRequired", {
      is: false,
      then: (schema) => schema,
      otherwise: (schema) => schema.required(i18n.t("payments:v2CashDetail.form.paymentTypeRequired")),
    }),
  marketId: yup.string().defined().when("paymentType", {
    is: "click_to_market",
    then: (schema) => schema.required(i18n.t("payments:marketRequired")),
    otherwise: (schema) => schema.defined(),
  }),
  // "Karta egasi" tanlovi yo'q (C14 / FE-PAY-08): kassa to'lovlarining
  // DTO'larida `source_user_id` yo'q — qiymat hech qachon yuborilmaydi.
  transferSourceId: yup.string().defined(),
  comment: yup.string().defined(),
  cardId: yup.string().defined(),
});

const CashDetail = () => {
  const { t } = useTranslation(["payments", "ui"]);
  const { id } = useParams<{ id: string }>();
  const { state } = useLocation() as { state: DetailState | null };
  // Tur URL'da ham turadi (`?type=branch`) — F5, ulashilgan havola va yangi
  // tabda `location.state` yo'qoladi, tur esa yo'qolmasin.
  const [searchParams] = useSearchParams();
  const urlType = searchParams.get("type");
  const requestedType: CashDetailType | undefined =
    state?.type ?? (isCashDetailType(urlType) ? urlType : undefined);
  const goBack = useGoBack("/payments");
  const {
    useGetCashBoxById,
    useGetFinanceHistory,
    createPaymentCourier,
    createPaymentBranchToMain,
    createPaymentMarket,
  } = useCashBox();
  const { useGetManagerPayableToHq, useGetManagerSettlement } = useFinanceCoverage();
  const { useGetMarkets } = useMarkets();

  // Tarix filtri va sahifasi URL'da — buyurtma tafsilotidan qaytilganda joyida (ega 2026-12-19).
  const [{ from: selectedDateFrom, to: selectedDateTo }, setSelectedDates] = useUrlDateRange(undefined, {
    resets: RESETS_HISTORY_PAGE,
  });
  const [historyTab, setHistoryTab] = useUrlState<"all" | "payments">("history", "all", {
    allowed: HISTORY_TABS,
    resets: RESETS_HISTORY_PAGE,
  });
  const writeUrl = useUrlWriter();
  const resetHistoryPage = useCallback(() => writeUrl((params) => params.delete(HISTORY_PAGE_PARAM)), [writeUrl]);
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [balanceOverride, setBalanceOverride] = useState<number | null>(null);
  /** HQ market kartasi: shu sahifada marketga berilgan, server summalarida hali ko'rinmagan pul (`lessPaidToMarket`). */
  const [hqMarketPaid, setHqMarketPaid] = useState(0);
  const hqMarketRefetchTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(hqMarketRefetchTimer.current), []);
  /**
   * TASDIQLASH (5hBeDuyn): pul yuborish tugmasi darhol so'rov yubormaydi —
   * avval summa, yo'nalish (qayerdan → qayerga) va to'lov turi ko'rsatilib,
   * tasdiq so'raladi (`useConfirm`). "Bekor qilish" — hech qanday so'rov ketmaydi.
   * Qulf: tasdiq oynasi ochiq yoki to'lov ketayotganda ikkinchi oyna ochilmaydi.
   */
  const confirm = useConfirm();
  const paymentLockRef = useRef(false);
  const [isExporting, setIsExporting] = useState(false);
  const currentRole = useSelector((store: RootState) => store.role.role);
  const currentProfile = useSelector((store: RootState) => store.user.user);
  const isCurrentManagerRole = String(currentRole).toLowerCase() === "manager";
  /** «Marketga o'tkazma» faqat superadmin/admin'da (ega 2026-11-11): HQ kuryeridan va filial menejeridan qabulda. */
  const isHqStaffViewer = ["superadmin", "admin"].includes(String(currentRole).toLowerCase());
  const ownBranchName = readProfileBranchName(currentProfile);
  /**
   * SMENA QULFI (CB-2, ega javobi CB-S4 — hamma kassada majburiy). `useCashboxShift` — joriy foydalanuvchi
   * kassasi: menejer — o'z filiali kassasi (kuryerdan qabul shu kassada; HQ'ga o'tkazish yo'q — ega qarori #7), superadmin/admin
   * — asosiy kassa (kuryerdan / filialdan qabul va marketga to'lov shu kassa orqali). Smena yo'q (`closed`) —
   * forma o'rnida `ShiftLockedCard` (maket `manager-payments-cash-detail-{courier,branch}-shift-closed`;
   * superadmin/admin uchun maket yo'q — eng yaqini shu). Holat noma'lum yoki yuklanmoqda — forma (backend darvozasi
   * baribir tekshiradi). Tarix va balans o'zgarmaydi. HQ filialdan qabulidagi «Filial smenasi ochilmagan» va
   * menejerning «HQ smenasi» holati — Taklif · backend kerak (CB-4, CB-5).
   */
  const shiftState = useCashboxShift({ resolveOpener: false });
  const [isOpenShiftOpen, setIsOpenShiftOpen] = useState(false);
  /** Smena shu ekrandan ochildi — oyna yopilgach fokus tiklangan formaning «Summa» maydoniga (trigger yo'qoladi). */
  const focusFormAfterShiftRef = useRef(false);
  const closeOpenShift = useCallback(() => setIsOpenShiftOpen(false), []);
  const handleShiftOpened = useCallback(() => {
    focusFormAfterShiftRef.current = true;
    setIsOpenShiftOpen(false);
  }, []);
  const { refetch: refetchShift, canManage: canManageShift } = shiftState;
  /**
   * To'lov xatosidan keyin smena holati qayta o'qiladi: smenani boshqa qurilmada yopishgan bo'lsa (backend 400,
   * `FINANCE_REQUIRE_OPEN_SHIFT`) forma o'rnida darhol qulf chiqadi (30 s kesh kutilmaydi).
   */
  const refetchShiftAfterPaymentError = useCallback(() => {
    if (canManageShift) refetchShift();
  }, [canManageShift, refetchShift]);

  const isBranchDetailRequest = requestedType === "branch";
  const isMarketDetailRequest = requestedType === "market";
  /**
   * 63HO6cBU (BE PR-C): menejer o'z filiali marketi kassasini ochadi — `GET cashbox/user/:marketId` 200
   * `{ cashbox: { balance: <filial ulushi> }, branch_share, payable, user, history: [] }`; filialga aloqasi yo'q market —
   * 403, ulushni tekshirib bo'lmasa — 503 (sahifa o'zi `ErrorState` bilan ko'rsatadi, global xabar takrorlanmaydi).
   */
  const isManagerMarketRequest = isMarketDetailRequest && isCurrentManagerRole;
  const isHqBranchReceiveRequest = isBranchDetailRequest && !isCurrentManagerRole;
  // Kuryer kassasi HAR QANDAY rol uchun `cashbox_type=couriers` bilan so'raladi.
  // Busiz superadmin/admin so'rovida gateway kuryer ID si bilan filial
  // qidirardi (ID lar bitta fazoda) va `{cashboxes:[...]}` qaytarardi — state'siz
  // ochilganda (F5 / havola) "Umumiy balans 0" va "Foydalanuvchi" chiqardi.
  const isCourierDetailRequest = requestedType === "courier";
  /**
   * KRN902pg: tarix filtrlari URL'da (`payment_method`, `card_id`). «To'lov usuli» — `showsPaymentMethod` (63HO6cBU:
   * kuryer filial kassasida usulni ko'rmaydi — filtr ham yo'q); menejerning market ko'rinishida tarix yo'q — filtr
   * ham yo'q. «Karta» — superadmin/admin, kuryer va market kassasida (qator kartasi — o'tkazmaning HQ kartasi);
   * filial kassasida karta yo'q. `dateParams` ga QO'SHILMAYDI — u menejerning HQ'ga qarzi so'rovida ham ishlaydi.
   */
  const historyCashboxType = isCourierDetailRequest
    ? "couriers"
    : isMarketDetailRequest
      ? "markets"
      : isBranchDetailRequest
        ? "branch"
        : null;
  const showMethodFilter =
    historyCashboxType !== null &&
    !isManagerMarketRequest &&
    showsPaymentMethod(historyCashboxType, String(currentRole).toLowerCase());
  const cardFilterRequested = isHqStaffViewer && (isCourierDetailRequest || isMarketDetailRequest);
  const methodCard = useMethodCardUrlFilters(cardFilterRequested, resetHistoryPage);
  const cardFilter = useCardFilterOptions(cardFilterRequested, methodCard.filters.card_id);
  const methodCardQuery = useMemo(
    () => methodCardParams(methodCard.filters, { method: showMethodFilter, card: cardFilter.available }),
    [cardFilter.available, methodCard.filters, showMethodFilter],
  );
  const methodCardActive = Object.keys(methodCardQuery).length > 0;
  const dateParams = useMemo(
    () => ({
      ...(selectedDateFrom && { fromDate: selectedDateFrom }),
      ...(selectedDateTo && { toDate: selectedDateTo }),
      ...(historyTab === "payments" && { sourceTypes: PAYMENT_HISTORY_SOURCE_TYPES }),
    }),
    [historyTab, selectedDateFrom, selectedDateTo],
  );
  const detailParams = useMemo(
    () => ({
      with_history: true,
      page: 1,
      limit: HISTORY_PAGE_LIMIT,
      ...(isCourierDetailRequest && {
        cashbox_type: "couriers",
      }),
      ...(isHqBranchReceiveRequest && {
        cashbox_type: "branch",
      }),
      ...(isMarketDetailRequest && {
        cashbox_type: "markets",
      }),
      ...dateParams,
      ...methodCardQuery,
    }),
    [dateParams, isCourierDetailRequest, isHqBranchReceiveRequest, isMarketDetailRequest, methodCardQuery],
  );
  // Filial sahifasi tarixi — faqat filial kassasining o'z qatorlari (menejer ham, superadmin/admin ham). Dilshod
  // 2026-12-03: «yashillar kerak emas, faqat chiqim bo'lgani ko'rinsa bo'ldi» — HQ ko'rinishi avval asosiy kassadagi
  // juft yozuvlarni ham (`source_branch_id`, 2026-11-15) qo'shardi: «Filialdan HQ'ga o'tkazma» +X / −X ikki qator
  // bo'lib chiqardi. Ikkala oyoq bitta amalda yoziladi (2026-05 dan beri), chek ikkalasiga bog'langan
  // (`counter_history_id`) — filialdan chiqim (−X) oyog'i to'lovni to'liq ko'rsatadi. Asosiy kassa sahifasi o'zgarmagan.
  const branchHistoryParams = useMemo(
    () => ({
      page: 1,
      limit: HISTORY_PAGE_LIMIT,
      ...(id ? { user_id: id, cashbox_type: "branch" } : {}),
      ...dateParams,
      ...methodCardQuery,
    }),
    [dateParams, id, methodCardQuery],
  );
  const byUserCashboxQuery = useGetCashBoxById(
    id || "",
    Boolean(id) && (!isBranchDetailRequest || isHqBranchReceiveRequest),
    detailParams,
    { silentError: isManagerMarketRequest },
  );
  const managerPayableQuery = useGetManagerPayableToHq(
    isBranchDetailRequest && isCurrentManagerRole,
    dateParams,
  );
  const branchHistoryQuery = useGetFinanceHistory(branchHistoryParams, isBranchDetailRequest);
  // FE-PAY-15: HQ (superadmin/admin) filialdan qabul qilganda "Qabul
  // qilinishi kerak" summasi serverdan — oynadagi qator va karta summasi
  // bilan bir manba (GET /branches → `berilishi_kerak`), router state'idagi
  // (ro'yxat ochilgan paytdagi, eskirgan bo'lishi mumkin) summadan emas.
  const hqBranchesQuery = useBranches(
    { ...RECEIVE_BRANCHES_PARAMS },
    isHqBranchReceiveRequest && Boolean(id),
  );
  const serverBranchPayable = useMemo(
    () => (isHqBranchReceiveRequest ? findBranchPayable(hqBranchesQuery.data?.data, id) : undefined),
    [hqBranchesQuery.data, id, isHqBranchReceiveRequest],
  );
  // Menejer → HQ: «Kassadagi summa» (naqd/karta) va «Qabul qilinishi kerak» — GET finance/cashbox/manager/settlement
  // (payable-to-hq faqat `berilishi_kerak` + `counterparty` qaytaradi). Ko'rsatish uchun; summa hisobi o'zgarmagan.
  // Paramsiz — /payments sahifasidagi so'rov bilan bitta kesh.
  const managerSettlementQuery = useGetManagerSettlement(isBranchDetailRequest && isCurrentManagerRole);
  const activeCashboxQuery = isBranchDetailRequest
    ? isCurrentManagerRole
      ? managerPayableQuery
      : byUserCashboxQuery
    : byUserCashboxQuery;
  const {
    data: freshCashboxResponse,
    isLoading,
    isError: isCashboxError,
    error: cashboxError,
    refetch: refetchCashbox,
  } = activeCashboxQuery;
  // Sana/tab o'zgarganda yangi so'rov kalit bilan yuklanadi — o'sha kassaning oldingi javobi ko'rinib turadi
  // (sahifa skeletga qaytmaydi), faqat tarix ro'yxati yuklanish holatida. Boshqa kassaga o'tilsa — ishlatilmaydi.
  const viewKey = `${id ?? ""}|${requestedType ?? ""}|${isCurrentManagerRole ? "manager" : "staff"}`;
  const [keptResponse, setKeptResponse] = useState<{ key: string; data: typeof freshCashboxResponse } | null>(null);
  if (
    freshCashboxResponse !== undefined &&
    (keptResponse?.data !== freshCashboxResponse || keptResponse?.key !== viewKey)
  ) {
    setKeptResponse({ key: viewKey, data: freshCashboxResponse });
  }
  const cashboxResponse =
    freshCashboxResponse ?? (keptResponse?.key === viewKey ? keptResponse.data : undefined);
  const isRefreshingCashbox = isLoading && cashboxResponse !== undefined;

  const detailData = cashboxResponse?.data;
  const detailEntry = Array.isArray(detailData) ? detailData[0] : detailData;
  const cashbox = detailEntry?.cashbox ?? detailEntry;
  const hasSettlementDetails =
    detailEntry?.kassadagi_summa !== undefined ||
    detailEntry?.berilishi_kerak !== undefined ||
    detailEntry?.olinishi_kerak !== undefined ||
    detailEntry?.counterparty !== undefined;
  const settlementDetails = {
    cashboxAmount: toNumber(detailEntry?.kassadagi_summa ?? cashbox?.balance),
    amountToGive: toNumber(detailEntry?.berilishi_kerak),
    amountToReceive: toNumber(detailEntry?.olinishi_kerak),
    counterparty:
      typeof detailEntry?.counterparty === "string" && detailEntry.counterparty.trim()
        ? detailEntry.counterparty.trim()
        : "—",
  };
  const cashboxHistory = useMemo(
    () => {
      if (isBranchDetailRequest) {
        return mergeHistoryRows(getArrayFromResponse(branchHistoryQuery.data));
      }
      if (isMarketDetailRequest) {
        return mergeHistoryRows(getArrayFromResponse(detailEntry));
      }

      return getArrayFromResponse(detailEntry);
    },
    [
      branchHistoryQuery.data,
      detailEntry,
      isBranchDetailRequest,
      isMarketDetailRequest,
    ],
  );
  const user = detailEntry?.user ?? cashbox?.user ?? state?.entity;
  // Ism avval backend javobidagi `data.user` dan (kuryer kassasi uchun gateway
  // qo'shadi), keyin state'dan; ism bo'lmasa telefon, oxiri "Foydalanuvchi".
  const nameSources = [detailEntry?.user, cashbox?.user, state?.entity];

  const resolvedType = requestedType ?? normalizeType(cashbox?.cashbox_type, user?.role);
  // Tur aniqlanmasa to'lov formasi umuman ko'rsatilmaydi (fail-closed);
  // `type` faqat sarlavha/ikonka konfiguratsiyasi uchun.
  const isTypeUnknown = resolvedType === null;
  const type: CashDetailType = resolvedType ?? "market";
  // Menejer kuryer kassasida summa so'rovdan (T2VHX1Y7) — router state to'lovdan keyin eskirardi, F5 da eski qolardi.
  const serverCourierReceivable = useManagerCourierReceivable(id, type === "courier" && isCurrentManagerRole);
  const entityName =
    nameSources.map((source) => toOptionalString(source?.name)?.trim()).find(Boolean) ||
    nameSources.map((source) => toOptionalString(source?.phone_number)?.trim()).find(Boolean) ||
    t("userFallback");
  // C3 — superadmin/admin (sahifaga faqat ular va menejer kiradi) uchun
  // backend kuryer kassasiga `is_hq_courier`, `can_receive`,
  // `receive_check_failed`, `olinishi_kerak` qo'shadi; menejerga yubormaydi.
  const courierReceiveInfo =
    type === "courier" && !isCurrentManagerRole ? detailEntry : undefined;
  // `can_receive === false` — aniq "yo'q": forma yashiriladi (fail-closed).
  //   • HQ kuryeri, lekin filialga tegishli topshirilmagan savdosi bor —
  //     ularni filial menejeri qabul qiladi (backend 400 qaytaradi);
  //   • filial kuryeri — puli kuryer → filial menejeri → HQ yo'li bilan
  //     keladi (backend 403 qaytaradi).
  const isCourierReceiveBlocked = courierReceiveInfo?.can_receive === false;
  const courierReceiveBlockedMessage =
    courierReceiveInfo?.is_hq_courier === true
      ? t("hqCourierHasBranchSales")
      : t("branchCourierNotReceivable");
  // Tekshiruv xizmati javob bermadi (`is_hq_courier`/`can_receive` = null):
  // forma qoladi, to'lovni backend qayta tekshiradi (hali ishlamasa 503).
  const isCourierReceiveCheckFailed =
    !isCourierReceiveBlocked && courierReceiveInfo?.receive_check_failed === true;
  const stateAmount = toNumber(state?.entity?.amount);
  const hasStateAmount =
    state?.entity?.amount !== undefined && state?.entity?.amount !== null;
  const isCourierReceiveDetail = type === "courier" && isCurrentManagerRole;
  /**
   * 63HO6cBU (BE PR-C): menejerning market kassasi — ko'rsatiladigan summa va to'lov chegarasi FAQAT «To'lash mumkin»
   * (`payable` = min(filial ulushi, marketga qarz)). `cashbox.balance` (= filial ulushi) va marketning umumiy qarzi
   * ishlatilmaydi. `payable` kelmasa — 0 (to'lov yo'li yopiq, server baribir tekshiradi).
   */
  const isManagerMarketView = type === "market" && isCurrentManagerRole;
  const managerMarketPayable = isManagerMarketView ? (toOptionalNumber(detailEntry?.payable) ?? 0) : 0;
  /**
   * SA/admin market kassasi (Dilshod 2026-12-10): «Berilishi kerak» = TASDIQLANGAN summa, ostida «Sotilgan buyurtmalar
   * summasi» va tasdiqlangan ↔ sotilgan chizig'i; «Kassadagi summa» va Naqd / O'tkazma yo'q. Menejer ko'rinishi o'zgarmagan.
   */
  const hqMarketSale = type === "market" && !isCurrentManagerRole ? readHqMarketSale(detailEntry) : undefined;
  const hqMarketShown = hqMarketSale
    ? {
        ...hqMarketSale,
        soldNet: lessPaidToMarket(hqMarketSale.soldNet, hqMarketPaid),
        confirmed: lessPaidToMarket(hqMarketSale.confirmed, hqMarketPaid),
      }
    : hqMarketSale;
  const hqMarketSaleKey = hqMarketSale ? `${hqMarketSale.soldNet}|${hqMarketSale.confirmed}` : String(hqMarketSale);
  useEffect(() => {
    setHqMarketPaid(0);
  }, [id, hqMarketSaleKey]);
  const isHqBranchView = type === "branch" && !isCurrentManagerRole;
  const hasServerBranchPayable = isHqBranchView && serverBranchPayable !== undefined;
  /**
   * P0 63HO6cBU (ega 2026-11-17): filial kassasi naqd/kartaga bo'linmaydi — SA/A filialdan qabul qilganda summa
   * filial kassasining JAMI qoldig'idan (`cashbox.balance`) oshmasin. «Kassa qarzga ishlaydi» yoqilgan filial jamidan
   * ortiq bera oladi (kassa manfiyga tushadi) — chegara yo'q; qoldiq yoki sozlama noma'lum bo'lsa ham chegara yo'q.
   */
  const branchDebtEnabled = isHqBranchView ? findBranchDebtEnabled(hqBranchesQuery.data?.data, id) : undefined;
  const branchCashboxTotal =
    isHqBranchView && cashbox?.cashbox_type === "branch" ? toOptionalNumber(cashbox?.balance) : undefined;
  const branchTotalLimit =
    branchDebtEnabled === false && branchCashboxTotal !== undefined ? Math.max(branchCashboxTotal, 0) : null;
  /** Chegara matni — aniq jami (tiyin bilan, yaxlitlanmaydi: «faqat X bor» bloklangan summa bilan to'qnashmasin). */
  const exactMoneyText = (value: number) => {
    const language = resolveMoneyLanguage(i18n.resolvedLanguage ?? i18n.language);
    return `${formatNumberLocalized(value, { language, fractionDigits: 2 })} ${CURRENCY_LABEL[language]}`;
  };
  const isHqBranchReceiveDetail = isHqBranchView && (hasStateAmount || hasServerBranchPayable);
  const hasServerCourierReceivable = isCourierReceiveDetail && serverCourierReceivable !== undefined;
  // Ko'rsatilgan summa router state'idan va server uni qayta o'qib bera olmaydi
  // (to'lovdan keyin u mahalliy kamaytiriladi).
  const isAmountFromRouterState =
    hasStateAmount &&
    ((isCourierReceiveDetail && !hasServerCourierReceivable) || (isHqBranchView && !hasServerBranchPayable));
  const apiBalance = toNumber(cashbox?.balance ?? stateAmount);
  const contextBalance =
    hasServerCourierReceivable && serverCourierReceivable !== undefined
      ? serverCourierReceivable
      : (isCourierReceiveDetail || isHqBranchReceiveDetail) && hasStateAmount
        ? stateAmount
        : apiBalance;
  const settlementBalance = isManagerMarketView
    ? managerMarketPayable
    : hqMarketSale
      ? hqMarketHeadline(hqMarketSale)
    : hasServerBranchPayable && serverBranchPayable !== undefined
      ? serverBranchPayable
      : (type === "market" || type === "branch") && detailEntry?.berilishi_kerak !== undefined
        ? settlementDetails.amountToGive
        : detailEntry?.olinishi_kerak !== undefined
          ? settlementDetails.amountToReceive
          : contextBalance;
  const displayBalance = hqMarketShown ? hqMarketHeadline(hqMarketShown) : (balanceOverride ?? settlementBalance);
  // Summa chegarasi FAQAT server bergan "Qabul qilinishi kerak" bo'yicha
  // (C3 `olinishi_kerak`, superadmin/admin). Menejerda ko'rsatilgan summa
  // router state'idan kelishi va kuryer kassasidagi puldan kam bo'lishi
  // mumkin — to'g'ri to'lov bloklanmasin, chegara backendda (kuryer kassasi).
  const courierReceiveLimit =
    courierReceiveInfo?.olinishi_kerak !== undefined && courierReceiveInfo?.olinishi_kerak !== null
      ? displayBalance
      : null;
  const displayAmountToGive =
    (type === "market" || type === "branch") &&
    detailEntry?.berilishi_kerak !== undefined
      ? displayBalance
      : settlementDetails.amountToGive;
  const displayAmountToReceive =
    detailEntry?.olinishi_kerak !== undefined &&
    !(
      (type === "market" || type === "branch") &&
      detailEntry?.berilishi_kerak !== undefined
    )
      ? displayBalance
      : settlementDetails.amountToReceive;
  // Yorliq tanlovi o'zgarmagan; kalit qarama-qarshi qatorni («Berilishi kerak» ↔ «Qabul qilinishi kerak») tanlash uchun.
  const balanceLabelKey: "toBeReceived" | "toBeGiven" | "totalBalanceLabel" =
    isHqBranchReceiveDetail
      ? "toBeReceived"
      : type === "market"
        ? "toBeGiven"
      : type === "branch" && detailEntry?.berilishi_kerak !== undefined
      ? "toBeGiven"
      : detailEntry?.olinishi_kerak !== undefined
        ? "toBeReceived"
        : "totalBalanceLabel";
  // Menejer market kassasida — «To'lash mumkin» (BE PR-C shartnomasi; maketda bu yorliq yo'q — eng yaqini
  // `superadmin-payments-cash-detail-market` dagi «Berilishi kerak»).
  const balanceLabel = isManagerMarketView ? t("v2CashDetail.settlement.payable") : t(balanceLabelKey);
  /** Menejer marketga to'lov chegarasi — ekrandagi «To'lash mumkin» (to'lovdan keyin mahalliy kamaygani bilan). */
  const managerMarketLimit = Math.max(balanceOverride ?? settlementBalance, 0);

  useEffect(() => {
    setBalanceOverride(null);
  }, [id, settlementBalance]);

  /**
   * P0 63HO6cBU (ega 2026-11-17): filial kassasi naqd/kartaga bo'linmaydi — menejerda «To'lov turi» yo'q, faqat summa:
   *  - kuryerdan qabul — `payment_method` / `card_id` yuborilmaydi (server naqd yozadi);
   *  - marketga to'lov (ega Q1, Trello 63HO6cBU: «Menejerning Marketga to'lov ham faqat summa») — BE PR-C: so'rov
   *    `{ market_id, amount, comment?, payment_date? }`, `payment_method` / `card_id` / `source_user_id` yuborilmaydi
   *    (server naqd yozadi); summa chegarasi — «To'lash mumkin» (`payable`).
   * SA/A (HQ kuryeridan qabul, filialdan qabul, marketga to'lov) o'zgarmagan.
   */
  const isMethodless = isCurrentManagerRole && (type === "courier" || type === "market");
  const paymentTypeOptions = isMethodless ? [] : [
    { value: "cash", label: t("v2Common.paymentMethod.cash") },
    { value: "click", label: t("v2Common.paymentMethod.transfer") },
    // «Marketga o'tkazma» — pul to'g'ridan-to'g'ri marketga o'tkazilgan. FAQAT superadmin/admin (ega 2026-11-11):
    //  • kuryer sahifasi — HQ kuryeri pulni marketga o'tkazgan (asosiy kassaga kirim + o'sha marketga chiqim);
    //  • filial sahifasi — filial pulni HQ'ga bermay marketga o'tkazgan (filial kartasi −X, market qarzi −X).
    // Menejerga chiqmaydi (kuryerdan qabulda faqat «Naqd» va «O'tkazma»); backend yo'li o'zgarmagan.
    ...(isHqStaffViewer && (type === "courier" || type === "branch")
      ? [{ value: "click_to_market", label: t("v2Common.paymentMethod.toMarket") }]
      : []),
  ];
  const { register, control, handleSubmit, watch, setValue, setError, setFocus, reset, formState: { errors } } =
    useForm<CashboxActionFormValues>({
      defaultValues: {
        amount: "",
        paymentType: "",
        marketId: "",
        transferSourceId: "",
        comment: "",
        cardId: "",
      },
      resolver: yupResolver(cashDetailSchema) as Resolver<CashboxActionFormValues>,
      context: { methodRequired: !isMethodless },
    });

  // Smena ochilib, oyna yopilgach (qulf tugmasi DOM dan ketgan — fokus <body> ga tushmasin) — «Summa» maydoni.
  const isShiftOpen = shiftState.status === "open";
  useEffect(() => {
    if (!focusFormAfterShiftRef.current || isOpenShiftOpen || !isShiftOpen) return;
    focusFormAfterShiftRef.current = false;
    setFocus("amount");
  }, [isOpenShiftOpen, isShiftOpen, setFocus]);

  const selectedPaymentType = watch("paymentType");
  const selectedMarketId = watch("marketId");
  const isStoreTransfer = selectedPaymentType === "click_to_market";
  /**
   * CHEK RASMI (QlLf33Ma, 7-bosqich): faqat superadmin/admin'ning HQ'ga qabulida — kuryer (HQ) va filial sahifasi —
   * «O'tkazma» (`click`) va «Marketga o'tkazma» (`click_to_market`, Dilshod 2026-11-12) da: `hq_transfer` «chek talab
   * qilish» sozlamasi ikkalasiga bir xil ta'sir qiladi. Naqd va menejerning kuryer qabulida maydon YO'Q (backend
   * `RECEIPT_NOT_APPLICABLE`). Turni almashtirib qaytsa qoralama saqlanadi, lekin faqat shu ikki usulda yuboriladi;
   * `receipt_id` idempotentlik barmoq iziga KIRMAYDI.
   */
  const receiptKind: ReceiptKind | null = isCurrentManagerRole
    ? null
    : type === "courier"
      ? "courier_to_hq"
      : type === "branch"
        ? "branch_to_hq"
        : null;
  const receipt = useReceiptField({
    kind: receiptKind,
    active: selectedPaymentType === "click" || selectedPaymentType === "click_to_market",
    prefetch: true,
  });
  const { reset: resetReceipt } = receipt;
  /**
   * KARTA (cards1111b — BeePost kabi): «O'tkazma» (`click`) da pul qaysi kartaga tushadi / qaysi kartadan chiqadi.
   * Faqat superadmin/admin — asosiy kassa kartasi: kuryerdan qabul va filialdan qabul — pul tushadigan HQ kartasi
   * (`card_id`), marketga to'lov — chiqadigan karta. «Marketga o'tkazma» va naqdda karta yo'q. Ro'yxat sahifa
   * ochilganda o'qiladi.
   * P0 63HO6cBU (ega 2026-11-17): FILIAL kassasi bitta jami, nomli filial kartalari nofaol — filial kartasi tanlovi
   * (`branch_card_id`) va uning «kartada yetmaydi» tekshiruvi yo'q; menejerda karta tanlovi umuman yo'q.
   */
  const isClickPayment = selectedPaymentType === "click";
  const canPickHqCard = !isTypeUnknown && !isCurrentManagerRole;
  const hqCardPicker = useCashboxCardPicker({ enabled: canPickHqCard });
  // C14 / FE-PAY-08: "O'tkazma"da "karta egasi" tanlovi YO'Q — kuryer, market
  // va filial → HQ uchun ham. Kassa yagona (per-person karta yo'q), DTO'larda
  // `source_user_id` yo'q va qiymat hech qachon yuborilmasdi.
  const isSubmitting =
    createPaymentCourier.isPending ||
    createPaymentBranchToMain.isPending ||
    createPaymentMarket.isPending;
  const { data: marketsData, isLoading: marketsLoading } = useGetMarkets(
    { status: "active", limit: FULL_LIST_LIMIT },
    isStoreTransfer,
  );
  const marketOptions = useMemo(
    () =>
      toDataItems(marketsData)
        .map((item) => {
          const market = asRecord(item);

          return {
            value: String(market.id ?? ""),
            label: String(market.name ?? ""),
          };
        })
        .filter((item) => item.value && item.label),
    [marketsData],
  );

  useEffect(() => {
    if (!isStoreTransfer) {
      setValue("marketId", "");
    }
  }, [isStoreTransfer, setValue]);

  const resetActionForm = () => {
    reset({
      amount: "",
      paymentType: "",
      marketId: "",
      transferSourceId: "",
      comment: "",
      cardId: "",
    });
    resetReceipt();
    // Yangi to'lov tarix boshida — u ko'rinsin.
    resetHistoryPage();
  };

  /** Kassa, tarix va (HQ filial sahifasida) filial summasini qayta o'qish. */
  const refetchPaymentState = () =>
    Promise.all([
      refetchCashbox(),
      isBranchDetailRequest ? branchHistoryQuery.refetch() : Promise.resolve(),
      isHqBranchReceiveRequest ? hqBranchesQuery.refetch() : Promise.resolve(undefined),
    ]);

  const refreshAfterPayment = async (amount: number) => {
    if (hasServerCourierReceivable) {
      // Summa `GET /couriers` dan: to'lov mutatsiyasi uni ["couriers"] bilan allaqachon qayta o'qigan (T2VHX1Y7) —
      // mahalliy kamaytirish va kassa `balance` i bilan almashtirish kerak emas.
      setBalanceOverride(null);
      resetActionForm();
      await refetchPaymentState();
      return;
    }
    if (hqMarketSale) {
      // HQ market kartasi: berilgan pul ikkala summadan mahalliy ayriladi — buyurtmalarga taqsimot fonda, qayta o'qilgan
      // summa eski bo'lishi mumkin. Server summasi o'zgarsa (effect yoki shu yerda) mahalliy ayirma tashlanadi.
      setHqMarketPaid((paid) => paid + amount);
      resetActionForm();
      const [refreshed] = await refetchPaymentState();
      const refreshedData = refreshed.data?.data;
      const next = readHqMarketSale(Array.isArray(refreshedData) ? refreshedData[0] : refreshedData);
      if (next && (next.soldNet !== hqMarketSale.soldNet || next.confirmed !== hqMarketSale.confirmed)) {
        setHqMarketPaid(0);
      } else {
        window.clearTimeout(hqMarketRefetchTimer.current);
        hqMarketRefetchTimer.current = window.setTimeout(() => void refetchCashbox(), HQ_MARKET_FIFO_REFETCH_MS);
      }
      return;
    }
    setBalanceOverride(reduceBalanceTowardsZero(settlementBalance, amount));
    resetActionForm();

    const [refreshed, , refreshedBranches] = await refetchPaymentState();

    if (hasServerBranchPayable) {
      // Filial qarzi ledger'dan (to'lovdan keyin u asinxron yangilanadi):
      // server summasi o'zgargan bo'lsa — u, o'zgarmagan bo'lsa mahalliy
      // kamaytirilgan summa qoladi.
      const refreshedPayable = findBranchPayable(refreshedBranches?.data?.data, id);
      if (refreshedPayable !== undefined && refreshedPayable !== settlementBalance) {
        setBalanceOverride(refreshedPayable);
      }
      return;
    }

    if (isAmountFromRouterState) {
      return;
    }

    const refreshedData = refreshed.data?.data;
    const refreshedEntry = Array.isArray(refreshedData) ? refreshedData[0] : refreshedData;
    // Menejer market kassasi: faqat `payable` (`cashbox.balance` — filial ulushi, chegara emas).
    const refreshedBalance = isManagerMarketView
      ? refreshedEntry?.payable
      : (type === "market" || type === "branch") && refreshedEntry?.berilishi_kerak !== undefined
        ? refreshedEntry.berilishi_kerak
        : refreshedEntry?.olinishi_kerak ??
          refreshedEntry?.cashbox?.balance ??
          refreshedEntry?.balance;

    if (
      refreshedBalance !== undefined &&
      refreshedBalance !== null &&
      toNumber(refreshedBalance) !== settlementBalance
    ) {
      setBalanceOverride(toNumber(refreshedBalance));
    }
  };

  const historyRows = useMemo<PaymentRow[]>(() => {
    const courierTransferHistory = cashboxHistory.filter(isCourierToBranchHistoryItem);
    // «Qabul qilingan» (kirim) o'tkazmalar bo'lsa — faqat ular va teskari yozuvlar (T6: teskari yozuv kuryer kassasida
    // kirim, u yolg'iz o'zi bu tanlovni yoqib, asl chiqim qatorlarini yashirmasin).
    const courierReceivedHistory = courierTransferHistory.some(
      (item) => isIncomeHistoryItem(item) && !isPaymentReversalRow(item),
    )
      ? courierTransferHistory.filter((item) => isIncomeHistoryItem(item) || isPaymentReversalRow(item))
      : [];
    const visibleHistory = isBranchDetailRequest
      ? historyTab === "payments"
        ? cashboxHistory.filter(isActualBranchToHqPaymentItem)
        : cashboxHistory
      : isMarketDetailRequest
        ? cashboxHistory
      : isCourierReceiveDetail
        ? historyTab === "payments" && courierReceivedHistory.length
          ? courierReceivedHistory
          : historyTab === "payments"
            ? courierTransferHistory
            : cashboxHistory
        : cashboxHistory;

    return visibleHistory.map((item: Record<string, unknown>, index: number) => {
      const amount = toNumber(item["amount"]);
      const createdByUser =
        toActor(item["created_by_user"]) ??
        toActor(item["createdByUser"]) ??
        toActor(item["created_user"]) ??
        toActor(item["createdUser"]) ??
        toActor(item["creator"]) ??
        toActor(item["admin"]) ??
        toActor(item["manager"]) ??
        toActor(item["createdBy"]);
      const sourceUser =
        toActor(item["source_user"]) ??
        toActor(item["sourceUser"]);
      const rowUser = toActor(item["user"]);
      const actorName = getActorDisplayName(createdByUser);
      const createdByName =
        actorName ||
        toMeaningfulString(item["created_user_name"]) ||
        toMeaningfulString(item["createdUserName"]) ||
        toMeaningfulString(item["creator_name"]) ||
        toMeaningfulString(item["creatorName"]) ||
        toMeaningfulString(item["admin_name"]) ||
        toMeaningfulString(item["manager_name"]) ||
        toMeaningfulString(item["created_by_name"]) ||
        toMeaningfulString(item["createdByName"]) ||
        toMeaningfulString(item["created_by_full_name"]) ||
        toMeaningfulString(item["createdByFullName"]) ||
        toOptionalString(item["created_by"]) ||
        toOptionalString(item["createdBy"]);
      const operationType =
        typeof item["operation_type"] === "string"
          ? item["operation_type"]
          : amount >= 0
            ? "income"
            : "expense";

      return {
        id: String(
          item["id"] ?? `${index}-${getHistoryDate(item) ?? "row"}`,
        ),
        amount,
        operation_type: operationType,
        source_type: toOptionalString(item["source_type"]) ?? toOptionalString(item["type"]),
        source_id: toOptionalString(item["source_id"]),
        // Qatorning o'z kassasi turi (tekis, bo'lmasa ichki `cashbox.cashbox_type`), keyingina sahifa turi — boshqa
        // kassaning yozuvi sahifa turini olmasin (2026-12-03: asosiy kassa jufti «Filial kassasi» bo'lib chiqardi).
        cashbox_type:
          toOptionalString(item["cashbox_type"]) ??
          toOptionalString(asRecord(item["cashbox"]).cashbox_type) ??
          toOptionalString(cashbox?.cashbox_type),
        // «Balans harakati» uchun (additiv): qaysi kassa qatori va operatsiyadan keyingi qoldiq.
        cashbox_id: toOptionalString(item["cashbox_id"]) ?? toOptionalString(asRecord(item["cashbox"]).id),
        // J2LZT8tG: kechikkan tuzatish ta'sir qilgan qatorda qayta hisoblangan qoldiq (popup, «Balans harakati»).
        balance_after: toOptionalNumber(item["restated_balance_after"]) ?? toOptionalNumber(item["balance_after"]),
        restated_balance_after: toOptionalNumber(item["restated_balance_after"]),
        created_by: createdByName,
        created_by_user: createdByUser,
        createdByUser: toActor(item["createdByUser"]),
        user: rowUser,
        source_user: sourceUser,
        sourceUser: toActor(item["sourceUser"]),
        payment_method:
          toOptionalString(item["payment_method"]) ??
          toOptionalString(item["method"]),
        payment_date: getHistoryDate(item),
        comment: toOptionalString(item["comment"]),
        payment_ack: toPaymentAck(item["payment_ack"]),
        receipt: toReceiptRef(item["receipt"]),
        // T6 — tuzatish belgisi va tafsilotdagi blok uchun.
        transfer_id: toOptionalString(item["transfer_id"]) ?? null,
        reverses_history_id: toOptionalString(item["reverses_history_id"]) ?? null,
        correction: toPaymentCorrection(item["correction"]),
        // P0 63HO6cBU (BE PR-A): filial kassasi oyog'i — tafsilotda karta va o'tkazma manbasi chiqmaydi.
        branch_leg: item["branch_leg"] === true ? true : undefined,
        // O'tkazma izi (BE #800): jamilarga kirmaydi, ro'yxatda juft — bitta qator.
        pass_through: item["pass_through"] === true ? true : undefined,
        pass_through_pair_id: toOptionalString(item["pass_through_pair_id"]) ?? null,
        pass_through_partner: toPassThroughPartner(item["pass_through_partner"]),
        createdAt: toOptionalString(item["createdAt"]),
        created_at: toOptionalString(item["created_at"]),
        cashbox: item["cashbox"] as PaymentRow["cashbox"],
      };
    });
  }, [
    cashbox?.cashbox_type,
    cashboxHistory,
    entityName,
    isBranchDetailRequest,
    isCourierReceiveDetail,
    isMarketDetailRequest,
    historyTab,
  ]);

  // «Balans harakati» — faqat ko'rilayotgan kassaning qatorlari (boshqa kassa qatorining `balance_after` i shu kassaniki
  // emas). Filial sahifasi tarixi 2026-12-03 dan faqat filial kassasidan — qo'riqchi sifatida qoladi.
  // O'tkazma izi (`pass_through`, ega 2026-11-26) kirmaydi: pul kassaga kirmagan, juft qoldiqni o'zgartirmaydi —
  // qolgan qatorlarning `balance_after` zanjiri buzilmaydi, «Kirim» / «Chiqim» esa shishmaydi.
  const viewedCashboxId = toOptionalString(cashbox?.id);
  const movementRows = useMemo(
    () =>
      historyRows.filter(
        (row) =>
          !isPassThroughRow(row) &&
          (!viewedCashboxId || !row.cashbox_id || String(row.cashbox_id) === viewedCashboxId),
      ),
    [historyRows, viewedCashboxId],
  );

  // M5 (qzjTMWPb): «Davr boshida» va davr jami serverdan (`GET /finance/history/daily`), yuklangan 100 qatordan emas.
  // Sana tanlanmagan bo'lsa davr = eng eski yuklangan kundan bugungacha. Doira `cash-detail` so'rovlari bilan bir xil;
  // menejer gateway'da faqat o'z filiali va kuryerlarini oladi (market so'ralsa filial qaytardi — shuning uchun yopiq).
  const dailyCashboxType = isCourierDetailRequest ? "couriers" : isMarketDetailRequest ? "markets" : isBranchDetailRequest ? "branch" : null;
  const viewerRoleName = String(currentRole).toLowerCase();
  const canReadDaily =
    viewerRoleName === "superadmin" || viewerRoleName === "admin" || (isCurrentManagerRole && !isMarketDetailRequest);
  const oldestLoadedDay = useMemo(() => {
    const times = movementRows.map(createdTime).filter((time) => time > 0);
    return times.length > 0 ? toISODate(new Date(Math.min(...times))) : "";
  }, [movementRows]);
  const dailyFrom = selectedDateFrom || oldestLoadedDay;
  const dailyParams = useMemo<FinanceDailyParams>(() => {
    const range = toDailyRange({ from: dailyFrom, to: selectedDateTo });
    return {
      from_date: range.from,
      to_date: range.to,
      user_id: id ?? undefined,
      cashbox_type: dailyCashboxType ?? undefined,
      ...(historyTab === "payments" && { source_types: PAYMENT_HISTORY_SOURCE_TYPES }),
      ...methodCardQuery,
    };
  }, [dailyCashboxType, dailyFrom, historyTab, id, methodCardQuery, selectedDateTo]);
  const dailyQuery = useFinanceHistoryDaily(dailyParams, Boolean(id && dailyFrom && dailyCashboxType && canReadDaily));
  const dailySummary = useMemo<MovementSummary | null>(() => {
    const daily = dailyQuery.isError ? null : dailyQuery.data;
    // 366 kundan uzun davr qisqartirilgan — bu davrning boshi emas.
    if (!daily || daily.from !== dailyFrom) return null;
    return {
      start: daily.openingBalance,
      now: daily.closingBalance,
      income: daily.totals.income,
      expense: daily.totals.expense,
    };
  }, [dailyFrom, dailyQuery.data, dailyQuery.isError]);

  // Menejer: kuryer kartasida «kechaga nisbatan» va 7 kunlik chiziq (maket `manager-payments-cash-detail-courier`).
  const courierTrendParams = useMemo<FinanceDailyParams>(() => {
    const range = lastDaysRange(COURIER_TREND_DAYS);
    return { from_date: range.from, to_date: range.to, user_id: id ?? undefined, cashbox_type: "couriers" };
  }, [id]);
  const courierTrendQuery = useFinanceHistoryDaily(courierTrendParams, Boolean(id) && isCourierReceiveDetail);
  const courierTrendDays = courierTrendQuery.isError ? undefined : courierTrendQuery.data?.days;
  const courierDayChange = useMemo(() => (courierTrendDays ? dayOverDay(courierTrendDays) : null), [courierTrendDays]);

  const income = useMemo(
    () =>
      movementRows.reduce((sum, row) => {
        if (row.operation_type !== "income") return sum;
        return sum + Math.abs(toNumber(row.amount));
      }, 0),
    [movementRows],
  );

  const expense = useMemo(
    () =>
      movementRows.reduce((sum, row) => {
        if (row.operation_type !== "expense") return sum;
        return sum + Math.abs(toNumber(row.amount));
      }, 0),
    [movementRows],
  );

  const handleExportExcel = async () => {
    const cashboxId = toOptionalString(cashbox?.id);
    if (!cashboxId || isExporting) return;

    setIsExporting(true);
    try {
      const response = await api.get(API_ENDPOINTS.EXPORT.CASHBOX_HISTORY_XLSX, {
        params: {
          cashbox_id: cashboxId,
          ...(selectedDateFrom && { from_date: selectedDateFrom }),
          ...(selectedDateTo && { to_date: selectedDateTo }),
          ...(historyTab === "payments" && { sourceTypes: PAYMENT_HISTORY_SOURCE_TYPES }),
        },
        responseType: "blob",
        timeout: LONG_REQUEST_TIMEOUT_MS,
      });
      const blob = response.data instanceof Blob
        ? response.data
        : new Blob([response.data], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `cashbox-history-${entityName || cashboxId}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      // FE-PAY-16: xato endi ko'rinadi (ilgari jim yutilardi).
      notify.error(t("common:error"), {
        description: (await getExportErrorMessage(error)) ?? t("excelExportError"),
      });
    } finally {
      setIsExporting(false);
    }
  };

  /** Muvaffaqiyat matni: chek AI tahliliga ketgan bo'lsa — shu haqda ham (maket `…-expense-receipt-confirm`). */
  const paymentSuccessText = (message: string, response: unknown) =>
    readLinkedReceiptStatus(response) === "pending" ? t("receipt.notify.withAi", { message }) : message;

  /**
   * To'lov xatosi matni: backend sababi (o'zbekcha); 403 da backend faqat umumiy inglizcha «Forbidden resource»
   * qaytarsa — tushunarli matn (masalan menejerga «Marketga to'lov» backend ochilguncha).
   */
  const paymentErrorText = (error: unknown, fallback: string) =>
    isGenericForbiddenError(error) ? t("paymentForbidden") : (getBackendErrorMessage(error) ?? fallback);

  /**
   * 63HO6cBU (BE PR-C) — menejerning marketga to'lovi:
   *  - 400 «Summa to'lash mumkin bo'lgan summadan oshib ketdi (To'lash mumkin: N so'm)» — backend matni summa maydoni
   *    ostida (umumiy xabarsiz), «To'lash mumkin» serverdan qayta o'qiladi;
   *  - 503 «Filial ulushini tekshirib bo'lmadi …» — backend matni xabarda; pul ko'chmagan, shuning uchun «natija
   *    noma'lum» ogohlantirishi yo'q.
   * Qolgan xatolar (403 «… to'lov HQ orqali», smena va boshqalar) — umumiy yo'l (backend matni xabarda).
   */
  const handleManagerMarketPaymentError = (error: unknown): boolean => {
    const message = getBackendErrorMessage(error);
    if (message && isPayableExceededError(error)) {
      setError("amount", { type: "server", message }, { shouldFocus: true });
      void refetchPaymentState();
      return true;
    }
    if (message && isShareCheckFailedError(error)) {
      notify.error(t("common:error"), { description: message });
      return true;
    }
    return false;
  };

  /**
   * C1 / FE-PAY-03: market to'lovi va filial → HQ — kuryer to'lovi kabi
   * `Idempotency-Key` bilan. Kalit to'lovning barmoq iziga bog'langan va javob
   * kelgunicha saqlanadi: 504 (gateway timeout — pul o'tgan bo'lishi mumkin)
   * dan keyin aynan shu to'lov qayta yuborilsa, backend uni ikkinchi marta
   * yozmaydi va `idempotent: true` qaytaradi.
   */
  const submitIdempotentPayment = async ({
    fingerprint,
    send,
    amount,
    successMessage,
    errorMessage,
    handleError,
  }: {
    fingerprint: string;
    send: (idempotencyKey: string) => Promise<{ data?: CashboxPaymentResponse }>;
    amount: number;
    successMessage: string;
    errorMessage: string;
    /** Xatoni o'zi ko'rsatdi (`true`) — umumiy xabar va «natija noma'lum» yo'li o'tkazib yuboriladi. */
    handleError?: (error: unknown) => boolean;
  }) => {
    const idempotencyKey = takePaymentKey(fingerprint);
    let response: { data?: CashboxPaymentResponse };
    try {
      response = await send(idempotencyKey);
    } catch (error) {
      // Kalit saqlanadi: aynan shu to'lov qayta yuborilsa backend uni
      // faqat bir marta o'tkazadi. Chek xatosi — «Chek rasmi» maydoni ostida.
      if (handleError?.(error)) {
        refetchShiftAfterPaymentError();
        return;
      }
      if (!receipt.applyServerError(error)) {
        notify.error(t("common:error"), { description: paymentErrorText(error, errorMessage) });
      }
      refetchShiftAfterPaymentError();
      if (isUncertainPaymentError(error)) {
        // Javob kelmadi — pul o'tgan bo'lishi mumkin: forma o'sha eski balans
        // bilan qolib, ko'r-ko'rona qayta bosilmasin.
        notify.warning(t("common:warning"), { description: t("paymentOutcomeUnknown"), duration: 10000 });
        await refetchPaymentState();
      } else if (type === "branch") {
        // P0 63HO6cBU: filial jamisi o'zgargan bo'lishi mumkin (backend 400 «Filial kassasida yetarli mablag' yo'q») —
        // chegara va summa qayta o'qiladi.
        void refetchPaymentState();
      }
      return;
    }

    settlePaymentKey(fingerprint);
    if (isIdempotentReplay(response)) {
      // Pul avvalgi (javobi yo'qolgan) urinishda o'tgan — "muvaffaqiyatli"
      // deyilmaydi va forma tozalanadi (bir bosishda yangi kalitli ikkinchi
      // to'lov ketib qolmasin); summa serverdan qayta o'qiladi.
      notify.warning(t("common:warning"), { description: t("paymentAlreadyRecorded"), duration: 8000 });
      if (isAmountFromRouterState) {
        setBalanceOverride(reduceBalanceTowardsZero(settlementBalance, amount));
      }
      resetActionForm();
      await refetchPaymentState();
      return;
    }

    notify.success(t("common:success"), { description: paymentSuccessText(successMessage, response) });
    await refreshAfterPayment(amount);
  };

  const onSubmit = async (values: CashboxActionFormValues) => {
    if (isTypeUnknown) return;
    const amount = parseAmountInput(values.amount);
    const paymentDate = new Date().toISOString();
    const comment = values.comment?.trim() || "";
    const normalizedPaymentMethod =
      values.paymentType === "transfer" ? "click" : values.paymentType;
    // Chek barmoq iziga kirmaydi: `payment` dan tashqarida, faqat so'rov tanasida.
    const receiptBody = receipt.receiptId ? { receipt_id: receipt.receiptId } : {};
    // Karta ham (cards1111b): faqat superadmin/admin, `click` va NOMLI HQ karta — Asosiy karta yuborilmaydi (backend
    // sukuti). Filial kartasi (`branch_card_id`) endi yo'q — filial kassasi bitta jami (P0 63HO6cBU).
    const hqCardId =
      canPickHqCard && normalizedPaymentMethod === "click" ? hqCardPicker.requestId(values.cardId) : undefined;
    const cardBody = hqCardId ? { card_id: hqCardId } : {};

    if (type === "branch") {
      // Filial ID si — URL'dagi `id` (fix3 dan oldingidek; FE-PAY-01
      // foydalanuvchi qarori #7 bilan qaytarilgan). `Idempotency-Key`
      // superadmin/admin'ning filialdan qabul qilishini himoya qiladi.
      const branchId = id;
      if (!branchId) return;
      // «Marketga o'tkazma» (ega 2026-11-11): filial pulni marketga o'tkazgan — `market_id` majburiy (barmoq izida
      // ham); karta yo'q (`cardBody` faqat `click` da to'ladi), chek — «O'tkazma» dagidek (`receiptBody`, 2026-11-12).
      const isMarketTransfer = values.paymentType === "click_to_market";
      const payment = {
        branch_id: branchId,
        amount,
        payment_method: normalizedPaymentMethod,
        ...(isMarketTransfer ? { market_id: values.marketId } : {}),
      };
      // C14: `source_user_id` yuborilmaydi (DTO'da yo'q → 400).
      await submitIdempotentPayment({
        fingerprint: branchToMainPaymentFingerprint(payment),
        send: (idempotencyKey) =>
          createPaymentBranchToMain.mutateAsync({
            data: { ...payment, payment_date: paymentDate, comment, ...receiptBody, ...cardBody },
            idempotencyKey,
          }),
        amount,
        successMessage: t(isMarketTransfer ? "branchToMarketPaymentSuccess" : "branchToMainPaymentSuccess"),
        errorMessage: t(isMarketTransfer ? "branchToMarketPaymentError" : "branchToMainPaymentError"),
      });
      return;
    }

    if (type === "courier") {
      if (!id || isCourierReceiveBlocked) return;
      // Server bergan summadan ortig'i yuborilmaydi (backend ham kuryer
      // kassasidan ortig'ini rad etadi) — xato summa maydoni ostida chiqadi.
      if (courierReceiveLimit !== null && amount > courierReceiveLimit) {
        setError("amount", {
          type: "max",
          message: t("amountExceedsBalance", {
            amount: formatMoneyLocalized(courierReceiveLimit, { withCurrency: false }),
          }),
        });
        return;
      }
      // Menejer (P0 63HO6cBU, BE PR-A): so'rov — faqat `{ courier_id, amount, payment_date, comment }`; usul, market va
      // karta (`payment_method` / `market_id` / `card_id` / `branch_card_id`) yuborilmaydi — server naqd yozadi.
      const payment: CourierPaymentIdentity = isMethodless
        ? { courier_id: id, amount, market_id: null }
        : {
            courier_id: id,
            amount,
            payment_method: normalizedPaymentMethod,
            market_id: isStoreTransfer ? values.marketId : null,
          };
      const paymentBody = isMethodless ? { courier_id: id, amount } : payment;
      // Kalit to'lovning barmoq iziga bog'langan (kuryer ID si ham ichida) —
      // javobi kelmagan har bir to'lov o'z kalitini saqlaydi.
      const fingerprint = courierPaymentFingerprint(payment);
      const idempotencyKey = takePaymentKey(fingerprint);
      // `apiRequest` har qanday javobga "muvaffaqiyatli" deydi — takroriy
      // (idempotent) javobni ajratish uchun bildirishnomalar shu yerda.
      let response: Awaited<ReturnType<typeof createPaymentCourier.mutateAsync>>;
      try {
        response = await createPaymentCourier.mutateAsync({
          data: { ...paymentBody, payment_date: paymentDate, comment, ...receiptBody, ...cardBody },
          idempotencyKey,
        });
      } catch (error) {
        // Kalit saqlanadi: aynan shu to'lov qayta yuborilsa backend uni
        // faqat bir marta o'tkazadi. Chek xatosi — «Chek rasmi» maydoni ostida.
        if (!receipt.applyServerError(error)) {
          notify.error(t("common:error"), { description: paymentErrorText(error, t("receivePaymentError")) });
        }
        refetchShiftAfterPaymentError();
        if (isUncertainPaymentError(error)) {
          // Javob kelmadi (504 / tarmoq) — pul o'tgan bo'lishi mumkin: boshqa
          // oyoqlardagi kabi ogohlantirilib, kassa qayta o'qiladi.
          notify.warning(t("common:warning"), { description: t("paymentOutcomeUnknown"), duration: 10000 });
          await refetchCashbox();
        }
        return;
      }

      // Javob keldi — faqat SHU to'lov yakunlandi; boshqa javobsiz to'lovlarning
      // kalitlari saqlanib qoladi.
      settlePaymentKey(fingerprint);
      if (isIdempotentReplay(response)) {
        // Pul avvalgi urinishda o'tgan: yangi summa bilan "muvaffaqiyatli"
        // ko'rsatilmaydi va balansdan qayta ayirilmaydi — serverdagi haqiqiy
        // holat qayta o'qiladi. Forma tozalanadi: bir bosishda ikkinchi
        // (endi yangi kalitli) to'lov ketib qolmasin.
        notify.warning(t("common:warning"), { description: t("paymentAlreadyRecorded"), duration: 8000 });
        // Menejer ro'yxatdan ochganda summa router state'dan keladi va qayta
        // o'qilgan kassa uni yangilamaydi — avvalgi (javobi yo'qolgan) urinish
        // shu summani allaqachon o'tkazgan, shuning uchun ekrandagi summa ham
        // shunga kamaytiriladi (barmoq izida summa bor — aynan o'sha to'lov).
        if (isAmountFromRouterState) {
          setBalanceOverride(reduceBalanceTowardsZero(settlementBalance, amount));
        }
        resetActionForm();
        await refetchCashbox();
        return;
      }
      notify.success(t("common:success"), { description: paymentSuccessText(t("receivePaymentSuccess"), response) });
      await refreshAfterPayment(amount);
      return;
    }

    // Marketga to'lov FAQAT market kassasiga — filial/kuryer ID si market_id
    // bo'lib ketmasin (ID lar bir xil raqamli fazoda).
    if (cashbox?.cashbox_type !== "markets" || !id) {
      notify.error(t("marketPaymentError"), { description: t("cashDetailNotMarketCashbox") });
      return;
    }
    // Menejer (63HO6cBU, BE PR-C): `{ market_id, amount, comment?, payment_date? }` — usul, karta va manba
    // yuborilmaydi (server naqd yozadi). Barmoq izi — avvalgi «cash» izi bilan bir xil (`marketPaymentFingerprint`).
    const payment: { market_id: string; amount: number; payment_method?: string } = isMethodless
      ? { market_id: id, amount }
      : { market_id: id, amount, payment_method: normalizedPaymentMethod };
    // C14: `source_user_id` yuborilmaydi (DTO'da yo'q → 400).
    await submitIdempotentPayment({
      fingerprint: marketPaymentFingerprint(payment),
      send: (idempotencyKey) =>
        createPaymentMarket.mutateAsync({
          data: { ...payment, payment_date: paymentDate, comment, ...cardBody },
          idempotencyKey,
        }),
      amount,
      successMessage: t("marketPaymentSuccess"),
      errorMessage: t("marketPaymentError"),
      handleError: isManagerMarketView ? handleManagerMarketPaymentError : undefined,
    });
  };

  const paymentMethodLabel = (value: CashboxActionFormValues["paymentType"]) =>
    paymentTypeOptions.find((option) => option.value === value)?.label ?? String(value ?? "");

  // ── Ko'rinish uchun hosilalar (pul hisobi yuqorida, o'zgarmagan) ─────────────────────────────────────────
  const isManagerBranchView = type === "branch" && isCurrentManagerRole;
  /** Summa (yashirilganda — «••••••»). */
  const money = (value: number) => (balanceVisible ? formatMoneyLocalized(value) : MASK);
  const cashboxLabel = (key: "main" | "courier" | "market" | "branch") => t(`v2Common.cashbox.${key}`);

  const hasEntityName = nameSources.some((source) => Boolean(toOptionalString(source?.name)?.trim()));
  const entityPhoneRaw = nameSources
    .map((source) => toOptionalString(source?.phone_number)?.trim())
    .find(Boolean);
  const entityPhone = entityPhoneRaw ? formatPhone(entityPhoneRaw) || entityPhoneRaw : undefined;
  const stateBranchName = toMeaningfulString(state?.entity?.branch_name);
  // Filial (superadmin/admin): sarlavha — filial nomi (state, F5 da GET /branches), aks holda «Filial kassasi».
  const branchTitle =
    stateBranchName ?? findBranchName(hqBranchesQuery.data?.data, id) ?? t("v2CashDetail.header.branchFallback");
  const stateEntityName = toMeaningfulString(state?.entity?.name);
  // Menejersiz filial qatorida `name` — filial nomining o'zi.
  const branchManagerName = stateEntityName && stateEntityName !== stateBranchName ? stateEntityName : undefined;
  // Menejer → HQ (faqat ko'rish): state'dagi HQ nomi (`/payments` dagi «Berilishi kerak»), aks holda «Asosiy filial».
  const hqName = stateEntityName ?? t("mainBranchFallback");

  const pageTitle = isTypeUnknown
    ? entityName
    : type === "branch"
      ? isManagerBranchView
        ? hqName
        : branchTitle
      : entityName;
  const pageBadge = isTypeUnknown ? null : isManagerBranchView ? (
    <Badge icon={Building2}>{t("v2CashDetail.header.hqCashbox")}</Badge>
  ) : (
    <Badge icon={TYPE_ICON[type]}>{cashboxLabel(type)}</Badge>
  );
  const phonePart = hasEntityName ? entityPhone : undefined;
  const pageSubtitle = isTypeUnknown
    ? undefined
    : type === "courier"
      ? joinParts(
          isCurrentManagerRole
            ? ownBranchName && t("v2CashDetail.header.branchCourier", { branch: ownBranchName })
            : courierReceiveInfo?.is_hq_courier === true && t("v2CashDetail.header.hqCourier"),
          phonePart,
        )
      : type === "market"
        ? joinParts(phonePart, toMeaningfulString(state?.entity?.region))
        : isManagerBranchView
          ? ownBranchName
            ? t("v2CashDetail.header.hqTransfer", { branch: ownBranchName })
            : t("v2CashDetail.header.hqTransferFallback")
          : joinParts(
              branchManagerName && t("v2CashDetail.header.manager", { name: branchManagerName }),
              branchManagerName ? entityPhone : undefined,
            );

  // «Hisob-kitob holati» kartasi.
  const settlementTitle = isCourierReceiveDetail ? cashboxLabel("courier") : t("v2CashDetail.settlement.title");
  const settlementDescription = isTypeUnknown
    ? undefined
    : isManagerBranchView
      ? t("v2CashDetail.settlement.counterparty", { name: hqName })
      : isCourierReceiveDetail
        ? t("v2CashDetail.settlement.receiver", { name: joinParts(cashboxLabel("main"), ownBranchName) })
        : type === "market" && isCurrentManagerRole
          ? t("v2CashDetail.settlement.counterparty", { name: joinParts(cashboxLabel("branch"), ownBranchName) })
          : t("v2CashDetail.settlement.counterparty", { name: cashboxLabel("main") });
  // Superadmin/admin filial kassasida faqat «Qabul qilinishi kerak» (Dilshod, 2026-11-14): filialning o'z kassasidagi
  // pul («Kassadagi summa», naqd / o'tkazma bo'linmasi) HQ'ga kerak emas — HQ menejerdan qancha olishini ko'radi.
  // Menejer market kassasida yo'q (BE PR-C): `cashbox.balance` — filial ulushi, marketning kassasi emas.
  const hasCashboxAmount =
    !isManagerBranchView &&
    !isHqBranchView &&
    !isManagerMarketView &&
    hqMarketSale === undefined &&
    (detailEntry?.kassadagi_summa !== undefined || cashbox?.balance !== undefined);
  const cashboxSplit = {
    cash: toOptionalNumber(cashbox?.balance_cash),
    card: toOptionalNumber(cashbox?.balance_card),
  };
  // Qarama-qarshi qator (maket: «Berilishi kerak 0 so'm» / «Qabul qilinishi kerak …»). Superadmin/admin filial
  // sahifasida asosiy son allaqachon filialning `berilishi_kerak` i — u qatorda takrorlanmaydi; menejer → HQ
  // sahifasida «Qabul qilinishi kerak» settlement'dan (`HqCoverage`), payable-to-hq uni bermaydi.
  const counterRowCandidate = !hasSettlementDetails || isHqBranchView || isManagerBranchView || isManagerMarketView
    ? null
    : balanceLabelKey === "toBeReceived"
      ? { label: t("toBeGiven"), value: displayAmountToGive }
      : balanceLabelKey === "toBeGiven"
        ? { label: t("toBeReceived"), value: displayAmountToReceive }
        : null;
  // HQ market kartasi (maket 2) — faqat ikki summa; market HQ'ga qarzdor bo'lsagina «Qabul qilinishi kerak» qatori.
  const counterRow =
    hqMarketSale !== undefined && counterRowCandidate && counterRowCandidate.value <= 0 ? null : counterRowCandidate;
  // Menejer → HQ: kassa (settlement) — faqat ko'rsatish uchun.
  const managerSettlement = asRecord(asRecord(managerSettlementQuery.data).data);
  const managerKassa = asRecord(managerSettlement.kassa);
  const managerKassaTotal = isManagerBranchView ? toOptionalNumber(managerKassa.total) : undefined;
  const managerReceivable = toOptionalNumber(managerSettlement.olinishi_kerak);
  // HQ'ning filialga qarzi (HQ qarzidan ortiq qabul qilgan, «Kassa qarzga ishlaydi»): HQ ko'rinishida GET /branches
  // qatoridan, menejerda settlement'dan. Ikkalasida ham asosiy son («Qabul qilinishi kerak» / «Berilishi kerak») 0.
  const hqDebt = isHqBranchView
    ? findBranchHqDebt(hqBranchesQuery.data?.data, id)
    : isManagerBranchView
      ? Math.max(toOptionalNumber(managerSettlement.hq_qarzi) ?? 0, 0)
      : 0;

  // Amal formasi matnlari (maket).
  const typedAmount = parseAmountInput(watch("amount"));
  const formTitle =
    type === "courier"
      ? t("v2CashDetail.form.courierTitle")
      : type === "market"
        ? t("v2CashDetail.form.marketTitle")
        : t("v2CashDetail.form.branchTitle");
  const formSubtitle =
    type === "courier"
      ? isCurrentManagerRole
        ? t("v2CashDetail.form.courierToBranch")
        : t("v2CashDetail.form.courierToMain")
      : type === "market"
        ? isCurrentManagerRole
          ? t("v2CashDetail.form.marketSubtitleBranch")
          : t("v2CashDetail.form.marketSubtitle")
        : t("v2CashDetail.form.branchSubtitle");
  const amountHint =
    type === "courier" && courierReceiveLimit !== null
      ? t("v2CashDetail.form.limitHint", { amount: money(courierReceiveLimit) })
      : isManagerMarketView
        ? t("v2CashDetail.form.payableLimitHint", { amount: money(displayBalance) })
        : hqMarketSale === null
          ? undefined
        : type === "market"
          ? t("v2CashDetail.form.payableHint", { amount: money(displayBalance) })
          : t("v2CashDetail.form.receivableHint", { amount: money(displayBalance) });
  const submitLabel =
    type === "market"
      ? t("v2CashDetail.form.pay")
      : typedAmount > 0
        ? t("v2CashDetail.form.receiveAmount", { amount: formatMoneyLocalized(typedAmount) })
        : t("v2CashDetail.form.receive");

  /**
   * Tasdiq oynasidagi «Qayerdan → Qayerga» (maket matnlari). `branchMarketName` — filial sahifasidagi «Marketga
   * o'tkazma» (ega 2026-11-11): pul filialdan to'g'ridan-to'g'ri marketga ketgan — «Filial kassasi → Market kassasi
   * (nomi)»; asosiy kassa faqat iz (sof 0), shuning uchun ko'rsatilmaydi.
   */
  const getPaymentTransfer = (branchMarketName?: string): ConfirmTransfer => {
    if (type === "courier") {
      return {
        from: { title: cashboxLabel("courier"), meta: entityName },
        to: isCurrentManagerRole
          ? { title: cashboxLabel("branch"), meta: ownBranchName }
          : { title: cashboxLabel("main") },
      };
    }
    if (type === "market") {
      // Menejer marketga o'z filiali kassasidan to'laydi (ega 2026-11-11).
      return {
        from: isCurrentManagerRole ? { title: cashboxLabel("branch"), meta: ownBranchName } : { title: cashboxLabel("main") },
        to: { title: cashboxLabel("market"), meta: entityName },
      };
    }
    if (branchMarketName) {
      return {
        from: { title: cashboxLabel("branch"), meta: branchTitle },
        to: { title: cashboxLabel("market"), meta: branchMarketName },
      };
    }
    return { from: { title: cashboxLabel("branch"), meta: branchTitle }, to: { title: cashboxLabel("main") } };
  };

  /**
   * P0 63HO6cBU: filial kassasi jamisi va «Kassa qarzga ishlaydi» sozlamasini serverdan QAYTA o'qib, chegarani
   * qaytaradi. Chegara yo'q (qarz yoqiq / noma'lum) yoki o'qib bo'lmadi — `null` (to'smaydi, backend hal qiladi).
   */
  const readFreshBranchTotalLimit = async (): Promise<number | null> => {
    try {
      const [cashboxResult, branchesResult] = await Promise.all([refetchCashbox(), hqBranchesQuery.refetch()]);
      if (cashboxResult?.isError || branchesResult?.isError) return null;
      if (findBranchDebtEnabled(branchesResult?.data?.data, id) !== false) return null;
      const freshData = asRecord(cashboxResult?.data).data;
      const freshEntry = asRecord(Array.isArray(freshData) ? freshData[0] : freshData);
      const freshCashbox = asRecord(freshEntry.cashbox ?? freshEntry);
      if (freshCashbox.cashbox_type !== "branch") return null;
      const total = toOptionalNumber(freshCashbox.balance);
      return total === undefined ? null : Math.max(total, 0);
    } catch {
      return null;
    }
  };

  /**
   * Tasdiq oynasidan OLDIN — ochiq bo'lmasligi kerak bo'lgan holatlar: forma
   * xatosi tasdiqdan keyin emas, darhol, maydon ostida ko'rinsin.
   * Keyin `useConfirm` (summa, to'lov turi, qayerdan → qayerga, izoh); faqat «Tasdiqlash»
   * bosilsa — `onSubmit` (to'lov, idempotentlik va natija xabarlari o'zgarmagan).
   */
  const requestPaymentConfirm = async (values: CashboxActionFormValues) => {
    if (isTypeUnknown) return;
    if (type === "courier") {
      if (!id || isCourierReceiveBlocked) return;
      const amount = parseAmountInput(values.amount);
      if (courierReceiveLimit !== null && amount > courierReceiveLimit) {
        setError("amount", {
          type: "max",
          message: t("amountExceedsBalance", {
            amount: formatMoneyLocalized(courierReceiveLimit, { withCurrency: false }),
          }),
        }, { shouldFocus: true });
        return;
      }
    }
    if (type === "market" && (cashbox?.cashbox_type !== "markets" || !id)) {
      notify.error(t("marketPaymentError"), { description: t("cashDetailNotMarketCashbox") });
      return;
    }
    // 63HO6cBU (BE PR-C): menejer «To'lash mumkin» dan ortiq to'lay olmaydi — xato maydon ostida, tasdiq ochilmaydi
    // (matn — backendning 400 matni bilan bir xil; chegara aniq, yaxlitlanmagan).
    if (isManagerMarketView && parseAmountInput(values.amount) > managerMarketLimit) {
      setError(
        "amount",
        { type: "max", message: t("v2CashDetail.form.payableExceeded", { amount: exactMoneyText(managerMarketLimit) }) },
        { shouldFocus: true },
      );
      return;
    }
    if (type === "branch" && (!id || isCurrentManagerRole)) return;
    // P0 63HO6cBU: filialdan qabulda (har qanday usulda) summa filial kassasining JAMI qoldig'i bilan solishtiriladi —
    // naqd/karta bo'lagi bilan emas. «Kassa qarzga ishlaydi» yoqilgan filial (yoki qoldiq / sozlama noma'lum) —
    // tekshiruv yo'q, backend hal qiladi. Keshdagi jami eskirgan bo'lishi mumkin — oshsa, avval qayta o'qiladi va
    // yangi qiymat bilan solishtiriladi (o'qib bo'lmasa — to'smaydi). Chek rasmidan OLDIN: yetmasa rasm so'ralmaydi.
    if (type === "branch" && branchTotalLimit !== null && parseAmountInput(values.amount) > branchTotalLimit) {
      const freshLimit = await readFreshBranchTotalLimit();
      if (freshLimit !== null && parseAmountInput(values.amount) > freshLimit) {
        setError(
          "amount",
          { type: "max", message: t("v2CashDetail.form.branchTotalShort", { amount: exactMoneyText(freshLimit) }) },
          { shouldFocus: true },
        );
        return;
      }
    }
    // Rasm majburiy, lekin yo'q — maydon xatosi, tasdiq ochilmaydi va so'rov ketmaydi.
    if (receipt.busy || !receipt.validate()) return;
    // cards1111b: marketga to'lovda pul chiqadigan NOMLI HQ kartasida yetmaydi — xato maydon ostida turibdi, tasdiq
    // ochilmaydi.
    if (values.paymentType === "click" && type === "market" && hqCardPicker.shortOf(values.cardId, parseAmountInput(values.amount))) {
      setFocus("cardId");
      return;
    }
    // Ikki marta bosish: oyna ochiq yoki to'lov ketayotganda ikkinchi tasdiq ochilmaydi.
    if (paymentLockRef.current) return;
    paymentLockRef.current = true;
    try {
      const comment = values.comment?.trim() || "";
      const marketName =
        values.paymentType === "click_to_market"
          ? marketOptions.find((option) => option.value === values.marketId)?.label ?? values.marketId
          : "";
      const isClick = values.paymentType === "click";
      const hqCard =
        canPickHqCard && isClick && hqCardPicker.cards.length > 1 ? hqCardPicker.resolve(values.cardId) : null;
      const ok = await confirm({
        tone: "success",
        title: t("v2CashDetail.confirm.title"),
        description: t("v2CashDetail.confirm.description"),
        amount: {
          value: parseAmountInput(values.amount),
          // Menejerning kuryerdan qabulida usul yo'q — faqat summa va qayerdan → qayerga (P0 63HO6cBU).
          ...(isMethodless ? {} : { badge: <Badge>{paymentMethodLabel(values.paymentType)}</Badge> }),
        },
        // Filialdan marketga: market nomi «Qayerga» da — alohida «Market» qatori takrorlanmaydi.
        transfer: getPaymentTransfer(type === "branch" && marketName ? marketName : undefined),
        rows: [
          ...(marketName && type !== "branch" ? [{ label: t("v2CashDetail.confirm.market"), value: marketName }] : []),
          ...(hqCard ? [{ label: t("cashboxCards.picker.confirmRow"), value: hqCard.name }] : []),
          ...(receipt.receiptId ? [{ label: t("receipt.confirm.label"), value: <ReceiptAttachedValue /> }] : []),
          ...(comment ? [{ label: t("v2CashDetail.confirm.comment"), value: comment, stacked: true }] : []),
        ],
        confirmLabel: t("v2CashDetail.confirm.confirm"),
        confirmIcon: CircleCheck,
      });
      if (ok) await onSubmit(values);
    } finally {
      paymentLockRef.current = false;
    }
  };

  // Tarix ro'yxati holati: filial sahifasida — tarix so'rovlari, kuryer/market — kassa javobi (sana/tab almashganda).
  const historyLoading = isBranchDetailRequest ? branchHistoryQuery.isLoading : isRefreshingCashbox;
  const branchHistoryError = branchHistoryQuery.isError ? (branchHistoryQuery.error ?? true) : undefined;
  // Kuryer/market: sana/tab almashgach kassa so'rovi yiqilsa — oldingi filtrning tarixi (saqlangan javob)
  // yangi filtr natijasidek ko'rinmasin: ro'yxat o'rnida xato + «Qayta urinish».
  const historyError = isBranchDetailRequest
    ? branchHistoryError
    : isCashboxError && freshCashboxResponse === undefined
      ? (cashboxError ?? true)
      : undefined;
  const historySubtitle = isTypeUnknown
    ? undefined
    : type === "courier"
      ? t("v2CashDetail.history.courier")
      : type === "market"
        ? t("v2CashDetail.history.market")
        : isManagerBranchView && ownBranchName
          ? t("v2CashDetail.history.named", { name: ownBranchName })
          : t("v2CashDetail.history.branch");

  const backLabel = t("v2CashDetail.back");
  if (isLoading && cashboxResponse === undefined) {
    return <CashDetailSkeleton />;
  }

  if (isCashboxError && cashboxResponse === undefined) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader back={goBack} backLabel={backLabel} title={pageTitle} meta={pageBadge} />
        <Card>
          <ErrorState
            size="card"
            error={cashboxError}
            // Menejer market kassasi (BE PR-C): 403 — backendning aniq sababi, 503 — «Filial ulushini tekshirib bo'lmadi …».
            description={isManagerMarketRequest ? managerMarketPageErrorText(cashboxError) : undefined}
            onRetry={() => void refetchCashbox()}
          />
        </Card>
      </div>
    );
  }

  const eyeButton = (
    <IconButton
      variant="secondary"
      size="sm"
      icon={balanceVisible ? Eye : EyeOff}
      label={t("v2CashDetail.settlement.hide")}
      aria-pressed={!balanceVisible}
      onClick={() => setBalanceVisible((prev) => !prev)}
    />
  );

  const settlementCard = (
    <Card
      title={settlementTitle}
      description={settlementDescription}
      actions={eyeButton}
      bodyClassName="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-semibold text-text-muted">
          {hqMarketSale === undefined
            ? balanceLabel
            : hqMarketSale?.confirmEnabled === false
              ? t("v2CashDetail.settlement.hqMarket.soldLabel")
              : t("v2CashDetail.settlement.hqMarket.confirmedLabel")}
        </span>
        <MoneyFigure value={hqMarketSale === null ? null : displayBalance} hidden={!balanceVisible} />
        {hqMarketSale !== undefined ? (
          <span className="text-xs text-text-muted" data-testid="hq-market-confirmed-hint">
            {!hqMarketSale
              ? t("v2CashDetail.settlement.hqMarket.unavailable")
              : hqMarketSale.confirmEnabled
                ? t("v2CashDetail.settlement.hqMarket.confirmedHint", { hours: hqMarketHoursText(hqMarketSale) })
                : t("v2CashDetail.settlement.hqMarket.soldHint", { count: hqMarketSale.soldCount })}
          </span>
        ) : null}
        {hqDebt > 0 ? (
          <div className="mt-2 flex flex-col gap-0.5 rounded-[10px] bg-sunken px-3 py-2" data-testid="hq-debt">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold text-text">
                {isManagerBranchView ? t("v2CashDetail.settlement.hqDebtManager") : t("v2CashDetail.settlement.hqDebt")}
              </span>
              <span className="whitespace-nowrap font-semibold text-text">{money(hqDebt)}</span>
            </div>
            <span className="text-xs text-text-muted">{t("v2CashDetail.settlement.hqDebtHint")}</span>
          </div>
        ) : null}
        {balanceVisible && courierDayChange ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
            <DeltaChip
              value={courierDayChange.amount}
              goodWhen="none"
              text={formatSignedMoneyLocalized(courierDayChange.amount, { withCurrency: false })}
            />
            <span>{t("v2Daily.vsYesterdayCourier")}</span>
          </span>
        ) : null}
        {balanceVisible && courierTrendDays ? (
          <ClosingSpark
            days={courierTrendDays}
            name={t("v2CashDetail.movement.title")}
            caption={t("v2Daily.sparkCaptionDays", { count: COURIER_TREND_DAYS })}
            language={i18n.resolvedLanguage ?? i18n.language}
            className="mt-2.5"
          />
        ) : null}
      </div>

      {isManagerBranchView && managerKassaTotal !== undefined ? (
        <HqCoverage
          // HQ qarzi bor (HQ ortiqcha qabul qilgan) — berilishi kerak 0, «kassa yetarlimi» o'lchagichi ma'nosiz;
          // kassa va kuryerlardan olinishi kerak qatorlari qoladi.
          showMeter={hqDebt <= 0}
          payable={displayBalance}
          cashbox={managerKassaTotal}
          receivable={managerReceivable}
          hidden={!balanceVisible}
        />
      ) : null}

      {/* Toggle o'chiq — katta son o'zi «Sotilgan», qator va chiziq takrorlanmaydi. */}
      {hqMarketShown?.confirmEnabled ? <HqMarketSaleSummary sale={hqMarketShown} hidden={!balanceVisible} /> : null}

      {hasCashboxAmount ? (
        <div className="flex flex-col gap-1">
          <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold text-text">
            <span>{t("amountInCashbox")}</span>
            <span className="whitespace-nowrap">{money(settlementDetails.cashboxAmount)}</span>
          </div>
          {/* P0 63HO6cBU: menejer kuryerdan faqat summa qabul qiladi (server naqd yozadi) — kuryer kassasi uning uchun
              bitta jami, naqd / o'tkazma bo'linmasi chizilmaydi. SA/A (HQ kuryeri) — avvalgidek. */}
          {isCourierReceiveDetail ? null : (
            <CashSplit
              cash={cashboxSplit.cash}
              card={cashboxSplit.card}
              total={settlementDetails.cashboxAmount}
              hidden={!balanceVisible}
            />
          )}
        </div>
      ) : null}

      {counterRow ? (
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3 text-sm">
          <span className="text-text-muted">{counterRow.label}</span>
          <span className="whitespace-nowrap font-semibold text-text">{money(counterRow.value)}</span>
        </div>
      ) : null}
    </Card>
  );

  const shiftLockedDescription =
    type === "courier"
      ? isCurrentManagerRole
        ? t("cashDetail.shift.banner.courierBranch")
        : t("cashDetail.shift.banner.courierMain")
      : type === "market"
        ? isCurrentManagerRole
          ? // Menejer marketga o'z filiali kassasidan to'laydi — smena filial kassasida.
            t("cashDetail.shift.banner.marketBranch")
          : t("cashDetail.shift.banner.market")
        : t("cashDetail.shift.banner.branchReceive");

  const actionCard = isTypeUnknown ? (
    <Card>
      <PageAlert tone="warning">{t("cashDetailTypeUnknown")}</PageAlert>
    </Card>
  ) : isManagerBranchView ? (
    // Ega qarori (#7, IjqTYQks 2026-10-25): menejer HQ'ga pul o'tkazmaydi — HQ filial pulini o'zi qabul qiladi.
    // Sahifa faqat ko'rish uchun: hisob-kitob holati va tarix; forma (va smena qulfi) yo'q.
    <Card>
      <PageAlert tone="info">{t("v2CashDetail.form.hqReceives")}</PageAlert>
    </Card>
  ) : isCourierReceiveBlocked ? (
    <Card title={formTitle} description={formSubtitle}>
      <PageAlert tone="warning">{courierReceiveBlockedMessage}</PageAlert>
    </Card>
  ) : shiftState.status === "closed" ? (
    <ShiftLockedCard
      title={formTitle}
      description={shiftLockedDescription}
      onOpenShift={() => setIsOpenShiftOpen(true)}
    />
  ) : (
    <CashboxActionFormCard
      type={type}
      actionLabel={formTitle}
      actionSubLabel={formSubtitle}
      alert={isCourierReceiveCheckFailed ? <PageAlert tone="info">{t("receiveCheckFailed")}</PageAlert> : null}
      submitLabel={submitLabel}
      amountLabel={t("v2CashDetail.form.amount")}
      amountHint={amountHint}
      infoAlert={
        type === "market"
          ? t("v2CashDetail.form.marketInfo")
          : type === "branch" && isStoreTransfer
            ? t("v2CashDetail.form.branchToMarketInfo")
            : null
      }
      paymentTypeLabel={t("v2CashDetail.form.paymentType")}
      showMarketSelect={isStoreTransfer}
      marketLabel={t("v2CashDetail.form.market")}
      marketPlaceholder={t("v2CashDetail.form.marketPlaceholder")}
      marketHint={t("v2CashDetail.form.marketHint")}
      marketOptions={marketOptions}
      marketLoading={marketsLoading}
      submitLoading={isSubmitting}
      submitDisabled={(isStoreTransfer && !selectedMarketId) || receipt.busy}
      receiptField={<ReceiptField receipt={receipt} viewerDescription={formTitle} />}
      cardField={
        isClickPayment && canPickHqCard ? (
          <>
            <Controller
              control={control}
              name="cardId"
              render={({ field }) => (
                <CashboxCardSelectField
                  ref={field.ref}
                  picker={hqCardPicker}
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  direction={type === "market" ? "out" : "in"}
                  label={type === "branch" ? t("cashboxCards.picker.hqLabel") : undefined}
                  amount={parseAmountInput(watch("amount"))}
                  balanceVisible={balanceVisible}
                />
              )}
            />
          </>
        ) : null
      }
      onSubmitAttempt={() => receipt.validate({ moveFocus: false })}
      commentLabel={t("v2CashDetail.form.comment")}
      commentPlaceholder={t("v2CashDetail.form.commentPlaceholder")}
      paymentTypeOptions={paymentTypeOptions}
      control={control}
      register={register}
      errors={errors}
      handleSubmit={handleSubmit}
      onSubmit={requestPaymentConfirm}
    />
  );

  const historyCard = (
    <Card
      padding="none"
      className="min-w-0 flex-[2_1_480px] overflow-hidden"
      title={t("v2CashDetail.history.title")}
      description={historySubtitle}
      actions={
        // FE-PAY-16: cashbox-history.xlsx faqat ADMIN/SUPERADMIN uchun —
        // menejerga tugma ko'rsatilmaydi (403 olib, hech narsa bo'lmasdi).
        isCurrentManagerRole ? null : (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={Download}
            loading={isExporting}
            disabled={!cashbox?.id}
            onClick={handleExportExcel}
          >
            {t("v2CashDetail.history.excel")}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-4 px-5 py-4 max-md:px-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-[999_1_auto] max-md:w-full">
            <SegmentedControl<"all" | "payments">
              ariaLabel={t("v2CashDetail.history.tabsLabel")}
              fullWidth="phone"
              value={historyTab}
              onValueChange={setHistoryTab}
              options={[
                { value: "all", label: t("v2CashDetail.history.all") },
                { value: "payments", label: t("v2CashDetail.history.payments") },
              ]}
            />
          </div>
          <DateRange
            className="min-w-[200px] flex-[1_1_240px] md:max-w-[320px]"
            value={{ from: selectedDateFrom, to: selectedDateTo }}
            onChange={setSelectedDates}
          />
        </div>
        {showMethodFilter || cardFilter.available ? (
          <div className="flex flex-wrap items-center gap-3">
            <HistoryMethodCardFilters
              filters={methodCard.filters}
              onChange={methodCard.update}
              showMethod={showMethodFilter}
              card={cardFilter.available ? cardFilter : null}
              className="flex min-w-0 flex-[999_1_auto] flex-wrap items-center gap-3"
              itemClassName="min-w-[200px] flex-[1_1_220px] md:max-w-[300px]"
            />
            {methodCardActive || selectedDateFrom || selectedDateTo ? (
              <Button
                variant="link"
                size="sm"
                className="shrink-0 max-md:min-h-11"
                onClick={() => {
                  setSelectedDates({ from: "", to: "" });
                  methodCard.clear();
                }}
              >
                {t("ui:filters.clearAll")}
              </Button>
            ) : null}
          </div>
        ) : null}
        {!historyLoading && !historyError && movementRows.length > 0 ? (
          <BalanceMovement
            rows={movementRows}
            type={type}
            income={income}
            expense={expense}
            viewerRole={currentRole}
            // Usul / karta filtri bilan qatorlar ketma-ket emas — qoldiq chizig'i chizilmaydi («To'lov o'tkazmalari» kabi).
            continuous={historyTab === "all" && !methodCardActive}
            summary={dailySummary}
            truncated={movementRows.length >= HISTORY_PAGE_LIMIT}
            // Superadmin/admin filial kassasida «Hozir» (filial kassasidagi joriy qoldiq) yo'q (Dilshod, 2026-11-14) —
            // «Kassadagi summa» kabi; «Davr boshida», Kirim / Chiqim va grafik qoladi.
            hideNow={isHqBranchView}
          />
        ) : null}
      </div>
      <div className="border-t border-border">
        <PaymentHistoryList
          withContainer={false}
          data={historyRows}
          isLoading={historyLoading}
          error={historyError}
          onRetry={() => {
            if (!isBranchDetailRequest) {
              void refetchCashbox();
              return;
            }
            void branchHistoryQuery.refetch();
          }}
          showSourceUser={type === "branch"}
          // Tafsilotda «Operatsiyadan keyingi balans» — faqat shu kassa yozuvlarida.
          balanceCashboxId={viewedCashboxId}
        />
      </div>
    </Card>
  );

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader back={goBack} backLabel={backLabel} title={pageTitle} meta={pageBadge} description={pageSubtitle} />
      <div className="flex flex-wrap items-start gap-6 max-md:gap-4">
        {/* Menejer market kassasida tarix yo'q (BE PR-C: marketning tarixi va umumiy qarzi menejerga berilmaydi —
            `history: []`) — doim bo'sh «Operatsiyalar tarixi» chizilmaydi; ustun maketdagi kengligida qoladi. */}
        <div
          className={cx(
            "flex min-w-0 flex-[1_1_340px] flex-col gap-6 max-md:gap-4",
            isManagerMarketView && "max-w-[560px]",
          )}
        >
          {settlementCard}
          {actionCard}
        </div>
        {isManagerMarketView ? null : historyCard}
      </div>
      <OpenShiftFlow
        open={isOpenShiftOpen}
        onClose={closeOpenShift}
        onOpened={handleShiftOpened}
        shiftOpen={isShiftOpen}
        openerName={shiftState.currentUserName}
        onRefetchShift={shiftState.refetch}
      />
    </div>
  );
};

/** Bo'sh bo'lmagan qismlarni « · » bilan qo'shadi. */
const joinParts = (...parts: Array<string | false | null | undefined>) =>
  parts.filter((part): part is string => Boolean(part)).join(" · ") || undefined;

/** Katta summa (`.el-stat-value` + `.el-stat-unit`): «1 155 000 so'm». */
const MoneyFigure = ({ value, hidden }: { value: number | null; hidden: boolean }) => {
  const { i18n } = useTranslation();
  const language = resolveMoneyLanguage(i18n.resolvedLanguage ?? i18n.language);
  if (value === null) {
    // Summa noma'lum (server hisoblay olmadi) — 0 deb ko'rsatilmaydi.
    return (
      <span className="text-[28px] leading-9 font-bold text-text-muted max-md:text-[22px] max-md:leading-[30px]">—</span>
    );
  }
  return (
    <span className="whitespace-nowrap text-[28px] leading-9 font-bold tracking-[-.01em] text-text proportional-nums max-md:text-[22px] max-md:leading-[30px]">
      {hidden ? MASK : formatMoneyLocalized(value, { language, withCurrency: false })}
      <span className="sr-only"> </span>
      <span className="ml-1 text-sm font-semibold tracking-normal text-text-muted">{CURRENCY_LABEL[language]}</span>
    </span>
  );
};

/** Sahifa ogohlantirishi (`.el-alert` + ton): forma o'rnida yoki ustida. */
const PageAlert = ({ tone, children }: { tone: "warning" | "info"; children: ReactNode }) => {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      role="alert"
      className={cx(
        "flex items-start gap-3 rounded-xl px-4 py-3 text-sm",
        tone === "warning" ? "bg-warning-soft text-warning-fg" : "bg-info-soft text-info-fg",
      )}
    >
      <Icon aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0 text-text">{children}</div>
    </div>
  );
};

/** «Kassadagi summa» taqsimoti: segment chizig'i + legenda (Naqd / O'tkazma). Ikkalasi ma'lum va ≥ 0 bo'lsa. */
const CashSplit = ({
  cash,
  card,
  total,
  hidden,
}: {
  cash?: number;
  card?: number;
  total: number;
  hidden: boolean;
}) => {
  const { t } = useTranslation("payments");
  if (cash === undefined || card === undefined || cash < 0 || card < 0 || cash + card <= 0) return null;
  const sum = cash + card;
  const cashShare = (cash / sum) * 100;
  const cardShare = 100 - cashShare;
  const shown = (value: number) => (hidden ? MASK : formatMoneyLocalized(value));
  const items = [
    { key: "cash", icon: Banknote, label: t("v2Common.paymentMethod.cash"), value: cash, share: cashShare, swatch: "bg-chart-1" },
    { key: "card", icon: ArrowLeftRight, label: t("v2Common.paymentMethod.transfer"), value: card, share: cardShare, swatch: "bg-chart-2" },
  ];
  return (
    <>
      <div
        role="img"
        aria-label={t("v2CashDetail.settlement.splitLabel", {
          total: shown(total),
          cash: shown(cash),
          cashShare: formatPercentLocalized(cashShare),
          card: shown(card),
          cardShare: formatPercentLocalized(cardShare),
        })}
        className="flex h-2.5 gap-0.5"
      >
        {items
          .filter((item) => item.value > 0)
          .map((item) => (
            <span
              key={item.key}
              className={cx("block h-full min-w-1 first:rounded-l-[4px] last:rounded-r-[4px]", item.swatch)}
              style={{ flex: `${item.value} 1 0` }}
            />
          ))}
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {items.map((item) => (
          <li
            key={item.key}
            className="grid min-h-10 grid-cols-[12px_minmax(0,1fr)_auto_52px] items-center gap-2.5 border-t border-border py-1.5 text-sm first:border-t-0"
          >
            <span aria-hidden="true" className={cx("size-3 rounded-[3px]", item.swatch)} />
            <span className="flex min-w-0 items-center gap-2 text-text">
              <item.icon aria-hidden="true" size={16} className="shrink-0 text-text-muted" />
              <span className="truncate">{item.label}</span>
            </span>
            <span className="whitespace-nowrap font-semibold text-text">{shown(item.value)}</span>
            <span className="text-right text-[13px] text-text-muted">{formatPercentLocalized(item.share)}</span>
          </li>
        ))}
      </ul>
    </>
  );
};

/**
 * HQ market kartasi (maket 2): «Sotilgan buyurtmalar summasi · N ta» qatori va chiziq — sotilganning qancha qismi
 * tasdiqlangan (sotgan filial muddati o'tgan) va qanchasi hali kutmoqda. Sotilgan summa 0 yoki manfiy bo'lsa chiziq
 * chizilmaydi.
 */
const HqMarketSaleSummary = ({ sale, hidden }: { sale: HqMarketSale; hidden: boolean }) => {
  const { t } = useTranslation("payments");
  const shown = (value: number) => (hidden ? MASK : formatMoneyLocalized(value));
  const confirmedPart = Math.min(Math.max(sale.confirmed, 0), Math.max(sale.soldNet, 0));
  const waiting = Math.max(0, sale.soldNet - confirmedPart);
  const share = sale.soldNet > 0 ? (confirmedPart / sale.soldNet) * 100 : 0;
  return (
    <div className="flex flex-col gap-2" data-testid="hq-market-sale">
      <div className="flex items-baseline justify-between gap-3 text-sm font-semibold text-text">
        <span>{t("v2CashDetail.settlement.hqMarket.sold", { count: sale.soldCount })}</span>
        <span className="whitespace-nowrap" data-testid="hq-market-sold">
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
              {t("v2CashDetail.settlement.hqMarket.waiting", { hours: hqMarketHoursText(sale), amount: shown(waiting) })}
            </li>
          </ul>
        </>
      ) : null}
    </div>
  );
};

/** Menejer → HQ: berilishi kerak summa kassadagi pulga nisbatan (maket `manager-payments-cash-detail-branch`). */
const HqCoverage = ({
  payable,
  cashbox,
  receivable,
  hidden,
  showMeter = true,
}: {
  payable: number;
  cashbox: number;
  receivable?: number;
  hidden: boolean;
  /** `false` — faqat kassa/olinishi kerak qatorlari (HQ filialga qarzdor: berilishi kerak 0). */
  showMeter?: boolean;
}) => {
  const { t } = useTranslation("payments");
  const enough = payable <= cashbox;
  const share = cashbox > 0 ? (payable / cashbox) * 100 : payable > 0 ? 100 : 0;
  const shown = (value: number) => (hidden ? MASK : formatMoneyLocalized(value));
  return (
    <>
      {showMeter ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-muted">{t("v2CashDetail.settlement.versusCashbox")}</span>
            <Badge tone={enough ? "success" : "warning"} icon={enough ? CircleCheck : TriangleAlert}>
              {enough ? t("v2CashDetail.settlement.enough") : t("v2CashDetail.settlement.notEnough")}
            </Badge>
          </div>
          <div
            role="meter"
            aria-label={t("v2CashDetail.settlement.meterLabel")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(Math.min(100, share) * 10) / 10}
            className={cx("h-3 overflow-hidden rounded-full", enough ? "bg-action-soft" : "bg-warning-soft")}
          >
            <span
              className={cx("block h-full rounded-full", enough ? "bg-chart-1" : "bg-warning")}
              style={{ width: `${Math.min(100, share)}%` }}
            />
          </div>
          <ul className="m-0 flex list-none flex-wrap justify-between gap-x-4 gap-y-1 p-0 text-[13px] text-text-muted">
            <li className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={cx("size-2.5 rounded-[3px]", enough ? "bg-chart-1" : "bg-warning")} />
              {t("v2CashDetail.settlement.payableShare", { share: formatPercentLocalized(share) })}
            </li>
            <li className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-action-soft ring-1 ring-inset ring-border" />
              {t("v2CashDetail.settlement.remains", { amount: shown(Math.max(0, cashbox - payable)) })}
            </li>
          </ul>
        </div>
      ) : null}
      <dl className="m-0 flex flex-col border-t border-border">
        <div className="flex items-center justify-between gap-3 border-b border-border py-2.5">
          <dt className="inline-flex min-w-0 items-center gap-2 text-sm text-text-muted">
            <Wallet aria-hidden="true" size={16} className="shrink-0" />
            {t("amountInCashbox")}
          </dt>
          <dd className="m-0 whitespace-nowrap font-semibold text-text">{shown(cashbox)}</dd>
        </div>
        {receivable !== undefined ? (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="inline-flex min-w-0 items-center gap-2 text-sm text-text-muted">
              <Truck aria-hidden="true" size={16} className="shrink-0" />
              {t("toBeReceived")}
            </dt>
            <dd className="m-0 whitespace-nowrap font-semibold text-text">{shown(receivable)}</dd>
          </div>
        ) : null}
      </dl>
    </>
  );
};

type MovementPoint = {
  key: string;
  axis: string;
  balance: number;
  title: string;
  change: number | null;
};

type MovementRow = { row: PaymentRow; index: number };

/** Server davr xulosasi (M5). `start`/`now` — snapshot hali yo'q bo'lsa `null`. */
type MovementSummary = { start: number | null; now: number | null; income: number; expense: number };

const createdTime = (row: PaymentRow) => {
  const time = Date.parse(row.createdAt || row.created_at || row.payment_date || "");
  return Number.isFinite(time) ? time : 0;
};

/** O'q yorlig'i: «Bugun» / «Kecha» yoki «06.10» (`formatDateTimeLocalized` ning kun qismi). */
const dayLabel = (value: string) => {
  const head = formatDateTimeLocalized(value).split(",")[0]?.trim() ?? "";
  return /\d/.test(head) ? head.slice(0, 5) : head;
};

/** Kun kaliti (mahalliy sana) — o'qda har kun bir marta yoziladi. */
const dayKey = (value: string) => formatDateLocalized(value);

/**
 * «Balans harakati» (maket SA `*-cash-detail-*`; ega qarori — barcha rollarga): davr boshi, kirim, chiqim, hozir +
 * har operatsiyadan keyingi qoldiqning pog'onali chizig'i («Grafik | Jadval»). Qatorlarda `balance_after` bo'lmasa —
 * grafik yashiriladi, ko'rsatkichlar qoladi. `continuous=false` («To'lov o'tkazmalari» — qatorlar ketma-ket emas,
 * oradagi sotuvlar tushib qolgan): qoldiq zanjiri («Davr boshida», «Hozir», grafik) chizilmaydi — faqat Kirim/Chiqim.
 *
 * Davr boshi va jami — `summary` (server, M5). U yo'q bo'lsa (xato, 403, kutilmoqda) yuklangan qatorlardan, lekin
 * ro'yxat 100 qatorda kesilgan bo'lsa (`truncated`) bunday hisob yolg'on — «—» ko'rsatiladi. Grafik oxirgi yuklangan
 * qatorlarni chizadi: u davr boshidan boshlanmasa birinchi nuqta «Davr boshida» deb atalmaydi.
 */
const BalanceMovement = ({
  rows,
  type,
  income,
  expense,
  viewerRole,
  continuous = true,
  summary = null,
  truncated = false,
  hideNow = false,
}: {
  rows: PaymentRow[];
  type: CashDetailType;
  income: number;
  expense: number;
  viewerRole?: string | null;
  continuous?: boolean;
  summary?: MovementSummary | null;
  truncated?: boolean;
  /** «Hozir» (joriy qoldiq) ko'rsatkichi chizilmaydi — superadmin/admin filial kassasi. */
  hideNow?: boolean;
}) => {
  const { t, i18n } = useTranslation("payments");
  const language = resolveMoneyLanguage(i18n.resolvedLanguage ?? i18n.language);
  const [view, setView] = useState<"chart" | "table">("chart");

  // Eskidan yangiga (bir xil vaqtda — ro'yxatdagi teskari tartib: ro'yxat yangisi yuqorida).
  const ordered: MovementRow[] = rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => createdTime(left.row) - createdTime(right.row) || right.index - left.index);
  const hasBalances = continuous && ordered.every(({ row }) => typeof row.balance_after === "number");
  const oldest = ordered[0]?.row;
  const newest = ordered.at(-1)?.row;
  const localStart =
    hasBalances && oldest ? (oldest.balance_after as number) - getHistoryRowSignedAmount(oldest, viewerRole) : undefined;
  const localNow = hasBalances && newest ? (newest.balance_after as number) : undefined;
  const start = summary?.start ?? (truncated ? undefined : localStart);
  const now = summary?.now ?? localNow;
  // Grafikning birinchi nuqtasi haqiqatan davr boshi bo'lsagina «Davr boshida» nuqtasi qo'shiladi.
  const chartStart = localStart !== undefined && localStart === start ? localStart : undefined;
  const totalIncome = summary?.income ?? (truncated ? undefined : income);
  const totalExpense = summary?.expense ?? (truncated ? undefined : expense);

  // O'qda har kun bir marta (kunning birinchi nuqtasida), oxirgi nuqta — «Hozir» (maket).
  let previousDay = "";
  const axisLabel = (date: string) => {
    const key = dayKey(date);
    if (key === previousDay) return "";
    previousDay = key;
    return dayLabel(date);
  };
  const points: MovementPoint[] =
    hasBalances && oldest
      ? [
          ...(chartStart === undefined
            ? []
            : [
                {
                  key: "start",
                  axis: axisLabel(getHistoryRowDate(oldest)),
                  balance: chartStart,
                  title: t("v2CashDetail.movement.start"),
                  change: null,
                },
              ]),
          ...ordered.map(({ row }, position) => {
            const date = getHistoryRowDate(row);
            const label = axisLabel(date);
            return {
              key: row.id,
              axis: position === ordered.length - 1 ? t("v2CashDetail.movement.now") : label,
              balance: row.balance_after as number,
              title: `${formatDateTimeLocalized(date)} · ${getHistoryRowTitle(row, t, viewerRole)}`,
              change: getHistoryRowSignedAmount(row, viewerRole),
            };
          }),
        ]
      : [];
  const shown = (value: number | undefined) => (value === undefined ? "—" : formatMoneyLocalized(value));

  const tableColumns: DataTableColumn<MovementRow>[] = [
    {
      id: "date",
      header: t("v2CashDetail.movement.date"),
      cell: ({ row }) => <span className="whitespace-nowrap">{formatDateTimeLocalized(getHistoryRowDate(row))}</span>,
    },
    { id: "source", header: t("v2CashDetail.movement.source"), cell: ({ row }) => getHistoryRowTitle(row, t, viewerRole) },
    {
      id: "change",
      header: t("v2CashDetail.movement.change"),
      align: "end",
      cell: ({ row }) => {
        const change = getHistoryRowSignedAmount(row, viewerRole);
        return (
          <span className={cx("whitespace-nowrap font-semibold", change >= 0 ? "text-success-fg" : "text-danger-fg")}>
            {formatSignedMoneyLocalized(change)}
          </span>
        );
      },
    },
    {
      id: "balance",
      header: t("v2CashDetail.movement.balanceAfter"),
      align: "end",
      cell: ({ row }) => <span className="whitespace-nowrap">{shown(row.balance_after)}</span>,
    },
  ];

  const flowStats = [
    {
      key: "income",
      label: t("v2CashDetail.movement.income"),
      value: totalIncome === undefined ? "—" : formatSignedMoneyLocalized(totalIncome),
      tone: totalIncome === undefined ? "text-text-muted" : "text-success-fg",
    },
    {
      key: "expense",
      label: t("v2CashDetail.movement.expense"),
      value: totalExpense === undefined ? "—" : formatSignedMoneyLocalized(-totalExpense),
      tone: totalExpense === undefined ? "text-text-muted" : "text-danger-fg",
    },
  ];
  const stats = continuous
    ? [
        { key: "start", label: t("v2CashDetail.movement.start"), value: shown(start), tone: "text-text" },
        ...flowStats,
        ...(hideNow ? [] : [{ key: "now", label: t("v2CashDetail.movement.now"), value: shown(now), tone: "text-text" }]),
      ]
    : flowStats;

  return (
    <section
      aria-label={t("v2CashDetail.movement.title")}
      className="flex flex-col gap-3.5 border-t border-border pt-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-0.5">
          <h3 className="m-0 text-base font-bold text-text">{t("v2CashDetail.movement.title")}</h3>
          {continuous ? (
            <p className="m-0 text-[13px] text-text-muted">{t(`v2CashDetail.movement.${type}`)}</p>
          ) : null}
        </div>
        {points.length > 1 ? (
          <SegmentedControl<"chart" | "table">
            ariaLabel={t("v2CashDetail.movement.viewLabel")}
            value={view}
            onValueChange={setView}
            options={[
              { value: "chart", label: t("v2CashDetail.movement.chart"), icon: ChartColumn },
              { value: "table", label: t("v2CashDetail.movement.table"), icon: List },
            ]}
          />
        ) : null}
      </div>
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(120px,100%),1fr))] gap-x-4 gap-y-3">
        {stats.map((stat) => (
          <div key={stat.key} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-text-muted">{stat.label}</dt>
            <dd className={cx("m-0 whitespace-nowrap text-sm font-semibold", stat.tone)}>{stat.value}</dd>
          </div>
        ))}
      </dl>
      {points.length > 1 ? (
        view === "chart" ? (
          <div
            role="img"
            aria-label={t("v2CashDetail.movement.chartLabel", {
              start: shown(start),
              income: totalIncome === undefined ? "—" : formatMoneyLocalized(totalIncome),
              expense: totalExpense === undefined ? "—" : formatMoneyLocalized(totalExpense),
              now: shown(now),
            })}
            className="h-60 w-full min-w-0 max-md:h-[150px]"
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--color-border)" />
                <XAxis
                  dataKey="axis"
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={12}
                  tick={{ fill: "var(--color-text-subtle)", fontSize: 12 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={72}
                  tickCount={4}
                  domain={[(dataMin: number) => Math.min(0, dataMin), "auto"]}
                  tick={{ fill: "var(--color-text-subtle)", fontSize: 12 }}
                  tickFormatter={(value: number) => formatCompactMoneyLocalized(value, { language, withCurrency: false })}
                />
                <Tooltip
                  cursor={{ stroke: "var(--color-border-strong)" }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as MovementPoint | undefined;
                    if (!active || !point) return null;
                    return (
                      <div className="rounded-xl border border-border bg-raised px-3 py-2 text-[13px] shadow-xl max-md:hidden">
                        <div className="font-semibold text-text">{point.title}</div>
                        <div className="mt-1 flex items-center gap-2">
                          <span aria-hidden="true" className="size-2.5 rounded-full bg-chart-1" />
                          <span className="font-semibold text-text">{formatMoneyLocalized(point.balance, { language })}</span>
                          <span className="text-text-muted">{t("v2CashDetail.movement.balance")}</span>
                        </div>
                        {point.change !== null ? (
                          <div
                            className={cx(
                              "mt-0.5 font-semibold",
                              point.change >= 0 ? "text-success-fg" : "text-danger-fg",
                            )}
                          >
                            {formatSignedMoneyLocalized(point.change, { language })}
                          </div>
                        ) : null}
                      </div>
                    );
                  }}
                />
                <Area
                  type="stepAfter"
                  dataKey="balance"
                  stroke="var(--color-chart-1)"
                  strokeWidth={2}
                  fill="var(--color-chart-1)"
                  fillOpacity={0.1}
                  dot={false}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <DataTable
            rows={[...ordered].reverse()}
            columns={tableColumns}
            getRowKey={({ row }) => row.id}
            label={t("v2CashDetail.movement.tableLabel")}
            density="compact"
            renderCard={({ row }) => {
              const change = getHistoryRowSignedAmount(row, viewerRole);
              return (
                <div className="flex flex-col gap-0.5 py-2.5 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-semibold text-text">{getHistoryRowTitle(row, t, viewerRole)}</span>
                    <span className={cx("whitespace-nowrap font-semibold", change >= 0 ? "text-success-fg" : "text-danger-fg")}>
                      {formatSignedMoneyLocalized(change)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 text-[13px] text-text-muted">
                    <span>{formatDateTimeLocalized(getHistoryRowDate(row))}</span>
                    <span className="whitespace-nowrap">{shown(row.balance_after)}</span>
                  </div>
                </div>
              );
            }}
          />
        )
      ) : null}
    </section>
  );
};

/** Sahifa yuklanishi — kartalar o'rnida skelet (maket tuzilmasi bilan). */
const CashDetailSkeleton = () => (
  <div className="flex flex-col gap-6 max-md:gap-4" aria-busy="true">
    <div className="flex flex-col gap-2">
      <Skeleton width={96} />
      <Skeleton shape="block" width={260} height={32} />
      <Skeleton width={200} />
    </div>
    <div className="flex flex-wrap items-start gap-6 max-md:gap-4">
      <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-6 max-md:gap-4">
        <Card>
          <SkeletonLines lines={4} />
        </Card>
        <Card>
          <SkeletonLines lines={6} />
        </Card>
      </div>
      <Card className="min-w-0 flex-[2_1_480px]">
        <SkeletonLines lines={8} />
      </Card>
    </div>
  </div>
);

export default memo(CashDetail);
