import { useQuery } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { readPartialFailure } from "./lib/partialFailure";
import { readAppliedRange, type AppliedRange } from "./lib/allTime";
import { DASHBOARD_QUERY_KEY, KPI_QUERY_KEY, REVENUE_QUERY_KEY } from "./lib/queryKeys";
import {
  readDashboardPrevious,
  readDashboardSeries,
  readDashboardTargets,
  readKpiPrevious,
  readKpiSeries,
  toNullableNumber,
  type DashboardPrevious,
  type DashboardSeriesPoint,
  type DashboardTargets,
  type KpiPrevious,
  type KpiSeriesPoint,
} from "./lib/trend";

export { hasFailedPart } from "./lib/partialFailure";
export type {
  DashboardPrevious,
  DashboardSeriesPoint,
  DashboardTargets,
  KpiPrevious,
  KpiSeriesPoint,
} from "./lib/trend";

export interface AnalyticsDateParams {
  start_day?: string;
  end_day?: string;
  branch_id?: string;
  all?: boolean;
}

export interface RevenueParams extends AnalyticsDateParams {
  period: "daily" | "weekly" | "monthly" | "yearly";
}

export interface DashboardOrdersSummary {
  acceptedCount: number;
  total?: number;
  totalOrders?: number;
  ordersCount?: number;
  cancelled: number;
  soldAndPaid: number;
  inProgress?: number;
  profit: number;
  totalRevenue: number;
  /**
   * «Yo'qotilgan daromad» (l9NNdsCH): davrda bekor qilingan buyurtmalar `total_price` yig'indisi (`cancelled` bilan
   * ayni to'plam). Registratorda va eski javobda yo'q — `null`.
   */
  lostRevenue?: number | null;
  from?: number;
  to?: number;
}

export interface DashboardMyStat {
  totalOrders: number;
  soldOrders: number;
  canceledOrders: number;
  profit: number;
  successRate: number;
  /** Market: hali yakunlanmagan (yo'lda, kutilmoqda, filialda) buyurtmalar — backend `market_stat`. */
  inProgress?: number;
  /** 8Bn5CEjh: market summalari (operatorda va eski backendda yo'q — `undefined`, kartalar chizilmaydi). */
  amounts?: MarketSaleAmounts;
}

/**
 * 8Bn5CEjh — market bosh sahifasi summalari (`myStat.amounts`), HAMMA VAQT bo'yicha (dashboard davriga bog'liq emas).
 * 2026-12-10 (Dilshod): hammasidan marketga BERILGAN PUL ayrilgan:
 * `inProcess` — «Jarayondagi buyurtmalar» narxi, pochta puli bilan (pochta qabul qilgan, puli marketga to'liq
 * berilmagan, marketga qaytarib topshirilmagan; qisman berilgani ayrilgan); `inProcessNet` — xuddi shu, pochta puli ham
 * ayrilgan (`null` — server tarifni o'qiy olmadi); `soldNet` — sotilganlarning marketga hali berilmagan sof qoldig'i
 * (narx − Elchi tarifi − qo'shimcha xarajat − berilgan); `confirmed` — shundan sotilganiga `confirmHours` (48) soatdan
 * ko'p bo'lgani. HQ «Marketga to'lov» kartasi (`sale_amounts`) — aynan shu `soldNet` / `confirmed`.
 * 2026-12-11: muddat — sotgan filialniki (Xorazm 72, Andijon 48, …): `confirmHoursMin`…`confirmHoursMax` (bir xil
 * bo'lsa — bitta son); `confirmEnabled: false` — market toggle'i o'chiq, «Tasdiqlangan» kartasi yashiriladi.
 */
export interface MarketSaleAmounts {
  inProcess: number;
  inProcessNet: number | null;
  inProcessCount: number;
  soldNet: number;
  soldCount: number;
  confirmed: number;
  confirmHours: number;
  confirmHoursMin: number;
  confirmHoursMax: number;
  confirmEnabled: boolean;
}

/**
 * 8Bn5CEjh — filial paneli summalari (`cards.amounts`), hamma vaqt: sotilganlar narxi − filial tarifi va shundan
 * `confirmHours` (24) soatdan oshgani.
 */
export interface BranchSaleAmounts {
  soldNet: number;
  soldCount: number;
  confirmed: number;
  confirmHours: number;
}

export interface BranchDashboardOrdersCard {
  total: number;
  new: number;
  on_the_road: number;
  delivered: number;
  // "Bekor qilingan" kartasi: backend `cancelled` (bekor qilingan kun
  // bo'yicha), u bo'lmasa eski `returned` — normalizeBranchDashboard da.
  returned: number;
}

