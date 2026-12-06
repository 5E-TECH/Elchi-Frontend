import type {
  CreateIntegrationPayload,
  Integration,
  IntegrationAuthType,
  UpdateIntegrationPayload,
} from "../../../entities/integrations";
import { SITE_SYNC_ACTIONS, type SiteSyncAction } from "../../../entities/integrations/siteSync";
import { DEFAULT_QR_SEARCH_ENDPOINT } from "../../new_orders/sites/model/siteOrder";

/**
 * SAYT SOZLAMASI — forma holati, standart qiymatlar (Beepost hujjati), payload quruvchilar va «Saytga shunday ketadi»
 * namunasi. Sof funksiyalar: forma (`SiteForm`), tekshiruv oynasi va testlar shu yerdan o'qiydi.
 *
 * Backend kontrakti (Elchi-Backend #834):
 *   POST  /integrations      — `role: 'source'`, `category: 'site'`, `field_mapping`, `status_mapping`
 *                              (hodisa kalitlari), `status_sync_config` (`enabled`, `skip_actions`, `external_search`,
 *                              `external_update`).
 *   PATCH /integrations/:id  — `status_sync_config` qismlab birlashtiriladi (`external_update` yuborilsa
 *                              `external_search` / `auth` saqlanib qoladi). Sirlar faqat yangisi yozilsa ketadi.
 */

/* ─── Hodisalar va standart qiymatlar ─── */

export type SiteEvent = SiteSyncAction;

export const SITE_EVENTS: readonly SiteEvent[] = SITE_SYNC_ACTIONS;

/** Beepost hujjatidagi standart qiymatlar (backend `SITE_DEFAULT_STATUS` bilan bir xil). */
export const DEFAULT_STATUS_VALUES: Record<SiteEvent, string> = {
  sold: "completed",
  canceled: "cancelled",
  rollback: "returned",
  waiting: "pending",
};

/**
 * Eski 13 qatorli xaritada hodisa Elchi holati kodi bilan yozilgan (backend 2-qadam: `new_status`). Qaytarish
 * (`rollback`) holati `waiting` bilan bir xil — u bo'yicha o'qilmaydi, aks holda «Kutilmoqda» qiymati ko'rinardi.
 */
const LEGACY_STATUS_KEY: Partial<Record<SiteEvent, string>> = {
  sold: "sold",
  canceled: "cancelled",
  waiting: "waiting",
};

/* ─── Status so'rovi shakllari ─── */

export type SiteMethod = "PUT" | "PATCH" | "POST";

export const SITE_METHODS: readonly SiteMethod[] = ["PUT", "PATCH", "POST"];

/**
 * Ikki tayyor shakl (Beepost hujjati):
 *  - `courier` — «Courier API» (Lidershop, Alion): `POST /orderstatus/update` + `{ order_id, status }` — SUKUT;
 *  - `path` — «Yo'lda ID»: `PUT /orders/{id}/status` + `{ status }`.
 */
export type SitePreset = "courier" | "path";

export type StatusRequestShape = {
  update_endpoint: string;
  update_method: SiteMethod;
  include_order_id_in_body: boolean;
  order_id_field: string;
  status_field: string;
};

export const SITE_PRESETS: Record<SitePreset, StatusRequestShape> = {
  courier: {
    update_endpoint: "/orderstatus/update",
    update_method: "POST",
    include_order_id_in_body: true,
    order_id_field: "order_id",
    status_field: "status",
  },
  path: {
    update_endpoint: "/orders/{id}/status",
    update_method: "PUT",
    include_order_id_in_body: false,
    order_id_field: "order_id",
    status_field: "status",
  },
};

/** Qaysi shaklga mos — yo'l, usul va «ID tanada» bo'yicha; hech biriga mos kelmasa `custom`. */
export const detectPreset = (state: Pick<StatusRequestShape, "update_endpoint" | "update_method" | "include_order_id_in_body">) => {
  const endpoint = state.update_endpoint.trim().replace(/\/+$/, "");
  for (const key of ["courier", "path"] as const) {
    const preset = SITE_PRESETS[key];
    if (
      endpoint === preset.update_endpoint &&
      state.update_method === preset.update_method &&
      state.include_order_id_in_body === preset.include_order_id_in_body
    ) {
      return key;
    }
  }
  return "custom" as const;
};

