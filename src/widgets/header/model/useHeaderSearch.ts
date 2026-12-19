import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useGlobalSearch } from "../../../features/search/api/useGlobalSearch";
import { ORDER_SEARCH_MIN_LENGTH, useOrderSearch } from "../../../features/search/api/useOrderSearch";
import { extractScannerToken } from "../../../shared/lib/scanToken";
import { clearRecentSearches, readRecentSearches, rememberSearch } from "./recentSearches";
import { groupSearchEntries, orderToSearchEntry, toSearchEntry, type SearchEntry, type SearchGroup } from "./searchEntry";

/**
 * GLOBAL QIDIRUV HOLATI — desktopdagi maydon va planshet/telefondagi qidiruv ekrani bitta holatdan o'qiydi
 * (taxta `tizim-states-navigation` → «Yuqori panel», `courier-dashboard-mobile-search`).
 *
 *   - yozish to'xtagach 0,4 soniyadan keyin so'raladi (maket: «yozish to'xtagach 0,4 soniyadan keyin»);
 *   - natijalar guruhlanadi (buyurtmalar → foydalanuvchilar → boshqa), ro'yxat oxiriga yetganda yana 10 ta;
 *   - maydon bo'sh va fokusda — «So'nggi qidiruvlar» (5 ta, shu brauzerda);
 *   - klaviatura: ↑ ↓ tanlash, Enter ochish, Esc yopish (`aria-activedescendant`).
 *   - QR havolasi (`…/scan/<token>`) qo'yilsa — token qidiriladi (eski `GlobalSearchInput` xulqi).
 *   - buyurtmalar (2026-12-08, `ordersFromList`) — rolning o'z ro'yxatidan (`GET /orders?search=`, `useOrderSearch`):
 *     EL-raqam, mijoz ismi va telefoni bo'yicha, faqat shu rol buyurtmalar sahifasida ko'ra oladiganlari. Indeksdan
 *     faqat boshqa turlar (`exclude_source=order`). Logist ham (2026-12-19, `canSearchOrderList`): indeksdagi buyurtma
 *     yozuvida EL-raqam va telefon yo'q edi — `GET /orders` uni backendda o'z viloyatlariga cheklaydi.
 *   - o'tish faqat rol ocha oladigan sahifaga (`openOrders`, `openUsers`): logist buyurtma tafsilotini ochadi (faqat
 *     ko'rish, ega 2026-12-19), foydalanuvchi sahifasi esa unga yopiq — mijoz natijasi ko'rinadi, bosilsa ro'yxat
 *     yopiladi (ilgari /403 ga olib borardi).
 */

export const SEARCH_DEBOUNCE_MS = 400;
const PAGE_SIZE = 10;
/** Qidiruv servisi bitta so'rovda 50 tadan ko'p bermaydi — undan katta `limit` bir xil javobni qayta so'rardi. */
const MAX_LIMIT = 50;

export type HeaderSearchOptions = {
  /** Buyurtmalar rolning o'z ro'yxatidan (`GET /orders?search=`) — `canSearchOrderList` (`/orders` rollari va logist). */
  ordersFromList?: boolean;
  /** Buyurtma tafsiloti (`/orders/edit/:id`) ochiladi (`canViewOrderDetail`); `false` — natija o'tishsiz. */
  openOrders?: boolean;
  /** Foydalanuvchi sahifasi (`/all-users/:id`) ochiladi (`canViewUsers`); `false` — natija o'tishsiz. */
  openUsers?: boolean;
};

export type SearchOption =
  | { type: "recent"; id: string; query: string }
  | { type: "entry"; id: string; entry: SearchEntry };

export type SearchView = "closed" | "recent" | "loading" | "error" | "empty" | "results";

const normalizeQuery = (value: string) => {
  if (!value.includes("/scan/") || typeof window === "undefined") return value;
  const token = extractScannerToken(value, window.location.origin);
  return token && token.length >= 6 ? token : value;
};

