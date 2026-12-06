import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { queryKeys } from "../../shared/config/queryKeys";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";

/**
 * CARRIER API AKKAUNTLARI — tashqi yetkazuvchi kompaniya bizda BITTA KURYER bo'lib ishlaydi va `/carrier/*` ga
 * `X-Api-Key` (`elc_…`) bilan kiradi. Boshqaruv — `admin/carriers` (SUPERADMIN, ADMIN; backend
 * `apps/api-gateway/src/carrier-admin-gateway.controller.ts`, mantiq `integration-service/src/carrier`).
 *
 * ⚠️ API KALIT FAQAT BIR MARTA keladi — yaratish va rotatsiya javobida (bazada sha256 hash). Shu sabab:
 *  - kalit HECH QACHON so'rov keshiga yozilmaydi: ro'yxat (`GET`) kalitsiz, yaratish/rotatsiya — mutatsiya;
 *  - mutatsiyalar `gcTime: 0` — chaqiruvchi kalitni oynaga olib, `reset()` qilgach u mutatsiya keshida ham qolmaydi;
 *  - kalit `localStorage` / URL'ga hech qachon tushmaydi (oyna holatida, yopilganda o'chiriladi).
 *
 * O'chirish (DELETE) backendda yo'q: ish tugasa akkaunt to'xtatiladi (`STATUS`), kuryer bo'shamaydi.
 */

export type CarrierAccount = {
  id: string;
  name: string;
  /** Bog'langan KURYER user id — akkaunt yaratilgach o'zgarmaydi. */
  courier_user_id: string;
  /** Kanonik IP qoidalari; `null` — cheklov yo'q. */
  ip_allowlist: string[] | null;
  /** `false` — kompaniya so'rovlari 403 «Carrier akkaunt faol emas». */
  is_active: boolean;
  /**
   * ROLLBACK RUXSATI (ega qarori 2026-11-14, sukut `false`): `false` — kompaniya yuborgan `status: "rollback"`
   * noma'lum holat qiymati kabi 400 bilan rad etiladi, xato natijani Elchi operatori tuzatadi; `true` — rollback
   * odatdagidek ishlaydi. Kompaniyaga ko'rsatilmaydi (Swagger, hujjat, «Kompaniya dasturchisi uchun» bloki).
   * `null` — backend maydonni bermadi (eski versiya): o'chiq deb ko'rsatiladi, kalit o'chirilgan.
   */
  rollback_enabled: boolean | null;
  createdAt: string;
  updatedAt: string;
};

/**
 * «Yangi kuryer yaratish» (2026-12-03): kuryer va akkaunt BITTA amalda (HQ filialida). `name` berilmasa backend
 * «<kompaniya> kuryeri» deb nomlaydi. Telefon band — 400 `courier_phone_taken`; boshqa kuryer xatosi — `courier_invalid`.
 */
export type CreateCarrierCourierDto = {
  name?: string;
  phone: string;
  tariff_home: number;
  tariff_center: number;
};

/** Kuryer — `courier_id` (mavjud HQ kuryeri) YOKI `courier` (yangi) — aniq bittasi. */
export type CreateCarrierAccountDto = {
  name: string;
  ip_allowlist?: string[];
} & ({ courier_id: string; courier?: never } | { courier: CreateCarrierCourierDto; courier_id?: never });

/**
 * STATUS LUG'ATI (Courier API `POST /orderstatus/update`): kompaniya qiymati (kichik harfda) → Elchi amali.
 * `sold` — sotildi, `cancelled` — bekor (qaytardi), `rollback` — qayta kutishga (faqat rollback ruxsati yoqilgan
 * akkauntda ishlaydi), `ack` — qabul qilinadi, holat o'zgarmaydi (yetkazilmoqda).
 */
