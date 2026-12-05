import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";
import { integrationKeys } from "./index";
import { metricsKey } from "./metrics";

/**
 * SAYTGA STATUS YUBORISH — navbat hodisalari, qayta yuborish va «Status sinovi» (backend 2026-12-03).
 *
 * Elchi'dagi hodisa (sotildi, bekor, qaytarildi, kutilmoqda) saytga `sync_queue` orqali ketadi. Bu modul sayt
 * sahifasining «Status yuborish» tabi va «Ulanishni tekshirish» oynasi uchun:
 *   GET  integrations/:id/sync-events  — ro'yxat, sanoqlar, sahifalash
 *   POST integrations/:id/retry        — bitta (`queue_id`) yoki barcha yetmaganlarni qayta yuborish
 *   POST integrations/:id/retry-many   — tanlanganlarni qayta yuborish
 *   POST integrations/:id/status-test  — bitta haqiqiy status so'rovi (navbatsiz)
 */

/** Saytga yuboriladigan hodisalar (ega qarori: «To'landi» saytga yuborilmaydi). */
export type SiteSyncAction = "sold" | "canceled" | "rollback" | "waiting";

export const SITE_SYNC_ACTIONS: readonly SiteSyncAction[] = ["sold", "canceled", "rollback", "waiting"];

/** Ro'yxat filtri — backend guruhlari: yetdi (`completed`), yetmadi (`failed`), navbatda (`pending`, `processing`). */
export type SiteSyncFilter = "delivered" | "failed" | "queued";

/** Hodisaning yakuniy holati (backend `status` → guruh). Noma'lum holat — `null`. */
export const syncGroupOf = (status: string | null | undefined): SiteSyncFilter | null => {
  const value = String(status ?? "").toLowerCase();
  if (value === "completed" || value === "success") return "delivered";
  if (value === "failed" || value === "permanently_failed") return "failed";
  if (value === "pending" || value === "processing") return "queued";
  return null;
};

/** Buyurtma xulosasi (gateway `order.summary_by_ids`) — topilmasa `null`. */
export type SyncEventOrder = {
  id: string;
  order_number: string | number | null;
  status: string | null;
  total_price: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  region_name: string | null;
  district_name: string | null;
};

export type SyncEvent = {
  id: string;
  order_id: string | null;
  external_order_id: string | null;
  action: string;
  new_status: string | null;
  /** Saytga ketgan (yoki ketadigan) qiymat — `completed`, `12` … */
  external_status: string | null;
  status: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  synced_at: string | null;
  next_retry_at: string | null;
  created_at: string | null;
  order: SyncEventOrder | null;
};

export type SyncEventCounts = { all: number; delivered: number; failed: number; queued: number };

export type SyncEventsPage = {
  items: SyncEvent[];
  counts: SyncEventCounts;
  meta: { page: number; limit: number; total: number; totalPages: number };
};

export type SyncEventsParams = { status?: SiteSyncFilter; page?: number; limit?: number };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const text = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const out = String(value).trim();
  return out ? out : null;
};

const count = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
};

const readOrder = (value: unknown): SyncEventOrder | null => {
  const r = record(value);
  const id = text(r.id);
  if (!id) return null;
  const total = Number(r.total_price);
  return {
    id,
    order_number: (r.order_number as string | number | null | undefined) ?? null,
    status: text(r.status),
    total_price: Number.isFinite(total) ? total : null,
    customer_name: text(r.customer_name),
    customer_phone: text(r.customer_phone),
    region_name: text(r.region_name),
    district_name: text(r.district_name),
  };
};

/**
 * Javobni o'qiydi. Qobiq soni marshrutga qarab farq qiladi (`{ data: { items } }` yoki `{ data: { data: { items } } }`),
 * yo'q maydon — xavfsiz sukut (sanoq 0, matn `null`).
 */
export const normalizeSyncEvents = (raw: unknown): SyncEventsPage => {
  const outer = record(record(raw).data);
  const body = Array.isArray(outer.items) ? outer : record(outer.data);
  const items = (Array.isArray(body.items) ? body.items : []).map((item): SyncEvent => {
    const r = record(item);
    return {
      id: String(r.id ?? ""),
      order_id: text(r.order_id),
      external_order_id: text(r.external_order_id),
      action: String(r.action ?? ""),
      new_status: text(r.new_status),
      external_status: text(r.external_status),
      status: String(r.status ?? ""),
      attempts: count(r.attempts),
      max_attempts: count(r.max_attempts) || 4,
      last_error: text(r.last_error),
      synced_at: text(r.synced_at),
      next_retry_at: text(r.next_retry_at),
      created_at: text(r.created_at),
      order: readOrder(r.order),
    };
  });
  const c = record(body.counts);
  const m = record(body.meta);
  const limit = count(m.limit) || 20;
  const total = count(m.total);
  return {
    items,
    counts: { all: count(c.all), delivered: count(c.delivered), failed: count(c.failed), queued: count(c.queued) },
    meta: {
      page: count(m.page) || 1,
      limit,
      total,
      totalPages: count(m.totalPages) || Math.max(1, Math.ceil(total / limit)),
    },
  };
};

