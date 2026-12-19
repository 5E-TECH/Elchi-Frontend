// dizayn-v2: (maket yo'q) superadmin-payments-salaries-employee, superadmin-users-detail
import { useCallback, useMemo, type ReactNode } from "react";
import { History, ReceiptText, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SalaryChange, SalaryEntry, SalaryEntryKind, SalaryPayer } from "../../../entities/salary";
import { cx } from "../../../shared/lib/cx";
import { formatDateLocalized, formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { usePagination } from "../../../shared/lib/usePagination";
import {
  formatMoneyLocalized,
  formatNumberLocalized,
  formatSignedMoneyLocalized,
  resolveMoneyLanguage,
} from "../../../shared/lib/formatMoney";
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Pagination,
  type DataTableColumn,
  type Tone,
} from "../../../shared/ui/primitives";

/** Bir sahifada nechta yozuv (operator hisobi bilan bir xil). */
export const SALARY_PAGE_SIZE = 10;

const KIND_TONE: Record<SalaryEntryKind, Tone> = {
  accrual: "info",
  payment: "success",
  reversal: "warning",
  adjustment: "neutral",
};

const useMoneyLanguage = () => {
  const { i18n } = useTranslation();
  return resolveMoneyLanguage(i18n.resolvedLanguage ?? i18n.language);
};

/** Mijoz tomonida sahifalash (hisob bitta so'rovda keladi); ro'yxat qisqarsa — mavjud oxirgi sahifa. */
const usePage = (total: number, pageParam: string) => {
  const { page, setPage } = usePagination({ key: "userAccounts", defaultLimit: SALARY_PAGE_SIZE, pageParam });
  const lastPage = Math.max(1, Math.ceil(total / SALARY_PAGE_SIZE));
  return [Math.min(page, lastPage), setPage] as const;
};

const CardFooter = ({
  page,
  total,
  onPageChange,
  pagination,
  summary,
}: {
  page: number;
  total: number;
  onPageChange: (page: number) => void;
  pagination: (range: { from: string; to: string; total: string }) => ReactNode;
  summary: ReactNode;
}) =>
  total > SALARY_PAGE_SIZE ? (
    <Pagination page={page} pageSize={SALARY_PAGE_SIZE} total={total} onPageChange={onPageChange} summary={pagination} />
  ) : (
    <div className="flex w-full items-center text-[13px] text-text-muted">{summary}</div>
  );

/**
 * «TO'LOVLAR VA HISOBLASHLAR» — maosh hisobi yozuvlari (`entries`, yangisi tepada): Sana · Turi («Hisoblandi»,
 * «To'landi», «Qaytarildi», «Tuzatish»; qaytarilgan to'lovda «Qaytarilgan») · Davr («2026-12 · 15/30 kun») · Summa
 * (ishorali) · Qoldiq · Usul (Naqd / Karta / Bank + kassa) · Kim · Izoh · (superadmin) «Qaytarish». Planshetda
 * Qoldiq, Usul va Izoh yashirin; telefonda kartalar. Maket yo'q — eng yaqini `superadmin-payments-salaries-employee`.
 */
