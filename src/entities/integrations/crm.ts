import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { queryKeys } from "../../shared/config/queryKeys";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";
import { integrationKeys, type Integration } from "./index";

/**
 * CRM ULAGICHI (amoCRM / Kommo, Bitrix24) — backend `crm-gateway.controller.ts`, `crm.types.ts`,
 * `docs/public/CRM_GUIDE.md`. Faqat SUPERADMIN / ADMIN. Javob qobig'i `{ statusCode, message, data }`.
 *
 * Usta oqimi (backend izohi bilan bir xil): (1) `connect-test` — yozuvsiz → `POST /integrations`
 * `{ is_active: false, crm_config: { provider, base_url | webhook_url, token } }` → (2–3) voronka, maydonlar, tuman
 * tavsiyalari, oldindan ko'rish → (4) `PATCH /integrations/:id` (`crm_config`, `market_id`, `is_active: true`) →
 * `install-webhook`.
 *
 * ⚠️ CRM API'siga boradigan so'rovlar gatewayda 45 s gacha kutadi (Bitrix24 ~2 so'rov/soniya) — brauzer undan ko'proq
 * kutadi (`CRM_REQUEST_TIMEOUT_MS`), aks holda sukutdagi 20 s da javob yo'lda qolardi.
 */

export const CRM_REQUEST_TIMEOUT_MS = 50_000;

export type CrmProvider = "amocrm" | "bitrix24";

/** Bitimga qaytariladigan yetkazish natijalari (saytlardagi 4 ta status; «To'landi» yuborilmaydi — ega qarori). */
export const CRM_RESULT_ACTIONS = ["sold", "canceled", "rollback", "waiting"] as const;
export type CrmResultAction = (typeof CRM_RESULT_ACTIONS)[number];

/** Elchi maydoni → CRM maydoni havolasi (`contact.PHONE`, `lead.cf.123`, `products`). Backend `CRM_FIELD_KEYS`. */
export const CRM_FIELD_KEYS = [
  "customer_name",
  "phone",
  "extra_phone",
  "address",
  "district",
  "region",
  "total_price",
  "items",
  "comment",
] as const;
export type CrmFieldKey = (typeof CRM_FIELD_KEYS)[number];
export type CrmFieldMap = Partial<Record<CrmFieldKey, string>>;

/** `GET /integrations/:id` dagi `crm_config` — sirsiz (`sanitizeCrmConfig`): faqat `has_*` belgilari. */
export type CrmConfigView = {
  provider: CrmProvider;
  base_url: string | null;
  pipeline_id: string | null;
  category_id: string | null;
  create_stage_id: string | null;
  field_map: CrmFieldMap;
  district_value_map: Record<string, string>;
  result_stage_map: Partial<Record<CrmResultAction, string | null>>;
  add_note: boolean;
  has_token: boolean;
  has_webhook_url: boolean;
  has_inbound_token: boolean;
  has_bitrix_application_token: boolean;
  webhook_installed: boolean;
  webhook_installed_at: string | null;
  /** Bitim kelsa buyurtma yaratishga tayyor (bosqich + kalit / havola). Market alohida (`market_id`). */
  ready: boolean;
};

/** `crm_config` yozish shakli — qismlab birlashtiriladi; xaritalarda `null` kalitni o'chiradi. */
export type CrmConfigPatch = {
  provider?: CrmProvider;
  base_url?: string;
  webhook_url?: string;
  token?: string;
  pipeline_id?: string | null;
  category_id?: string | null;
  create_stage_id?: string | null;
  field_map?: Partial<Record<CrmFieldKey, string | null>>;
  district_value_map?: Record<string, string | null>;
  result_stage_map?: Partial<Record<CrmResultAction, string | null>>;
  add_note?: boolean;
  bitrix_application_token?: string | null;
  rotate_inbound_token?: boolean;
};

export type CrmStage = { id: string; name: string; sort: number };
export type CrmPipeline = { id: string; name: string; stages: CrmStage[] };

export type CrmConnectTestInput = {
  provider: CrmProvider;
  base_url?: string;
  webhook_url?: string;
  token?: string;
  /** Sozlamani tahrirlashda: kalit kiritilmasa shu ulanishda saqlangani ishlatiladi. */
  integration_id?: string;
};