/* ─── Maydon nomlari (QR javobi) ─── */

export type SiteFieldKey =
  | "id_field"
  | "qr_code_field"
  | "customer_name_field"
  | "phone_field"
  | "extra_phone_field"
  | "region_code_field"
  | "district_code_field"
  | "address_field"
  | "comment_field"
  | "total_price_field"
  | "delivery_price_field"
  | "total_count_field"
  | "items_field";

/**
 * 13 ta xarita kaliti (backend `fieldMapping.*`) + ma'lumot uchun «Yaratilgan sana» (o'qilmaydi, faqat jadvalda).
 * Standart nomlar — Beepost hujjati (`qrCode` va boshqalar). Majburiy: id, telefon, tuman, summa.
 */
export const SITE_FIELDS: ReadonlyArray<{ key: SiteFieldKey; def: string; required?: boolean }> = [
  { key: "id_field", def: "id", required: true },
  { key: "qr_code_field", def: "qrCode" },
  { key: "customer_name_field", def: "full_name" },
  { key: "phone_field", def: "phone", required: true },
  { key: "extra_phone_field", def: "additional_phone" },
  { key: "region_code_field", def: "region" },
  { key: "district_code_field", def: "district", required: true },
  { key: "address_field", def: "address" },
  { key: "comment_field", def: "comment" },
  { key: "total_price_field", def: "total_price", required: true },
  { key: "delivery_price_field", def: "delivery_price" },
  { key: "total_count_field", def: "total_count" },
  { key: "items_field", def: "items" },
];

/** Ma'lumot uchun ko'rsatiladigan 14-qator — xaritaga yozilmaydi. */
export const SITE_CREATED_AT_FIELD = "created_at";

export const REQUIRED_SITE_FIELDS: readonly SiteFieldKey[] = SITE_FIELDS.filter((f) => f.required).map((f) => f.key);

export const defaultFieldMapping = (): Record<SiteFieldKey, string> =>
  Object.fromEntries(SITE_FIELDS.map((f) => [f.key, f.def])) as Record<SiteFieldKey, string>;

/* ─── Forma holati ─── */

export type SiteFormState = {
  name: string;
  slug: string;
  market_id: string;
  is_active: boolean;
  base_url: string;
  auth_type: IntegrationAuthType;
  /** Yozish uchun — serverdan qaytmaydi; tahrirda bo'sh = o'zgarmaydi. */
  api_key: string;
  auth_url: string;
  username: string;
  password: string;
  qr_endpoint: string;
  field_mapping: Record<SiteFieldKey, string>;
  sync_enabled: boolean;
  use_auth: boolean;
  status_values: Record<SiteEvent, string>;
  send: Record<SiteEvent, boolean>;
} & StatusRequestShape;

export const emptySiteForm = (): SiteFormState => ({
  name: "",
  slug: "",
  market_id: "",
  is_active: true,
  base_url: "",
  auth_type: "api_key",
  api_key: "",
  auth_url: "",
  username: "",
  password: "",
  qr_endpoint: DEFAULT_QR_SEARCH_ENDPOINT,
  field_mapping: defaultFieldMapping(),
  sync_enabled: true,
  use_auth: true,
  ...SITE_PRESETS.courier,
  status_values: { ...DEFAULT_STATUS_VALUES },
  send: { sold: true, canceled: true, rollback: true, waiting: true },
});

/**
 * Texnik nom (slug) nomdan: lotin harf, raqam va «-». O'zbekcha apostrof (o', g') tashlanadi, kirill harflar lotinga.
 */
const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", қ: "q",
  л: "l", м: "m", н: "n", о: "o", ў: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ҳ: "h", ц: "ts",
  ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
};

