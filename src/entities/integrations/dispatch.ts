import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";
import { integrationKeys, type Integration, type IntegrationsResponse } from "./index";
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

/** Detal KPI'lari (`GET /integrations/:id` → `dispatch_summary`). */
export type DispatchSummary = {
  sent_24h: number;
  open: number;
  delivered_7d: number;
  failed: number;
  queued: number;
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
 * `courier_user_id → { nomi, avtomatik jo'natish }`. `GET /integrations` faqat SUPERADMIN / ADMIN ga ochiq:
 * boshqa rolda so'ralmaydi (`enabled: false`) va belgi chiqmaydi.
 */
export type DispatchCarrierLink = { integrationId: string; name: string; auto: boolean; template: DispatchTemplate };

export const readDispatchCarrierLinks = (rows: readonly unknown[]): Map<string, DispatchCarrierLink> => {
  const map = new Map<string, DispatchCarrierLink>();
  for (const raw of rows) {
    const row = raw as Partial<DispatchIntegration> | null;
    const courierId = row?.courier_user_id ? String(row.courier_user_id) : "";
    if (!row || !courierId || row.role !== "carrier" || row.is_active === false) continue;
    const template = (row.dispatch_template ?? row.dispatch_config?.template ?? "custom") as DispatchTemplate;
    map.set(courierId, {
      integrationId: String(row.id),
      name: row.name ?? "",
      auto: row.dispatch_config?.auto_dispatch !== false,
      template,
    });
  }
  return map;
};

export const useDispatchCarrierLinks = (enabled: boolean) =>
  useQuery({
    queryKey: integrationKeys.list({ role: "carrier", limit: 100 }),
    enabled,
    queryFn: () =>
      api
        .get(API_ENDPOINTS.INTEGRATIONS.BASE, { params: { role: "carrier", limit: 100 } })
        .then((res) => res.data as IntegrationsResponse),
    select: (data: IntegrationsResponse) => readDispatchCarrierLinks(data?.data?.items ?? []),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    meta: { silentError: true },
  });

/** Tahrirlash (`PATCH /integrations/:id`) — shablon sozlamasi mavjudining USTIGA yoziladi (backend birlashtiradi). */
export type UpdateDispatchCarrierPayload = {
  is_active?: boolean;
  webhook_enabled?: boolean;
  reconcile_enabled?: boolean;
  dispatch_config?: Partial<DispatchConfig>;
  /** Butun lug'at almashtiriladi. */
  inbound_status_mapping?: InboundStatusMapping;
};

export const useUpdateDispatchCarrier = (id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateDispatchCarrierPayload) =>
      api.patch(API_ENDPOINTS.INTEGRATIONS.BY_ID(id), payload).then((res) => unwrapData<DispatchIntegration>(res.data)),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: integrationKeys.all });
    },
  });
};
