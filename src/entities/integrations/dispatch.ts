import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";
import { integrationKeys, type Integration } from "./index";
import { shipmentsKey } from "./shipments";
import { unwrapData } from "./crm";

/**
 * 2-XIL TASHQI YETKAZUVCHI — «biz ularga jo'natamiz» (backend #839, `docs/public/DISPATCH_API.md`,
 * `integration-service/src/dispatch/dispatch-templates.ts`). Elchi posilkani kompaniya API'siga O'ZI jo'natadi
 * (bog'langan kuryerga biriktirilganda), kompaniya statusni webhook bilan qaytaradi.
 *
 *  - `ldg` — LDG / FCargo shabloni: manzil, imzo, status lug'ati tayyor; operator kalit, tenant va jo'natuvchini
 *    kiritadi;
 *  - `elchi_standard` — kompaniya bizning «Jo'natish API» hujjatimiz bo'yicha qabul qiladi;
 *  - `custom` — avvalgi umumiy `dispatch_config` (eski kengaytirilgan usta).
 */
export type DispatchTemplate = "custom" | "ldg" | "elchi_standard";

export type DispatchSender = {
  name?: string;
  phone?: string;
  region_soato?: string;
  district_soato?: string;
  address?: string;
};

export type DispatchPackageDefaults = {
  weight_kg?: number;
  length_cm?: number;
  width_cm?: number;
  height_cm?: number;
  seats?: number;
};

export type DispatchPayer = "sender" | "receiver";

/** Shablonli `dispatch_config` (backend `normalizeDispatchConfig`) — tahrirlashda mavjudining USTIGA yoziladi. */
export type DispatchConfig = {
  template?: DispatchTemplate;
  endpoint?: string;
  sandbox?: boolean;
  sandbox_api_url?: string;
  tenant_domain?: string;
  sender?: DispatchSender;
  package_defaults?: DispatchPackageDefaults;
  payer_type?: DispatchPayer;
  auto_dispatch?: boolean;
  auto_retry?: boolean;
};

/** Kiruvchi status lug'ati: `{ ULARNING_QIYMATI: { status, action } }` (backend `InboundStatusMapping`). */
export type InboundStatusMapping = Record<string, { status?: string; action?: string }>;

/** «Tayyorlik» bandi (dizayn `carrier2-detail`, BeePost LDG panelidagi 6 band). Faqat bayroq — sekret yo'q. */
export type DispatchReadinessKey = "api_key" | "tenant_domain" | "webhook_secret" | "courier_linked" | "sender" | "active";
export type DispatchReadinessItem = { key: DispatchReadinessKey | string; ok: boolean };

export type DispatchLinkedCourier = {
  id: string;
  name: string | null;
  tariff_home: number | null;
  tariff_center: number | null;
};

/**
 * POSILKALAR OQIMI (2026-12-06, dizayn `carrier2-detail` «Oqim» chizig'i): davrda kuryerga biriktirilgan raundlar —
 * `assigned` (hammasi) → `sent` (kompaniyaga yetdi) → `accepted` (kompaniya «yaratildi»dan keyingi status yubordi) →
 * `delivered` (sotildi / to'landi / yopildi) · `cancelled` (bekor / qaytarildi). Yuborilmaganlar = `assigned − sent`.
 */
export type DispatchFlow = {
  days: number;
  since: string | null;
  assigned: number;
  sent: number;
  accepted: number;
  delivered: number;
  cancelled: number;
};

/** Detal KPI'lari (`GET /integrations/:id` → `dispatch_summary`); `flow` — oxirgi 30 kun (eski backendda yo'q). */
export type DispatchSummary = {
  sent_24h: number;
  open: number;
  delivered_7d: number;
  failed: number;
  queued: number;
  flow?: DispatchFlow | null;
};

/** `GET /integrations/:id` — 2-xil yetkazuvchi qo'shimchalari (sirsiz). */
export type DispatchIntegration = Integration & {
  slug: string;
  dispatch_config?: DispatchConfig | null;
  dispatch_template?: DispatchTemplate;
  inbound_status_mapping?: InboundStatusMapping | null;
  inbound_webhook_url?: string | null;
  inbound_webhook_path?: string | null;
  has_api_key?: boolean;
  courier_user_id?: string | null;
  readiness?: DispatchReadinessItem[];
  linked_courier?: DispatchLinkedCourier | null;
  dispatch_summary?: DispatchSummary | null;
};

