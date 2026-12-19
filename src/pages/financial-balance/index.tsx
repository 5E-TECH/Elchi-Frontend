// dizayn-v2: superadmin-balance-overview, admin-balance-overview, superadmin-balance-history, admin-balance-history, superadmin-balance-analysis, admin-balance-analysis
import { memo, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Info, Plus, Scale, Store, Truck, Wallet } from "lucide-react";
import { useSearchParams } from "../../shared/lib/useSearchParams";
import { useCashBox } from "../../entities/payments";
import {
  balanceTrend,
  lastDaysRange,
  useFinancialBalanceDaily,
  type BalanceSnapshot,
  type BalanceTrend,
} from "../../entities/payments/financeDaily";
import { API_ENDPOINTS } from "../../shared/api/endpoints";
import { getTodayRange } from "../../shared/lib/dateRange";
import { downloadXlsx, getExportErrorMessage } from "../../shared/lib/exportFile";
import { MINUS_SIGN, formatCompactMoneyLocalized } from "../../shared/lib/formatMoney";
import { notify } from "../../shared/lib/notify";
import { useUrlDateRange } from "../../shared/lib/urlState";
import { Sparkline } from "../../shared/ui/charts";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  SkeletonLines,
  StatCard,
  Tabs,
  getPanelId,
  getTabId,
} from "../../shared/ui/primitives";
import AiCostTab from "./components/AiCostTab";
import AnalysisTab, { type AnalysisPreset } from "./components/AnalysisTab";
import FinancialEntryModal from "./components/FinancialEntryModal";
import HistoryTab from "./components/HistoryTab";
import SettlementRanks from "./components/SettlementRanks";
import Statistics from "./components/Statistics";
import { splitCompact } from "./lib/balanceFormat";
import { ANALYSIS_PARAMS, HISTORY_PARAM_PREFIX, normalizeFinancialBalance } from "./lib/financialBalance";
import { buildHistoryExportParams, buildRangeExportParams, readHistoryFilters } from "./lib/historyFilters";

// «ai» — «AI xarajat» (Celz3rKJ): karta matni bo'yicha «Balans» ichida tab (maketda yo'q — eng yaqini `*-balance-analysis`).
const FINANCIAL_BALANCE_TABS = ["overview", "history", "analysis", "ai"] as const;
type FinancialBalanceTab = (typeof FINANCIAL_BALANCE_TABS)[number];

const TABS_ID = "financial-balance-tabs";

/** KPI «14 kunlik chiziq» davri (maket). */
const TREND_DAYS = 14;

const isFinancialBalanceTab = (value: string | null): value is FinancialBalanceTab =>
  FINANCIAL_BALANCE_TABS.includes(value as FinancialBalanceTab);

const RESETS_ANALYSIS_PAGE = [ANALYSIS_PARAMS.page] as const;

/**
 * BALANS — `/financial-balance` (superadmin, admin), dizayn v2.
 * Maketlar: `superadmin-balance-overview|history|analysis` (admin — o'sha fragmentlar), dialoglar
 * `*-balance-entry-dialog`, `*-balance-history-detail-dialog`; grafiklar — `tizim-charts`.
 *
 * Har tabda: sarlavha («Excelga yuklash» — faol tab paramlari bilan; «Yozuv qo'shish» — qo'lda daftar
 * yozuvi), 4 ko'rsatkich (kassa, yo'ldagi pul, marketlar qarzi, umumiy balans) va formula izohi, tablar
 * (`?tab=`). KPI «kechaga nisbatan» va 14 kunlik chiziq — `GET /finance/financial-balance/daily` (qzjTMWPb): kechagi
 * snapshot `null` bo'lsa (backfill kuni, snapshot hali yo'q, 403 yoki xato) delta chizilmaydi, chiziq o'sha nuqtasiz.
 * «AI xarajat» (`?tab=ai`, Celz3rKJ) — `GET /ai-usage/dashboard` + `/ai-usage/ai-orders`; tab ochilgandagina so'raladi.
 */
