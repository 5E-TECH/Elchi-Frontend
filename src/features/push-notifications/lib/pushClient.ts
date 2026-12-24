import { api } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";
import { authClient } from "../../../auth/authService";
import { onServiceWorkerFailure, serviceWorkerFailure } from "./swRegistration";

/**
 * Web Push — brauzer bilan ishlash (davC9QOX).
 *
 * ⚠️ iOS Safari TABIDA PushManager umuman yo'q: iOS'da push faqat bosh ekranga
 * o'rnatilgan PWA ichida ishlaydi (18WkrRCE kartasi). Bu yerda shunchaki
 * "qo'llab-quvvatlanmaydi" deb qaytadi.
 */

export type PushPlatform = "android" | "ios" | "desktop";

/** Logout'dagi DELETE — `BEFORE_LOGOUT_TIMEOUT_MS` (4 s) ichida tugashi uchun. */
export const LOGOUT_DELETE_TIMEOUT_MS = 3_500;

export const isPushSupported = (): boolean =>
  typeof window !== "undefined" &&
  window.isSecureContext !== false &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

export const detectPlatform = (userAgent = navigator.userAgent): PushPlatform => {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  // iPadOS 13+ o'zini Mac deb tanishtiradi — sensorli ekran bilan ajratamiz.
  if (/macintosh/i.test(userAgent) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1) {
    return "ios";
  }
  return "desktop";
};

export const isStandalone = (): boolean =>
  (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** VAPID public kalit (base64url) → `applicationServerKey`. */
export const urlBase64ToUint8Array = (base64Url: string): Uint8Array<ArrayBuffer> => {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
};

/** SW birinchi marta o'rnatilishini shuncha kutamiz (sekin internetda `sw.js` ham sekin keladi). */
export const SW_READY_TIMEOUT_MS = 20_000;

/**
 * ISHLAYOTGAN SW — obuna faqat shunda ochiladi. Ilova birinchi ochilganda `register()` hali tugamagan bo'ladi:
 * ilgari shu payt «SW yo'q» deyilardi va obuna keyingi ochilishgacha qolardi. Endi faollashuvi kutiladi.
 *
 * `null` — bu yerda SW umuman yo'q: dev rejim (u faqat PROD da ro'yxatdan o'tadi) yoki shu ochilishda
 * ro'yxatdan o'tish YIQILDI (brauzer SW'ni qo'llamaydi / taqiqlagan, `lib/swRegistration.ts`) — 20 s kutilmaydi,
 * holat «Bu brauzerda mavjud emas». PROD da SW o'rnatilyapti, lekin vaqtida tayyor bo'lmasa — xato: bu
 * «brauzer qo'llamaydi» emas, qayta urinsa bo'ladi.
 */
export const getReadyRegistration = async (): Promise<ServiceWorkerRegistration | null> => {
  if (!isPushSupported()) return null;
  const current = await navigator.serviceWorker.getRegistration("/");
  // Oldingi ochilishdan qolgan ishlayotgan SW — yangilanish yiqilgan bo'lsa ham push u bilan ishlaydi.
  if (current?.active) return current;
  if (!current && (!import.meta.env.PROD || serviceWorkerFailure())) return null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopListening = () => {};
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("service-worker-not-ready")), SW_READY_TIMEOUT_MS);
  });
  // Kutish paytida ro'yxatdan o'tish yiqilsa — shu zahoti `null` (20 s emas).
  const failed = new Promise<null>((resolve) => {
    stopListening = onServiceWorkerFailure(() => resolve(null));
  });
  return Promise.race([navigator.serviceWorker.ready, timeout, failed]).finally(() => {
    clearTimeout(timer);
    stopListening();
  });
};

/** Qurilmadagi obuna. SW kutilmaydi — chiqish (logout) shu yerdan o'tadi va kechikmasligi kerak. */
export const getCurrentSubscription = async (): Promise<PushSubscription | null> => {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration ? registration.pushManager.getSubscription() : null;
};

export interface PushPublicKey {
  enabled: boolean;
  public_key: string | null;
}

export const fetchPushPublicKey = async (): Promise<PushPublicKey> => {
  const response = await api.get(API_ENDPOINTS.NOTIFICATIONS.PUSH_PUBLIC_KEY);
  const data = (response.data?.data ?? response.data ?? {}) as Partial<PushPublicKey>;
  return { enabled: Boolean(data.enabled && data.public_key), public_key: data.public_key ?? null };
};