export const CARRIER_STATUS_ACTIONS = ["sold", "cancelled", "rollback", "ack"] as const;
export type CarrierStatusAction = (typeof CARRIER_STATUS_ACTIONS)[number];
export type CarrierStatusMap = Record<string, CarrierStatusAction>;
/** Backend chegaralari (`libs/common/src/integration/carrier-status-map.ts`). */
export const CARRIER_STATUS_MAP_MAX_ENTRIES = 50;
export const CARRIER_STATUS_MAP_KEY_MAX_LENGTH = 32;

/**
 * «Ulardagi posilkalar» (2026-12-06): kompaniya kuryeri qo'lidagi posilkalar sanog'i — `GET admin/carriers/:id` dagi
 * `parcels` va `…/parcels` dagi `summary` (bir xil). `active` — yo'lda / kuryerda / mijozni kutmoqda, `cancelled_held` —
 * bekor qilingan, hali qaytarilmagan; `active_amount` — faollar summasi (so'm).
 */
export type CarrierParcelsSummary = {
  active: number;
  cancelled_held: number;
  total: number;
  active_amount: number;
};

/** `GET admin/carriers/:id` — akkaunt + saqlangan lug'at (`null` — standart) + standart lug'at. */
export type CarrierAccountDetail = CarrierAccount & {
  status_map: CarrierStatusMap | null;
  status_map_defaults: CarrierStatusMap;
  /** Order-service javob bermasa (3 s) yoki eski backend — `null`: son noma'lum, «0» deb ko'rsatilmaydi. */
  parcels: CarrierParcelsSummary | null;
};

/** «Posilkalar» tabi holat filtri (backend `status`, vergul bilan). `on_the_road` — `on the road`. */
export const CARRIER_PARCEL_STATUSES = ["on_the_road", "waiting", "waiting_customer", "cancelled"] as const;
export type CarrierParcelStatus = (typeof CARRIER_PARCEL_STATUSES)[number];

export type CarrierParcel = {
  id: string;
  order_number: string | null;
  status: string;
  total_price: number;
  /** Mijozdan olinadigan naqd: `total_price − paid_online_amount`. */
  cod_amount: number;
  where_deliver: string | null;
  customer: { name: string | null; phone_number: string | null } | null;
  region: { id: string; name: string } | null;
  district: { id: string; name: string } | null;
  market: { id: string; name: string } | null;
  /** Kuryer qo'liga o'tgan payt. */
  last_handover_at: string | null;
  created_at: string | null;
};

export type CarrierParcelsPage = {
  items: CarrierParcel[];
  total: number;
  page: number;
  limit: number;
  /** Filtrsiz sanoq (tab nishoni, «Ulardagi N posilka»); olinmasa `null`. */
  summary: CarrierParcelsSummary | null;
};

export type CarrierParcelsParams = { page: number; limit: number; status?: CarrierParcelStatus };

/** So'rovlar jurnali / faollikdagi amal turlari (backend `CARRIER_REQUEST_KINDS`). */
export const CARRIER_REQUEST_KINDS = [
  "token",
  "qr",
  "status",
  "returns",
  "orders",
  "cashbox",
  "scan",
  "payment",
  "debt",
  "ping",
  "other",
] as const;
export type CarrierRequestKind = (typeof CARRIER_REQUEST_KINDS)[number];

export type CarrierKindActivity = {
  count_24h: number;
  count_7d: number;
  errors_24h: number;
  errors_7d: number;
  last_request_at: string | null;
};

export type CarrierActivity = {
  kinds: Record<CarrierRequestKind, CarrierKindActivity>;
  total: CarrierKindActivity;
  /** 24 soatda QR/skan bor, natija (`status`) yo'q — «Natija kelmayapti». */
  no_result_alert: boolean;
  no_result_alert_sent_on: string | null;
};

export type CarrierRequestLogItem = {
  id: string;
  kind: string;
  method: string;
  path: string;
  status_code: number;
  error_code: string | null;
  message: string | null;
  duration_ms: number;
  createdAt: string;
};