/** Shablonli ulanish (LDG / Elchi standarti) — yangi 2-xil oqim; `custom` — eski ulanish sahifasi. */
export const isTemplateDispatch = (raw: unknown): boolean => {
  const row = raw as { dispatch_template?: unknown; dispatch_config?: { template?: unknown } | null } | null;
  const template = row?.dispatch_template ?? row?.dispatch_config?.template;
  return template === "ldg" || template === "elchi_standard";
};

/** Yaratish (`POST /integrations`) — shablonli 2-xil yetkazuvchi. Kuryer: mavjud HQ kuryeri YOKI yangisi. */
export type CreateDispatchCarrierPayload = {
  name: string;
  role: "carrier";
  category: "cargo";
  type: "api";
  base_url?: string;
  api_key?: string;
  dispatch_config: DispatchConfig;
  inbound_status_mapping?: InboundStatusMapping;
  courier_user_id?: string;
  courier?: { name?: string; phone: string; tariff_home: number; tariff_center: number };
};

/** Yaratish javobi — webhook sekreti FAQAT shu javobda (keyin hech qachon ko'rinmaydi). */
export type CreatedDispatchCarrier = DispatchIntegration & {
  webhook_secret?: string;
  courier_name?: string | null;
  courier_created?: boolean;
};

export const useCreateDispatchCarrier = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateDispatchCarrierPayload) =>
      api.post(API_ENDPOINTS.INTEGRATIONS.BASE, payload).then((res) => unwrapData<CreatedDispatchCarrier>(res.data)),
    // Sekret mutatsiya holatida qolmasin — chaqiruvchi uni o'z holatiga oladi va `reset()` qiladi.
    gcTime: 0,
    onSuccess: () => void client.invalidateQueries({ queryKey: integrationKeys.all }),
  });
};

export const useDispatchIntegration = (id: string | null, options?: SilentErrorOption) =>
  useQuery({
    queryKey: integrationKeys.byId(id ?? ""),
    enabled: Boolean(id),
    queryFn: () =>
      api.get(API_ENDPOINTS.INTEGRATIONS.BY_ID(id!)).then((res) => ({ data: unwrapData<DispatchIntegration>(res.data) })),
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    retry: false,
    ...silentErrorMeta(options),
  });

export type WebhookSecretRotated = {
  id: string;
  webhook_secret: string;
  inbound_webhook_url: string | null;
  inbound_webhook_path: string | null;
  previous_secret_valid_hours: number;
};

export const useRotateWebhookSecret = (id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api
        .post(API_ENDPOINTS.INTEGRATIONS.WEBHOOK_SECRET_ROTATE(id), {})
        .then((res) => unwrapData<WebhookSecretRotated>(res.data)),
    gcTime: 0,
    onSettled: () => void client.invalidateQueries({ queryKey: integrationKeys.byId(id) }),
  });
};

/** Yiqilgan jo'natish va bekor so'rovlari — qayta navbatga (hammasi yoki `order_ids`). */
export const useRetryFailedShipments = (id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (orderIds?: string[]) =>
      api
        .post(API_ENDPOINTS.INTEGRATIONS.SHIPMENTS_RETRY(id), orderIds?.length ? { order_ids: orderIds } : {})
        .then((res) => {
          const data = unwrapData<{ dispatch?: number; cancel?: number }>(res.data);
          return { dispatch: Number(data?.dispatch ?? 0) || 0, cancel: Number(data?.cancel ?? 0) || 0 };
        }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: [shipmentsKey] });
      void client.invalidateQueries({ queryKey: integrationKeys.byId(id) });
    },
  });
};

/**
 * KURYERGA BIRIKTIRISH oynasi uchun (dizayn `carrier2-assign`): 2-xil yetkazuvchiga bog'langan kuryerlar —
 * `courier_user_id → { nomi, avtomatik jo'natish }`. Manba — `GET /integrations/dispatch-carriers` (2026-12-06;
 * SUPERADMIN, ADMIN, MANAGER, REGISTRATOR — `/dispatch` ga kira oladigan hamma rol): faqat faol, kuryeri bog'langan
 * `role = carrier` ulanishlar, sirsiz. Ro'yxatda yo'q kuryer — oddiy kuryer.
 */
