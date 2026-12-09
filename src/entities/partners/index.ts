import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";

/**
 * Partner API hamkorlari (admin).
 *
 * Hamkor — Elchi'ga tashqi tizimdan (BeePost, marketplace) buyurtma yuboradigan
 * taraf. U API kalit bilan `/partner/*` ga kiradi; biz esa unga holat
 * o'zgarishlarini webhook orqali qaytaramiz.
 *
 * ⚠️ API KALIT FAQAT BIR MARTA ko'rsatiladi — yaratish va rotatsiya javobida.
 * Bazada faqat sha256 hash saqlanadi, ya'ni kalitni QAYTA ko'rsatib bo'lmaydi.
 */

export interface PartnerWebhookSummary {
  pending: number;
  failed: number;
  completed: number;
  last_delivered_at: string | null;
}

/**
 * HAMKOR TURI (2026-12-03): `delivery_service` — «Biz yetkazamiz» (Beepost kabi yetkazish xizmati), `marketplace` —
 * «Marketplace'lar» (ko'p sotuvchili maydon). API ikkalasi uchun bir xil — tur faqat qaysi tabda turishini belgilaydi.
 * Eski backend maydonni bermasa — `delivery_service` (migratsiya ham shunday belgilaydi).
 */
export const PARTNER_KINDS = ["delivery_service", "marketplace"] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];
export const partnerKindOf = (partner: { kind?: unknown } | null | undefined): PartnerKind =>
  partner?.kind === "marketplace" ? "marketplace" : "delivery_service";

/**
 * POSILKA SANOQLARI (2026-12-06, dizayn «Bugun kelgan» / «Yo'lda»): hamkorning faol marketlari bo'yicha. `today` —
 * bugungi ish kunida kelgan (Toshkent vaqti), `in_transit` — Elchi qo'lida, yakunlanmagan, `awaiting_intake` — hamkor
 * yubordi, Elchi hali qabul qilmagan. Order-service javob bermasa (3 s) — butun obyekt `null` (son noma'lum, «—»).
 */
export interface PartnerParcelCounts {
  today: number;
  in_transit: number;
  awaiting_intake: number;
}

const finiteCount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

/** `parcels` obyekti — `today` va `in_transit` son bo'lmasa `null`. */
export const readPartnerParcels = (raw: unknown): PartnerParcelCounts | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const today = finiteCount(row.today);
  const inTransit = finiteCount(row.in_transit);
  if (today === null || inTransit === null) return null;
  return { today, in_transit: inTransit, awaiting_intake: finiteCount(row.awaiting_intake) ?? 0 };
};

export interface Partner {
  id: string;
  name: string;
  kind?: PartnerKind;
  /** Ro'yxat qatorida (2026-12-06); yo'q yoki `null` — noma'lum. O'qish — `readPartnerParcels`. */
  parcels?: PartnerParcelCounts | null;
  webhook_url: string | null;
  /** Sinov manzili — hodisa nusxasi shu yerga ham ketadi. */
  sandbox_webhook_url?: string | null;
  /**
   * SINOV REJIMI YOQILGANMI.
   *
   * ⚠️ MANZILNING BORLIGI BILAN ARALASHTIRMANG. Manzil saqlanib, kalit
   * o'chiq bo'lishi mumkin — o'shanda nusxa KETMAYDI. Ilgari kalit degan
   * tushuncha yo'q edi va "sozlangan" holati faqat manzildan hisoblanardi.
   */
  sandbox_enabled?: boolean;
  /**
   * Sinov sekreti sozlanganmi — sekretning O'ZI emas.
   *
   * Backend shifrlangan qiymatni javobdan o'chirib, faqat shu bayroqni
   * beradi: "sozlangan" ni ko'rsatish uchun sirni yuborish shart emas.
   */
  has_sandbox_secret?: boolean;
  /**
   * KUNLIK CHEGARAGA BO'YSUNMAYDI (ega 2026-12-09, P0-3 — Rizo). Yoqilsa shu hamkorning posilkalari «Kun
   * tartibi» yopiq paytda ham yaratiladi va qopi o'sha kuni skanerlanadi. Backend ≤60 s da kuchga kiritadi.
   */
  intake_cutoff_exempt?: boolean;
  is_active: boolean;
  createdAt: string;
  webhooks?: PartnerWebhookSummary;
}

