/**
 * QO'SHIMCHA XARAJAT SABABI (ega qarori 2026-12-17, «Ko'rinsin va majburiy»).
 *
 * Kuryer yoki menejer sotish / qisman sotish / bekor qilishda qo'shimcha xarajat yozsa, sababini «Izoh» maydoniga
 * yozadi — market uni tasdiq so'rovida, «Qo'shimcha xarajatli buyurtmalar» ro'yxatida, buyurtma tafsilotida va
 * xabarda (ilova + Telegram) ko'radi. Tasdiqsiz marketda ham: xarajat darhol yoziladi, market sababini xabardan
 * biladi.
 *
 * Backend (gateway `assertExtraCostReason`) bilan bir xil qoida: xarajat > 0 bo'lsa izohda bo'shliqlarsiz kamida
 * 3 belgi, aks holda 400. Xarajat 0 — izoh avvalgidek ixtiyoriy.
 */
export const EXTRA_COST_REASON_MIN_LENGTH = 3;

/** Xarajat yozilgan, lekin sababi yo'q yoki juda qisqa — yuborib bo'lmaydi. */
export const isExtraCostReasonMissing = (extraCost: number, comment: string): boolean =>
  Math.trunc(Number(extraCost) || 0) > 0 &&
  comment.replace(/\s+/g, "").length < EXTRA_COST_REASON_MIN_LENGTH;

/**
 * Backend `requester_comment` (yozuvchining izohi, 300 belgigacha) → matn; bo'sh yoki boshqa tur — `null` (eski
 * javob yoki izohsiz yozilgan eski xarajat — qator chizilmaydi).
 */
export const readExtraCostRequesterComment = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;