/** Kalit `integrations` ildizi ostida — ulanish saqlanganda (`integrationKeys.all`) ro'yxat ham eskiradi. */
export const syncEventsKey = (id: string | number, params: SyncEventsParams = {}) =>
  [...integrationKeys.all, "sync-events", String(id), params] as const;

export const useSiteSyncEvents = (
  id: string | number | undefined,
  params: SyncEventsParams,
  options?: SilentErrorOption & { enabled?: boolean },
) =>
  useQuery({
    queryKey: syncEventsKey(id ?? "", params),
    queryFn: () =>
      api
        .get(API_ENDPOINTS.INTEGRATIONS.SYNC_EVENTS(id as string | number), {
          params: {
            ...(params.status ? { status: params.status } : {}),
            page: params.page ?? 1,
            limit: params.limit ?? 20,
          },
        })
        .then((res) => normalizeSyncEvents(res.data)),
    enabled: Boolean(id) && (options?.enabled ?? true),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    refetchOnWindowFocus: false,
    retry: false,
    ...silentErrorMeta(options),
  });

/** Qayta yuborishdan keyin: hodisalar ro'yxati (barcha sayt va filtrlar) va 24 soatlik metrika. */
const invalidateSyncViews = (client: QueryClient) =>
  Promise.all([
    client.invalidateQueries({ queryKey: [...integrationKeys.all, "sync-events"] }),
    client.invalidateQueries({ queryKey: metricsKey }),
  ]);

export type RetryResult = { requeued: number; skipped: number };

const readRetry = (raw: unknown, fallbackRequeued: number): RetryResult => {
  const outer = record(record(raw).data);
  const body = "requeued" in outer || "skipped" in outer ? outer : record(outer.data);
  return {
    requeued: "requeued" in body ? count(body.requeued) : fallbackRequeued,
    skipped: count(body.skipped),
  };
};

/** Tanlangan yetmagan statuslarni qayta yuborish (`retry-many`). */
export const useRetrySyncMany = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, queueIds }: { id: string | number; queueIds: string[] }) =>
      api
        .post(API_ENDPOINTS.INTEGRATIONS.RETRY_MANY(id), { queue_ids: queueIds })
        .then((res) => readRetry(res.data, queueIds.length)),
    onSettled: () => invalidateSyncViews(client),
  });
};

/**
 * Bitta (`queueId`) yoki shu saytning BARCHA yetmagan statuslarini qayta yuborish (`retry`). Javob shakli eski
 * endpointniki — sanoq bo'lmasa `requeued` noma'lum (`null`).
 */
export const useRetrySiteSync = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, queueId }: { id: string | number; queueId?: string }) =>
      api.post(API_ENDPOINTS.INTEGRATIONS.RETRY(id), queueId ? { queue_id: queueId } : {}).then((res) => res.data),
    onSettled: () => invalidateSyncViews(client),
  });
};

/** «Status sinovi» natijasi: nima yuborildi va sayt nima dedi. */
export type StatusTestResult = {
  ok: boolean;
  request: { method: string; endpoint: string; body: unknown } | null;
  error: string | null;
  response: unknown;
};

export const readStatusTest = (raw: unknown): StatusTestResult => {
  const outer = record(record(raw).data);
  const body = "ok" in outer ? outer : record(outer.data);
  const request = record(body.request);
  return {
    ok: body.ok === true,
    request:
      text(request.method) || text(request.endpoint)
        ? {
            method: String(request.method ?? "").toUpperCase(),
            endpoint: String(request.endpoint ?? ""),
            body: request.body ?? null,
          }
        : null,
    error: text(body.error),
    response: body.response ?? null,
  };
};

export const useSiteStatusTest = () =>
  useMutation({
    mutationFn: ({ id, externalOrderId, action }: { id: string | number; externalOrderId: string; action?: SiteSyncAction }) =>
      api
        .post(API_ENDPOINTS.INTEGRATIONS.STATUS_TEST(id), {
          external_order_id: externalOrderId,
          ...(action ? { action } : {}),
        })
        .then((res) => readStatusTest(res.data)),
  });
