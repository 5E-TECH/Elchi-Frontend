// dizayn-v2: superadmin-integrations-site-detail, superadmin-integrations-site-sync, admin-integrations-site-detail, admin-integrations-site-sync
import { useCallback, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FileText, Globe, RefreshCw, ScanLine } from "lucide-react";
import {
  getIntegrationErrorMessage,
  useGetIntegrationById,
  useUpdateIntegration,
  type Integration,
} from "../../../entities/integrations";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { metricsByUid, useIntegrationMetrics } from "../../../entities/integrations/metrics";
import { isExternalSite, isSiteIntegration, siteScanPath } from "../../../entities/integrations/siteSource";
import { useSiteSyncEvents } from "../../../entities/integrations/siteSync";
import { formatDateLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  ButtonIcon,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  SkeletonTable,
  StatusBadge,
  Tabs,
  buttonClasses,
  getPanelId,
  getTabId,
} from "../../../shared/ui/primitives";
import { connectionPath } from "../connectionMeta";
import { buildSiteUpdatePayload, formFromIntegration, isSyncEnabled, siteHostOf, type SiteFormState } from "./siteConfig";
import { SITES_PATH, SITE_TABS, type SiteSyncTabFilter, type SiteTab } from "./siteLinks";
import { READINESS_TONE, siteReadiness } from "./siteStatus";
import { SiteDocDialog } from "./SiteDocDialog";
import { SiteForm } from "./SiteForm";
import { SiteOverview } from "./SiteOverview";
import { SiteSyncEvents } from "./SiteSyncEvents";
import { SiteTestDialog } from "./SiteTestDialog";

/**
 * SAYT SAHIFASI — `/integrations/sites/:siteId` (maketlar `*-integrations-site-detail`, `*-site-sync`,
 * `*-site-new` — «Sozlamalar»). Tablar (`?t=`): «Umumiy» · «Status yuborish» (`?f=` filtri) · «Sozlamalar».
 * Sarlavhada: «Skanerlashga o'tish» (kundalik QR skan sahifasi), «Hujjat», «Ulanishni tekshirish».
 *
 * Tablar sahifa fonida (`background="bg"`), har tab o'z kartalari bilan — maketdagi «karta ichidagi karta»
 * (KPI va kartalar tab kartasi ichida) DESIGN_SYSTEM §5 qoidasi bo'yicha ikki qavatga tushirildi.
 * Tab almashinuvi tarixga yozilmaydi (`replace`): «Orqaga» ro'yxatga qaytaradi.
 */

const SYNC_FILTERS: readonly SiteSyncTabFilter[] = ["all", "delivered", "failed", "queued", "never_sent"];

const SitePage = () => {
  const { t } = useTranslation("integrations");
  const { siteId } = useParams<{ siteId: string }>();
  const query = useGetIntegrationById(siteId, { silentError: true });
  // Javobda `id` bo'lmasa (bo'sh / eski qobiq) — topilmadi deb hisoblanadi.
  const site = query.data?.data && query.data.data.id != null ? query.data.data : undefined;

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader back={SITES_PATH} backLabel={t("sites.page.back")} title={<Skeleton shape="block" width={200} height={28} />} />
        <SkeletonTable rows={4} columns={["", "", "", ""]} />
      </div>
    );
  }

  if (!site) {
    const status = (query.error as { response?: { status?: number } } | null)?.response?.status;
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader back={SITES_PATH} backLabel={t("sites.page.back")} title={t("sites.page.notFoundTitle")} />
        <Card padding="none">
          {query.isError && status !== 404 ? (
            <ErrorState error={query.error} title={t("sites.page.loadError")} onRetry={() => void query.refetch()} retrying={query.isFetching} />
          ) : (
            <EmptyState
              icon={Globe}
              title={t("sites.page.notFoundTitle")}
              description={t("sites.page.notFoundText")}
              action={
                <Link to={SITES_PATH} className={buttonClasses({ variant: "secondary" })}>
                  {t("sites.page.toList")}
                </Link>
              }
            />
          )}
        </Card>
      </div>
    );
  }

  // Sayt emas (yetkazuvchi, CRM …) — umumiy ulanish sahifasi.
  if (!isSiteIntegration(site)) return <Navigate replace to={connectionPath(`integration:${site.id}`)} />;

  return <SiteView key={String(site.id)} site={site} />;
};

