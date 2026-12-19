// dizayn-v2: superadmin-integrations-hub, superadmin-integrations-sites, superadmin-integrations-carriers, superadmin-integrations-deliver, superadmin-integrations-markets, superadmin-integrations-crm, admin-integrations-hub, admin-integrations-sites, admin-integrations-carriers, admin-integrations-deliver, admin-integrations-markets, admin-integrations-crm
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Activity, FileText, Plus } from "lucide-react";
import { useSearchParams } from "../../shared/lib/useSearchParams";
import { canManageCarrierAccounts } from "../../app/lib/access";
import { useCarrierAccounts } from "../../entities/integrations/carriers";
import { metricsByUid, useIntegrationMetrics } from "../../entities/integrations/metrics";
import type { PartnerKind } from "../../entities/partners";
import { formatNumberLocalized } from "../../shared/lib/formatMoney";
import {
  Badge,
  Button,
  ButtonIcon,
  PageHeader,
  Tabs,
  buttonClasses,
  getTabId,
  type TabItem,
} from "../../shared/ui/primitives";
import {
  SCOPES,
  legacyConnectionPath,
  parseScope,
  scopeOfConnection,
  scopePath,
  type Scope,
} from "./connectionMeta";
import { useConnections, type Connection } from "./useConnections";
import NewPartnerModal from "./NewPartnerModal";
import { CarriersTab } from "./carrier/CarriersTab";
import { CarrierDocsDialog } from "./carrier/CarrierDocsDialog";
import { legacyCarrierPath } from "./carrier/carrierLinks";
import { CrmTab } from "./crm/CrmTab";
import { IntegrationsHub } from "./hub/IntegrationsHub";
import { PartnersTab } from "./partners/PartnersTab";
import { SitesConsole } from "./sites/SitesConsole";
import { SiteDocDialog } from "./sites/SiteDocDialog";
import { SITE_NEW_PATH, SITES_MONITOR_PATH } from "./sites/siteLinks";
import { InlineAlert } from "./ui";

/**
 * KONSOL — «Integratsiyalar» (ega tasdiqlagan qayta dizayn, 2026-12-03; maketlar `*-integrations-hub`, `*-sites`,
 * `*-carriers`, `*-deliver`, `*-markets`, `*-crm`). Tablar (`?scope=`):
 *
 *   Umumiy (`hub`, sukut — `/integrations` shu yerga) · Saytlar (`site`) · Tashqi yetkazuvchilar (`carrier`, faqat
 *   superadmin va admin) · Biz yetkazamiz (`delivery`) · Marketplace'lar (`marketplace`) · CRM (`crm`)
 *
 * «Hamkorlar» va «Tashqi tizimlar» tablari olib tashlandi: eski `?scope=partner` → «Biz yetkazamiz», `external` →
 * «Umumiy» (`parseScope`). Eski havolalar: `?c=partner:7&t=log` → ulanish sahifasi, `?scope=carrier&c=carrier:9` →
 * akkaunt sahifasi. Yetkazuvchi roli integratsiyalari (2-xil) «Tashqi yetkazuvchilar» da, CRM — «CRM» da, hamkorlar —
 * turiga qarab; qolgan eski yozuvlar (to'lov, ko'zgu) — «Umumiy» ning «Boshqa ulanishlar» ro'yxatida.
 *
 * «… qo'shish» (`?new=1`): yetkazuvchida — turini tanlash oynasi (`CarriersTab`), hamkor tablarida — «Hamkor qo'shish»
 * oynasi, tur shu tabdan.
 */
const SCOPE_TABS_ID = "integrations-scope";

const PARTNER_KIND: Partial<Record<Scope, PartnerKind>> = { delivery: "delivery_service", marketplace: "marketplace" };

