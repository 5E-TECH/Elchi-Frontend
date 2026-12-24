/**
 * Service Worker ro'yxatdan o'tishi (QgqO0CdZ) va uning NATIJASI.
 *
 * 2026-12-24 (staging UI tekshiruvi): kirish sahifasida konsolda «Service Worker ro'yxatdan o'tmadi», holbuki
 * `/sw.js` 200 qaytaradi. Sabab ilovada emas: oddiy Chromium'da (staging va prod) SW o'rnatiladi. Xato faqat
 * SW'ni qo'llamaydigan yoki taqiqlagan muhitda chiqadi: ichki/boshqariladigan brauzer oynasi
 * («An unknown error occurred when fetching the script»), shaxsiy rejim, SW'ni o'chiradigan siyosat yoki kengaytma.
 * Ilova bundan buzilmaydi, faqat shu brauzerda push ishlamaydi.
 *
 * Ilgari natija hech qayerda saqlanmasdi: push sozlanishi (`getReadyRegistration`) SW'ni 20 s kutardi, keyin
 * «qurilma serverga ulanmadi — internetni tekshiring» derdi (noto'g'ri maslahat). Endi yiqilish yoziladi, push
 * darhol «Bu brauzerda mavjud emas» bo'ladi va konsolda sabab tushunarli yoziladi.
 */

export const SW_URL = "/sw.js";

let failure: Error | null = null;
const listeners = new Set<(error: Error) => void>();

const describeError = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

/** SW'ni ro'yxatdan o'tkazadi. Yiqilsa — `null`, sabab saqlanadi va kutayotgan push sozlanishi darhol to'xtaydi. */
export const registerServiceWorker = async (
  container: ServiceWorkerContainer = navigator.serviceWorker,
): Promise<ServiceWorkerRegistration | null> => {
  try {
    const registration = await container.register(SW_URL, { scope: "/" });
    failure = null;
    return registration;
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error));
    console.warn(
      `Service Worker ro'yxatdan o'tmadi — shu brauzerda push bildirishnomalar ishlamaydi (ilovaning qolgan qismi ishlaydi). Sabab: ${describeError(error)}`,
    );
    for (const listener of listeners) listener(failure);
    return null;
  }
};

/** Shu sahifa ochilishida SW ro'yxatdan o'tmadimi (sababi bilan); `null` — yiqilmagan (yoki hali urinilmagan). */
export const serviceWorkerFailure = (): Error | null => failure;

/** Ro'yxatdan o'tish yiqilganda chaqiriladi; qaytgan funksiya obunani bekor qiladi. */
export const onServiceWorkerFailure = (listener: (error: Error) => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Faqat testlar uchun. */
export const resetServiceWorkerRegistrationState = () => {
  failure = null;
  listeners.clear();
};
