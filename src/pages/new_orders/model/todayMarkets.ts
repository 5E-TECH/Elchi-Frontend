import { digitsContain } from "../../../shared/lib/searchMatch";
import type { IntakeProgress } from "./intakeProgress";

/**
 * `GET orders/markets/new` — bugun qabul kutayotgan (yangi) buyurtmasi bor marketlar.
 * Qator: `{ market_id, orders_count, total_price_sum, market: { name, phone_number, … } | null }`.
 * Qobiq qatlami ba'zan `{ data: [...] }` bilan o'raydi; son maydonlari ehtiyot uchun `Number` dan o'tadi
 * (Postgres `COUNT`/`SUM` xom holda satr qaytaradi).
 */
export type TodayMarketRow = {
  market_id: string;
  name: string;
  phone_number: string;
  orders_count: number;
  total_price_sum: number;
  /**
   * wTu14ux7 — bugun (joriy ish kuni) qabul qilinganlar (`withIntakeProgress`). `undefined` — hisob noma'lum
   * (so'rov kelmagan yoki xato): ustun «—», xulosa qabul sonisiz.
   */
  received_count?: number;
};

type RawTodayMarket = {
  market_id?: string | number | null;
  orders_count?: unknown;
  total_price_sum?: unknown;
  market?: { id?: string | number | null; name?: string | null; phone_number?: string | null } | null;
};

/** Javobdagi massiv: `[...]`, `{ data: [...] }`, `{ data: { items | orders } }`, `{ items | orders }`. */
export const listOf = <T = unknown>(response: unknown): T[] => {
  if (Array.isArray(response)) return response as T[];
  const source = response as { data?: unknown; items?: unknown; orders?: unknown } | null | undefined;
  if (Array.isArray(source?.data)) return source.data as T[];
  const inner = source?.data as { items?: unknown; orders?: unknown } | null | undefined;
  if (Array.isArray(inner?.items)) return inner.items as T[];
  if (Array.isArray(inner?.orders)) return inner.orders as T[];
  if (Array.isArray(source?.items)) return source.items as T[];
  if (Array.isArray(source?.orders)) return source.orders as T[];
  return [];
};

const toNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const extractTodayMarkets = (response: unknown): TodayMarketRow[] =>
  listOf<RawTodayMarket>(response)
    .map((item) => ({
      market_id: String(item.market_id ?? item.market?.id ?? ""),
      name: item.market?.name?.trim() || "—",
      phone_number: item.market?.phone_number ?? "",
      orders_count: toNumber(item.orders_count),
      total_price_sum: toNumber(item.total_price_sum),
    }))
    .filter((row) => row.market_id);

/**
 * Manba ro'yxati qatori (marketlar, filial paketlari, bekor qilinganlar): qidiruv, saralash va xulosa
 * faqat shu maydonlarga tayanadi — funksiyalar istalgan shunday qator uchun umumiy.
 */
export type SourceListLikeRow = Pick<TodayMarketRow, "name" | "phone_number" | "orders_count" | "total_price_sum"> &
  Partial<Pick<TodayMarketRow, "received_count">>;

/**
 * Qidiruv — mijoz tomonida: backend `orders/markets/new` qidiruv parametrini qabul qilmaydi (openapi'da
 * parametr yo'q, gateway uni e'tiborsiz qoldiradi), v1 dagi `?search=` hech narsani filtrlamasdi.
 * Nom — katta-kichik harfsiz; telefon — faqat raqamlar bo'yicha («90 315», «+99890315» ham topadi),
 * faqat so'rovning o'zi raqam bo'lsa («Market 2» dagi «2» telefonlardan qidirilmaydi).
 */
export const filterTodayMarkets = <T extends SourceListLikeRow>(rows: readonly T[], query: string): T[] => {
  const text = query.trim().toLocaleLowerCase();
  if (!text) return [...rows];
  return rows.filter(
    (row) => row.name.toLocaleLowerCase().includes(text) || digitsContain(row.phone_number, text, 1),
  );
};