export interface PartnerWebhookRow {
  id: string;
  partner_id: string;
  order_id: string;
  external_order_id: string;
  event_type: string;
  new_status: string | null;
  status: "pending" | "processing" | "completed" | "permanently_failed";
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  next_retry_at: string | null;
  delivered_at: string | null;
  created_at: string;
  payload: Record<string, unknown>;
}

/**
 * Tahrirlash. Maydon semantikasi backend bilan BIR XIL:
 *   • berilmasa   — tegilmaydi;
 *   • bo'sh satr  — tozalanadi.
 */
export interface UpdatePartnerDto {
  name?: string;
  webhook_url?: string;
  webhook_secret?: string;
  /**
   * SANDBOX manzili — har bir hodisaning NUSXASI shu yerga ham yuboriladi
   * (`sandbox: true` bayrog'i bilan).
   *
   * Prodakshnda `webhook_url` haqiqiy qabul qiluvchiga qaratilgan va unga
   * tegib bo'lmaydi. Integratsiyani tekshirish uchun esa haqiqiy hodisalar
   * oqimini ko'rish kerak — sinov buyurtmasi yaratmasdan.
   *
   * Sandboxga yuborish "eng yaxshi harakat": xatosi asosiy yetkazishga
   * TA'SIR QILMAYDI va qayta urinilmaydi.
   */
  sandbox_webhook_url?: string;
  /**
   * ⚠️ ALOHIDA SEKRET SHART — izoh ilgari TESKARISINI yozardi ("berilmasa
   * asosiy sekret ishlatiladi") va kod haqiqatan shunday qilardi, ya'ni
   * PRODAKSHN imzo kaliti dev hostga yuborilardi. Sinov muhitlari kamroq
   * himoyalangan; kalit oqsa u bilan HAQIQIY webhook imzolash mumkin
   * bo'lardi. Endi o'z sekreti bo'lmasa nusxa umuman ketmaydi.
   */
  sandbox_webhook_secret?: string;
  /**
   * SINOV REJIMI KALITI.
   *
   * ⚠️ Yoqish uchun backend manzil VA alohida sekretni talab qiladi (400
   * qaytaradi) — aks holda operator "yoqdim" deb o'ylab yurardi, nusxa esa
   * ketmasdi va sabab faqat server logida qolardi.
   */
  sandbox_enabled?: boolean;
  /**
   * KUNLIK CHEGARAGA BO'YSUNMAYDI (ega 2026-12-09, P0-3 — Rizo). Yoqilsa shu hamkorning posilkalari «Kun
   * tartibi» yopiq paytda ham yaratiladi va qopi o'sha kuni skanerlanadi. Backend ≤60 s da kuchga kiritadi.
   */
  intake_cutoff_exempt?: boolean;
  ip_allowlist?: string[];
  kind?: PartnerKind;
  /**
   * STATUS LUG'ATI — BUTUN lug'at almashadi: `{ "<bizning status kodi>": "<ularning qiymati>" }`. Qiymatlar 1–64
   * belgi va takrorlanmaydi (aks holda 400); `null` / `{}` — lug'at o'chadi (bizning nom ketadi).
   */
  status_map?: Record<string, string> | null;
}

/** `POST /admin/partners/:id/webhook-test` javobi. */
export interface WebhookTestResult {
  ok: boolean;
  url: string;
  used_saved_url: boolean;
  http_status: number | null;
  duration_ms: number;
  response_body: string | null;
  error: string | null;
  /** Qabul qiluvchi tomonda solishtirib, sekret mosligini tekshirish uchun. */
  signature_sent: string;
  secret_configured: boolean;
  event_id: string;
  /** Qaysi manzilga ketdi: asosiy yoki sinov (`sandbox`) — jeU3eztP. */
  target?: string;
  /** Qaysi sekret bilan imzolandi (`sandbox` — sinov sekreti). */
  secret_used?: string;
}