// Normallashtirilgan market kartasi. Backend (branch-service) `market_id`,
// `market_name`, `orders_count`, `total_price` yuboradi — ular
// normalizeBranchDashboard da id/name/orders/amount ga o'tkaziladi.
export interface BranchDashboardMarketCard {
  id?: string | number;
  name?: string;
  title?: string;
  orders?: number;
  orders_count?: number;
  total?: number;
  amount?: number;
  total_amount?: number;
  price?: number;
}

export interface BranchDashboardPackagesCard {
  on_the_way: number;
  waiting_for_acceptance: number;
}

// Backend `branch_couriers` (filial kuryerlari soni) normalizeBranchDashboard
// da `total` ga o'tkaziladi.
export interface BranchDashboardCouriersCard {
  total?: number;
  active?: number;
  active_today?: number;
  active_count?: number;
}

export interface BranchDashboardPayload {
  /**
   * fix3 C9 (CODE-23): `true` — filial raqamlarini order-service bermadi.
   * Javobdagi nollar HAQIQIY EMAS, panel ularni ko'rsatmaydi.
   */
  stats_unavailable?: boolean;
  today_orders_count: number;
  week_orders_count: number;
  active_batches_count: number;
  couriers_count: number;
  role?: string;
  cards?: {
    orders: BranchDashboardOrdersCard | null;
    markets: BranchDashboardMarketCard[] | null;
    packages: BranchDashboardPackagesCard | null;
    couriers: BranchDashboardCouriersCard | null;
    /** 8Bn5CEjh: menejer va SA/admin; registrator/filial roli, hisob olinmagan yoki eski backend — `null`. */
    amounts?: BranchSaleAmounts | null;
  };
  visibility?: {
    orders?: boolean;
    markets?: boolean;
    packages?: boolean;
    couriers?: boolean;
    amounts?: boolean;
  };
}

export interface TopMarket {
  market_id: string;
  market_name: string | null;
  total_orders: number;
  successful_orders: number;
  success_rate: number;
}

export interface TopCourier {
  courier_id: string;
  courier_name: string | null;
  total_orders: number;
  successful_orders: number;
  success_rate: number;
}

export interface TopOperator {
  operator_id: string;
  operator_name: string | null;
  total_orders: number;
  successful_orders: number;
  success_rate: number;
}

export interface TopBranch {
  branch_id: string;
  branch_name: string | null;
  total_orders: number;
  successful_orders: number;
  success_rate: number;
}

/**
 * Reyting meta'si (9zbSDkUI, PQt3n1N0) — backend `topMarketsMeta` / `topBranchesMeta` / `topCouriersMeta`.
 * `last_30_days`: qisqa davr tanlanganda reyting oxirgi 30 kun bo'yicha; `selected_range`: tanlangan oraliq
 * (`from` / `to`). `minOrders` — reytingga kirish chegarasi, `filteredOut` — chegaradan o'tmay chetda
 * qolganlar soni. Eski backendda yo'q — `null`.
 */
export interface RankingMeta {
  periodRule: string | null;
  periodDays: number | null;
  from: string | null;
  to: string | null;
  minOrders: number | null;
  filteredOut: number | null;
}

export interface DashboardResponse {
  statusCode: number;
  message: string;
  data: {
    orders: DashboardOrdersSummary;
    myStat?: DashboardMyStat;
    markets?: TopMarket[];
    couriers?: TopCourier[];
    topMarkets?: TopMarket[];
    topCouriers?: TopCourier[];
    topOperators?: TopOperator[];
    topBranches?: TopBranch[];
    topMarketsMeta?: RankingMeta | null;
    topBranchesMeta?: RankingMeta | null;
    branchDashboard?: BranchDashboardPayload | null;
    topCouriersMeta?: RankingMeta | null;
    /** Kuryer: reytingdagi o'rni (top-10 dan tashqarida ham), ro'yxatda bo'lmasa `null`. */
    myRank?: number | null;
    myRanking?: TopCourier | null;
    /** Qisman nosozlik (VkwhHqvW): bo'lak olinmadi — raqamlar 0 emas, «olinmadi» ko'rsatiladi. */
    degraded?: boolean;
    /** Olinmagan bo'laklar — javob kalitlari (`topMarkets`, `couriers`, `branchDashboard` …). */
    failedParts?: string[];
    /** «Barchasi» (`all=true`): backend oraliqni qisqartirgan bo'lsa — haqiqiy oraliq (tya24blo). */
    appliedRange?: AppliedRange | null;
    /** Oldingi teng davr (DwrMygfo); «Barchasi», market/kuryer yoki `failed_parts: trend` — `null`. */
    previous?: DashboardPrevious | null;
    /** 14 kunlik seriya (sparkline); yo'q / olinmagan — `null`. */
    series?: DashboardSeriesPoint[] | null;
    /** Maqsad qiymatlari (l9NNdsCH): `successRate` — muvaffaqiyat ulushi maqsadi, %. */
    targets?: DashboardTargets | null;
  };
}