export type DispatchCarrierLink = { integrationId: string; name: string; auto: boolean; template: DispatchTemplate };

const DISPATCH_TEMPLATES: readonly DispatchTemplate[] = ["ldg", "elchi_standard", "custom"];

export const readDispatchCarrierLinks = (raw: unknown): Map<string, DispatchCarrierLink> => {
  const payload = unwrapData<unknown>(raw);
  const items = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { items?: unknown }).items)
      ? ((payload as { items: unknown[] }).items)
      : null;
  if (!items) throw new Error("Bog'langan kuryerlar ro'yxati kutilmagan shaklda keldi");
  const map = new Map<string, DispatchCarrierLink>();
  for (const item of items) {
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    const courierId = row?.courier_user_id === null || row?.courier_user_id === undefined ? "" : String(row.courier_user_id);
    if (!row || !courierId) continue;
    const template = DISPATCH_TEMPLATES.includes(row.template as DispatchTemplate) ? (row.template as DispatchTemplate) : "custom";
    map.set(courierId, {
      integrationId: String(row.integration_id ?? ""),
      name: typeof row.name === "string" ? row.name : "",
      auto: row.auto_dispatch !== false,
      template,
    });
  }
  return map;
};

export const dispatchCarrierLinksKey = [...integrationKeys.all, "dispatch-carriers"] as const;

export const useDispatchCarrierLinks = (enabled: boolean) =>
  useQuery({
    queryKey: dispatchCarrierLinksKey,
    enabled,
    queryFn: () =>
      api.get(API_ENDPOINTS.INTEGRATIONS.DISPATCH_CARRIERS).then((res) => readDispatchCarrierLinks(res.data)),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    meta: { silentError: true },
  });

/* ─────────────── Posilkalar oqimi ─────────────── */

const nonNegative = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
};

/** Oqim obyekti — `assigned` son bo'lmasa (yo'q / `null`) butunlay `null`: «0» deb yolg'on ko'rsatilmaydi. */
export const readDispatchFlow = (raw: unknown): DispatchFlow | null => {
  const row = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!row || row.assigned === null || row.assigned === undefined || !Number.isFinite(Number(row.assigned))) return null;
  return {
    days: nonNegative(row.days) || 30,
    since: typeof row.since === "string" && row.since ? row.since : null,
    assigned: nonNegative(row.assigned),
    sent: nonNegative(row.sent),
    accepted: nonNegative(row.accepted),
    delivered: nonNegative(row.delivered),
    cancelled: nonNegative(row.cancelled),
  };
};

/**
 * `GET /integrations/:id/dispatch-flow?days=` — `dispatch_summary.flow` (30 kun) bo'lmaganda (eski backend yoki
 * order-service javob bermagan) zaxira manba. `enabled: false` — detal javobida oqim bor.
 */
export const useDispatchFlow = (id: string, days: number, enabled: boolean) =>
  useQuery({
    queryKey: [...integrationKeys.all, "dispatch-flow", id, days] as const,
    enabled: Boolean(id) && enabled,
    queryFn: () =>
      api
        .get(API_ENDPOINTS.INTEGRATIONS.DISPATCH_FLOW(id), { params: { days } })
        .then((res) => readDispatchFlow(unwrapData<unknown>(res.data))),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    meta: { silentError: true },
  });

/* ─────────────── Sinov posilkasi ─────────────── */

/**
 * «SINOV POSILKASI BILAN TEKSHIRISH» natijasi (dizayn `carrier2-new` mk 6). Kompaniya rad etsa ham 200: `ok: false`,
 * `http_status`, `error`. Javob parchasi sirsiz (kalit / token `***`), ≤ 2000 belgi.
 */
export type DispatchTestResult = {
  ok: boolean;
  http_status: number | null;
  tracking_number: string | null;
  external_ref: string | null;
  provider_status: string | null;
  response_excerpt: string | null;
  error: string | null;
  template: DispatchTemplate | null;
  sandbox: boolean;
  request: { method: string; url: string; body: unknown } | null;
};

