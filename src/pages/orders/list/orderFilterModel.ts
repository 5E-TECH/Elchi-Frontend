import { CANCEL_RETURN_STAGE_ORDER, ORDER_STATUSES, RETURNED_TO_WAREHOUSE, toOrderSearchTerm } from "../../../entities/order";
import type { CancelReturnStage } from "../../../entities/order";
import type {
  CashHandoverFilter,
  CourierHoldFilter,
  DeliveryType,
  OrderFulfillmentSource,
  OrderListParams,
  OrderListStatus,
} from "../../../entities/order/types/order";
import { getThisMonthRange, getThisWeekRange, getTodayRange } from "../../../shared/lib/dateRange";
import { isMarketSideRole } from "../../../entities/user/lib/role";
import { hidesMarketMoney } from "../../../entities/order/model/marketMoney";
import { canViewCourierHold, isCourierHoldFilter } from "../../../entities/orders/courierHold";
import { canFilterCashHandover, isCashHandoverFilter } from "../../../entities/orders/handover";
import {
  ORDER_OVERDUE_HOLDER_URL_KEY,
  ORDER_OVERDUE_URL_KEY,
  canViewOrderOverdue,
  parseOrderOverdueHolder,
  parseOrderOverdueHours,
  type OrderOverdueHolder,
  type OrderOverdueHours,
} from "../../../entities/orders/orderOverdue";

/**
 * «Buyurtmalar» ro'yxati filtrlari — sof mantiq (UI'siz): URL kalitlari, holat tablari, API parametrlari,
 * faol filtrlar soni. `OrderFilters.tsx` (asboblar qatori, panel, chiplar), telefon varaqasi
 * (`OrderFiltersSheet.tsx`) va sahifa (`pages/orders/index.tsx`) bir xil qoidani ishlatsin.
 */

// ── URL / Redux kalitlari (UserListPage patterndek) ───────────────────────
export const ORDER_FILTER_KEYS = {
  marketId: "orderMarketId",
  branchId: "orderBranchId",
  regionId: "orderRegionId",
  districtId: "orderDistrictId",
  courierId: "orderCourierId",
  status: "orderStatus",
  deliveryType: "where_deliver",
  dateFrom: "startDay",
  dateTo: "endDay",
  search: "orderSearch",
  /** 6kHnNH9j: manba — `WAREHOUSE` (ombordan) yoki `HQ` (API param bilan bir xil nom). */
  fulfillmentSource: "fulfillment_source",
  /** onXzDc5n: «Kuryerda turgan vaqti» — `near_48` · `over_48` · `over_72` · `any` (API param bilan bir xil nom). */
  courierHold: "courier_hold",
  /** Ega 2026-12-18: «Pul holati» — `open` · `partial` · `handed` (API param bilan bir xil nom, BE #973). */
  cashHandover: "cash_handover",
  /** Ega 2026-12-23: «Limitdan oshganlar» rejimi — `24` · `48` · `72` soat (API param bilan bir xil nom). */
  overdue: ORDER_OVERDUE_URL_KEY,
  /** «Limitdan oshganlar» ichida: qayerda turgani — `COURIER` · `BRANCH` · `HQ` (API param bilan bir xil nom). */
  overdueHolder: ORDER_OVERDUE_HOLDER_URL_KEY,
} as const;

export const ORDER_STATUS_URL_KEY = "status";
/** BG4 (vOczoOUE 2-bosqich): «Bekor qilingan» tabidagi bosqich chipi — API param bilan bir xil nom. */
export const ORDER_CANCEL_STAGE_URL_KEY = "cancel_stage";

