import axios from "axios";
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
 *   POST integrations/:id/sync/never-sent/enqueue — «Yuborilmagan eski buyurtmalar»ni navbatga qo'yish (2026-12-06)
 *   GET  integrations/:id/orders       — saytdan olingan buyurtmalar, har qatorda oxirgi status hodisasi (2026-12-06)
 */

/** Saytga yuboriladigan hodisalar (ega qarori: «To'landi» saytga yuborilmaydi). */
export type SiteSyncAction = "sold" | "canceled" | "rollback" | "waiting";

export const SITE_SYNC_ACTIONS: readonly SiteSyncAction[] = ["sold", "canceled", "rollback", "waiting"];

/** Navbat guruhlari — backend: yetdi (`completed`), yetmadi (`failed`), navbatda (`pending`, `processing`). */
export type SiteSyncGroup = "delivered" | "failed" | "queued";

/**
 * Ro'yxat filtri: navbat guruhlari + «Yuborilmagan eski» (`never_sent`) — navbat qatori EMAS: shu saytdan olingan,
 * sotilgan yoki bekor qilingan, lekin navbatda umuman yozuvi yo'q buyurtmalar (status yuborish keyinroq yoqilgan).
 * Bunday qatorda `id` yo'q (`""`), `status: "never_sent"`, `would_send` / `skip_reason` bor.
 */
export type SiteSyncFilter = SiteSyncGroup | "never_sent";

/** Butun ulanish to'silgan — navbatga qo'shish 409 beradi. */
export type NeverSentBlockedReason = "inactive" | "disabled" | "no_endpoint";
/** Bitta qator nega yuborilmaydi: butun ulanish sababi yoki operator o'chirgan hodisa / CRM bosqichi yo'q. */
export type NeverSentSkipReason = NeverSentBlockedReason | "action_off" | "no_stage";

const BLOCKED_REASONS: readonly NeverSentBlockedReason[] = ["inactive", "disabled", "no_endpoint"];
const SKIP_REASONS: readonly NeverSentSkipReason[] = [...BLOCKED_REASONS, "action_off", "no_stage"];

/** Hodisaning yakuniy holati (backend `status` → guruh). Noma'lum holat (`never_sent` ham) — `null`. */
export const syncGroupOf = (status: string | null | undefined): SiteSyncGroup | null => {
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
  /** Faqat «Yuborilmagan eski» qatorida: navbatga qo'shilsa saytga ketadimi (aks holda `skip_reason`). */
  would_send: boolean | null;
  skip_reason: NeverSentSkipReason | null;
};

/** `never_sent` — order-service javob bermasa (3 s) `null`: son noma'lum, «0» deb ko'rsatilmaydi. */
export type SyncEventCounts = { all: number; delivered: number; failed: number; queued: number; never_sent: number | null };

export type SyncEventsPage = {
  items: SyncEvent[];
  counts: SyncEventCounts;
  /** Faqat `never_sent` filtrida: butun ulanish to'silgan bo'lsa sababi. */
  blocked_reason: NeverSentBlockedReason | null;
  meta: { page: number; limit: number; total: number; totalPages: number };
};

/** Jadval kaliti: «Yuborilmagan eski» qatorida navbat `id` si yo'q — buyurtma bo'yicha. */
export const syncEventKey = (row: Pick<SyncEvent, "id" | "order_id">): string => row.id || `order:${row.order_id ?? ""}`;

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

/** `null` / yo'q / noto'g'ri — noma'lum (`null`), aks holda butun son. */
const countOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
};

