import { createIdempotencyKeyStore } from "./idempotencyKeyStore";
import type { RollbackTarget } from "./rollbackTarget";

/**
 * QAYTARISH (`POST /orders/rollback/:id`) `Idempotency-Key` kalitlari (BE #738; kuryer amallari BOT-3d naqshi,
 * umumiy qoidalar — `idempotencyKeyStore.ts`).
 *
 *  - kalit «buyurtma + maqsad holat» uchun bitta: bitta bosish — bitta kalit, qayta urinishda (javob kelmadi, 503,
 *    409, «holat o'zgardi») AYNI kalit — rollback ikki marta bajarilmaydi;
 *  - muvaffaqiyatdan keyin kalit tashlanadi (keyingi rollback — masalan qayta sotilgandan keyin — yangi amal);
 *  - 422 (kalit boshqa tanaga bog'langan) — kalit tashlanadi, keyingi urinish yangisini oladi.
 */
const KEY_TTL_MS = 10 * 60_000;

const store = createIdempotencyKeyStore<RollbackTarget>(KEY_TTL_MS);

/** Shu buyurtma + maqsad uchun kalit: avvalgi (natijasi noma'lum yoki rad etilgan) urinishniki bo'lsa — o'sha. */
export const takeRollbackKey = (orderId: string | number, target: RollbackTarget, now = Date.now()): string =>
  store.take(orderId, target, now);

/** Amal yakunlandi (muvaffaqiyat yoki 422) — faqat shu buyurtma + maqsadning kaliti tashlanadi. */
export const settleRollbackKey = (orderId: string | number, target: RollbackTarget) => store.settle(orderId, target);

/** Testlar uchun: barcha kalitlarni tozalash. */
export const resetRollbackKeys = () => store.reset();