/** Rol ocha olmaydigan sahifaga havola berilmaydi (bosish /403 ga olib bormasin). */
const withAllowedHref = (entry: SearchEntry, openOrders: boolean, openUsers: boolean): SearchEntry =>
  entry.href && ((entry.kind === "orders" && !openOrders) || (entry.kind === "users" && !openUsers))
    ? { ...entry, href: null }
    : entry;

export const useHeaderSearch = (
  idPrefix: string,
  { ordersFromList = false, openOrders = true, openUsers = true }: HeaderSearchOptions = {},
) => {
  const navigate = useNavigate();
  const [query, setQueryState] = useState("");
  const [debounced, setDebounced] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recent, setRecent] = useState<string[]>(() => readRecentSearches());

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  const enabled = debounced.length > 0;
  const indexQuery = useGlobalSearch(
    { q: debounced, page: 1, limit, ...(ordersFromList ? { excludeSource: "order" } : {}) },
    enabled,
  );
  const ordersActive = ordersFromList && debounced.length >= ORDER_SEARCH_MIN_LENGTH;
  const orderQuery = useOrderSearch({ q: debounced, limit }, ordersActive);

  const indexItems = useMemo(() => (enabled ? (indexQuery.data?.items ?? []) : []), [indexQuery.data?.items, enabled]);
  const indexTotal = enabled ? (indexQuery.data?.meta.total ?? 0) : 0;
  const orderItems = useMemo(() => (ordersActive ? (orderQuery.data?.items ?? []) : []), [orderQuery.data?.items, ordersActive]);
  const orderTotal = ordersActive ? (orderQuery.data?.total ?? 0) : 0;
  const total = indexTotal + orderTotal;
  const hasMore = enabled && limit < MAX_LIMIT && (indexItems.length < indexTotal || orderItems.length < orderTotal);
  const isFetching = indexQuery.isFetching || (ordersActive && orderQuery.isFetching);
  const isError = indexQuery.isError || (ordersActive && orderQuery.isError);
  const isPlaceholderData = indexQuery.isPlaceholderData || (ordersActive && orderQuery.isPlaceholderData);
  const entries = useMemo(() => {
    const fromIndex = indexItems.map(toSearchEntry);
    // Servis `exclude_source` ni hali bilmasa ham indeksdagi buyurtma ikkinchi marta (EL-raqamsiz) chiqmasin.
    // Qaysi telefon mos kelgani — natija so'ralgan matn bo'yicha (`debounced`), maydondagi yangi harf bo'yicha emas.
    const all = ordersFromList
      ? [
          ...orderItems.map((order) => orderToSearchEntry(order, debounced)),
          ...fromIndex.filter((entry) => entry.kind !== "orders"),
        ]
      : fromIndex;
    return all.map((entry) => withAllowedHref(entry, openOrders, openUsers));
  }, [debounced, indexItems, openOrders, openUsers, orderItems, ordersFromList]);
  const groups: SearchGroup[] = useMemo(() => groupSearchEntries(entries), [entries]);

  const trimmed = query.trim();
  /** Yozilgan, lekin hali so'ralmagan yoki javob kutilmoqda — maydon ichida spinner. */
  const pending = trimmed.length > 0 && (trimmed !== debounced || isFetching);

  const view: SearchView = !open
    ? "closed"
    : !trimmed
      ? recent.length > 0
        ? "recent"
        : "closed"
      : entries.length > 0
        ? "results"
        : isError && !isFetching
          ? "error"
          : pending
            ? "loading"
            : "empty";

  const options: SearchOption[] = useMemo(() => {
    if (view === "recent") {
      return recent.map((item, index) => ({ type: "recent" as const, id: `${idPrefix}-recent-${index}`, query: item }));
    }
    if (view === "results") {
      return groups.flatMap((group) =>
        group.entries.map((entry, index) => ({
          type: "entry" as const,
          id: `${idPrefix}-${group.kind}-${index}`,
          entry,
        })),
      );
    }
    return [];
  }, [groups, idPrefix, recent, view]);

  // Ro'yxat o'zgarsa tanlov chegaradan chiqmasin.
  const boundedActive = activeIndex < options.length ? activeIndex : -1;

  const setQuery = useCallback((value: string) => {
    setQueryState(normalizeQuery(value));
    setLimit(PAGE_SIZE);
    setActiveIndex(-1);
    setOpen(true);
  }, []);

  const clear = useCallback(() => {
    setQueryState("");
    setDebounced("");
    setLimit(PAGE_SIZE);
    setActiveIndex(-1);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
  }, []);

  const loadMore = useCallback(() => {
    if (!hasMore || isFetching) return;
    setLimit((previous) => Math.min(previous + PAGE_SIZE, MAX_LIMIT));
  }, [hasMore, isFetching]);

  const clearRecent = useCallback(() => {
    clearRecentSearches();
    setRecent([]);
  }, []);

  /**
   * Tanlash: so'nggi qidiruv — maydonga qo'yiladi; natija — eslab qolinadi, sahifaga o'tiladi, ro'yxat yopiladi.
   * `true` — qidiruv yopilishi kerak (qidiruv ekrani ham).
   */
  const choose = useCallback(
    (option: SearchOption): boolean => {
      if (option.type === "recent") {
        setQueryState(option.query);
        setDebounced(option.query);
        setLimit(PAGE_SIZE);
        setActiveIndex(-1);
        setOpen(true);
        return false;
      }
      setRecent(rememberSearch(query));
      setOpen(false);
      setActiveIndex(-1);
      if (option.entry.href) navigate(option.entry.href);
      return true;
    },
    [navigate, query],
  );

  /** Maydondagi klaviatura. `true` qaytsa — hodisa ishlatildi. */
  const handleKey = useCallback(
    (key: string): "handled" | "chosen" | "escape" | null => {
      if (key === "ArrowDown" || key === "ArrowUp") {
        if (!open) {
          setOpen(true);
          return "handled";
        }
        if (options.length === 0) return "handled";
        const step = key === "ArrowDown" ? 1 : -1;
        const start = boundedActive === -1 ? (step === 1 ? -1 : 0) : boundedActive;
        setActiveIndex((start + step + options.length) % options.length);
        return "handled";
      }
      if (key === "Home" && open && options.length > 0 && boundedActive !== -1) {
        setActiveIndex(0);
        return "handled";
      }
      if (key === "End" && open && options.length > 0 && boundedActive !== -1) {
        setActiveIndex(options.length - 1);
        return "handled";
      }
      if (key === "Enter") {
        // Ko'rinib turgan natijalar OLDINGI matnniki (400 ms kechikish yoki sekin javob — `placeholderData`): Enter
        // ularni ochmaydi — aks holda skanerlangan / qo'yilgan havola boshqa buyurtmani ochardi. Qidiruv darhol
        // yuboriladi; natija kelgach Enter ishlaydi.
        const staleResults =
          trimmed.length > 0 && (trimmed !== debounced || (isPlaceholderData && limit === PAGE_SIZE));
        if (staleResults) {
          setDebounced(trimmed);
          return "handled";
        }
        const option = options[boundedActive] ?? (view === "results" ? options[0] : undefined);
        if (!option) return null;
        return choose(option) ? "chosen" : "handled";
      }
      if (key === "Escape") {
        if (open && view !== "closed") {
          close();
          return "handled";
        }
        return "escape";
      }
      return null;
    },
    [boundedActive, choose, close, debounced, isPlaceholderData, limit, open, options, trimmed, view],
  );

  return {
    query,
    setQuery,
    clear,
    open,
    setOpen,
    close,
    view,
    pending,
    groups,
    options,
    activeIndex: boundedActive,
    setActiveIndex,
    activeId: options[boundedActive]?.id,
    hasMore,
    // Yangi qidiruvda `limit` boshlang'ich qiymatga qaytadi — kattaroq `limit` bilan kutish = shu so'rovning davomi.
    loadingMore: isFetching && isPlaceholderData && limit > PAGE_SIZE && entries.length > 0,
    loadMore,
    recent,
    clearRecent,
    choose,
    handleKey,
    total,
  };
};

export type HeaderSearchState = ReturnType<typeof useHeaderSearch>;