/** CRM rad etsa ham 200 — `ok: false` + o'zbekcha `error` (usta shuni ko'rsatadi). */
export type CrmConnectTestResult = {
  ok: boolean;
  provider: CrmProvider;
  account_name: string | null;
  base_url: string | null;
  pipelines: CrmPipeline[];
  error: string | null;
};

export type CrmField = {
  ref: string;
  name: string;
  entity: "deal" | "contact" | "products";
  type: string;
  enums?: Array<{ id: string; value: string }>;
};

export type CrmFieldsResult = {
  provider: CrmProvider;
  fields: CrmField[];
  suggested_field_map: CrmFieldMap;
  field_map: CrmFieldMap;
};

/** Tuman mosligi: `saved` — saqlangan, `exact` — aniq nom, `fuzzy` — taxminiy (faqat TAVSIYA), `null` — topilmadi. */
export type CrmDistrictMatch = "saved" | "exact" | "fuzzy" | null;

export type CrmDistrictItem = {
  value: string;
  enum_id: string | null;
  district_id: string | null;
  district_name: string | null;
  region_name: string | null;
  match: CrmDistrictMatch;
};

export type CrmDistrictSuggestions = {
  field_ref: string;
  field_name: string | null;
  is_list: boolean;
  items: CrmDistrictItem[];
  /** Oxirgi «tuman moslanmagan» bitimlardagi qiymatlar (ro'yxatda yo'q — matn maydoni ham). */
  unresolved_values: CrmDistrictItem[];
  total: number;
  matched: number;
};

export type CrmPreviewResult = {
  deal: {
    id: string;
    name: string | null;
    url: string | null;
    pipeline_id: string | null;
    stage_id: string | null;
    in_create_stage: boolean;
  } | null;
  order_preview: {
    customer_name: string | null;
    phone: string | null;
    extra_phone: string | null;
    address: string | null;
    district_value: string | null;
    district_id: string | null;
    district_name: string | null;
    total_price: number | null;
    items: Array<{ name: string; quantity: number }>;
    comment: string | null;
  } | null;
  missing: string[];
  reason: string | null;
  reason_text: string | null;
  detail: string | null;
};

/** amoCRM — avtomatik (maskalangan manzil); Bitrix24 — qo'lda: to'liq maxfiy manzil + yo'riqnoma. */
export type CrmWebhookInstallResult = {
  provider: CrmProvider;
  installed: boolean;
  manual: boolean;
  url: string;
  events: string[];
  instructions?: string[];
  installed_at?: string;
};

export type CrmSummary = {
  period_hours: number;
  deals_received: number;
  orders_created: number;
  skipped: number;
  pending: number;
  results_sent: number;
  results_failed: number;
  provider: CrmProvider;
  ready: boolean;
  webhook_installed: boolean;
};

export type CrmDealEventStatus = "pending" | "created" | "skipped" | "ignored";
export type CrmDealEventFilter = CrmDealEventStatus | "all";

export type CrmDealEvent = {
  id: string;
  deal_id: string;
  deal_name: string | null;
  deal_url: string | null;
  status: CrmDealEventStatus;
  reason: string | null;
  reason_text: string | null;
  detail: string | null;
  meta: { district_value?: string; district_raw?: string; field_ref?: string } | null;
  order_id: string | null;
  stage_id: string | null;
  attempts: number;
  /** Vaqtinchalik sabab (CRM / buyurtma xizmati xatosi, qabul yopilgan) — Elchi o'zi ham qayta urinadi. */
  retryable: boolean;
  created_at: string;
  updated_at: string;
};

