/**
 * Buyurtma amallarining `Idempotency-Key` kalitlari ombori (BE BOT-3d `runIdempotentCourierOp` naqshi).
 *
 * Backend kalitni «amal + buyurtma + tana» ga bog'laydi:
 *  - ayni kalit takror kelsa — saqlangan natija qaytadi (200), amal ikkinchi marta bajarilmaydi;
 *  - ayni kalit BOSHQA tana bilan kelsa — 422;
 *  - so'rov hali bajarilayotgan bo'lsa — 409.
 * Yiqilgan urinish saqlanmaydi, qayta urinish yangidan baholanadi. Shuning uchun kalit «buyurtma + amal» uchun
 * bitta: javob kelmagan urinishdan keyin qayta bosishda AYNI kalit ketadi va server saqlangan natijani qaytaradi.
 *
 * Kalit xotirada saqlanadi: sahifalar o'rtasida umumiy, ro'yxatda javobsiz qolgan urinish tafsilotda o'sha kalit
 * bilan qayta yuboriladi. `ttlMs` dan keyin u yangilanadi — backend saqlangan natijani shuncha vaqt ushlaydi.
 */

/** `crypto.randomUUID` faqat xavfsiz kontekstda (https/localhost) — aks holda vaqt + tasodifiy qism. */
export const newIdempotencyKey = (): string =>
  typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export type IdempotencyKeyStore<Action extends string> = {
  /** Shu buyurtma + amal uchun kalit: avvalgi (natijasi noma'lum yoki rad etilgan) urinishniki bo'lsa — o'sha. */
  take: (orderId: string | number, action: Action, now?: number) => string;
  /** Amal yakunlandi (muvaffaqiyat yoki serverning aniq rad javobi) — faqat shu buyurtma + amalning kaliti tashlanadi. */
  settle: (orderId: string | number, action: Action) => void;
  /** Testlar uchun: barcha kalitlarni tozalash. */
  reset: () => void;
};

export const createIdempotencyKeyStore = <Action extends string>(ttlMs: number): IdempotencyKeyStore<Action> => {
  const keys = new Map<string, { key: string; createdAt: number }>();
  const slot = (orderId: string | number, action: Action) => `${String(orderId)}:${action}`;

  return {
    take: (orderId, action, now = Date.now()) => {
      const id = slot(orderId, action);
      const existing = keys.get(id);
      if (existing && now - existing.createdAt < ttlMs) return existing.key;
      const key = newIdempotencyKey();
      keys.set(id, { key, createdAt: now });
      return key;
    },
    settle: (orderId, action) => {
      keys.delete(slot(orderId, action));
    },
    reset: () => keys.clear(),
  };
};
