// dizayn-v2: superadmin-integrations-deliver-detail, superadmin-integrations-market-detail, admin-integrations-deliver-detail, admin-integrations-market-detail
import { useCallback, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CircleX, Inbox, Store, Truck, Unlink, Wallet } from "lucide-react";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { connectionHealth, metricsByUid, useIntegrationMetrics } from "../../../entities/integrations/metrics";
import {
  partnerKindOf,
  readPartnerParcels,
  usePartnerBalance,
  usePartnerMarkets,
  type Partner,
} from "../../../entities/partners";
import { formatDateLocalized } from "../../../shared/lib/formatDateTime";
import { formatCompactMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import {
  Badge,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
  getPanelId,
  getTabId,
} from "../../../shared/ui/primitives";
import {
  HEALTH_KEY,
  HEALTH_TONE,
  PARTNER_TABS,
  partnerTabOf,
  scopePath,
  type PartnerTab,
} from "../connectionMeta";
import { fieldsFor, isConfigured, type Connection } from "../useConnections";
import ConnectionLog from "../panels/ConnectionLog";
import ConnectionSecurity from "../panels/ConnectionSecurity";
import ConnectionSettings from "../panels/ConnectionSettings";
import ConnectionShipments from "../panels/ConnectionShipments";
import { PartnerBalanceTab } from "./PartnerBalanceTab";
import { PartnerDictionary } from "./PartnerDictionary";
import { PartnerMarkets } from "./PartnerMarkets";

/**
 * HAMKOR SAHIFASI — `/integrations/connections/partner-:id` (maketlar `*-deliver-detail`, `*-market-detail`,
 * `*-partner-status`, `*-market-status`). Tablar (`?t=`): Posilkalar · Marketlari (marketplace'da «Sotuvchilar»,
 * birinchi) · Status lug'ati · Xabarlar · Hisob-kitob · Kirish va xavfsizlik. Eski panel tablari (`overview`,
 * `settings`, `control`, `settlement`) yangisiga o'tadi (`partnerTabOf`).
 *
 *   KPI (maket bo'yicha): yetkazish xizmati — «Bugun kelgan», «Yo'lda» (`parcels`), «Biz ularga berishimiz kerak»
 *   (balans), «Yetmagan xabarlar»; marketplace — «Sotuvchilar», «Bugun kelgan», «Biz berishimiz kerak», «Bog'lanmagan
 *   sotuvchi» (`…/markets`). Posilka sanoqlari (2026-12-06) — ro'yxat qatoridagi `parcels`; noma'lum bo'lsa «—».
 *   «Kirish va xavfsizlik» — avvalgi «Sozlamalar» (webhook manzili, sekret, sinov rejimi) va «Xavfsizlik» (IP, API kalit,
 *   to'xtatish) panellari ketma-ket.
 * Maketdagi «Mahsulotlar» tabi chizilmadi — backendda bitta marketplace bo'yicha mahsulotlar yig'masi yo'q (Taklif).
 */
export const PartnerView = ({ connection, refetch }: { connection: Connection; refetch: () => void }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const partner = connection.raw as Partner;
  const kind = partnerKindOf(partner);
  const marketplace = kind === "marketplace";
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = partnerTabOf(searchParams.get("t"), marketplace);
  const setTab = useCallback(
    (next: PartnerTab) =>
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          params.set("t", next);
          return params;
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const metrics = useMemo(() => metricsByUid(metricsQuery.data).get(connection.uid), [metricsQuery.data, connection.uid]);
  const balanceQuery = usePartnerBalance(connection.id);
  const marketsQuery = usePartnerMarkets(marketplace ? connection.id : undefined);
  const parcels = readPartnerParcels(partner.parcels);
  const fields = useMemo(() => fieldsFor(connection), [connection]);
  const failed = Number(partner.webhooks?.failed ?? 0) || 0;
  const health = connectionHealth({ isActive: connection.is_active, configured: isConfigured(connection), metrics });
  const order: readonly PartnerTab[] = marketplace
    ? ["markets", "shipments", "dictionary", "log", "balance", "security"]
    : PARTNER_TABS;
  const scope = marketplace ? "marketplace" : "delivery";
  const idPrefix = `partner-${connection.id}`;

  const label = (value: PartnerTab): ReactNode => {
    const text = t(value === "markets" && marketplace ? "partners.tab.sellers" : `partners.tab.${value}`);
    if (value === "log" && failed > 0) {
      return (
        <span className="inline-flex items-center gap-1.5">
          {text}
          <Badge tone="danger" size="sm">
            {num(failed)}
          </Badge>
        </span>
      );
    }
    return text;
  };

  const panel = (): ReactNode => {
    switch (tab) {
      case "markets":
        return <PartnerMarkets partnerId={connection.id} partnerName={connection.name} marketplace={marketplace} />;
      case "dictionary":
        return <PartnerDictionary partnerId={connection.id} />;
      case "log":
        return <ConnectionLog connection={connection} metrics={metrics} />;
      case "balance":
        return <PartnerBalanceTab partnerId={connection.id} />;
      case "security":
        return (
          <div className="flex flex-col gap-6 max-md:gap-4">
            <ConnectionSettings connection={connection} fields={fields} onSaved={refetch} />
            <ConnectionSecurity connection={connection} fields={fields} onSaved={refetch} />
          </div>
        );
      default:
        return <ConnectionShipments connection={connection} />;
    }
  };

  const balance = balanceQuery.data;
  const unlinked = (marketsQuery.data ?? []).filter((row) => row.market_status === "missing").length;
  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={scopePath(scope)}
        backLabel={t(marketplace ? "scope.marketplace" : "scope.delivery")}
        title={connection.name}
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={HEALTH_TONE[health]} label={t(HEALTH_KEY[health])} />
            <Badge>{t(`partners.kind.${kind}`)}</Badge>
          </span>
        }
        description={[
          t(`partners.kind.${kind}`),
          t("partners.page.api"),
          partner.createdAt ? t("partners.page.since", { date: formatDateLocalized(partner.createdAt, { language }) }) : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      />

      <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-md:gap-3">
        {marketplace ? (
          <StatCard
            label={t("partners.page.kpiSellers")}
            icon={Store}
            loading={marketsQuery.isPending}
            value={marketsQuery.data ? num(marketsQuery.data.length) : "—"}
          />
        ) : null}
        <StatCard label={t("partners.page.kpiToday")} icon={Inbox} value={parcels ? num(parcels.today) : "—"} />
        {marketplace ? null : <StatCard label={t("partners.page.kpiTransit")} icon={Truck} value={parcels ? num(parcels.in_transit) : "—"} />}
        <StatCard
          label={t(marketplace ? "partners.page.kpiOweShort" : "partners.page.kpiOwe")}
          icon={Wallet}
          loading={balanceQuery.isPending}
          value={balance?.totals.we_owe == null ? "—" : formatCompactMoneyLocalized(balance.totals.we_owe, { language })}
        />
        {marketplace ? (
          <StatCard
            label={t("partners.page.kpiUnlinked")}
            icon={Unlink}
            loading={marketsQuery.isPending}
            value={marketsQuery.data ? num(unlinked) : "—"}
            onClick={unlinked > 0 && tab !== "markets" ? () => setTab("markets") : undefined}
          />
        ) : (
          <StatCard
            label={t("partners.page.kpiFailed")}
            icon={CircleX}
            value={num(failed)}
            valueTone={failed > 0 ? "danger" : undefined}
          />
        )}
      </div>

      <Tabs
        items={order.map((value) => ({ value, label: label(value) }))}
        value={tab}
        onValueChange={setTab}
        ariaLabel={t("console.panelTabsAria", { name: connection.name })}
        idPrefix={idPrefix}
        controlsPanel
        background="bg"
      />
      <div role="tabpanel" id={getPanelId(idPrefix, tab)} aria-labelledby={getTabId(idPrefix, tab)} className="min-w-0">
        {panel()}
      </div>
    </div>
  );
};
