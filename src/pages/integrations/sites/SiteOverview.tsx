// dizayn-v2: superadmin-integrations-site-detail, admin-integrations-site-detail
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Box, CalendarCheck, CircleCheck, CircleX, Inbox, KeyRound, Languages, Link2, Pencil, TriangleAlert } from "lucide-react";
import type { Integration } from "../../../entities/integrations";
import type { ConnectionMetrics } from "../../../entities/integrations/metrics";
import { importedOrdersOf } from "../../../entities/integrations/siteSource";
import type { SyncEventsPage } from "../../../entities/integrations/siteSync";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { Button, Card, StatCard, buttonClasses } from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { SITE_EVENTS, formFromIntegration, isSyncEnabled, joinUrl, readSyncConfig } from "./siteConfig";
import { marketOrdersPath, type SiteSyncTabFilter, type SiteTab } from "./siteLinks";
import { CardHeading, EventBadge, FlowArrow, Mono } from "./siteUi";
import { DEFAULT_QR_SEARCH_ENDPOINT } from "../../new_orders/sites/model/siteOrder";

/**
 * SAYT SAHIFASI → «Umumiy» (maket `*-integrations-site-detail`): 4 KPI (bugun / jami olingan, 24 soatda yuborilgan
 * status, yetmagan), yetmagan bo'lsa qizil ogohlantirish va «Ko'rish va qayta yuborish», «Status moslash» qisqacha
 * (→ Sozlamalar), «Ulanish» kartasi va market buyurtmalariga havola.
 *
 * «Yetmadi» — navbatdagi hozirgi yetmagan statuslar (`sync-events` sanog'i, «Status yuborish» tabi filtri bilan bir
 * xil); «Status yuborildi · 24 soat» — metrika oynasi.
 */

export type SiteOverviewProps = {
  site: Integration;
  marketName: string | null;
  metrics?: ConnectionMetrics;
  metricsLoading: boolean;
  /** `sync-events?status=failed&limit=1` — sanoqlar va oxirgi yetmagan hodisa. */
  failed?: SyncEventsPage;
  failedLoading: boolean;
  onTab: (tab: SiteTab, filter?: SiteSyncTabFilter) => void;
};

const KV = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
  <>
    <dt className="text-text-muted">{label}</dt>
    <dd className="m-0 min-w-0 font-semibold text-text [overflow-wrap:anywhere]">{children}</dd>
  </>
);