export const slugify = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[Ѐ-ӿ]/g, (ch) => CYRILLIC[ch] ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['`ʻʼ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const str = (value: unknown): string =>
  typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";

/** Status sozlamasining qismlari (backend `toSyncConfig`). */
export const readSyncConfig = (raw: unknown) => {
  const config = asRecord(raw);
  return {
    enabled: config.enabled as boolean | undefined,
    skipActions: Array.isArray(config.skip_actions) ? config.skip_actions.map((a) => str(a).toLowerCase()) : [],
    search: asRecord(config.external_search),
    update: asRecord(config.external_update),
  };
};

/**
 * Status yuborish YOQILGANMI — backend qoidasi: `enabled === false` bo'lsa o'chiq; berilmagan (eski yozuv) bo'lsa
 * status yo'li bor bo'lsagina yoqilgan.
 */
export const isSyncEnabled = (integration: Pick<Integration, "status_sync_config">): boolean => {
  const { enabled, update } = readSyncConfig(integration.status_sync_config);
  if (enabled === false) return false;
  return Boolean(str(update.endpoint));
};

/** Hodisa → saytdagi qiymat: avval hodisa kaliti, keyin eski holat kodi, keyin standart. */
export const statusValueOf = (statusMapping: unknown, event: SiteEvent): string => {
  const mapping = asRecord(statusMapping);
  const lookup = (key: string | undefined) => (key ? str(mapping[key]) || str(mapping[key.toUpperCase()]) : "");
  return lookup(event) || lookup(LEGACY_STATUS_KEY[event]) || DEFAULT_STATUS_VALUES[event];
};

const toMethod = (value: unknown): SiteMethod => {
  const upper = str(value).toUpperCase();
  return (SITE_METHODS as readonly string[]).includes(upper) ? (upper as SiteMethod) : "POST";
};

/** Saqlangan ulanish → forma (Sozlamalar tabi). Sirlar bo'sh — yozilsa almashtiriladi. */
export const formFromIntegration = (integration: Integration): SiteFormState => {
  const base = emptySiteForm();
  const { enabled, skipActions, search, update } = readSyncConfig(integration.status_sync_config);
  const mapping = asRecord(integration.field_mapping);
  const credentials = asRecord(integration.credentials);
  const hasUpdate = Boolean(str(update.endpoint));
  return {
    ...base,
    name: integration.name ?? "",
    slug: integration.slug ?? "",
    market_id: integration.market_id ? String(integration.market_id) : "",
    is_active: Boolean(integration.is_active),
    base_url: str(integration.base_url) || str(integration.api_url),
    auth_type: integration.auth_type === "login" ? "login" : "api_key",
    auth_url: str(integration.auth_url) || str(credentials.auth_url),
    username: str(integration.username) || str(credentials.username),
    qr_endpoint: str(search.endpoint) || DEFAULT_QR_SEARCH_ENDPOINT,
    field_mapping: Object.fromEntries(
      SITE_FIELDS.map((f) => [f.key, str(mapping[f.key]) || f.def]),
    ) as Record<SiteFieldKey, string>,
    sync_enabled: enabled === false ? false : hasUpdate,
    use_auth: update.use_auth !== false,
    ...(hasUpdate
      ? {
          update_endpoint: str(update.endpoint),
          update_method: toMethod(update.method),
          // Backend sukuti — `true` (Courier API): maydon berilmagan eski yozuvda ham ID tanada ketadi.
          include_order_id_in_body: update.include_order_id_in_body !== false,
          order_id_field: str(update.order_id_field) || "order_id",
          status_field: str(update.status_field) || "status",
        }
      : {}),
    status_values: Object.fromEntries(
      SITE_EVENTS.map((event) => [event, statusValueOf(integration.status_mapping, event)]),
    ) as Record<SiteEvent, string>,
    send: Object.fromEntries(SITE_EVENTS.map((event) => [event, !skipActions.includes(event)])) as Record<
      SiteEvent,
      boolean
    >,
  };
};

/** Kalit / parol saqlanganmi (javobda niqoblangan `credentials` da bor). */
export const hasSavedSecret = (integration: Pick<Integration, "credentials"> | null | undefined, key: "api_key" | "password") =>
  Boolean(str(asRecord(integration?.credentials)[key]));

/* ─── Tekshiruv ─── */

export type SiteFormErrorKey =
  | "required"
  | "slugPattern"
  | "url"
  | "sameHost"
  | "idNowhere"
  | "valueRequired";

export type SiteFormErrors = Partial<Record<string, SiteFormErrorKey>>;

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
};

