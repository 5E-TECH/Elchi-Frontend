import { useCallback, useLayoutEffect, useSyncExternalStore, type MouseEvent } from "react";
import { createPath, useLocation, useNavigate, useNavigationType, type NavigationType } from "react-router-dom";

/**
 * ILOVA ICHIDAGI YO'L TARIXI (ega 2026-12-19: «orqaga qaytish va oldinga o'tish tugmalarini oldingi va keyingi
 * linklarni eslab qoladigan qilb»).
 *
 * Brauzer sahifaga o'z tarixini ko'rsatmaydi: orqada ilovaning sahifasi bormi, oldinda nimadir bormi va ular qaysi
 * manzillar — bilib bo'lmaydi. Router har yozuvga tartib raqami qo'yadi (`history.state.idx`); shu yerda raqam →
 * to'liq manzil (filtrlari bilan) ro'yxati yuritiladi. Ikki joyda kerak:
 *   - yuqori paneldagi «Orqaga» / «Oldinga» (`useHistoryControls`) — boradigan joy bo'lmasa tugma o'chiq;
 *   - sahifadagi «← Buyurtmalar» (`useReturnTo`) — foydalanuvchi shu ro'yxatdan kelgan bo'lsa yalang'och manzilga
 *     emas, tarixdagi o'sha yozuvga qaytadi: filtr, qidiruv, sahifa raqami va skroll joyi bilan.
 *
 * Ro'yxat `sessionStorage` da (shu oyna uchun): F5 dan keyin ham ishlaydi. Yangi hujjat (manzil qo'lda yozilgan,
 * tashqi havola) yoki kirish sahifasi (`/login`) — ro'yxat boshidan boshlanadi: tugma ilovadan tashqariga yoki
 * chiqib ketilgan sessiya sahifasiga olib bormaydi.
 */

type HistoryEntry = {
  index: number;
  /** `pathname + search + hash`. */
  url: string;
  /** Yon menyu, pastki menyu yoki tezkor tugma bilan ochilgan — yangi ish boshi. */
  fromMenu?: boolean;
};

export type HistoryLog = {
  /** Joriy yozuvning raqami; `null` — hali kuzatilmagan (masalan `MemoryRouter` testlari). */
  index: number | null;
  /** Raqam bo'yicha o'sish tartibida. Orasida bo'shliq bo'lishi mumkin (router chizmay o'tib ketgan yozuv). */
  entries: readonly HistoryEntry[];
};

const STORAGE_KEY = "elchi:navigation-history";
/** Bir oynada eslab qolinadigan yozuvlar — undan eskisiga tugma olib bormaydi. */
const MAX_ENTRIES = 100;
const EMPTY: HistoryLog = { index: null, entries: [] };

/** Menyu havolasining `state` i: «← …» bu yozuvdan narigi ro'yxatga qaytarmaydi. */
export const MENU_NAVIGATION = { fromMenu: true } as const;
const isMenuNavigation = (state: unknown) => (state as { fromMenu?: unknown } | null)?.fromMenu === true;

const trimPath = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname).toLowerCase();
const splitUrl = (url: string) => {
  const [beforeHash] = url.split("#", 1);
  const queryAt = beforeHash.indexOf("?");
  return {
    path: trimPath(queryAt < 0 ? beforeHash : beforeHash.slice(0, queryAt)),
    params: new URLSearchParams(queryAt < 0 ? "" : beforeHash.slice(queryAt)),
  };
};

/** Sessiya chegarasi: kirish sahifasi va Telegram Mini App — ulardan oldingi yozuvlarga qaytilmaydi. */
const isSessionBoundary = (url: string) => {
  const { path } = splitUrl(url);
  return path === "/login" || path === "/tg" || path.startsWith("/tg/");
};

/** Yangi yozuvdan keyingi holat (sof funksiya). */
export const recordEntry = (log: HistoryLog, entry: HistoryEntry, action: `${NavigationType}`): HistoryLog => {
  const restart: HistoryLog = { index: entry.index, entries: [entry] };
  const { index, entries } = log;
  if (index === null || isSessionBoundary(entry.url) || isSessionBoundary(entries.at(-1)?.url ?? "")) return restart;

  const known = entries.find((item) => item.index === entry.index);
  const before = entries.filter((item) => item.index < entry.index);
  const after = entries.filter((item) => item.index > entry.index);

  if (action === "POP") {
    if (known) return known.url === entry.url ? { index: entry.index, entries } : restart;
    // Orasidagi bo'shliq — o'rniga qo'yiladi; ro'yxatdan tashqarisi — noma'lum tarix, boshidan.
    return before.length > 0 && after.length > 0 ? { index: entry.index, entries: [...before, entry, ...after] } : restart;
  }

  const fromMenu = entry.fromMenu || (entry.index <= index && action === "REPLACE" && known?.fromMenu) || undefined;
  const current: HistoryEntry = fromMenu ? { ...entry, fromMenu } : entry;
  // Yangi yozuv (PUSH) oldindagilarni o'chiradi; `replace` — faqat o'zini almashtiradi.
  const next = entry.index > index || action === "PUSH" ? [...before, current] : [...before, current, ...after];
  return { index: entry.index, entries: next.slice(-MAX_ENTRIES) };
};

/**
 * `target` ro'yxatining tarixdagi eng yaqin yozuvi (joriydan orqaga). Yo'li va `target` dagi har bir parametr mos
 * bo'lishi kerak: «← Saytlar» (`?scope=site`) boshqa tabga olib bormaydi. Menyudan boshlangan yozuvda qidiruv to'xtaydi.
 */
