/**
 * Brauzer sahifani tarjima qilyaptimi. Chrome (kompyuter va Android) tarjima boshlanganda `<html>` ga
 * `translated-ltr` / `translated-rtl` klassini qo'yadi, «Asl nusxani ko'rsatish»da olib tashlaydi.
 * Boshqa brauzerlar (Safari, Edge) bu belgini qo'ymaydi — ularda taklif chiqmaydi, himoya baribir ishlaydi
 * (`browserTranslateGuard.ts`).
 */
const TRANSLATED_CLASS = /\btranslated-(?:ltr|rtl)\b/;

export const isPageTranslated = (): boolean =>
  typeof document !== "undefined" && TRANSLATED_CLASS.test(document.documentElement.className);

/** `<html>` klassi o'zgarganda chaqiradi (tarjima yoqildi / o'chdi). Qaytgan funksiya kuzatuvni to'xtatadi. */
export const subscribePageTranslation = (onChange: () => void): (() => void) => {
  if (typeof MutationObserver === "undefined" || typeof document === "undefined") return () => undefined;
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
};