const originOf = (value: string): string | null => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

/** To'liq manzilmi (`https://…`). */
export const isAbsoluteUrl = (value: string) => /^https?:\/\//i.test(value.trim());

/** Status yo'lida buyurtma ID o'rni (`{id}` yoki `{{id}}`) bormi. */
export const pathHasId = (endpoint: string) => /\{\{?\s*(id|external_order_id)\s*\}?\}/.test(endpoint);

/**
 * Forma xatolari (kalit → i18n `sites.form.err.*`). Bo'sh obyekt — saqlash mumkin.
 *
 *  - QR yo'li to'liq manzil bo'lsa — sayt manzili bilan bir xil host (backend boshqa hostni rad etadi: kalit begona
 *    serverga ketmasin).
 *  - Status yuborish yoqilgan bo'lsa: yo'l majburiy; buyurtma ID yo'lda (`{id}`) yoki tanada bo'lishi shart —
 *    aks holda sayt qaysi buyurtma ekanini bilmaydi; «Yuborilsin» yoqilgan statusning qiymati bo'sh bo'lmaydi.
 */
export const validateSiteForm = (state: SiteFormState, mode: "create" | "edit"): SiteFormErrors => {
  const errors: SiteFormErrors = {};
  if (!state.name.trim()) errors.name = "required";
  if (mode === "create") {
    if (!state.slug.trim()) errors.slug = "required";
    else if (!SLUG_PATTERN.test(state.slug.trim())) errors.slug = "slugPattern";
  }
  if (!state.market_id) errors.market_id = "required";
  const base = state.base_url.trim();
  if (!base) errors.base_url = "required";
  else if (!isHttpUrl(base)) errors.base_url = "url";
  if (state.auth_type === "login") {
    // Login manzili — to'liq URL (backend unga to'g'ridan-to'g'ri so'rov yuboradi).
    if (!state.auth_url.trim()) errors.auth_url = "required";
    else if (!isHttpUrl(state.auth_url.trim())) errors.auth_url = "url";
    if (!state.username.trim()) errors.username = "required";
    if (mode === "create" && !state.password.trim()) errors.password = "required";
  }
  const qr = state.qr_endpoint.trim();
  if (qr && isAbsoluteUrl(qr)) {
    if (!isHttpUrl(qr)) errors.qr_endpoint = "url";
    else if (!isHttpUrl(base) || originOf(qr) !== originOf(base)) errors.qr_endpoint = "sameHost";
  }
  if (state.sync_enabled) {
    const endpoint = state.update_endpoint.trim();
    if (!endpoint) errors.update_endpoint = "required";
    else if (isAbsoluteUrl(endpoint) && (!isHttpUrl(endpoint) || originOf(endpoint) !== originOf(base))) {
      errors.update_endpoint = "sameHost";
    } else if (!state.include_order_id_in_body && !pathHasId(endpoint)) errors.update_endpoint = "idNowhere";
    if (!state.status_field.trim()) errors.status_field = "required";
    if (state.include_order_id_in_body && !state.order_id_field.trim()) errors.order_id_field = "required";
    for (const event of SITE_EVENTS) {
      if (state.send[event] && !state.status_values[event].trim()) errors[`status_${event}`] = "valueRequired";
    }
  }
  return errors;
};

/* ─── Payload ─── */

