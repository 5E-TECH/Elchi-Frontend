import i18n from "../i18n";

/**
 * Bitta bo'limning o'zbekcha matnlari (`vite.config.ts` → `elchi-uz-sections` har modulga o'zi ishlatadigan bo'limlarni
 * import qilib qo'shadi): matn sahifa kodi bilan BIRGA keladi va undan oldin ro'yxatga tushadi — modul darajasidagi
 * `i18n.t("ns:…")` (yup sxemalari) ham tayyor matnni oladi.
 */
export const registerSection = (namespace: string, texts: object) => {
  i18n.addResourceBundle("uz", namespace, texts, false, false, { silent: true, skipCopy: true });
};
