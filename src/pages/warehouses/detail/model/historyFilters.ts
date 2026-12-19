import type { MovementType, WarehouseMovementParams } from "../../../../entities/warehouse";
import { businessDayStartMs } from "../../../../shared/lib/businessDay";

/**
 * «Tarix» tabi filtrlari (ega 2026-12-16: «qachon qancha kirim, qancha chiqim bo'ldi, qaysi buyurtmaga nechta mahsulot
 * ketdi, qaysi bekor buyurtmadan nechta kirdi — bir ko'rishda»). Filtrlar URL'da — havola bilan ulashiladi, orqaga
 * qaytganda saqlanadi.
 *
 * Tur guruhlari (`kind`): Kirim · Chiqim · Qaytdi · Inventarizatsiya — qoldiqni o'zgartiradiganlar; «Band harakatlari»
 * (RESERVE + RELEASE) qoldiqni o'zgartirmaydi va ega qarori bilan SUKUT BO'YICHA YASHIRIN (faqat shu tanlovda). Backend
 * `type` ni vergul bilan qabul qiladi (`IN,OUT,…`), shuning uchun yashirish sahifalashni buzmaydi.
 */
export const HISTORY_KINDS = ["in", "out", "return", "adjust", "reserve"] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

/** Sukut («Hammasi») — qoldiqni o'zgartiruvchi hamma turlar; band yozuvlarisiz. */
export const PHYSICAL_TYPES: readonly MovementType[] = ["IN", "OUT", "RETURN", "ADJUST", "MOVE_IN", "MOVE_OUT"];

const KIND_TYPES: Record<HistoryKind, readonly MovementType[]> = {
  in: ["IN"],
  out: ["OUT"],
  return: ["RETURN"],
  adjust: ["ADJUST"],
  reserve: ["RESERVE", "RELEASE"],
};

export type HistoryFilters = {
  /** `YYYY-MM-DD` (mahalliy kun) yoki `""`. */
  from: string;
  to: string;
  kind: HistoryKind | "";
  productId: string;
  /** Tanlovda ko'rsatish uchun (qoldiq qatoridan «Tarix» bilan kelganda ham). */
  productName: string;
  /** Buyurtma raqami (id). */
  order: string;
};

export const EMPTY_HISTORY_FILTERS: HistoryFilters = {
  from: "",
  to: "",
  kind: "",
  productId: "",
  productName: "",
  order: "",
};

/** URL kalitlari — `tab=movements` bilan birga. */
export const HISTORY_URL_PARAMS = {
  from: "from",
  to: "to",
  kind: "kind",
  productId: "product",
  productName: "productName",
  order: "order",
} as const satisfies Record<keyof HistoryFilters, string>;

/** «Tarix» sahifalashi — o'z kalitlari («Qoldiq» tabiniki bilan to'qnashmasin). */
export const HISTORY_PAGE_PARAMS = { pageParam: "history_page", limitParam: "history_limit" } as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (value: string | null) => (value && DAY.test(value) ? value : "");
const isKind = (value: string | null): value is HistoryKind =>
  Boolean(value && (HISTORY_KINDS as readonly string[]).includes(value));
/** Buyurtma raqami — faqat raqamlar (bo'shliq, «#», «№» olib tashlanadi). */
export const normalizeOrderQuery = (value: string) => value.replace(/[^\d]/g, "").slice(0, 18);

export const readHistoryFilters = (params: URLSearchParams): HistoryFilters => {
  const kind = params.get(HISTORY_URL_PARAMS.kind);
  const productId = (params.get(HISTORY_URL_PARAMS.productId) ?? "").trim();
  return {
    from: day(params.get(HISTORY_URL_PARAMS.from)),
    to: day(params.get(HISTORY_URL_PARAMS.to)),
    kind: isKind(kind) ? kind : "",
    productId,
    productName: productId ? (params.get(HISTORY_URL_PARAMS.productName) ?? "").trim() : "",
    order: normalizeOrderQuery(params.get(HISTORY_URL_PARAMS.order) ?? ""),
  };
};

/** `previous` dagi boshqa kalitlar (`tab` …) saqlanadi; bo'sh filtr — kalit o'chiriladi; sahifa — birinchi. */
export const writeHistoryFilters = (previous: URLSearchParams, filters: HistoryFilters): URLSearchParams => {
  const next = new URLSearchParams(previous);
  next.delete(HISTORY_PAGE_PARAMS.pageParam);
  (Object.keys(HISTORY_URL_PARAMS) as (keyof HistoryFilters)[]).forEach((key) => {
    const value = key === "productName" && !filters.productId ? "" : filters[key];
    if (value) next.set(HISTORY_URL_PARAMS[key], value);
    else next.delete(HISTORY_URL_PARAMS[key]);
  });
  return next;
};

export const hasHistoryFilters = (filters: HistoryFilters) =>
  Boolean(filters.from || filters.to || filters.kind || filters.productId || filters.order);

/** Ish kuni boshi (Toshkent vaqti + «Kun almashish soati», `businessDay.ts`) → ISO; `addDays` — keyingi kun uchun. */
const dayStartIso = (value: string, addDays = 0) => {
  const key = addDays
    ? new Date(Date.parse(`${value}T00:00:00Z`) + addDays * 86_400_000).toISOString().slice(0, 10)
    : value;
  return new Date(businessDayStartMs(key)).toISOString();
};

/**
 * Backend so'rovi: `type` (vergul bilan), `from` (kun boshi), `to` (backend `<` — keyingi kun boshi, ya'ni tanlangan
 * kun to'liq kiradi), `product_id`, buyurtma — `order_id` (BE #935: otaning qisman sotuv bolalari qaytishi ham kiradi;
 * eski `ref_type=order&ref_id` ularni tushirib qoldirardi).
 */
export const historyRequestParams = (
  filters: HistoryFilters,
  page: number,
  limit: number,
): WarehouseMovementParams => ({
  page,
  limit,
  type: (filters.kind ? KIND_TYPES[filters.kind] : PHYSICAL_TYPES).join(","),
  ...(filters.from ? { from: dayStartIso(filters.from) } : {}),
  ...(filters.to ? { to: dayStartIso(filters.to, 1) } : {}),
  ...(filters.productId ? { product_id: filters.productId } : {}),
  ...(filters.order ? { order_id: filters.order } : {}),
});
