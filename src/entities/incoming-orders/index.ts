import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { getBackendErrorMessage } from "../../shared/lib/backendError";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";

/**
 * Hamkor tizimlardan (BeePost va h.k.) kelgan buyurtmalar.
 *
 * Backend `GET /orders/external` — `source = external` bo'yicha filtrlangan
 * odatdagi buyurtma ro'yxati. Hamkor Partner API orqali posilka yaratganda
 * buyurtma shu ro'yxatda `new` holatida paydo bo'ladi va HQ operatori uni
 * skanerlab tizimga qabul qiladi.
 *
 * Rollar (gateway guardi): SUPERADMIN · ADMIN · REGISTRATOR · MARKET.
 */
export type IncomingOrder = {
  id: string;
  order_number?: number | null;
  status?: string | null;
  total_price?: number | null;
  qr_code_token?: string | null;
  /** Hamkor tomonidagi buyurtma id'si (bizga `external_id` bo'lib keladi). */
  external_id?: string | null;
  /**
   * Qop (batch) ustidagi umumiy QR — hamkor bir qopdagi barcha posilkaga bir
   * xil token yozadi. Bitta skan butun qopni belgilaydi (CbKnJLZO).
   */
  external_batch_token?: string | null;
  /** Qopdagi posilkalar soni (hamkor aytgani). */
  external_batch_size?: number | null;
  /** Hamkor tomonidagi qop id'si («BP-24817») — «Qop» ustunidagi yorliq; bo'lmasa token boshi. */
  external_batch_ref?: string | null;
  customer?: {
    name?: string | null;
    phone_number?: string | null;
    district?: { name?: string | null } | null;
  } | null;
  district?: { name?: string | null } | null;
  market?: { name?: string | null } | null;
};

export type IncomingOrdersParams = {
  status?: string | string[];
  market_id?: string;
};

/**
 * Qop hisobi (`GET orders/external` → `meta.batches`, backend Sm3LZ6EN, ega S3). Sonlar butun qop bo'yicha: sahifa,
 * holat va sana kesmaydi. `received` — ilgari qabul qilinganlar, `pending` — hali kutayotganlar, keldi = ikkisi birga.
 * `size` — hamkor aytgani (`null` — aytmagan). Frontend qopni o'zi sanamaydi: ro'yxatda faqat `new` posilkalar bor.
 */
export type IncomingBatch = {
  token: string;
  ref: string | null;
  size: number | null;
  received: number;
  pending: number;
};

export type IncomingOrdersList = {
  items: IncomingOrder[];
  /** Server aytgan jami son (bo'lmasa — yuklangan qatorlar soni). */
  total: number;
  /** Ro'yxatda uchragan qoplar; backend bermasa — bo'sh («chala qop» aytilmaydi). */
  batches: IncomingBatch[];
};

export const incomingOrdersKey = "incoming-external-orders";

/**
 * ⚠️ BACKEND `limit` NI FAQAT 10/25/50/100 QABUL QILADI (gateway
 * `parsePaginationQuery`), boshqa qiymatga 400 qaytadi. Skaner esa
 * manbaning BARCHA kutayotgan posilkalarini bilishi shart — aks holda
 * 100-dan keyingi posilka "ro'yxatda yo'q" deb rad etilardi. Shu sabab
 * sahifalar `total` ga yetguncha ketma-ket olinib, bitta ro'yxatga
 * birlashtiriladi.
 */
export const INCOMING_PAGE_LIMIT = 100;
/** Cheksiz tsikldan himoya: 20 × 100 = 2000 posilka. */
const INCOMING_MAX_PAGES = 20;

const readTotal = (raw: unknown): number | undefined => {
  const body = raw as { total?: unknown; data?: { meta?: { total?: unknown } } } | undefined;
  const value = Number(body?.total ?? body?.data?.meta?.total);
  return Number.isFinite(value) ? value : undefined;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const asText = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");

/** Son maydoni: kelmagan yoki son bo'lmagan qiymat — `null`. */
const asCount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? count : null;
};

