// dizayn-v2: superadmin-payments-cash-detail-courier, superadmin-payments-cash-detail-market, superadmin-payments-cash-detail-branch, admin-payments-cash-detail-courier, admin-payments-cash-detail-market, admin-payments-cash-detail-branch, manager-payments-cash-detail-courier, manager-payments-cash-detail-branch, manager-payments-cash-detail-courier-ack, superadmin-payments-cash-detail-courier-receipt, superadmin-payments-cash-detail-branch-receipt, superadmin-payments-cash-detail-courier-corrected
import { memo, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ReceiptText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import type { RootState } from "../../../app/config/store";
import type { PaymentRow } from "./patmentHistoryTable";
import { getPaymentActorName, resolvePaymentActorName } from "./paymentHistoryActor";
import ExpenseCategoryBadge from "./ExpenseCategoryBadge";
import FinanceHistoryDetailPopup from "./FinanceHistoryDetailPopup";
import { getExpenseCategoryName } from "./lib/expenseCategory";
import {
  getPaymentMethodLabel,
  getPaymentSourceTitle,
  getViewerOperationType,
  isOrderLinkedSource,
  showsPaymentMethod,
} from "./paymentSourceType";
import { formatMoneyLocalized, formatSignedMoneyLocalized } from "../../../shared/lib/formatMoney";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { cx } from "../../../shared/lib/cx";
import { scrollShellContentToTop, usePagination } from "../../../shared/lib/usePagination";
import { HISTORY_PAGE_PARAM } from "./historyUrl";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Pagination,
  Pressable,
  SkeletonList,
} from "../../../shared/ui/primitives";
import { PaymentAckBadge } from "./PaymentAckBadge";
import { paymentAckAudienceOf, paymentAckKeys } from "./paymentAck";
import { ReceiptRowBadge } from "./receipt/ReceiptStatusBadge";
import { toReceiptRef } from "../../../entities/payments/receipt";
import { historyRowDate, paymentCorrectionBadgeKind } from "../../../entities/payments/paymentCorrection";
import { PaymentCorrectionBadge } from "./PaymentCorrectionBadge";
import { correctionLabelTitle, replacementRefText, reversalRefText } from "./lib/paymentCorrectionView";
import { collapsePassThroughPairs, isPassThroughRow, passThroughView } from "./lib/passThrough";
import { PassThroughBadge } from "./PassThroughBadge";

/**
 * KASSA OPERATSIYALARI RO'YXATI — dizayn v2 (maket `*-payments-cash-detail-*`, «Operatsiyalar tarixi»
 * kartasidagi `.el-list`).
 *
 * Qator: yo'nalish ikonkasi (kirim `ArrowDownLeft`, chiqim `ArrowUpRight`, neytral quti), sarlavha — manba
 * («Sotuv · №10237», buyurtma bo'yicha manbada raqam bilan), ostida «{yaratgan} · {to'lov turi}», qo'shimcha
 * qator — filial tarixida kuryer to'lovi uchun «Kuryer: {ism}» (`showSourceUser`), aks holda izoh; o'ngda ishorali
 * summa (rang + ishora birga) va sana. Bosilsa — `FinanceHistoryDetailPopup`.
 *
 * Yo'nalish ko'ruvchiga bog'liq (`getViewerOperationType`, ega qarori D2): marketning o'z kassasida
 * `market_payment` — chiqim; boshqa rollarda qatorning `operation_type` i.
 *
 * T6 (XXyAZ9ge, maket `superadmin-payments-cash-detail-courier-corrected`; market va filial kassasi — maket yo'q, eng
 * yaqini shu): tuzatish belgisi belgilar qatorida (birinchi), teskari yozuvda izoh (= sabab) o'rniga «#4512 qaytarildi»,
 * «Tuzatilgan» da izohdan keyin « · #4498 o'rniga»; tugma nomida «{sarlavha}, {belgi}, {havola}». Summa o'zgarmaydi.
 *
 * O'tkazma izi (ega 2026-11-26, `lib/passThrough.ts`): bir to'lovdagi «Kirim +X» / «Chiqim −X» jufti — bitta kulrang
 * qator (ikkala yo'nalish ikonkasi, «Marketga o'tkazma», «Kuryer → Market», «Kassaga kirmadi», ishorasiz summa).
 *
 * `pageSize` dan ko'p qator bo'lsa — mijoz tomonida sahifalash (`Pagination`).
 * `withContainer` (sukut) — o'z kartasi bilan; `false` — ota karta ichida (cash-detail).
 */

const ROLLBACK_TOKEN = "[ROLLBACK]";

const EMPTY_ROWS: PaymentRow[] = [];

