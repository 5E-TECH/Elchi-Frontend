// dizayn-v2: market-dashboard-home, market-dashboard-extra-cost-approvals
import {
  Banknote,
  CircleCheck,
  CircleX,
  PackageOpen,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Unlink,
  UsersRound,
  Wallet,
} from "lucide-react";
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import type { RootState } from "../../app/config/store";
import { fetchMyProfile } from "../../auth/authService";
import { canCreateOrders, canViewOrders } from "../../app/lib/access";
import { useDashboard, type MarketSaleAmounts } from "../../entities/dashboard";
import { DASHBOARD_QUERY_KEY } from "../../entities/dashboard/lib/queryKeys";
import { hasFailedPart } from "../../entities/dashboard/lib/partialFailure";
import {
  comparisonHint,
  percentChange,
  periodHeadline,
  periodLabel,
  previousLabel,
  previousPeriodRange,
  resolveDashboardPeriod,
  share,
  isDashboardQuickKey,
  type DashboardQuickKey,
} from "../../entities/dashboard/lib/period";
import { inProgressCount, readProfileName } from "../../entities/dashboard/lib/profile";
import {
  buildDashboardDateParams,
  getEffectiveAllTimeRange,
} from "../../entities/dashboard/lib/allTime";
import { EXTRA_COST_APPROVALS_QUERY_KEY } from "../../entities/orders/queryKeys";
import { DEFAULT_SETTINGS, useSettings } from "../../entities/settings";
import { getAllTimeRange } from "../../shared/lib/dateRange";
import {
  CURRENCY_LABEL,
  formatMoneyLocalized,
  formatNumberLocalized,
  formatPercentLocalized,
  resolveMoneyLanguage,
} from "../../shared/lib/formatMoney";
import { removeFilterValue, setMultipleFilters } from "../../shared/model/filterSlice";
import { ChartLegend } from "../../shared/ui/charts";
import SectionErrorBoundary, { SectionRetryScope } from "../../shared/ui/SectionErrorBoundary";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  StatCard,
} from "../../shared/ui/primitives";
import { DashboardPartError } from "../../widgets/dashboard-part-error/ui/DashboardPartError";
import DashboardHeader from "../../widgets/dashboard-statistics/ui/DashboardHeader";
import {
  CardRow,
  KpiRow,
  LoadingChartCard,
} from "../../widgets/dashboard-statistics/ui/DashboardGrid";
import OrderStatusCard from "../../widgets/dashboard-statistics/ui/OrderStatusCard";
import SuccessRateCard from "../../widgets/dashboard-statistics/ui/SuccessRateCard";
import {
  marketRows,
  operatorRows,
  sortByRate,
  toRankItems,
  type PerformerRow,
} from "../../widgets/dashboard-top-performers/lib/rankItems";
import { isLowDataRanking } from "../../widgets/dashboard-top-performers/model/ranking";
import TopRankCard from "../../widgets/dashboard-top-performers/ui/TopRankCard";
import { ExtraCostApprovals } from "./ui/ExtraCostApprovals";
import { AutoApprovedExtraCosts } from "./ui/AutoApprovedExtraCosts";
import MarketSalesCard from "./ui/MarketSalesCard";
import QuickActions from "./ui/QuickActions";

/**
 * Bo'lim xato chegaralari (QKCeGZ3N): har widget o'z chegarasida. «Qayta urinish» — to'rlar, sarlavha, «Marketlar
 * bo'yicha sotuv foizi» va tezkor amallar — `analytics/dashboard`; qo'shimcha xarajat kartalari — o'z so'rovlari.
 */
const PAGE_RETRY_KEYS = [DASHBOARD_QUERY_KEY];
const EXTRA_COST_RETRY_KEYS = [EXTRA_COST_APPROVALS_QUERY_KEY];

/**
 * «Jarayondagi buyurtmalar» (2026-12-10, Dilshod: «umumiy summada 2 xil summa — bittasida pochta puli ayrilgani,
 * ikkinchisida ayrilmagani»). `StatCard` bilan bir xil ko'rinish (sarlavha, ikonka, izoh), qiymat o'rnida yonma-yon
 * ikki quti; tor ekranda ustma-ust.
 */
