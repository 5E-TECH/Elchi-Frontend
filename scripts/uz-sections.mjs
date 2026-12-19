/**
 * Kod matnidan ishlatilgan tarjima bo'limlari (i18next nomlar fazosi) — `vite.config.ts` → `elchi-uz-sections` shu
 * ro'yxat bo'yicha har modulga o'zi ishlatadigan o'zbekcha matnlarni import qilib qo'shadi. Kodda ishlatiladigan shakllar:
 *   - `"orders:title"`, `` `orders:status.${key}` `` — kalit oldidagi bo'lim;
 *   - `useTranslation("orders")`, `useTranslation(["orders", "common"])`;
 *   - `{ ns: "orders" }`, `<Trans ns="orders">`, `getFixedT(lng, "orders")`;
 *   - `export const ORDER_STATUS_NS = "status"` — bo'lim nomi konstantada (nomi `_NS` bilan tugaydi).
 * Ortiqcha topilgan bo'lim faqat bir necha KB; topilmay qolgani — ekranda matn o'rniga kalit. Shuning uchun notanish shakl
 * (masalan nomi boshqa joyda hisoblangan bo'lim) `src/test/uzSections.test.ts` ni yiqitadi.
 */
const STRING = /["'`]([A-Za-z]\w*)["'`]/g;
const PATTERNS = [
  /["'`]([A-Za-z]\w*):/g,
  /\bns\s*[:=]\s*\{?\s*["'`]([A-Za-z]\w*)["'`]/g,
  /\bconst\s+\w*_NS\s*=\s*["'`]([A-Za-z]\w*)["'`]/g,
];
const CALLS = [/\buseTranslation\(\s*(\[[^\]]*\]|[^)\s,]+)/g, /\bgetFixedT\(([^)]*)\)/g, /\bns\s*[:=]\s*\{?\s*(\[[^\]]*\])/g];

/** @param {string} code @param {ReadonlySet<string>} known @returns {string[]} */
export const findSections = (code, known) => {
  const found = new Set();
  for (const pattern of PATTERNS) for (const [, name] of code.matchAll(pattern)) if (known.has(name)) found.add(name);
  for (const call of CALLS)
    for (const [, args] of code.matchAll(call))
      for (const [, name] of args.matchAll(STRING)) if (known.has(name)) found.add(name);
  return [...found].sort();
};

/** `useTranslation(...)` ga berilgan, lekin nomi shu matndan bilinmaydigan argumentlar (`_NS` konstantalari ruxsat). */
export const unresolvedSections = (code) =>
  [...code.matchAll(/\buseTranslation\(\s*(\[[^\]]*\]|[^)\s,]+)/g)].flatMap(([, args]) =>
    args
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item && !/^["'`][\w-]+["'`]$/.test(item) && !/^[A-Z][A-Z0-9_]*_(NS|NAMESPACE)$/.test(item)),
  );