export const SalaryEntriesCard = ({
  entries,
  canReverse,
  onReverse,
}: {
  entries: readonly SalaryEntry[];
  /** Berilmasa — «Qaytarish» ustuni yo'q (superadmin emas). */
  canReverse?: (entry: SalaryEntry) => boolean;
  onReverse?: (entry: SalaryEntry) => void;
}) => {
  const { t } = useTranslation("salary");
  const language = useMoneyLanguage();
  const [page, setPage] = usePage(entries.length, "salary_page");
  const rows = useMemo(
    () => entries.slice((page - 1) * SALARY_PAGE_SIZE, page * SALARY_PAGE_SIZE),
    [entries, page],
  );
  const withActions = Boolean(canReverse && onReverse);

  const date = useCallback(
    (entry: SalaryEntry) => (entry.createdAt ? formatDateTimeLocalized(entry.createdAt, { language }) : "—"),
    [language],
  );

  const kind = useCallback(
    (entry: SalaryEntry) => (
      <span className="flex flex-wrap items-center gap-1.5">
        <Badge tone={KIND_TONE[entry.kind]}>{t(`entries.kinds.${entry.kind}`)}</Badge>
        {entry.reversed ? (
          <Badge tone="warning" dot>
            {t("entries.reversed")}
          </Badge>
        ) : null}
      </span>
    ),
    [t],
  );

  const period = useCallback(
    (entry: SalaryEntry) => {
      if (!entry.period) return "—";
      return entry.workedDays !== null && entry.periodDays !== null
        ? t("entries.periodDays", {
            period: entry.period,
            worked: formatNumberLocalized(entry.workedDays, { language }),
            days: formatNumberLocalized(entry.periodDays, { language }),
          })
        : entry.period;
    },
    [language, t],
  );

  // Jadvalda «Davr» alohida ustun emas (faqat hisoblashda bor, 1440 da jadval sig'ishi uchun) — turi ostida.
  const kindWithPeriod = useCallback(
    (entry: SalaryEntry) => (
      <span className="flex flex-col items-start gap-1">
        {kind(entry)}
        {entry.period ? (
          <span className="whitespace-nowrap text-[13px] text-text-muted tabular-nums">{period(entry)}</span>
        ) : null}
      </span>
    ),
    [kind, period],
  );

  const amount = useCallback(
    (entry: SalaryEntry) => (
      <span
        className={cx(
          "whitespace-nowrap font-semibold tabular-nums",
          entry.reversed ? "text-text-muted line-through" : "text-text",
        )}
      >
        {formatSignedMoneyLocalized(entry.amount, { language })}
      </span>
    ),
    [language],
  );

  const method = useCallback(
    (entry: SalaryEntry) => {
      const methodKey = entry.paymentMethod;
      if (!methodKey) return "—";
      const label = ["cash", "click", "bank"].includes(methodKey) ? t(`entries.methods.${methodKey}`) : methodKey;
      const cashbox =
        entry.cashboxType === "main" || entry.cashboxType === "branch" ? t(`entries.cashboxes.${entry.cashboxType}`) : null;
      return cashbox ? `${label} · ${cashbox}` : label;
    },
    [t],
  );

  const createdBy = useCallback(
    (entry: SalaryEntry) => entry.createdBy?.name || (entry.kind === "accrual" ? t("entries.system") : "—"),
    [t],
  );

  const reverseButton = useCallback(
    (entry: SalaryEntry, fullWidth = false) =>
      withActions && canReverse?.(entry) ? (
        <Button
          size="sm"
          variant="secondary"
          leftIcon={RotateCcw}
          fullWidth={fullWidth}
          aria-label={t("entries.reverseAria", {
            amount: formatMoneyLocalized(Math.abs(entry.amount), { language }),
            date: entry.createdAt ? formatDateLocalized(entry.createdAt, { language }) : "—",
          })}
          onClick={() => onReverse?.(entry)}
        >
          {t("entries.reverse")}
        </Button>
      ) : null,
    [canReverse, language, onReverse, t, withActions],
  );

  const columns = useMemo<DataTableColumn<SalaryEntry>[]>(
    () => [
      { id: "date", header: t("entries.date"), cellClassName: "whitespace-nowrap tabular-nums", cell: date },
      { id: "kind", header: t("entries.kind"), cell: kindWithPeriod },
      { id: "amount", header: t("entries.amount"), align: "end", cell: amount },
      {
        id: "balanceAfter",
        header: t("entries.balanceAfter"),
        align: "end",
        hideBelow: "lg",
        cellClassName: "tabular-nums text-text-muted",
        cell: (entry) => formatMoneyLocalized(entry.balanceAfter, { language }),
      },
      { id: "method", header: t("entries.method"), hideBelow: "lg", cell: method },
      { id: "createdBy", header: t("entries.createdBy"), cell: createdBy },
      {
        id: "comment",
        header: t("entries.comment"),
        hideBelow: "lg",
        // `break-word` (`anywhere` emas): jadval ustunni so'z kengligidan toraytirmaydi — so'z o'rtasidan bo'linmaydi.
        cellClassName: "min-w-[10rem] text-text-muted [overflow-wrap:break-word]",
        cell: (entry) => entry.comment || "—",
      },
      ...(withActions
        ? [
            {
              id: "actions",
              header: <span className="sr-only">{t("entries.actions")}</span>,
              align: "end" as const,
              cell: (entry: SalaryEntry) => reverseButton(entry),
            },
          ]
        : []),
    ],
    [amount, createdBy, date, kindWithPeriod, language, method, reverseButton, t, withActions],
  );

  const renderCard = useCallback(
    (entry: SalaryEntry) => (
      <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <span className="flex min-w-0 flex-col gap-1">
            {kind(entry)}
            <span className="text-[13px] text-text-muted tabular-nums">{date(entry)}</span>
          </span>
          {amount(entry)}
        </div>
        <span className="text-[13px] text-text-muted [overflow-wrap:anywhere]">
          {[period(entry), method(entry), createdBy(entry)].filter((part) => part && part !== "—").join(" · ")}
        </span>
        {entry.comment ? <span className="text-[13px] text-text [overflow-wrap:anywhere]">{entry.comment}</span> : null}
        <span className="text-[13px] text-text-muted tabular-nums">
          {t("entries.balanceAfterValue", { amount: formatMoneyLocalized(entry.balanceAfter, { language }) })}
        </span>
        {reverseButton(entry, true)}
      </div>
    ),
    [amount, createdBy, date, kind, language, method, period, reverseButton, t],
  );

  const total = entries.length;

  return (
    <Card
      as="section"
      padding="none"
      title={t("entries.title")}
      description={t("entries.description")}
      footer={
        total > 0 ? (
          <CardFooter
            page={page}
            total={total}
            onPageChange={setPage}
            pagination={(range) => t("entries.pagination", range)}
            summary={t("entries.summary", { total: formatNumberLocalized(total, { language }) })}
          />
        ) : undefined
      }
    >
      {total === 0 ? (
        <EmptyState icon={ReceiptText} title={t("entries.emptyTitle")} description={t("entries.emptyDescription")} />
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getRowKey={(entry) => entry.id}
          label={t("entries.title")}
          cardsLabel={t("entries.title")}
          density="tablet-tight"
          renderCard={renderCard}
          className="border-t border-border"
        />
      )}
    </Card>
  );
};

