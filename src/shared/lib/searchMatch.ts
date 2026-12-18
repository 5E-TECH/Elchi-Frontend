/**
 * QIDIRUV MOSLIGINI AJRATIB KO'RSATISH (ega 2026-12-19: «topgan narsasini belgilab tursin highlight qilib, shunda
 * foydalanuvchi biladi nima uchun searchda buni chiqarib berayotganimizni»).
 *
 * Backend qidiruvi (GET /orders `search`, BE #1001) raqamni FORMATDAN QAT'I NAZAR solishtiradi: «907771104»,
 * «+998 90 777 11 04», «77-11-04» — saqlangan telefonning faqat raqamlari ichidan. Ko'rinadigan matn esa formatlangan
 * («+998 90 777 11 04») — oddiy satr qidiruvi undan «71104» ni topmaydi. Shuning uchun ikki yo'l:
 *   1) matn qismi — katta-kichik harf farqsiz (ism, «EL-100653»);
 *   2) raqam kaliti — qidiruv telefonga / buyurtma raqamiga o'xshasa, matnning RAQAMLARI ichidan izlanadi va topilgan
 *      raqamlar oralig'i (ichidagi bo'sh joy / chiziqcha bilan) belgilanadi.
 */

export type MatchRange = { start: number; end: number };
export type HighlightPart = { text: string; match: boolean };

/** Telefonga o'xshash matn (backend `PHONE_SEARCH_TEXT` bilan bir xil): raqam, `+`, bo'sh joy, qavs, tire. */
const PHONE_LIKE = /^[\d\s+()-]+$/;
/** Ko'rinadigan buyurtma raqami («EL-100653», «#EL-100653», «№ el 100653») — backend `EL_ORDER_NUMBER_SEARCH`. */
const EL_NUMBER = /^[#№]?\s*EL[-\s]?(\d{1,18})$/iu;

/** Raqamni belgilash uchun eng kam raqam (bitta raqam hamma joyda uchraydi — shovqin). */
const MIN_HIGHLIGHT_DIGITS = 2;
/** Qaysi telefon mos kelganini aniqlash uchun eng kam raqam (backend qisman qidiruvi — 4+). */
export const PHONE_MATCH_MIN_DIGITS = 4;

/**
 * Qidiruvning raqam kalitlari: kiritilgan raqamlar va (to'liq O'zbekiston raqami bo'lsa) milliy 9 raqam.
 * «+998907771104» → ["998907771104", "907771104"]; «0907771104» → ["0907771104", "907771104"]; «EL-100653» → ["100653"].
 * Telefon / raqam emas (harf bor) — [].
 */
export const searchDigitKeys = (query: string): string[] => {
  const text = query.trim();
  const el = EL_NUMBER.exec(text);
  if (el) return [el[1]];
  if (!PHONE_LIKE.test(text)) return [];
  const digits = text.replace(/\D/g, "");
  if (!digits) return [];
  let national: string | null = null;
  if (digits.length === 12 && digits.startsWith("998")) national = digits.slice(3);
  else if (digits.length === 10 && /^[08]/.test(digits)) national = digits.slice(1);
  return national ? [digits, national] : [digits];
};

/** Qiymat raqamlari qidiruvning raqam kalitlaridan birini (kamida `minDigits` raqam) o'z ichiga oladimi. */
export const digitsContain = (value: unknown, query: string, minDigits = PHONE_MATCH_MIN_DIGITS): boolean => {
  if (typeof value !== "string" && typeof value !== "number") return false;
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return false;
  return searchDigitKeys(query).some((key) => key.length >= minDigits && digits.includes(key));
};

const literalRanges = (text: string, needle: string): MatchRange[] => {
  if (!needle) return [];
  const haystack = text.toLocaleLowerCase();
  const target = needle.toLocaleLowerCase();
  // Kichik harfga o'tkazish uzunlikni o'zgartirsa (kam uchraydigan belgilar) — indekslar mos kelmaydi.
  if (haystack.length !== text.length || target.length !== needle.length) return [];
  const ranges: MatchRange[] = [];
  let from = 0;
  for (;;) {
    const index = haystack.indexOf(target, from);
    if (index === -1) break;
    ranges.push({ start: index, end: index + target.length });
    from = index + target.length;
  }
  return ranges;
};

const digitRanges = (text: string, key: string): MatchRange[] => {
  const positions: number[] = [];
  let digits = "";
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] >= "0" && text[i] <= "9") {
      positions.push(i);
      digits += text[i];
    }
  }
  const ranges: MatchRange[] = [];
  let from = 0;
  for (;;) {
    const index = digits.indexOf(key, from);
    if (index === -1) break;
    ranges.push({ start: positions[index], end: positions[index + key.length - 1] + 1 });
    from = index + key.length;
  }
  return ranges;
};

const mergeRanges = (ranges: MatchRange[]): MatchRange[] => {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: MatchRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
};

/** `text` ichida `query` ga mos qismlar (birlashtirilgan, tartiblangan). */
export const findMatchRanges = (text: string, query: string): MatchRange[] => {
  const needle = query.trim();
  if (!text || !needle) return [];
  const ranges = [...literalRanges(text, needle)];
  const el = EL_NUMBER.exec(needle);
  if (el) ranges.push(...literalRanges(text, `EL-${el[1]}`));
  // Eng uzun kalit birinchi (to'liq «998…» topilsa — «+998» ham belgilanadi), qisqasi — zaxira.
  const keys = searchDigitKeys(needle).filter((key) => key.length >= MIN_HIGHLIGHT_DIGITS);
  for (const key of keys) {
    const found = digitRanges(text, key);
    if (found.length) {
      ranges.push(...found);
      break;
    }
  }
  return mergeRanges(ranges);
};

/** Matnni mos va mos bo'lmagan bo'laklarga ajratadi (ajratib ko'rsatish uchun). */
export const splitByMatches = (text: string, query: string): HighlightPart[] => {
  const ranges = findMatchRanges(text, query);
  if (!ranges.length) return text ? [{ text, match: false }] : [];
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const { start, end } of ranges) {
    if (start > cursor) parts.push({ text: text.slice(cursor, start), match: false });
    parts.push({ text: text.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false });
  return parts;
};