const normalize = (value?: string | null) => (value ?? "").trim().toLowerCase();

/** Buyurtma orqaga qaytarilganda order-service izoh boshiga `[ROLLBACK]` qo'yadi. */
const splitRollback = (comment?: string | null) => {
  const text = comment ?? "";
  if (!text.includes(ROLLBACK_TOKEN)) return { isRollback: false, text: text.trim() };
  return { isRollback: true, text: text.replaceAll(ROLLBACK_TOKEN, "").trim() };
};

const toAmount = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Qator yo'nalishi: ko'ruvchi nuqtai nazaridan, noma'lum bo'lsa — summa ishorasi. */
const getHistoryRowDirection = (row: PaymentRow, viewerRole?: string | null) =>
  getViewerOperationType(row, viewerRole) ?? (toAmount(row.amount) < 0 ? "expense" : "income");

/** Ko'ruvchi nuqtai nazaridan ishorali summa (kirim +, chiqim −). */
const getHistoryRowSignedAmount = (row: PaymentRow, viewerRole?: string | null) => {
  const amount = Math.abs(toAmount(row.amount));
  return getHistoryRowDirection(row, viewerRole) === "income" ? amount : -amount;
};

/** Qator sarlavhasi: «Sotuv · №10237» (buyurtma bo'yicha manba) yoki manba nomi. */
const getHistoryRowTitle = (row: PaymentRow, t: Translate, viewerRole?: string | null) => {
  const title = getPaymentSourceTitle(row.source_type, t, {
    role: viewerRole,
    cashboxType: row.cashbox_type ?? row.cashbox?.cashbox_type,
    paymentMethod: row.payment_method,
    branchLeg: row.branch_leg,
  });
  const sourceId = String(row.source_id ?? "").trim();
  return isOrderLinkedSource(row.source_type) && sourceId
    ? t("v2CashDetail.list.orderTitle", { title, id: sourceId })
    : title;
};

/** Sana: `payment_date` → `createdAt`; «Tuzatilgan» — tuzatish vaqti (T6, C1). */
const getHistoryRowDate = (row: PaymentRow) => historyRowDate(row);

/**
 * Qator ko'rinishi yordamchilari — cash-detail «Balans harakati» (grafik/jadval) ro'yxat bilan aynan bir xil
 * sarlavha, yo'nalish va ishorani ko'rsatishi uchun.
 */
// eslint-disable-next-line react-refresh/only-export-components -- ro'yxat bilan bir manba (alohida modul cash-detail egaligida yo'q)
export const historyRowView = {
  direction: getHistoryRowDirection,
  signedAmount: getHistoryRowSignedAmount,
  title: getHistoryRowTitle,
  date: getHistoryRowDate,
} as const;