export type CarrierRequestsPage = {
  items: CarrierRequestLogItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};

export type CarrierRequestsParams = {
  page: number;
  limit: number;
  only_errors?: boolean;
  kind?: CarrierRequestKind;
};

/**
 * `PATCH` — faqat o'zgargan maydon; `ip_allowlist: []` — cheklov olib tashlanadi. `rollback_enabled` — alohida
 * kalit (`setRollback`); yaratishda yuborilmaydi (backend rad etadi: yangi akkaunt doim `false`).
 */
export type UpdateCarrierAccountDto = {
  name?: string;
  ip_allowlist?: string[];
  rollback_enabled?: boolean;
};

/** Yaratish javobi: akkaunt + `courier_name` + BIR MARTALIK `api_key`. */
export type CreatedCarrierAccount = CarrierAccount & {
  courier_name: string | null;
  api_key: string;
};
export type RotatedCarrierKey = { id: string; api_key: string };

/**
 * Yaratish, rotatsiya va yoqish — identity tekshiruvi (≤ 6,5 s) + DB; gateway `CARRIER_IDENTITY_TIMEOUT_MS` = 20 s
 * kutadi. Brauzer undan ko'proq kutadi: gateway javobi (504 ham) yo'lda qolmasin — aks holda kalit yaratilib,
 * hech kimga yetmay yo'qolardi. Vaqt tugasa natija noma'lum («Javob kelmadi» oynasi).
 */
export const CARRIER_IDENTITY_REQUEST_TIMEOUT_MS = 30_000;

/** Gateway `successRes` qobig'ini (`{ statusCode, message, data }`) bir qatlam ochadi. */
const unwrap = (raw: unknown): unknown =>
  raw && typeof raw === "object" && !Array.isArray(raw) && "data" in raw
    ? (raw as { data: unknown }).data
    : raw;

const text = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value);

const toAccount = (row: Record<string, unknown>): CarrierAccount => ({
  id: text(row.id),
  name: text(row.name),
  courier_user_id: text(row.courier_user_id),
  ip_allowlist: Array.isArray(row.ip_allowlist) ? row.ip_allowlist.map(text).filter(Boolean) : null,
  is_active: row.is_active === true,
  // Faqat haqiqiy boolean: maydon yo'q yoki boshqa tur — eski backend (kalit o'chirilgan, «o'chiq» ko'rinadi).
  rollback_enabled: typeof row.rollback_enabled === "boolean" ? row.rollback_enabled : null,
  createdAt: text(row.createdAt),
  updatedAt: text(row.updatedAt),
});

/** `GET admin/carriers` javobi. Kutilmagan shakl — xato (bo'sh ro'yxat «hali yo'q» deb yolg'on ko'rsatardi). */
export const readCarrierAccounts = (raw: unknown): CarrierAccount[] => {
  const payload = unwrap(raw);
  if (!Array.isArray(payload))
    throw new Error("Carrier akkauntlar ro'yxati kutilmagan shaklda keldi");
  return payload
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    .map(toAccount);
};

/**
 * 2xx javob o'qilmadi (kalit yo'q yoki shakl kutilmagan). Server amalni BAJARGAN — akkaunt yaratilgan yoki kalit
 * almashtirilgan, lekin kalit bizga yetmadi: chaqiruvchi buni «natija noma'lum» deb ko'rsatadi (`classifyCarrierError`
 * → `unknown`: ro'yxatni yangilash, kalitni qayta yangilash), oddiy xato xabari emas.
 */
export class CarrierUnreadableResponseError extends Error {
  readonly kind = "unreadable" as const;
  constructor() {
    super("Javobda API kalit yo'q");
    this.name = "CarrierUnreadableResponseError";
  }
}

