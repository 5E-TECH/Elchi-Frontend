/**
 * MARKET TASDIG'I (ega 2026-12-09, BeePost kabi): Telegram botda yaratilgan buyurtma market bot guruhi ulangan
 * bo'lsa `created` holatida turadi — Elchi xodimlariga ko'rinmaydi. Market yoki uning operatori guruhdagi kartadan
 * yoki kabinetdagi «Tasdiqlanmagan» tabidan tasdiqlaydi (Elchi qabuliga tushadi) yoki bekor qiladi (o'chiriladi).
 *
 * `POST /orders/market-confirm` — `{ order_ids, decision }` → har buyurtmaga alohida natija:
 *   - `ok: true` — bajarildi;
 *   - `code: "not_pending"` — allaqachon tasdiqlangan (guruhda yoki boshqa qurilmada) / boshqa holatda;
 *   - `code: "not_found"` — yo'q, bekor qilingan yoki boshqa marketniki.
 */

export type MarketConfirmDecision = "confirm" | "cancel";

export type MarketConfirmResult = {
  orderId: string;
  ok: boolean;
  code: "not_found" | "not_pending" | null;
};

/** Backend bir so'rovda ko'pi bilan 100 ta buyurtma qabul qiladi. */
export const MARKET_CONFIRM_MAX_IDS = 100;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** `successRes` konverti → natijalar ro'yxati; shakl boshqacha bo'lsa bo'sh ro'yxat. */
export const parseMarketConfirmResults = (body: unknown): MarketConfirmResult[] => {
  const data = asRecord(asRecord(body)?.data);
  const rows = Array.isArray(data?.results) ? data.results : [];
  return rows.flatMap((row) => {
    const item = asRecord(row);
    const id = item?.order_id;
    if (typeof id !== "string" && typeof id !== "number") return [];
    const code = item?.code === "not_found" || item?.code === "not_pending" ? item.code : null;
    return [{ orderId: String(id), ok: item?.ok === true, code }];
  });
};

export type MarketConfirmSummary = {
  done: number;
  /** Allaqachon tasdiqlangan yoki boshqa holatda. */
  notPending: number;
  /** Topilmadi (bekor qilingan / boshqa marketniki). */
  notFound: number;
};

export const summarizeMarketConfirm = (results: readonly MarketConfirmResult[]): MarketConfirmSummary => ({
  done: results.filter((row) => row.ok).length,
  notPending: results.filter((row) => !row.ok && row.code === "not_pending").length,
  notFound: results.filter((row) => !row.ok && row.code !== "not_pending").length,
});
