// dizayn-v2: superadmin-integrations-deliver, superadmin-integrations-markets, admin-integrations-deliver, admin-integrations-markets
import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronRight, Plus, RefreshCw, Store, Users } from "lucide-react";
import {
  connectionHealth,
  metricsByUid,
  useIntegrationMetrics,
  type ConnectionMetrics,
} from "../../../entities/integrations/metrics";
import {
  partnerBalanceQuery,
  partnerMarketsQuery,
  readPartnerParcels,
  type Partner,
  type PartnerBalance,
  type PartnerKind,
  type PartnerMarketRow,
} from "../../../entities/partners";
import { cx } from "../../../shared/lib/cx";
import {
  formatCompactMoneyLocalized,
  formatNumberLocalized,
  formatPercentLocalized,
} from "../../../shared/lib/formatMoney";
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Skeleton,
  SkeletonTable,
  StatusBadge,
  TextInput,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { HEALTH_KEY, HEALTH_TONE, connectionPath } from "../connectionMeta";
import { FlowBox, InlineAlert } from "../ui";
import { isConfigured, type Connection } from "../useConnections";
import { useUrlSearch } from "../../../shared/lib/urlState";

/**
 * «BIZ YETKAZAMIZ» va «MARKETPLACE'LAR» TABLARI (maketlar `*-integrations-deliver`, `*-integrations-markets`) — Hamkor
 * API hamkorlari, turiga qarab (`kind`): `delivery_service` — Beepost kabi yetkazish xizmatlari, `marketplace` — ko'p
 * sotuvchili maydonlar. Ro'yxat — `GET admin/partners` (bitta kesh, tur bo'yicha ajratiladi).
 *
 *  - Yetkazish xizmati: Hamkor · Bugun kelgan · Yo'lda (`parcels.today` / `in_transit`) · Xabar yetkazildi · 24 soat
 *    (`integrations/metrics`, «N ta yetmadi» bilan) · Holat.
 *  - Marketplace: Marketplace · Sotuvchilar (`GET …/:id/markets`, «N tasi bog'lanmagan») · Bugun kelgan
 *    (`parcels.today`) · Biz berishimiz kerak (`GET …/:id/balance` → `totals.we_owe`) · Holat.
 * Posilka sanoqlari (2026-12-06) — ro'yxat qatoridagi `parcels`; order-service javob bermasa `null` — «—».
 */
