// dizayn-v2: manager-branch-dashboard-main
import {
  Banknote,
  CircleCheck,
  CircleX,
  PackagePlus,
  ShieldCheck,
  Trophy,
  Truck,
} from "lucide-react";
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch, useSelector } from "react-redux";
import { canViewBatchesPage } from "../../../app/lib/access";
import type { RootState } from "../../../app/config/store";
import { useDashboard } from "../../../entities/dashboard";
import { DASHBOARD_QUERY_KEY } from "../../../entities/dashboard/lib/queryKeys";
import { hasFailedPart } from "../../../entities/dashboard/lib/partialFailure";
import {
  isDashboardQuickKey,
  periodLabel,
  resolveDashboardPeriod,
  share,
  type DashboardQuickKey,
} from "../../../entities/dashboard/lib/period";
import { readProfileBranchName } from "../../../entities/dashboard/lib/profile";
import {
  buildDashboardDateParams,
  getEffectiveAllTimeRange,
} from "../../../entities/dashboard/lib/allTime";
import { getCurrentBranchId } from "../../../shared/lib/currentBranch";
import { getTodayRange } from "../../../shared/lib/dateRange";
import {
  CURRENCY_LABEL,
  formatMoneyLocalized,
  formatNumberLocalized,
  resolveMoneyLanguage,
} from "../../../shared/lib/formatMoney";
import { removeFilterValue, setMultipleFilters } from "../../../shared/model/filterSlice";
import { Card, EmptyState, ErrorState, StatCard } from "../../../shared/ui/primitives";
import SectionErrorBoundary, { SectionRetryScope } from "../../../shared/ui/SectionErrorBoundary";
import { DashboardPartError } from "../../../widgets/dashboard-part-error/ui/DashboardPartError";
import DashboardHeader from "../../../widgets/dashboard-statistics/ui/DashboardHeader";
import {
  CardRow,
  KpiRow,
  LoadingChartCard,
} from "../../../widgets/dashboard-statistics/ui/DashboardGrid";
import OrderStatusCard from "../../../widgets/dashboard-statistics/ui/OrderStatusCard";
import SuccessRateCard from "../../../widgets/dashboard-statistics/ui/SuccessRateCard";
import { branchRows, toRankItems } from "../../../widgets/dashboard-top-performers/lib/rankItems";
import {
  isLowDataRanking,
  rankingDescription,
} from "../../../widgets/dashboard-top-performers/model/ranking";
import TopRankCard from "../../../widgets/dashboard-top-performers/ui/TopRankCard";
import { adaptBranchDashboard } from "./branchDashboardAdapter";
import { ActivePackagesCard, CouriersCard, MarketsBreakdownCard } from "./BranchCards";

const GOOD_ZONE = 0.7;
/** Bo'lim xato chegaralari (QKCeGZ3N): «Qayta urinish» — filial paneli so'rovi (`analytics/dashboard`) qayta yuboriladi. */
const PAGE_RETRY_KEYS = [DASHBOARD_QUERY_KEY];

/**
 * FILIAL PANELI — menejer (`/branch-dashboard`, maket `manager-branch-dashboard-main`).
 *
 * Saqlanadigan xulq: davr redux'da, sukut — bugun (`getTodayRange`), «Barchasi» — aniq sanalar (`all` emas),
 * `branch_id` so'rovda; ma'lumot `adaptBranchDashboard` (o'zgarmaydi); filial paneli kelmasa yoki
 * `stats_unavailable` yoki `failed_parts: branchDashboard` (VkwhHqvW) — nollar o'rniga `ErrorState`
 * «Statistika vaqtincha mavjud emas» (fix3 C9); `failed_parts: topBranches` — reyting joyida xato kartasi;
 * kartalar `visibility.*` bo'yicha; so'rov xatosi — `loadError` + «Qayta urinish».
 */