/**
 * `PATCH` javobi — saqlangan akkaunt (backend `toView`, ro'yxat qatori bilan bir xil shakl). Shakl kutilmagan bo'lsa
 * `null`: saqlash baribir bajarilgan, ro'yxat fonda yangilanadi.
 */
export const readUpdatedCarrier = (raw: unknown): CarrierAccount | null => {
  const payload = unwrap(raw);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const account = toAccount(payload as Record<string, unknown>);
  return account.id ? account : null;
};

/** Yaratish javobi — kalitsiz javob o'qilmaydi: kalitni boshqa joydan olib bo'lmaydi. */
export const readCreatedCarrier = (raw: unknown): CreatedCarrierAccount => {
  const payload = unwrap(raw);
  const row = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const apiKey = text(row.api_key);
  if (!apiKey) throw new CarrierUnreadableResponseError();
  return {
    ...toAccount(row),
    courier_name:
      row.courier_name === null || row.courier_name === undefined ? null : text(row.courier_name),
    api_key: apiKey,
  };
};

export const readRotatedKey = (raw: unknown): RotatedCarrierKey => {
  const payload = unwrap(raw);
  const row = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const apiKey = text(row.api_key);
  if (!apiKey) throw new CarrierUnreadableResponseError();
  return { id: text(row.id), api_key: apiKey };
};

const isActionValue = (value: unknown): value is CarrierStatusAction =>
  typeof value === "string" && (CARRIER_STATUS_ACTIONS as readonly string[]).includes(value);

/** Lug'at obyekti — faqat ma'lum amallar; obyekt bo'lmasa yoki bo'sh bo'lsa `null`. */
export const readCarrierStatusMap = (value: unknown): CarrierStatusMap | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out: CarrierStatusMap = {};
  for (const [key, action] of Object.entries(value as Record<string, unknown>)) {
    if (isActionValue(action)) out[key] = action;
  }
  return Object.keys(out).length ? out : null;
};

/** `GET admin/carriers/:id`. Akkaunt id'si yo'q — xato (bo'sh sahifa «topilmadi» deb yolg'on ko'rsatardi). */
export const readCarrierAccountDetail = (raw: unknown): CarrierAccountDetail => {
  const payload = unwrap(raw);
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    throw new Error("Carrier akkaunt kutilmagan shaklda keldi");
  const row = payload as Record<string, unknown>;
  const account = toAccount(row);
  if (!account.id) throw new Error("Carrier akkaunt kutilmagan shaklda keldi");
  return {
    ...account,
    status_map: readCarrierStatusMap(row.status_map),
    status_map_defaults: readCarrierStatusMap(row.status_map_defaults) ?? {},
    parcels: readCarrierParcelsSummary(row.parcels),
  };
};

const count = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

/** Sanoq obyekti — `active` son bo'lmasa (yo'q, `null`, eski backend) butunlay `null`. */
export function readCarrierParcelsSummary(raw: unknown): CarrierParcelsSummary | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (row.active === null || row.active === undefined || !Number.isFinite(Number(row.active))) return null;
  const active = count(row.active);
  const cancelledHeld = count(row.cancelled_held);
  return {
    active,
    cancelled_held: cancelledHeld,
    total: row.total === null || row.total === undefined ? active + cancelledHeld : count(row.total),
    active_amount: count(row.active_amount),
  };
}

const named = (raw: unknown): { id: string; name: string } | null => {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const name = text(row.name).trim();
  return name ? { id: text(row.id), name } : null;
};