export interface RevenuePoint {
  period: string;
  label: string;
  ordersCount?: number;
  revenue: number;
  /** «Sof foyda» (l9NNdsCH) — overview `profit` bilan ayni formula. */
  profit?: number;
}

export interface RevenueResponse {
  statusCode: number;
  message: string;
  data: {
    summary?: {
      totalRevenue: number;
      totalOrders: number;
      avgRevenue: number;
      /** Davr «Sof foyda»si (l9NNdsCH); eski javobda yo'q — `null`. */
      totalProfit?: number | null;
    };
    chart?: {
      labels?: string[];
      values?: number[];
      /** Har banddagi «Sof foyda» (l9NNdsCH); eski javobda yo'q — `null`. */
      profitValues?: number[] | null;
    };
    finance?: {
      currentSituation?: number;
      main?: {
        balance?: number;
      };
      markets?: {
        marketsTotalBalans?: number;
      };
      branches?: {
        branchReceivable?: number;
      };
      couriers?: {
        couriersTotalBalanse?: number;
      };
      difference?: number;
    };
    degraded?: boolean;
    failedParts?: string[];
    /** «Barchasi» (`all=true`, XdKajqLe): backend oraliqni 366 kunga qisqartirgan bo'lsa — haqiqiy oraliq. */
    appliedRange?: AppliedRange | null;
    [key: string]: unknown;
  };
}

export interface KpiResponse {
  statusCode: number;
  message: string;
  data: {
    averageOrderValue: number;
    averageFulfillmentHours: number;
    onTimeRate: number;
    /**
     * Davrda yetkazilgan buyurtmalar soni (yrLt5oMi). `0` — SLA o'lchanmagan (yetkazish yo'q: «0% · past» emas);
     * `null` — backend bermadi (eski javob), `onTimeRate` avvalgidek.
     */
    deliveryCount?: number | null;
    cancellationRate: number;
    courierEfficiency: number;
    marketRating: unknown[];
    degraded?: boolean;
    /** Masalan `fulfillment` — yetkazish vaqti / SLA olinmadi (mKS1mjNr). */
    failedParts?: string[];
    /** Oldingi teng davr KPI'si (DwrMygfo); «Barchasi» yoki `failed_parts: trend` — `null`. */
    previous?: KpiPrevious | null;
    /** 14 kunlik KPI seriyasi (sparkline). */
    series?: KpiSeriesPoint[] | null;
    /** «Barchasi» (`all=true`, XdKajqLe): backend qisqartirgan oraliq. */
    appliedRange?: AppliedRange | null;
  };
}

const toNumber = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toOptionalNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const toOptionalBoolean = (value: unknown): boolean | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") {
    if (value.toLowerCase() === "true") return true;
    if (value.toLowerCase() === "false") return false;
  }
  return Boolean(value);
};

