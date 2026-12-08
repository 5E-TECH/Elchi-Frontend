import { useMemo } from "react";
import { toOrderSearchTerm } from "../../../entities/order";
import { useOrders } from "../../../entities/order/api/orderApi";
import type { OrderListItem } from "../../../entities/order/types/order";

export interface OrderSearchParams {
  q: string;
  limit: number;
}

export interface OrderSearchResult {
  items: OrderListItem[];
  total: number;
}

/** Shundan qisqa matn buyurtmalar ro'yxatidan qidirilmaydi (bitta harf — butun mijozlar bazasi bo'ylab ILIKE). */
export const ORDER_SEARCH_MIN_LENGTH = 2;

/**
 * `GET /orders` faqat shu `limit` larni qabul qiladi (gateway `DEFAULT_ALLOWED_LIMITS`, boshqasi — 400; sahifadagi
 * `ORDER_LIST_LIMITS` bilan bir xil). Header «yana yuklash» 10 tadan oshiradi (20, 30, 40…) — so'rov eng yaqin
 * yuqori ruxsat etilgan qiymat bilan ketadi (staging 2026-12-08: 20 bilan buyurtmalar 400 bilan yo'qolardi).
 */
const ORDER_LIST_LIMITS = [10, 25, 50, 100] as const;
export const toOrderListLimit = (limit: number): number =>
  ORDER_LIST_LIMITS.find((allowed) => allowed >= limit) ?? ORDER_LIST_LIMITS[ORDER_LIST_LIMITS.length - 1];

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

/** `GET /orders` javobi — `{ data: [...], total }` (ba'zan `{ data: { data, total } }` o'ramida). */
const readOrderList = (payload: unknown): OrderSearchResult => {
  const root = asRecord(payload);
  const nested = asRecord(root.data);
  const list = Array.isArray(root.data) ? root : Array.isArray(nested.data) ? nested : {};
  const items = (Array.isArray(list.data) ? list.data : []).filter(
    (row): row is OrderListItem => typeof row === "object" && row !== null && "id" in row,
  );
  const total = Number(list.total);
  return { items, total: Number.isFinite(total) && total >= items.length ? total : items.length };
};

/**
 * GLOBAL QIDIRUVDAGI BUYURTMALAR (2026-12-08) — rolning O'Z buyurtmalar ro'yxatidan (`GET /orders?search=`).
 *
 * Ilgari buyurtmalar qidiruv indeksidan olinardi: u yerda buyurtma yozuvi faqat «Order #id» (EL-raqam, mijoz ismi,
 * telefoni yo'q) va imtiyozsiz rollar uchun faqat `market_id`/`courier_id` = o'zi — menejer, registrator,
 * biriktirilmagan (ushlab turgan) kuryer hech narsa topmasdi, kuryer ham EL-raqam yoki mijoz telefoni bilan
 * topolmasdi. Ro'yxat qidiruvi EL-raqam, id, mijoz ismi va ikkala telefoni bo'yicha izlaydi va gateway uni rolga
 * qarab o'zi cheklaydi (kuryer — o'ziga biriktirilgan / qo'lidagi, menejer — filiali, market — o'zi, operator —
 * marketlari) — ya'ni natija aynan buyurtmalar sahifasida ko'ra oladigani.
 *
 * Kesh — buyurtmalar ro'yxatining O'ZI (`useGetOrders`, `[orders, params]` ildizi; sUjPxTzJ «bitta endpoint — bitta
 * ildiz»): buyurtma sotilsa / bekor qilinsa `[orders]` ni yangilaydigan mutatsiyalar qidiruv natijasini ham yangilaydi.
 *
 * Sekin tarmoq: `signal` (yangi harf — eski so'rov bekor), xato qidiruv ro'yxatida («Qidiruvda xato») — global
 * xabar ochilmaydi (`silentNetworkError`, `silentError`).
 */
export const useOrderSearch = (params: OrderSearchParams, enabled = true) => {
  const q = params.q.trim();
  const { useGetOrders } = useOrders();
  const query = useGetOrders(
    { search: toOrderSearchTerm(q), page: 1, limit: toOrderListLimit(params.limit) },
    enabled && q.length >= ORDER_SEARCH_MIN_LENGTH,
    undefined,
    { silentError: true, silentNetworkError: true },
  );
  const data = useMemo(() => (query.data === undefined ? undefined : readOrderList(query.data)), [query.data]);
  return {
    data,
    isFetching: query.isFetching,
    isError: query.isError,
    isPlaceholderData: query.isPlaceholderData,
  };
};
