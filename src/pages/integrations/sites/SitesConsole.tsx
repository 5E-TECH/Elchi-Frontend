// dizayn-v2: superadmin-integrations-sites, admin-integrations-sites
import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronRight, Globe, Plus, RefreshCw } from "lucide-react";
import { useGetIntegrations, type Integration } from "../../../entities/integrations";
import { metricsByUid, useIntegrationMetrics } from "../../../entities/integrations/metrics";
import { importedOrdersOf, isSiteIntegration } from "../../../entities/integrations/siteSource";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  SkeletonTable,
  StatusBadge,
  TextInput,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { siteHostOf } from "./siteConfig";
import { SITE_NEW_PATH, sitePath } from "./siteLinks";
import { FlowArrow } from "./siteUi";
import {
  READINESS_TONE,
  SYNC_KIND_TONE,
  siteReadiness,
  siteSyncSummary,
  type SiteSyncSummary,
} from "./siteStatus";
import { useUrlSearch } from "../../../shared/lib/urlState";

/**
 * «SAYTLAR» TABI — Integratsiyalar konsolining birinchi tabi (`?scope=site`, maket `*-integrations-sites`).
 *
 *   Karta: scope tablari → «Qanday ishlaydi» oqimi → qidiruv → saytlar jadvali (telefonda kartalar)
 *
 * Ro'yxat — `GET /integrations` (`category = 'site'`); konsol bilan bitta kesh (`limit: 100`). Market nomi —
 * javobdagi `markets` massividan (backend ro'yxatda marketni qatordan ajratadi). «Status yuborish · 24 soat» —
 * `GET /integrations/metrics` (ulanish kesimi). Qator bosilsa — sayt sahifasi.
 */

export type SiteRow = {
  integration: Integration;
  marketName: string | null;
  summary: SiteSyncSummary;
};

const marketNameOf = (market: unknown): string | null => {
  const record = market as { name?: unknown } | null | undefined;
  const name = typeof record?.name === "string" ? record.name.trim() : "";
  return name || null;
};

/** `GET /integrations` → saytlar (market nomi bilan). Faol ham, nofaol ham — sozlash ro'yxati. */
export const useSites = () => {
  const query = useGetIntegrations({ limit: 100 }, { silentError: true });
  const sites = useMemo(() => {
    const body = query.data?.data;
    const markets = new Map<string, string | null>();
    for (const market of Array.isArray(body?.markets) ? body.markets : []) {
      const id = (market as { id?: unknown } | null)?.id;
      if (id !== undefined && id !== null) markets.set(String(id), marketNameOf(market));
    }
    return (Array.isArray(body?.items) ? body.items : [])
      .filter(isSiteIntegration)
      .map((integration) => ({
        integration,
        marketName: marketNameOf(integration.market) ?? markets.get(String(integration.market_id)) ?? null,
      }));
  }, [query.data]);
  return { query, sites };
};

/** Saytlar + 24 soatlik status sanoqlari (`metrics`). */
export const useSiteRows = () => {
  const { query, sites } = useSites();
  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const byUid = useMemo(() => metricsByUid(metricsQuery.data), [metricsQuery.data]);
  const rows = useMemo<SiteRow[]>(
    () =>
      sites.map(({ integration, marketName }) => ({
        integration,
        marketName,
        summary: siteSyncSummary(integration, byUid.get(`integration:${integration.id}`)),
      })),
    [sites, byUid],
  );
  return { query, metricsQuery, rows };
};