export const cleanAnalyticsParams = (params?: object): Record<string, unknown> | undefined => {
  if (!params) return undefined;

  const entries = Object.entries(params as Record<string, unknown>).filter(
    ([, value]) => value !== "" && value !== null && value !== undefined,
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
};

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
  value && typeof value === "object" ? (value as UnknownRecord) : {};

const firstDefined = (...values: unknown[]): unknown =>
  values.find((value) => value !== undefined && value !== null);

/** Summa maydoni: yo'q yoki son emas — `null` (yolg'on 0 chizilmasin). */
const readAmount = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** 8Bn5CEjh: `myStat.amounts` — uchala summa bo'lmasa `undefined`. */
const normalizeMarketSaleAmounts = (value: unknown): MarketSaleAmounts | undefined => {
  const item = asRecord(value);
  const inProcess = readAmount(firstDefined(item.in_process, item.inProcess));
  const soldNet = readAmount(firstDefined(item.sold_net, item.soldNet));
  const confirmed = readAmount(item.confirmed);
  if (inProcess == null || soldNet == null || confirmed == null) return undefined;
  const confirmHours = readAmount(firstDefined(item.confirm_hours, item.confirmHours)) ?? 48;
  return {
    inProcess,
    inProcessNet: readAmount(firstDefined(item.in_process_net, item.inProcessNet)),
    inProcessCount: readAmount(firstDefined(item.in_process_count, item.inProcessCount)) ?? 0,
    soldNet,
    soldCount: readAmount(firstDefined(item.sold_count, item.soldCount)) ?? 0,
    confirmed,
    confirmHours,
    confirmHoursMin:
      readAmount(firstDefined(item.confirm_hours_min, item.confirmHoursMin)) ?? confirmHours,
    confirmHoursMax:
      readAmount(firstDefined(item.confirm_hours_max, item.confirmHoursMax)) ?? confirmHours,
    // Maydonsiz eski javob — yoqiq (sukut).
    confirmEnabled: firstDefined(item.confirm_enabled, item.confirmEnabled) !== false,
  };
};

/** 8Bn5CEjh: `cards.amounts` — ikkala summa bo'lmasa `null`. */
const normalizeBranchSaleAmounts = (value: unknown): BranchSaleAmounts | null => {
  const item = asRecord(value);
  const soldNet = readAmount(firstDefined(item.sold_net, item.soldNet));
  const confirmed = readAmount(item.confirmed);
  if (soldNet == null || confirmed == null) return null;
  return {
    soldNet,
    soldCount: readAmount(firstDefined(item.sold_count, item.soldCount)) ?? 0,
    confirmed,
    confirmHours: readAmount(firstDefined(item.confirm_hours, item.confirmHours)) ?? 24,
  };
};

const getDashboardOrdersRecord = (data: UnknownRecord): UnknownRecord => {
  const directOrders = asRecord(data.orders);
  if (Object.keys(directOrders).length) return directOrders;

  const summary = asRecord(data.summary);
  const summaryOrders = asRecord(summary.orders);
  if (Object.keys(summaryOrders).length) return summaryOrders;
  if (Object.keys(summary).length) return summary;

  const myStat = asRecord(data.myStat ?? data.my_stat);
  if (Object.keys(myStat).length) return myStat;

  const orderSummary = asRecord(data.orderSummary ?? data.order_summary);
  if (Object.keys(orderSummary).length) return orderSummary;

  const marketDashboard = asRecord(data.marketDashboard ?? data.market_dashboard);
  const marketOrders = asRecord(marketDashboard.orders);
  if (Object.keys(marketOrders).length) return marketOrders;
  if (Object.keys(marketDashboard).length) return marketDashboard;

  return data;
};

// `soldOrders`/`sellingRate` — to'liq `markets`/`couriers` statistikasining
// (market_stats/courier_stats) nomlari; top-reytinglar esa snake_case beradi.
const normalizePerformerMetrics = (value: unknown) => {
  const item = asRecord(value);
  return {
    item,
    total_orders: toNumber(item.total_orders ?? item.totalOrders),
    successful_orders: toNumber(
      item.successful_orders ?? item.successfulOrders ?? item.sold_orders ?? item.soldOrders,
    ),
    success_rate: toNumber(
      item.success_rate ?? item.successRate ?? item.selling_rate ?? item.sellingRate,
    ),
  };
};

const normalizeTopMarket = (value: unknown): TopMarket => {
  const metrics = normalizePerformerMetrics(value);
  const market = asRecord(metrics.item.market);
  return {
    market_id: String(
      metrics.item.market_id ?? metrics.item.marketId ?? market.id ?? metrics.item.id ?? "",
    ),
    market_name:
      String(
        metrics.item.market_name ??
          metrics.item.marketName ??
          market.name ??
          metrics.item.name ??
          "",
      ) || null,
    total_orders: metrics.total_orders,
    successful_orders: metrics.successful_orders,
    success_rate: metrics.success_rate,
  };
};

const normalizeTopCourier = (value: unknown): TopCourier => {
  const metrics = normalizePerformerMetrics(value);
  const courier = asRecord(metrics.item.courier);
  return {
    courier_id: String(
      metrics.item.courier_id ?? metrics.item.courierId ?? courier.id ?? metrics.item.id ?? "",
    ),
    courier_name:
      String(
        metrics.item.courier_name ??
          metrics.item.courierName ??
          courier.name ??
          metrics.item.name ??
          "",
      ) || null,
    total_orders: metrics.total_orders,
    successful_orders: metrics.successful_orders,
    success_rate: metrics.success_rate,
  };
};

const normalizeTopOperator = (value: unknown): TopOperator => {
  const metrics = normalizePerformerMetrics(value);
  return {
    operator_id: String(
      metrics.item.operator_id ?? metrics.item.operatorId ?? metrics.item.id ?? "",
    ),
    operator_name:
      String(metrics.item.operator_name ?? metrics.item.operatorName ?? metrics.item.name ?? "") ||
      null,
    total_orders: metrics.total_orders,
    successful_orders: metrics.successful_orders,
    success_rate: metrics.success_rate,
  };
};

const toOptionalText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** `topMarketsMeta` / `topBranchesMeta` / `topCouriersMeta` (snake_case ham): obyekt bo'lmasa — `null`. */
export const normalizeRankingMeta = (value: unknown): RankingMeta | null => {
  if (!value || typeof value !== "object") return null;
  const meta = value as UnknownRecord;
  return {
    periodRule: toOptionalText(meta.period_rule ?? meta.periodRule),
    periodDays: toOptionalNumber(meta.period_days ?? meta.periodDays) ?? null,
    from: toOptionalText(meta.from ?? meta.selected_from ?? meta.selectedFrom),
    to: toOptionalText(meta.to ?? meta.selected_to ?? meta.selectedTo),
    minOrders: toOptionalNumber(meta.min_orders ?? meta.minOrders) ?? null,
    filteredOut: toOptionalNumber(meta.filtered_out ?? meta.filteredOut) ?? null,
  };
};

const normalizeTopBranch = (value: unknown): TopBranch => {
  const metrics = normalizePerformerMetrics(value);
  return {
    branch_id: String(metrics.item.branch_id ?? metrics.item.branchId ?? metrics.item.id ?? ""),
    branch_name:
      String(metrics.item.branch_name ?? metrics.item.branchName ?? metrics.item.name ?? "") ||
      null,
    total_orders: metrics.total_orders,
    successful_orders: metrics.successful_orders,
    success_rate: metrics.success_rate,
  };
};

const normalizeBranchDashboard = (value: unknown): BranchDashboardPayload | null => {
  const item = asRecord(value);
  if (!Object.keys(item).length) return null;

  const cards = asRecord(item.cards);
  const orders = asRecord(cards.orders);
  const packages = asRecord(cards.packages);
  const couriers = asRecord(cards.couriers);
  const visibility = asRecord(item.visibility);
  const markets = cards.markets;

  // fix3 C9: belgi normalizatsiyada YO'QOLMASIN — panel nollar o'rniga xato holatini shundan biladi
  // (ilgari obyekt qayta qurilib, `stats_unavailable` tushib qolardi va belgi hech qachon ishlamasdi).
  const statsUnavailable = toOptionalBoolean(item.stats_unavailable ?? item.statsUnavailable);

  return {
    ...(statsUnavailable === undefined ? {} : { stats_unavailable: statsUnavailable }),
    today_orders_count: toNumber(item.today_orders_count ?? item.todayOrdersCount),
    week_orders_count: toNumber(item.week_orders_count ?? item.weekOrdersCount),
    active_batches_count: toNumber(item.active_batches_count ?? item.activeBatchesCount),
    couriers_count: toNumber(item.couriers_count ?? item.couriersCount),
    role: String(item.role ?? ""),
    cards: {
      orders: Object.keys(orders).length
        ? {
            total: toNumber(orders.total),
            new: toNumber(orders.new),
            on_the_road: toNumber(orders.on_the_road ?? orders.onTheRoad),
            delivered: toNumber(orders.delivered),
            // `cancelled` — bekor qilingan kun bo'yicha (yangi backend);
            // eski backendda faqat `returned` keladi.
            returned: toNumber(firstDefined(orders.cancelled, orders.returned)),
          }
        : null,
      // Backend kalitlari (market_id/market_name/orders_count/total_price)
      // birinchi, eski nomlar zaxira. market_name null bo'lsa (identity javob
      // bermagan) name bo'sh qoladi va adapter "Market N" yorlig'ini qo'yadi.
      markets: Array.isArray(markets)
        ? markets.map((market) => {
            const entry = asRecord(market);
            return {
              id: String(firstDefined(entry.market_id, entry.marketId, entry.id) ?? ""),
              name: String(
                firstDefined(entry.market_name, entry.marketName, entry.name, entry.title) ?? "",
              ),
              orders: toNumber(
                firstDefined(entry.orders_count, entry.ordersCount, entry.orders, entry.total),
              ),
              amount: toNumber(
                firstDefined(
                  entry.total_price,
                  entry.totalPrice,
                  entry.amount,
                  entry.total_amount,
                  entry.totalAmount,
                  entry.price,
                ),
              ),
            };
          })
        : [],
      amounts: normalizeBranchSaleAmounts(cards.amounts),
      packages: Object.keys(packages).length
        ? {
            on_the_way: toNumber(packages.on_the_way ?? packages.onTheWay),
            waiting_for_acceptance: toNumber(
              packages.waiting_for_acceptance ?? packages.waitingForAcceptance,
            ),
          }
        : null,
      couriers: Object.keys(couriers).length
        ? {
            // Backend `branch_couriers` yuboradi (`total` emas).
            total: toNumber(
              firstDefined(
                couriers.total,
                couriers.branch_couriers,
                couriers.branchCouriers,
                item.couriers_count,
                item.couriersCount,
              ),
            ),
            active: toNumber(
              couriers.active ??
                couriers.active_today ??
                couriers.activeToday ??
                couriers.active_count ??
                couriers.activeCount,
            ),
          }
        : null,
    },
    visibility: {
      orders: toOptionalBoolean(visibility.orders),
      markets: toOptionalBoolean(visibility.markets),
      packages: toOptionalBoolean(visibility.packages),
      couriers: toOptionalBoolean(visibility.couriers),
      amounts: toOptionalBoolean(visibility.amounts),
    },
  };
};

const DASHBOARD_PARTS: Record<string, readonly string[]> = {
  orders: [],
  myStat: ["my_stat"],
  markets: ["market_stats"],
  couriers: ["courier_stats"],
  topMarkets: ["top_markets"],
  topCouriers: ["top_couriers"],
  topOperators: ["top_operators"],
  topBranches: ["top_branches"],
  branchDashboard: ["branch_dashboard"],
};

export const normalizeDashboardResponse = (payload: unknown): DashboardResponse => {
  const response = asRecord(payload);
  const data = asRecord(response.data);
  const orders = getDashboardOrdersRecord(data);
  const myStat = asRecord(data.myStat ?? data.my_stat);
  const topMarkets = data.topMarkets ?? data.top_markets;
  const topCouriers = data.topCouriers ?? data.top_couriers;
  const topOperators = data.topOperators ?? data.top_operators;
  const topBranches = data.topBranches ?? data.top_branches;
  const branchDashboard = data.branchDashboard ?? data.branch_dashboard;

  return {
    statusCode: toNumber(response.statusCode),
    message: String(response.message ?? ""),
    data: {
      ...data,
      myStat: Object.keys(myStat).length
        ? {
            totalOrders: toNumber(myStat.totalOrders ?? myStat.total_orders),
            soldOrders: toNumber(myStat.soldOrders ?? myStat.sold_orders),
            canceledOrders: toNumber(myStat.canceledOrders ?? myStat.canceled_orders),
            profit: toNumber(myStat.profit),
            successRate: toNumber(myStat.successRate ?? myStat.success_rate),
            inProgress: toOptionalNumber(myStat.inProgress ?? myStat.in_progress),
            amounts: normalizeMarketSaleAmounts(myStat.amounts),
          }
        : undefined,
      orders: {
        acceptedCount: toNumber(
          firstDefined(
            orders.acceptedCount,
            orders.accepted_count,
            orders.accepted,
            orders.totalAccepted,
            orders.total_accepted,
            orders.acceptedOrders,
            orders.accepted_orders,
            orders.totalOrders,
            orders.total_orders,
          ),
        ),
        cancelled: toNumber(
          firstDefined(
            orders.cancelled,
            orders.cancelledCount,
            orders.cancelled_count,
            orders.canceled,
            orders.canceledCount,
            orders.canceled_count,
            orders.cancelledOrders,
            orders.cancelled_orders,
            orders.canceledOrders,
            orders.canceled_orders,
          ),
        ),
        soldAndPaid: toNumber(
          firstDefined(
            orders.soldAndPaid,
            orders.sold_and_paid,
            orders.soldAndPaidCount,
            orders.sold_and_paid_count,
            orders.soldOrders,
            orders.sold_orders,
            orders.sold,
            orders.soldCount,
            orders.sold_count,
            orders.paid,
            orders.paidCount,
            orders.paid_count,
            orders.successfulOrders,
            orders.successful_orders,
          ),
        ),
        inProgress: toOptionalNumber(
          firstDefined(
            orders.inProgress,
            orders.in_progress,
            orders.onTheRoad,
            orders.on_the_road,
            orders.activeOrders,
            orders.active_orders,
          ),
        ),
        profit: toNumber(
          firstDefined(
            orders.profit,
            orders.marketProfit,
            orders.market_profit,
            orders.netProfit,
            orders.net_profit,
            orders.profitSum,
            orders.profit_sum,
          ),
        ),
        totalRevenue: toNumber(
          firstDefined(
            orders.totalRevenue,
            orders.total_revenue,
            orders.revenue,
            orders.totalAmount,
            orders.total_amount,
          ),
        ),
        lostRevenue: toNullableNumber(firstDefined(orders.lostRevenue, orders.lost_revenue)),
        from: orders.from === undefined ? undefined : toNumber(orders.from),
        to: orders.to === undefined ? undefined : toNumber(orders.to),
      },
      markets: Array.isArray(data.markets) ? data.markets.map(normalizeTopMarket) : [],
      couriers: Array.isArray(data.couriers) ? data.couriers.map(normalizeTopCourier) : [],
      topMarkets: Array.isArray(topMarkets) ? topMarkets.map(normalizeTopMarket) : [],
      topCouriers: Array.isArray(topCouriers) ? topCouriers.map(normalizeTopCourier) : [],
      topOperators: Array.isArray(topOperators) ? topOperators.map(normalizeTopOperator) : [],
      topBranches: Array.isArray(topBranches) ? topBranches.map(normalizeTopBranch) : [],
      topMarketsMeta: normalizeRankingMeta(data.topMarketsMeta ?? data.top_markets_meta),
      topBranchesMeta: normalizeRankingMeta(data.topBranchesMeta ?? data.top_branches_meta),
      branchDashboard: normalizeBranchDashboard(branchDashboard),
      topCouriersMeta: normalizeRankingMeta(data.topCouriersMeta ?? data.top_couriers_meta),
      myRank: toOptionalNumber(data.myRank ?? data.my_rank) ?? null,
      myRanking:
        Object.keys(asRecord(data.myRanking ?? data.my_ranking)).length > 0
          ? normalizeTopCourier(data.myRanking ?? data.my_ranking)
          : null,
      // Xom `data` dan: `orders` va `myStat` yuqorida qayta quriladi, ulardagi `applied_range` yo'qolardi.
      // Meta javob ildizida (`data` yonida) kelsa ham o'qiladi (tya24blo).
      appliedRange: readAppliedRange(data) ?? readAppliedRange(response),
      ...dashboardTrend(response, data),
    },
  };
};

/** `previous`, `series`, `targets` + qisman nosozlik (`failedParts`) — bitta joyda (trend bo'lagi ham hisobga olinadi). */
const dashboardTrend = (response: UnknownRecord, data: UnknownRecord) => {
  const partial = readPartialFailure(response, data, DASHBOARD_PARTS);
  return {
    ...partial,
    previous: readDashboardPrevious(data, partial.failedParts),
    series: readDashboardSeries(data, partial.failedParts),
    targets: readDashboardTargets(data),
  };
};

/** Son (0 ham) yoki `null` — maydon yo'q / son emas. */
const toCountOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, n) : null;
};

