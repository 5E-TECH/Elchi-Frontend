import type { Language } from "../../../entities/settings";

/**
 * Brauzer tarjimasi aniqlanganda qaysi ilova tilini taklif qilish (ega qarori 2026-12-16: «Ha, taklif qilsin»).
 * Chrome sahifani brauzer tiliga tarjima qiladi — `navigator.languages` dan ilova biladigan (uz/ru/en) birinchi
 * til (joriy tildan boshqa bo'lsa). Mos til yo'q bo'lsa (masalan faqat qozoqcha) — taklif yo'q, faqat himoya ishlaydi.
 */
const APP_LANGUAGES: readonly Language[] = ["uz", "ru", "en"];

export const pickOfferLanguage = (
  browserLanguages: readonly string[],
  currentLanguage: string,
): Language | null => {
  for (const tag of browserLanguages) {
    const language = tag.toLowerCase().split("-")[0] as Language;
    // Birinchi mos til — Chrome tarjima qiladigan til (brauzer tili). U joriy til bo'lsa, taklif qiladigan narsa yo'q.
    if (APP_LANGUAGES.includes(language)) return language === currentLanguage ? null : language;
  }
  return null;
};

/** «Hozir emas» — shu qurilmada 7 kun qayta so'ralmaydi. */
export const OFFER_DISMISS_MS = 7 * 24 * 60 * 60_000;
const DISMISSED_KEY = "elchi:translate-offer-dismissed-at";

export const isOfferDismissed = (now: number): boolean => {
  try {
    const at = Number(window.localStorage.getItem(DISMISSED_KEY) ?? 0);
    return at > 0 && now - at < OFFER_DISMISS_MS;
  } catch {
    return false;
  }
};

export const dismissOffer = (now: number) => {
  try {
    window.localStorage.setItem(DISMISSED_KEY, String(now));
  } catch {
    // Saqlab bo'lmasa — faqat shu ochilishda yashiriladi.
  }
};