export const findReturnEntry = ({ index, entries }: HistoryLog, target: string) => {
  const position = entries.findIndex((entry) => entry.index === index);
  if (index === null || position < 0) return null;
  const wanted = splitUrl(target);
  for (let at = position; at > 0 && !entries[at].fromMenu; at -= 1) {
    const candidate = entries[at - 1];
    const { path, params } = splitUrl(candidate.url);
    if (path === wanted.path && [...wanted.params].every(([key, value]) => params.get(key) === value)) {
      return { delta: candidate.index - index, url: candidate.url };
    }
  }
  return null;
};

export const canStepBack = ({ index, entries }: HistoryLog) =>
  index !== null && entries.length > 0 && index > entries[0].index;
export const canStepForward = ({ index, entries }: HistoryLog) =>
  index !== null && index < (entries.at(-1)?.index ?? index);

// ─── Do'kon ──────────────────────────────────────────────────────────────────

let log: HistoryLog = EMPTY;
let restored = false;
const listeners = new Set<() => void>();

const isHistoryLog = (value: unknown): value is HistoryLog => {
  const candidate = value as HistoryLog | null;
  return (
    typeof candidate?.index === "number" &&
    Array.isArray(candidate.entries) &&
    candidate.entries.every((entry) => typeof entry?.index === "number" && typeof entry.url === "string")
  );
};

const readStored = (): HistoryLog => {
  // Hujjat yangidan ochilgan (F5 yoki tarix bo'ylab emas) — saqlangan raqamlar boshqa hujjatniki.
  const navigation = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (navigation?.type === "navigate") return EMPTY;
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null");
    return isHistoryLog(stored) ? stored : EMPTY;
  } catch {
    return EMPTY;
  }
};

const setLog = (next: HistoryLog) => {
  log = next;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Saqlash yopiq yoki to'la — tarix shu hujjat davomida xotirada qoladi.
  }
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getSnapshot = () => log;
const getServerSnapshot = () => EMPTY;
const useHistoryLog = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

type RouterHistoryState = { idx?: unknown; key?: unknown } | null;

/** Har o'tishni yozib boradi — ilovada bir marta (`AppRouter`). */
export const useNavigationHistoryTracker = () => {
  const location = useLocation();
  const action = useNavigationType();

  useLayoutEffect(() => {
    const state = window.history.state as RouterHistoryState;
    // Router chizguncha URL yana o'zgargan (yoki `MemoryRouter`) — keyingi chizishda yoziladi.
    if (typeof state?.idx !== "number" || (state.key ?? "default") !== location.key) return;
    const first = !restored;
    if (first) {
      restored = true;
      log = readStored();
    }
    const entry: HistoryEntry = { index: state.idx, url: createPath(location) };
    if (isMenuNavigation(location.state)) entry.fromMenu = true;
    // F5 yangi sahifa chizilmasdan bosilgan (sekin internetda kodi yuklanayotgan edi): yozuv saqlangan ro'yxatdan
    // keyin qo'shilgan, lekin yozilishga ulgurmagan — davomi sifatida yoziladi, orqaga yo'l uzilmaydi.
    const isUnrecorded = first && entry.index > (log.entries.at(-1)?.index ?? entry.index);
    setLog(recordEntry(log, entry, isUnrecorded ? "PUSH" : first ? "POP" : action));
  }, [action, location]);
};

/** Yuqori paneldagi «Orqaga» / «Oldinga». */
export const useHistoryControls = () => {
  const navigate = useNavigate();
  const current = useHistoryLog();
  return {
    canGoBack: canStepBack(current),
    canGoForward: canStepForward(current),
    goBack: useCallback(() => void navigate(-1), [navigate]),
    goForward: useCallback(() => void navigate(1), [navigate]),
  };
};

/** Yangi oynada ochish va boshqa tugma — havola brauzernikidek ishlaydi. */
const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * «← Ota ro'yxat» havolasi uchun: `<Link {...useReturnTo("/all-users")}>`. Foydalanuvchi shu ro'yxatdan kelgan bo'lsa
 * havola uning oxirgi holatiga (`href` ham) va bosilganda tarixda o'sha yozuvga qaytadi; aks holda — `target` ning o'zi.
 */
export const useReturnTo = (target: string) => {
  const navigate = useNavigate();
  const found = findReturnEntry(useHistoryLog(), target);
  const delta = found?.delta ?? null;
  const onClick = useCallback(
    (event: MouseEvent) => {
      if (delta === null || event.defaultPrevented || !isPlainClick(event)) return;
      event.preventDefault();
      void navigate(delta);
    },
    [delta, navigate],
  );
  return { to: found?.url ?? target, onClick };
};

/** Dasturiy «ota ro'yxatga qaytish» (amal tugagach, o'chirilgach) — `useReturnTo` bilan bir xil qoida. */
export const useReturnNavigate = () => {
  const navigate = useNavigate();
  return useCallback(
    (target: string) => {
      const found = findReturnEntry(getSnapshot(), target);
      void (found ? navigate(found.delta) : navigate(target));
    },
    [navigate],
  );
};

/**
 * Bitta qadam orqaga (ota sahifa bir nechta bo'lishi mumkin); ilova ichida orqada hech narsa yo'q bo'lsa (havola
 * to'g'ridan-to'g'ri ochilgan) — `fallback`.
 */
export const useGoBack = (fallback: string) => {
  const navigate = useNavigate();
  const { key } = useLocation();
  return useCallback(() => {
    const current = getSnapshot();
    const hasPrevious = current.index === null ? key !== "default" : canStepBack(current);
    void (hasPrevious ? navigate(-1) : navigate(fallback));
  }, [fallback, key, navigate]);
};

/** Faqat testlar uchun. */
export const resetNavigationHistoryForTests = () => {
  log = EMPTY;
  restored = false;
  listeners.forEach((listener) => listener());
};