/** `GET admin/carriers/:id/parcels` — `{ items, total, page, limit, summary }`. Kutilmagan shakl — xato. */
export const readCarrierParcels = (raw: unknown): CarrierParcelsPage => {
  const payload = unwrap(raw);
  const page = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  if (!page || !Array.isArray(page.items)) throw new Error("Kompaniya posilkalari kutilmagan shaklda keldi");
  const items = page.items
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    .map((row): CarrierParcel => {
      const customer = row.customer && typeof row.customer === "object" ? (row.customer as Record<string, unknown>) : null;
      return {
        id: text(row.id),
        order_number: row.order_number ? text(row.order_number) : null,
        status: text(row.status),
        total_price: count(row.total_price),
        cod_amount: count(row.cod_amount ?? row.total_price),
        where_deliver: row.where_deliver ? text(row.where_deliver) : null,
        customer: customer
          ? { name: customer.name ? text(customer.name) : null, phone_number: customer.phone_number ? text(customer.phone_number) : null }
          : null,
        region: named(row.region),
        district: named(row.district),
        market: named(row.market),
        last_handover_at: typeof row.last_handover_at === "string" && row.last_handover_at ? row.last_handover_at : null,
        created_at: typeof row.created_at === "string" && row.created_at ? row.created_at : null,
      };
    });
  return {
    items,
    total: count(page.total),
    page: Math.max(1, count(page.page) || 1),
    limit: count(page.limit) || items.length,
    summary: readCarrierParcelsSummary(page.summary),
  };
};

const toKindActivity = (raw: unknown): CarrierKindActivity => {
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    count_24h: count(row.count_24h),
    count_7d: count(row.count_7d),
    errors_24h: count(row.errors_24h),
    errors_7d: count(row.errors_7d),
    last_request_at: typeof row.last_request_at === "string" && row.last_request_at ? row.last_request_at : null,
  };
};

/** `GET admin/carriers/:id/activity` — har tur doim bor (yo'q bo'lsa 0 bilan). */
export const readCarrierActivity = (raw: unknown): CarrierActivity => {
  const payload = unwrap(raw);
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    throw new Error("Carrier faolligi kutilmagan shaklda keldi");
  const row = payload as Record<string, unknown>;
  const kindsRaw = row.kinds && typeof row.kinds === "object" ? (row.kinds as Record<string, unknown>) : {};
  const kinds = Object.fromEntries(
    CARRIER_REQUEST_KINDS.map((kind) => [kind, toKindActivity(kindsRaw[kind])]),
  ) as Record<CarrierRequestKind, CarrierKindActivity>;
  return {
    kinds,
    total: toKindActivity(row.total),
    no_result_alert: row.no_result_alert === true,
    no_result_alert_sent_on:
      typeof row.no_result_alert_sent_on === "string" ? row.no_result_alert_sent_on : null,
  };
};

/** `GET admin/carriers/:id/requests` — `{ items, meta }`. */
export const readCarrierRequests = (raw: unknown): CarrierRequestsPage => {
  const payload = unwrap(raw);
  const page = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  if (!page || !Array.isArray(page.items)) throw new Error("So'rovlar jurnali kutilmagan shaklda keldi");
  const meta = page.meta && typeof page.meta === "object" ? (page.meta as Record<string, unknown>) : {};
  const items = page.items
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    .map((row) => ({
      id: text(row.id),
      kind: text(row.kind),
      method: text(row.method),
      path: text(row.path),
      status_code: count(row.status_code),
      error_code: row.error_code ? text(row.error_code) : null,
      message: row.message ? text(row.message) : null,
      duration_ms: count(row.duration_ms),
      createdAt: text(row.createdAt),
    }));
  return {
    items,
    meta: {
      page: Math.max(1, count(meta.page) || 1),
      limit: count(meta.limit) || items.length,
      total: count(meta.total),
      totalPages: Math.max(1, count(meta.totalPages) || 1),
    },
  };
};

/** Bitta akkaunt (status lug'ati bilan) — akkaunt sahifasi. */
export const useCarrierAccount = (id: string | undefined, options?: SilentErrorOption) =>
  useQuery({
    queryKey: queryKeys.carrierAccounts.detail(id ?? ""),
    queryFn: () =>
      api.get(API_ENDPOINTS.CARRIERS.BY_ID(id ?? "")).then((res) => readCarrierAccountDetail(res.data)),
    enabled: Boolean(id),
    ...silentErrorMeta(options),
  });

