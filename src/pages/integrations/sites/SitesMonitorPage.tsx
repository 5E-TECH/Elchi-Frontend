// dizayn-v2: superadmin-integrations-sites-monitor, admin-integrations-sites-monitor
import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Activity, ChevronRight, CircleCheck, CircleX, Clock, Globe, RefreshCw, Send } from "lucide-react";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { useRetrySiteSync, useSiteSyncEvents } from "../../../entities/integrations/siteSync";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  SkeletonTable,
  StatCard,
  useConfirm,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { siteHostOf } from "./siteConfig";
import { SITES_PATH, sitePath } from "./siteLinks";
import { useSiteRows, type SiteRow } from "./SitesConsole";
import { CardHeading } from "./siteUi";

/**
 * STATUS MONITORI — `/integrations/sites/monitor` (maket `*-integrations-sites-monitor`, Beepost «Sync Monitor»).
 *
 * KPI: navbatda (hozir), yetdi va yetmadi (24 soat) — `GET /integrations/metrics`, faqat saytlar. Jadval — har sayt,
 * qator o'sha saytning «Status yuborish» tabini ochadi (yetmagan bo'lsa — «Yetmadi» filtri bilan). «Oxirgi xato» —
 * faqat yetmagani bor saytda `sync-events?status=failed&limit=1`. Maketdagi «Jarayonda» KPI chizilmadi — metrikada
 * alohida son yo'q (navbat `pending` + `processing` birga).
 */

const LastError = ({ siteId }: { siteId: string }) => {
  const { i18n } = useTranslation("integrations");
  const query = useSiteSyncEvents(siteId, { status: "failed", page: 1, limit: 1 }, { silentError: true });
  const last = query.data?.items[0];
  if (query.isPending) return <span className="text-text-muted">…</span>;
  if (!last?.last_error) return <span className="text-text-muted">—</span>;
  return (
    <span className="text-[13px] leading-[18px] text-danger-fg [overflow-wrap:anywhere]">
      {formatDateTimeLocalized(last.created_at, { language: i18n.language })} · {last.last_error}
    </span>
  );
};

