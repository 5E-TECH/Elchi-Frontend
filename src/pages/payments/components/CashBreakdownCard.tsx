// Ega 2026-12-07 — «Kassa tarkibi» (kuryer va filial menejeri).
import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  useBranchCashBreakdown,
  useCourierCashBreakdown,
  type BreakdownRow,
  type BreakdownSection,
  type BreakdownStage,
} from "../../../entities/payments/cashBreakdown";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import {
  Badge,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Skeleton,
  type DataTableColumn,
  type Tone,
} from "../../../shared/ui/primitives";

/**
 * KASSA TARKIBI: kassadagi summa qaysi buyurtmalardan iborat. Qatorlar — hali topshirilmagan daftar qatorlari, FIFO
 * tartibida (topshirilgan pul eng eski buyurtmadan boshlab yopiladi), har birida qoplash holati. Jami backendda kassa
 * invarianti bilan bir xil hisoblanadi; kuryerda kassa bilan farq bo'lsa — ochiq ogohlantirish (yashirilmaydi).
 */
const STAGE_TONE: Record<BreakdownStage, Tone> = {
  open: "warning",
  partial: "info",
  covered: "info",
  handed: "success",
  nothing_due: "neutral",
  credit: "neutral",
};

const useMoney = () => {
  const { i18n } = useTranslation("payments");
  const language = i18n.resolvedLanguage ?? i18n.language;
  return {
    language,
    money: (value: number) => formatMoneyLocalized(value, { language }),
  };
};