/** Faollik: ro'yxat (har qator), umumiy sahifa («Diqqat talab qiladi») va akkaunt sahifasi. */
export const carrierActivityQuery = (id: string) => ({
  queryKey: queryKeys.carrierAccounts.activity(id),
  queryFn: () => api.get(API_ENDPOINTS.CARRIERS.ACTIVITY(id)).then((res) => readCarrierActivity(res.data)),
  // Hisoblagichlar daqiqalab o'zgaradi — tab almashganda qayta-qayta so'ralmasin.
  staleTime: 60_000,
  meta: { silentError: true },
});

export const useCarrierActivity = (id: string | undefined) =>
  useQuery({ ...carrierActivityQuery(id ?? ""), enabled: Boolean(id) });

export const useCarrierRequests = (id: string, params: CarrierRequestsParams) =>
  useQuery({
    queryKey: queryKeys.carrierAccounts.requests(id, params),
    queryFn: () =>
      api
        .get(API_ENDPOINTS.CARRIERS.REQUESTS(id), {
          params: {
            page: params.page,
            limit: params.limit,
            ...(params.only_errors ? { only_errors: "true" } : {}),
            ...(params.kind ? { kind: params.kind } : {}),
          },
        })
        .then((res) => readCarrierRequests(res.data)),
    placeholderData: keepPreviousData,
    meta: { silentError: true },
  });

/** «Posilkalar» tabi — kompaniya kuryeri qo'lidagi posilkalar (holat filtri, sahifa). */
export const useCarrierParcels = (id: string, params: CarrierParcelsParams) =>
  useQuery({
    queryKey: queryKeys.carrierAccounts.parcels(id, params),
    queryFn: () =>
      api
        .get(API_ENDPOINTS.CARRIERS.PARCELS(id), {
          params: { page: params.page, limit: params.limit, ...(params.status ? { status: params.status } : {}) },
        })
        .then((res) => readCarrierParcels(res.data)),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    meta: { silentError: true },
  });

/** `options.enabled` — faqat SUPERADMIN / ADMIN (`canManageCarrierAccounts`); boshqa rolda 403 bo'lardi. */
export const useCarrierAccounts = (options?: SilentErrorOption & { enabled?: boolean }) =>
  useQuery({
    queryKey: queryKeys.carrierAccounts.all,
    queryFn: () =>
      api.get(API_ENDPOINTS.CARRIERS.BASE).then((res) => readCarrierAccounts(res.data)),
    enabled: options?.enabled ?? true,
    ...silentErrorMeta(options),
  });