const textOrNull = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const out = String(value).trim();
  return out ? out : null;
};

export const readDispatchTest = (raw: unknown): DispatchTestResult => {
  const payload = unwrapData<unknown>(raw);
  const row = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
  const request = row.request && typeof row.request === "object" ? (row.request as Record<string, unknown>) : null;
  const status = Number(row.http_status);
  return {
    ok: row.ok === true,
    http_status: row.http_status === null || row.http_status === undefined || !Number.isFinite(status) ? null : status,
    tracking_number: textOrNull(row.tracking_number),
    external_ref: textOrNull(row.external_ref),
    provider_status: textOrNull(row.provider_status),
    response_excerpt: textOrNull(row.response_excerpt),
    error: textOrNull(row.error),
    template: DISPATCH_TEMPLATES.includes(row.template as DispatchTemplate) ? (row.template as DispatchTemplate) : null,
    sandbox: row.sandbox === true,
    request:
      request && (textOrNull(request.method) || textOrNull(request.url))
        ? { method: String(request.method ?? "").toUpperCase(), url: String(request.url ?? ""), body: request.body ?? null }
        : null,
  };
};

/** Kompaniya sinov serveri ≤ 30 s javob beradi, gateway 40 s kutadi — brauzer undan ko'proq kutadi. */
export const DISPATCH_TEST_REQUEST_TIMEOUT_MS = 45_000;

/**
 * Sinov posilkasi: `integrationId` berilsa — saqlangan ulanish (`POST :id/dispatch/test`), aks holda yaratish
 * formasining tanasi (`POST dispatch/test`, hech narsa saqlanmaydi). Elchi buyurtmasi yaratilmaydi, navbatga yozilmaydi.
 */
export const useDispatchTest = () =>
  useMutation({
    mutationFn: (input: { integrationId: string } | { draft: CreateDispatchCarrierPayload }) =>
      api
        .post(
          "integrationId" in input ? API_ENDPOINTS.INTEGRATIONS.DISPATCH_TEST(input.integrationId) : API_ENDPOINTS.INTEGRATIONS.DISPATCH_TEST_DRAFT,
          "integrationId" in input ? {} : input.draft,
          { timeout: DISPATCH_TEST_REQUEST_TIMEOUT_MS },
        )
        .then((res) => readDispatchTest(res.data)),
    // Formadan yuborilgan API kalit mutatsiya keshida qolmasin.
    gcTime: 0,
  });

/**
 * Tahrirlash (`PATCH /integrations/:id`) — shablon sozlamasi mavjudining USTIGA yoziladi (backend birlashtiradi):
 * `dispatch_config.sender.address` va `sandbox_api_url` — `''` / `null` tozalaydi, majburiy maydonlar (ism, telefon,
 * SOATO, tenant) bo'sh qiymat bilan o'zgarmaydi. ⚠️ `api_key: ''` KALITNI O'CHIRADI — kalit o'zgarmasa maydon umuman
 * yuborilmaydi.
 */
export type UpdateDispatchCarrierPayload = {
  name?: string;
  /** Faqat «Elchi standarti» — kompaniya API manzili (LDG manzili shablondan). */
  base_url?: string;
  api_key?: string;
  is_active?: boolean;
  webhook_enabled?: boolean;
  reconcile_enabled?: boolean;
  dispatch_config?: Partial<Omit<DispatchConfig, "sandbox_api_url" | "sender">> & {
    sandbox_api_url?: string | null;
    sender?: Omit<DispatchSender, "address"> & { address?: string | null };
  };
  /** Butun lug'at almashtiriladi. */
  inbound_status_mapping?: InboundStatusMapping;
};

export const useUpdateDispatchCarrier = (id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateDispatchCarrierPayload) =>
      api.patch(API_ENDPOINTS.INTEGRATIONS.BY_ID(id), payload).then((res) => unwrapData<DispatchIntegration>(res.data)),
    // «Sozlamalar» formasidagi yangi API kalit mutatsiya keshida qolmasin.
    gcTime: 0,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: integrationKeys.all });
    },
  });
};