const CANCEL_STAGES = new Set<string>(CANCEL_RETURN_STAGE_ORDER);
/** URL'dagi `cancel_stage` — faqat ma'lum bosqich (backend noma'lumiga 400 beradi); boshqasi — bo'sh. */
export const parseCancelStage = (value: unknown): CancelReturnStage | "" => {
  const stage = typeof value === "string" ? value.trim().toLowerCase() : "";
  return CANCEL_STAGES.has(stage) ? (stage as CancelReturnStage) : "";
};
/** Eski holat kaliti (`orderStatus`) — o'qiladi, yozishda tozalanadi. */
export const LEGACY_ORDER_STATUS_URL_KEY = ORDER_FILTER_KEYS.status;
/** Eski sana kalitlari — o'qiladi, yozishda tozalanadi. */
export const LEGACY_DATE_FROM_KEY = "orderDateFrom";
export const LEGACY_DATE_TO_KEY = "orderDateTo";
/** Telegram bot guruh kartasining eski havolasi (`/orders?search=<id>`, PIJN1lGp gacha) — o'qiladi, `orderSearch` ga ko'chadi. */
export const LEGACY_SEARCH_KEY = "search";

/**
 * «Holat» filtridagi variantlar — maketdagi tartibda (`superadmin-orders-filters-mobile`: Yangi, Yaratilgan,
 * Qabul qilindi, Yo'lda, Kutilmoqda, Sotilgan, To'langan, Qisman to'langan, Bekor qilingan, Yopilgan) va maketda
 * yo'q ikki backend holati o'z guruhida: «Mijoz kutilmoqda» (ega qarori, SllBYhnt) va «Marketga topshirildi»
 * (`status=returned_to_market`; bekor zanjirining yakuni, taklif §5.1 — backend `status` paramining enum'ida bor).
 * «Bekor — jo'natilgan» alohida variant emas — u «Bekor qilingan» tabi bilan birga keladi.
 */
export const FILTER_STATUSES: readonly OrderListStatus[] = [
  "new",
  "created",
  "received",
  "on the road",
  "waiting",
  "waiting_customer",
  "sold",
  "paid",
  "partly_paid",
  "cancelled",
  "returned_to_market",
  // Ega 2026-12-16 (BE #936): ombordan chiqib omborga qaytgan buyurtmalar — virtual holat, «Marketga topshirildi» dan
  // alohida.
  RETURNED_TO_WAREHOUSE,
  "closed",
];

const KNOWN_STATUSES = new Set<string>([...ORDER_STATUSES, RETURNED_TO_WAREHOUSE]);

/** URL dagi `status=a,b` (yoki massiv) → holatlar ro'yxati; noma'lum qiymatlar tashlanadi. */
export const parseStatusValues = (value: unknown): OrderListStatus[] => {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  const result: OrderListStatus[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const status = item.trim();
    if (KNOWN_STATUSES.has(status) && !result.includes(status as OrderListStatus)) result.push(status as OrderListStatus);
  }
  return result;
};

/** Filtr o'zgarganda faqat «Holat» variantlari qoladi (eski xatti-harakat: `cancelled (sent)` tushadi). */
export const normalizeFilterStatuses = (values: readonly string[]): OrderListStatus[] =>
  FILTER_STATUSES.filter((status) => values.includes(status));

export const isDeliveryType = (value: string): value is DeliveryType => value === "center" || value === "address";

export const isFulfillmentSource = (value: string): value is OrderFulfillmentSource =>
  value === "WAREHOUSE" || value === "HQ";

/** `GET /orders` qabul qiladigan `limit` qiymatlari (gateway `DEFAULT_ALLOWED_LIMITS`, boshqasi — 400). */
export const ORDER_LIST_LIMITS: readonly number[] = [10, 25, 50, 100];

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * URL'dagi sana (`startDay` / `endDay`) — faqat haqiqiy `YYYY-MM-DD`; boshqasi (`?startDay=falonchi`,
 * `2026-02-30`) bo'sh: backend 400 qaytarardi va sahifa hech qachon o'tmaydigan xatoda qolardi (D-08).
 */
export const sanitizeDayParam = (value: string | null | undefined): string => {
  const text = (value ?? "").trim();
  const match = DAY_PATTERN.exec(text);
  if (!match) return "";
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? text : "";
};

/**
 * Qidiruv matni → `search` parametri (D-11): chetlaridagi bo'shliqlar olinadi (faqat bo'shliq — qidiruv yo'q),
 * boshidagi «№» / «#» tashlanadi — ro'yxatda raqam «№53» ko'rinishida, backend esa «53» ni qidiradi.
 */