export type TodayMarketsTotals = {
  markets: number;
  orders: number;
  amount: number;
  /** wTu14ux7 — bugun qabul qilinganlar yig'indisi; hech bir qatorda hisob bo'lmasa `undefined`. */
  received?: number;
};

/** Xulosa: qatorlar soni (`markets`), `orders_count`, `total_price_sum` va (bo'lsa) `received_count` yig'indilari. */
export const sumTodayMarkets = (rows: readonly SourceListLikeRow[]): TodayMarketsTotals =>
  rows.reduce<TodayMarketsTotals>(
    (acc, row) => ({
      markets: acc.markets + 1,
      orders: acc.orders + row.orders_count,
      amount: acc.amount + row.total_price_sum,
      ...(typeof row.received_count === "number" || acc.received !== undefined
        ? { received: (acc.received ?? 0) + (row.received_count ?? 0) }
        : {}),
    }),
    { markets: 0, orders: 0, amount: 0 },
  );

/**
 * wTu14ux7 — ro'yxat qatorlariga bugungi qabul soni (`received_count`). Kutayotgan soni va summa ro'yxatnikidan
 * (`orders/markets/new`) qoladi. Bugun hammasi qabul qilingan (kutayotgani qolmagan) marketlar ham qo'shiladi
 * (`orders_count: 0`) — «12 / 12» ko'rinsin. Hisob yo'q (`null`) — qatorlar o'zgarishsiz.
 */
export const withIntakeProgress = (
  rows: readonly TodayMarketRow[],
  progress: IntakeProgress | null,
): TodayMarketRow[] => {
  if (!progress) return [...rows];
  const receivedById = new Map(progress.markets.map((market) => [market.market_id, market.received]));
  const listed = new Set(rows.map((row) => row.market_id));
  const merged = rows.map((row) => ({ ...row, received_count: receivedById.get(row.market_id) ?? 0 }));
  for (const market of progress.markets) {
    if (listed.has(market.market_id) || market.received <= 0) continue;
    merged.push({
      market_id: market.market_id,
      name: market.name,
      phone_number: market.phone_number,
      orders_count: 0,
      total_price_sum: 0,
      received_count: market.received,
    });
  }
  return merged;
};

/**
 * rW9GHdyU — o'tgan kun (yoki oraliq) tanlanganda ro'yxat: faqat shu kunlarda qabul qilingan buyurtmasi bor marketlar,
 * `orders_count` / `total_price_sum` — qabul qilinganlar soni va summasi. Qidiruv, saralash va xulosa funksiyalari o'sha.
 */
export const intakeHistoryRows = (progress: IntakeProgress | null): TodayMarketRow[] =>
  (progress?.markets ?? [])
    .filter((market) => market.received > 0)
    .map((market) => ({
      market_id: market.market_id,
      name: market.name,
      phone_number: market.phone_number,
      orders_count: market.received,
      total_price_sum: market.received_amount,
    }));

export type TodayMarketsSortKey = "name" | "orders" | "amount" | "received";

/** Saralash — mijoz tomonida (ro'yxat to'liq keladi, sahifalash yo'q). `null` — server tartibi. */
export const sortTodayMarkets = <T extends SourceListLikeRow>(
  rows: readonly T[],
  sort: { key: string; direction: "asc" | "desc" } | null,
  language?: string,
): T[] => {
  if (!sort) return [...rows];
  const sign = sort.direction === "asc" ? 1 : -1;
  const compare = (a: T, b: T) => {
    switch (sort.key as TodayMarketsSortKey) {
      case "name":
        return a.name.localeCompare(b.name, language);
      case "orders":
        return a.orders_count - b.orders_count;
      case "amount":
        return a.total_price_sum - b.total_price_sum;
      case "received":
        return (a.received_count ?? -1) - (b.received_count ?? -1);
      default:
        return 0;
    }
  };
  return [...rows].sort((a, b) => sign * compare(a, b));
};
