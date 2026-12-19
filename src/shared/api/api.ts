import axios from "axios";
import { BASE_URL } from "../const";
import { setupAuthInterceptors } from "../../auth/setupInterceptors";
import { getLoginEpoch } from "../../auth/loginEpoch";
import { withReadTimeoutRetry } from "./readRetry";
import { withIdempotentActionRetry } from "./actionRetry";
import { configureOutageLog, watchOfflinePeriods, withOutageLog, withOutageTrace } from "./outageLog";
import { API_ENDPOINTS } from "./endpoints";
import tokenStorage from "../../auth/tokenStorage";

/**
 * VAQT CHEGARASI (qJjLP109). Ilgari yo'q edi — server osilib qolsa so'rov
 * brauzer chegarasigacha (~5 daqiqa) kutardi, foydalanuvchi cheksiz skeletonga
 * tikilardi. Vaqt tugasa axios `ECONNABORTED` beradi va interceptor
 * "Tarmoq xatosi" bildirishnomasini chiqaradi.
 */
export const API_TIMEOUT_MS = 20_000;
/** Fayl yuklash va eksport kabi uzoq so'rovlar uchun (per-request override). */
export const LONG_REQUEST_TIMEOUT_MS = 120_000;
/**
 * Tumanni birlashtirish (`POST district/:id/merge`, oNAE3LW9): gateway kutishi 120 s (uch servis bo'ylab
 * ko'chirish + qayta sanash + kompensatsiya), brauzer undan 5 s ko'proq kutadi — server javobi (200 / 409 / 503)
 * yo'lda qolmasin. Vaqt tugasa natija noma'lum («Natija noma'lum» oynasi, qayta yuborilmaydi).
 */
export const MERGE_REQUEST_TIMEOUT_MS = 125_000;
/**
 * Tuman buyurtmalarini xizmat viloyati pochtasiga ko'chirish (`POST district/:id/rehome-open-orders`, PlIPwpQY):
 * gateway 30 s kutadi (buyurtmalarni topish, pochta tanlash, ko'chirish — ketma-ket RPC), brauzer 5 s ko'proq.
 * Sukutdagi 20 s da javob yo'lda qolib, operator «ko'chmadi» deb qayta bosardi.
 */
export const REHOME_REQUEST_TIMEOUT_MS = 35_000;
/**
 * Paket amallari — gateway `BATCH_RPC_TIMEOUT_MS` = 120 s kutadi (logistics har buyurtmani alohida yozadi): masalan,
 * pochtani HQ kuryeriga berish (`POST branches/posts/:id/dispatch-to-courier`, qaytarib bo'lmaydi). Brauzer gatewaydan
 * 5 s ko'proq kutadi — aks holda katta pochtada 20 s da «So'rov vaqti tugadi» chiqib, buyurtmalar baribir kuryerga
 * o'tardi va operator qayta bosardi.
 */
export const BATCH_REQUEST_TIMEOUT_MS = 125_000;

declare module "axios" {
  interface AxiosRequestConfig {
    /**
     * Fon so'rovi (G6F68ti6, 9-band): tarmoq xatosida «Internet aloqasi yo'q» xabari ochilmaydi — faqat holat
     * belgilanadi (`auth/networkError.ts`). Har daqiqada yoki fokusda o'zi so'raladigan so'rovlar uchun, yoki xatosi
     * oynaning o'zida ko'rsatiladigan amal (T6 N2: to'lovni tuzatish tasdig'i — matn ikki marta chiqmasin).
     */
    silentNetworkError?: boolean;
  }
}

export const api = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  timeout: API_TIMEOUT_MS,
  timeoutErrorMessage: "So'rov vaqti tugadi",
  paramsSerializer: {
    // `status=paid&status=sold` ko'rinishidagi query string saqlanadi.
    indexes: null,
  },
});

// O'qish so'rovlari: 60 s + vaqt tugasa 1 jim qayta urinish (`readRetry.ts`); amallar — 20 s, avvalgidek.
// `retryIdempotent` amallar (kuryer sotish/bekor/qisman) javobsizlikda o'sha kalit bilan jim qayta yuboriladi.
// Uzilishlar jurnali (`outageLog.ts`) ikki qavat: ichkarida urinishlar sanaladi, tashqarida yakuni yoziladi.
api.defaults.adapter = withOutageLog(
  withIdempotentActionRetry(
    withReadTimeoutRetry(withOutageTrace(axios.getAdapter(api.defaults.adapter)), {
      defaultTimeout: API_TIMEOUT_MS,
      getLoginEpoch,
    }),
    { getLoginEpoch },
  ),
);

setupAuthInterceptors(api);

configureOutageLog({
  send: (batch) => api.post(API_ENDPOINTS.CLIENT_NETWORK, batch, { silentNetworkError: true }),
  canSend: () => Boolean(tokenStorage.getAccessToken()),
});
watchOfflinePeriods();
