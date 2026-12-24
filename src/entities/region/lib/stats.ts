import {
  CURRENCY_LABEL,
  formatCompactMoneyLocalized,
  resolveMoneyLanguage,
} from "../../../shared/lib/formatMoney";

/**
 * Hudud statistikasi uchun kichik hisob-kitoblar (`/regions`, `RegionDetailDialog`, dashboard).
 * Backend `stats/all` qatorida `successRate` YO'Q, `stats/:id` esa foizni butun songa yaxlitlaydi — shuning uchun
 * foiz shu yerda aniq hisoblanadi.
 *
 * (2026-12-24, ega «Davrda nima bo'ldi») Bosh sahifa bilan BITTA ta'rif: qabul (`totalOrders`) — davrda
 * yaratilganlar; sotilgan va bekor — davrda SODIR BO'LGANLAR (oldin qabul qilinganlari ham); «Jarayonda» — davrda
 * qabul qilinib hali yakunlanmaganlar (backend `pendingOrders`). Shuning uchun `jami − sotilgan − bekor` ayirmasi
 * va `sotilgan ÷ jami` foizi ma'nosiz (turli to'plamlar).
 */

const finite = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Ulush foizda (0..100): `part / total`; `total ≤ 0` → 0. */
export const shareOf = (part: number, total: number): number =>
  total > 0 ? (finite(part) / total) * 100 : 0;

/**
 * Muvaffaqiyat: sotilgan ÷ (sotilgan + bekor), 0..100, aniq. Davrda yakunlangan buyurtma bo'lmasa — 0.
 * (Ilgari `sotilgan ÷ qabul qilingan` edi — `successRateOf`; ega 2026-12-24 qarori bilan almashtirildi.)
 */
export const resolvedSuccessRate = (sold: number, cancelled: number): number => {
  const done = Math.max(0, finite(sold));
  return Math.min(100, Math.max(0, shareOf(done, done + Math.max(0, finite(cancelled)))));
};

/**
 * Jarayonda: backend bergan son (0 ham — haqiqiy son), bermagan bo'lsa (eski backend) `jami − sotilgan − bekor`
 * (manfiy bo'lmaydi).
 */
export const pendingOf = (
  total: number,
  delivered: number,
  cancelled: number,
  pending?: number | null,
): number => {
  if (pending !== null && pending !== undefined && Number.isFinite(Number(pending))) {
    return Math.max(0, Number(pending));
  }
  return Math.max(0, finite(total) - finite(delivered) - finite(cancelled));
};

/**
 * Ixcham pul StatCard uchun ikki bo'lakka: `48 600 000` → `{ value: "48,6", unit: "mln so'm" }`
 * (maket `.el-kpi-value` + `.el-kpi-unit`); en — `{ value: "48.6M", unit: "UZS" }`.
 */
export const splitCompactMoney = (
  amount: number,
  language?: string | null,
): { value: string; unit: string } => {
  const lang = resolveMoneyLanguage(language);
  const currency = CURRENCY_LABEL[lang];
  const compact = formatCompactMoneyLocalized(amount, { language: lang, withCurrency: false });
  if (lang === "en") return { value: compact, unit: currency };
  const space = compact.lastIndexOf(" ");
  const suffix = space > 0 ? compact.slice(space + 1) : "";
  if (suffix && /^[^\d−]/.test(suffix)) {
    return { value: compact.slice(0, space), unit: `${suffix} ${currency}` };
  }
  return { value: compact, unit: currency };
};

/**
 * Viloyat nomining qisqa ko'rinishi (xarita yorlig'i, reyting): «Toshkent shahri» → «Toshkent sh.»,
 * «Toshkent viloyati» → «Toshkent vil.», «Samarqand viloyati» → «Samarqand»,
 * «Qoraqalpog'iston Respublikasi» → «Qoraqalpog'iston». Boshqa matn o'zgarmaydi.
 */
export const shortRegionName = (name: string): string => {
  const trimmed = name.replace(/\s+/g, " ").trim();
  const lower = trimmed.toLocaleLowerCase();
  if (/^toshkent sh(ahri|ahar|\.)?$/.test(lower)) return "Toshkent sh.";
  if (/^toshkent (viloyati|vil\.?)$/.test(lower)) return "Toshkent vil.";
  return trimmed.replace(/\s+(viloyati|respublikasi)$/i, "") || trimmed;
};

/**
 * LG-1: logistga biriktirilgan viloyatlar (`logistId === me`). Backend `stats/all` logistga hozircha 14 viloyatning
 * hammasini qaytaradi (cheklov — backend iOnGbEqi); shu vaqtgacha doira klientda. Logist aniqlanmasa — bo'sh.
 */
export const regionsOfLogist = <T extends { logistId?: string | null }>(
  regions: readonly T[],
  logistId: string | number | null | undefined,
): T[] => {
  const me = logistId == null ? "" : String(logistId).trim();
  if (!me) return [];
  return regions.filter((region) => region.logistId != null && String(region.logistId) === me);
};