const SitesMonitorPage = () => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { query, metricsQuery, rows } = useSiteRows();
  const retry = useRetrySiteSync();

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, row) => ({
          queued: acc.queued + row.summary.queued,
          delivered: acc.delivered + row.summary.delivered,
          failed: acc.failed + row.summary.failed,
        }),
        { queued: 0, delivered: 0, failed: 0 },
      ),
    [rows],
  );
  const failing = rows.filter((row) => row.summary.failed > 0);

  const rowPath = (row: SiteRow) => sitePath(row.integration.id, "sync", row.summary.failed > 0 ? "failed" : null);

  const retryAll = async () => {
    if (!failing.length) return;
    const ok = await confirm({
      title: t("sites.monitor.retryConfirmTitle"),
      description: t("sites.monitor.retryConfirmText", { sites: num(failing.length), count: num(totals.failed) }),
      confirmLabel: t("sites.syncTab.retryConfirm"),
      confirmIcon: RefreshCw,
    });
    if (!ok) return;
    const results = await Promise.allSettled(failing.map((row) => retry.mutateAsync({ id: row.integration.id })));
    const done = results.filter((r) => r.status === "fulfilled").length;
    const failedResult = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (done) notify.success(t("sites.monitor.retried", { count: num(done) }));
    if (failedResult) {
      notify.error(t("sites.syncTab.retryError"), { description: getIntegrationErrorMessage(failedResult.reason) || undefined });
    }
  };

  const columns: DataTableColumn<SiteRow>[] = [
    {
      id: "site",
      header: t("sites.monitor.col.site"),
      cell: (row) => (
        <span className="flex min-w-0 flex-col gap-0.5">
          <Link to={rowPath(row)} className="font-semibold text-text hover:text-action-fg hover:underline">
            {row.integration.name}
          </Link>
          <span className="max-w-[260px] truncate text-xs text-text-muted">{siteHostOf(row.integration) || "—"}</span>
        </span>
      ),
    },
    {
      id: "delivered",
      header: t("sites.monitor.col.delivered"),
      align: "end",
      cell: (row) =>
        row.summary.kind === "off" ? <span className="text-text-muted">{t("sites.monitor.off")}</span> : num(row.summary.delivered),
    },
    {
      id: "failed",
      header: t("sites.monitor.col.failed"),
      align: "end",
      cell: (row) =>
        row.summary.kind === "off" ? (
          <span className="text-text-muted">—</span>
        ) : (
          <span className={cx("font-semibold", row.summary.failed > 0 ? "text-danger-fg" : "text-text-muted")}>{num(row.summary.failed)}</span>
        ),
    },
    {
      id: "queued",
      header: t("sites.monitor.col.queued"),
      align: "end",
      cell: (row) => (row.summary.kind === "off" ? <span className="text-text-muted">—</span> : num(row.summary.queued)),
    },
    {
      id: "lastError",
      header: t("sites.monitor.col.lastError"),
      className: "min-w-[220px]",
      cell: (row) =>
        row.summary.kind === "off" ? (
          <span className="text-[13px] text-text-muted">{t("sites.monitor.offNote")}</span>
        ) : row.summary.failed > 0 ? (
          <LastError siteId={String(row.integration.id)} />
        ) : (
          <span className="text-text-muted">—</span>
        ),
    },
    {
      id: "open",
      header: <span className="sr-only">{t("sites.col.open")}</span>,
      className: "w-16",
      cell: (row) => (
        <Link
          to={rowPath(row)}
          aria-label={t("sites.openSite", { name: row.integration.name })}
          className="inline-flex size-9 items-center justify-center rounded-[10px] text-text-muted hover:bg-sunken hover:text-text"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const renderCard = (row: SiteRow) => (
    <div className="flex min-w-0 items-start gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link to={rowPath(row)} className="font-semibold text-text after:absolute after:inset-0 after:content-['']">
          {row.integration.name}
        </Link>
        {row.summary.kind === "off" ? (
          <span className="text-xs text-text-muted">{t("sites.monitor.offNote")}</span>
        ) : (
          <span className="text-xs text-text-muted">
            {t("sites.monitor.cardLine", {
              delivered: num(row.summary.delivered),
              failed: num(row.summary.failed),
              queued: num(row.summary.queued),
            })}
          </span>
        )}
        {row.summary.failed > 0 ? <LastError siteId={String(row.integration.id)} /> : null}
      </div>
      <ChevronRight size={18} aria-hidden="true" className="mt-0.5 flex-none text-text-subtle" />
    </div>
  );

  const kpiLoading = metricsQuery.isPending || query.isPending;

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={SITES_PATH}
        backLabel={t("sites.form.back")}
        title={t("sites.monitor.title")}
        description={t("sites.monitor.sub")}
        actions={
          <Button leftIcon={RefreshCw} onClick={() => void retryAll()} disabled={!failing.length} loading={retry.isPending}>
            {t("sites.monitor.retryAll")}
          </Button>
        }
      />

      <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-md:gap-3">
        <StatCard label={t("sites.monitor.kpiQueued")} icon={Clock} loading={kpiLoading} value={num(totals.queued)} unit={t("console.unitTa")} />
        <StatCard
          label={t("sites.monitor.kpiDelivered")}
          icon={CircleCheck}
          loading={kpiLoading}
          value={num(totals.delivered)}
          unit={t("console.unitTa")}
        />
        <StatCard
          label={t("sites.monitor.kpiFailed")}
          icon={CircleX}
          loading={kpiLoading}
          value={num(totals.failed)}
          unit={t("console.unitTa")}
          valueTone={totals.failed > 0 ? "danger" : undefined}
        />
      </div>

      <Card title={<CardHeading icon={Activity}>{t("sites.monitor.bySite")}</CardHeading>} padding="none" divided>
        {query.isPending ? (
          <SkeletonTable framed={false} rows={4} columns={[t("sites.monitor.col.site"), t("sites.monitor.col.delivered"), t("sites.monitor.col.failed"), t("sites.monitor.col.lastError")]} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Globe} title={t("sites.emptyTitle")} description={t("sites.emptyText")} />
        ) : (
          <DataTable
            rows={rows}
            columns={columns}
            getRowKey={(row) => String(row.integration.id)}
            label={t("sites.monitor.bySite")}
            cardsLabel={t("sites.monitor.bySite")}
            density="tablet-tight"
            onRowClick={(row) => navigate(rowPath(row))}
            renderCard={renderCard}
            busy={metricsQuery.isFetching && !metricsQuery.isPending}
          />
        )}
      </Card>

      <InlineAlert tone="info" icon={Send} title={t("sites.monitor.telegramTitle")}>
        {t("sites.monitor.telegramText")}
      </InlineAlert>
    </div>
  );
};

export default SitesMonitorPage;
