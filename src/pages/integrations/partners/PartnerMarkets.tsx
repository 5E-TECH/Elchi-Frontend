// dizayn-v2: superadmin-integrations-market-detail, admin-integrations-market-detail
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Link2, Store } from "lucide-react";
import { usePartnerBalance, usePartnerMarkets, type PartnerMarketRow } from "../../../entities/partners";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  SkeletonTable,
  buttonClasses,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { MarketLinkDialog } from "./MarketLinkDialog";

/**
 * «MARKETLARI» / «SOTUVCHILAR» TABI (maket `*-market-detail`): hamkor sotuvchisi ↔ Elchi marketi
 * (`GET admin/partners/:id/markets`). Bog'lanmagan (market topilmadi) sotuvchilar ro'yxat tepasida, «Marketga bog'lash»
 * bilan; «Bugun» — shu sotuvchidan bugun kelgan posilkalar (qatordagi `today`, noma'lum — «—»); balans —
 * `GET …/balance` dagi o'sha qator. «Sotuvchini bog'lash» — yangi sotuvchi ID'si bilan.
 */
export const PartnerMarkets = ({
  partnerId,
  partnerName,
  marketplace,
}: {
  partnerId: string;
  partnerName: string;
  marketplace: boolean;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const query = usePartnerMarkets(partnerId);
  const balanceQuery = usePartnerBalance(partnerId);
  const [linking, setLinking] = useState<{ seller: PartnerMarketRow | null; n: number } | null>(null);
  const prefix = marketplace ? "partners.sellers" : "partners.marketsTab";

  const rows = useMemo(() => {
    const list = [...(query.data ?? [])];
    // Bog'lanmaganlar tepada (maket: «2 tasi bog'lanmagan» darhol ko'rinadi).
    return list.sort((a, b) => Number(b.market_status === "missing") - Number(a.market_status === "missing"));
  }, [query.data]);
  const balanceOf = (row: PartnerMarketRow) => balanceQuery.data?.markets.find((m) => m.ref_id === row.ref_id)?.balance ?? null;
  const missing = rows.filter((row) => row.market_status === "missing").length;
  const open = (seller: PartnerMarketRow | null) => setLinking((prev) => ({ seller, n: (prev?.n ?? 0) + 1 }));

  const sellerCell = (row: PartnerMarketRow) => (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="font-semibold text-text [overflow-wrap:anywhere]">{row.seller_name ?? row.market_name ?? "—"}</span>
      <span className="font-mono text-xs text-text-muted [overflow-wrap:anywhere]">{row.external_seller_id}</span>
    </span>
  );

  const marketCell = (row: PartnerMarketRow) =>
    row.market_status === "missing" ? (
      <Badge tone="warning">{t("partners.sellers.unlinked")}</Badge>
    ) : row.market_status === "unknown" ? (
      <span className="text-text-muted">{t("partners.sellers.unknown", { id: row.elchi_market_id })}</span>
    ) : (
      <span className="text-text [overflow-wrap:anywhere]">{row.market_name ?? `#${row.elchi_market_id}`}</span>
    );

  const actionCell = (row: PartnerMarketRow) =>
    row.market_status === "missing" ? (
      <Button variant="secondary" size="sm" leftIcon={Link2} onClick={() => open(row)} className="max-md:min-h-11">
        {t("partners.sellers.link")}
      </Button>
    ) : (
      <Link
        to={`/all-users/${encodeURIComponent(row.elchi_market_id)}`}
        className={buttonClasses({ variant: "ghost", size: "sm", className: "max-md:min-h-11" })}
      >
        {t("partners.sellers.open")}
      </Link>
    );

  const todayCell = (row: PartnerMarketRow) =>
    row.today === null ? (
      <span className="text-text-muted">—</span>
    ) : (
      <span className="font-semibold text-text">{formatNumberLocalized(row.today, { language })}</span>
    );

  const balanceCell = (row: PartnerMarketRow) => {
    const value = balanceOf(row);
    return value == null ? (
      <span className="text-text-muted">—</span>
    ) : (
      <span className="whitespace-nowrap font-semibold text-text">{formatMoneyLocalized(value, { language })}</span>
    );
  };

  const columns: DataTableColumn<PartnerMarketRow>[] = [
    { id: "seller", header: t("partners.sellers.colSeller"), cell: sellerCell },
    { id: "market", header: t("partners.sellers.colMarket"), cell: marketCell },
    { id: "today", header: t("partners.sellers.colToday"), align: "end", cell: todayCell },
    { id: "balance", header: t("partners.sellers.colBalance"), align: "end", cell: balanceCell },
    { id: "action", header: <span className="sr-only">{t("console.colActions")}</span>, className: "w-[170px]", cell: actionCell },
  ];

  const renderCard = (row: PartnerMarketRow) => (
    <div className="flex min-w-0 flex-col gap-1.5 px-4 py-3">
      {sellerCell(row)}
      <span className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
        {t("partners.sellers.colMarket")}: {marketCell(row)}
      </span>
      <span className="text-[13px] text-text-muted">
        {t("partners.sellers.colToday")}: {todayCell(row)} · {t("partners.sellers.colBalance")}: {balanceCell(row)}
      </span>
      <span>{actionCell(row)}</span>
    </div>
  );

  return (
    <Card padding="none" aria-label={t(`${prefix}.title`)}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 max-md:px-4">
        <span className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
          {query.data ? t(`${prefix}.count`, { value: formatNumberLocalized(rows.length, { language }) }) : null}
          {missing ? <Badge tone="warning">{t("partners.list.unlinked", { value: formatNumberLocalized(missing, { language }) })}</Badge> : null}
        </span>
        <Button variant="secondary" size="sm" leftIcon={Link2} onClick={() => open(null)} className="max-md:min-h-11">
          {t("partners.sellers.linkNew")}
        </Button>
      </div>
      {query.isPending ? (
        <SkeletonTable
          framed={false}
          rows={4}
          columns={[t("partners.sellers.colSeller"), t("partners.sellers.colMarket"), t("partners.sellers.colBalance")]}
          className="border-t border-border"
        />
      ) : query.isError && !query.data ? (
        <ErrorState
          className="border-t border-border"
          error={query.error}
          title={t("partners.sellers.loadError")}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : rows.length ? (
        <DataTable
          rows={rows}
          columns={columns}
          getRowKey={(row) => row.ref_id}
          label={t(`${prefix}.title`)}
          cardsLabel={t(`${prefix}.title`)}
          density="tablet-tight"
          renderCard={renderCard}
          className="border-t border-border"
        />
      ) : (
        <EmptyState
          className="border-t border-border"
          icon={Store}
          title={t(`${prefix}.emptyTitle`)}
          description={t(`${prefix}.emptyText`)}
        />
      )}
      {linking ? (
        <MarketLinkDialog
          key={linking.n}
          open
          partnerId={partnerId}
          partnerName={partnerName}
          seller={linking.seller}
          onClose={() => setLinking(null)}
        />
      ) : null}
    </Card>
  );
};
