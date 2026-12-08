import {
  ADMIN_HANDOVER_COMMENT_MAX,
  ADMIN_HANDOVER_OTHER_COMMENT_MIN,
  ADMIN_HANDOVER_REASONS,
  type AdminHandoverReason,
} from "../../../entities/order";
import type { HandoverAuthMethod, HandoverQrStage } from "./cancelledModel";

/**
 * BELGILAB TOPSHIRISH (ega qarori 2026-12-08, BeePost «barchasini yoki bir nechtasini belgilab topshirish» naqshi).
 *
 * Skan = topshirish o'z joyida qoladi; qo'shimcha ravishda xodim ro'yxatdan bir nechtasini (yoki hammasini) belgilab,
 * bitta tugma bilan topshiradi. Qaysi yo'l bilan ketishi sahifa holatiga qarab (`resolveBulkHandoverMode`):
 *  - market QR / PIN ruxsati tirik → o'sha token bilan (usul `qr` yoki `pin`), sabab so'ralmaydi;
 *  - marketda QR talab qilinmaydi → tokensiz (`no_qr`);
 *  - QR kerak, ruxsat yo'q: superadmin → «QR'siz topshirish» oynasi (yopiq ro'yxatdan sabab, `other` uchun izoh;
 *    backend `admin_override`, usul `admin`); qolgan xodimlar → tugma o'chiq, «Avval market QR'ini skanerlang».
 * Hamma so'rovda `selected: true` — buyurtma tarixida «ro'yxatdan belgilab» deb yoziladi.
 */

/** Bitta POST'dagi buyurtmalar: gateway javobni ~8 s kutadi — 20 tadan bo'lib, ketma-ket yuboriladi. */
export const BULK_HANDOVER_CHUNK_SIZE = 20;

export const chunkItems = <T>(items: readonly T[], size: number = BULK_HANDOVER_CHUNK_SIZE): T[][] => {
  const step = Math.max(1, Math.floor(size));
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += step) chunks.push(items.slice(index, index + step));
  return chunks;
};

export type BulkHandoverMode =
  | { kind: "token"; method: HandoverAuthMethod }
  | { kind: "noQr" }
  | { kind: "admin" }
  | { kind: "blocked" };

export const resolveBulkHandoverMode = ({
  stage,
  role,
  authorizationMethod,
}: {
  stage: HandoverQrStage;
  role: string | null | undefined;
  authorizationMethod: HandoverAuthMethod;
}): BulkHandoverMode => {
  if (stage === "notRequired") return { kind: "noQr" };
  if (stage === "scanned") return { kind: "token", method: authorizationMethod };
  return role === "superadmin" ? { kind: "admin" } : { kind: "blocked" };
};

export const isAdminHandoverReason = (value: string): value is AdminHandoverReason =>
  (ADMIN_HANDOVER_REASONS as readonly string[]).includes(value);

export type AdminHandoverInputError = "reason" | "commentRequired" | "commentTooLong";

/** Backend `adminHandoverOverrideError` bilan bir xil qoida (oyna tugmasi shu bilan yoqiladi). */
export const adminHandoverInputError = (reason: string, comment: string): AdminHandoverInputError | null => {
  if (!isAdminHandoverReason(reason)) return "reason";
  const trimmed = comment.trim();
  if (trimmed.length > ADMIN_HANDOVER_COMMENT_MAX) return "commentTooLong";
  if (reason === "other" && trimmed.length < ADMIN_HANDOVER_OTHER_COMMENT_MIN) return "commentRequired";
  return null;
};