export const normalizeOrderSearch = (value: string | null | undefined): string =>
  (value ?? "").trim().replace(/^[№#]+\s*/u, "").trim();

// ── Holat tablari (maket: «Barchasi · Yangi · Qabul qilindi · Yo'lda · Kutilmoqda · Sotilgan · To'langan ·
//    Bekor qilingan»; «Marketga topshirildi» — maketda yo'q, ega so'rovi 2026-11-10) ─
export type OrderStatusTabId =
  | "all"
  | "created"
  | "new"
  | "received"
  | "on_the_road"
  | "waiting"
  | "sold"
  | "paid"
  | "cancelled"
  | "returned_to_market"
  | "returned_to_warehouse";

/**
 * Tab → URL `status` qiymati. «To'langan» — to'langan + qisman to'langan, «Bekor qilingan» — bekor qilingan +
 * bekor — jo'natilgan (maketdagi tab `title` lari). «Marketga topshirildi» — URL'da `returned_to_market`, lekin
 * ro'yxat so'rovi `cancel_stage=market` (`buildOrderListParams`): otkaz marketga topshirilgan buyurtmalar — qatordagi
 * «Marketga topshirildi» bosqichi bilan bir (omborga qaytgan ombor buyurtmasi kirmaydi, F4 dan oldingi market
 * qo'lidagi `closed` kiradi). Sahifadagi `Tabs` va filtr hisobi shu jadvaldan.
 */
export const ORDER_STATUS_TABS: ReadonlyArray<{ id: OrderStatusTabId; statuses: readonly OrderListStatus[] }> = [
  { id: "all", statuses: [] },
  // Ega 2026-12-09: Telegram botda yaratilib, market guruhida tasdiq kutayotgan buyurtmalar (faqat market tomoni).
  { id: "created", statuses: ["created"] },
  { id: "new", statuses: ["new"] },
  { id: "received", statuses: ["received"] },
  { id: "on_the_road", statuses: ["on the road"] },
  { id: "waiting", statuses: ["waiting"] },
  { id: "sold", statuses: ["sold"] },
  { id: "paid", statuses: ["paid", "partly_paid"] },
  { id: "cancelled", statuses: ["cancelled", "cancelled (sent)"] },
  { id: "returned_to_market", statuses: ["returned_to_market"] },
  // Ega 2026-12-16 (BE #936): `status=returned_to_warehouse`, son `by_status.returned_to_warehouse`. Soni 0 / noma'lum
  // bo'lsa tab yashiriladi (ombordan ishlamaydigan marketlarda bo'sh tab chiqmasin) — `pages/orders/index.tsx`.
  { id: "returned_to_warehouse", statuses: [RETURNED_TO_WAREHOUSE] },
];

/**
 * Ega 2026-12-07: filial xodimi (menejer, filial, registrator) uchun market to'lovi ko'rinmaydi — backend `paid` /
 * `partly_paid` ni «Sotilgan» deb qaytaradi va `sold` filtri ularni ham oladi; «To'langan» tabi va filtr varianti
 * yashiriladi.
 */
export const visibleOrderStatusTabs = (role: string | null | undefined) =>
  ORDER_STATUS_TABS.filter(
    (tab) =>
      !(hidesMarketMoney(role) && tab.id === "paid") &&
      // «Tasdiqlanmagan» (`created`) — faqat market va uning operatori: Elchi xodimlariga bu buyurtmalar
      // ko'rinmaydi (backend `GET /orders` ularni chiqarib tashlaydi, ega 2026-12-09).
      !(tab.id === "created" && !isMarketSideRole(role)),
  );

export const visibleFilterStatuses = (role: string | null | undefined): readonly OrderListStatus[] =>
  FILTER_STATUSES.filter(
    (status) =>
      !(hidesMarketMoney(role) && (status === "paid" || status === "partly_paid")) &&
      // `created` (market guruhida tasdiqlanmagan) — tabdagidek faqat market tomoniga.
      !(status === "created" && !isMarketSideRole(role)),
  );

/** Holatlar to'plami qaysi tabga aynan mos (tartibsiz); hech biriga mos kelmasa — `null` («Holat» filtridan tanlangan). */
export const matchOrderStatusTab = (statuses: readonly string[]): OrderStatusTabId | null => {
  const unique = new Set(statuses);
  const tab = ORDER_STATUS_TABS.find(
    (item) => item.statuses.length === unique.size && item.statuses.every((status) => unique.has(status)),
  );
  return tab?.id ?? null;
};

// ── Filtr qiymatlari ──────────────────────────────────────────────────────
export type OrderFilterValues = {
  marketId: string;
  branchId: string;
  regionId: string;
  districtId: string;
  courierId: string;
  deliveryType: "" | DeliveryType;
  statuses: OrderListStatus[];
  dateFrom: string;
  dateTo: string;
  /** 6kHnNH9j: «Manba» filtri (`scope.source` bo'lgan rollarda). */
  fulfillmentSource?: "" | OrderFulfillmentSource;
  /** BG4: bekor bosqichi chipi (faqat «Bekor qilingan» tabida). */
  cancelStage?: "" | CancelReturnStage;
  /** onXzDc5n: «Kuryerda turgan vaqti» (`scope.courierHold` bo'lgan rollarda). */
  courierHold?: "" | CourierHoldFilter;
  /** Ega 2026-12-18: «Pul holati» (`scope.cashHandover` bo'lgan rollarda). */
  cashHandover?: "" | CashHandoverFilter;
  /**
   * Ega 2026-12-23: «Limitdan oshganlar» rejimi (`scope.overdue` bo'lgan rollarda) — panel filtri emas, ro'yxat
   * ko'rinishi: qolgan hamma filtr ustidan ishlaydi.
   */
  overdueHours?: OrderOverdueHours | null;
  /** Rejim ichida: qayerda turgani (bo'sh — hammasi). */
  overdueHolder?: "" | OrderOverdueHolder;
};

export const EMPTY_ORDER_FILTERS: OrderFilterValues = {
  marketId: "",
  branchId: "",
  regionId: "",
  districtId: "",
  courierId: "",
  deliveryType: "",
  statuses: [],
  dateFrom: "",
  dateTo: "",
  fulfillmentSource: "",
  courierHold: "",
  cashHandover: "",
  overdueHours: null,
  overdueHolder: "",
};

/** Rolga qarab qaysi filtrlar ishlaydi — `pages/orders/index.tsx` dagi API parametrlari bilan bir xil qoida. */
export type OrderFilterScope = {
  /** Market tanlovi (superadmin, admin). URL'dan kelgan market esa market rolidan boshqa hamma uchun qo'llanadi. */
  marketSelect: boolean;
  /** Market qiymati qo'llanadi (market rolida — yo'q). */
  market: boolean;
  /** Filial (superadmin, admin). */
  branch: boolean;
  /**
   * Menejer — tuman, qolganlar — viloyat. `none` — market operatori (MO-3): `GET /region` unga yopiq (N11), viloyat
   * filtri backend ruxsatidan keyin.
   */
  area: "region" | "district" | "none";
  /** Kuryer (market va market operatorida — yo'q). */
  courier: boolean;
  /**
   * 6kHnNH9j: «Manba» (Ombordan · HQ orqali) — buyurtmani yaratadigan / ombordan teradigan xodimlar: superadmin, admin,
   * registrator, menejer (ega qarori 10). Market tomonida yo'q — u «Ombordan» belgisini ro'yxatda ko'radi.
   */
  source: boolean;
  /**
   * onXzDc5n: «Kuryerda turgan vaqti» (36–48 · 48–72 · 72 soatdan oshgan · kuryerdagi hammasi) — superadmin, admin,
   * menejer, kuryer, market (backend `COURIER_HOLD_ROLES`; boshqasiga 403).
   */
  courierHold: boolean;
  /**
   * Ega 2026-12-18: «Pul holati» (Topshirilmagan · Qisman · Topshirilgan) — superadmin, admin, menejer, filial, kuryer
   * (backend #973; registrator va market — 403).
   */
  cashHandover: boolean;
  /**
   * Ega 2026-12-23: «Limitdan oshganlar» (sarlavhadagi tugma) — superadmin, admin, menejer, market (backend
   * `ORDER_OVERDUE_ROLES` ichida; registrator va market operatoriga 403).
   */
  overdue: boolean;
};

/**
 * Market tomoni (market va uning operatori, `isMarketSideRole`) — o'z marketi: market va kuryer filtrlari yo'q
 * (backend ro'yxatni tokendagi marketga cheklaydi, boshqa `market_id` — 400).
 */
export const getOrderFilterScope = (role: string | null): OrderFilterScope => {
  const isAdmin = role === "admin" || role === "superadmin";
  const marketSide = isMarketSideRole(role);
  return {
    marketSelect: isAdmin,
    market: !marketSide,
    branch: isAdmin,
    area: role === "manager" ? "district" : role === "market_operator" ? "none" : "region",
    courier: !marketSide,
    source: isAdmin || role === "registrator" || role === "manager",
    courierHold: canViewCourierHold(role),
    cashHandover: canFilterCashHandover(role),
    overdue: canViewOrderOverdue(role),
  };
};

/** Panel filtridagi hudud qiymati (`area` bo'yicha; `none` — yo'q). */
const areaValueOf = (values: Pick<OrderFilterValues, "regionId" | "districtId">, scope: OrderFilterScope) =>
  scope.area === "district" ? values.districtId : scope.area === "region" ? values.regionId : "";

/**
 * `GET /orders` parametrlari — sahifa (`index.tsx` `apiParams`) bilan bir xil qoida (saralashsiz).
 * Telefon varaqasidagi «Natijalarni ko'rsatish (N)» soni shu bilan so'raladi.
 */
export const buildOrderListParams = (
  values: OrderFilterValues & { search?: string },
  role: string | null,
  paging: { page: number; limit: number },
): OrderListParams => {
  const scope = getOrderFilterScope(role);
  const params: OrderListParams = { page: paging.page, limit: paging.limit };

  if (scope.market && values.marketId) params.market_id = values.marketId;
  if (scope.branch && values.branchId) params.branch_id = values.branchId;
  if (scope.area === "district") {
    if (values.districtId) params.district_id = values.districtId;
  } else if (scope.area === "region" && values.regionId) {
    params.region_id = values.regionId;
  }
  if (scope.courier && values.courierId) params.courier_id = values.courierId;

  const statuses = parseStatusValues(values.statuses);
  const cancelStage = parseCancelStage(values.cancelStage);
  // BG4: bosqich filtri holatni o'zi belgilaydi (`market` — `returned_to_market`, tabdagi `cancelled` bilan AND
  // bo'lsa bo'sh chiqardi) — `cancel_stage` berilsa `status` yuborilmaydi. Faqat «Bekor qilingan» tabida.
  if (cancelStage && statuses.length > 0 && statuses.every((status) => status === "cancelled" || status === "cancelled (sent)")) {
    params.cancel_stage = cancelStage;
  } else if (statuses.length === 1 && statuses[0] === "returned_to_market") {
    // «Marketga topshirildi» tabi (ega 2026-11-10): tizimdagi «Marketga topshirildi» bosqichi — xom holat emas
    // (omborga qaytgan ombor buyurtmasisiz, F4 dan oldingi market qo'lidagi `closed` bilan). Tab soni ham shu doira.
    params.cancel_stage = "market";
  } else if (statuses.length > 0) {
    params.status = statuses;
  }
  if (isDeliveryType(values.deliveryType)) params.where_deliver = values.deliveryType;
  if (scope.source && values.fulfillmentSource && isFulfillmentSource(values.fulfillmentSource)) {
    params.fulfillment_source = values.fulfillmentSource;
  }
  if (scope.courierHold && isCourierHoldFilter(values.courierHold)) params.courier_hold = values.courierHold;
  if (scope.cashHandover && isCashHandoverFilter(values.cashHandover)) params.cash_handover = values.cashHandover;
  // «Limitdan oshganlar»: rejim yoqilgan bo'lsa — qolgan filtrlar bilan AND (backend).
  const overdueHours = scope.overdue ? parseOrderOverdueHours(values.overdueHours) : null;
  if (overdueHours) {
    params.overdue = overdueHours;
    const holder = parseOrderOverdueHolder(values.overdueHolder);
    if (holder) params.holder = holder;
  }
  if (values.dateFrom) params.start_day = values.dateFrom;
  if (values.dateTo) params.end_day = values.dateTo;
  // rwAy8Qyk: ro'yxatdagi raqam («EL-100081») bilan qidirish — backend hozircha faqat ichki id'ni oladi.
  if (values.search) params.search = toOrderSearchTerm(values.search);

  return params;
};

/**
 * Panel filtrlari soni («Filtrlar N»): market, filial, viloyat/tuman, kuryer, yetkazish turi, manba, kuryerda turgan
 * vaqti, pul holati va holat (bir nechta holat — bitta filtr). `includeStatus=false` — holat tab bilan ko'rsatilgan (filtr emas).
 * Sana va qidiruv bu songa kirmaydi — ular asboblar qatorida ko'rinib turadi.
 */
export const countPanelFilters = (
  values: OrderFilterValues,
  scope: OrderFilterScope,
  { includeStatus = true }: { includeStatus?: boolean } = {},
): number =>
  Number(scope.market && Boolean(values.marketId)) +
  Number(scope.branch && Boolean(values.branchId)) +
  Number(Boolean(areaValueOf(values, scope))) +
  Number(scope.courier && Boolean(values.courierId)) +
  Number(Boolean(values.deliveryType)) +
  Number(scope.source && Boolean(values.fulfillmentSource)) +
  Number(scope.courierHold && isCourierHoldFilter(values.courierHold)) +
  Number(scope.cashHandover && isCashHandoverFilter(values.cashHandover)) +
  Number(includeStatus && values.statuses.length > 0);

export const hasDateRange = (values: Pick<OrderFilterValues, "dateFrom" | "dateTo">) =>
  Boolean(values.dateFrom || values.dateTo);

// ── Telefon varaqasidagi «Sana» segmenti ──────────────────────────────────
export type QuickPeriod = "today" | "week" | "month" | "all";

export const QUICK_PERIODS: readonly QuickPeriod[] = ["today", "week", "month", "all"];

/** Davr → oraliq (`shared/lib/dateRange` — sana maydonining tez tanlovi bilan bir xil); «Barchasi» — sana filtri yo'q. */
export const getQuickPeriodRange = (period: QuickPeriod): { from: string; to: string } => {
  switch (period) {
    case "today":
      return getTodayRange();
    case "week":
      return getThisWeekRange();
    case "month":
      return getThisMonthRange();
    case "all":
      return { from: "", to: "" };
  }
};

const isQuickPeriodRange = (period: QuickPeriod, from: string, to: string) => {
  const range = getQuickPeriodRange(period);
  return range.from === from && range.to === to;
};

/**
 * Oraliq qaysi davrga aynan mos; qo'lda tanlangan oraliq — `null` (segmentda hech biri tanlanmagan). `chosen` —
 * bosilgan tugma: oraliq unga teng ekan o'zi qaytadi (dushanba «Bu hafta», oyning 1-kuni «Bu oy» = «Bugun» oralig'i).
 */
export const matchQuickPeriod = (from: string, to: string, chosen: QuickPeriod | null = null): QuickPeriod | null => {
  if (chosen && isQuickPeriodRange(chosen, from, to)) return chosen;
  return QUICK_PERIODS.find((period) => isQuickPeriodRange(period, from, to)) ?? null;
};

/** `GET /orders` javobidagi umumiy son (sahifa bilan bir xil shakllar); bo'lmasa — `null`. */
export const readOrdersTotal = (payload: unknown): number | null => {
  const response = payload as
    | {
        total?: unknown;
        meta?: { total?: unknown };
        pagination?: { total?: unknown };
        data?: { total?: unknown; meta?: { total?: unknown }; pagination?: { total?: unknown } };
      }
    | undefined;
  const raw =
    response?.total ??
    response?.meta?.total ??
    response?.pagination?.total ??
    response?.data?.total ??
    response?.data?.meta?.total ??
    response?.data?.pagination?.total;
  const total = Number(raw);
  return raw !== undefined && raw !== null && Number.isFinite(total) && total >= 0 ? Math.floor(total) : null;
};