/** Brauzer obunasini serverga yuboradi (server tomonda endpoint bo'yicha idempotent). */
export const saveSubscription = async (subscription: PushSubscription) => {
  const json = subscription.toJSON();
  await api.post(API_ENDPOINTS.NOTIFICATIONS.PUSH_SUBSCRIBE, {
    endpoint: subscription.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
    user_agent: navigator.userAgent.slice(0, 1024),
    platform: detectPlatform(),
    is_standalone: isStandalone(),
  });
};

/**
 * Obuna shu VAPID kalit bilan ochilganmi. Kalit almashtirilsa (yoki obuna boshqa muhitdan qolgan bo'lsa) brauzer
 * obunasi tirik ko'rinadi, lekin push xizmati serverni rad etadi va xabar hech qachon kelmaydi. Brauzer kalitni
 * bermasa (`options` yo'q) — obunaga tegilmaydi.
 */
const isSubscribedWith = (subscription: PushSubscription, key: Uint8Array): boolean => {
  const used = subscription.options?.applicationServerKey;
  if (!used) return true;
  const bytes = new Uint8Array(used);
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
};

/** Serverdan (404 — allaqachon yo'q) va brauzerdan o'chiradi. `false` — ikkalasi ham bo'lmadi, xabar kelaverishi mumkin. */
const removeSubscription = async (subscription: PushSubscription): Promise<boolean> => {
  const server = await api
    .delete(API_ENDPOINTS.NOTIFICATIONS.PUSH_SUBSCRIBE, { data: { endpoint: subscription.endpoint } })
    .then(() => true)
    .catch(() => false);
  const browser = await subscription.unsubscribe().catch(() => false);
  return server || browser;
};

/**
 * Qurilmani obuna qiladi (`userVisibleOnly: true` majburiy — busiz Chrome rad etadi). Shu kalitdagi obuna bor bo'lsa
 * o'shani qaytaradi; boshqa kalitdagisi o'chirilib, yangisi ochiladi (brauzer ikkinchi kalitni shunday qabul qiladi).
 */
export const subscribeDevice = async (publicKey: string): Promise<PushSubscription> => {
  const registration = await getReadyRegistration();
  if (!registration) throw new Error("service-worker-missing");
  const applicationServerKey = urlBase64ToUint8Array(publicKey);
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    if (isSubscribedWith(existing, applicationServerKey)) return existing;
    await removeSubscription(existing);
  }
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
};

/** Qurilma obunasini o'chiradi; serverdan ham, brauzerdan ham o'chmasa — xato. */
export const unsubscribeDevice = async () => {
  const subscription = await getCurrentSubscription();
  if (subscription && !(await removeSubscription(subscription))) throw new Error("push-unsubscribe-failed");
};

/**
 * LOGOUT'dan OLDIN chaqiriladi (authService.registerBeforeLogout): token hali
 * tirik. `authClient` — 401 interceptori yo'q, ya'ni rad javobi qayta logout
 * siklini boshlamaydi. Umumiy qurilmada keyingi odam avvalgisining
 * xabarlarini olmasin.
 */
export const unsubscribePushOnLogout = async (accessToken: string | null) => {
  const subscription = await getCurrentSubscription().catch(() => null);
  if (!subscription) return;
  const { endpoint } = subscription;
  /**
   * ⚠️ PARALLEL, ketma-ket EMAS. Ilgari qurilmadagi obuna faqat server
   * DELETE tugagach o'chirilardi: tarmoq sekin bo'lsa logout'ning umumiy
   * chegarasi (`BEFORE_LOGOUT_TIMEOUT_MS`) undan oldin tugab, obuna
   * qurilmada QOLARDI — umumiy telefonda keyingi odam avvalgisining
   * xabarlarini olardi. DELETE'ga faqat endpoint satri kerak, shuning uchun
   * mahalliy bekor qilish kutib turmaydi; DELETE'ning o'z timeouti esa
   * logout chegarasidan qisqa.
   */
  await Promise.all([
    subscription.unsubscribe().catch(() => false),
    accessToken
      ? authClient
          .delete(API_ENDPOINTS.NOTIFICATIONS.PUSH_SUBSCRIBE, {
            data: { endpoint },
            headers: { Authorization: `Bearer ${accessToken}` },
            timeout: LOGOUT_DELETE_TIMEOUT_MS,
          })
          .catch(() => undefined)
      : Promise.resolve(),
  ]);
};