/** «48 soat» yoki filiallar turlicha bo'lsa «24–72 soat» (min/max yo'q eski javob — `confirmHours`). */
const readConfirmHours = (amounts: Partial<MarketSaleAmounts> | undefined) => {
  const hours = amounts?.confirmHours ?? 48;
  return { min: amounts?.confirmHoursMin ?? hours, max: amounts?.confirmHoursMax ?? hours };
};

const InProcessAmountCard = ({
  label,
  values,
  unit,
  hint,
}: {
  label: string;
  values: Array<{ key: string; value: string; caption: string }>;
  unit: string;
  hint: string;
}) => (
  <div
    data-testid="market-amount-in-process"
    // 2 summa yonma-yon sig'ishi uchun: < 1024 (2 ustunli to'r) — butun qator; karta 18rem dan tor bo'lsa
    // (masalan 1024–1200 px desktop) — summalar ustma-ust (375 px da kesilib qolgan edi, e2e 2026-12-10).
    className="@container flex min-w-0 flex-col gap-1.5 rounded-[14px] border border-border bg-surface px-5 py-4 text-text max-lg:col-span-2 max-md:gap-1 max-md:px-4 max-md:py-3.5"
  >
    <span className="flex min-h-9 items-center justify-between gap-2 max-md:min-h-0">
      <span className="min-w-0 text-[13px] font-semibold text-text-muted">{label}</span>
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-sunken text-text-muted max-md:hidden">
        <PackageOpen size={18} aria-hidden="true" />
      </span>
    </span>
    <span className="grid grid-cols-1 gap-2 @2xs:grid-cols-2">
      {values.map((item) => (
        <span
          key={item.key}
          data-testid={`market-amount-in-process-${item.key}`}
          className="flex min-w-0 flex-col rounded-[10px] bg-sunken px-3 py-2"
        >
          <span data-stat-value="" className="whitespace-nowrap text-lg font-bold leading-7 proportional-nums">
            {item.value}
            <span className="sr-only"> {unit}</span>
          </span>
          <span className="text-xs leading-[18px] text-text-muted">{item.caption}</span>
        </span>
      ))}
    </span>
    <span className="text-xs leading-[18px] text-text-muted">{hint}</span>
  </div>
);

/**
 * BOSH SAHIFA — market (maketlar `market-dashboard-home`, `market-dashboard-extra-cost-approvals`).
 *
 * Saqlanadigan xulq: faqat market uchun ruxsat etilgan `analytics/dashboard` (start/end, «Barchasi» ham
 * aniq sanalar bilan), `myStat` → `orders` zaxiralari, `add_order` ruxsati, qo'shimcha xarajat tasdiqlari
 * (`ExtraCostApprovals`: tasdiq oynasi, rad etish sababi, «allaqachon hal qilingan», `market_operator` faqat
 * ko'radi), sozlamadagi vidjetlar (`topPerformers` — «Top operatorlar», `performanceChart` — «Marketlar
 * bo'yicha sotuv foizi»). «Reytingdagi o'rningiz» va «Buyurtmalar dinamikasi» — «Taklif», chizilmaydi.
 * Qisman nosozlik (VkwhHqvW): `myStat`/`orders` olinmasa — KPI va grafiklar o'rnida xato; `topOperators` —
 * «Top operatorlar» joyida; `topMarkets` yoki `markets` — «Marketlar bo'yicha sotuv foizi» joyida xato kartasi.
 *
 * `variant="operator"` — MARKET OPERATORI bosh sahifasi (MO-2; maket yo'q — eng yaqini `market-dashboard-home`).
 * `analytics/dashboard` operatorga ochiq (backend operatorni o'z marketiga cheklaydi). Farqlar:
 *   - qo'shimcha xarajat tasdiqlari — FAQAT O'QISH (6QLF7nst / N14, MO-8): `GET orders/extra-cost-approvals` operatorga
 *     ochildi (o'z marketi so'rovlari), `approve`/`reject` — 403. `ExtraCostApprovals` rol bo'yicha tugmalarsiz,
 *     sarlavhada «Faqat market egasi qaror qiladi». «Avtomatik tasdiqlangan xarajatlar» (market e'tirozi uchun) — yo'q;
 *   - sarlavha izohida market nomi yo'q (profil faqat `market_id` beradi — N13), o'rnida davr;
 *   - «Marketlar bo'yicha sotuv foizi» da o'z qatori — `market_id` (operatorning o'z id'si emas);
 *   - profilda `market_id` yo'q (operator hali marketga biriktirilmagan) — `analytics/dashboard` so'ralmaydi (backend
 *     operatorning o'z id'si bilan bo'sh statistika qaytaradi — nol KPI chalg'itadi); o'rnida MH-1
 *     `products-unassigned` kabi `EmptyState` + «Qayta tekshirish» (profil qayta o'qiladi);
 *   - buyurtmalar havolalari («Buyurtmalarni ko'rish» → `/orders`, holat kartasidagi ro'yxat) faqat `canViewOrders`,
 *     «Buyurtma yaratish» faqat `canCreateOrders` bo'lsa — ikkalasi MO-3 da ochiladi (shungacha 403 ga olib bormaydi).
 */
