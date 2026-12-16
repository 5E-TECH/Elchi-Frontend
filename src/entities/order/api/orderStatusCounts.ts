import { useEffect, useState, useSyncExternalStore } from "react";
import { hashKey, useQuery } from "@tanstack/react-query";
import { api } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";
import type { OrderListParams } from "../types/order";

/**
 * BUYURTMA HOLAT TABLARI SONLARI — `GET /orders/status-counts` (GaBIPi3Z, FRONTEND_CHANGELOG 2026-10-26).
 *
 * - Filtrlar va rol doirasi `GET /orders` bilan aynan bir xil; `status` / `page` / `limit` / `sort_*` e'tiborsiz —
 *   shuning uchun kalitga ham kirmaydi (`toStatusCountsParams`): tab yoki sahifa almashsa qayta so'ralmaydi.
 * - `paid` = `paid` + `partly_paid`, `cancelled` = `cancelled` + `cancelled (sent)` — `ORDER_STATUS_TABS` bilan bir xil.
 * - `returned_to_market` — «Marketga topshirildi» tabi = `GET /orders?cancel_stage=market` soni (FRONTEND_CHANGELOG
 *   2026-11-10). Eski backend javobida yo'q — `null`, tab sonsiz chiziladi (xom `by_status.returned_to_market` ro'yxat
 *   bilan mos emas: omborga qaytganlar bor, F4 dan oldingi market qo'lidagi `closed` yo'q); boshqa tablar sonlari
 *   qoladi.
 * - `new_incoming` — «Qabul va yaratish» badge'i (ro'yxat filtrlariga bog'liq emas, filtrsiz so'raladi); `null` —
 *   bu bo'lim yo'q rollarda (operator, kuryer, logist) → badge chiqmaydi.
 * - Kalit `["orders", "status-counts", params]` — `["orders"]` prefiksi ostida: buyurtma amallari (sotish, bekor,
 *   qabul, yaratish …) va jonli kanal hodisasi ro'yxat bilan birga sonlarni ham yangilaydi. Filtrsiz kalit
 *   (`{}`) — yon menyu badge'i va filtrsiz `/orders` tablari bitta so'rovni ulashadi.
 * - Yordamchi so'rov: xato global xabar bermaydi (`silentError`) — sonlar chizilmaydi yoki eskisi qoladi.
 */

export type OrderStatusCountKey =
  | "all"
  | "new"
  | "received"
  | "on_the_road"
  | "waiting"
  | "sold"
  | "paid"
  | "cancelled"
  | "returned_to_market";

export const ORDER_STATUS_COUNT_KEYS: readonly OrderStatusCountKey[] = [
  "all",
  "new",
  "received",
  "on_the_road",
  "waiting",
  "sold",
  "paid",
  "cancelled",
  "returned_to_market",
];

/** Keyin qo'shilgan kalitlar: eski backend javobida yo'q — `null` (o'sha tab sonsiz), butun javob rad etilmaydi. */
type OptionalCountKey = "returned_to_market";
const OPTIONAL_COUNT_KEYS: ReadonlySet<OrderStatusCountKey> = new Set<OptionalCountKey>(["returned_to_market"]);

export type OrderStatusCounts = Record<Exclude<OrderStatusCountKey, OptionalCountKey>, number> &
  Record<OptionalCountKey, number | null> & {
    /** «Qabul va yaratish» badge'i; `null` — bu rolda bo'lim yo'q. */
    new_incoming: number | null;
    /**
     * «Omborga qaytdi» tabi (ega 2026-12-16, BE #936): yuqori darajadagi `returned_to_warehouse` (doim son, 0 ham);
     * yo'q bo'lsa — `by_status.returned_to_warehouse` (u yerda faqat > 0 keladi). Ikkalasi ham yo'q (eski backend) —
     * `null`, tab yashiriladi. Top-level `returned_to_market` ularsiz.
     */
    returned_to_warehouse: number | null;
    /**
     * «Tasdiqlanmagan» tabi (ega 2026-12-09): market guruhida tasdiq kutayotgan bot buyurtmalari — `by_status.created`
     * (GROUP BY da qatori bo'lmasa 0). `by_status` yo'q (eski javob) — `null`, tab sonsiz.
     */
    created: number | null;
  };

export const ORDER_STATUS_COUNTS_QUERY_KEY = ["orders", "status-counts"] as const;

/** Ro'yxat bilan birga yangilanish oralig'i (OR-1 — `ORDERS_REFRESH_INTERVAL_MS` bilan bir xil). */
export const ORDER_STATUS_COUNTS_REFRESH_MS = 60_000;

const toCount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : null;
};

/** `successRes` konverti (`{ data: {...} }`) → sonlar; shakl boshqacha bo'lsa `null` (tablar sonsiz chiziladi). */
export const parseOrderStatusCounts = (body: unknown): OrderStatusCounts | null => {
  const root = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const data =
    root?.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null;
  if (!data) return null;
  const counts = {} as Record<OrderStatusCountKey, number | null>;
  for (const key of ORDER_STATUS_COUNT_KEYS) {
    const value = toCount(data[key]);
    if (value === null && !OPTIONAL_COUNT_KEYS.has(key)) return null;
    counts[key] = value;
  }
  const byStatus =
    data.by_status && typeof data.by_status === "object" && !Array.isArray(data.by_status)
      ? (data.by_status as Record<string, unknown>)
      : null;
  return {
    ...(counts as OrderStatusCounts),
    new_incoming: toCount(data.new_incoming),
    created: byStatus ? (toCount(byStatus.created) ?? 0) : null,
    returned_to_warehouse: toCount(data.returned_to_warehouse) ?? (byStatus ? toCount(byStatus.returned_to_warehouse) : null),
  };
};

