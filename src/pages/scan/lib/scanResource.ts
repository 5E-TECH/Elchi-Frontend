import type { QueryClient } from "@tanstack/react-query";
import { api } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import type { ScanNotFoundMemory } from "../../../shared/lib/scanner/notFoundMemory";
import { extractScannerToken } from "../../../shared/lib/scanToken";
import { cancelledMarketsQueryOptions, todayMarketsQueryOptions } from "../../../entities/orders";
import { newMailsQueryOptions, refusedMailsQueryOptions } from "../../../entities/mails";
export { getBackendErrorMessage } from "../../../shared/lib/backendError";

/**
 * Skanerlangan kod turi.
 *
 *   order            — buyurtma (24 belgili hex yoki provayder yorlig'i);
 *   package          — paket `BTB-…`;
 *   returned-package — qaytarilgan paket `BTR-…`;
 *   post             — pochta `POST-…` (backend yaratadigan haqiqiy shakl) yoki `PST-…`;
 *   external-bag     — tashqi (BeePost) qop yorlig'i: buyurtma topilmadi, `GET scan/:token` qopni tanidi;
 *   market-qr        — market QR'i `MCR-…` (bekor qilinganlarni topshirish) — hech qachon so'ralmaydi.
 */
export type ScanResourceType = "order" | "package" | "returned-package" | "post" | "external-bag" | "market-qr";

export interface ScanDetailResponse<T = unknown> {
  type: ScanResourceType;
  data: T;
}

/** Ichki buyurtma tokeni — 24 ta kichik hex belgi (backend `generateCustomToken`). */
const INTERNAL_ORDER_TOKEN = /^[0-9a-f]{24}$/i;

/**
 * Token → so'rovga ketadigan shakl: `/scan/<t>` havolasidan ajratiladi; ichki (24 hex) token kichik harfga
 * keltiriladi — Caps Lock yoqiq HID skaneri «A1B2…» yuborsa ham backend aniq moslikda topadi. Prefiksli va
 * provayder tokenlari o'zgarmaydi (ular katta-kichik harfga sezgir bo'lishi mumkin).
 */
export const normalizeScanToken = (token: string) => {
  const extracted = extractScannerToken(token) ?? token.trim();
  return INTERNAL_ORDER_TOKEN.test(extracted) ? extracted.toLowerCase() : extracted;
};

export const getScanResourceType = (token: string): ScanResourceType => {
  const normalizedToken = normalizeScanToken(token).toUpperCase();

  if (normalizedToken.startsWith("BTB-")) return "package";
  if (normalizedToken.startsWith("BTR-")) return "returned-package";
  // Backend pochta tokenini `POST-<base36>-<rand>` qilib yaratadi (Trello X4RzXk1H); `GET scan/:token` esa
  // `PST-` ni kutadi — shuning uchun ikkalasi ham to'g'ridan-to'g'ri `GET post/scan/:token` ga.
  if (normalizedToken.startsWith("POST-") || normalizedToken.startsWith("PST-")) return "post";
  if (normalizedToken.startsWith("MCR-")) return "market-qr";
  return "order";
};

export const getScanDetailQueryKey = (token: string) => {
  const normalizedToken = normalizeScanToken(token);
  return ["scan-detail", getScanResourceType(normalizedToken), normalizedToken] as const;
};

type AnyRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is AnyRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * `GET scan/:token` javobi `{ type, data }` (global o'ram bilan — `{ statusCode, data: { type, data } }`).
 * Qop: `type: "batch"` + `data.is_external_batch: true` (paket bilan bir xil `type` — farqi shu bayroqda).
 */
const pickTyped = (body: unknown): { type: string; data: unknown } | null => {
  let current: unknown = body;
  for (let depth = 0; depth < 3 && isRecord(current); depth += 1) {
    if (typeof current.type === "string") return { type: current.type.toLowerCase(), data: current.data };
    current = current.data;
  }
  return null;
};

const unwrapRecord = (value: unknown): AnyRecord | null => {
  let current: unknown = value;
  for (let depth = 0; depth < 3 && isRecord(current); depth += 1) {
    if (!isRecord(current.data)) return current;
    current = current.data;
  }
  return isRecord(current) ? current : null;
};

/** Qop javobimi (`is_external_batch: true`)? — `/scan/:token` va universal skaner uchun. */
export const isExternalBagPayload = (data: unknown) => unwrapRecord(data)?.is_external_batch === true;

/**
 * Kodni aniqlash (universal skaner va `/scan/:token`):
 *
 *   - `MCR-` — so'rovsiz `market-qr` (market QR'ini backend bir martada «yeydi» — `POST scan/market-cancelled`;
 *     uni bu yerda tekshirish ham bo'lmaydi, u Bekor qilinganlar sahifasida skanerlanadi);
 *   - `BTB-` / `BTR-` → `GET scan/:token`; `POST-` / `PST-` → `GET post/scan/:token`;
 *   - qolgani → `GET orders/qr-code/:token`; **404** bo'lsa `GET scan/:token` zaxirasi: BeePost qop yorlig'i
 *     prefikssiz keladi va buyurtma sifatida topilmaydi (backend CyCV4XHR) — qop bo'lsa `external-bag`,
 *     aks holda asl 404 qaytadi (sahifa «Buyurtma topilmadi»).
 *
 * Token yo'lda `encodeURIComponent` bilan (provayder yorlig'ida `/` bo'lishi mumkin).
 */
/**
 * Skaner qidiruvi — tezkor (`failFast`): 20 s, vaqt tugasa jim qayta urinilmaydi. Universal va pochta rejimlari
 * qidiruv tugaguncha keyingi skanni kutdiradi («Oldingi kod ochilmoqda») — 2 daqiqa band qilmasin; operatorning
 * qayta skanerlashi — qayta urinish.
 */
const SCAN_LOOKUP = { failFast: true } as const;

/**
 * Qidiruv sozlamalari (skan auditi 2026-11-23, #8/#60/#61) — berilmasa avvalgidek (to'liq javob + qop zaxirasi).
 *   - `light` — buyurtma `?view=light` bilan: backend og'ir boyitishsiz (~10 RPC o'rniga bitta o'qish) javob beradi.
 *     Faqat skaner ishlatadigan maydonlar bor (id, token, holat, summa, manzil, mijoz, market, tuman, mahsulot
 *     nomlari) — `post_id`, kuryer, ushlovchi YO'Q: ularga tayanadigan ekran `light` ni bermasin.
 *   - `orderOnly` — 404 da `GET scan/:token` (BeePost qop) zaxirasi so'ralmaydi: qop skanerlanmaydigan ekranda
 *     «topilmadi» bitta so'rovda chiqadi (ikkinchi ketma-ket so'rov yo'q).
 */
export type ScanLookupOptions = {
  light?: boolean;
  orderOnly?: boolean;
  /**
   * Vaqtinchalik xatoda (javob kelmadi, timeout, 5xx/502/503/504) BIR marta qayta so'raydi (skan auditi 2026-11-28).
   * 404/403/400 — qayta so'ralmaydi. Ilgari bitta uzilish «Tekshirib bo'lmadi — qayta skanerlang» bo'lardi va operatorning
   * ikkinchi skani qayta urinish vazifasini bajarardi.
   */
  retryTransient?: boolean;
  /**
   * Topilmagan kodlar xotirasi (`useScanNotFoundMemory`) — berilsa, server hozirgina 404 bergan kod qayta so'ralmaydi:
   * o'sha 404 darhol qaytadi (ekran odatdagi «Topilmadi» matni va ovozini beradi). Boshqa xatolar eslab qolinmaydi.
   */
  notFound?: ScanNotFoundMemory;
  /** Xotiraga qaramay serverdan so'rash — qo'lda kiritilgan kod (`source === "manual"`). */
  fresh?: boolean;
};

/** Javob kelmagan yoki server vaqtincha javob bera olmagan — natija noma'lum (qayta so'rash mumkin). */
export const isTransientScanError = (error: unknown): boolean => {
  const status = getErrorStatus(error);
  return status === undefined || status >= 500;
};

/** Qayta urinishdan oldingi qisqa pauza (uzilish o'tib ketsin). */
export const SCAN_RETRY_DELAY_MS = 400;

export const fetchScanDetail = async (token: string, options: ScanLookupOptions = {}): Promise<ScanDetailResponse> => {
  const code = normalizeScanToken(token);
  if (options.fresh) options.notFound?.forget(code);
  const miss = options.notFound?.recall(code);
  if (miss) throw miss.error;

  if (!options.retryTransient) return fetchScanDetailOnce(token, options);
  try {
    return await fetchScanDetailOnce(token, options);
  } catch (error) {
    if (!isTransientScanError(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, SCAN_RETRY_DELAY_MS));
    return fetchScanDetailOnce(token, options);
  }
};

const fetchScanDetailOnce = async (token: string, options: ScanLookupOptions): Promise<ScanDetailResponse> => {
  const normalizedToken = normalizeScanToken(token);
  const resourceType = getScanResourceType(normalizedToken);
  const encoded = encodeURIComponent(normalizedToken);
  /** Aniq javob: 404 bo'lsa kod eslab qolinadi (boshqa xatoni xotira o'zi o'tkazib yuboradi). */
  const failWith = (error: unknown): never => {
    options.notFound?.remember(normalizedToken, error);
    throw error;
  };

  if (resourceType === "market-qr") return { type: resourceType, data: null };

  if (resourceType === "post") {
    const response = await api.get(API_ENDPOINTS.POSTS.SCAN(encoded), SCAN_LOOKUP).then((res) => res.data).catch(failWith);
    return { type: resourceType, data: response };
  }

  if (resourceType === "package" || resourceType === "returned-package") {
    const response = await api.get(API_ENDPOINTS.SCAN.BY_TOKEN(encoded), SCAN_LOOKUP).then((res) => res.data).catch(failWith);
    return { type: resourceType, data: response };
  }

  try {
    const response = await api
      .get(API_ENDPOINTS.ORDERS.QR_CODE(encoded), options.light ? { ...SCAN_LOOKUP, params: { view: "light" } } : SCAN_LOOKUP)
      .then((res) => res.data);
    return { type: "order", data: response };
  } catch (error) {
    if (getErrorStatus(error) !== 404 || options.orderOnly) return failWith(error);
    let fallback: unknown;
    try {
      fallback = await api.get(API_ENDPOINTS.SCAN.BY_TOKEN(encoded), SCAN_LOOKUP).then((res) => res.data);
    } catch (fallbackError) {
      // Qop ham emas (404) — aniq «topilmadi». Zaxira yo'li ishlamagan bo'lsa ham asl 404 ko'rsatiladi, lekin eslab
      // qolinmaydi: kod qop bo'lishi mumkin, qayta skan qayta so'raydi.
      if (getErrorStatus(fallbackError) === 404) return failWith(error);
      throw error;
    }
    const typed = pickTyped(fallback);
    if (typed?.type === "batch" && isExternalBagPayload(typed.data)) {
      return { type: "external-bag", data: typed.data };
    }
    if (typed?.type === "order") return { type: "order", data: typed.data };
    return failWith(error);
  }
};

/**
 * P1b — kuryer skan qilgan buyurtmani O'ZIGA oladi.
 *
 * Backend (`POST /orders/scan-assign`) bir amalda ikkisini bajaradi:
 *   1. buyurtma kuryer filialiga jo'natilgan paketda bo'lsa — FILIAL QABULI;
 *   2. keyin buyurtmani kuryerga biriktirish.
 * Ya'ni bitta skan, lekin mas'uliyat zanjirida ikki bo'g'in (HQ → filial →
 * kuryer) — shu bois posilka yo'qolsa kim yo'qotganini aniqlash mumkin.
 *
 * Faqat COURIER roli chaqira oladi (gateway guardi).
 */
export const scanAssignOrder = async (qrToken: string) =>
  api
    .post(API_ENDPOINTS.ORDERS.SCAN_ASSIGN, { qr_token: qrToken })
    .then((res) => res.data);

/**
 * Universal skaner «Qabul qilish» rejimi (3-bosqich) — market varag'i: `GET orders/markets/new` (bugun yangi
 * buyurtmasi bor marketlar, har birida son). Kalit va so'rov `useOrders().useGetTodayOrders()` bilan bitta
 * (`todayMarketsQueryOptions`) — kelgan `/new-orders/:marketId` sahifasi va «Marketlar» ro'yxati shu javobni
 * oladi. Varaq har ochilganda yangi ro'yxat (`staleTime: 0`).
 */
export const fetchNewOrderMarkets = (queryClient: QueryClient) =>
  queryClient.fetchQuery({ ...todayMarketsQueryOptions(), staleTime: 0, retry: false });

/** Pochta ro'yxati kaliti — `useMails()` niki bilan bir (rol + filial). */
export type ScanMailsScope = { role: string | null | undefined; branchId: string | null | undefined };

/**
 * Universal skaner «Pochtani jo'natish» varag'i (Trello vNcGDnNh): `GET post/new` — jo'natilmagan yangi pochtalar
 * («Bugungi pochtalar» xodim ro'yxati bilan bitta kalit). Rejim faqat jo'nata oladiganlarda (superadmin, admin,
 * HQ registratori) — menejerning boshqa so'rovi bu kalitga tushmaydi. Varaq har ochilganda yangi ro'yxat.
 */
export const fetchSendableMails = (queryClient: QueryClient, scope: ScanMailsScope) =>
  queryClient.fetchQuery({ ...newMailsQueryOptions(scope), staleTime: 0, retry: false });

/** «Rad etilgan pochta» varag'i: `GET post/rejected` (rol doirasidagi `canceled` pochtalar, son va kuryer bilan). */
export const fetchRefusedMails = (queryClient: QueryClient, scope: ScanMailsScope) =>
  queryClient.fetchQuery({ ...refusedMailsQueryOptions(scope), staleTime: 0, retry: false });

/** «Marketga topshirish» varag'i: `GET orders/markets/cancelled` («Bekor qilinganlar» ro'yxati bilan bitta kalit). */
export const fetchCancelledMarkets = (queryClient: QueryClient) =>
  queryClient.fetchQuery({ ...cancelledMarketsQueryOptions(), staleTime: 0, retry: false });

/**
 * Paketni qabul qilish — gateway `@Post('transfer-batches/:id/receive')`
 * (paketlar sahifasi ham POST yuboradi). fix3 CODE-15: avval PATCH edi va
 * /scan dan qabul doim 404 berardi.
 */
export const receiveScannedPackage = async (packageIdOrToken: string) =>
  api
    .post(API_ENDPOINTS.BATCHES.RECEIVE(encodeURIComponent(packageIdOrToken)))
    .then((res) => res.data);

/**
 * Skaner amalidan keyin (kuryer «O'zimga olish», paket «Qabul qilish») boshqa ekranlar eskirib qolmasin
 * (Trello 6qypMFeT; global `staleTime` 30 s, oyna fokusida qayta so'ralmaydi): buyurtmalar, pochtalar,
 * paketlar, «Filial paketlari» ro'yxati va tab soni, bosh sahifa ko'rsatkichlari va skan natijalari keshi
 * eskirgan deb belgilanadi. Skan natijasi keshi (`scan-detail`) darhol qayta so'ralmaydi — keyingi ochilishda
 * yangisi olinadi. Ochiq paket sahifasi esa o'z `["batches", id]` so'rovi bilan yangi holatni darhol oladi
 * (faol so'rov) — amal xabari («Paket qabul qilindi») o'z joyida qoladi.
 */
// `"batches"` — `entities/batch` dagi `BATCH_KEY` (import qilinmaydi: ko'p sahifa testlari `entities/batch` ni
// soxtalaydi; tenglik `scanResource.test.ts` da tekshiriladi). `["branches", "with-sent-batches"]` —
// `queryKeys.branches.withSentBatches`, `["dashboard"]` — bosh sahifa (`entities/order` ham shuni yangilaydi).
export const SCAN_ACTION_QUERY_PREFIXES = [
  ["orders"],
  ["mails"],
  ["batches"],
  ["branches", "with-sent-batches"],
  ["dashboard"],
  ["scan-detail"],
] as const;

export const invalidateAfterScanAction = (queryClient: QueryClient) =>
  Promise.all(
    SCAN_ACTION_QUERY_PREFIXES.map((queryKey) =>
      queryClient.invalidateQueries({
        queryKey: [...queryKey],
        refetchType: queryKey[0] === "scan-detail" ? "none" : "active",
      }),
    ),
  ).then(() => undefined);
