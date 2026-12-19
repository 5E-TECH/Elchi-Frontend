/**
 * Pochta tafsilotidagi skaner yordamchilari (sahifadan ko'chirildi, mantiq o'zgarmagan).
 *
 *  - `unwrapScannedOrder` — QR skan javobidan buyurtma yozuvi. Ro'yxat bilan moslash — faqat aniq
 *    (`shared/lib/scanner/exactScanMatch`); «o'xshash» (bir xil mijoz + market) moslik olib tashlandi — u BOSHQA
 *    buyurtmani tanlardi (skan auditi 2026-11-23, #46);
 *  - rad etilgan pochta buyurtmalari holatlari.
 */
export const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? value as Record<string, unknown> : {};

export const toText = (value: unknown) => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return "";
};

export const unwrapScannedOrder = (payload: unknown) => {
  const source = asRecord(payload);
  const data = asRecord(source.data ?? source);
  const nestedData = asRecord(data.data ?? data);
  return asRecord(nestedData.order ?? data.order ?? nestedData);
};

export const REFUSED_MAIL_ORDER_STATUSES = new Set(["cancelled", "cancelled (sent)", "canceled", "canceled (sent)", "rejected"]);