const HistoryRow = memo(
  ({
    row,
    viewerRole,
    showSourceUser,
    onOpen,
  }: {
    row: PaymentRow;
    viewerRole?: string | null;
    showSourceUser: boolean;
    onOpen: (row: PaymentRow) => void;
  }) => {
    const { t } = useTranslation("payments");
    const passThrough = isPassThroughRow(row) ? passThroughView(row, t) : null;
    const isIncome = getHistoryRowDirection(row, viewerRole) === "income";
    const signedAmount = passThrough
      ? formatMoneyLocalized(Math.abs(toAmount(row.amount)))
      : formatSignedMoneyLocalized(getHistoryRowSignedAmount(row, viewerRole));
    const title = passThrough ? passThrough.title : getHistoryRowTitle(row, t, viewerRole);
    const actor = resolvePaymentActorName(row);
    // P0 63HO6cBU: kuryer filial kassasi qatorida usulni ko'rmaydi; menejer ko'radi (ega Q2) — `showsPaymentMethod`.
    const method =
      row.payment_method && showsPaymentMethod(row.cashbox_type ?? row.cashbox?.cashbox_type, viewerRole)
        ? getPaymentMethodLabel(row.payment_method, t)
        : "";
    const subtitle = [actor !== "-" ? actor : "", method !== "—" ? method : ""].filter(Boolean).join(" · ");
    const sourceUserName =
      showSourceUser && normalize(row.source_type) === "courier_payment"
        ? getPaymentActorName(row.source_user ?? row.sourceUser)
        : "";
    const comment = splitRollback(row.comment);
    // T6: teskari yozuvda izoh — sabab (blokda ko'rinadi), ro'yxatda o'rniga asl yozuvga havola.
    const viewer = { role: viewerRole, cashboxType: row.cashbox_type ?? row.cashbox?.cashbox_type };
    const reversalRef = reversalRefText(row, t, viewer, "short");
    const insteadOf = replacementRefText(row, t);
    const correctionKind = paymentCorrectionBadgeKind(row);
    const baseExtra = sourceUserName ? t("v2CashDetail.list.courier", { name: sourceUserName }) : comment.text;
    // «#4498 o'rniga» bo'linmaydi (maket — `white-space: nowrap`).
    const extra = passThrough
      ? passThrough.route
      : reversalRef ??
      (baseExtra || insteadOf ? (
        <>
          {baseExtra}
          {insteadOf ? (
            <>
              {baseExtra ? " · " : null}
              <span className="whitespace-nowrap">{insteadOf}</span>
            </>
          ) : null}
        </>
      ) : null);
    const date = formatDateTimeLocalized(getHistoryRowDate(row));
    const Icon = passThrough ? ArrowLeftRight : isIncome ? ArrowDownLeft : ArrowUpRight;
    // Tugma nomi (aria-label) qator belgilarini ham aytsin: «Tuzatish» — sarlavhadan keyin qavsda; kvitansiya
    // javobi (2crjWf7v, KI-S1) — maketdagidek oxirida: «…, Bugun, 09:10, Kuryer: noto'g'ri».
    const ackAudience = paymentAckAudienceOf(viewerRole);
    const ackKeys = paymentAckKeys(row.payment_ack, ackAudience);
    const labelTitle = [
      correctionLabelTitle(comment.isRollback ? `${title} (${t("v2CashDetail.list.rollback")})` : title, correctionKind, t),
      reversalRef ?? insteadOf ?? "",
    ]
      .filter(Boolean)
      .join(", ");
    // Qo'lda chiqimning xarajat kategoriyasi (Elchi Pochta №1) — belgilar qatorida va tugma nomida.
    const category = getExpenseCategoryName(row);
    const receipt = toReceiptRef(row.receipt);

    return (
      <li>
        <Pressable
          onClick={() => onOpen(row)}
          aria-label={[
            t("v2CashDetail.list.rowLabel", {
              title: labelTitle,
              direction: passThrough
                ? t("v2Common.passThrough.badge")
                : t(isIncome ? "v2Common.income" : "v2Common.expense"),
              amount: signedAmount,
              date,
            }),
            category ? `${t("v2Common.category")}: ${category}` : "",
            ackKeys ? t(ackKeys.label) : "",
            receipt ? t("receipt.status.aria", { status: t(`receipt.status.${receipt.ai_status}`) }) : "",
          ]
            .filter(Boolean)
            .join(", ")}
          className={cx(
            "flex w-full min-h-14 items-start gap-3 px-5 py-3 text-left text-sm max-md:px-4",
            "transition-[background-color] duration-150 hover:bg-row-hover motion-reduce:transition-none",
          )}
        >
          <span
            aria-hidden="true"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-sunken text-text-muted"
          >
            <Icon size={18} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-semibold [overflow-wrap:anywhere] text-text">{title}</span>
            {subtitle ? <span className="text-[13px] text-text-muted">{subtitle}</span> : null}
            {extra ? (
              <span className="mt-0.5 text-xs whitespace-pre-line [overflow-wrap:anywhere] text-text-muted">{extra}</span>
            ) : null}
            {/* Belgilar: «Tuzatish» (`[ROLLBACK]`, maket `courier-cashbox-my-all` → `.el-badge-outline`) va
                kuryer kvitansiyasi javobi (2crjWf7v, KI-S1: «Kuryer: noto'g'ri» / «Kuryer tasdiqladi»). Ikkalasi ham maketdagi
                `.el-badge` — 24px (`md`). */}
            {passThrough || comment.isRollback || row.payment_ack || category || receipt || correctionKind ? (
              <span className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
                {passThrough ? <PassThroughBadge /> : null}
                <PaymentCorrectionBadge kind={correctionKind} />
                {category ? <ExpenseCategoryBadge name={category} /> : null}
                <ReceiptRowBadge receipt={row.receipt} />
                {comment.isRollback ? (
                  <Badge variant="outline">
                    {t("v2CashDetail.list.rollback")}
                  </Badge>
                ) : null}
                <PaymentAckBadge ack={row.payment_ack} audience={ackAudience} />
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-0.5">
            <span
              className={cx(
                "whitespace-nowrap font-semibold",
                passThrough ? "text-text-muted" : isIncome ? "text-success-fg" : "text-danger-fg",
              )}
            >
              {signedAmount}
            </span>
            <span className="whitespace-nowrap text-[13px] text-text-muted">{date}</span>
          </span>
        </Pressable>
      </li>
    );
  },
);

export interface PaymentHistoryListProps {
  data?: PaymentRow[];
  isLoading?: boolean;
  /** Sukut `true` — o'z kartasi bilan; `false` — ota karta ichida. */
  withContainer?: boolean;
  /** Bo'sh ro'yxat sarlavhasi (sukut «Operatsiyalar topilmadi»). */
  emptyText?: string;
  /** Filial tarixi: kuryer to'lovlarida «Kuryer: {ism}» qatori (maket `*-payments-cash-detail-branch`). */
  showSourceUser?: boolean;
  /** Sahifadagi qatorlar soni (sukut 10); ko'p bo'lsa — mijoz tomonida sahifalash. */
  pageSize?: number;
  /** So'rov xatosi — `ErrorState` (+ «Qayta urinish», `onRetry` berilsa). */
  error?: unknown;
  onRetry?: () => void;
  /**
   * Ko'rilayotgan kassa ID si: tafsilotda «Operatsiyadan keyingi balans» faqat shu kassa yozuvlarida chiqadi
   * (`FinanceHistoryDetailPopup` → `balanceCashboxId`). Berilmasa — har doim.
   */
  balanceCashboxId?: string | null;
}

const PaymentHistoryList = ({
  data,
  isLoading = false,
  withContainer = true,
  emptyText,
  showSourceUser = false,
  pageSize = 10,
  error,
  onRetry,
  balanceCashboxId,
}: PaymentHistoryListProps) => {
  const { t } = useTranslation("payments");
  const viewerRole = useSelector((state: RootState) => state.role.role);
  const [selectedRow, setSelectedRow] = useState<PaymentRow | null>(null);
  // URL'da (`?history_page=`) — buyurtma tafsilotiga kirib qaytilganda sahifa joyida (ega 2026-12-19). Filtr va yangi to'lov
  // uni sahifaning o'zi 1 ga qaytaradi; ro'yxat qisqarsa — oxirgi mavjud sahifa ko'rsatiladi.
  const { page, setPage } = usePagination({ key: "cashbox", defaultLimit: pageSize, pageParam: HISTORY_PAGE_PARAM });
  // Sahifa almashganda ro'yxat boshi ko'rinsin (D-03; kassa tafsilotida tarix forma va balans harakati ostida).
  const listRef = useRef<HTMLUListElement>(null);
  const handlePageChange = (next: number) => {
    setPage(next);
    scrollShellContentToTop(listRef.current);
  };
  // O'tkazma izi jufti — bitta qator (iz yo'q bo'lsa — aynan `data`, havola o'zgarmaydi).
  const rows = useMemo(() => collapsePassThroughPairs(data ?? EMPTY_ROWS), [data]);

  const size = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(rows.length / size));
  const currentPage = Math.min(page, totalPages);
  const pageRows = rows.slice((currentPage - 1) * size, currentPage * size);

  const body = isLoading ? (
    <div className="px-5 py-4 max-md:px-4">
      <SkeletonList rows={5} />
    </div>
  ) : error ? (
    <ErrorState size="card" error={error} onRetry={onRetry} />
  ) : rows.length === 0 ? (
    <EmptyState size="card" icon={ReceiptText} title={emptyText ?? t("v2CashDetail.history.empty")} />
  ) : (
    <ul ref={listRef} className="m-0 flex list-none flex-col divide-y divide-border p-0">
      {pageRows.map((row) => (
        <HistoryRow
          key={row.id}
          row={row}
          viewerRole={viewerRole}
          showSourceUser={showSourceUser}
          onOpen={setSelectedRow}
        />
      ))}
    </ul>
  );

  const pagination =
    !isLoading && !error && rows.length > size ? (
      <Pagination
        page={currentPage}
        pageSize={size}
        total={rows.length}
        onPageChange={handlePageChange}
        summary={(range) => t("v2Common.paginationOperations", range)}
      />
    ) : null;

  // Tafsilot «Bog'liq yozuv» ni barcha qatorlardan izlaydi (birlashtirilgan iz oyog'i ham).
  const detail = (
    <FinanceHistoryDetailPopup
      row={selectedRow}
      rows={data ?? EMPTY_ROWS}
      onClose={() => setSelectedRow(null)}
      balanceCashboxId={balanceCashboxId}
    />
  );

  if (withContainer) {
    return (
      <>
        <Card padding="none" footer={pagination ?? undefined}>
          {body}
        </Card>
        {detail}
      </>
    );
  }

  return (
    <>
      {body}
      {pagination ? <div className="border-t border-border px-5 py-3 max-md:px-4">{pagination}</div> : null}
      {detail}
    </>
  );
};

export default memo(PaymentHistoryList);