export interface CreatePartnerDto {
  name: string;
  kind?: PartnerKind;
  webhook_url?: string;
  /** Berilmasa backend o'zi yaratadi (`whsec_…`) va javobda BIR MARTA qaytaradi. */
  webhook_secret?: string;
  ip_allowlist?: string[];
  /**
   * KUNLIK CHEGARAGA BO'YSUNMAYDI (ega 2026-12-09, P0-3 — Rizo). Yoqilsa shu hamkorning posilkalari «Kun
   * tartibi» yopiq paytda ham yaratiladi va qopi o'sha kuni skanerlanadi. Backend ≤60 s da kuchga kiritadi.
   */
  intake_cutoff_exempt?: boolean;
}

/** Yaratish javobi: API kalit va (avto yaratilgan bo'lsa) webhook sekreti — ikkalasi ham faqat shu javobda. */
export interface CreatedPartner {
  id: string;
  api_key: string;
  webhook_secret: string | null;
  webhook_secret_generated: boolean;
}

/** `GET admin/partners/:id` — `status_map_catalog` qatori (bizning status kodi, slug, o'zbekcha ma'no). */
export interface PartnerStatusCatalogEntry {
  code: string;
  key: string;
  meaning_uz: string;
}

/** `GET admin/partners/:id` — sirlarsiz hamkor + status lug'ati. */
export interface PartnerDetail {
  id: string;
  name: string;
  kind: PartnerKind;
  is_active: boolean;
  webhook_url: string | null;
  status_map: Record<string, string>;
  status_map_catalog: PartnerStatusCatalogEntry[];
  created_at: string | null;
  /** «Bugun kelgan» / «Yo'lda» — noma'lum bo'lsa `null`. */
  parcels: PartnerParcelCounts | null;
}

/** Ularning qiymati uzunligi chegarasi (backend `PARTNER_STATUS_VALUE_MAX`). */
export const PARTNER_STATUS_VALUE_MAX = 64;

/** `GET admin/partners/:id/markets` qatori. */
export interface PartnerMarketRow {
  ref_id: string;
  external_seller_id: string;
  seller_name: string | null;
  elchi_market_id: string;
  /** `linked` — market bor; `missing` — market topilmadi (amalda bog'lanmagan); `unknown` — identity javob bermadi. */
  market_status: "linked" | "missing" | "unknown";
  market_name: string | null;
  phone_number: string | null;
  created_at: string | null;
  /** Sotuvchi «Bugun» (2026-12-06): bugun kelgan, yo'lda, qabul kutilmoqda; order-service javob bermasa `null` («—»). */
  today: number | null;
  in_transit: number | null;
  awaiting_intake: number | null;
}

/** `POST admin/partners/:id/markets` — mavjud marketga bog'lash yoki yangi market yaratish. */
export type LinkPartnerMarketDto =
  | { mode: "link"; external_seller_id: string; elchi_market_id: string }
  | {
      mode: "create";
      external_seller_id: string;
      name: string;
      phone: string;
      tariff_home?: number;
      tariff_center?: number;
    };

export interface PartnerBalanceMarket {
  ref_id: string;
  external_seller_id: string;
  seller_name: string | null;
  elchi_market_id: string;
  market_name: string | null;
  /** FOR_MARKET qoldig'i: musbat — biz marketga qarzdormiz; finance javob bermasa `null`. */
  balance: number | null;
  we_owe: number | null;
  they_owe: number | null;
  last_payment_at: string | null;
  last_payment_amount: number | null;
}

/** `GET admin/partners/:id/balance` — fail-soft: finance javob bermasa `finance_available: false`, summalar `null`. */
export interface PartnerBalance {
  finance_available: boolean;
  totals: {
    markets: number;
    we_owe: number | null;
    they_owe: number | null;
    net: number | null;
    last_payment_at: string | null;
  };
  markets: PartnerBalanceMarket[];
}

export const partnersKey = "admin-partners";
export const partnerWebhooksKey = "admin-partner-webhooks";
/** Bitta hamkor, uning marketlari va balansi — `[partnersKey, …]` ostida: hamkor amallari ularni ham yangilaydi. */
export const partnerDetailKey = (id: string) => [partnersKey, "detail", id] as const;
export const partnerMarketsKey = (id: string) => [partnersKey, "markets", id] as const;
export const partnerBalanceKey = (id: string) => [partnersKey, "balance", id] as const;

