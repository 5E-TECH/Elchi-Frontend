import axios from "axios";
import { createIdempotencyKeyStore } from "./idempotencyKeyStore";

/**
 * KURYER AMALLARI — SEKIN INTERNET (2026-12-07, sekin tarmoq tahlili 2-sabab).
 *
 * Sotish, bekor qilish va qisman sotish ilgari kalitsiz, 20 s chegara bilan va qayta urinishsiz yuborilardi. Javob
 * yo'lda yo'qolsa (3–8 s uzilish, tarmoq almashishi) kuryer qizil xatoni ko'rardi, server esa amalni allaqachon
 * yozgan bo'lardi. Qayta bosganda gateway yangi tasodifiy `request_id` yaratardi va status himoyasi 400 «Buyurtma
 * kutilmoqda holatida emas» qaytarardi: kuryer sotuv o'tdimi-yo'qmi bilmasdi.
 *
 * Endi:
 *  - har (buyurtma, amal) uchun barqaror `Idempotency-Key` (backend uni allaqachon qabul qiladi — BOT-3d); qayta
 *    bosishda o'sha kalit ketadi va server saqlangan natijani qaytaradi (200, amal ikki marta bajarilmaydi);
 *  - chegara 65 s (gateway bu amallarni 60 s kutadi) — server javobi yo'lda kesilmaydi;
 *  - javob umuman kelmasa (`ERR_NETWORK`) adapter o'sha kalit bilan jim qayta yuboradi (`shared/api/actionRetry.ts`);
 *  - global «Internet aloqasi yo'q» toasti chiqmaydi: oynaning o'zida «Javob kelmadi — amal bajarilgan bo'lishi
 *    mumkin, qayta yuborsangiz ikki marta yozilmaydi» (`shared/lib/actionError.ts`).
 *
 * Kalit tashlanadi: muvaffaqiyatda va serverning ANIQ rad javobida (4xx, 408/409/429 dan tashqari) — server rad
 * etilgan urinishni saqlamaydi, keyingi bosish (masalan tuzatilgan narx bilan) yangi kalit oladi. Javobsiz xato,
 * vaqt tugashi, 409 (hali bajarilmoqda), 429 va 5xx da kalit QOLADI — natija noma'lum.
 */
export type CourierAction = "sell" | "cancel" | "partly-sell";

/**
 * Gateway bu amallarni 60 s kutadi (`PROOF_OPERATION_TIMEOUT_MS`), brauzer 5 s ko'proq — sekin liniyada server
 * javobi yo'lda kesilmasin (ilgari 20 s edi).
 */
export const COURIER_ACTION_TIMEOUT_MS = 65_000;

/** Backend saqlangan natijani shuncha vaqt ushlaydi (rollback bilan bir xil). */
const KEY_TTL_MS = 10 * 60_000;

const store = createIdempotencyKeyStore<CourierAction>(KEY_TTL_MS);

export const takeCourierActionKey = (orderId: string | number, action: CourierAction, now = Date.now()) =>
  store.take(orderId, action, now);

export const settleCourierActionKey = (orderId: string | number, action: CourierAction) =>
  store.settle(orderId, action);

/** Testlar uchun: barcha kalitlarni tozalash. */
export const resetCourierActionKeys = () => store.reset();

/** Natija noma'lum bo'lib qolgan xatolar — kalit saqlanadi. */
const KEEP_KEY_STATUSES = new Set([408, 409, 429]);

/** Xatodan keyin: server aniq rad etgan bo'lsa kalit tashlanadi, natija noma'lum bo'lsa — qoladi. */
export const settleCourierActionKeyAfterError = (orderId: string | number, action: CourierAction, error: unknown) => {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  if (status !== undefined && status >= 400 && status < 500 && !KEEP_KEY_STATUSES.has(status)) {
    settleCourierActionKey(orderId, action);
  }
};

/**
 * Sotish/bekor qilish so'roviga qo'shimcha sarlavhalar. Ommaviy yopish (`/courier-bulk`)
 * `X-Request-Source: courier-bulk` va o'z `Idempotency-Key`ini yuboradi — backend amalni audit jurnalida ommaviy
 * amal deb yozadi (`activity_logs.metadata.request_source`, j9KFyqlS).
 */
export type OrderActionHeaders = Readonly<Record<string, string>>;

const hasCallerKey = (headers?: OrderActionHeaders) =>
  Boolean(headers && Object.keys(headers).some((name) => name.toLowerCase() === "idempotency-key"));

/**
 * Kuryer amali so'rovining sozlamasi. Chaqiruvchi o'z kalitini bersa (kunni yakunlash — `courier-bulk`), u
 * o'zgartirilmaydi va ombordan kalit olinmaydi. `ownsKey` — omborning kaliti ishlatildimi (muvaffaqiyat/xatoda
 * faqat shunda tashlanadi).
 */
export const courierActionRequest = (orderId: string | number, action: CourierAction, headers?: OrderActionHeaders) => {
  const ownsKey = !hasCallerKey(headers);
  return {
    ownsKey,
    config: {
      headers: {
        ...(ownsKey ? { "Idempotency-Key": takeCourierActionKey(orderId, action) } : {}),
        ...headers,
      },
      timeout: COURIER_ACTION_TIMEOUT_MS,
      retryIdempotent: true,
      silentNetworkError: true,
    },
  };
};
