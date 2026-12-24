import { useQuery } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";
import { pendingOf, resolvedSuccessRate } from "./lib/stats";

export { extractRegionOptions, useRegionOptions, type RegionOption } from "./api/regionOptions";
export {
  parseDistrictRehomeResult,
  rehomeDistrictOpenOrders,
  useRehomeDistrictOrders,
  type DistrictRehomeResult,
  type DistrictRehomeSkipped,
  type DistrictRehomeSkipReason,
} from "./api/districtRehome";
export {
  pendingOf,
  regionsOfLogist,
  shareOf,
  shortRegionName,
  splitCompactMoney,
  resolvedSuccessRate,
} from "./lib/stats";

/**
 * Region (hudud) statistikasi — markaziy data-layer.
 *
 * Region sahifasi ham, Dashboard hudud widgeti ham SHU modulni ishlatadi
 * (takror normalizatsiya kodidan qochish uchun). Backend `region/stats/all`
 * turli kalit nomlarida qaytarishi mumkin, shuning uchun moslashuvchan parser.
 */

export interface RegionStats {
  districtCount: number;
  activeCouriers: number;
  orderCount: number;
  deliveredOrders?: number;
  cancelledOrders?: number;
  pendingOrders?: number;
  totalRevenue?: number;
  successRate?: number;
}

/** Flat ko'rinish (ichki normallashtirilgan). */
export interface RegionItem {
  id: string;
  name: string;
  districtCount: number;
  activeCouriers: number;
  ordersCount: number;
  deliveredOrders: number;
  cancelledOrders: number;
  /**
   * Davrda qabul qilinib hali yakunlanmaganlar (backend `pendingOrders`, 2026-12-24). Eski backend bermaydi —
   * `undefined` (0 emas: `pendingOf` u holda ayirmaga qaytadi).
   */
  pendingOrders?: number;
  totalRevenue: number;
  successRate: number;
  /**
   * Kuryerlar soni ma'lummi (additiv). Backend `stats/all` identity javob bermasa `activeCouriers: null`
   * yuboradi — u holda `activeCouriers` 0 bo'ladi, lekin bu «yolg'on 0»: UI qatorni chizmaydi.
   */
  couriersKnown?: boolean;
  /**
   * LG-1 (additiv): viloyatga biriktirilgan logist (`stats/all` → `logist_id`, `admins.id`); biriktirilmagan — `null`.
   * Logist bosh sahifasi o'z viloyatlarini shu bo'yicha klientda ajratadi (backend hozircha 14 viloyatni beradi).
   */
  logistId?: string | null;
  /** LG-1 (additiv): viloyatdagi barcha kuryerlar (`stats/all` → `totalCouriers`); noma'lum — `couriersKnown` false. */
  totalCouriers?: number;
}

/** UzbekistanRegionMap kutadigan ko'rinish. */
export interface RegionMapItem {
  id: string;
  name: string;
  stats: RegionStats;
}

export interface RegionSummary {
  totalOrders: number;
  totalDelivered: number;
  totalCancelled: number;
  totalRevenue: number;
  /** `stats/all` → `summary.pendingOrders` (2026-12-24); eski backend — `undefined`. */
  pendingOrders?: number;
}

export interface DistrictStatsItem {
  id: string;
  name: string;
  satoCode?: string;
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  pendingOrders: number;
  successRate: number;
  revenue: number;
  activeCouriers: number;
}

/** Viloyat kuryeri (`GET region/stats/:id` → `couriers[]`; additiv). */
export interface RegionCourierStats {
  id: string;
  name: string;
  phone?: string;
  revenue?: number;
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders?: number;
  /** 0..100, sotilgan ÷ (sotilgan + bekor) (backend butun songa yaxlitlaydi — bu yerda aniq). */
  successRate: number;
  /** Viloyatning asosiy kuryeri (`region.mainCourier`). */
  isPrimary?: boolean;
  /** LG-3 (additiv): identity holati (`active` / `inactive`, kichik harfda); noma'lum — `null`. */
  status?: string | null;
  /** LG-3 (additiv): kuryer biriktirilgan tuman (`district_id`); yo'q — `null`. */
  districtId?: string | null;
}

