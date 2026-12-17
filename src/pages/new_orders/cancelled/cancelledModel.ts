import type { OrderListItem } from "../../../entities/order/types/order";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { normalizeScannerCandidates } from "../../../shared/lib/scanToken";
import type { ApiOrder } from "../model/apiOrder";

/**
 * BEKOR QILINGANLARNI MARKETGA TOPSHIRISH (`/new-orders/cancelled/:marketId`) — sof yordamchilar.
 *
 * Sahifa (`detail.tsx`) va uning qismlari (`ui/*`) shu yerdagi qoidalardan foydalanadi; hammasi
 * `cancelledModel.test.ts` da tekshiriladi. Market QR, avtorizatsiya tokeni va skaner matnini o'qish
 * funksiyalari dizayn v2 gacha `detail.tsx` ichida edi — mantiq AYNAN o'sha (faqat ko'chirildi).
 */

export type CancelledMarketQr = {
  image?: string;
  token?: string;
  payload?: string;
  /**
   * zkRab9M2 (BG6): QR yonidagi 6 xonali kod (`"042917"` — boshidagi nol saqlanadi). Xodim QR'ni skanerlay
   * olmasa, uni yozadi. Eski backend bermaydi — `undefined`.
   */
  pin?: string;
  /** Kod (va QR) amal qilish muddati (ms; `qr_ttl_seconds` dan — telefon soati noto'g'ri bo'lsa ham to'g'ri). */
  pinExpiresAt?: number;
};

/** Market ruxsati qanday olingan: QR skani yoki 6 xonali kod (zkRab9M2). */
export type HandoverAuthMethod = "qr" | "pin";

export type CancelledHandoverAuthorization = {
  authorizationToken: string;
  expiresAt: number;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? value as Record<string, unknown> : {};

const firstText = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }

  return "";
};