/**
 * Gateway `successRes` qobig'ini (`{ statusCode, message, data }`) BIR qatlam
 * ochadi; qobiqsiz javob o'zgarmay qaytadi.
 *
 * ⚠️ Ilgari bu yerda "ochib bo'lgunicha och" mantig'i bor edi: `data.data`
 * topilsa darhol o'sha qaytarilardi. Webhook jurnali esa sahifa obyektini
 * qobiq ichida beradi (`data: { data: [...], total, totalPages }`), ya'ni
 * ikkinchi `data` — bu QATORLAR. Sahifa obyekti o'rniga massiv qaytib,
 * jurnal doim "Yozuv topilmadi" ko'rsatardi. Endi qobiq bir marta ochiladi
 * va har bir o'quvchi o'zi kutgan SHAKLNI tekshiradi.
 */
export const readEnvelope = (raw: unknown): unknown => {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "statusCode" in raw && "data" in raw) {
    return (raw as { data: unknown }).data;
  }
  return raw;
};

const readObject = <T,>(raw: unknown, fallback: T): T => {
  const payload = readEnvelope(raw);
  return payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as T) : fallback;
};

export const readPartnerList = (raw: unknown): Partner[] => {
  const payload = readEnvelope(raw);
  if (Array.isArray(payload)) return payload as Partner[];
  const nested = (payload as { data?: unknown } | null)?.data;
  if (Array.isArray(nested)) return nested as Partner[];
  // Bo'sh ro'yxat qaytarsak "hamkor yo'q" deb yolg'on ko'rsatilardi.
  throw new Error("Hamkorlar ro'yxati kutilmagan shaklda keldi");
};

const str = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
const strOrNull = (value: unknown): string | null => {
  const out = str(value).trim();
  return out ? out : null;
};
const numOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const readPartnerDetail = (raw: unknown): PartnerDetail => {
  const row = readObject<Record<string, unknown>>(raw, {});
  if (!str(row.id)) throw new Error("Hamkor kutilmagan shaklda keldi");
  const map = row.status_map && typeof row.status_map === "object" && !Array.isArray(row.status_map) ? row.status_map : {};
  return {
    id: str(row.id),
    name: str(row.name),
    kind: partnerKindOf(row),
    is_active: row.is_active === true,
    webhook_url: strOrNull(row.webhook_url),
    status_map: Object.fromEntries(
      Object.entries(map as Record<string, unknown>)
        .map(([code, value]) => [code, str(value).trim()] as const)
        .filter(([, value]) => value),
    ),
    status_map_catalog: (Array.isArray(row.status_map_catalog) ? row.status_map_catalog : [])
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
      .map((entry) => ({ code: str(entry.code), key: str(entry.key), meaning_uz: str(entry.meaning_uz) }))
      .filter((entry) => entry.code),
    created_at: strOrNull(row.created_at ?? row.createdAt),
    parcels: readPartnerParcels(row.parcels),
  };
};

export const readPartnerMarkets = (raw: unknown): PartnerMarketRow[] => {
  const payload = readEnvelope(raw);
  const rows = Array.isArray(payload) ? payload : (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) throw new Error("Hamkor marketlari kutilmagan shaklda keldi");
  return rows
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    .map((row) => ({
      ref_id: str(row.ref_id),
      external_seller_id: str(row.external_seller_id),
      seller_name: strOrNull(row.seller_name),
      elchi_market_id: str(row.elchi_market_id),
      market_status:
        row.market_status === "missing" ? "missing" : row.market_status === "unknown" ? "unknown" : "linked",
      market_name: strOrNull(row.market_name),
      phone_number: strOrNull(row.phone_number),
      created_at: strOrNull(row.created_at),
      today: finiteCount(row.today),
      in_transit: finiteCount(row.in_transit),
      awaiting_intake: finiteCount(row.awaiting_intake),
    }));
};

