import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  UNSAFE_NavigationContext as NavigationContext,
  useLocation,
  useNavigate,
  useNavigationType,
  type Location,
} from "react-router-dom";

/**
 * RO'YXAT HOLATI URL'DA (ega 2026-12-19: «filter toki pagination ishlatib topgan narsamni ichiga kirib keyin orqaga
 * qaytsam yana hamma narsa tozalanib 1-pagedan boshlanayapti»).
 *
 * Filtr, qidiruv, tab, saralash va sahifa raqami `useState` da emas, manzilda turadi — «Orqaga» (brauzer, sahifadagi
 * «← …», o'rnatilgan ilovadagi tugma) ro'yxatni avvalgi holida ochadi. `useState` o'rniga:
 *
 *   const [status, setStatus] = useUrlState("status", "", { allowed: ["ACTIVE", "PAUSED"] });
 *   const [onlyUnset, setOnlyUnset] = useUrlFlag("unset");
 *   const [sort, setSort] = useUrlSort("sort", DEFAULT_SORT, ["date", "amount"]);
 *   const [range, setRange] = useUrlDateRange(last7Days);
 *   const search = useUrlSearch({ resets: ["page"] });
 *   const { page, limit, setPage, setLimit } = usePagination({ … });
 *
 * Qoidalar:
 *  - yozish har doim `replace` — har filtr yoki harf tarixga yangi yozuv qo'shmaydi; sukut qiymat URL'da turmaydi;
 *  - bitta hodisada bir nechta o'rnatuvchi chaqirilsa (`setStatus(x); setPage(1)`) hammasi saqlanadi: har yozuv
 *    router'ning JORIY manzilidan boshlaydi (`setSearchParams(prev => …)` da `prev` — oxirgi chizilgan manzil, shuning
 *    uchun ikkinchi chaqiruv birinchisini o'chirardi);
 *  - `location.state` saqlanadi (`setSearchParams` uni tashlab yuborardi);
 *  - sahifadan chiqib ketilgan bo'lsa (yangi sahifa kodi yuklanmoqda, eskisi hali ekranda) yozuv bekor — kechikkan
 *    qidiruv foydalanuvchini orqaga tortmaydi;
 *  - bitta sahifada ikki ro'yxat bo'lsa kalitlar har xil (`stock_page`, `history_page`);
 *  - forma qiymatlari (summa, telefon, izoh) va oynalar ichidagi ro'yxatlar URL'ga yozilmaydi.
 */

/** Joriy parametrlarni o'zgartiradi (yoki yangisini qaytaradi). */
export type UrlUpdate = (params: URLSearchParams) => URLSearchParams | void;

/** Router'ning joriy manzili: `BrowserRouter` / `MemoryRouter` da navigator — tarix obyekti, unda `location` bor. */
const readLiveLocation = (navigator: unknown, rendered: Location): Location =>
  (navigator as { location?: Location }).location ?? rendered;

/** Manzil parametrlarini yozuvchi (barqaror funksiya). O'zgarish bo'lmasa navigatsiya ham yo'q. */
export const useUrlWriter = () => {
  const { navigator } = useContext(NavigationContext);
  const location = useLocation();
  const navigate = useNavigate();
  const latest = useRef({ location, navigate });
  useLayoutEffect(() => {
    latest.current = { location, navigate };
  }, [location, navigate]);

  return useCallback(
    (update: UrlUpdate) => {
      const rendered = latest.current.location;
      const live = readLiveLocation(navigator, rendered);
      if (live.pathname !== rendered.pathname) return;
      const params = new URLSearchParams(live.search);
      const before = params.toString();
      const after = (update(params) ?? params).toString();
      if (after === before) return;
      void latest.current.navigate(
        { search: after ? `?${after}` : "", hash: live.hash },
        { replace: true, state: live.state },
      );
    },
    [navigator],
  );
};

const useUrlValue = (key: string) => new URLSearchParams(useLocation().search).get(key);

export type UrlStateOptions<T extends string> = {
  /** Ruxsat etilgan qiymatlar; URL'dagi boshqasi e'tiborsiz — sukut qiymat. */
  allowed?: readonly T[];
  /** Erkin qiymat tekshiruvi (sana, id). */
  valid?: (raw: string) => boolean;
  /** Qiymat almashganda o'chiriladigan kalitlar — odatda sahifa raqami. */
  resets?: readonly string[];
};