export const SitesConsole = ({ tabs }: { tabs: ReactNode }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const navigate = useNavigate();
  const { query, metricsQuery, rows } = useSiteRows();
  const { text: search, setText: setSearch } = useUrlSearch();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(({ integration, marketName }) =>
      [integration.name, integration.slug, siteHostOf(integration), marketName ?? ""].some((v) => v.toLowerCase().includes(q)),
    );
  }, [rows, search]);

  const openLabel = (row: SiteRow) => t("sites.openSite", { name: row.integration.name });

  const syncSub = (summary: SiteSyncSummary) => {
    if (summary.kind === "off") return t("sites.sync.offHint");
    if (summary.kind === "untested") return t("sites.sync.untestedHint");
    if (summary.kind === "ok" && summary.delivered === 0 && summary.queued > 0) {
      return t("sites.sync.queuedHint", { count: num(summary.queued) });
    }
    if (summary.kind === "ok" && summary.delivered === 0) return t("sites.sync.noneIn24h");
    return t("sites.sync.sentCount", { count: num(summary.delivered) });
  };

  const syncLabel = (summary: SiteSyncSummary) =>
    summary.kind === "failed"
      ? t("sites.sync.failed", { count: num(summary.failed) })
      : t(`sites.sync.${summary.kind === "ok" ? "allDelivered" : summary.kind}`);

  const ordersCell = (integration: Integration) => {
    const imports = importedOrdersOf(integration);
    if (!imports) return <span className="text-text-muted">—</span>;
    return (
      <span className="whitespace-nowrap">
        <span className="font-semibold text-text">{num(imports.today)}</span>{" "}
        <span className="text-[13px] text-text-muted">{t("sites.ordersToday", { total: num(imports.total) })}</span>
      </span>
    );
  };

  const nameLink = (row: SiteRow, stretched = false) => (
    <Link
      to={sitePath(row.integration.id)}
      className={cx(
        "text-left text-sm font-semibold text-text hover:text-action-fg hover:underline",
        stretched && "after:absolute after:inset-0 after:content-['']",
      )}
    >
      {row.integration.name}
    </Link>
  );

  const columns: DataTableColumn<SiteRow>[] = [
    {
      id: "site",
      header: t("sites.col.site"),
      cell: (row) => (
        <span className="flex min-w-0 flex-col gap-0.5">
          {nameLink(row)}
          <span className="max-w-[280px] truncate text-xs text-text-muted" title={siteHostOf(row.integration)}>
            {siteHostOf(row.integration) || "—"}
          </span>
        </span>
      ),
    },
    {
      id: "market",
      header: t("sites.col.market"),
      cell: (row) => <span className={row.marketName ? "text-text" : "text-text-muted"}>{row.marketName ?? "—"}</span>,
    },
    { id: "orders", header: t("sites.col.orders"), cell: (row) => ordersCell(row.integration) },
    {
      id: "sync",
      header: t("sites.col.sync24h"),
      cell: (row) => (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge tone={SYNC_KIND_TONE[row.summary.kind]} label={syncLabel(row.summary)} />
          <span className="text-xs text-text-muted">{syncSub(row.summary)}</span>
        </span>
      ),
    },
    {
      id: "last",
      header: t("sites.col.lastOrder"),
      hideBelow: "lg",
      cell: (row) => {
        const last = importedOrdersOf(row.integration)?.last_at;
        return last ? (
          <span className="whitespace-nowrap">{formatDateTimeLocalized(last, { language })}</span>
        ) : (
          <span className="text-text-muted">—</span>
        );
      },
    },
    {
      id: "state",
      header: t("colStatus"),
      cell: (row) => {
        const readiness = siteReadiness(row.integration);
        return <StatusBadge tone={READINESS_TONE[readiness]} label={t(`sites.state.${readiness}`)} />;
      },
    },
    {
      id: "open",
      header: <span className="sr-only">{t("sites.col.open")}</span>,
      className: "w-16",
      cell: (row) => (
        <Link
          to={sitePath(row.integration.id)}
          aria-label={openLabel(row)}
          title={openLabel(row)}
          className="inline-flex size-9 items-center justify-center rounded-[10px] text-text-muted hover:bg-sunken hover:text-text"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const renderCard = (row: SiteRow) => {
    const imports = importedOrdersOf(row.integration);
    const readiness = siteReadiness(row.integration);
    return (
      <div className="flex min-w-0 items-start gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {nameLink(row, true)}
          <span className="text-xs text-text-muted [overflow-wrap:anywhere]">
            {imports
              ? t("sites.ordersTodayShort", { today: num(imports.today), total: num(imports.total) })
              : siteHostOf(row.integration) || "—"}
          </span>
          {row.summary.kind === "failed" || row.summary.kind === "ok" ? (
            <span className="text-xs text-text-muted">
              {t("sites.sync.cardLine", { sent: num(row.summary.delivered), failed: num(row.summary.failed) })}
            </span>
          ) : null}
          <span className="mt-0.5 flex flex-wrap gap-1.5">
            <StatusBadge tone={SYNC_KIND_TONE[row.summary.kind]} label={syncLabel(row.summary)} />
            <StatusBadge tone={READINESS_TONE[readiness]} label={t(`sites.state.${readiness}`)} />
          </span>
        </div>
        <ChevronRight size={18} aria-hidden="true" className="mt-0.5 flex-none text-text-subtle" />
      </div>
    );
  };

  const isLoading = query.isPending;

  return (
    <Card padding="none" aria-label={t("sites.listAria")}>
      {tabs}
      <div className="flex flex-col gap-3 px-5 py-4 max-md:px-4">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl bg-sunken px-4 py-3 text-[13px] leading-[18px] text-text-muted">
          <b className="font-semibold text-text">{t("sites.flowTitle")}</b>
          <span>{t("sites.flow1")}</span>
          {/* O'q keyingi qadam bilan bir bo'lak — tor ekranda qator oxirida «osilib» qolmaydi. */}
          {(["sites.flow2", "sites.flow3", "sites.flow4"] as const).map((key) => (
            <span key={key} className="inline-flex items-center gap-2.5">
              <FlowArrow />
              {t(key)}
            </span>
          ))}
        </p>
        {!isLoading && rows.length > 0 ? (
          <TextInput
            mode="search"
            value={search}
            onValueChange={setSearch}
            placeholder={t("sites.searchPlaceholder")}
            aria-label={t("sites.searchAria")}
          />
        ) : null}
        {!isLoading && rows.length > 0 && filtered.length === 0 ? (
          <p className="text-[13px] text-text-muted">{t("sites.searchEmpty", { q: search.trim() })}</p>
        ) : null}
      </div>
      {isLoading ? (
        <SkeletonTable
          framed={false}
          rows={4}
          columns={[t("sites.col.site"), t("sites.col.market"), t("sites.col.orders"), t("sites.col.sync24h")]}
          className="border-t border-border"
        />
      ) : query.isError && rows.length === 0 ? (
        <div className="border-t border-border px-5 py-4 max-md:px-4">
          <InlineAlert
            tone="danger"
            action={
              <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={() => void query.refetch()} className="max-md:min-h-11">
                {t("retry")}
              </Button>
            }
          >
            {t("sites.loadError")}
          </InlineAlert>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          className="border-t border-border"
          icon={Globe}
          title={t("sites.emptyTitle")}
          description={t("sites.emptyText")}
          action={
            <Button variant="secondary" leftIcon={Plus} onClick={() => navigate(SITE_NEW_PATH)}>
              {t("sites.new")}
            </Button>
          }
        />
      ) : filtered.length > 0 ? (
        <DataTable
          rows={filtered}
          columns={columns}
          getRowKey={(row) => String(row.integration.id)}
          label={t("sites.listAria")}
          cardsLabel={t("sites.listAria")}
          density="tablet-tight"
          onRowClick={(row) => navigate(sitePath(row.integration.id))}
          renderCard={renderCard}
          busy={(query.isFetching && !query.isPending) || (metricsQuery.isFetching && !metricsQuery.isPending)}
          className="border-t border-border"
        />
      ) : null}
    </Card>
  );
};

export default SitesConsole;
