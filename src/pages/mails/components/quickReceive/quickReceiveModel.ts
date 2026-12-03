import type { HqQuickReceivePayload } from "../../../../entities/mails";
import { extractScannerToken, latinizeKeyboardLayout } from "../../../../shared/lib/scanToken";

/**
 * «RAD ETILGAN → TEZKOR QABUL» MODELI (CY4FfGex, ega 2026-12-03).
 *
 * Kod → so'rov: skaner / kamera — QR token (`/scan/<token>` havolasi ham, rus tartibidagi USB skaner ham);
 * qo'lda — buyurtma raqami. Raqam yorliqdagidek «EL-100081» (id = 81) yoki faqat raqam: 100000 dan katta —
 * yorliq raqami (id = son − 100000), kichigi — id. Boshqa matn — QR token sifatida yuboriladi.
 */

/** Yorliqdagi raqam: `EL-${id + 100000}` (backend `order_number`). */
export const ORDER_NUMBER_OFFSET = 100_000;

const ORDER_NUMBER_RE = /^(?:el|№|#)?\s*-?\s*(\d{1,12})$/iu;

export type QuickReceiveCode = {
  payload: HqQuickReceivePayload;
  /** Takror skanni aniqlash kaliti (bir buyurtma — bir kalit, kiritish usulidan qat'i nazar emas). */
  key: string;
  /** Natija topilmaguncha qatorda ko'rinadigan nom («EL-100081» yoki tokenning boshi). */
  label: string;
};

const orderIdFromNumber = (digits: string, hasPrefix: boolean): string | null => {
  const value = Number(digits);
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  if (value > ORDER_NUMBER_OFFSET) return String(value - ORDER_NUMBER_OFFSET);
  return hasPrefix ? null : String(value);
};

const shortToken = (token: string) => (token.length > 12 ? `${token.slice(0, 6)}…${token.slice(-4)}` : token);

/** Skaner (USB / kamera) o'qigan qiymat → token. O'qib bo'lmasa — `null`. */
export const parseScannedCode = (raw: string, origin?: string): QuickReceiveCode | null => {
  const token = extractScannerToken(latinizeKeyboardLayout(raw.trim()), origin);
  if (!token) return null;
  return { payload: { qr_token: token }, key: `qr:${token.toLowerCase()}`, label: shortToken(token) };
};

/** Qo'lda kiritilgan qiymat: buyurtma raqami yoki QR token / havola. */
export const parseManualCode = (raw: string, origin?: string): QuickReceiveCode | null => {
  const value = latinizeKeyboardLayout(raw.trim());
  if (!value) return null;
  const match = value.match(ORDER_NUMBER_RE);
  if (match) {
    const hasPrefix = /^(?:el|№|#)/iu.test(value);
    const orderId = orderIdFromNumber(match[1], hasPrefix);
    if (!orderId) return null;
    return {
      payload: { order_id: orderId },
      key: `id:${orderId}`,
      label: `EL-${Number(orderId) + ORDER_NUMBER_OFFSET}`,
    };
  }
  return parseScannedCode(value, origin);
};

/** Backend rad sabablari (`data.reason`) — har biri uchun lokal matn `mailsShell:quick.reasons.<reason>`. */
export const QUICK_RECEIVE_REASONS = [
  "order_not_cancelled",
  "cancelled_with_courier",
  "cancelled_before_pickup",
  "cancelled_in_transit_to_branch",
  "order_handed_to_market",
  "order_closed",
  "cancelled_post_missing",
  "hq_cancelled_receive_conflict",
  "canceled_post_conflict",
  "hq_scan_receive_hq_only",
] as const;

export type QuickReceiveReason = (typeof QUICK_RECEIVE_REASONS)[number];

export const isQuickReceiveReason = (value: unknown): value is QuickReceiveReason =>
  typeof value === "string" && (QUICK_RECEIVE_REASONS as readonly string[]).includes(value);

/** Bir xil kod shu vaqt ichida qayta o'qilsa — so'rovsiz «takror» (USB skanerning qo'shaloq o'qishi, BeePost 3 s). */
export const QUICK_RECEIVE_RESCAN_MS = 3_000;
/** Ro'yxatda saqlanadigan oxirgi skanlar. */
export const QUICK_RECEIVE_MAX_ENTRIES = 100;