export const readPartnerBalance = (raw: unknown): PartnerBalance => {
  const row = readObject<Record<string, unknown>>(raw, {});
  const totals = row.totals && typeof row.totals === "object" ? (row.totals as Record<string, unknown>) : null;
  if (!totals || !Array.isArray(row.markets)) throw new Error("Hamkor balansi kutilmagan shaklda keldi");
  return {
    finance_available: row.finance_available !== false,
    totals: {
      markets: numOrNull(totals.markets) ?? row.markets.length,
      we_owe: numOrNull(totals.we_owe),
      they_owe: numOrNull(totals.they_owe),
      net: numOrNull(totals.net),
      last_payment_at: strOrNull(totals.last_payment_at),
    },
    markets: row.markets
      .filter((market): market is Record<string, unknown> => Boolean(market) && typeof market === "object")
      .map((market) => ({
        ref_id: str(market.ref_id),
        external_seller_id: str(market.external_seller_id),
        seller_name: strOrNull(market.seller_name),
        elchi_market_id: str(market.elchi_market_id),
        market_name: strOrNull(market.market_name),
        balance: numOrNull(market.balance),
        we_owe: numOrNull(market.we_owe),
        they_owe: numOrNull(market.they_owe),
        last_payment_at: strOrNull(market.last_payment_at),
        last_payment_amount: numOrNull(market.last_payment_amount),
      })),
  };
};

export const readCreatedPartner = (raw: unknown): CreatedPartner => {
  const row = readObject<Record<string, unknown>>(raw, {});
  return {
    id: str(row.id),
    api_key: str(row.api_key),
    webhook_secret: strOrNull(row.webhook_secret),
    webhook_secret_generated: row.webhook_secret_generated === true,
  };
};

export interface PartnerWebhooksPage {
  data: PartnerWebhookRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const toCount = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  return value !== null && value !== undefined && Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

export const readWebhooksPage = (raw: unknown): PartnerWebhooksPage => {
  const payload = readEnvelope(raw);

  if (Array.isArray(payload)) {
    const rows = payload as PartnerWebhookRow[];
    return { data: rows, total: rows.length, page: 1, limit: rows.length, totalPages: 1 };
  }

  const page = payload as Partial<PartnerWebhooksPage> | null;
  if (page && Array.isArray(page.data)) {
    return {
      data: page.data,
      total: toCount(page.total, page.data.length),
      page: Math.max(1, toCount(page.page, 1)),
      limit: toCount(page.limit, page.data.length),
      totalPages: Math.max(1, toCount(page.totalPages, 1)),
    };
  }

  // Bo'sh sahifa qaytarsak "Yozuv topilmadi" deb yolg'on ko'rsatilardi.
  throw new Error("Webhook jurnali kutilmagan shaklda keldi");
};

/**
 * `options.enabled` — ixtiyoriy (sukut `true`): ro'yxat faqat ko'ra oladigan rolga so'raladi
 * (backend `admin/partners` — SUPERADMIN, ADMIN; boshqa rolda 403 global xabar bermasin).
 */
export const usePartners = (options?: SilentErrorOption & { enabled?: boolean }) =>
  useQuery({
    queryKey: [partnersKey],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.PARTNERS.BASE)
        .then((res) => readPartnerList(res.data)),
    enabled: options?.enabled ?? true,
    ...silentErrorMeta(options),
  });

/** Bitta hamkor — sahifa sarlavhasi va «Status lug'ati» tabi. */
export const usePartner = (id: string | undefined, options?: SilentErrorOption) =>
  useQuery({
    queryKey: partnerDetailKey(id ?? ""),
    queryFn: () => api.get(API_ENDPOINTS.PARTNERS.BY_ID(id ?? "")).then((res) => readPartnerDetail(res.data)),
    enabled: Boolean(id),
    ...silentErrorMeta(options),
  });

export const partnerMarketsQuery = (id: string) => ({
  queryKey: partnerMarketsKey(id),
  queryFn: () => api.get(API_ENDPOINTS.PARTNERS.MARKETS(id)).then((res) => readPartnerMarkets(res.data)),
  meta: { silentError: true },
});

export const partnerBalanceQuery = (id: string) => ({
  queryKey: partnerBalanceKey(id),
  queryFn: () => api.get(API_ENDPOINTS.PARTNERS.BALANCE(id)).then((res) => readPartnerBalance(res.data)),
  staleTime: 60_000,
  meta: { silentError: true },
});

export const usePartnerMarkets = (id: string | undefined) =>
  useQuery({ ...partnerMarketsQuery(id ?? ""), enabled: Boolean(id) });

export const usePartnerBalance = (id: string | undefined) =>
  useQuery({ ...partnerBalanceQuery(id ?? ""), enabled: Boolean(id) });

