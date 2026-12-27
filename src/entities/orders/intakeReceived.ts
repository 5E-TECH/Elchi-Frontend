import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";

/**
 * rW9GHdyU — «QABUL VA YARATISH» → market → «Qabul qilingan» (`GET orders/markets/:id/received`, backend 2026-12-27).
 *
 * Tanlangan ish kunlarida «Yangi» → «Qabul qilingan» bo'lgan buyurtmalar, eng oxirgi qabul tepada; sahifalash serverda.
 * Son `orders/intake-progress` dagi `received` bilan bitta so'rovdan — doim teng. Buyurtma keyin yo'lga chiqsa, sotilsa
 * yoki bekor bo'lsa ham ro'yxatda qoladi (`display_status` — HOZIRGI holat). Doira rol bo'yicha serverda: market
 * faqat o'zinikini, filial xodimi o'z filiali qabul qilganlarini ko'radi.
 */
export type ReceivedOrder = {
  id: string;
  /** Hozirgi holat (`display_status`, bo'lmasa `status`). */
  status: string;
  total_price: number;
  customer_name: string | null;
  customer_phone: string | null;
  district: string | null;
  region: string | null;
  received_at: string;
  /** Kim qabul qilgan; tizim (hamkor) qabuli — `null`. */
  received_by: { id: string; name: string | null } | null;
};

export type ReceivedOrdersPage = {
  items: ReceivedOrder[];
  total: number;
  /** Butun davr bo'yicha (sahifadan qat'i nazar). */
  totals: { orders: number; amount: number };
};

export type ReceivedOrdersParams = { start_day?: string; end_day?: string; page: number; limit: number };

/** Backend qabul qiladigan `limit` qiymatlari. */
export const RECEIVED_ORDERS_PAGE_LIMITS = [10, 20, 50, 100] as const;
export const RECEIVED_ORDERS_DEFAULT_LIMIT = 50;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const idOf = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
const number = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const parseOrder = (value: unknown): ReceivedOrder | null => {
  const row = asRecord(value);
  const id = idOf(row?.id);
  if (!row || !id) return null;
  const customer = asRecord(row.customer);
  const receiver = asRecord(row.received_by);
  const receiverId = idOf(receiver?.id);
  return {
    id,
    status: text(row.display_status) ?? text(row.status) ?? "",
    total_price: number(row.total_price),
    customer_name: text(customer?.name),
    customer_phone: text(customer?.phone_number),
    district: text(asRecord(row.district)?.name),
    region: text(asRecord(row.region)?.name),
    received_at: text(row.received_at) ?? "",
    received_by: receiverId ? { id: receiverId, name: text(receiver?.name) } : null,
  };
};

/** Javob `{ data: { data: [...], total, totals } }` yoki o'ramsiz. Tanilmasa — xato (yolg'on «bo'sh» chiqmaydi). */
export const parseReceivedOrdersPage = (response: unknown): ReceivedOrdersPage => {
  const root = asRecord(response);
  const page = Array.isArray(root?.data) ? root : asRecord(root?.data);
  if (!page || !Array.isArray(page.data)) throw new Error("orders/markets/:id/received: unexpected response");
  const items = page.data.map(parseOrder).filter((order): order is ReceivedOrder => order !== null);
  const totals = asRecord(page.totals);
  const total = number(page.total);
  return { items, total, totals: { orders: number(totals?.orders ?? total), amount: number(totals?.amount) } };
};

/** Kalit `["orders", …]` ostida — qabul, o'chirish va qaytarish (`invalidateQueries(["orders"])`) uni ham yangilaydi. */
export const useReceivedOrders = (marketId: string, params: ReceivedOrdersParams) =>
  useQuery<ReceivedOrdersPage>({
    queryKey: ["orders", "intake-received", marketId, params],
    queryFn: ({ signal }) =>
      api
        .get(API_ENDPOINTS.ORDERS.MARKET_RECEIVED(marketId), { params, signal })
        .then((res) => parseReceivedOrdersPage(res.data)),
    enabled: Boolean(marketId),
    placeholderData: keepPreviousData,
    // Xatoni ro'yxat o'zi ko'rsatadi («Qayta urinish») — global xabar takrorlanmaydi.
    meta: { silentError: true },
  });