export interface RegionDetailStats {
  id: string;
  name: string;
  summary: RegionSummary & {
    pendingOrders: number;
    activeCouriers: number;
    successRate: number;
  };
  districts: DistrictStatsItem[];
  /** Additiv: viloyat SATO kodi. */
  satoCode?: string;
  /** Additiv: viloyat kuryerlari (sotilganlar bo'yicha kamayish tartibida). Kuryer/market uchun kelmaydi. */
  couriers?: RegionCourierStats[];
}

export interface DistrictCatalogItem {
  id: string;
  name: string;
  satoCode?: string;
  regionId?: string;
}

export const toNumber = (value: unknown, fallback = 0): number => {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** Son yoki (qiymat kelmagan / son emas) `undefined` — «0» va «kelmagan» farqlanadi. */
const toOptionalNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const toIdOrNull = (value: unknown): string | null =>
  value === null || value === undefined || value === "" ? null : String(value);

export const normalizeRegionItem = (raw: unknown): RegionItem | null => {
  const item = raw as Record<string, unknown>;
  const stats = asRecord(item.stats);
  const id = item?.id ?? item?.regionId ?? item?.region_id;
  const name = item?.name ?? item?.regionName ?? item?.region_name;
  if (!id || !name) return null;

  return {
    id: String(id),
    name: String(name),
    districtCount: toNumber(
      item.districtCount ?? item.district_count ?? item.districtsCount ?? item.districts_count,
    ),
    activeCouriers: toNumber(
      item.activeCouriers ?? item.active_couriers ?? stats.activeCouriers ?? stats.active_couriers,
    ),
    ordersCount: toNumber(
      item.ordersCount ??
        item.orders_count ??
        item.orderCount ??
        item.order_count ??
        item.totalOrders ??
        item.total_orders ??
        item.totalOrderCount ??
        item.total_order_count ??
        item.allOrders ??
        item.all_orders ??
        stats.totalOrders ??
        stats.total_orders ??
        stats.ordersCount ??
        stats.orders_count,
    ),
    deliveredOrders: toNumber(
      item.deliveredOrders ?? item.delivered_orders ?? stats.deliveredOrders ?? stats.delivered_orders,
    ),
    cancelledOrders: toNumber(
      item.cancelledOrders ?? item.cancelled_orders ?? stats.cancelledOrders ?? stats.cancelled_orders,
    ),
    pendingOrders: toOptionalNumber(
      item.pendingOrders ?? item.pending_orders ?? stats.pendingOrders ?? stats.pending_orders,
    ),
    totalRevenue: toNumber(
      item.totalRevenue ?? item.total_revenue ?? item.revenue ?? stats.totalRevenue ?? stats.total_revenue,
    ),
    successRate: toNumber(
      item.successRate ?? item.success_rate ?? stats.successRate ?? stats.success_rate,
    ),
    couriersKnown:
      (item.activeCouriers ?? item.active_couriers ?? stats.activeCouriers ?? stats.active_couriers) != null,
    logistId: toIdOrNull(item.logist_id ?? item.logistId),
    totalCouriers: toNumber(
      item.totalCouriers ?? item.total_couriers ?? stats.totalCouriers ?? stats.total_couriers,
    ),
  };
};

export const unwrapRegions = (payload: unknown): RegionItem[] => {
  const data = payload as {
    data?: unknown[] | { data?: unknown[]; items?: unknown[]; regions?: unknown[] };
    items?: unknown[];
    regions?: unknown[];
  };
  const arr = Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.regions)
        ? data.regions
        : Array.isArray((data?.data as { regions?: unknown[] })?.regions)
          ? (data.data as { regions: unknown[] }).regions
          : Array.isArray((data?.data as { items?: unknown[] })?.items)
            ? (data.data as { items: unknown[] }).items
            : Array.isArray((data?.data as { data?: unknown[] })?.data)
              ? (data.data as { data: unknown[] }).data
              : [];

  return arr
    .map(normalizeRegionItem)
    .filter((region): region is RegionItem => Boolean(region));
};