export type CrmDealEventsPage = {
  items: CrmDealEvent[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};

/** `{ statusCode, message, data }` → `data` (eski / test shakli — o'zi). */
export const unwrapData = <T>(raw: unknown): T => {
  const outer = raw as { data?: unknown } | null | undefined;
  return (outer && typeof outer === "object" && "data" in outer ? outer.data : raw) as T;
};

const crmGet = <T>(url: string, params?: Record<string, unknown>) =>
  api.get(url, { params, timeout: CRM_REQUEST_TIMEOUT_MS }).then((res) => unwrapData<T>(res.data));

const crmPost = <T>(url: string, body: unknown = {}) =>
  api.post(url, body, { timeout: CRM_REQUEST_TIMEOUT_MS }).then((res) => unwrapData<T>(res.data));

/** 1-qadam: kalit / havolani tekshirish (yozuvsiz). Xato bo'lsa ham 200 (`ok: false`). */
export const useCrmConnectTest = () =>
  useMutation({
    mutationFn: (input: CrmConnectTestInput) => crmPost<CrmConnectTestResult>(API_ENDPOINTS.INTEGRATIONS.CRM_CONNECT_TEST, input),
  });

export const useCrmPipelines = (id: string | null, options?: SilentErrorOption & { enabled?: boolean }) =>
  useQuery({
    queryKey: queryKeys.integrationCrm.pipelines(id ?? ""),
    enabled: Boolean(id) && (options?.enabled ?? true),
    queryFn: () => crmGet<{ pipelines: CrmPipeline[] }>(API_ENDPOINTS.INTEGRATIONS.CRM_PIPELINES(id!)).then((d) => d?.pipelines ?? []),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    ...silentErrorMeta(options),
  });

export const useCrmFields = (id: string | null, options?: SilentErrorOption & { enabled?: boolean }) =>
  useQuery({
    queryKey: queryKeys.integrationCrm.fields(id ?? ""),
    enabled: Boolean(id) && (options?.enabled ?? true),
    queryFn: () => crmGet<CrmFieldsResult>(API_ENDPOINTS.INTEGRATIONS.CRM_FIELDS(id!)),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    ...silentErrorMeta(options),
  });

export const useCrmDistrictSuggestions = (
  id: string | null,
  fieldRef: string | null,
  options?: SilentErrorOption & { enabled?: boolean },
) =>
  useQuery({
    queryKey: queryKeys.integrationCrm.districts(id ?? "", fieldRef ?? ""),
    enabled: Boolean(id) && Boolean(fieldRef) && (options?.enabled ?? true),
    queryFn: () =>
      crmGet<CrmDistrictSuggestions>(API_ENDPOINTS.INTEGRATIONS.CRM_DISTRICT_SUGGESTIONS(id!), { field_ref: fieldRef }),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
    ...silentErrorMeta(options),
  });

/** «Oxirgi bitimda sinab ko'rish» — buyurtma YARATILMAYDI. */
export const useCrmPreview = (id: string | null) =>
  useMutation({
    mutationFn: (dealId?: string) =>
      crmPost<CrmPreviewResult>(API_ENDPOINTS.INTEGRATIONS.CRM_PREVIEW(id!), dealId ? { deal_id: dealId } : {}),
  });

/** CRM yozuvi va uning hisoblagichlari yangilansin (webhook belgisi, `ready`). */
const invalidateCrm = (client: ReturnType<typeof useQueryClient>, id: string) => {
  void client.invalidateQueries({ queryKey: integrationKeys.all });
  void client.invalidateQueries({ queryKey: queryKeys.integrationCrm.byId(id) });
};

export const useCrmWebhookActions = (id: string | null) => {
  const client = useQueryClient();
  const install = useMutation({
    mutationFn: () => crmPost<CrmWebhookInstallResult>(API_ENDPOINTS.INTEGRATIONS.CRM_INSTALL_WEBHOOK(id!)),
    onSettled: () => id && invalidateCrm(client, id),
  });
  const uninstall = useMutation({
    mutationFn: () =>
      api
        .delete(API_ENDPOINTS.INTEGRATIONS.CRM_INSTALL_WEBHOOK(id!), { timeout: CRM_REQUEST_TIMEOUT_MS })
        .then((res) => unwrapData<{ manual: boolean; uninstalled: boolean; instructions?: string[] }>(res.data)),
    onSettled: () => id && invalidateCrm(client, id),
  });
  return { install, uninstall };
};

/** CRM sahifasi va ro'yxat qatori: 24 soatlik hisoblagichlar (faqat bizning bazadan — tez). */
export const crmSummaryQuery = (id: string) => ({
  queryKey: queryKeys.integrationCrm.summary(id),
  queryFn: () =>
    api.get(API_ENDPOINTS.INTEGRATIONS.CRM_SUMMARY(id)).then((res) => unwrapData<CrmSummary>(res.data)),
  staleTime: 30_000,
  refetchOnWindowFocus: false,
  retry: false,
});

export const useCrmSummary = (id: string | null, options?: SilentErrorOption) =>
  useQuery({ ...crmSummaryQuery(id ?? ""), enabled: Boolean(id), ...silentErrorMeta(options) });

export const useCrmDealEvents = (
  id: string | null,
  params: { status: CrmDealEventFilter; page: number; limit?: number },
  options?: SilentErrorOption,
) =>
  useQuery({
    queryKey: queryKeys.integrationCrm.dealEvents(id ?? "", params),
    enabled: Boolean(id),
    queryFn: () =>
      api
        .get(API_ENDPOINTS.INTEGRATIONS.CRM_DEAL_EVENTS(id!), {
          params: { status: params.status, page: params.page, limit: params.limit ?? 20 },
        })
        .then((res) => {
          const data = unwrapData<Partial<CrmDealEventsPage>>(res.data);
          return {
            items: Array.isArray(data?.items) ? data.items : [],
            meta: data?.meta ?? { page: params.page, limit: params.limit ?? 20, total: 0, totalPages: 0 },
          } satisfies CrmDealEventsPage;
        }),
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    retry: false,
    ...silentErrorMeta(options),
  });

/** Operator xaritani tuzatgach — bitimni qayta ishlash (sinxron). 409 — buyurtma allaqachon yaratilgan. */
export const useCrmReprocess = (id: string | null) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (eventId: string) =>
      crmPost<CrmDealEvent>(API_ENDPOINTS.INTEGRATIONS.CRM_DEAL_EVENT_REPROCESS(id!, eventId)),
    onSettled: () => id && void client.invalidateQueries({ queryKey: queryKeys.integrationCrm.byId(id) }),
  });
};

