import { createIdempotencyKeyStore } from "./idempotencyKeyStore";
import type { RollbackTarget } from "./rollbackTarget";
import { rollbackReasonSignature, type RollbackReasonPayload } from "./rollbackReason";

/**
 * QAYTARISH (`POST /orders/rollback/:id`) `Idempotency-Key` kalitlari (BE #738; kuryer amallari BOT-3d naqshi,
 * umumiy qoidalar — `idempotencyKeyStore.ts`).
 *
 *  - kalit «buyurtma + maqsad holat + sabab» uchun bitta: bitta bosish — bitta kalit, qayta urinishda (javob kelmadi,
 *    503, 409, «holat o'zgardi») AYNI kalit — rollback ikki marta bajarilmaydi; sabab o'zgarsa — boshqa tana, yangi
 *    kalit (holat mashinasi baribir ikkinchi qaytarishga yo'l qo'ymaydi);
 *  - muvaffaqiyatdan keyin kalit tashlanadi (keyingi rollback — masalan qayta sotilgandan keyin — yangi amal);
 *  - 422 (kalit boshqa tanaga bog'langan) — kalit tashlanadi, keyingi urinish yangisini oladi.
 */
const KEY_TTL_MS = 10 * 60_000;

const store = createIdempotencyKeyStore<string>(KEY_TTL_MS);

const slot = (target: RollbackTarget, reason?: RollbackReasonPayload) =>
  reason ? `${target}|${rollbackReasonSignature(reason)}` : target;

/** Shu buyurtma + maqsad (+ sabab) uchun kalit: avvalgi (natijasi noma'lum yoki rad etilgan) urinishniki bo'lsa — o'sha. */
export const takeRollbackKey = (
  orderId: string | number,
  target: RollbackTarget,
  reason?: RollbackReasonPayload,
  now = Date.now(),
): string => store.take(orderId, slot(target, reason), now);

/** Amal yakunlandi (muvaffaqiyat yoki 422) — faqat shu buyurtma + maqsad (+ sabab) kaliti tashlanadi. */
export const settleRollbackKey = (orderId: string | number, target: RollbackTarget, reason?: RollbackReasonPayload) =>
  store.settle(orderId, slot(target, reason));

/** Testlar uchun: barcha kalitlarni tozalash. */
export const resetRollbackKeys = () => store.reset();
