import { hasCancelPost, isCancelledSentOrder } from "./rollbackEligibility";

const toText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

/**
 * Filial menejeri Bosh ofisga jo'nata oladigan bekor buyurtma: bekor, hali bekorlar pochtasida emas va posilka AYNAN
 * shu filialda. Kuryer qo'lidagi yoki boshqa filialdagi bekor ham ro'yxatda turadi — ilgari u ham tanlanardi va server
 * butun jo'natishni rad etardi (2026-12-19). Joyi noma'lum (eski yozuv, maydon yo'q) — tanlanadi, serverning o'zi ajratadi.
 */
export const canBranchSendCancelled = (order: unknown, branchId: string): boolean => {
  if (!order || typeof order !== "object") return false;
  const row = order as { status?: unknown; holder_type?: unknown; holder_branch_id?: unknown };
  if (toText(row.status).toLowerCase() !== "cancelled" || isCancelledSentOrder(order) || hasCancelPost(order)) return false;
  const holder = toText(row.holder_type).toUpperCase();
  if (holder && holder !== "BRANCH") return false;
  const holderBranchId = toText(row.holder_branch_id);
  return !holderBranchId || !branchId || holderBranchId === branchId;
};
