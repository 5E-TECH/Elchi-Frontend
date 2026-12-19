/**
 * «QABUL QILINMADI» (ega 2026-12-20, BeePost kabi): bekor pochtada qabul qiluvchi (filial yoki Bosh ofis) olmagan
 * buyurtma jo'natuvchining oddiy bekorlariga qaytadi. Backend buyurtmada `cancel_unreceived` beradi:
 * `{ at, post_id, holder_type, by_hq, by_branch_id, by_branch_name }` — qachon, qaysi pochtada, kim olmagani.
 *
 * Belgi faqat buyurtma hali o'sha jo'natuvchida turganda ko'rsatiladi (`status: cancelled`, ushlovchi o'zgarmagan):
 * qayta jo'natilsa yoki tiklansa eskirgan izoh chiqmaydi.
 */
export interface CancelUnreceived {
  /** Qachon qabul qilinmagani (ISO) — buzuq bo'lsa `null`. */
  at: string | null;
  postId: string | null;
  byHq: boolean;
  byBranchName: string | null;
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const text = (value: unknown): string =>
  typeof value === "string"
    ? value.trim()
    : typeof value === "number" && Number.isFinite(value)
      ? String(value)
      : "";

const key = (value: unknown) =>
  text(value).toLowerCase().replaceAll("_", " ").replace("canceled", "cancelled");

export const readCancelUnreceived = (rawOrder: unknown): CancelUnreceived | null => {
  const order = asRecord(rawOrder);
  const mark = asRecord(order.cancel_unreceived);
  const holder = text(mark.holder_type).toUpperCase();
  if (!holder || key(order.status) !== "cancelled") return null;
  // Kuryer ro'yxati: jo'natilgan bekor `status: cancelled` + `transport_status: cancelled (sent)` bo'lib keladi.
  if (key(order.transport_status) === "cancelled (sent)") return null;
  if (text(order.holder_type).toUpperCase() !== holder) return null;
  const at = text(mark.at);
  return {
    at: at && Number.isFinite(Date.parse(at)) ? at : null,
    postId: text(mark.post_id) || null,
    byHq: mark.by_hq === true,
    byBranchName: text(mark.by_branch_name) || null,
  };
};