const BranchDashboardPage = () => {
  const { t, i18n } = useTranslation("branchDashboard");
  const { t: tDash } = useTranslation("dashboard");
  const language = i18n.language;
  const dispatch = useDispatch();
  const userRole = useSelector((state: RootState) => state.role.role);
  const user = useSelector((state: RootState) => state.user.user);
  const userId = user?.id;
  const branchId = useSelector(getCurrentBranchId);
  const canOpenBatches = useSelector(canViewBatchesPage);
  const storedFromDate = useSelector((state: RootState) => state.filter.dashboardFromDate);
  const storedToDate = useSelector((state: RootState) => state.filter.dashboardToDate);
  const storedPreset = useSelector((state: RootState) => state.filter.dashboardPreset);
  const defaultDateRange = useMemo(() => getTodayRange(), []);
  const [fromDate, setFromDate] = useState(
    typeof storedFromDate === "string" && storedFromDate ? storedFromDate : defaultDateRange.from,
  );
  const [toDate, setToDate] = useState(
    typeof storedToDate === "string" && storedToDate ? storedToDate : defaultDateRange.to,
  );
  // Bosilgan tez tanlov: dushanba «Bu hafta», oyning 1-kuni «Bu oy» oralig'i «Bugun» bilan bir xil.
  const [preset, setPreset] = useState<DashboardQuickKey | null>(
    isDashboardQuickKey(storedPreset) ? storedPreset : null,
  );
  const analyticsScope = `${userRole || "unknown"}:${userId || "unknown"}`;
  const analyticsParams = useMemo(
    // «Barchasi» — `all=true` (tya24blo), `start_day=1970-01-01` emas.
    () => ({ branch_id: branchId || "", ...buildDashboardDateParams(fromDate, toDate) }),
    [branchId, fromDate, toDate],
  );
  const { getDashboard } = useDashboard();
  const { data, isLoading, isFetching, isError, refetch } = getDashboard(
    analyticsParams,
    true,
    analyticsScope,
  );
  const rawBranchDashboard = data?.data?.branchDashboard;
  const failedParts = data?.data?.failedParts;
  // fix3 C9 (CODE-23): filial raqamlari olinmadi — nollar haqiqiy emas, ko'rsatilmaydi.
  const isStatsUnavailable =
    Boolean(data) &&
    (!rawBranchDashboard ||
      rawBranchDashboard.stats_unavailable === true ||
      // VkwhHqvW: backend `failed_parts: ['branchDashboard']` — filial raqamlari olinmadi.
      hasFailedPart(failedParts, "branchDashboard"));
  const dashboard = adaptBranchDashboard(
    rawBranchDashboard,
    userRole || "OPERATOR",
    undefined,
    false,
  );

  const applyRange = useCallback(
    (range: { from: string; to: string }, nextPreset: DashboardQuickKey | null = null) => {
      setFromDate(range.from);
      setToDate(range.to);
      setPreset(nextPreset);
      dispatch(
        setMultipleFilters({
          dashboardFromDate: range.from,
          dashboardToDate: range.to,
          dashboardPreset: nextPreset,
        }),
      );
    },
    [dispatch],
  );
  const clearRange = useCallback(() => {
    setFromDate(defaultDateRange.from);
    setToDate(defaultDateRange.to);
    dispatch(removeFilterValue("dashboardFromDate"));
    dispatch(removeFilterValue("dashboardToDate"));
    dispatch(removeFilterValue("dashboardPreset"));
    setPreset(null);
  }, [defaultDateRange.from, defaultDateRange.to, dispatch]);

  const period = resolveDashboardPeriod(fromDate, toDate, preset);
  const periodText = periodLabel(tDash, period);
  const branchName = readProfileBranchName(user) ?? t("branchFallback");
  const count = (value: number) => formatNumberLocalized(value, { language });
  const summary = dashboard.orderSummary;
  // 8Bn5CEjh: sof tushum (narx − filial tarifi) va 24 soatda tasdiqlangani, HAMMA VAQT bo'yicha — backend
  // `visibility.amounts` (menejer, SA/admin) bersa.
  const amounts =
    rawBranchDashboard?.visibility?.amounts === true
      ? (rawBranchDashboard.cards?.amounts ?? null)
      : null;
  const money = (value: number) => formatMoneyLocalized(value, { language, withCurrency: false });
  const moneyUnit = CURRENCY_LABEL[resolveMoneyLanguage(language)];
  const rate = share(summary.delivered, summary.total);
  const needed = Math.ceil(GOOD_ZONE * summary.total) - summary.delivered;

  const description = (
    <>
      <span>{t("v2.subtitle", { branch: branchName })}</span>{" "}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold text-success-fg">
        <span aria-hidden="true" className="size-2 rounded-full bg-success" />
        {isLoading ? t("loading") : t("liveData")}
      </span>
    </>
  );

  const header = (
    <SectionErrorBoundary>
      <DashboardHeader
        description={description}
        fromDate={fromDate}
        toDate={toDate}
        effectiveRange={getEffectiveAllTimeRange(fromDate, toDate, data?.data?.appliedRange)}
        onChange={applyRange}
        preset={preset}
        onClear={clearRange}
        showYear={false}
        clearable={!(fromDate === defaultDateRange.from && toDate === defaultDateRange.to)}
      />
    </SectionErrorBoundary>
  );

  if (isError) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        {header}
        <Card>
          <ErrorState description={t("loadError")} onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  // «Top filiallar»: top 5 + o'z filiali 6-qator (top 5 da bo'lmasa).
  const rows = branchRows(data?.data?.topBranches);
  const ownIndex = branchId ? rows.findIndex((row) => row.id === String(branchId)) : -1;
  const selfBadge = { label: t("v2.top.yourBranch"), tone: "neutral" as const, outline: true };
  const items = toRankItems(rows.slice(0, 5), { t: tDash, language, selfId: branchId, selfBadge });
  const pinned =
    ownIndex >= 5
      ? toRankItems([rows[ownIndex]], {
          t: tDash,
          language,
          selfId: branchId,
          selfBadge,
          startRank: ownIndex + 1,
        })[0]
      : undefined;
  const meta = data?.data?.topBranchesMeta;

  const visibility = dashboard.visibility;
  const showOrders = visibility.orders;
  const showSide = visibility.packages || visibility.couriers;
  const rankingClassName = !isStatsUnavailable && visibility.markets ? undefined : "lg:col-span-3";

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      {header}

      {isStatsUnavailable ? (
        <Card>
          <ErrorState description={t("statsUnavailable")} onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <CardRow>
          <LoadingChartCard title={tDash("v2Dashboard.success.title")} />
          <LoadingChartCard title={tDash("v2Dashboard.status.title")} />
        </CardRow>
      ) : (
        <CardRow>
          {showOrders ? (
            <SuccessRateCard
              rate={rate}
              sold={summary.delivered}
              cancelled={summary.returned}
              description={tDash("v2Dashboard.success.subScoped", {
                period: periodText,
                scope: branchName,
              })}
              gaugeLabel={tDash("v2Dashboard.success.gaugeTotal")}
              showThreshold={false}
              note={
                summary.total > 0 && needed > 0
                  ? t("v2.success.needed", { count: needed })
                  : undefined
              }
            />
          ) : null}
          {showOrders ? (
            <OrderStatusCard
              total={summary.total}
              description={t("v2.status.sub", { period: periodText })}
              centerLabel={t("totalOrdersCount")}
              listHref="/orders"
              note={t("v2.status.note", { count: count(summary.total) })}
              segments={[
                {
                  key: "new",
                  label: t("new"),
                  value: summary.new,
                  tone: "info",
                  icon: PackagePlus,
                },
                {
                  key: "road",
                  label: t("onTheRoad"),
                  value: summary.onTheRoad,
                  tone: "warning",
                  icon: Truck,
                },
                {
                  key: "sold",
                  label: t("delivered"),
                  value: summary.delivered,
                  tone: "success",
                  icon: CircleCheck,
                },
                {
                  key: "cancelled",
                  label: t("returned"),
                  value: summary.returned,
                  tone: "danger",
                  icon: CircleX,
                },
              ]}
            />
          ) : null}
          {showSide ? (
            // Ustundagi har karta o'z chegarasida: «Faol paketlar» yiqilsa «Kuryerlar» joyida qoladi (QKCeGZ3N).
            <div className="flex min-w-0 flex-col gap-4 max-md:gap-3">
              {visibility.packages ? (
                <SectionErrorBoundary>
                  <ActivePackagesCard
                    packages={dashboard.packages}
                    canOpenBatches={canOpenBatches}
                  />
                </SectionErrorBoundary>
              ) : null}
              {visibility.couriers ? (
                <SectionErrorBoundary>
                  <CouriersCard couriers={dashboard.couriers} />
                </SectionErrorBoundary>
              ) : null}
            </div>
          ) : null}
        </CardRow>
      )}

      {!isStatsUnavailable && !isLoading && showOrders && amounts ? (
        <KpiRow count={2} label={t("v2.amounts.label")}>
          <div data-testid="branch-amounts-grid" className="contents">
            <StatCard
              data-testid="branch-amount-sold-net"
              label={t("v2.amounts.soldNet")}
              icon={Banknote}
              value={money(amounts.soldNet)}
              unit={moneyUnit}
              hint={t("v2.amounts.soldNetHint", { count: count(amounts.soldCount) })}
            />
            <StatCard
              data-testid="branch-amount-confirmed"
              label={t("v2.amounts.confirmed")}
              icon={ShieldCheck}
              value={money(amounts.confirmed)}
              unit={moneyUnit}
              hint={t("v2.amounts.confirmedHint", { hours: amounts.confirmHours })}
            />
          </div>
        </KpiRow>
      ) : null}

      {!isLoading ? (
        <div className="grid gap-4 lg:grid-cols-3 max-md:gap-3">
          {!isStatsUnavailable && visibility.markets ? (
            <SectionErrorBoundary className="lg:col-span-2">
              <MarketsBreakdownCard markets={dashboard.markets} className="lg:col-span-2" />
            </SectionErrorBoundary>
          ) : null}
          <SectionErrorBoundary className={rankingClassName}>
            {hasFailedPart(failedParts, "topBranches") ? (
              <DashboardPartError
                data-testid="ranking-branches"
                className={rankingClassName}
                title={tDash("v2Dashboard.top.branches")}
                onRetry={() => void refetch()}
                retrying={isFetching}
              />
            ) : (
              <TopRankCard
                data-testid="ranking-branches"
                className={rankingClassName}
                title={tDash("v2Dashboard.top.branches")}
                description={rankingDescription(t("v2.top.sub"), meta, (count) =>
                  tDash("v2Dashboard.top.periodLastDays", { count }),
                )}
                items={items}
                pinned={pinned}
                pinnedLabel={t("v2.top.ownRankAria")}
                expandable
                // Bo'sh — ixcham holat (9zbSDkUI): «Bu davrda reyting uchun buyurtma yo'q».
                empty={
                  <EmptyState
                    size="inline"
                    icon={Trophy}
                    title={tDash("v2Dashboard.top.emptyPeriod")}
                  />
                }
                note={
                  items.length > 0 && (isLowDataRanking(rows.slice(0, 5), meta) || items.length < 5)
                    ? tDash("v2Dashboard.top.limited")
                    : undefined
                }
              />
            )}
          </SectionErrorBoundary>
        </div>
      ) : null}
    </div>
  );
};

/** Sahifa sukuti: `queryKeys` siz bo'lim chegaralari (kartalar to'ri ham) — filial paneli so'rovi (QKCeGZ3N). */
const BranchDashboard = () => (
  <SectionRetryScope queryKeys={PAGE_RETRY_KEYS}>
    <BranchDashboardPage />
  </SectionRetryScope>
);

export default memo(BranchDashboard);