const cleanMapping = (mapping: Record<SiteFieldKey, string>): Record<SiteFieldKey, string> =>
  Object.fromEntries(SITE_FIELDS.map((f) => [f.key, mapping[f.key]?.trim() || f.def])) as Record<SiteFieldKey, string>;

/** Hodisa kalitlari bo'yicha qiymatlar; bo'sh qiymat — standart (backend ham shunday qiladi). */
const eventValues = (values: Record<SiteEvent, string>): Record<SiteEvent, string> =>
  Object.fromEntries(SITE_EVENTS.map((event) => [event, values[event]?.trim() || DEFAULT_STATUS_VALUES[event]])) as Record<
    SiteEvent,
    string
  >;

export const skipActionsOf = (send: Record<SiteEvent, boolean>): SiteEvent[] => SITE_EVENTS.filter((event) => !send[event]);

export const buildSyncConfig = (state: SiteFormState) => ({
  enabled: state.sync_enabled,
  skip_actions: skipActionsOf(state.send),
  external_search: { endpoint: state.qr_endpoint.trim() || DEFAULT_QR_SEARCH_ENDPOINT },
  external_update: {
    endpoint: state.update_endpoint.trim(),
    method: state.update_method,
    status_field: state.status_field.trim() || "status",
    order_id_field: state.order_id_field.trim() || "order_id",
    include_order_id_in_body: state.include_order_id_in_body,
    use_auth: state.use_auth,
  },
});

/** Kirish maydonlari — faqat tanlangan usulniki, sirlar faqat yozilgan bo'lsa. */
const authFields = (state: SiteFormState) => {
  const out: Pick<CreateIntegrationPayload, "api_key" | "auth_url" | "username" | "password"> = {};
  if (state.auth_type === "api_key") {
    if (state.api_key.trim()) out.api_key = state.api_key.trim();
    return out;
  }
  if (state.auth_url.trim()) out.auth_url = state.auth_url.trim();
  if (state.username.trim()) out.username = state.username.trim();
  if (state.password.trim()) out.password = state.password.trim();
  return out;
};

export const buildSiteCreatePayload = (state: SiteFormState): CreateIntegrationPayload => {
  const base = state.base_url.trim();
  return {
    name: state.name.trim(),
    slug: state.slug.trim(),
    type: "api",
    status: state.is_active ? "active" : "inactive",
    credentials: {},
    role: "source",
    category: "site",
    market_id: state.market_id,
    base_url: base,
    api_url: base,
    auth_type: state.auth_type,
    ...authFields(state),
    is_active: state.is_active,
    field_mapping: cleanMapping(state.field_mapping),
    status_mapping: eventValues(state.status_values),
    status_sync_config: buildSyncConfig(state),
  };
};

/**
 * Tahrir (`PATCH`): slug yuborilmaydi (yaratilgach o'zgarmaydi). `status_mapping` — eski kalitlar ustiga hodisa
 * kalitlari (backend avval hodisa kalitini o'qiydi; eski qiymatlar yo'qolmaydi).
 */
export const buildSiteUpdatePayload = (state: SiteFormState, current: Pick<Integration, "status_mapping">): UpdateIntegrationPayload => {
  const base = state.base_url.trim();
  return {
    name: state.name.trim(),
    status: state.is_active ? "active" : "inactive",
    is_active: state.is_active,
    market_id: state.market_id,
    base_url: base,
    api_url: base,
    auth_type: state.auth_type,
    ...authFields(state),
    field_mapping: cleanMapping(state.field_mapping),
    status_mapping: { ...asRecord(current.status_mapping), ...eventValues(state.status_values) },
    status_sync_config: buildSyncConfig(state),
  };
};

/* ─── «Saytga shunday ketadi» ─── */

/** Backend `standardSyncValue`: raqamli satr son bo'lib ketadi (`"12"` → `12`), qolgani satr. */
export const standardValue = (value: string): string | number => {
  const text = value.trim();
  if (!/^(0|[1-9]\d*)$/.test(text)) return value;
  const asNumber = Number(text);
  return Number.isSafeInteger(asNumber) ? asNumber : value;
};

