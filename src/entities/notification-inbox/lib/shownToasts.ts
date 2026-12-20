/**
 * Bitta bildirishnoma ikki yo'ldan keladi: jonli kanal (`RealtimeSync`) va push (`PushSync`). Qaysi biri birinchi
 * ko'rsatsa, shu yerga yozadi — ikkinchisi takror toast chiqarmaydi. Toast `id` sining bir xilligi yetmaydi: xabar
 * «N ta yangi bildirishnoma» ichida yoki tizim bildirishnomasi bo'lib ko'rsatilgan, toasti yopilgan bo'lishi mumkin.
 *
 * `id` ning o'zi ham yetmaydi: guruhlangan bildirishnoma (masalan kunlik jamlanma) AYNI `id` bilan yangi matnda qayta
 * keladi — u yangi xabar. Push'da matn 1000 belgida kesiladi, shuning uchun matnning faqat boshi solishtiriladi.
 */
const REPEAT_MS = 10 * 60_000;
const BODY_PREFIX = 500;

type Shown = { id?: string | null; title?: string | null; body?: string | null };

const shownAt = new Map<string, number>();

const keyOf = ({ id, title, body }: Shown) => JSON.stringify([String(id), title, (body ?? "").slice(0, BODY_PREFIX)]);

/** Foydalanuvchi bu xabarni ko'rdi (toast, umumiy xabar yoki tizim bildirishnomasi). `id` siz — yozilmaydi. */
export const markNotificationShown = (notification: Shown) => {
  if (!notification.id) return;
  const now = Date.now();
  for (const [key, at] of shownAt) if (now - at >= REPEAT_MS) shownAt.delete(key);
  shownAt.set(keyOf(notification), now);
};

/** Shu xabar yaqinda ko'rsatilganmi. */
export const wasNotificationShown = (notification: Shown): boolean => {
  if (!notification.id) return false;
  const at = shownAt.get(keyOf(notification));
  return at !== undefined && Date.now() - at < REPEAT_MS;
};

/** Testlar uchun. */
export const resetShownNotifications = () => shownAt.clear();