export const usePartnerWebhooks = (params: {
  partner_id?: string;
  status?: string;
  page?: number;
  limit?: number;
}, options?: SilentErrorOption) =>
  useQuery({
    queryKey: [partnerWebhooksKey, params],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.PARTNERS.WEBHOOKS, { params })
        .then((res) => readWebhooksPage(res.data)),
    ...silentErrorMeta(options),
  });

export const usePartnerActions = () => {
  const client = useQueryClient();
  const invalidate = () => {
    client.invalidateQueries({ queryKey: [partnersKey] });
    client.invalidateQueries({ queryKey: [partnerWebhooksKey] });
  };

  const createPartner = useMutation({
    mutationFn: (dto: CreatePartnerDto) =>
      api.post(API_ENDPOINTS.PARTNERS.BASE, dto).then((res) => readCreatedPartner(res.data)),
    // Kalit va sekret mutatsiya keshida qolmasin: chaqiruvchi ularni oynaga olib, `reset()` qiladi.
    gcTime: 0,
    onSuccess: invalidate,
  });

  /** Sotuvchini Elchi marketiga bog'lash (mavjud) yoki uning uchun yangi market yaratish. */
  const linkMarket = useMutation({
    mutationFn: ({ partnerId, dto }: { partnerId: string; dto: LinkPartnerMarketDto }) =>
      api.post(API_ENDPOINTS.PARTNERS.MARKETS(partnerId), dto).then((res) => res.data),
    onSettled: (_data, _error, { partnerId }) => {
      void client.invalidateQueries({ queryKey: partnerMarketsKey(partnerId) });
      void client.invalidateQueries({ queryKey: partnerBalanceKey(partnerId) });
    },
  });

  const updatePartner = useMutation({
    mutationFn: (params: { id: string; dto: UpdatePartnerDto }) =>
      api
        .patch(API_ENDPOINTS.PARTNERS.BY_ID(params.id), params.dto)
        .then((res) => res.data),
    onSuccess: invalidate,
  });

  const rotateKey = useMutation({
    mutationFn: (id: string) =>
      api
        .post(API_ENDPOINTS.PARTNERS.ROTATE_KEY(id))
        .then((res) => readObject<{ id: string; api_key: string }>(res.data, {
          id: "",
          api_key: "",
        })),
    onSuccess: invalidate,
  });

  const setActive = useMutation({
    mutationFn: (params: { id: string; is_active: boolean }) =>
      api
        .post(API_ENDPOINTS.PARTNERS.STATUS(params.id), {
          is_active: params.is_active,
        })
        .then((res) => res.data),
    onSuccess: invalidate,
  });

  const retryWebhook = useMutation({
    mutationFn: (id: string) =>
      api
        .post(API_ENDPOINTS.PARTNERS.WEBHOOK_RETRY(id))
        .then((res) => res.data),
    onSuccess: invalidate,
  });

  /**
   * SINOV WEBHOOKI — haqiqiy buyurtmaga tegmaydi.
   *
   * Ilgari webhook sozlamasini tekshirishning yagona yo'li HAQIQIY sotuvni
   * kutish edi. Xato bo'lsa o'sha buyurtmaning hodisasi yo'qolardi.
   *
   * `url` berilsa saqlangan manzildan ustun turadi — yangi manzilni
   * SAQLASHDAN OLDIN sinash mumkin.
   */
  const testWebhook = useMutation({
    mutationFn: (params: { id: string; url?: string }) =>
      api
        .post(API_ENDPOINTS.PARTNERS.WEBHOOK_TEST(params.id), {
          url: params.url?.trim() || undefined,
        })
        .then((res) =>
          readObject<WebhookTestResult>(res.data, {
            ok: false,
            url: "",
            used_saved_url: true,
            http_status: null,
            duration_ms: 0,
            response_body: null,
            error: "javob o'qilmadi",
            signature_sent: "",
            secret_configured: false,
            event_id: "",
          }),
        ),
    // Sinov hodisa YARATMAYDI — outbox jurnalini yangilash shart emas.
  });

  return {
    createPartner,
    linkMarket,
    updatePartner,
    rotateKey,
    setActive,
    retryWebhook,
    testWebhook,
  };
};