const MarketDashboardPage = ({ variant = "market" }: { variant?: "market" | "operator" }) => {
  const { t, i18n } = useTranslation("dashboard");
  const language = i18n.language;
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const storedFromDate = useSelector((state: RootState) => state.filter.dashboardFromDate);
  const storedToDate = useSelector((state: RootState) => state.filter.dashboardToDate);
  const storedPreset = useSelector((state: RootState) => state.filter.dashboardPreset);
  const user = useSelector((state: RootState) => state.user.user);
  const role = useSelector((state: RootState) => state.role.role);
  const roleId = useSelector((state: RootState) => state.role.id);
  const isOperator = variant === "operator";
  // Operator marketga biriktirilmagan: profil yuklangan, lekin `market_id` yo'q.
  const unassigned = isOperator && user != null && user.market_id == null;
  const [recheckingProfile, setRecheckingProfile] = useState(false);
  const ordersOpen = useSelector(canViewOrders);
  const createOpen = useSelector(canCreateOrders);

  const [fromDate, setFromDate] = useState(
    typeof storedFromDate === "string" ? storedFromDate : "",
  );
  const [toDate, setToDate] = useState(typeof storedToDate === "string" ? storedToDate : "");
  // Bosilgan tez tanlov: dushanba «Bu hafta», oyning 1-kuni «Bu oy» oralig'i «Bugun» bilan bir xil.
  const [preset, setPreset] = useState<DashboardQuickKey | null>(
    isDashboardQuickKey(storedPreset) ? storedPreset : null,
  );
  const { data: settingsData } = useSettings();
  const widgets = (settingsData ?? DEFAULT_SETTINGS).dashboard.widgets;

  const isAllTime = (() => {
    const all = getAllTimeRange();
    return fromDate === all.from && toDate === all.to;
  })();
  const period = resolveDashboardPeriod(fromDate, toDate, preset);
  const analyticsScope = useMemo(
    () => `${role ?? "unknown"}:${user?.id ?? "unknown"}`,
    [role, user?.id],
  );
  // «Barchasi» — `all=true` (tya24blo), `start_day=1970-01-01` emas.
  const analyticsParams = useMemo(
    () => buildDashboardDateParams(fromDate, toDate),
    [fromDate, toDate],
  );

  const { getDashboard } = useDashboard();

  const {
    data,
    isLoading,
    isFetching: dashboardFetching,
    isError: dashboardError,
    refetch: refetchDashboard,
  } = getDashboard(analyticsParams, !unassigned, analyticsScope);
  // Oldingi teng davr (ega savoli 1 sukuti) — joriy javob kelgach, «Barchasi»da yo'q.
  const prevRange = useMemo(
    () => previousPeriodRange(resolveDashboardPeriod(fromDate, toDate, preset)),
    [fromDate, preset, toDate],
  );
  const previousParams = useMemo(
    () => (prevRange ? { start_day: prevRange.from, end_day: prevRange.to } : analyticsParams),
    [analyticsParams, prevRange],
  );
  const { data: previousData } = getDashboard(
    previousParams,
    !unassigned && Boolean(prevRange) && Boolean(data),
    analyticsScope,
  );

  // Qisman nosozlik (VkwhHqvW): olinmagan bo'lak 0 lar bilan emas, joyida xato holati bilan chiziladi.
  const failedParts = data?.data?.failedParts;
  const statsFailed = hasFailedPart(failedParts, "orders", "myStat");
  const operatorsFailed = hasFailedPart(failedParts, "topOperators");
  // «Marketlar bo'yicha sotuv foizi» = reyting (`topMarkets`) + o'z qatori (`markets`) — biri olinmasa ham chala.
  const salesRankingFailed = hasFailedPart(failedParts, "topMarkets");
  const salesFailed = salesRankingFailed || hasFailedPart(failedParts, "markets");
  const retryDashboard = () => void refetchDashboard();

  const orders = data?.data?.orders;
  const myStat = data?.data?.myStat;
  const accepted = myStat?.totalOrders ?? orders?.acceptedCount ?? 0;
  const sold = myStat?.soldOrders ?? orders?.soldAndPaid ?? 0;
  const cancelled = myStat?.canceledOrders ?? orders?.cancelled ?? 0;
  const profit = myStat?.profit ?? orders?.profit ?? 0;
  const inProgress =
    myStat?.inProgress ?? orders?.inProgress ?? inProgressCount(accepted, sold, cancelled);
  const successRate = myStat?.successRate ?? share(sold, accepted);
  // 8Bn5CEjh: summalar faqat market bosh sahifasida; backend bermasa (operator, eski javob) — qator chizilmaydi.
  const amounts = isOperator ? undefined : myStat?.amounts;
  // 2026-12-11: market toggle'i o'chiq bo'lsa «Tasdiqlangan» yo'q (maydonsiz javob — yoqiq); muddat — sotgan filialniki.
  const confirmShown = (amounts as { confirmEnabled?: boolean } | undefined)?.confirmEnabled !== false;
  const confirmHours = readConfirmHours(amounts);

  // Oldingi davr bo'lagi olinmagan bo'lsa — 0 bilan solishtirilmaydi.
  const prevFailed = hasFailedPart(previousData?.data?.failedParts, "orders", "myStat");
  const prevStat = prevRange && !prevFailed ? previousData?.data?.myStat : undefined;
  const prevOrders = prevRange && !prevFailed ? previousData?.data?.orders : undefined;
  const prevAccepted = prevStat?.totalOrders ?? prevOrders?.acceptedCount;
  const prevSold = prevStat?.soldOrders ?? prevOrders?.soldAndPaid;
  const prevCancelled = prevStat?.canceledOrders ?? prevOrders?.cancelled;
  const prevProfit = prevStat?.profit ?? prevOrders?.profit;
  const hasPrevious = previousData != null && prevRange != null && !prevFailed;
  const prevRate =
    hasPrevious && (prevAccepted ?? 0) > 0
      ? (prevStat?.successRate ?? share(prevSold ?? 0, prevAccepted ?? 0))
      : null;

  const canAddOrder = isOperator
    ? createOpen
    : Boolean((user as Record<string, unknown> | null)?.add_order);
  // Operator: o'z marketi qatori — profildagi `market_id` (bo'lmasa belgilanmaydi).
  const selfId = isOperator
    ? user?.market_id != null
      ? String(user.market_id)
      : undefined
    : (user?.id ?? roleId);
  // Operator profilida `name` — operatorning o'z ismi, market nomi emas.
  const marketName = isOperator ? null : readProfileName(user);
  const periodText = periodLabel(t, period);
  const hint = comparisonHint(t, period);
  /** KPI delta va izohi («kechaga nisbatan»): delta bo'lmasa (oldingi davr yo'q, asos 0) — izoh ham yo'q. */
  const deltaProps = (value: number | null) => ({
    delta: value,
    hint: value != null ? hint : undefined,
  });
  const count = (value: number) => formatNumberLocalized(value, { language });
  const money = (value: number) => formatMoneyLocalized(value, { language, withCurrency: false });
  const moneyUnit = CURRENCY_LABEL[resolveMoneyLanguage(language)];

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
    setFromDate("");
    setToDate("");
    dispatch(removeFilterValue("dashboardFromDate"));
    dispatch(removeFilterValue("dashboardToDate"));
    dispatch(removeFilterValue("dashboardPreset"));
    setPreset(null);
  }, [dispatch]);

  const delta = (current: number, previous: number | undefined) =>
    hasPrevious ? percentChange(current, previous) : null;

  // «Marketlar bo'yicha sotuv foizi»: reyting (`topMarkets`) + o'z qatori (`markets` — RBAC-02, faqat o'zi).
  // O'z qatori har doim ko'rinadi (≥ 30 buyurtma chegarasidan o'tmagan bo'lsa ham) — hozirgi `chartMarkets` xulqi.
  const salesRows: PerformerRow[] = (() => {
    const top = marketRows(data?.data?.topMarkets);
    const own = marketRows(data?.data?.markets);
    const merged = [...top];
    for (const row of own) if (!merged.some((item) => item.id === row.id)) merged.push(row);
    return sortByRate(merged);
  })();

  const operators = operatorRows(data?.data?.topOperators);
  // «Top operatorlar» o'rtacha belgisi — MARKET foizi. Operator sahifasida KPI va grafiklar (`myStat`) endi faqat
  // o'z buyurtmalari (ega 2026-11-11, BE `analytics/dashboard`), shuning uchun market foizi — o'z marketi qatoridan
  // (`markets`); qator bo'lmasa belgi va izoh chiqmaydi (operator foizini «market o'rtachasi» deb ko'rsatmaymiz).
  const marketRate = isOperator
    ? (salesRows.find((row) => row.id === selfId)?.rate ?? null)
    : successRate;
  const ordersListHref =
    isOperator && !ordersOpen
      ? undefined
      : isAllTime
        ? "/orders"
        : `/orders?startDay=${period.range.from}&endDay=${period.range.to}`;

  const createOrderButton = canAddOrder ? (
    <Button leftIcon={Plus} onClick={() => navigate("/new-orders/create")}>
      {t("v2Market.createOrder")}
    </Button>
  ) : undefined;

  const recheckProfile = () => {
    setRecheckingProfile(true);
    // Muvaffaqiyatda profil store'ga yoziladi (`market_id` kelsa sahifa o'zi ochiladi); xato — jim, tugma qaytadi.
    void fetchMyProfile()
      .catch(() => undefined)
      .finally(() => setRecheckingProfile(false));
  };

  if (unassigned) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader
          title={t("v2Dashboard.header.title")}
          description={t("v2Market.operatorUnassigned.subtitle")}
        />
        <Card as="section" padding="none" data-testid="operator-unassigned">
          <EmptyState
            icon={Unlink}
            title={t("v2Market.operatorUnassigned.title")}
            description={t("v2Market.operatorUnassigned.description")}
            action={
              <Button
                variant="secondary"
                leftIcon={RefreshCw}
                loading={recheckingProfile}
                loadingText={t("v2Market.operatorUnassigned.checking")}
                onClick={recheckProfile}
              >
                {t("v2Market.operatorUnassigned.retry")}
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <SectionErrorBoundary>
        <DashboardHeader
          description={
            marketName
              ? t("v2Market.headerSub", { name: marketName })
              : isOperator
                ? t("v2Market.operatorScope", { period: periodHeadline(t, period) })
                : periodHeadline(t, period)
          }
          fromDate={fromDate}
          toDate={toDate}
          effectiveRange={getEffectiveAllTimeRange(fromDate, toDate, data?.data?.appliedRange)}
          onChange={applyRange}
          preset={preset}
          onClear={clearRange}
          primaryAction={createOrderButton}
        />
      </SectionErrorBoundary>

      <SectionErrorBoundary queryKeys={EXTRA_COST_RETRY_KEYS}>
        <ExtraCostApprovals />
      </SectionErrorBoundary>
      {isOperator ? null : (
        <SectionErrorBoundary queryKeys={EXTRA_COST_RETRY_KEYS}>
          <AutoApprovedExtraCosts />
        </SectionErrorBoundary>
      )}

      {dashboardError || statsFailed ? (
        <Card>
          <ErrorState
            description={t("load_error")}
            onRetry={retryDashboard}
            retrying={dashboardFetching}
          />
        </Card>
      ) : (
        <KpiRow count={4} label={t("v2Dashboard.kpi.label")}>
          <div data-testid="market-stats-grid" className="contents">
            <StatCard
              label={t("cards.total_orders")}
              icon={ShoppingBag}
              loading={isLoading}
              value={count(accepted)}
              unit={t("unit.orders")}
              {...deltaProps(delta(accepted, prevAccepted))}
              goodWhen="none"
            />
            <StatCard
              label={t("cards.sold")}
              icon={CircleCheck}
              loading={isLoading}
              value={count(sold)}
              unit={t("unit.orders")}
              {...deltaProps(delta(sold, prevSold))}
            />
            <StatCard
              label={t("cards.cancelled")}
              icon={CircleX}
              loading={isLoading}
              value={count(cancelled)}
              unit={t("unit.orders")}
              {...deltaProps(delta(cancelled, prevCancelled))}
              goodWhen="down"
            />
            <StatCard
              label={t("cards.profit")}
              icon={Wallet}
              loading={isLoading}
              value={money(profit)}
              unit={moneyUnit}
              valueTone={profit < 0 ? "danger" : undefined}
              {...deltaProps(delta(profit, prevProfit))}
            />
          </div>
        </KpiRow>
      )}

      {/* 8Bn5CEjh: market summalari — HAMMA VAQT bo'yicha (yuqoridagi davr ularga ta'sir qilmaydi). */}
      {!dashboardError && !statsFailed && !isLoading && amounts ? (
        <KpiRow count={confirmShown ? 3 : 2} label={t("v2Market.amounts.label")}>
          <div data-testid="market-amounts-grid" className="contents">
            {/* 2026-12-10 (Dilshod): «Jarayondagi» — bitta kartada 2 summa: pochta puli bilan va ayrilgan. */}
            <InProcessAmountCard
              label={t("v2Market.amounts.inProcess")}
              values={[
                { key: "gross", value: money(amounts.inProcess), caption: t("v2Market.amounts.inProcessGross") },
                {
                  key: "net",
                  value: amounts.inProcessNet == null ? "—" : money(amounts.inProcessNet),
                  caption: t("v2Market.amounts.inProcessNet"),
                },
              ]}
              unit={moneyUnit}
              hint={t("v2Market.amounts.inProcessHint", { count: count(amounts.inProcessCount) })}
            />
            <StatCard
              data-testid="market-amount-sold-net"
              label={t("v2Market.amounts.soldNet")}
              icon={Banknote}
              value={money(amounts.soldNet)}
              unit={moneyUnit}
              hint={t("v2Market.amounts.soldNetHint", { count: count(amounts.soldCount) })}
              // «Tasdiqlangan» yashirilsa (< 1024 px, 2 ustunli to'r) — bo'sh yarim qator qolmasin.
              className={confirmShown ? undefined : "max-lg:col-span-2"}
            />
            {/* 2026-12-11: market toggle'i o'chiq — «Tasdiqlangan» kartasi yo'q (ega javobi 1A). */}
            {confirmShown ? (
              <StatCard
                data-testid="market-amount-confirmed"
                label={t("v2Market.amounts.confirmed")}
                icon={ShieldCheck}
                value={money(amounts.confirmed)}
                unit={moneyUnit}
                hint={
                  confirmHours.min === confirmHours.max
                    ? t("v2Market.amounts.confirmedHint", { hours: confirmHours.max })
                    : t("v2Market.amounts.confirmedHintRange", confirmHours)
                }
              />
            ) : null}
          </div>
        </KpiRow>
      ) : null}

      {!dashboardError ? (
        <CardRow>
          {statsFailed ? null : isLoading ? (
            <>
              <LoadingChartCard title={t("v2Dashboard.success.title")} />
              <LoadingChartCard title={t("v2Dashboard.status.title")} />
            </>
          ) : (
            <>
              <SuccessRateCard
                rate={successRate}
                sold={sold}
                cancelled={cancelled}
                description={t("v2Dashboard.success.subTotal", { period: periodText })}
                gaugeLabel={t("v2Dashboard.success.gaugeTotal")}
                previous={
                  prevRate != null ? { rate: prevRate, label: previousLabel(t, period) } : null
                }
              />
              <OrderStatusCard
                total={accepted}
                description={t("v2Market.statusSub", {
                  period: periodText,
                  count: count(accepted),
                })}
                centerLabel={t("v2Market.statusCenter")}
                listHref={ordersListHref}
                note={t("v2Dashboard.status.inProgressNote")}
                segments={[
                  {
                    key: "sold",
                    label: t("v2Dashboard.status.sold"),
                    value: sold,
                    tone: "success",
                    icon: CircleCheck,
                  },
                  {
                    key: "progress",
                    label: t("v2Dashboard.status.inProgress"),
                    value: inProgress,
                    tone: "warning",
                    icon: Truck,
                  },
                  {
                    key: "cancelled",
                    label: t("v2Dashboard.status.cancelled"),
                    value: cancelled,
                    tone: "danger",
                    icon: CircleX,
                  },
                ]}
              />
            </>
          )}
          {/* «Top operatorlar» — bo'sh bo'lsa karta yo'q (bo'sh joy qoldirilmaydi); olinmasa — xato kartasi. */}
          {widgets.topPerformers && !isLoading && operatorsFailed ? (
            <DashboardPartError
              data-testid="operators-ranking-failed"
              title={t("v2Dashboard.top.operators")}
              onRetry={retryDashboard}
              retrying={dashboardFetching}
            />
          ) : null}
          {widgets.topPerformers && !isLoading && !operatorsFailed && operators.length > 0 ? (
            <TopRankCard
              data-testid="operators-ranking"
              title={t("v2Dashboard.top.operators")}
              description={t("v2Dashboard.top.sub")}
              items={toRankItems(
                operators,
                isOperator
                  ? // Operator: o'z qatori ajralib turadi («Siz»), boshqalar — hamkasblari.
                    {
                      t,
                      language,
                      selfId: user?.id,
                      selfBadge: { label: t("v2Dashboard.top.you"), tone: "info" },
                    }
                  : { t, language },
              )}
              expandable
              meterTarget={marketRate ?? undefined}
              empty={
                <EmptyState
                  size="chart"
                  icon={UsersRound}
                  title={t("v2Dashboard.top.emptyTitle")}
                />
              }
              footer={
                <ChartLegend
                  items={[
                    {
                      key: "rate",
                      tone: "action",
                      keyClassName: "bg-chart-1",
                      label: t("v2Market.operatorRate"),
                    },
                    ...(marketRate != null
                      ? [
                          {
                            key: "avg",
                            tone: "neutral" as const,
                            shape: "target" as const,
                            label: t("v2Market.marketAverage", {
                              name: marketName ?? t("v2Market.yourMarket"),
                              rate: formatPercentLocalized(marketRate, { language }),
                            }),
                          },
                        ]
                      : []),
                  ]}
                />
              }
              note={
                operators.length < 5 || isLowDataRanking(operators, null)
                  ? t("v2Dashboard.top.limited")
                  : undefined
              }
            />
          ) : null}
        </CardRow>
      ) : null}

      <SectionErrorBoundary>
        {widgets.performanceChart && !dashboardError && !isLoading && salesFailed ? (
          <DashboardPartError
            data-testid={
              salesRankingFailed ? "market-ranking-failed" : "performance-markets-failed"
            }
            title={t("v2Market.sales.title")}
            onRetry={retryDashboard}
            retrying={dashboardFetching}
          />
        ) : null}
        {widgets.performanceChart && !dashboardError && !isLoading && !salesFailed ? (
          <MarketSalesCard rows={salesRows} selfId={selfId} />
        ) : null}
      </SectionErrorBoundary>

      {!dashboardError && !isLoading ? (
        <SectionErrorBoundary>
          <QuickActions
            canAddOrder={canAddOrder}
            orders={isOperator ? (ordersOpen ? "list" : null) : "intake"}
            createMode={isOperator ? "ai" : "any"}
          />
        </SectionErrorBoundary>
      ) : null}
    </div>
  );
};

/** Sahifa sukuti: `queryKeys` siz bo'lim chegaralari (KPI va kartalar to'rlari ham) — `analytics/dashboard` (QKCeGZ3N). */
const MarketDashboard = (props: { variant?: "market" | "operator" }) => (
  <SectionRetryScope queryKeys={PAGE_RETRY_KEYS}>
    <MarketDashboardPage {...props} />
  </SectionRetryScope>
);

export default memo(MarketDashboard);