export const normalizeKpiResponse = (payload: unknown): KpiResponse => {
  const response = asRecord(payload);
  const data = asRecord(response.data);
  const marketRating = data.marketRating ?? data.market_rating;

  return {
    statusCode: toNumber(response.statusCode),
    message: String(response.message ?? ""),
    data: {
      averageOrderValue: toNumber(data.averageOrderValue ?? data.average_order_value),
      averageFulfillmentHours: toNumber(
        data.averageFulfillmentHours ?? data.average_fulfillment_hours,
      ),
      onTimeRate: toNumber(data.onTimeRate ?? data.on_time_rate),
      deliveryCount: toCountOrNull(data.deliveryCount ?? data.delivery_count),
      cancellationRate: toNumber(data.cancellationRate ?? data.cancellation_rate),
      courierEfficiency: toNumber(data.courierEfficiency ?? data.courier_efficiency),
      marketRating: Array.isArray(marketRating) ? marketRating : [],
      appliedRange: readAppliedRange(data) ?? readAppliedRange(response),
      ...kpiTrend(response, data),
    },
  };
};

const kpiTrend = (response: UnknownRecord, data: UnknownRecord) => {
  const partial = readPartialFailure(response, data);
  return {
    ...partial,
    previous: readKpiPrevious(data, partial.failedParts),
    series: readKpiSeries(data, partial.failedParts),
  };
};