export const useCarrierAccountActions = () => {
  const client = useQueryClient();
  /**
   * Ro'yxat fonda yangilanadi — kalit oynasi refetch'ni kutmaydi. `onSettled`: XATODA HAM — natija noma'lum
   * (504, vaqt tugadi, tarmoq) bo'lsa akkaunt yaratilgan, kalit almashgan yoki holat o'zgargan bo'lishi mumkin;
   * 409 / 400 / 404 da ham ro'yxat eskirgan bo'lishi mumkin (poyga, kuryer o'zgargan).
   */
  const invalidate = () => {
    void client.invalidateQueries({ queryKey: queryKeys.carrierAccounts.all });
  };

  const create = useMutation({
    mutationFn: (dto: CreateCarrierAccountDto) =>
      api
        .post(API_ENDPOINTS.CARRIERS.BASE, dto, { timeout: CARRIER_IDENTITY_REQUEST_TIMEOUT_MS })
        .then((res) => readCreatedCarrier(res.data)),
    // Kalit mutatsiya keshida qolmasin: chaqiruvchi `reset()` qilgach darhol yig'iladi.
    gcTime: 0,
    onSettled: invalidate,
  });

  const update = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateCarrierAccountDto }) =>
      api.patch(API_ENDPOINTS.CARRIERS.BY_ID(id), dto).then((res) => readUpdatedCarrier(res.data)),
    /**
     * Saqlangan akkaunt ro'yxat keshiga DARHOL yoziladi (fondagi yangilanishni kutmasdan): sekin tarmoqda saqlashdan
     * keyin darhol qayta ochilgan «Tahrirlash» eski nom / IP ro'yxatidan boshlanmasin.
     */
    onSuccess: (saved) => {
      if (!saved) return;
      client.setQueryData<CarrierAccount[]>(queryKeys.carrierAccounts.all, (list) =>
        list?.map((row) => (row.id === saved.id ? saved : row)),
      );
    },
    onSettled: invalidate,
  });

  /**
   * ROLLBACK RUXSATI — `PATCH admin/carriers/:id { rollback_enabled }` (faqat shu maydon). Javobdagi saqlangan
   * akkaunt ro'yxat keshiga DARHOL yoziladi va ro'yxat qayta so'ralmaydi (kalit holati javobdan — ortiqcha GET yo'q).
   * Javob so'ralgan qiymatni tasdiqlamasa (o'qilmadi yoki maydon boshqa) va xatoda (natija noma'lum bo'lishi mumkin:
   * 504, tarmoq; 409 / 404 da ro'yxat eskirgan) — ro'yxat serverdan qayta o'qiladi: kalit taxminni emas, bazani
   * ko'rsatsin. Optimistik yangilanish yo'q — pulga ta'sir qiladigan kalit tasdiqlangan qiymatdan boshqasini ko'rsatmaydi.
   */
  const setRollback = useMutation({
    mutationFn: ({ id, rollback_enabled }: { id: string; rollback_enabled: boolean }) =>
      api
        .patch(API_ENDPOINTS.CARRIERS.BY_ID(id), { rollback_enabled })
        .then((res) => readUpdatedCarrier(res.data)),
    onSuccess: (saved, { rollback_enabled }) => {
      if (!saved || saved.rollback_enabled !== rollback_enabled) {
        invalidate();
        return;
      }
      client.setQueryData<CarrierAccount[]>(queryKeys.carrierAccounts.all, (list) =>
        list?.map((row) => (row.id === saved.id ? saved : row)),
      );
    },
    onError: invalidate,
  });

  /**
   * STATUS LUG'ATI — `PATCH admin/carriers/:id { status_map }`: butun jadval (standartni to'liq almashtiradi) yoki
   * `null` (standart lug'atga qaytish). Yaroqsiz — 400 (hech narsa yozilmaydi). Saqlangach akkaunt qayta o'qiladi.
   */
  const updateStatusMap = useMutation({
    mutationFn: ({ id, status_map }: { id: string; status_map: CarrierStatusMap | null }) =>
      api.patch(API_ENDPOINTS.CARRIERS.BY_ID(id), { status_map }).then((res) => readUpdatedCarrier(res.data)),
    onSettled: (_saved, _error, { id }) => {
      void client.invalidateQueries({ queryKey: queryKeys.carrierAccounts.detail(id) });
    },
  });

  const rotateKey = useMutation({
    mutationFn: (id: string) =>
      api
        .post(API_ENDPOINTS.CARRIERS.ROTATE_KEY(id), undefined, {
          timeout: CARRIER_IDENTITY_REQUEST_TIMEOUT_MS,
        })
        .then((res) => readRotatedKey(res.data)),
    gcTime: 0,
    onSettled: invalidate,
  });

  const setActive = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      api
        .post(
          API_ENDPOINTS.CARRIERS.STATUS(id),
          { is_active },
          { timeout: CARRIER_IDENTITY_REQUEST_TIMEOUT_MS },
        )
        .then((res) => res.data),
    onSettled: invalidate,
  });

  return { create, update, setRollback, updateStatusMap, rotateKey, setActive };
};
