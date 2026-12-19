import axios from "axios";
import i18n from "../../i18n";
import { getBackendErrorMessage } from "./backendError";
import { ProofImageTooHeavyError } from "./compressProofImage";
import { ProofUploadCancelledError, ProofUploadInterruptedError } from "./proofUploadErrors";

/** Isbot yuklanmadi (surat siqilmadi, internet uzildi, to'xtatildi) — nima qilish kerakligi; boshqa xatoda `null`. */
export const getProofErrorMessage = (error: unknown): string | null => {
  if (error instanceof ProofImageTooHeavyError) return i18n.t("common:proofImageTooHeavy");
  if (error instanceof ProofUploadInterruptedError) return i18n.t("common:proofUploadInterrupted");
  if (error instanceof ProofUploadCancelledError) return i18n.t("common:proofUploadCancelled");
  return null;
};

/**
 * Mutatsiya (sotish, bekor qilish, qaytarish, pochtaga yuborish...) rad
 * etilganda foydalanuvchiga ko'rsatiladigan matn (fix3 FE-ORD-02).
 *
 * Ilgari bu amallar faqat `onSuccess` bilan chaqirilardi: backend 400/403
 * qaytarsa spinner to'xtardi, oyna ochiq qolardi va HECH QANDAY sabab
 * ko'rinmasdi (masalan "Uyga yetkaziladigan buyurtmalarda qo'shimcha xarajat
 * yozish mumkin emas").
 *
 * - `null` — javob umuman kelmadi (tarmoq uzildi / vaqt tugadi). Uni
 *   interceptor "Tarmoq xatosi" bildirishnomasi bilan allaqachon ko'rsatgan —
 *   ikkinchi bildirishnoma shovqin.
 * - Idempotent amal (`retryIdempotent`: kuryer sotish / bekor / qisman, 2026-12-07) javobsiz qolsa — «Javob
 *   kelmadi — amal bajarilgan bo'lishi mumkin. Qayta yuborsangiz, ikki marta yozilmaydi.» Bu so'rov global
 *   xabarni ochmaydi (`silentNetworkError`), matn oynaning o'zida chiqadi.
 * - Server javob bergan bo'lsa — backend matni, bo'lmasa `fallback`.
 * - Axios bo'lmagan xato (masalan isbot fayli yuklanmadi) — `fallback`:
 *   ichki inglizcha matn foydalanuvchiga chiqmasin. Istisno — isbot yuklanmadi: aniq sabab
 *   ({@link getProofErrorMessage}).
 */
export const getActionErrorMessage = (error: unknown, fallback: string): string | null => {
  if (!axios.isAxiosError(error)) return getProofErrorMessage(error) ?? fallback;

  if (!error.response) {
    // Foydalanuvchi o'zi bekor qilgan so'rov tarmoq xatosi emas — u uchun
    // global bildirishnoma chiqmaydi, shuning uchun bu yerda ko'rsatiladi.
    if (error.code === "ERR_CANCELED") return fallback;
    return error.config?.retryIdempotent === true ? i18n.t("common:actionOutcomeUnknown") : null;
  }

  return getBackendErrorMessage({ response: error.response }) ?? fallback;
};