export const normalizeRevenueResponse = (payload: unknown): RevenueResponse => {
  const response = asRecord(payload);
  const data = asRecord(response.data);
  const chart = asRecord(data.chart);
  const summary = asRecord(data.summary);
  const finance = asRecord(data.finance);
  const main = asRecord(finance.main);
  const markets = asRecord(finance.markets);
  const branches = asRecord(finance.branches);
  const couriers = asRecord(finance.couriers);

  return {
    statusCode: toNumber(response.statusCode),
    message: String(response.message ?? ""),
    data: {
      ...data,
      summary: Object.keys(summary).length
        ? {
            totalRevenue: toNumber(summary.totalRevenue ?? summary.total_revenue),
            totalOrders: toNumber(summary.totalOrders ?? summary.total_orders),
            avgRevenue: toNumber(summary.avgRevenue ?? summary.avg_revenue),
            totalProfit: toNullableNumber(summary.totalProfit ?? summary.total_profit),
          }
        : undefined,
      chart: {
        labels: Array.isArray(chart.labels) ? chart.labels.map(String) : [],
        values: Array.isArray(chart.values) ? chart.values.map(toNumber) : [],
        profitValues: Array.isArray(chart.profitValues ?? chart.profit_values)
          ? ((chart.profitValues ?? chart.profit_values) as unknown[]).map(toNumber)
          : null,
      },
      finance: Object.keys(finance).length
        ? {
            currentSituation: toNumber(finance.currentSituation ?? finance.current_situation),
            main: { balance: toNumber(main.balance) },
            markets: {
              marketsTotalBalans: toNumber(
                markets.marketsTotalBalans ??
                  markets.marketsTotalBalance ??
                  markets.markets_total_balans ??
                  markets.markets_total_balance,
              ),
            },
            branches: {
              branchReceivable: toNumber(
                branches.branchReceivable ??
                  branches.branchReceivableBalance ??
                  branches.branch_receivable ??
                  branches.branch_receivable_balance,
              ),
            },
            couriers: {
              couriersTotalBalanse: toNumber(
                couriers.couriersTotalBalanse ??
                  couriers.couriersTotalBalance ??
                  couriers.couriers_total_balanse ??
                  couriers.couriers_total_balance,
              ),
            },
            difference: toNumber(finance.difference),
          }
        : undefined,
      appliedRange: readAppliedRange(data) ?? readAppliedRange(response),
      ...readPartialFailure(response, data, { finance: [], summary: [], chart: [] }),
    },
  };
};