/** «eski → yangi»; o'zgarmagan yoki boshlang'ich yozuvda — faqat yangi qiymat. */
const Diff = ({ from, to, initial }: { from: string | null; to: string | null; initial: boolean }) => {
  const next = to ?? "—";
  if (initial || from === null || from === to) return <span className="whitespace-nowrap">{next}</span>;
  return (
    <span className="whitespace-nowrap">
      <span className="text-text-muted">{from} → </span>
      <span className="font-semibold text-text">{next}</span>
    </span>
  );
};

/**
 * «MAOSH SHARTLARI O'ZGARISHI» — `GET finance/salaries/:user_id/changes` (yangisi tepada): Amal qiladi (sana,
 * boshlang'ich yozuvda «Boshlang'ich») · Oylik · To'lov kuni · To'lovchi · Ishga kirgan · Kim · Sabab. Maoshni faqat
 * superadmin o'zgartiradi (foydalanuvchi formasida) — bu yerda faqat tarix.
 */
export const SalaryChangesCard = ({ changes }: { changes: readonly SalaryChange[] }) => {
  const { t } = useTranslation("salary");
  const language = useMoneyLanguage();
  const [page, setPage] = usePage(changes.length, "salary_changes_page");
  const rows = useMemo(
    () => changes.slice((page - 1) * SALARY_PAGE_SIZE, page * SALARY_PAGE_SIZE),
    [changes, page],
  );

  const money = useCallback(
    (value: number | null) => (value === null ? null : formatMoneyLocalized(value, { language })),
    [language],
  );
  const day = useCallback(
    (value: number | null) => (value === null ? null : t("changes.dayValue", { day: formatNumberLocalized(value, { language }) })),
    [language, t],
  );
  const payer = useCallback(
    (value: SalaryPayer | null) =>
      value === "hq" ? t("account.payerHq") : value === "branch" ? t("account.payerBranch") : t("changes.payerAuto"),
    [t],
  );
  const dateText = useCallback(
    (value: string | null) => (value ? formatDateLocalized(value, { language }) : null),
    [language],
  );

  const effective = useCallback(
    (change: SalaryChange) => (
      <span className="flex flex-col items-start gap-1">
        <span className="whitespace-nowrap tabular-nums">{dateText(change.effectiveFrom ?? change.createdAt) ?? "—"}</span>
        {change.kind === "initial" ? <Badge>{t("changes.initial")}</Badge> : null}
      </span>
    ),
    [dateText, t],
  );

  const fields = useCallback(
    (change: SalaryChange) => {
      const initial = change.kind === "initial";
      return {
        salary: <Diff from={money(change.oldSalary)} to={money(change.newSalary)} initial={initial} />,
        paymentDay: <Diff from={day(change.oldPaymentDay)} to={day(change.newPaymentDay)} initial={initial} />,
        // To'lovchi `null` — avtomatik (ma'noli qiymat), shuning uchun «eski» ham har doim matn.
        payer: <Diff from={initial ? null : payer(change.oldPayer)} to={payer(change.newPayer)} initial={initial} />,
        hiredAt: <Diff from={dateText(change.oldHiredAt)} to={dateText(change.newHiredAt)} initial={initial} />,
      };
    },
    [dateText, day, money, payer],
  );

  const columns = useMemo<DataTableColumn<SalaryChange>[]>(
    () => [
      { id: "effectiveFrom", header: t("changes.effectiveFrom"), cell: effective },
      { id: "salary", header: t("changes.salary"), cellClassName: "tabular-nums", cell: (change) => fields(change).salary },
      { id: "paymentDay", header: t("changes.paymentDay"), cell: (change) => fields(change).paymentDay },
      { id: "payer", header: t("changes.payer"), hideBelow: "lg", cell: (change) => fields(change).payer },
      {
        id: "hiredAt",
        header: t("changes.hiredAt"),
        hideBelow: "lg",
        cellClassName: "tabular-nums",
        cell: (change) => fields(change).hiredAt,
      },
      { id: "changedBy", header: t("changes.changedBy"), cell: (change) => change.changedBy?.name || "—" },
      {
        id: "reason",
        header: t("changes.reason"),
        hideBelow: "lg",
        cellClassName: "min-w-[11rem] text-text-muted [overflow-wrap:break-word]",
        cell: (change) => change.reason || "—",
      },
    ],
    [effective, fields, t],
  );

  const renderCard = useCallback(
    (change: SalaryChange) => {
      const values = fields(change);
      const items: Array<[string, ReactNode]> = [
        [t("changes.salary"), values.salary],
        [t("changes.paymentDay"), values.paymentDay],
        [t("changes.payer"), values.payer],
        [t("changes.hiredAt"), values.hiredAt],
      ];
      return (
        <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
          <div className="flex min-w-0 items-start justify-between gap-3">
            {effective(change)}
            <span className="text-[13px] text-text-muted [overflow-wrap:anywhere]">{change.changedBy?.name || "—"}</span>
          </div>
          <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-[13px]">
            {items.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-text-muted">{label}</dt>
                <dd className="m-0 text-right text-text">{value}</dd>
              </div>
            ))}
          </dl>
          {change.reason ? (
            <span className="text-[13px] text-text [overflow-wrap:anywhere]">{change.reason}</span>
          ) : null}
        </div>
      );
    },
    [effective, fields, t],
  );

  const total = changes.length;

  return (
    <Card
      as="section"
      padding="none"
      title={t("changes.title")}
      description={t("changes.description")}
      footer={
        total > 0 ? (
          <CardFooter
            page={page}
            total={total}
            onPageChange={setPage}
            pagination={(range) => t("entries.pagination", range)}
            summary={t("entries.summary", { total: formatNumberLocalized(total, { language }) })}
          />
        ) : undefined
      }
    >
      {total === 0 ? (
        <EmptyState icon={History} title={t("changes.emptyTitle")} description={t("changes.emptyDescription")} />
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getRowKey={(change) => change.id}
          label={t("changes.title")}
          cardsLabel={t("changes.title")}
          density="tablet-tight"
          renderCard={renderCard}
          className="border-t border-border"
        />
      )}
    </Card>
  );
};