const FinancialBalance = () => {
  const { t, i18n } = useTranslation("payments");
  const { t: tAi } = useTranslation("aiUsage");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { useGetFinancialBalance } = useCashBox();
  const balanceQuery = useGetFinancialBalance();
  const { data: response, isLoading, isError, error, refetch } = balanceQuery;
  const dataUpdatedAt = (balanceQuery as { dataUpdatedAt?: number }).dataUpdatedAt;
  const data = normalizeFinancialBalance(response);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const activeTab: FinancialBalanceTab = isFinancialBalanceTab(rawTab) ? rawTab : "overview";
  const [entryOpen, setEntryOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  // Tahlil davri sahifada turadi: «Excelga yuklash» Tahlil tabida aynan shu davr bilan yuklaydi.
  const [analysisRange, setAnalysisRange] = useUrlDateRange(getTodayRange(), {
    from: ANALYSIS_PARAMS.from,
    to: ANALYSIS_PARAMS.to,
    resets: RESETS_ANALYSIS_PAGE,
  });
  // Bosilgan tez tanlov ham shu yerda: dushanba «Bu hafta» = «Bugun» oralig'i — tab almashib qaytganda tanlov yo'qolmasin.
  const [analysisPreset, setAnalysisPreset] = useState<AnalysisPreset | null>(null);

  // Tab almashganda Tarixning sahifa/filtr parametrlari tozalanadi — aks holda
  // keyingi safar "Tarix" ochilganda eski sahifa/filtrga jimgina tushib qoladi.
  const selectTab = (tab: FinancialBalanceTab) => {
    if (tab === activeTab) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", tab);
        Array.from(next.keys())
          .filter((key) => key.startsWith(HISTORY_PARAM_PREFIX))
          .forEach((key) => next.delete(key));
        next.delete(ANALYSIS_PARAMS.page);
        return next;
      },
      { replace: true },
    );
  };

  // Eksport — faol tab paramlari bilan: Tarix — jadvaldagi AYNAN o'sha filtrlar; Tahlil — tanlangan davr;
  // Umumiy — paramsiz (butun daftar). Endpoint va fayl nomi o'zgarmaydi; `exporting` — ikki marta bosish qulfi.
  const exportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const params =
        activeTab === "history"
          ? buildHistoryExportParams(readHistoryFilters(searchParams))
          : activeTab === "analysis"
            ? buildRangeExportParams(analysisRange)
            : {};
      await downloadXlsx(API_ENDPOINTS.EXPORT.FINANCIAL_BALANCE_XLSX, params, "financial-balance.xlsx");
    } catch (exportError) {
      notify.error(t("excelExportError"), { description: await getExportErrorMessage(exportError) });
    } finally {
      setExporting(false);
    }
  };

  const dailyRange = useMemo(() => lastDaysRange(TREND_DAYS), []);
  const dailyQuery = useFinancialBalanceDaily(dailyRange);
  const dailyDays = dailyQuery.isError ? undefined : dailyQuery.data?.days;

  const compact = (value: number) => splitCompact(formatCompactMoneyLocalized(value, { language }));
  const total = data?.currentSituation ?? 0;
  const isNegative = total < 0;
  // Imzoli (backend `marketsTotalBalans` = −Σ market kassalari): manfiy — marketlarga qarzmiz (odatiy, qizil),
  // musbat — avanslar ko'p, marketlar bizga qarzdor (/payments «Berilishi kerak» manfiy bo'lgan holat, 2026-12-15).
  const marketsBalance = data?.markets.marketsTotalBalans ?? 0;
  const marketsOweUs = marketsBalance > 0;

  const kpis = [
    {
      key: "cash",
      label: t("v2Balance.kpi.cash"),
      icon: Wallet,
      value: data?.main.balance ?? 0,
      goodWhen: "up" as const,
      pick: (snapshot: BalanceSnapshot) => snapshot.mainBalance,
    },
    {
      key: "receivable",
      label: t("v2Balance.kpi.receivable"),
      icon: Truck,
      value: data?.receivable ?? 0,
      goodWhen: "none" as const,
      pick: (snapshot: BalanceSnapshot) => snapshot.inTransit,
    },
    {
      // Delta — qarz MIQDORI bo'yicha: qarz o'sishi (+) yomon (maket `.is-up.is-bad`).
      key: "markets",
      label: t(marketsOweUs ? "v2Balance.kpi.marketsOwe" : "v2Balance.kpi.marketsDebt"),
      icon: Store,
      value: marketsBalance,
      // Trend — kartadagi miqdorning o'zi: odatda marketlarga qarzimiz (−marketsTotalBalans, o'sishi yomon — avvalgi
      // |x| bilan bir xil), marketlar bizga qarzdor bo'lsa — ularning qarzi (marketsTotalBalans, o'sishi yaxshi).
      goodWhen: marketsOweUs ? ("up" as const) : ("down" as const),
      pick: (snapshot: BalanceSnapshot) =>
        snapshot.marketsDebt === null ? null : marketsOweUs ? snapshot.marketsDebt : -snapshot.marketsDebt,
      live: marketsOweUs ? marketsBalance : -marketsBalance,
    },
  ];

  const trendOf = (pick: (snapshot: BalanceSnapshot) => number | null, live: number): BalanceTrend | null =>
    data && dailyDays ? balanceTrend(dailyDays, pick, live) : null;

  /** Delta (foiz; kecha 0 bo'lsa — summa), izoh va 14 kunlik chiziq. Ma'lumot yo'q — hech biri chizilmaydi. */
  const trendProps = (name: string, trend: BalanceTrend | null) => {
    const change = trend?.change ?? null;
    const compactAmount = change ? formatCompactMoneyLocalized(Math.abs(change.amount), { language }) : "";
    return {
      delta: change ? (change.percent ?? change.amount) : null,
      deltaText:
        change && change.percent === null
          ? `${change.amount > 0 ? "+" : change.amount < 0 ? MINUS_SIGN : ""}${compactAmount}`
          : undefined,
      hint: change ? t("v2Daily.vsYesterday") : undefined,
      children:
        trend && trend.series.length >= 2 ? (
          <Sparkline
            values={trend.series}
            label={t("v2Daily.kpi.sparkLabel", {
              name,
              count: trend.series.length,
              last: formatCompactMoneyLocalized(trend.series[trend.series.length - 1], { language }),
            })}
          />
        ) : undefined,
    };
  };

  const tabs = [
    { value: "overview" as const, label: t("v2Balance.tabs.overview") },
    { value: "history" as const, label: t("v2Balance.tabs.history") },
    { value: "analysis" as const, label: t("v2Balance.tabs.analysis") },
    { value: "ai" as const, label: tAi("tab") },
  ];

  const renderKpis = () => {
    if (isError) {
      return (
        <ErrorState framed error={error} title={t("v2Balance.state.loadFailed")} onRetry={() => void refetch()} />
      );
    }
    if (!isLoading && !data) {
      return (
        <EmptyState
          framed
          icon={Scale}
          title={t("v2Balance.state.empty")}
          description={t("v2Balance.state.emptyDescription")}
        />
      );
    }
    const totalValue = compact(total);
    return (
      <div className="flex flex-col gap-2">
        <section
          aria-label={t("v2Balance.kpi.label")}
          className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-md:gap-3"
        >
          {kpis.map((kpi) => {
            const value = compact(kpi.value);
            return (
              <StatCard
                key={kpi.key}
                label={kpi.label}
                icon={kpi.icon}
                loading={isLoading}
                value={value.value}
                unit={value.unit}
                valueTone={kpi.value < 0 ? "danger" : undefined}
                goodWhen={kpi.goodWhen}
                {...trendProps(kpi.label, trendOf(kpi.pick, kpi.live ?? kpi.value))}
              />
            );
          })}
          <StatCard
            // Yorliq qatori butun enga: «Umumiy balans» chapda, «Ijobiy/Salbiy» o'ngda (maket `.el-kpi-top`).
            className="[&>span:first-child>span:first-child]:flex-1"
            label={
              <span className="flex min-w-0 items-center justify-between gap-2">
                <span className="min-w-0">{t("v2Balance.kpi.total")}</span>
                {data ? (
                  <Badge tone={isNegative ? "danger" : "success"} dot className="max-md:hidden">
                    {isNegative ? t("v2Balance.kpi.negative") : t("v2Balance.kpi.positive")}
                  </Badge>
                ) : null}
              </span>
            }
            loading={isLoading}
            value={totalValue.value}
            unit={totalValue.unit}
            valueTone={isNegative ? "danger" : undefined}
            {...trendProps(t("v2Balance.kpi.total"), trendOf((snapshot) => snapshot.currentSituation, total))}
          />
        </section>
        <p className="m-0 flex items-start gap-2 text-xs leading-[18px] text-text-subtle">
          <Info aria-hidden="true" size={16} className="shrink-0" />
          <span>{t(marketsOweUs ? "v2Balance.kpi.formulaMarketsOwe" : "v2Balance.kpi.formula")}</span>
        </p>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        title={t("v2Balance.title")}
        description={t("v2Balance.description")}
        actions={
          <>
            <Button variant="secondary" leftIcon={Download} loading={exporting} onClick={() => void exportExcel()}>
              {t("v2Balance.export")}
            </Button>
            <Button variant="primary" leftIcon={Plus} onClick={() => setEntryOpen(true)}>
              {t("v2Balance.addEntry")}
            </Button>
          </>
        }
      />

      {renderKpis()}

      <Tabs
        items={tabs}
        value={activeTab}
        onValueChange={selectTab}
        ariaLabel={t("v2Balance.tabs.label")}
        idPrefix={TABS_ID}
        controlsPanel
        background="bg"
      />

      <div
        role="tabpanel"
        id={getPanelId(TABS_ID, activeTab)}
        aria-labelledby={getTabId(TABS_ID, activeTab)}
        className="flex min-w-0 flex-col gap-6 max-md:gap-4"
      >
        {activeTab === "overview" ? (
          data ? (
            <>
              <Statistics data={data} updatedAt={dataUpdatedAt || undefined} />
              <SettlementRanks data={data} />
            </>
          ) : isLoading ? (
            <Card divided={false} title={t("v2Balance.composition.title")} aria-busy="true">
              <span className="sr-only">{t("v2Balance.state.loading")}</span>
              <SkeletonLines lines={5} />
            </Card>
          ) : null
        ) : activeTab === "history" ? (
          <HistoryTab generalBalance={data ? total : null} />
        ) : activeTab === "ai" ? (
          <AiCostTab />
        ) : (
          <AnalysisTab
            range={analysisRange}
            onRangeChange={setAnalysisRange}
            preset={analysisPreset}
            onPresetChange={setAnalysisPreset}
          />
        )}
      </div>

      <FinancialEntryModal open={entryOpen} onClose={() => setEntryOpen(false)} />
    </div>
  );
};

export default memo(FinancialBalance);