/**
 * `meta.batches` ni javob qobig'idan ochadi. Soni kelmagan yozuv tashlanadi: yo'q sonni 0 deb olish soxta
 * «chala qop» ogohlantirishini chiqarardi.
 */
export const extractIncomingBatches = (raw: unknown): IncomingBatch[] => {
  const body = raw as { meta?: { batches?: unknown }; data?: { meta?: { batches?: unknown } } } | undefined;
  const list = body?.meta?.batches ?? body?.data?.meta?.batches;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const record = asRecord(item);
    const token = asText(record?.external_batch_token);
    const received = asCount(record?.received_count);
    const pending = asCount(record?.pending_count);
    if (!token || received === null || pending === null) return [];
    const size = asCount(record?.external_batch_size);
    return [{ token, ref: asText(record?.external_batch_ref) || null, size: size || null, received, pending }];
  });
};

export const fetchAllIncomingOrders = async (
  params?: IncomingOrdersParams,
): Promise<IncomingOrdersList> => {
  const items: IncomingOrder[] = [];
  const seenIds = new Set<string>();
  const batches = new Map<string, IncomingBatch>();
  let total: number | undefined;

  for (let page = 1; page <= INCOMING_MAX_PAGES; page += 1) {
    const res = await api.get(API_ENDPOINTS.ORDERS.EXTERNAL, {
      params: { ...params, page, limit: INCOMING_PAGE_LIMIT },
    });
    const pageItems = extractIncomingOrders(res.data);
    // Skan auditi #20: sahifalar orasida boshqa xodim qabul qilsa ofset suriladi — takror qator qo'shilmaydi.
    for (const item of pageItems) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        items.push(item);
      }
    }
    for (const batch of extractIncomingBatches(res.data)) batches.set(batch.token, batch);
    total = readTotal(res.data) ?? total;

    if (pageItems.length < INCOMING_PAGE_LIMIT || (total !== undefined && items.length >= total)) {
      break;
    }
  }

  return { items, total: total ?? items.length, batches: [...batches.values()] };
};

export const useIncomingExternalOrders = (
  params?: IncomingOrdersParams,
  options?: { refetchInterval?: number | false },
) =>
  useQuery({
    queryKey: [incomingOrdersKey, params],
    queryFn: () => fetchAllIncomingOrders(params),
    // Skan auditi #12/#102: ochiq skaner sahifasida ro'yxat o'zi yangilanib tursin (hamkor keyin yuborgan posilka).
    refetchInterval: options?.refetchInterval,
  });

/**
 * Ro'yxatni javob qobig'idan ochib oladi.
 *
 * Qobiq qatlamlarga qarab farq qiladi (`data.data.items` / `data.items` /
 * to'g'ridan-to'g'ri massiv), shu bois HIMOYALANGAN ochish — bir qatlam
 * o'zgarsa sahifa bo'sh ko'rinib qolmasin.
 */
export const extractIncomingOrders = (raw: unknown): IncomingOrder[] => {
  const candidates = [
    (raw as { data?: { items?: unknown } })?.data?.items,
    (raw as { data?: unknown })?.data,
    (raw as { items?: unknown })?.items,
    raw,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate as IncomingOrder[];
  }
  return [];
};

/**
 * KIRUVCHI POSILKALARNING MANBALARI.
 *
 * Ekran ilgari barcha tashqi buyurtmani bitta ro'yxatda ko'rsatardi. Amalda
 * faqat bitta hamkor (BeePost) yuborgani uchun ekran o'shanga moslangandek
 * ko'rinardi, lekin ikkinchi manba qo'shilishi bilan operator qo'lida bir
 * manbaning qopi turib, ro'yxatda boshqasining posilkasini ham ko'rardi.
 *
 * Endi avval manba tanlanadi.
 *
 * ⚠️ Ro'yxat BUYURTMALARNING O'ZIDAN chiqadi, ulanishlar sozlamasidan emas.
 * Shu bois: posilkasi yo'q manba ro'yxatda ko'rinmaydi, va sozlamasi
 * o'chirilgan bo'lsa ham kutayotgan posilka YASHIRILMAYDI — u haqiqatan
 * omborda turgan bo'lishi mumkin.
 */