const SiteView = ({ site }: { site: Integration }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("t");
  const tab: SiteTab = SITE_TABS.includes(tabParam as SiteTab) ? (tabParam as SiteTab) : "overview";
  const filterParam = searchParams.get("f");
  const filter: SiteSyncTabFilter = SYNC_FILTERS.includes(filterParam as SiteSyncTabFilter) ? (filterParam as SiteSyncTabFilter) : "all";

  const setTab = useCallback(
    (next: SiteTab, nextFilter?: SiteSyncTabFilter) => {
      setSearchParams(
        (prev) => {
          // Filtr va sahifa har tabniki alohida — yangi tab (yoki yangi filtr) 1-sahifadan ochiladi.
          const params = new URLSearchParams();
          if (next !== "overview") params.set("t", next);
          const nextSyncFilter = nextFilter ?? prev.get("f");
          if (next === "sync" && nextSyncFilter && nextSyncFilter !== "all") params.set("f", nextSyncFilter);
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const metrics = useMemo(() => metricsByUid(metricsQuery.data).get(`integration:${site.id}`), [metricsQuery.data, site.id]);
  /** Yetmaganlar soni va oxirgi xato — «Umumiy» KPI, ogohlantirish va tab belgisi uchun. */
  const failedQuery = useSiteSyncEvents(site.id, { status: "failed", page: 1, limit: 1 }, { silentError: true });
  const failedCount = failedQuery.data?.counts.failed ?? 0;

  const [docOpen, setDocOpen] = useState(false);
  const [testRun, setTestRun] = useState(0);

  const update = useUpdateIntegration();
  const onSave = (state: SiteFormState) => {
    update.mutate(
      { id: site.id, payload: buildSiteUpdatePayload(state, site) },
      {
        onSuccess: () => notify.success(t("sites.form.saved")),
        onError: (error) => notify.error(t("sites.form.saveError"), { description: getIntegrationErrorMessage(error) || undefined }),
      },
    );
  };

  const marketName = site.market?.name?.trim() || null;
  const readiness = siteReadiness(site);
  const host = siteHostOf(site);
  const description = [
    host,
    marketName ? t("sites.page.marketOf", { name: marketName }) : null,
    site.createdAt ? t("sites.page.since", { date: formatDateLocalized(site.createdAt, { language }) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const idPrefix = `site-${site.id}`;
  const syncOn = isSyncEnabled(site);

  const panel = () => {
    if (tab === "sync") {
      return (
        <SiteSyncEvents
          site={site}
          filter={filter}
          onFilter={(next) => setTab("sync", next)}
          syncOn={syncOn}
          onOpenSettings={() => setTab("settings")}
        />
      );
    }
    if (tab === "settings") {
      return (
        <SiteForm
          key={site.updatedAt ?? "settings"}
          mode="edit"
          integration={site}
          initial={formFromIntegration(site)}
          pending={update.isPending}
          submitLabel={t("sites.form.submitEdit")}
          onSubmit={onSave}
          onCancel={() => setTab("overview")}
        />
      );
    }
    return (
      <SiteOverview
        site={site}
        metrics={metrics}
        metricsLoading={metricsQuery.isPending}
        failed={failedQuery.data}
        failedLoading={failedQuery.isPending}
        onTab={setTab}
      />
    );
  };

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={SITES_PATH}
        backLabel={t("sites.page.back")}
        title={site.name}
        meta={<StatusBadge tone={READINESS_TONE[readiness]} label={t(`sites.state.${readiness}`)} />}
        description={description || undefined}
        actions={
          <>
            {isExternalSite(site) ? (
              <Link to={siteScanPath(site.id)} className={buttonClasses({ variant: "secondary" })}>
                <ButtonIcon icon={ScanLine} px={18} />
                {t("sites.page.toScan")}
              </Link>
            ) : null}
            <Button variant="secondary" leftIcon={FileText} onClick={() => setDocOpen(true)} aria-haspopup="dialog">
              {t("sites.docShort")}
            </Button>
            <Button variant="secondary" leftIcon={RefreshCw} onClick={() => setTestRun((n) => n + 1)} aria-haspopup="dialog">
              {t("sites.page.check")}
            </Button>
          </>
        }
      />

      <Tabs
        items={SITE_TABS.map((value) => ({
          value,
          label:
            value === "sync" && failedCount > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                {t("sites.page.tab.sync")}
                <Badge tone="danger" size="sm">
                  {formatNumberLocalized(failedCount, { language })}
                </Badge>
              </span>
            ) : (
              t(`sites.page.tab.${value}`)
            ),
        }))}
        value={tab}
        onValueChange={(next) => setTab(next)}
        ariaLabel={t("sites.page.tabsAria", { name: site.name })}
        idPrefix={idPrefix}
        controlsPanel
        background="bg"
      />

      <div role="tabpanel" id={getPanelId(idPrefix, tab)} aria-labelledby={getTabId(idPrefix, tab)} className="min-w-0">
        {panel()}
      </div>

      <SiteDocDialog open={docOpen} onClose={() => setDocOpen(false)} />
      {testRun > 0 ? (
        <SiteTestDialog key={testRun} open site={site} mode="check" onClose={() => setTestRun(0)} />
      ) : null}
    </div>
  );
};

export default SitePage;