/** `GET /integrations/:id` — CRM ulagichi bilan (sirsiz `crm_config`). */
export type CrmIntegration = Integration & { crm_config?: CrmConfigView | null };

export type CreateCrmPayload = {
  name: string;
  /** Usta tugaguncha o'chiq — yarim yo'lda qolgan yozuv bitim qabul qilmaydi. */
  is_active: false;
  crm_config: CrmConfigPatch & { provider: CrmProvider };
};

export type UpdateCrmPayload = {
  name?: string;
  is_active?: boolean;
  market_id?: string | null;
  crm_config?: CrmConfigPatch;
};

/**
 * Usta yozuvi: yaratish (1-qadamdan keyin) va qadamlarning PATCH'i. `crm_config` berilsa backend rol / toifani o'zi
 * qo'yadi (`source` / `crm`), sirlar shifrlanadi va javobda qaytmaydi.
 */
export const useCrmSave = () => {
  const client = useQueryClient();
  const settle = (id?: string | null) => {
    void client.invalidateQueries({ queryKey: integrationKeys.all });
    if (id) void client.invalidateQueries({ queryKey: queryKeys.integrationCrm.byId(id) });
  };
  const create = useMutation({
    mutationFn: (payload: CreateCrmPayload) =>
      api.post(API_ENDPOINTS.INTEGRATIONS.BASE, payload).then((res) => unwrapData<CrmIntegration>(res.data)),
    onSettled: (data) => settle(data?.id ? String(data.id) : null),
  });
  const update = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCrmPayload }) =>
      api.patch(API_ENDPOINTS.INTEGRATIONS.BY_ID(id), payload).then((res) => unwrapData<CrmIntegration>(res.data)),
    // Usta keyingi qadamni yangilangan yozuv bo'yicha hisoblaydi — javob darhol keshga (qayta so'rovni kutmasdan).
    onSuccess: (data, variables) => {
      if (data && typeof data === "object" && data.crm_config !== undefined) {
        client.setQueryData(integrationKeys.byId(variables.id), (prev: unknown) => ({
          ...((prev as object | undefined) ?? {}),
          data: { ...(((prev as { data?: object } | undefined)?.data) ?? {}), ...data },
        }));
      }
    },
    onSettled: (_data, _error, variables) => settle(variables.id),
  });
  return { create, update };
};