const useGetDashboard = (
  params?: AnalyticsDateParams,
  enabled = true,
  scope = "anonymous",
  options?: { refetchOnMount?: boolean | "always" },
) =>
  useQuery<DashboardResponse>({
    queryKey: [...DASHBOARD_QUERY_KEY, scope, cleanAnalyticsParams(params)],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.ANALYTICS.DASHBOARD, { params: cleanAnalyticsParams(params) })
        .then((res) => normalizeDashboardResponse(res.data)),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    ...(options?.refetchOnMount === undefined ? {} : { refetchOnMount: options.refetchOnMount }),
    // Dashboard bloklari xatoni o'zi ko'rsatadi (`ErrorState`); oldingi davr so'rovi — faqat delta yashirinadi.
    meta: { silentError: true },
  });

const useGetKpi = (params?: AnalyticsDateParams, enabled = true, scope = "anonymous") =>
  useQuery<KpiResponse>({
    queryKey: [...KPI_QUERY_KEY, scope, cleanAnalyticsParams(params)],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.ANALYTICS.KPI, { params: cleanAnalyticsParams(params) })
        .then((res) => normalizeKpiResponse(res.data)),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    // Dashboard bloklari xatoni o'zi ko'rsatadi (`ErrorState`); oldingi davr so'rovi — faqat delta yashirinadi.
    meta: { silentError: true },
  });

const useGetRevenue = (params: RevenueParams, enabled = true, scope = "anonymous") =>
  useQuery<RevenueResponse>({
    queryKey: [...REVENUE_QUERY_KEY, scope, cleanAnalyticsParams(params)],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.ANALYTICS.REVENUE, { params: cleanAnalyticsParams(params) })
        .then((res) => normalizeRevenueResponse(res.data)),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    // Dashboard bloklari xatoni o'zi ko'rsatadi (`ErrorState`); oldingi davr so'rovi — faqat delta yashirinadi.
    meta: { silentError: true },
  });

export const useDashboard = () => {
  return {
    getDashboard: useGetDashboard,
    getKpi: useGetKpi,
    getRevenue: useGetRevenue,
  };
};