export const normalizeSummary = (payload: unknown): RegionSummary => {
  const data = payload as { summary?: unknown; data?: { summary?: unknown } };
  const summary = (data?.summary ?? data?.data?.summary ?? {}) as Record<string, unknown>;
  return {
    totalOrders: toNumber(
      summary.totalOrders ?? summary.total_orders ?? summary.ordersCount ?? summary.orders_count,
    ),
    totalDelivered: toNumber(
      summary.totalDelivered ??
        summary.total_delivered ??
        summary.deliveredOrders ??
        summary.delivered_orders,
    ),
    totalCancelled: toNumber(
      summary.totalCancelled ??
        summary.total_cancelled ??
        summary.cancelledOrders ??
        summary.cancelled_orders,
    ),
    totalRevenue: toNumber(summary.totalRevenue ?? summary.total_revenue ?? summary.revenue),
    pendingOrders: toOptionalNumber(summary.pendingOrders ?? summary.pending_orders),
  };
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const unwrapRegionDetail = (payload: unknown) => {
  const response = asRecord(payload);
  const firstData = asRecord(response.data);
  const secondData = asRecord(firstData.data);

  return Object.keys(secondData).length
    ? secondData
    : Object.keys(firstData).length
      ? firstData
      : response;
};

const normalizeDistrictStatsItem = (raw: unknown, index: number): DistrictStatsItem => {
  const item = asRecord(raw);
  const stats = asRecord(item.stats);
  const totalOrders = toNumber(
    item.totalOrders ??
      item.total_orders ??
      item.ordersCount ??
      item.orders_count ??
      item.orderCount ??
      item.order_count ??
      stats.totalOrders ??
      stats.total_orders ??
      stats.ordersCount ??
      stats.orders_count,
  );
  const deliveredOrders = toNumber(
    item.deliveredOrders ??
      item.delivered_orders ??
      item.delivered ??
      item.sold ??
      stats.deliveredOrders ??
      stats.delivered_orders ??
      stats.delivered ??
      stats.sold,
  );
  const cancelledOrders = toNumber(
    item.cancelledOrders ??
      item.cancelled_orders ??
      item.cancelled ??
      item.canceled ??
      stats.cancelledOrders ??
      stats.cancelled_orders ??
      stats.cancelled ??
      stats.canceled,
  );
  const rawPending = toOptionalNumber(
    item.pendingOrders ??
      item.pending_orders ??
      item.pending ??
      item.waiting ??
      stats.pendingOrders ??
      stats.pending_orders ??
      stats.pending ??
      stats.waiting,
  );
  const pendingOrders = pendingOf(totalOrders, deliveredOrders, cancelledOrders, rawPending);
  const successRate =
    toNumber(item.successRate ?? item.success_rate) ||
    Math.round(resolvedSuccessRate(deliveredOrders, cancelledOrders));

  return {
    id: String(item.id ?? item.district_id ?? item.districtId ?? index + 1),
    name: String(item.name ?? item.districtName ?? item.district_name ?? ""),
    satoCode: item.sato_code || item.satoCode ? String(item.sato_code ?? item.satoCode) : undefined,
    totalOrders,
    deliveredOrders,
    cancelledOrders,
    pendingOrders,
    successRate,
    revenue: toNumber(
      item.revenue ??
        item.totalRevenue ??
        item.total_revenue ??
        item.income ??
        stats.revenue ??
        stats.totalRevenue ??
        stats.total_revenue ??
        stats.income,
    ),
    activeCouriers: toNumber(
      item.activeCouriers ??
        item.active_couriers ??
        // `my/district-stats` kuryer PII'sini bermaydi — faqat soni.
        item.couriersCount ??
        item.couriers_count ??
        (Array.isArray(item.couriers) ? item.couriers.length : 0),
    ),
  };
};

/** `stats/:id` → `couriers[]` (asosiy kuryer — `region.mainCourier.id`). */
const normalizeRegionCouriers = (source: Record<string, unknown>): RegionCourierStats[] | undefined => {
  const raw = Array.isArray(source.couriers)
    ? source.couriers
    : Array.isArray(source.mainCouriers)
      ? source.mainCouriers
      : null;
  if (!raw) return undefined;
  const region = asRecord(source.region);
  const mainId = asRecord(region.mainCourier ?? region.main_courier).id;
  return raw.map((value, index) => {
    const courier = asRecord(value);
    const totalOrders = toNumber(courier.totalOrders ?? courier.total_orders ?? courier.ordersCount);
    const deliveredOrders = toNumber(courier.deliveredOrders ?? courier.delivered_orders);
    const cancelledOrders = toNumber(courier.cancelledOrders ?? courier.cancelled_orders);
    const id = String(courier.id ?? index + 1);
    const phone = courier.phoneNumber ?? courier.phone_number ?? courier.phone;
    return {
      id,
      name: String(courier.name ?? courier.full_name ?? ""),
      phone: phone == null || phone === "" ? undefined : String(phone),
      revenue: toNumber(courier.totalRevenue ?? courier.total_revenue ?? courier.revenue),
      totalOrders,
      deliveredOrders,
      cancelledOrders,
      // (2026-12-24) sotilgan ÷ (sotilgan + bekor), aniq (backend butun songa yaxlitlaydi).
      successRate:
        deliveredOrders + cancelledOrders > 0
          ? resolvedSuccessRate(deliveredOrders, cancelledOrders)
          : toNumber(courier.successRate ?? courier.success_rate),
      isPrimary: mainId != null && String(mainId) === id,
      status: courier.status == null || courier.status === "" ? null : String(courier.status).toLowerCase(),
      districtId: toIdOrNull(courier.districtId ?? courier.district_id),
    };
  });
};

export const normalizeRegionDetailStats = (payload: unknown): RegionDetailStats => {
  const source = unwrapRegionDetail(payload);
  const summary = asRecord(source.summary);
  const region = asRecord(source.region);
  const stats = asRecord(source.stats);
  const statsSummary = asRecord(stats.summary);
  const effectiveSummary =
    Object.keys(summary).length > 0 ? summary : statsSummary;
  const districtsSource = Array.isArray(source.districts)
    ? source.districts
    : Array.isArray(source.tumanlar)
      ? source.tumanlar
      : Array.isArray(source.districtStats)
        ? source.districtStats
        : Array.isArray(stats.districts)
          ? stats.districts
          : [];
  const districts = districtsSource.map(normalizeDistrictStatsItem);
  const summaryOrders = toNumber(
    effectiveSummary.totalOrders ??
      effectiveSummary.total_orders ??
      effectiveSummary.ordersCount ??
      effectiveSummary.orders_count ??
      source.totalOrders ??
      source.ordersCount ??
      source.orders_count,
  );
  const totalOrders =
    summaryOrders || districts.reduce((sum, district) => sum + district.totalOrders, 0);
  const totalDelivered =
    toNumber(effectiveSummary.totalDelivered ?? effectiveSummary.total_delivered ?? effectiveSummary.deliveredOrders ?? effectiveSummary.delivered_orders) ||
    districts.reduce((sum, district) => sum + district.deliveredOrders, 0);
  const totalCancelled =
    toNumber(effectiveSummary.totalCancelled ?? effectiveSummary.total_cancelled ?? effectiveSummary.cancelledOrders ?? effectiveSummary.cancelled_orders) ||
    districts.reduce((sum, district) => sum + district.cancelledOrders, 0);
  const pendingOrders =
    toNumber(effectiveSummary.pendingOrders ?? effectiveSummary.pending_orders) ||
    districts.reduce((sum, district) => sum + district.pendingOrders, 0);
  const totalRevenue =
    toNumber(effectiveSummary.totalRevenue ?? effectiveSummary.total_revenue ?? effectiveSummary.revenue) ||
    districts.reduce((sum, district) => sum + district.revenue, 0);
  const activeCouriers =
    toNumber(effectiveSummary.activeCouriers ?? effectiveSummary.active_couriers) ||
    districts.reduce((sum, district) => sum + district.activeCouriers, 0);
  const successRate =
    toNumber(effectiveSummary.successRate ?? effectiveSummary.success_rate) ||
    Math.round(resolvedSuccessRate(totalDelivered, totalCancelled));
  const regionSato = region.satoCode ?? region.sato_code;
  const couriers = normalizeRegionCouriers(source);

  return {
    id: String(region.id ?? source.id ?? source.region_id ?? stats.region_id ?? ""),
    name: String(region.name ?? source.name ?? source.region_name ?? stats.region_name ?? ""),
    summary: {
      totalOrders,
      totalDelivered,
      totalCancelled,
      totalRevenue,
      pendingOrders,
      activeCouriers,
      successRate,
    },
    districts,
    ...(regionSato ? { satoCode: String(regionSato) } : {}),
    ...(couriers ? { couriers } : {}),
  };
};

/**
 * `GET region/my/district-stats` (kuryer va menejer, uherIk8r): so'rovchining O'Z viloyati, tumanlar
 * kesimida. Viloyat serverda aniqlanadi; biriktirilmagan bo'lsa `region: null` (200).
 */
/**
 * aLx7Di99: raqamlar kimning kesimida — kuryer (o'z buyurtmalari) yoki menejer filiali. Eski backend
 * `scope` bermaydi — `null` (sarlavha viloyat matniga qaytadi).
 */
export type MyRegionStatsScope =
  | { type: "courier" }
  | { type: "branch"; branchId: string; branchName: string | null };

export interface MyRegionDistrictStats {
  region: { id: string; name: string; satoCode?: string } | null;
  scope: MyRegionStatsScope | null;
  /** Menejerga filial biriktirilmagan (backend: 200, `region: null`, «Sizga filial biriktirilmagan»). */
  noBranch?: boolean;
  /** `region` bor bo'lsa — viloyat va uning BARCHA tumanlari (0 buyurtmalilari ham). */
  detail: RegionDetailStats | null;
}

const normalizeMyStatsScope = (value: unknown): MyRegionStatsScope | null => {
  const scope = asRecord(value);
  if (scope.type === "courier") return { type: "courier" };
  if (scope.type === "branch") {
    const name = typeof scope.branch_name === "string" ? scope.branch_name.trim() : "";
    return { type: "branch", branchId: String(scope.branch_id ?? ""), branchName: name || null };
  }
  return null;
};

export const normalizeMyRegionDistrictStats = (payload: unknown): MyRegionDistrictStats => {
  const source = unwrapRegionDetail(payload);
  const region = asRecord(source.region);
  const scope = normalizeMyStatsScope(source.scope);
  const id = region.id ?? region.region_id;
  if (id == null || id === "") {
    const message = asRecord(payload).message;
    const noBranch = typeof message === "string" && /filial biriktirilmagan/i.test(message);
    return { region: null, scope, detail: null, ...(noBranch ? { noBranch } : {}) };
  }
  const satoCode = region.satoCode ?? region.sato_code;
  const regionScope = {
    id: String(id),
    name: String(region.name ?? ""),
    ...(satoCode ? { satoCode: String(satoCode) } : {}),
  };
  const detail = normalizeRegionDetailStats({ ...source, region: regionScope });
  return {
    region: regionScope,
    scope,
    detail: { ...detail, id: regionScope.id, name: regionScope.name },
  };
};

export const normalizeDistrictCatalog = (payload: unknown): DistrictCatalogItem[] => {
  const response = asRecord(payload);
  const firstData = response.data;
  const firstRecord = asRecord(firstData);
  const secondData = firstRecord.data;
  const source = unwrapRegionDetail(payload);
  const districts =
    [
      payload,
      firstData,
      secondData,
      response.districts,
      response.district,
      response.items,
      firstRecord.districts,
      firstRecord.district,
      firstRecord.items,
      source.districts,
      source.district,
      source.items,
      source.data,
    ].find(Array.isArray) ?? [];

  return districts
    .map((value): DistrictCatalogItem | null => {
      const district = asRecord(value);
      const id = district.id ?? district.district_id ?? district.districtId;
      const name = district.name ?? district.district_name ?? district.districtName;
      if (id == null || !name) return null;

      return {
        id: String(id),
        name: String(name),
        satoCode:
          district.sato_code || district.satoCode
            ? String(district.sato_code ?? district.satoCode)
            : undefined,
        regionId:
          district.region_id || district.regionId
            ? String(district.region_id ?? district.regionId)
            : undefined,
      };
    })
    .filter((district): district is DistrictCatalogItem => Boolean(district));
};

export const mergeRegionDistrictStats = (
  detail: RegionDetailStats | null | undefined,
  catalog: DistrictCatalogItem[],
  region: { id?: string; name?: string } = {},
): RegionDetailStats | null => {
  if (!detail && catalog.length === 0) return null;

  const statsById = new Map(
    (detail?.districts ?? []).map((district) => [district.id, district]),
  );
  const districts = catalog.length
    ? catalog.map((district) => {
        const stats = statsById.get(district.id);
        return {
          id: district.id,
          name: stats?.name || district.name,
          satoCode: stats?.satoCode || district.satoCode,
          totalOrders: stats?.totalOrders ?? 0,
          deliveredOrders: stats?.deliveredOrders ?? 0,
          cancelledOrders: stats?.cancelledOrders ?? 0,
          pendingOrders: stats?.pendingOrders ?? 0,
          successRate: stats?.successRate ?? 0,
          revenue: stats?.revenue ?? 0,
          activeCouriers: stats?.activeCouriers ?? 0,
        };
      })
    : detail?.districts ?? [];

  return {
    id: detail?.id || region.id || "",
    name: detail?.name || region.name || "",
    summary: detail?.summary ?? {
      totalOrders: 0,
      totalDelivered: 0,
      totalCancelled: 0,
      totalRevenue: 0,
      pendingOrders: 0,
      activeCouriers: 0,
      successRate: 0,
    },
    districts,
  };
};

/** Flat RegionItem[] → xarita kutadigan {id, name, stats}[]. */
export const toRegionMapItems = (regions: RegionItem[]): RegionMapItem[] =>
  regions.map((r) => ({
    id: r.id,
    name: r.name,
    stats: {
      districtCount: r.districtCount,
      activeCouriers: r.activeCouriers,
      orderCount: r.ordersCount,
      deliveredOrders: r.deliveredOrders,
      cancelledOrders: r.cancelledOrders,
      pendingOrders: r.pendingOrders,
      totalRevenue: r.totalRevenue,
      successRate: r.successRate,
    },
  }));

/** Hudud statistikasi kalit prefiksi (umumiy, viloyat tafsiloti, o'z tumanlari) — bo'lim «Qayta urinish»i (QKCeGZ3N). */
export const REGION_STATS_QUERY_KEY = ["region-stats"] as const;

/** Hudud statistikasini olib, normallashtirilgan holda qaytaruvchi hook. */
export const useRegionStats = (
  params?: { startDate?: string; endDate?: string },
  enabled = true,
) =>
  useQuery({
    queryKey: [...REGION_STATS_QUERY_KEY, params],
    queryFn: async () => {
      const res = await api.get(API_ENDPOINTS.REGIONS.STATS_ALL, { params });
      const detail = normalizeRegionDetailStats(res.data);
      return {
        regions: unwrapRegions(res.data),
        summary: normalizeSummary(res.data),
        scopedDetail:
          detail.id || detail.name || detail.districts.length > 0
            ? detail
            : null,
      };
    },
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    // Har iste'molchi xatoni o'zi ko'rsatadi (`ErrorState`) — global xabar takrorlanmaydi.
    meta: { silentError: true },
  });

export const useRegionDetailStats = (
  regionId: string,
  params?: { startDate?: string; endDate?: string; courier_id?: string; branch_id?: string },
  enabled = true,
) =>
  useQuery({
    queryKey: [...REGION_STATS_QUERY_KEY, "detail", regionId, params],
    queryFn: async () => {
      const res = await api.get(API_ENDPOINTS.REGIONS.STATS_BY_ID(regionId), { params });
      return normalizeRegionDetailStats(res.data);
    },
    enabled: enabled && Boolean(regionId),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    // Har iste'molchi xatoni o'zi ko'rsatadi (`ErrorState`) — global xabar takrorlanmaydi.
    meta: { silentError: true },
  });

export const useRegionDistrictCatalog = (
  regionId: string,
  enabled = true,
  options?: SilentErrorOption,
) =>
  useQuery({
    queryKey: ["region-district-catalog", regionId],
    queryFn: async () => {
      const res = await api.get(API_ENDPOINTS.DISTRICTS.BASE, {
        params: { region_id: regionId },
      });
      return normalizeDistrictCatalog(res.data).filter(
        (district) => !district.regionId || district.regionId === regionId,
      );
    },
    enabled: enabled && Boolean(regionId),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    // Iste'molchi xatoni o'zi ko'rsatsa (`{ silentError: true }`) — global xabar (xom backend matni) chiqmaydi.
    ...silentErrorMeta(options),
  });

/**
 * Kuryer va menejerning o'z viloyati, tumanlar kesimida (`GET region/my/district-stats`). `stats/all`
 * kuryerga 403 (o'tish davri flagisiz) — scoped `/regions` faqat shu endpointni ishlatadi.
 */
export const useMyRegionDistrictStats = (
  params?: { startDate?: string; endDate?: string },
  enabled = true,
) =>
  useQuery({
    queryKey: [...REGION_STATS_QUERY_KEY, "my-district-stats", params],
    queryFn: async () => {
      const res = await api.get(API_ENDPOINTS.REGIONS.MY_DISTRICT_STATS, { params });
      return normalizeMyRegionDistrictStats(res.data);
    },
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    // Har iste'molchi xatoni o'zi ko'rsatadi (`ErrorState`) — global xabar takrorlanmaydi.
    meta: { silentError: true },
  });
