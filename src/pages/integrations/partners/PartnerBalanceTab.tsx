// dizayn-v2: (maket yo'q) superadmin-integrations-deliver-detail
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Scale, Store, Wallet } from "lucide-react";
import { usePartnerBalance, type PartnerBalanceMarket } from "../../../entities/partners";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import {
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  SkeletonTable,
  StatCard,
  buttonClasses,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";

/**
 * «HISOB-KITOB» TABI (hamkor sahifasi; maket `*-deliver-detail` izohi — alohida ekran chizilmagan, eng yaqini shu
 * sahifaning KPI va jadvallari). `GET admin/partners/:id/balance`: hamkor marketlari bo'yicha FOR_MARKET kassasi
 * qoldig'i — «Biz ularga berishimiz kerak» (`totals.we_owe`), «Ular bizga» (`they_owe`), sof, oxirgi to'lov va har
 * market qatori. Yangi pul hisobi yo'q — «To'lovlar» sahifasidagi o'sha qoldiq yig'iladi.
 *
 * FAIL-SOFT: moliya xizmati javob bermasa (`finance_available: false`) marketlar ro'yxati baribir chiqadi, summalar
 * «—», tepada ogohlantirish.
 */
export const PartnerBalanceTab = ({ partnerId }: { partnerId: string }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const query = usePartnerBalance(partnerId);
  const money = (value: number | null) => (value == null ? "—" : formatMoneyLocalized(value, { language }));

  if (query.isPending) return <SkeletonTable rows={4} columns={["", "", "", ""]} />;
  if (!query.data) {
    return (
      <Card padding="none">
        <ErrorState
          error={query.error}
          title={t("partners.balance.loadError")}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </Card>
    );
  }
  const { totals, markets, finance_available: financeOk } = query.data;

  const columns: DataTableColumn<PartnerBalanceMarket>[] = [
    {
      id: "seller",
      header: t("partners.sellers.colSeller"),
      cell: (row) => (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-semibold text-text [overflow-wrap:anywhere]">{row.seller_name ?? row.market_name ?? "—"}</span>
          <span className="font-mono text-xs text-text-muted">{row.external_seller_id}</span>
        </span>
      ),
    },
    {
      id: "market",
      header: t("partners.sellers.colMarket"),
      cell: (row) => <span className="[overflow-wrap:anywhere]">{row.market_name ?? `#${row.elchi_market_id}`}</span>,
    },
    {
      id: "balance",
      header: t("partners.balance.colBalance"),
      align: "end",
      cell: (row) => (
        <span className={row.balance != null && row.balance < 0 ? "font-semibold text-danger-fg" : "font-semibold text-text"}>
          {money(row.balance)}
        </span>
      ),
    },
    {
      id: "last",
      header: t("partners.balance.colLastPayment"),
      hideBelow: "lg",
      cell: (row) =>
        row.last_payment_at ? (
          <span className="flex flex-col">
            <span className="whitespace-nowrap">{formatDateTimeLocalized(row.last_payment_at, { language })}</span>
            {row.last_payment_amount != null ? (
              <span className="text-xs text-text-muted">{money(row.last_payment_amount)}</span>
            ) : null}
          </span>
        ) : (
          <span className="text-text-muted">—</span>
        ),
    },
  ];

  const renderCard = (row: PartnerBalanceMarket) => (
    <div className="flex min-w-0 items-start justify-between gap-3 px-4 py-3">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-semibold text-text [overflow-wrap:anywhere]">{row.seller_name ?? row.market_name ?? "—"}</span>
        <span className="text-xs text-text-muted [overflow-wrap:anywhere]">{row.market_name ?? `#${row.elchi_market_id}`}</span>
      </span>
      <span className="whitespace-nowrap text-sm font-semibold text-text">{money(row.balance)}</span>
    </div>
  );

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      {financeOk ? null : (
        <InlineAlert tone="warning" title={t("partners.balance.unavailableTitle")}>
          {t("partners.balance.unavailableText")}
        </InlineAlert>
      )}
      <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-md:gap-3">
        <StatCard label={t("partners.balance.weOwe")} icon={Wallet} value={money(totals.we_owe)} />
        <StatCard label={t("partners.balance.theyOwe")} icon={Scale} value={money(totals.they_owe)} />
        <StatCard label={t("partners.balance.net")} icon={Scale} value={money(totals.net)} />
        <StatCard
          label={t("partners.balance.markets")}
          icon={Store}
          value={formatNumberLocalized(totals.markets, { language })}
          hint={
            totals.last_payment_at
              ? t("partners.balance.lastPayment", { at: formatDateTimeLocalized(totals.last_payment_at, { language }) })
              : t("partners.balance.noPayments")
          }
        />
      </div>
      <Card
        padding="none"
        title={t("partners.balance.tableTitle")}
        titleSize="sm"
        actions={
          <Link to="/payments" className={buttonClasses({ variant: "ghost", size: "sm", className: "max-md:min-h-11" })}>
            {t("partners.balance.toPayments")}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        }
      >
        {markets.length ? (
          <DataTable
            rows={markets}
            columns={columns}
            getRowKey={(row) => row.ref_id}
            label={t("partners.balance.tableTitle")}
            cardsLabel={t("partners.balance.tableTitle")}
            density="tablet-tight"
            renderCard={renderCard}
            className="border-t border-border"
          />
        ) : (
          <EmptyState
            className="border-t border-border"
            icon={Store}
            title={t("partners.balance.emptyTitle")}
            description={t("partners.balance.emptyText")}
          />
        )}
      </Card>
    </div>
  );
};