export type IncomingSource = {
  market_id: string;
  orders_count: number;
  total_price_sum: number;
  /** Eng eski kutayotgan posilka sanasi (ISO) yoki `null`. */
  oldest_at: string | null;
  market?: { id?: string; name?: string | null } | null;
};

export const incomingSourcesKey = "incoming-external-sources";

/**
 * `options.enabled` — ixtiyoriy (sukut `true`): «Qabul va yaratish» tabidagi son faqat tab ko'rinsa so'raladi.
 * `options.silentError` — tab sonidagi kabi fon so'rovi: xato global xabar bermaydi (son shunchaki yozilmaydi).
 */
export const useIncomingSources = (options?: { enabled?: boolean } & SilentErrorOption) =>
  useQuery({
    queryKey: [incomingSourcesKey],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.ORDERS.EXTERNAL_SOURCES)
        .then((res) => extractIncomingSources(res.data)),
    enabled: options?.enabled ?? true,
    ...silentErrorMeta(options),
  });

/** Qobiq qatlamlari marshrutga qarab farq qiladi — himoyalangan ochish. */
export const extractIncomingSources = (raw: unknown): IncomingSource[] => {
  const candidates = [
    (raw as { data?: { data?: unknown } })?.data?.data,
    (raw as { data?: unknown })?.data,
    raw,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate as IncomingSource[];
  }
  return [];
};

/** Manba nomi — nom yechilmagan bo'lsa ham foydali matn qaytadi. */
export const sourceLabel = (source: IncomingSource): string =>
  source.market?.name?.trim() || `Market #${source.market_id}`;

/**
 * SKANERLANGAN POSILKALARNI QABUL QILISH.
 *
 * ⚠️ SERVERGA TOKEN YUBORILADI, `order_ids` EMAS.
 *
 * Ilgari frontend skanerlangan tokenni O'ZI buyurtmaga moslab, serverga
 * id'lar yuborardi. Ya'ni server skanerlash bo'lgan-bo'lmaganini BILMASDI
 * va darvozani boshqa ekrandan yoki to'g'ridan-to'g'ri API'dan chetlab
 * o'tish mumkin edi (audit K2). Endi dalil serverda tekshiriladi.
 *
 * Javobda `unmatched` — qabul qilinmagan tokenlar SABABI bilan. Ularni
 * ko'rsatish SHART: aks holda operator "hammasi qabul qilindi" deb o'ylab,
 * qolib ketgan posilkani sezmaydi.
 */
export interface ReceiveByScanResult {
  received: number;
  /** `code` — sabab kodi (backend 2026-12-19); `not_found` — token tizimda umuman yo'q. Eski backend bermaydi. */
  unmatched: Array<{ token: string; reason: string; code?: string }>;
  /**
   * Allaqachon qabul qilingan posilkalar (backend 2026-11-23, skan auditi #22/#89) — xato emas: timeout'dan keyin
   * qayta bosilganda yoki boshqa xodim qabul qilgan bo'lsa. Ilgari ular `unmatched` da edi («0 qabul qilindi»).
   */
  alreadyReceived?: Array<{ token: string; order_id: string }>;
  /** Server qop (batch) tokeni sifatida ochgan tokenlar (`batch_tokens`, r8EGkLrP). */
  batchTokens?: string[];
  /**
   * Skanerlangan qoplarning sonlari (`batches`, Sm3LZ6EN) — qabuldan KEYIN: `received_count` (shu so'rovdagilar bilan),
   * `pending_count` (hali kelmagan / skanerlanmagan), `size` (hamkor aytgan, `null` — aytilmagan).
   */
  batches?: ReceivedBatch[];
  /**
   * Shu so'rovda qabul qilingan posilkalar (backend `received_orders`, skan bilan qabul 2026-12-09) — xabarda
   * «№… — mijoz, tuman». Eski backend bermaydi: bo'sh massiv.
   */
  receivedOrders?: ReceivedOrderBrief[];
}

export type ReceivedBatch = {
  token: string;
  /** Hamkor qop yorlig'i («BP-24817»), backend bersa. */
  ref: string | null;
  size: number | null;
  receivedCount: number;
  pendingCount: number;
};