export const PartnersTab = ({
  kind,
  tabs,
  connections,
  loading,
  error,
  onRetry,
  onNew,
}: {
  kind: PartnerKind;
  tabs: ReactNode;
  connections: readonly Connection[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onNew: () => void;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const navigate = useNavigate();
  const { text: query, setText: setQuery } = useUrlSearch();
  const marketplace = kind === "marketplace";
  const prefix = marketplace ? "partners.markets" : "partners.deliver";
  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const metrics = useMemo(() => metricsByUid(metricsQuery.data), [metricsQuery.data]);

  const marketsQueries = useQueries({
    queries: connections.map((c) => ({ ...partnerMarketsQuery(c.id), enabled: marketplace })),
  });
  const balanceQueries = useQueries({
    queries: connections.map((c) => ({ ...partnerBalanceQuery(c.id), enabled: marketplace })),
  });
  const extrasOf = (c: Connection) => {
    const index = connections.findIndex((item) => item.uid === c.uid);
    return {
      markets: marketsQueries[index] as { data?: PartnerMarketRow[]; isPending: boolean } | undefined,
      balance: balanceQueries[index] as { data?: PartnerBalance; isPending: boolean } | undefined,
    };
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...connections];
    return connections.filter((c) => c.name.toLowerCase().includes(q));
  }, [connections, query]);

  const nameLink = (c: Connection, stretched = false) => (
    <Link
      to={connectionPath(c.uid)}
      className={cx(
        "text-left text-sm font-semibold text-text hover:text-action-fg hover:underline [overflow-wrap:anywhere]",
        stretched && "after:absolute after:inset-0 after:content-['']",
      )}
    >
      {c.name}
    </Link>
  );

  const webhookOf = (c: Connection) => (c.raw as Partner).webhook_url;

  /** «Bugun kelgan» / «Yo'lda» — noma'lum (`null`) bo'lsa «—». */
  const parcelCell = (c: Connection, key: "today" | "in_transit") => {
    const parcels = readPartnerParcels((c.raw as Partner).parcels);
    return parcels ? (
      <span className="font-semibold text-text">{num(parcels[key])}</span>
    ) : (
      <span className="text-text-muted">—</span>
    );
  };

  const deliveryCell = (m: ConnectionMetrics | undefined) => {
    if (!m) return metricsQuery.isPending ? <Skeleton className="h-4 w-24" /> : <span className="text-text-muted">—</span>;
    if (m.success_rate == null) return <span className="text-text-muted">{t("partners.list.noEvents")}</span>;
    return (
      <span className="whitespace-nowrap">
        <b className="font-semibold text-text">{formatPercentLocalized(m.success_rate, { language })}</b>
        {m.failed ? (
          <span className="text-text-muted"> · {t("partners.list.notDelivered", { value: num(m.failed) })}</span>
        ) : null}
      </span>
    );
  };

  const sellersCell = (c: Connection) => {
    const { markets } = extrasOf(c);
    if (!markets?.data) return markets?.isPending ? <Skeleton className="h-4 w-20" /> : <span className="text-text-muted">—</span>;
    const missing = markets.data.filter((row) => row.market_status === "missing").length;
    return (
      <span className="flex flex-wrap items-center gap-1.5">
        <b className="font-semibold text-text">{num(markets.data.length)}</b>
        {missing ? <Badge tone="warning">{t("partners.list.unlinked", { value: num(missing) })}</Badge> : null}
      </span>
    );
  };

  const oweCell = (c: Connection) => {
    const { balance } = extrasOf(c);
    if (!balance?.data) return balance?.isPending ? <Skeleton className="h-4 w-20" /> : <span className="text-text-muted">—</span>;
    const value = balance.data.totals.we_owe;
    return value == null ? (
      <span className="text-text-muted">—</span>
    ) : (
      <span className="whitespace-nowrap font-semibold text-text">{formatCompactMoneyLocalized(value, { language })}</span>
    );
  };

  const healthBadge = (c: Connection) => {
    const health = connectionHealth({ isActive: c.is_active, configured: isConfigured(c), metrics: metrics.get(c.uid) });
    return <StatusBadge tone={HEALTH_TONE[health]} label={t(HEALTH_KEY[health])} />;
  };

  const columns: DataTableColumn<Connection>[] = [
    {
      id: "name",
      header: t(`${prefix}.colName`),
      cell: (c) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          {nameLink(c)}
          <span className={cx("max-w-[320px] truncate text-xs", webhookOf(c) ? "text-text-muted" : "text-warning-fg")}>
            {webhookOf(c) || t("console.noWebhookUrl")}
          </span>
        </div>
      ),
    },
    ...(marketplace
      ? [
          { id: "sellers", header: t("partners.markets.colSellers"), cell: sellersCell },
          { id: "today", header: t("partners.list.colToday"), align: "end" as const, cell: (c: Connection) => parcelCell(c, "today") },
          { id: "owe", header: t("partners.markets.colOwe"), align: "end" as const, cell: oweCell },
        ]
      : [
          { id: "today", header: t("partners.list.colToday"), align: "end" as const, cell: (c: Connection) => parcelCell(c, "today") },
          { id: "transit", header: t("partners.list.colTransit"), align: "end" as const, cell: (c: Connection) => parcelCell(c, "in_transit") },
          { id: "delivery", header: t("partners.deliver.colDelivery"), cell: (c: Connection) => deliveryCell(metrics.get(c.uid)) },
        ]),
    { id: "status", header: t("colStatus"), cell: healthBadge },
    {
      id: "open",
      header: <span className="sr-only">{t("console.colActions")}</span>,
      className: "w-16",
      cell: (c) => (
        <Link
          to={connectionPath(c.uid)}
          aria-label={t("console.openConnection", { name: c.name })}
          title={t("console.openConnection", { name: c.name })}
          className="inline-flex size-9 items-center justify-center rounded-[10px] text-text-muted hover:bg-sunken hover:text-text"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const renderCard = (c: Connection) => (
    <div className="flex min-w-0 items-start gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {nameLink(c, true)}
        <span className="inline-flex flex-wrap items-center gap-1 text-xs text-text-muted">
          {t("partners.list.colToday")}: {parcelCell(c, "today")}
          {marketplace ? null : (
            <>
              {" · "}
              {t("partners.list.colTransit")}: {parcelCell(c, "in_transit")}
            </>
          )}
        </span>
        <span className="text-xs text-text-muted">
          {marketplace ? (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {t("partners.markets.colSellers")}: {sellersCell(c)}
            </span>
          ) : (
            <span className="inline-flex flex-wrap items-center gap-1">
              {t("partners.deliver.colDelivery")}: {deliveryCell(metrics.get(c.uid))}
            </span>
          )}
        </span>
        <span className="mt-0.5 flex flex-wrap gap-1.5">{healthBadge(c)}</span>
      </div>
      <ChevronRight size={18} aria-hidden="true" className="mt-0.5 flex-none text-text-subtle" />
    </div>
  );

  const Icon = marketplace ? Store : Users;

  return (
    <Card padding="none" aria-label={t(`${prefix}.listAria`)}>
      {tabs}
      <div className="flex flex-col gap-3 px-5 py-4 max-md:px-4">
        <FlowBox
          title={t("partners.flowTitle")}
          steps={[t(`${prefix}.flow1`), t(`${prefix}.flow2`), t(`${prefix}.flow3`)]}
        />
        {!loading && connections.length > 0 ? (
          <TextInput
            mode="search"
            value={query}
            onValueChange={setQuery}
            placeholder={t(`${prefix}.searchPlaceholder`)}
            aria-label={t(`${prefix}.searchPlaceholder`)}
          />
        ) : null}
        {error ? (
          <InlineAlert
            tone="danger"
            action={
              <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={onRetry} className="max-md:min-h-11">
                {t("retry")}
              </Button>
            }
          >
            {t("lstLoadError")}
          </InlineAlert>
        ) : null}
        {!loading && connections.length > 0 && filtered.length === 0 ? (
          <p className="text-[13px] text-text-muted">{t("searchEmpty", { q: query.trim() })}</p>
        ) : null}
      </div>
      {loading ? (
        <SkeletonTable
          framed={false}
          rows={3}
          columns={[t(`${prefix}.colName`), t("colStatus"), ""]}
          className="border-t border-border"
        />
      ) : connections.length === 0 && !error ? (
        <EmptyState
          className="border-t border-border"
          icon={Icon}
          title={t(`${prefix}.emptyTitle`)}
          description={t(`${prefix}.emptyText`)}
          action={
            <Button variant="secondary" leftIcon={Plus} onClick={onNew}>
              {t(`${prefix}.add`)}
            </Button>
          }
        />
      ) : filtered.length > 0 ? (
        <DataTable
          rows={filtered}
          columns={columns}
          getRowKey={(c) => c.uid}
          label={t(`${prefix}.listAria`)}
          cardsLabel={t(`${prefix}.listAria`)}
          density="tablet-tight"
          onRowClick={(c) => navigate(connectionPath(c.uid))}
          renderCard={renderCard}
          className="border-t border-border"
        />
      ) : null}
    </Card>
  );
};

export default PartnersTab;