const BreakdownTable = ({ rows, label }: { rows: BreakdownRow[]; label: string }) => {
  const { t } = useTranslation("payments");
  const { money, language } = useMoney();
  const stageBadge = (row: BreakdownRow) => (
    <Badge tone={STAGE_TONE[row.stage]} size="sm">
      {t(`v2MyCashbox.breakdown.stage.${row.stage}`, { handed: money(row.handed), amount: money(row.amount) })}
    </Badge>
  );
  const orderCell = (row: BreakdownRow) => (
    <div className="flex min-w-0 flex-col">
      {row.orderId ? (
        <Link
          to={`/orders/edit/${encodeURIComponent(row.orderId)}`}
          className="font-semibold text-text hover:text-action-fg hover:underline"
        >
          {row.orderNumber ?? `#${row.orderId}`}
        </Link>
      ) : (
        <span className="font-semibold text-text">—</span>
      )}
      <span className="text-[13px] text-text-muted">
        {row.kind === "sale"
          ? formatDateTimeLocalized(row.createdAt, { language })
          : t(`v2MyCashbox.breakdown.kind.${row.kind === "extra_cost_chain" ? "extraCost" : "other"}`)}
      </span>
    </div>
  );
  const columns = useMemo<DataTableColumn<BreakdownRow>[]>(
    () => [
      // Bir kartada bir nechta jadval (kuryerlar, bosqichlar) — ustunlar bir xil kenglikda turishi uchun qat'iy ulushlar.
      { id: "order", header: t("v2MyCashbox.breakdown.columns.order"), cell: orderCell, className: "w-[28%]" },
      {
        id: "amount",
        header: t("v2MyCashbox.breakdown.columns.amount"),
        align: "end",
        className: "w-[20%]",
        cell: (row) => money(row.amount),
      },
      { id: "stage", header: t("v2MyCashbox.breakdown.columns.stage"), cell: stageBadge, className: "w-[32%]" },
      {
        id: "open",
        header: t("v2MyCashbox.breakdown.columns.open"),
        align: "end",
        className: "w-[20%]",
        cell: (row) => <span className="font-semibold tabular-nums">{money(row.open)}</span>,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, language],
  );
  return (
    <DataTable
      rows={rows}
      columns={columns}
      getRowKey={(row) => row.settlementId}
      label={label}
      cardsLabel={label}
      renderCard={(row) => (
        <div className="flex min-h-14 flex-col gap-1.5 px-4 py-3 text-sm text-text">
          <div className="flex items-start justify-between gap-3">
            {orderCell(row)}
            <span className="font-semibold tabular-nums">{money(row.open)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
            {stageBadge(row)}
            <span>
              {t("v2MyCashbox.breakdown.columns.amount")}: {money(row.amount)}
            </span>
          </div>
        </div>
      )}
    />
  );
};

/** Qoldiq / qarz / ortiqcha qatorlari va jami. */
const SectionTotals = ({ section, totalLabel }: { section: BreakdownSection; totalLabel: string }) => {
  const { t } = useTranslation("payments");
  const { money } = useMoney();
  const lines: Array<{ key: string; label: string; value: number }> = [];
  if (section.carry > 0) lines.push({ key: "carry", label: t("v2MyCashbox.breakdown.carry"), value: -section.carry });
  if (section.carry < 0) lines.push({ key: "debt", label: t("v2MyCashbox.breakdown.debt"), value: -section.carry });
  return (
    <dl className="m-0 flex flex-col text-sm">
      {lines.map((line) => (
        <div key={line.key} className="flex items-baseline justify-between gap-3 border-t border-border px-5 py-2.5">
          <dt className="text-text-muted">{line.label}</dt>
          <dd className="m-0 tabular-nums">{money(line.value)}</dd>
        </div>
      ))}
      <div className="flex items-baseline justify-between gap-3 border-t border-border px-5 py-3">
        <dt className="font-semibold text-text">{totalLabel}</dt>
        <dd className="m-0 font-bold tabular-nums">{money(section.total)}</dd>
      </div>
    </dl>
  );
};

const BreakdownCardShell = ({
  title,
  description,
  query,
  children,
}: {
  title: string;
  description: string;
  query: { isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  children: ReactNode;
}) => {
  const { t } = useTranslation("payments");
  return (
    <Card
      as="section"
      padding="none"
      title={title}
      description={description}
      footer={<span className="text-[13px] text-text-muted">{t("v2MyCashbox.breakdown.fifoNote")}</span>}
      data-testid="cash-breakdown"
    >
      {query.isLoading ? (
        <div className="flex flex-col gap-2 px-5 py-4" aria-busy="true" aria-label={t("v2MyCashbox.breakdown.loading")}>
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          error={query.error}
          title={t("v2MyCashbox.breakdown.loadError")}
          onRetry={() => void query.refetch()}
        />
      ) : (
        children
      )}
    </Card>
  );
};

export const CourierCashBreakdownCard = () => {
  const { t } = useTranslation("payments");
  const { money } = useMoney();
  const query = useCourierCashBreakdown();
  const data = query.data;
  return (
    <BreakdownCardShell
      title={t("v2MyCashbox.breakdown.title")}
      description={t("v2MyCashbox.breakdown.subtitleCourier")}
      query={query}
    >
      {data ? (
        <>
          {data.difference !== null && Math.round(data.difference * 100) !== 0 ? (
            <p role="status" className="m-0 border-b border-border px-5 py-3 text-sm text-warning-fg">
              {t("v2MyCashbox.breakdown.difference", {
                difference: money(data.difference),
                balance: money(data.cashboxBalance ?? 0),
              })}
            </p>
          ) : null}
          {data.rows.length ? (
            <BreakdownTable rows={data.rows} label={t("v2MyCashbox.breakdown.title")} />
          ) : (
            <EmptyState size="inline" title={t("v2MyCashbox.breakdown.emptyCourier")} />
          )}
          {data.truncated ? (
            <p className="m-0 px-5 py-2 text-[13px] text-text-muted">{t("v2MyCashbox.breakdown.truncated")}</p>
          ) : null}
          <SectionTotals section={data} totalLabel={t("v2MyCashbox.breakdown.totalCourier")} />
        </>
      ) : null}
    </BreakdownCardShell>
  );
};

export const BranchCashBreakdownCard = () => {
  const { t } = useTranslation("payments");
  const { money } = useMoney();
  const query = useBranchCashBreakdown();
  const data = query.data;
  const subheading = (text: string, value: number) => (
    <h3 className="m-0 flex items-baseline justify-between gap-3 border-t border-border px-5 py-2.5 text-sm font-semibold text-text">
      <span>{text}</span>
      <span className="tabular-nums">{money(value)}</span>
    </h3>
  );
  return (
    <BreakdownCardShell
      title={t("v2MyCashbox.breakdown.title")}
      description={t("v2MyCashbox.breakdown.subtitleManager")}
      query={query}
    >
      {data ? (
        <div className="flex flex-col">
          {subheading(t("v2MyCashbox.breakdown.fromCouriers"), data.fromCouriersTotal)}
          {data.couriers.filter((item) => item.rows.length || item.carry !== 0).length === 0 ? (
            <EmptyState size="inline" title={t("v2MyCashbox.breakdown.emptyCouriers")} />
          ) : (
            data.couriers
              .filter((item) => item.rows.length || item.carry !== 0)
              .map((item) => (
                <section key={item.courierId} aria-label={item.courierName ?? item.courierId}>
                  <p className="m-0 flex items-baseline justify-between gap-3 px-5 pt-3 text-sm font-semibold text-text">
                    <span>{item.courierName ?? `#${item.courierId}`}</span>
                    <span className="tabular-nums">{money(item.total)}</span>
                  </p>
                  {item.rows.length ? (
                    <BreakdownTable rows={item.rows} label={item.courierName ?? item.courierId} />
                  ) : null}
                  <SectionTotals section={item} totalLabel={t("v2MyCashbox.breakdown.totalCourierOf")} />
                </section>
              ))
          )}

          {subheading(
            data.toHqTotal < 0 ? t("v2MyCashbox.breakdown.hqOwes") : t("v2MyCashbox.breakdown.toHq"),
            Math.abs(data.toHqTotal),
          )}
          <p className="m-0 px-5 pt-3 text-sm font-semibold text-text">{t("v2MyCashbox.breakdown.atCourier")}</p>
          {data.atCourier.rows.length ? (
            <BreakdownTable rows={data.atCourier.rows} label={t("v2MyCashbox.breakdown.atCourier")} />
          ) : (
            <EmptyState size="inline" title={t("v2MyCashbox.breakdown.emptyAtCourier")} />
          )}
          <p className="m-0 px-5 pt-3 text-sm font-semibold text-text">{t("v2MyCashbox.breakdown.atBranch")}</p>
          {data.atBranch.rows.length ? (
            <BreakdownTable rows={data.atBranch.rows} label={t("v2MyCashbox.breakdown.atBranch")} />
          ) : (
            <EmptyState size="inline" title={t("v2MyCashbox.breakdown.emptyAtBranch")} />
          )}
          <SectionTotals section={data.atBranch} totalLabel={t("v2MyCashbox.breakdown.totalAtBranch")} />
          {data.branchMarketPrepaid !== 0 ? (
            <div className="flex items-baseline justify-between gap-3 border-t border-border px-5 py-2.5 text-sm">
              <span className="text-text-muted">{t("v2MyCashbox.breakdown.branchMarketPrepaid")}</span>
              <span className="tabular-nums">{money(-data.branchMarketPrepaid)}</span>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between gap-3 border-t border-border px-5 py-3 text-sm">
            <span className="font-semibold text-text">
              {data.toHqTotal < 0 ? t("v2MyCashbox.breakdown.hqOwes") : t("v2MyCashbox.breakdown.toHq")}
            </span>
            <span className="font-bold tabular-nums">{money(Math.abs(data.toHqTotal))}</span>
          </div>
          {data.truncated ? (
            <p className="m-0 px-5 py-2 text-[13px] text-text-muted">{t("v2MyCashbox.breakdown.truncated")}</p>
          ) : null}
        </div>
      ) : null}
    </BreakdownCardShell>
  );
};
