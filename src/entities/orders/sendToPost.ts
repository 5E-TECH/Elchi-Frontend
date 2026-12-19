import { readBackendRejection } from "../../shared/lib/backendReason";

/**
 * BEKORLARNI JO'NATISH — `POST post/cancel` (kuryer → filial, filial menejeri → Bosh ofis; BE 2026-12-19).
 *
 * So'rov: `{ order_ids }` (ko'pi bilan 1000) yoki `{ all: true }` — jo'natuvchi qo'lidagi hamma bekor buyurtma. Qayta
 * bosish xavfsiz: avval ketganlari `already_sent_count` da, yaroqsizlari `skipped` da sababi bilan, yozilmay qolganlari
 * `failed` da qaytadi — qolganlari jo'natilaveradi.
 */
export type SendToPostTarget = readonly string[] | { all: true };

/** Jo'natilmagan bitta buyurtma: `reason` — mashina kodi (matni — {@link sendIssueReasonKey}), `message` — zaxira matn. */
export type SendToPostIssue = { orderId: string; reason: string | null; message: string | null };

export type SendToPostResult = {
  /** Buyurtmalar tushgan pochta; hech narsa ketmasa — `null`. */
  postId: string | null;
  /** Hozir ketgani. Eski backend sonni bermaydi — `null`. */
  sentCount: number | null;
  /** Avval ketgani (qayta bosish). */
  alreadySentCount: number;
  /** Ketmaganlar va sababi. */
  skipped: SendToPostIssue[];
  /** Yozilmay qolganlar — qayta urinsa bo'ladi. */
  failed: SendToPostIssue[];
};

/** Bitta so'rovdagi eng ko'p buyurtma (backend chegarasi). */
export const SEND_TO_POST_MAX_IDS = 1000;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const toText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";

const toCount = (value: unknown): number | null => {
  const parsed = typeof value === "number" || typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

/** `[{ order_id, reason, message }]` — raqamsiz qatorlar tashlab yuboriladi, takrori bitta. */
export const readSendIssues = (value: unknown): SendToPostIssue[] => {
  if (!Array.isArray(value)) return [];
  const issues = new Map<string, SendToPostIssue>();
  for (const item of value) {
    const row = asRecord(item);
    const orderId = toText(row.order_id);
    if (!orderId || issues.has(orderId)) continue;
    issues.set(orderId, { orderId, reason: toText(row.reason) || null, message: toText(row.message) || null });
  }
  return [...issues.values()];
};

/** Javob tanasi (`{ statusCode, message, data }`) → {@link SendToPostResult}. */
export const toSendToPostResult = (payload: unknown): SendToPostResult => {
  const body = asRecord(payload);
  const data = asRecord(body.data);
  return {
    postId: toText(data.post_id) || null,
    sentCount: toCount(data.sent_count),
    alreadySentCount: toCount(data.already_sent_count) ?? 0,
    skipped: readSendIssues(data.skipped),
    failed: readSendIssues(data.failed),
  };
};

/** Rad javobidagi (400 / 403) sabablar: `data.details.skipped`. */
export const readSendRejectionIssues = (error: unknown): SendToPostIssue[] =>
  readSendIssues(readBackendRejection(error).details.skipped);

const ISSUE_REASONS = new Set([
  "not_found",
  "not_cancelled",
  "not_with_courier",
  "not_in_branch",
  "sent_by_other",
  "update_failed",
]);

/** Sabab matni kaliti (`orders` nomlar fazosi); noma'lum kod — `null` (backend matni ko'rsatiladi). */
export const sendIssueReasonKey = (reason: string | null): string | null =>
  reason && ISSUE_REASONS.has(reason) ? `sendToPost.reasons.${reason}` : null;