/** Backend `buildExternalUrl`: to'liq manzil o'zgarmaydi, nisbiy yo'l API manziliga qo'shiladi. */
export const joinUrl = (base: string, endpoint: string): string => {
  const path = endpoint.trim();
  if (isAbsoluteUrl(path)) return path;
  const root = base.trim().replace(/\/+$/, "");
  return `${root}/${path.replace(/^\/+/, "")}`;
};

/** Backend `renderStatusUpdateEndpoint`: `{id}` va `{{id}}` o'rniga saytdagi buyurtma ID si. */
export const renderStatusEndpoint = (endpoint: string, orderId: string): string =>
  endpoint
    .replace(/\{\{\s*(id|external_order_id)\s*\}\}/g, encodeURIComponent(orderId))
    .replace(/\{id\}/g, encodeURIComponent(orderId));

/** JSON tanasi bir qatorda — hujjatdagidek `{ "order_id": 12345, "status": "completed" }`. */
export const inlineJson = (body: Record<string, unknown>): string => {
  const entries = Object.entries(body);
  if (!entries.length) return "{}";
  return `{ ${entries.map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(", ")} }`;
};

/** Namuna buyurtma ID si (hujjatdagi misol). */
export const SAMPLE_ORDER_ID = "12345";

/**
 * Status so'rovi — backend `buildStatusUpdateRequest` bilan bir xil qoida (navbat va «Status sinovi» shundan).
 * `event` — qaysi hodisa namunasi; `orderId` — saytdagi buyurtma ID si.
 */
export const buildStatusRequest = (state: SiteFormState, event: SiteEvent, orderId: string = SAMPLE_ORDER_ID) => {
  const value = state.status_values[event]?.trim() || DEFAULT_STATUS_VALUES[event];
  const statusField = state.status_field.trim() || "status";
  const idField = state.order_id_field.trim() || "order_id";
  const body: Record<string, unknown> = {
    ...(state.include_order_id_in_body ? { [idField]: standardValue(orderId) } : {}),
    [statusField]: standardValue(value),
  };
  return {
    method: state.update_method,
    url: joinUrl(state.base_url.trim() || "https://sayt.uz/api", renderStatusEndpoint(state.update_endpoint.trim(), orderId)),
    body,
    auth: state.use_auth,
  };
};

/** Namuna matni — `PreviewBlock` va hujjat nusxasi shu bilan. */
export const statusPreviewText = (state: SiteFormState, event: SiteEvent, orderId: string = SAMPLE_ORDER_ID): string => {
  const request = buildStatusRequest(state, event, orderId);
  return [
    `${request.method} ${request.url}`,
    ...(request.auth ? ["Authorization: Bearer ••••••"] : []),
    "Content-Type: application/json",
    "",
    inlineJson(request.body),
  ].join("\n");
};

/** Namuna uchun hodisa — birinchi yuboriladigan (odatda «Sotildi»). */
export const previewEventOf = (send: Record<SiteEvent, boolean>): SiteEvent => SITE_EVENTS.find((event) => send[event]) ?? "sold";

/** QR so'rovi namunasi: `POST https://…/qrorder/find` + `{ "qr_code": "…" }`. */
export const qrPreviewText = (state: Pick<SiteFormState, "base_url" | "qr_endpoint">, sampleQr = "1737123456789123"): string =>
  [
    `POST ${joinUrl(state.base_url.trim() || "https://sayt.uz/api", state.qr_endpoint.trim() || DEFAULT_QR_SEARCH_ENDPOINT)}`,
    inlineJson({ qr_code: sampleQr }),
  ].join("\n");

/** Sayt hosti (ro'yxatdagi ikkinchi qator): `https://api.lidershop.uz/v1` → `api.lidershop.uz/v1`. */
export const siteHostOf = (integration: Pick<Integration, "base_url" | "api_url">): string => {
  const raw = str(integration.base_url) || str(integration.api_url);
  return raw.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
};
