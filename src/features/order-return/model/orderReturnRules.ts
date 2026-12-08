import { readReturnRequest } from "../../../entities/order";
import { extractScannerToken } from "../../../shared/lib/scanToken";

/**
 * Marketga qaytarish — kim, qachon (backend bilan bir xil).
 *
 * - Boshlash (`POST orders/:id/initiate-return`): superadmin, admin, registrator;
 *   buyurtma `waiting` yoki `waiting_customer` da va hali so'ralmagan.
 * - Topshirish (`POST orders/:id/mark-returned-to-market`): filial xodimi
 *   (menejer, registrator); qaytarish so'ralgan va buyurtma sotilmagan /
 *   allaqachon qaytarilmagan. Backend market QR ruxsatini (`authorization_token`)
 *   MAJBURIY talab qiladi.
 *   2026-12-04: kuryer qo'lidagi «pochtada topilmagan» so'rovi (sababsiz,
 *   `return_reason` yo'q) — marketga qaytarish emas, admin «Qaytarish»da ko'rib
 *   chiqadi: topshirish tugmasi yo'q (backend ham 400).
 */

const normalizeStatus = (status: unknown) =>
  String(status ?? "").trim().toLowerCase().replaceAll("_", " ").replace(/\s+/g, " ");

const INITIATE_ROLES = new Set(["superadmin", "admin", "registrator"]);
const INITIATE_STATUSES = new Set(["waiting", "waiting customer"]);

const HANDOVER_ROLES = new Set(["manager", "registrator"]);
// Backend rad etadi: sotilgan/to'langan (avval rollback) yoki allaqachon qaytarilgan.
const NOT_HANDOVERABLE_STATUSES = new Set(["sold", "paid", "partly paid", "returned to market"]);

type OrderLike =
  | { status?: unknown; return_requested?: unknown; return_reason?: unknown; holder_type?: unknown }
  | null
  | undefined;

/** Kuryerda «Kutilmoqda» turgan «pochtada topilmagan» qaytarish so'rovi (marketga qaytarish sababi yo'q). */
export const isCourierHeldNotFoundRequest = (order: OrderLike) => {
  const request = readReturnRequest(order);
  return (
    request.requested &&
    !request.reason &&
    String(order?.holder_type ?? "").trim().toUpperCase() === "COURIER"
  );
};

export const canInitiateReturn = (role: string | null | undefined, order: OrderLike) =>
  INITIATE_ROLES.has(String(role ?? "")) &&
  INITIATE_STATUSES.has(normalizeStatus(order?.status)) &&
  !readReturnRequest(order).requested;

export const canMarkReturnedToMarket = (role: string | null | undefined, order: OrderLike) =>
  HANDOVER_ROLES.has(String(role ?? "")) &&
  readReturnRequest(order).requested &&
  !isCourierHeldNotFoundRequest(order) &&
  !NOT_HANDOVERABLE_STATUSES.has(normalizeStatus(order?.status));

/**
 * Market QR (`MCR-...`) — skaner yoki kamera matnidan. Topilmasa — "".
 * Token base64url (registrga sezgir) — kichik harfga O'TKAZILMAYDI, aks holda
 * backend uni topmaydi.
 */
export const extractMarketQrToken = (rawValue: string) => {
  const candidates = [rawValue.trim(), extractScannerToken(rawValue, window.location.origin) ?? ""];
  return candidates.find((candidate) => candidate.slice(0, 4).toUpperCase() === "MCR-") ?? "";
};

const handoverAuthorizationData = (response: unknown) => {
  const body = (response && typeof response === "object" ? response : {}) as Record<string, unknown>;
  const data = (body.data && typeof body.data === "object" ? body.data : body) as Record<string, unknown>;
  const nested = (data.data && typeof data.data === "object" ? data.data : {}) as Record<string, unknown>;
  return [data, nested];
};

/** `POST scan/market-cancelled` javobidan topshirish ruxsati (`MHA-...`). */
export const readHandoverAuthorization = (response: unknown) => {
  const token = handoverAuthorizationData(response)
    .map((source) => source.authorization_token)
    .find((value): value is string => typeof value === "string" && value.trim().length > 0);
  return token?.trim() ?? "";
};

/**
 * Ruxsat muddati backendda buyurtma soniga qarab (kamida 10 daqiqa, ega qarori 2026-12-08; ilgari qat'iy 5 daqiqa
 * edi). Muddat javobdagi `remaining_seconds` dan (qurilma soatiga bog'liq emas); kelmasa — eng kami 10 daqiqa.
 */
export const HANDOVER_AUTHORIZATION_FALLBACK_SECONDS = 10 * 60;
/** Chegarada yiqilmasligi uchun ruxsat ekranda 10 s oldin eskiradi. */
const HANDOVER_AUTHORIZATION_SAFETY_MS = 10_000;

/** Ruxsat ekranda qancha (ms) saqlanadi — `remaining_seconds` − 10 s. */
export const readHandoverAuthorizationTtlMs = (response: unknown) => {
  const seconds = handoverAuthorizationData(response)
    .map((source) => Number(source.remaining_seconds ?? source.remainingSeconds))
    .find((value) => Number.isFinite(value) && value > 0);
  return Math.max(
    0,
    (seconds ?? HANDOVER_AUTHORIZATION_FALLBACK_SECONDS) * 1000 - HANDOVER_AUTHORIZATION_SAFETY_MS,
  );
};