/** Satr qiymat (filtr, tab, sana) — `useState` kabi. `allowed` siz — oddiy satr. */
export function useUrlState(
  key: string,
  fallback: string,
  options?: Omit<UrlStateOptions<string>, "allowed">,
): [string, (next: string) => void];
export function useUrlState<T extends string>(
  key: string,
  fallback: T,
  options: UrlStateOptions<T>,
): [T, (next: T) => void];
export function useUrlState<T extends string>(
  key: string,
  fallback: T,
  { allowed, valid, resets }: UrlStateOptions<T> = {},
): [T, (next: T) => void] {
  const raw = useUrlValue(key) as T | null;
  const usable = raw !== null && (!allowed || allowed.includes(raw)) && (!valid || valid(raw));
  const value = usable ? raw : fallback;
  const writeUrl = useUrlWriter();
  const options = useRef({ fallback, resets });
  useLayoutEffect(() => {
    options.current = { fallback, resets };
  });
  const setValue = useCallback(
    (next: T) =>
      writeUrl((params) => {
        const previous = params.get(key) ?? options.current.fallback;
        // Sukut — kalitsiz; bo'sh qiymat sukut bo'lmasa (`?status=` — «Barchasi») ochiq yoziladi.
        if (next === options.current.fallback) params.delete(key);
        else params.set(key, next);
        if (previous !== next) options.current.resets?.forEach((name) => params.delete(name));
      }),
    [key, writeUrl],
  );
  return [value, setValue];
}

const FLAG_VALUES = ["1"] as const;

/** Ha / yo'q belgisi (`?unset=1`); sukut — yo'q. */
export const useUrlFlag = (key: string, options: { resets?: readonly string[] } = {}): [boolean, (next: boolean) => void] => {
  const [value, setValue] = useUrlState<"" | "1">(key, "", { allowed: FLAG_VALUES, resets: options.resets });
  return [value === "1", useCallback((next: boolean) => setValue(next ? "1" : ""), [setValue])];
};

/** `DataTable` saralashi bilan bir xil shakl (`shared/ui` ga bog'lanmaslik uchun o'zida). */
export type UrlSort<K extends string = string> = { key: K; direction: "asc" | "desc" };

/** URL'da «saralashsiz» — sukut saralash bor ro'yxatda foydalanuvchi uni olib tashlagan. */
const SORT_OFF = "none";
const formatSort = (sort: UrlSort | null) => (sort ? `${sort.key}.${sort.direction}` : SORT_OFF);

/** Saralash (`?sort=amount.desc`). Noma'lum ustun yoki yo'nalish — sukut saralash. */
export const useUrlSort = <K extends string>(
  key: string,
  fallback: UrlSort<K> | null,
  columns: readonly K[],
  options: { resets?: readonly string[] } = {},
): [UrlSort<K> | null, (next: UrlSort | null) => void] => {
  const fallbackText = formatSort(fallback);
  const valid = (raw: string) => {
    if (raw === SORT_OFF) return true;
    const dot = raw.lastIndexOf(".");
    return (columns as readonly string[]).includes(raw.slice(0, dot)) && ["asc", "desc"].includes(raw.slice(dot + 1));
  };
  const [text, setText] = useUrlState(key, fallbackText, { valid, resets: options.resets });
  const sort = useMemo<UrlSort<K> | null>(() => {
    if (text === SORT_OFF) return null;
    const dot = text.lastIndexOf(".");
    return { key: text.slice(0, dot) as K, direction: text.slice(dot + 1) === "asc" ? "asc" : "desc" };
  }, [text]);
  return [sort, useCallback((next: UrlSort | null) => setText(formatSort(next)), [setText])];
};

/** Sana oralig'i: `YYYY-MM-DD` yoki `""` (chegarasiz). */
export type UrlDateRange = { from: string; to: string };
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (raw: string) => ISO_DAY.test(raw) && !Number.isNaN(Date.parse(raw));
const NO_RANGE: UrlDateRange = { from: "", to: "" };

/**
 * Davr (`?from=2026-12-01&to=2026-12-19`). Sukut davr (masalan «oxirgi 7 kun») URL'da turmaydi — ertaga ham o'zi
 * yangilanadi; sukut bor joyda «Barchasi» (`?from=`) ochiq yoziladi. Buzuq sana — sukut.
 */