export const SiteOverview = ({ site, marketName, metrics, metricsLoading, failed, failedLoading, onTab }: SiteOverviewProps) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number | null | undefined) => (value == null ? "—" : formatNumberLocalized(value, { language }));

  const imports = importedOrdersOf(site);
  const failedCount = failed?.counts.failed ?? 0;
  const lastFailed = failed?.items[0];
  const form = formFromIntegration(site);
  const syncOn = isSyncEnabled(site);
  const { search } = readSyncConfig(site.status_sync_config);
  const base = form.base_url;

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-md:gap-3">
        <StatCard label={t("sites.overview.kpiToday")} icon={Inbox} value={num(imports?.today)} unit={imports ? t("console.unitTa") : undefined} />
        <StatCard label={t("sites.overview.kpiTotal")} icon={Box} value={num(imports?.total)} unit={imports ? t("console.unitTa") : undefined} />
        <StatCard
          label={t("sites.overview.kpiSent24h")}
          icon={CircleCheck}
          loading={metricsLoading}
          value={syncOn ? num(metrics?.delivered ?? 0) : "—"}
          unit={syncOn ? t("console.unitTa") : undefined}
          hint={syncOn ? undefined : t("sites.sync.offHint")}
        />
        <StatCard
          label={t("sites.overview.kpiFailed")}
          icon={CircleX}
          loading={failedLoading}
          value={num(failedCount)}
          unit={t("console.unitTa")}
          valueTone={failedCount > 0 ? "danger" : undefined}
          onClick={failedCount > 0 ? () => onTab("sync", "failed") : undefined}
        />
      </div>

      {failedCount > 0 ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t("sites.overview.failedTitle", { count: num(failedCount) })}
          actionPlacement="below"
          action={
            <>
              <Button variant="secondary" size="sm" onClick={() => onTab("sync", "failed")} className="max-md:min-h-11">
                {t("sites.overview.viewRetry")}
              </Button>
              {lastFailed?.last_error && /\b401\b/.test(lastFailed.last_error) ? (
                <Button variant="ghost" size="sm" leftIcon={KeyRound} onClick={() => onTab("settings")} className="max-md:min-h-11">
                  {t("sites.overview.fixKey")}
                </Button>
              ) : null}
            </>
          }
        >
          {lastFailed?.last_error
            ? t("sites.overview.failedText", {
                at: formatDateTimeLocalized(lastFailed.created_at, { language }),
                error: lastFailed.last_error,
              })
            : t("sites.overview.failedTextNoError")}
        </InlineAlert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 max-md:gap-4 lg:grid-cols-2">
        <Card
          title={<CardHeading icon={Languages}>{t("sites.overview.mappingTitle")}</CardHeading>}
          actions={
            <Button variant="secondary" size="sm" leftIcon={Pencil} onClick={() => onTab("settings")} className="max-md:min-h-11">
              {t("sites.overview.edit")}
            </Button>
          }
          divided
          bodyClassName="flex flex-col gap-4"
        >
          {syncOn ? (
            <>
              <ul className="m-0 grid list-none grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 p-0">
                {SITE_EVENTS.map((event) => (
                  <li key={event} className="contents">
                    <span>
                      <EventBadge event={event} />
                    </span>
                    <span className="flex min-w-0 items-center gap-2">
                      <FlowArrow />
                      {form.send[event] ? (
                        <Mono>{form.status_values[event]}</Mono>
                      ) : (
                        <span className="text-[13px] text-text-muted">{t("sites.overview.notSent")}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[13px] leading-[18px] text-text-muted [overflow-wrap:anywhere]">
                {t("sites.overview.mappingLine", {
                  method: form.update_method,
                  url: joinUrl(base, form.update_endpoint).replace(/^https?:\/\//i, ""),
                  field: form.status_field,
                })}
              </p>
            </>
          ) : (
            <p className="text-[13px] leading-[18px] text-text-muted">{t("sites.overview.syncOffNote")}</p>
          )}
        </Card>

        <Card title={<CardHeading icon={Link2}>{t("sites.overview.connTitle")}</CardHeading>} divided>
          <dl className="m-0 grid grid-cols-[minmax(120px,40%)_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
            <KV label={t("sites.overview.kvApi")}>{base.replace(/^https?:\/\//i, "") || "—"}</KV>
            <KV label={t("sites.overview.kvAuth")}>
              {site.auth_type === "login" ? t("sites.form.authLogin") : t("sites.form.authApiKey")}
            </KV>
            <KV label={t("sites.overview.kvQr")}>
              <span className="font-mono text-[13px]">{String(search.endpoint ?? "").trim() || DEFAULT_QR_SEARCH_ENDPOINT}</span>
            </KV>
            <KV label={t("sites.overview.kvLastOrder")}>
              {imports?.last_at ? formatDateTimeLocalized(imports.last_at, { language }) : t("sites.overview.noOrdersYet")}
            </KV>
            <KV label={t("sites.overview.kvSync")}>{syncOn ? t("sites.form.syncOn") : t("sites.form.syncOff")}</KV>
          </dl>
        </Card>
      </div>

      {site.market_id ? (
        <Card padding="none">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 max-md:px-4">
            <span className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="inline-flex size-9 flex-none items-center justify-center rounded-[10px] bg-sunken text-text-muted">
                <CalendarCheck size={18} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-semibold text-text">{t("sites.overview.ordersTitle")}</span>
                <span className="text-[13px] leading-[18px] text-text-muted">
                  {t("sites.overview.ordersText", { market: marketName ?? `#${site.market_id}` })}
                </span>
              </span>
            </span>
            <Link to={marketOrdersPath(site.market_id)} className={buttonClasses({ variant: "secondary", size: "sm", className: "max-md:min-h-11" })}>
              {t("sites.overview.ordersLink")}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </Card>
      ) : null}
    </div>
  );
};

export default SiteOverview;