const ConnectionsPage = () => {
  const { t, i18n } = useTranslation("integrations");
  const num = (value: number) => formatNumberLocalized(value, { language: i18n.language });
  const { connections, isLoading, partnersError, integrationsError, refetch } = useConnections({ silentError: true });
  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const canManageCarriers = useSelector(canManageCarrierAccounts);
  const scopes = useMemo(() => SCOPES.filter((s) => s !== "carrier" || canManageCarriers), [canManageCarriers]);
  const carriersQuery = useCarrierAccounts({ enabled: canManageCarriers, silentError: true });
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [siteDocOpen, setSiteDocOpen] = useState(false);
  const [carrierDocsOpen, setCarrierDocsOpen] = useState(false);

  const legacyPath = legacyConnectionPath(searchParams) ?? (canManageCarriers ? legacyCarrierPath(searchParams) : null);
  const parsed = parseScope(searchParams.get("scope"));
  const scope: Scope = scopes.includes(parsed.scope) ? parsed.scope : "hub";
  const redirectScope = !legacyPath && (parsed.legacy || scope !== parsed.scope);

  const byScope = useMemo(() => {
    const map = new Map<Scope, Connection[]>();
    for (const c of connections) {
      const key = scopeOfConnection(c);
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return map;
  }, [connections]);
  const listOf = (s: Scope): Connection[] => byScope.get(s) ?? [];

  /** «Status monitori» tugmasidagi son — saytlarga 24 soatda yetmagan statuslar. */
  const byUid = useMemo(() => metricsByUid(metricsQuery.data), [metricsQuery.data]);
  const siteFailed = useMemo(
    () => (byScope.get("site") ?? []).reduce((acc, c) => acc + (byUid.get(c.uid)?.failed ?? 0), 0),
    [byScope, byUid],
  );

  /**
   * Hamkor tablarida `?new=1` (umumiy tabdagi «+ Hamkor qo'shish») — oyna bir marta ochiladi, parametr olinadi.
   * Yetkazuvchida `?new=1` ni `CarriersTab` o'zi o'qiydi (ro'yxat yuklangach).
   */
  const partnerKind = PARTNER_KIND[scope];
  const wantsPartner = Boolean(partnerKind) && searchParams.get("new") === "1";
  /** CRM tabida `?new=1` (umumiy tabdagi «CRM ulash») — CRM tanlash oynasi bir marta ochiladi. */
  const [crmPickOpen, setCrmPickOpen] = useState(false);
  const wantsCrm = scope === "crm" && searchParams.get("new") === "1";
  useEffect(() => {
    if (!wantsPartner && !wantsCrm) return;
    if (wantsCrm) setCrmPickOpen(true);
    else setPartnerOpen(true);
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete("new");
        return params;
      },
      { replace: true },
    );
  }, [wantsPartner, wantsCrm, setSearchParams]);

  /**
   * Tab qatori har tabning o'z kartasida chiziladi — almashganda qayta o'rnatiladi va fokus `<body>` ga tushardi.
   * Tab orqali almashilsa — yangi qatordagi tanlangan tabga fokus qaytariladi (faqat fokus yo'qolgan bo'lsa).
   */
  const refocusScopeTab = useRef(false);
  const onScope = (next: Scope) => {
    refocusScopeTab.current = true;
    navigate(scopePath(next));
  };
  useLayoutEffect(() => {
    if (!refocusScopeTab.current) return;
    refocusScopeTab.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    document.getElementById(getTabId(SCOPE_TABS_ID, scope))?.focus();
  }, [scope]);

  const countOf = (s: Scope): number | undefined => {
    if (s === "hub") return undefined;
    if (s === "carrier") {
      if (carriersQuery.data === undefined || isLoading) return undefined;
      return carriersQuery.data.length + listOf("carrier").length;
    }
    return isLoading ? undefined : listOf(s).length;
  };

  const tabItems: TabItem<Scope>[] = scopes.map((s) => ({ value: s, label: t(`scope.${s}`), count: countOf(s) }));
  const scopeTabs = (
    <Tabs
      items={tabItems}
      value={scope}
      onValueChange={onScope}
      ariaLabel={t("console.scopeTabsAria")}
      idPrefix={SCOPE_TABS_ID}
      listClassName="px-3"
    />
  );

  const openCarrierNew = () =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set("new", "1");
        return params;
      },
      { replace: true },
    );

  if (legacyPath) return <Navigate replace to={legacyPath} />;
  if (redirectScope) {
    const params = new URLSearchParams(searchParams);
    params.delete("scope");
    if (scope !== "hub") params.set("scope", scope);
    const query = params.toString();
    return <Navigate replace to={`/integrations/connections${query ? `?${query}` : ""}`} />;
  }

  const actions =
    scope === "site" ? (
      <>
        <Link
          to={SITES_MONITOR_PATH}
          className={buttonClasses({ variant: "secondary" })}
          aria-label={siteFailed > 0 ? t("sites.monitorAria", { count: num(siteFailed) }) : undefined}
        >
          <ButtonIcon icon={Activity} px={18} />
          {t("sites.monitorButton")}
          {siteFailed > 0 ? (
            <Badge tone="danger" size="sm">
              {num(siteFailed)}
            </Badge>
          ) : null}
        </Link>
        <Button variant="secondary" leftIcon={FileText} onClick={() => setSiteDocOpen(true)} aria-haspopup="dialog">
          {t("sites.doc")}
        </Button>
        <Button variant="primary" leftIcon={Plus} onClick={() => navigate(SITE_NEW_PATH)}>
          {t("sites.new")}
        </Button>
      </>
    ) : scope === "carrier" ? (
      <>
        <Button variant="secondary" leftIcon={FileText} onClick={() => setCarrierDocsOpen(true)} aria-haspopup="dialog">
          {t("carriers.docsButton")}
        </Button>
        <Button
          variant="primary"
          leftIcon={Plus}
          onClick={openCarrierNew}
          aria-haspopup="dialog"
          // Ro'yxat yuklanmaguncha yaratib bo'lmaydi — band kuryerlar aniqlanmaydi.
          disabled={carriersQuery.data === undefined}
        >
          {t("carriers.add")}
        </Button>
      </>
    ) : partnerKind ? (
      <Button variant="primary" leftIcon={Plus} onClick={() => setPartnerOpen(true)} aria-haspopup="dialog">
        {t(scope === "marketplace" ? "partners.markets.add" : "partners.deliver.add")}
      </Button>
    ) : scope === "crm" ? (
      <Button variant="primary" leftIcon={Plus} onClick={() => setCrmPickOpen(true)} aria-haspopup="dialog">
        {t("crm.add")}
      </Button>
    ) : undefined;

  const connectionsAlert =
    partnersError || integrationsError ? (
      <InlineAlert tone="warning" title={t("console.partialTitle")}>
        {t("console.partialText")}
      </InlineAlert>
    ) : null;

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader title={t("pageTitle")} description={t("pageSubtitle")} actions={actions} />

      {scope === "site" ? (
        <SitesConsole tabs={scopeTabs} />
      ) : scope === "carrier" ? (
        <CarriersTab tabs={scopeTabs} connections={listOf("carrier")} connectionsLoading={isLoading} />
      ) : partnerKind ? (
        <PartnersTab
          key={partnerKind}
          kind={partnerKind}
          tabs={scopeTabs}
          connections={listOf(scope)}
          loading={isLoading}
          error={partnersError}
          onRetry={refetch}
          onNew={() => setPartnerOpen(true)}
        />
      ) : scope === "crm" ? (
        <CrmTab
          tabs={scopeTabs}
          connections={listOf("crm")}
          loading={isLoading}
          pickOpen={crmPickOpen}
          onPickOpenChange={setCrmPickOpen}
        />
      ) : (
        <IntegrationsHub
          tabs={scopeTabs}
          connections={connections}
          connectionsLoading={isLoading}
          connectionsError={connectionsAlert}
        />
      )}

      <NewPartnerModal
        open={partnerOpen}
        kind={partnerKind ?? "delivery_service"}
        onClose={() => setPartnerOpen(false)}
        onCreated={refetch}
      />
      <SiteDocDialog open={siteDocOpen} onClose={() => setSiteDocOpen(false)} />
      <CarrierDocsDialog open={carrierDocsOpen} onClose={() => setCarrierDocsOpen(false)} />
    </div>
  );
};

export default ConnectionsPage;