export type ReceivedOrderBrief = {
  id: string;
  token: string;
  orderNumber: string | null;
  customerName: string | null;
  districtName: string | null;
  totalPrice: number | null;
};

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() || null : null;

const numberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** `batches` (yoki eski `batch`) → `ReceivedBatch[]`; yaroqsiz qator tashlanadi. */
export const parseReceivedBatches = (page: { batches?: unknown; batch?: unknown } | undefined): ReceivedBatch[] => {
  const raw = Array.isArray(page?.batches) ? page.batches : page?.batch ? [page.batch] : [];
  return raw.flatMap((item) => {
    const row = item as Record<string, unknown> | null;
    const token = textOrNull(row?.external_batch_token);
    if (!row || !token) return [];
    return [
      {
        token,
        ref: textOrNull(row.external_batch_ref),
        size: numberOrNull(row.size),
        receivedCount: Number(row.received_count ?? 0) || 0,
        pendingCount: Number(row.pending_count ?? 0) || 0,
      },
    ];
  });
};

/** `received_orders` → `ReceivedOrderBrief[]`. */
export const parseReceivedOrders = (raw: unknown): ReceivedOrderBrief[] =>
  Array.isArray(raw)
    ? raw.flatMap((item) => {
        const row = item as Record<string, unknown> | null;
        const id = textOrNull(row?.id);
        if (!row || !id) return [];
        return [
          {
            id,
            token: textOrNull(row.token) ?? "",
            orderNumber: textOrNull(row.order_number),
            customerName: textOrNull(row.customer_name),
            districtName: textOrNull(row.district_name),
            totalPrice: numberOrNull(row.total_price),
          },
        ];
      })
    : [];

/**
 * ⚠️ BACKEND BIR SO'ROVDA 200 TADAN ORTIQ TOKENNI RAD ETADI (400 "bir
 * so'rovda 200 tadan ko'p token yuborib bo'lmaydi"). Ilgari hamma skanerlangan
 * tokenlar bitta so'rovda ketardi — 200 dan ko'p posilka skanerlangan qop
 * umuman qabul qilinmasdi. Endi tokenlar 200 tadan bo'lib ketma-ket
 * yuboriladi va natijalar jamlanadi.
 */
export const RECEIVE_BY_SCAN_MAX_TOKENS = 200;

const postReceiveByScan = (tokens: string[]): Promise<ReceiveByScanResult> =>
  api
    .post(API_ENDPOINTS.ORDERS.EXTERNAL_RECEIVE_BY_SCAN, { tokens })
    .then((res) => {
      const raw = res.data as { data?: unknown };
      const inner = (raw?.data as { data?: unknown })?.data ?? raw?.data;
      const page = inner as
        | (Partial<ReceiveByScanResult> & {
            batch_tokens?: unknown;
            already_received?: unknown;
            batches?: unknown;
            batch?: unknown;
            received_orders?: unknown;
          })
        | undefined;
      return {
        received: Number(page?.received ?? 0),
        unmatched: Array.isArray(page?.unmatched) ? page!.unmatched : [],
        batchTokens: Array.isArray(page?.batch_tokens) ? page!.batch_tokens.map(String) : [],
        alreadyReceived: Array.isArray(page?.already_received)
          ? (page!.already_received as Array<{ token?: unknown; order_id?: unknown }>).map((item) => ({
              token: String(item?.token ?? ""),
              order_id: String(item?.order_id ?? ""),
            }))
          : [],
        batches: parseReceivedBatches(page),
        receivedOrders: parseReceivedOrders(page?.received_orders),
      } satisfies ReceiveByScanResult;
    });

/**
 * Bo'laklab qabul qilish. Birinchi bo'lak yiqilsa hech narsa qabul
 * qilinmagan — xato odatdagidek yuqoriga chiqadi. Keyingi bo'lak yiqilsa
 * oldingilari ALLAQACHON qabul qilingan: ularni yo'qotmaslik uchun natija
 * qaytariladi, yuborilmay qolgan tokenlar esa sababi bilan `unmatched` ga
 * qo'shiladi (operator qisman qabulni ko'rsin).
 */