const oneOf = <T extends string>(value: unknown, list: readonly T[]): T | null =>
  typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : null;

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
      id: r.id === null || r.id === undefined ? "" : String(r.id),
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
      would_send: typeof r.would_send === "boolean" ? r.would_send : null,
      skip_reason: oneOf(r.skip_reason, SKIP_REASONS),
    };
  });
  const c = record(body.counts);
  const m = record(body.meta);
  const limit = count(m.limit) || 20;
  const total = count(m.total);
  return {
    items,
    counts: {
      all: count(c.all),
      delivered: count(c.delivered),
      failed: count(c.failed),
      queued: count(c.queued),
      never_sent: countOrNull(c.never_sent),
    },
    blocked_reason: oneOf(body.blocked_reason, BLOCKED_REASONS),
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

/* ─────────────── «Yuborilmagan eski buyurtmalar» — navbatga qo'yish ─────────────── */

export type NeverSentEnqueueResult = {
  /** Navbatga qo'yilgan buyurtmalar. */
  queued: number;
  /** Qo'yilmaganlari: operator o'chirgan hodisa, CRM bosqichi yo'q, shu orada jonli hodisa yozilgan. */
  skipped: { action_off: number; no_stage: number; already_queued: number };
  /** Chegara (1000) tufayli qolganlari — tugma yana bosilsa qo'yiladi. */
  remaining: number;
  limit: number;
};

export const readNeverSentEnqueue = (raw: unknown): NeverSentEnqueueResult => {
  const outer = record(record(raw).data);
  const body = "queued" in outer ? outer : record(outer.data);
  const skipped = record(body.skipped);
  return {
    queued: count(body.queued),
    skipped: {
      action_off: count(skipped.action_off),
      no_stage: count(skipped.no_stage),
      already_queued: count(skipped.already_queued),
    },
    remaining: count(body.remaining),
    limit: count(body.limit) || 1000,
  };
};

/** 409 sababi (`data.reason`): ulanish to'silgan yoki boshqa navbatga qo'yish ishlayapti (`busy`). Boshqa xato — `null`. */
export type NeverSentConflict = NeverSentBlockedReason | "busy";

export const neverSentConflictOf = (error: unknown): NeverSentConflict | null => {
  if (!axios.isAxiosError(error) || error.response?.status !== 409) return null;
  const body = record(error.response.data);
  const reason = record(body.data).reason ?? body.reason;
  return oneOf(reason, [...BLOCKED_REASONS, "busy"] as const);
};

/** Bir martada ko'pi bilan 1000 ta (backend chegarasi); qolgani javobdagi `remaining`. */
export const useEnqueueNeverSent = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string | number }) =>
      api.post(API_ENDPOINTS.INTEGRATIONS.NEVER_SENT_ENQUEUE(id), {}).then((res) => readNeverSentEnqueue(res.data)),
    onSettled: () => invalidateSyncViews(client),
  });
};

/* ─────────────── Saytdan olingan buyurtmalar ─────────────── */

/** Buyurtmaning oxirgi navbat hodisasi (saytga nima ketdi va yetdimi). */
export type SiteOrderSync = {
  action: string;
  external_status: string | null;
  status: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  synced_at: string | null;
  created_at: string | null;
};

export type SiteOrder = {
  order_id: string;
  order_number: string | null;
  /** Saytdagi buyurtma raqami. */
  external_order_id: string | null;
  /** Elchi'dagi hozirgi holat. */
  status: string;
  total_price: number | null;
  created_at: string | null;
  /** Hali saytga hech narsa yuborilmagan — `null`. */
  sync: SiteOrderSync | null;
  /** Mijoz, telefon (gateway xulosasi) — javob bo'lmasa `null`. */
  order: SyncEventOrder | null;
};

export type SiteOrdersPage = {
  items: SiteOrder[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};

export type SiteOrdersParams = { page?: number; limit?: number; today?: boolean };

const readSiteOrderSync = (value: unknown): SiteOrderSync | null => {
  const r = record(value);
  if (!text(r.status) && !text(r.action)) return null;
  return {
    action: String(r.action ?? ""),
    external_status: text(r.external_status),
    status: String(r.status ?? ""),
    attempts: count(r.attempts),
    max_attempts: count(r.max_attempts) || 4,
    last_error: text(r.last_error),
    synced_at: text(r.synced_at),
    created_at: text(r.created_at),
  };
};

/** `GET integrations/:id/orders`. Kutilmagan shakl — xato (bo'sh jadval «hali olinmagan» deb yolg'on ko'rsatardi). */
export const normalizeSiteOrders = (raw: unknown): SiteOrdersPage => {
  const outer = record(record(raw).data);
  const body = Array.isArray(outer.items) ? outer : record(outer.data);
  if (!Array.isArray(body.items)) throw new Error("Saytdan olingan buyurtmalar kutilmagan shaklda keldi");
  const items = body.items.map((item): SiteOrder => {
    const r = record(item);
    const total = Number(r.total_price);
    return {
      order_id: String(r.order_id ?? ""),
      order_number: text(r.order_number),
      external_order_id: text(r.external_order_id),
      status: String(r.status ?? ""),
      total_price: r.total_price === null || r.total_price === undefined || !Number.isFinite(total) ? null : total,
      created_at: text(r.created_at),
      sync: readSiteOrderSync(r.sync),
      order: readOrder(r.order),
    };
  });
  const m = record(body.meta);
  const limit = count(m.limit) || 20;
  const total = count(m.total);
  return {
    items,
    meta: {
      page: count(m.page) || 1,
      limit,
      total,
      totalPages: count(m.totalPages) || Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const siteOrdersKey = (id: string | number, params: SiteOrdersParams = {}) =>
  [...integrationKeys.all, "site-orders", String(id), params] as const;

export const useSiteOrders = (id: string | number | undefined, params: SiteOrdersParams, options?: SilentErrorOption) =>
  useQuery({
    queryKey: siteOrdersKey(id ?? "", params),
    queryFn: () =>
      api
        .get(API_ENDPOINTS.INTEGRATIONS.SITE_ORDERS(id as string | number), {
          params: { page: params.page ?? 1, limit: params.limit ?? 20, ...(params.today ? { today: "true" } : {}) },
        })
        .then((res) => normalizeSiteOrders(res.data)),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
    ...silentErrorMeta(options),
  });
