/**
 * QAYTARISH SABABI — yopiq ro'yxat + «Boshqa» (ega 2026-12-18, qaytarish 3-bosqich; BE #975).
 *
 * `POST /orders/rollback/:id` da `reason` MAJBURIY (sababsiz — 400 «Qaytarish sababini tanlang»); `other` bo'lsa
 * `reason_comment` ham majburiy (≥3 belgi, ≤300). Matn buyurtma tarixiga (rollback hodisasi izohi) va kassa
 * tarixidagi qaytarish qatori izohiga (`[ROLLBACK] Sabab: …`) yoziladi.
 */
export const ROLLBACK_REASONS = ["mistake", "wrong_order", "wrong_amount", "customer_changed_mind", "other"] as const;

export type RollbackReason = (typeof ROLLBACK_REASONS)[number];

export const ROLLBACK_REASON_COMMENT_MIN = 3;
export const ROLLBACK_REASON_COMMENT_MAX = 300;

/** Oynada tanlangan sabab (`reason` — hali tanlanmagan bo'lsa `""`). */
export type RollbackReasonInput = { reason: RollbackReason | ""; comment: string };

/** `POST /orders/rollback/:id` tanasidagi sabab qismi. */
export type RollbackReasonPayload = { reason: RollbackReason; reason_comment?: string };

/** «Boshqa» da izohsiz yuborib bo'lmaydi. */
export const rollbackReasonNeedsComment = (reason: RollbackReason | "") => reason === "other";

const normalizeComment = (comment: string) => comment.replace(/\s+/g, " ").trim();

/** Yuborishga tayyormi: sabab tanlangan va («Boshqa» bo'lsa) izoh ≥3 belgi. */
export const isRollbackReasonComplete = ({ reason, comment }: RollbackReasonInput) =>
  reason !== "" &&
  (!rollbackReasonNeedsComment(reason) || normalizeComment(comment).length >= ROLLBACK_REASON_COMMENT_MIN);

/** Tayyor sabab → so'rov tanasi (izoh faqat «Boshqa» da yuboriladi). */
export const toRollbackReasonPayload = ({ reason, comment }: RollbackReasonInput): RollbackReasonPayload | null => {
  if (!isRollbackReasonComplete({ reason, comment }) || reason === "") return null;
  return rollbackReasonNeedsComment(reason) ? { reason, reason_comment: normalizeComment(comment) } : { reason };
};

/**
 * `Idempotency-Key` slotining sabab qismi: sabab yoki izoh o'zgarsa — boshqa tana, demak yangi kalit (aks holda server
 * «ayni kalit + boshqa tana» deb 422 qaytaradi).
 */
export const rollbackReasonSignature = (payload: RollbackReasonPayload) =>
  payload.reason_comment ? `${payload.reason}:${payload.reason_comment}` : payload.reason;