export const receiveTokensInChunks = async (
  tokens: string[],
  send: (chunk: string[]) => Promise<ReceiveByScanResult> = postReceiveByScan,
): Promise<ReceiveByScanResult> => {
  const result: ReceiveByScanResult = {
    received: 0,
    unmatched: [],
    batchTokens: [],
    alreadyReceived: [],
    batches: [],
    receivedOrders: [],
  };

  for (let start = 0; start < tokens.length; start += RECEIVE_BY_SCAN_MAX_TOKENS) {
    const chunk = tokens.slice(start, start + RECEIVE_BY_SCAN_MAX_TOKENS);
    try {
      const part = await send(chunk);
      result.received += part.received;
      result.unmatched.push(...part.unmatched);
      result.batchTokens!.push(...(part.batchTokens ?? []));
      result.alreadyReceived!.push(...(part.alreadyReceived ?? []));
      result.batches!.push(...(part.batches ?? []));
      result.receivedOrders!.push(...(part.receivedOrders ?? []));
    } catch (error) {
      if (start === 0) throw error;
      const reason = getBackendErrorMessage(error) ?? "yuborib bo'lmadi";
      result.unmatched.push(...tokens.slice(start).map((token) => ({ token, reason })));
      break;
    }
  }

  return result;
};

export const useReceiveByScan = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (tokens: string[]) => receiveTokensInChunks(tokens),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: [incomingOrdersKey] });
      client.invalidateQueries({ queryKey: [incomingSourcesKey] });
      // Qabul qilingan posilkalar buyurtmalarga aylanadi: `/orders` va tab sonlari, menyudagi «Qabul va yaratish»
      // soni (`["orders", "status-counts"]`), bosh sahifa.
      client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
};

/** `GET /scan/:token` qop javobidan: qop a'zolari (id yoki QR token) va qop hajmi. */
export type ExternalBatchScan = {
  members: Array<{ id: string | null; token: string | null }>;
  size: number | null;
};

/**
 * Qop tokenini server orqali aniqlash (ro'yxatda moslik topilmaganda zaxira yo'l).
 * Javob `{ type: "batch" | "external_batch", data }` bo'lmasa — `null` (bu qop emas).
 */
export const parseExternalBatchScan = (body: unknown): ExternalBatchScan | null => {
  const root = asRecord(body);
  const typed = root && typeof root.type === "string" ? root : asRecord(root?.data);
  const type = asText(typed?.type).toLowerCase();
  if (type !== "batch" && type !== "external_batch") return null;

  const rawPayload = asRecord(typed?.data);
  const payload = asRecord(rawPayload?.data) ?? rawPayload;
  const list = [payload?.orders, payload?.items, typed?.data].find(Array.isArray) as unknown[] | undefined;
  const members = (list ?? [])
    .map((item) => {
      const record = asRecord(item);
      if (!record) return { id: null, token: asText(item) || null };
      return {
        id: asText(record.id) || null,
        token: asText(record.qr_code_token ?? record.token) || null,
      };
    })
    .filter((member) => member.id || member.token);
  const tokens = Array.isArray(payload?.tokens) ? payload.tokens.map(asText).filter(Boolean) : [];
  for (const token of tokens) members.push({ id: null, token });

  const size = Number(payload?.size ?? payload?.external_batch_size ?? payload?.count);
  return { members, size: Number.isFinite(size) && size > 0 ? size : null };
};

export const fetchExternalBatchScan = async (token: string): Promise<ExternalBatchScan | null> => {
  // Skaner qidiruvi — tezkor (`failFast`, sekin internet 2026-11-07): 20 s, jim qayta urinish yo'q; aks holda sekin
  // liniyada «topilmadi» ~4 daqiqadan keyin kelib, shu orada skanerlangan kodning xabarini bosib ketardi.
  const response = await api.get(API_ENDPOINTS.SCAN.BY_TOKEN(encodeURIComponent(token)), { failFast: true });
  return parseExternalBatchScan(response.data);
};