const normalizeQrImage = (value: string) => {
  if (!value) return "";
  if (value.startsWith("data:") || value.startsWith("http://") || value.startsWith("https://")) {
    return value;
  }
  if (value.trim().startsWith("<svg")) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`;
  }

  return /^[A-Za-z0-9+/=]+$/.test(value) && value.length > 120
    ? `data:image/png;base64,${value}`
    : "";
};

const PIN_RE = /^\d{6}$/;

/** Javobdagi kod → 6 raqamli satr (son kelsa — boshidagi nollar tiklanadi); boshqa qiymat — `""`. */
const readHandoverPin = (value: unknown): string => {
  const raw = typeof value === "number" && Number.isInteger(value) && value >= 0 ? String(value) : firstText(value);
  return /^\d{1,6}$/.test(raw) ? raw.padStart(6, "0") : "";
};

/** Kod muddati: `qr_ttl_seconds` (qabul paytidan), bo'lmasa `pin_expires_at` / `qr_expires_at`. */
const readPinExpiresAt = (data: Record<string, unknown>, now: number): number | undefined => {
  const ttl = Number(data.qr_ttl_seconds ?? data.qrTtlSeconds);
  if (Number.isFinite(ttl) && ttl > 0) return now + ttl * 1000;
  const at = new Date(firstText(data.pin_expires_at, data.pinExpiresAt, data.qr_expires_at, data.qrExpiresAt)).getTime();
  return Number.isFinite(at) ? at : undefined;
};

/** `POST orders/markets/:id/cancelled/qr` javobi → QR rasm, token yoki matn, 6 xonali kod (market roli). */
export const normalizeCancelledMarketQr = (response: unknown, now: number = Date.now()): CancelledMarketQr => {
  const source = asRecord(response);
  const data = asRecord(source.data ?? source);
  const qr = asRecord(data.qr ?? data.qrCode ?? data.qr_code);
  const image = firstText(
    data.qr_image,
    data.qrImage,
    data.qr_url,
    data.qrUrl,
    data.image,
    data.url,
    qr.image,
    qr.url,
  );
  const token = firstText(
    data.token,
    data.qr_code_token,
    data.qrCodeToken,
    data.qr_token,
    qr.token,
    qr.qr_code_token,
  );
  const payload = firstText(data.payload, data.value, data.code, qr.payload, qr.value, token, image);
  const pin = readHandoverPin(data.pin ?? qr.pin);

  return {
    image: normalizeQrImage(image),
    token,
    payload,
    pin: pin || undefined,
    pinExpiresAt: pin ? readPinExpiresAt(data, now) : undefined,
  };
};

/** «042917» → «042 917» (market ekranida o'qish oson). */
export const formatHandoverPin = (pin: string) => (PIN_RE.test(pin) ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin);

/** Ekran o'quvchi uchun raqamlar alohida: «0 4 2 9 1 7». */
export const spellHandoverPin = (pin: string) => pin.split("").join(" ");

/** Xodim yozgan kod to'liqmi (6 ta raqam). */
export const isHandoverPinComplete = (value: string) => PIN_RE.test(value);

// Kod xatosini o'qish — umumiy (qaytarilgan buyurtmani topshirish oynasi ham ishlatadi).
export { readHandoverPinError, type HandoverPinErrorKind } from "../../../entities/orders/handoverPin";

/**
 * `POST scan/market-cancelled` javobi → topshirish tokeni va muddati. Muddat backendda buyurtma soniga qarab (kamida
 * 10 daqiqa, ega qarori 2026-12-08); javobda muddat yo'q bo'lsa — eng kami 600 s.
 */
export const normalizeCancelledAuthorization = (
  response: unknown,
): CancelledHandoverAuthorization => {
  const source = asRecord(response);
  const data = asRecord(source.data ?? source);
  const authorizationToken = firstText(
    data.authorization_token,
    data.authorizationToken,
    data.token,
  );
  const expiresAtText = firstText(data.expires_at, data.expiresAt);
  const expiresAtFromResponse = expiresAtText ? new Date(expiresAtText).getTime() : NaN;
  const remainingRaw = data.remaining_seconds ?? data.remainingSeconds;
  const remainingSeconds = remainingRaw === undefined || remainingRaw === null ? NaN : Number(remainingRaw);
  /**
   * Skan auditi #41: qolgan soniya (server nisbiy muddati) birinchi — qurilma soati oldinda bo'lsa server
   * `expires_at` (mutlaq vaqt) bilan ruxsat darhol «tugardi» va har skan «Avval market QR'ini skanerlang» derdi.
   * `expires_at` — faqat soniya kelmasa.
   */
  const expiresAt = Number.isFinite(remainingSeconds) && remainingSeconds > 0
    ? Date.now() + remainingSeconds * 1000
    : Number.isFinite(expiresAtFromResponse)
      ? expiresAtFromResponse
      : Date.now() + 600 * 1000;

  if (!authorizationToken) {
    throw new Error("Authorization token is missing");
  }

  return { authorizationToken, expiresAt };
};

export const getDecodedScannerText = (rawValue: string) => {
  const candidates = normalizeScannerCandidates(rawValue, window.location.origin);
  return [rawValue, ...candidates].map((item) => item.trim()).filter(Boolean);
};

const parseQrJson = (value: string) => {
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return {};
  }
};

/** Skaner o'qigan matn shu marketning bekor qilinganlar QR kodimi (`MCR-…`, matn yoki JSON). */
export const scannerContainsMarketCancelledQr = (rawValue: string, marketId: string) => {
  const marketKey = String(marketId).toLowerCase();

  return getDecodedScannerText(rawValue).some((candidate) => {
    const text = candidate.toLowerCase();
    if (text.startsWith("mcr-")) {
      return true;
    }

    if (text.includes("cancelled") && text.includes("market") && text.includes(marketKey)) {
      return true;
    }

    const parsed = parseQrJson(candidate);
    const parsedMarketId = firstText(parsed.market_id, parsed.marketId, asRecord(parsed.market).id);
    const parsedType = firstText(parsed.type, parsed.kind, parsed.action);

    return parsedMarketId === marketId && parsedType.toLowerCase().includes("cancel");
  });
};

export const extractMarketCancelledQrToken = (rawValue: string) =>
  getDecodedScannerText(rawValue).find((candidate) =>
    candidate.trim().toUpperCase().startsWith("MCR-"),
  ) ?? "";

/**
 * ega 2026-12-18: topshirish jadvalidagi sana — bekor tovar shu joyda (Bosh ofis yoki filial) QABUL QILINGAN vaqt,
 * yaratilgan vaqt emas. Manba — backend BG1 `cancel_return.received_at` (oxirgi bekor pochta qabuli, bo'lmasa
 * posilka shu joyga o'tgan vaqt). Noma'lum bo'lsa `null` — o'rniga boshqa sana qo'yilmaydi (ekranda «—»).
 */
export const readCancelReceivedAt = (order: Pick<ApiOrder, "cancel_return">): string | null => {
  const raw = order.cancel_return?.received_at;
  if (typeof raw !== "string" || !raw.trim()) return null;
  return Number.isFinite(new Date(raw).getTime()) ? raw : null;
};

/**
 * Topshirish ro'yxati tartibi — ko'rsatilgan sana (qabul vaqti) bo'yicha, yangisi tepada (ilgari server tartibi —
 * yaratilgan vaqt, yangisi tepada). Qabul vaqti bir xil yoki noma'lum bo'lsa — server tartibi saqlanadi; noma'lumlar
 * oxirida.
 */
export const sortByCancelReceivedDesc = <T extends Pick<ApiOrder, "cancel_return">>(rows: readonly T[]): T[] =>
  rows
    .map((row, index) => {
      const at = readCancelReceivedAt(row);
      return { row, index, time: at === null ? null : new Date(at).getTime() };
    })
    .sort((a, b) => {
      if (a.time === null || b.time === null) {
        return (a.time === null ? 1 : 0) - (b.time === null ? 1 : 0) || a.index - b.index;
      }
      return b.time - a.time || a.index - b.index;
    })
    .map(({ row }) => row);

export const toOrderCardData = (order: OrderListItem): ApiOrder => ({
  id: order.id,
  qr_code_token: order.qr_code_token,
  status: order.status,
  where_deliver: order.where_deliver,
  total_price: order.total_price,
  paid_amount: order.paid_amount,
  to_be_paid: order.to_be_paid,
  createdAt: order.createdAt,
  comment: order.comment,
  address: order.address,
  cancel_return: order.cancel_return ?? null,
  /**
   * Katalog bog'lanishi bo'lmasa SOXTA `product` yasamaymiz.
   *
   * Hamkor (Partner API) buyurtmalarida mahsulot bizning katalogda yo'q:
   * `product_id` bo'sh, nom esa `product_name` da matn bo'lib keladi.
   * Avval bu yerda `product: { id: item.product_id, ... }` qurilardi va
   * id `null` bo'lib ketardi — ya'ni mavjud bo'lmagan mahsulotga havola.
   * Endi nom o'z maydonida uzatiladi, kartochka esa ikkalasini ham biladi.
   */
  items: (order.items ?? []).map((item) => ({
    id: item.id,
    quantity: item.quantity,
    product_name: item.product_name ?? null,
    product: item.product
      ? {
          id: item.product.id,
          name: item.product.name,
          image_url: item.product.image_url ?? null,
        }
      : null,
  })),
  customer: {
    id: order.customer?.id ?? order.customer_id,
    name: order.customer?.name ?? "—",
    phone_number: order.customer?.phone_number ?? "—",
    district: order.district ? { name: order.district.name } : undefined,
    region: order.district?.region ? { name: order.district.region.name } : undefined,
  },
  district: order.district ? { name: order.district.name } : undefined,
  region: order.district?.region ? { name: order.district.region.name } : undefined,
});

export const formatCountdown = (seconds: number) => {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
};

export const getOrderProductNames = (order: OrderListItem) =>
  order.items
    .map((item) => item.product?.name ?? item.product_name ?? `#${item.product_id}`)
    .filter(Boolean)
    .join(", ");

// ─── Dizayn v2: sahifa holati ─────────────────────────────────────────────────

/** Ekran o'quvchi uchun qolgan vaqt: «4 daqiqa 12 soniya» (`role="timer"` nomi). */
export const splitCountdown = (seconds: number): { minutes: number; seconds: number } => {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return { minutes: Math.floor(safeSeconds / 60), seconds: safeSeconds % 60 };
};

/**
 * Market QR bosqichi (sahifa ogohlantirishi va skan = topshirish ruxsati shu bo'yicha):
 *  - `notRequired` — marketda `cancelled_handover_qr_required === false`: QR kerak emas;
 *  - `required`    — QR kerak va hali skanerlanmagan (yoki muddati tugagan);
 *  - `scanned`     — market QR skanerlangan, topshirish tokeni amal qilmoqda.
 */
export type HandoverQrStage = "notRequired" | "required" | "scanned";

export const resolveHandoverQrStage = ({
  qrRequired,
  qrScanned,
  authorizationToken,
}: {
  qrRequired: boolean;
  qrScanned: boolean;
  authorizationToken: string;
}): HandoverQrStage => {
  if (!qrRequired) return "notRequired";
  return qrScanned && authorizationToken ? "scanned" : "required";
};

/**
 * Skan bilan topshirish — DARHOL natija (BeePost kuryer skaneri naqshi, 2026-12-03): ovoz va qator «Topshirildi» ga
 * so'rov javobini kutmasdan o'tadi, so'rov fonda ketadi. Javobsiz (tarmoq, vaqt tugadi), 5xx yoki 429 — shu
 * oraliqlar bilan qayta uriniladi (server takroriy topshirishni «allaqachon topshirilgan» deb qaytaradi — xavfsiz);
 * 4xx (403 ruxsat, 409, 400) — qayta urinilmaydi, qator ro'yxatga qaytariladi.
 */
export const HANDOVER_RETRY_DELAYS_MS: readonly number[] = [700, 2_000];

/** Qayta urinsa natija o'zgarishi mumkin bo'lgan xato: javobsiz, 5xx yoki 429. */
export const isRetryableHandoverError = (error: unknown) => {
  const status = getErrorStatus(error);
  return status === undefined || status === 429 || status >= 500;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `run` ni `delays` oraliqlari bilan qayta urinadi (faqat `isRetryableHandoverError`); oxirgi xato tashlanadi. */
export const withHandoverRetry = async <T>(
  run: () => Promise<T>,
  delays: readonly number[] = HANDOVER_RETRY_DELAYS_MS,
  sleep: (ms: number) => Promise<void> = wait,
): Promise<T> => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const delay = delays[attempt];
      if (delay === undefined || !isRetryableHandoverError(error)) throw error;
      await sleep(delay);
    }
  }
};