/** `GET /orders` parametrlari → sonlar so'rovi parametrlari: holat, sahifa va saralash olib tashlanadi. */
export const toStatusCountsParams = (params: OrderListParams): OrderListParams => {
  const rest: OrderListParams = { ...params };
  delete rest.status;
  delete rest.page;
  delete rest.limit;
  delete rest.sort_by;
  delete rest.sort_dir;
  delete rest.fetch_all;
  return rest;
};

export const orderStatusCountsQueryKey = (params: OrderListParams) =>
  [...ORDER_STATUS_COUNTS_QUERY_KEY, toStatusCountsParams(params)] as const;

// Yordamchi, har daqiqada o'zi so'raladigan so'rov: javobsizlikda ham global «Internet aloqasi yo'q» ochilmaydi
// (`silentNetworkError`, 2026-11-20) — holat belgilanadi, xabarni ro'yxatning o'z so'rovi beradi.
const fetchOrderStatusCounts = (params: OrderListParams) =>
  api
    .get(API_ENDPOINTS.ORDERS.STATUS_COUNTS, { params: toStatusCountsParams(params), silentNetworkError: true })
    .then((res) => parseOrderStatusCounts(res.data));

/**
 * BITTA TAYMER (review): filtrsiz `/orders` tablari va yon menyu badge'i bitta so'rovni (`{}` kaliti) ulashadi.
 * Ikkalasi o'z `refetchInterval` ini qo'ysa, React Query har kuzatuvchiga alohida taymer ochadi — bitta so'rov uchun
 * ikki 60 s lik taymer. Shu kalitni davriy so'rashni xohlagan kuzatuvchilardan faqat BIRINCHISI (egasi) taymer
 * qo'yadi; u ketsa yoki to'xtasa (sahifada oyna ochiq — `refreshPaused`), navbatdagisi egalikni oladi.
 */
const pollOwners = new Map<string, symbol[]>();
const pollListeners = new Set<() => void>();
const emitPollOwners = () => pollListeners.forEach((listener) => listener());
const subscribePollOwners = (listener: () => void) => {
  pollListeners.add(listener);
  return () => {
    pollListeners.delete(listener);
  };
};

const useSharedRefetchInterval = (key: string, interval: number | false): number | false => {
  const [token] = useState(() => Symbol("status-counts-poller"));
  const wants = interval !== false && interval > 0;
  useEffect(() => {
    if (!wants) return undefined;
    pollOwners.set(key, [...(pollOwners.get(key) ?? []), token]);
    emitPollOwners();
    return () => {
      const rest = (pollOwners.get(key) ?? []).filter((item) => item !== token);
      if (rest.length) pollOwners.set(key, rest);
      else pollOwners.delete(key);
      emitPollOwners();
    };
  }, [key, token, wants]);
  const isOwner = useSyncExternalStore(subscribePollOwners, () => pollOwners.get(key)?.[0] === token);
  return wants && isOwner ? interval : false;
};

type StatusCountsOptions = {
  enabled?: boolean;
  refetchInterval?: number | false;
  refetchOnWindowFocus?: boolean;
};

/**
 * `/orders` holat tablari sonlari — ro'yxat filtrlari bilan. Filtr almashganda yangi javob kelguncha oldingi sonlar
 * turadi (`isPlaceholderData` — sahifa ularni xira, `countBusy` qiladi).
 */
export const useOrderStatusCounts = (params: OrderListParams, options: StatusCountsOptions = {}) => {
  const queryKey = orderStatusCountsQueryKey(params);
  const enabled = options.enabled ?? true;
  const refetchInterval = useSharedRefetchInterval(hashKey(queryKey), enabled ? (options.refetchInterval ?? false) : false);
  return useQuery({
    queryKey,
    queryFn: () => fetchOrderStatusCounts(params),
    enabled,
    placeholderData: (previous) => previous,
    refetchInterval,
    // Berilgan bo'lsa aniq (to'xtatilganda `false`) — global sukutga tayanmaydi.
    ...(options.refetchOnWindowFocus !== undefined ? { refetchOnWindowFocus: options.refetchOnWindowFocus } : {}),
    meta: { silentError: true },
  });
};

/**
 * «Qabul va yaratish» badge'i — filtrsiz `GET /orders/status-counts` ning `new_incoming` i. `null` — badge yo'q
 * (bo'lim yo'q rol, so'rov yiqildi yoki hali kelmadi).
 */
export const useNewIncomingOrdersCount = (enabled: boolean): number | null => {
  const queryKey = orderStatusCountsQueryKey({});
  // Filtrsiz `/orders` ochiq bo'lsa taymer bitta (`useSharedRefetchInterval`) — ikkinchi 60 s lik so'rov yo'q.
  const refetchInterval = useSharedRefetchInterval(hashKey(queryKey), enabled ? ORDER_STATUS_COUNTS_REFRESH_MS : false);
  const query = useQuery({
    queryKey,
    queryFn: () => fetchOrderStatusCounts({}),
    enabled,
    refetchInterval,
    meta: { silentError: true },
  });
  return enabled ? (query.data?.new_incoming ?? null) : null;
};