export const useUrlDateRange = (
  fallback: UrlDateRange = NO_RANGE,
  { from: fromKey = "from", to: toKey = "to", resets }: { from?: string; to?: string; resets?: readonly string[] } = {},
): [UrlDateRange, (next: UrlDateRange) => void] => {
  const rawFrom = useUrlValue(fromKey);
  const rawTo = useUrlValue(toKey);
  const usable = (rawFrom !== null || rawTo !== null) && [rawFrom, rawTo].every((raw) => !raw || isDay(raw));
  const from = usable ? (rawFrom ?? "") : fallback.from;
  const to = usable ? (rawTo ?? "") : fallback.to;
  const range = useMemo(() => ({ from, to }), [from, to]);
  const writeUrl = useUrlWriter();
  const latest = useRef({ range, fallback, resets });
  useLayoutEffect(() => {
    latest.current = { range, fallback, resets };
  });
  const setRange = useCallback(
    (next: UrlDateRange) =>
      writeUrl((params) => {
        const { range: shown, fallback: initial, resets: cleared } = latest.current;
        params.delete(fromKey);
        params.delete(toKey);
        if (next.from !== initial.from || next.to !== initial.to) {
          if (next.from || !next.to) params.set(fromKey, next.from);
          if (next.to) params.set(toKey, next.to);
        }
        if (next.from !== shown.from || next.to !== shown.to) cleared?.forEach((name) => params.delete(name));
      }),
    [fromKey, toKey, writeUrl],
  );
  return [range, setRange];
};

/**
 * Filtr yoki saralash O'ZGARGANDA bajariladigan ish (odatda 1-sahifaga qaytarish). Sahifa ochilganda va «Orqaga» /
 * «Oldinga» da ishlamaydi: u yerda URL'dagi sahifa raqami aynan shu filtrga tegishli — 1 ga qaytarilmaydi.
 */
export const useFilterChangeEffect = (filtersKey: string, onChange: () => void) => {
  const navigationType = useNavigationType();
  const previousKey = useRef(filtersKey);
  useEffect(() => {
    if (previousKey.current === filtersKey) return;
    previousKey.current = filtersKey;
    if (navigationType !== "POP") onChange();
  }, [filtersKey, navigationType, onChange]);
};

const trimText = (text: string) => text.trim();

/** Yozish to'xtagach URL'ga (va server so'roviga) o'tish. */
export const URL_SEARCH_DELAY_MS = 400;

export type UrlSearch = {
  /** Maydondagi matn — darhol yangilanadi (mijozda filtrlaydigan ro'yxat shundan filtrlaydi). */
  text: string;
  /** URL'dagi (so'rovga ketadigan) qiymat. */
  value: string;
  /** Yozish: maydon darhol, URL — kechikib. */
  setText: (next: string) => void;
  /** Darhol yozish (Enter, «Tozalash»). */
  commit: (next: string) => void;
};

/**
 * Qidiruv maydoni. Maydon mahalliy matnga bog'langan (router yangilanishi kursorni sakratmaydi), URL kechikib va
 * `replace` bilan yangilanadi. URL tashqaridan o'zgarsa («Orqaga», «Filtrlarni tozalash») maydon unga ergashadi;
 * o'zimiz yozgan qiymat kechikib qaytsa — shu orada yozilgan harflar o'chmaydi.
 */
export const useUrlSearch = ({
  param = "search",
  resets,
  delay = URL_SEARCH_DELAY_MS,
  normalize = trimText,
}: {
  param?: string;
  resets?: readonly string[];
  delay?: number;
  /** Matn → URL'dagi qiymat («№53» → «53»); sukut — chetdagi bo'shliqlarsiz. Barqaror funksiya. */
  normalize?: (text: string) => string;
} = {}): UrlSearch => {
  const [value, setValue] = useUrlState(param, "", { resets });
  const [text, setLocalText] = useState(value);
  const [seen, setSeen] = useState(value);
  const [written, setWritten] = useState(value);
  const [externalChanges, setExternalChanges] = useState(0);
  if (seen !== value) {
    setSeen(value);
    if (written !== value) {
      setWritten(value);
      setLocalText(value);
      setExternalChanges((count) => count + 1);
    }
  }

  const timer = useRef<number | undefined>(undefined);
  // Sahifa yopildi yoki URL tashqaridan o'zgardi — kutilayotgan eski yozuv yangi holatni bosib ketmasin.
  useEffect(() => () => window.clearTimeout(timer.current), [externalChanges]);

  const flush = useCallback(
    (next: string) => {
      window.clearTimeout(timer.current);
      const normalized = normalize(next);
      setWritten(normalized);
      setValue(normalized);
    },
    [normalize, setValue],
  );
  const setText = useCallback(
    (next: string) => {
      setLocalText(next);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => flush(next), delay);
    },
    [delay, flush],
  );
  const commit = useCallback(
    (next: string) => {
      setLocalText(next);
      flush(next);
    },
    [flush],
  );
  return { text, value, setText, commit };
};
