import type { ExtraCostApproval } from "../../../../entities/orders";
import {
  isExtraCostAction,
  readServerPendingApproval,
} from "../../../../entities/orders/extraCostApproval";
import { readExtraCostRequest } from "../../../../entities/orders/extraCostRequest";

/**
 * QO'SHIMCHA XARAJAT — ADMIN QARORI (Rizo e2e, 2026-12-11).
 *
 * «Market tasdig'i» yoqilgan marketda kuryerning qo'shimcha xarajati market tasdig'ini kutadi. Tasdiqlash UI'si faqat
 * market dashboardida edi — market loginisiz API hamkor (Rizo) buyurtmasi 24 soat «Kutilmoqda» da turib qolardi.
 * Backend qarorni superadmin / admin ga ham beradi (`POST orders/extra-cost-approvals/:id/approve|reject`), shuning
 * uchun buyurtma tafsilotida va skaner natijasida ular ham «Tasdiqlash / Rad etish» ni ko'radi.
 *
 * Bu yerda faqat superadmin / admin: market o'z dashboardida qaror qiladi, market operatori — faqat ko'radi.
 */
const ADMIN_DECIDER_ROLES = new Set(["superadmin", "admin"]);

export const canAdminDecideExtraCost = (role: string | null | undefined): boolean =>
  ADMIN_DECIDER_ROLES.has(
    String(role ?? "")
      .trim()
      .toLowerCase(),
  );

type OrderWithExtraCost = {
  id: string;
  order_number?: unknown;
  extra_cost_request?: unknown;
  pending_extra_cost_approval?: unknown;
};

const orderNumberOf = (order: OrderWithExtraCost): string | null =>
  typeof order.order_number === "string" && order.order_number.trim()
    ? order.order_number.trim()
    : null;

/**
 * Buyurtmaning hal qilinmagan so'rovi — market dashboardidagi qator shaklida (tasdiq va rad etish oynalari shu
 * shaklni oladi). Manba: `extra_cost_request` (oxirgi so'rov, har rejimda), `status: "pending"` bo'lsa; maydon
 * kelmagan javobda — `pending_extra_cost_approval` (eski `replay` so'rov, buyurtma «kutilmoqda» da). Yo'q — `null`.
 */
export const readPendingExtraCostDecision = (
  order: OrderWithExtraCost | null | undefined,
): ExtraCostApproval | null => {
  if (!order?.id) return null;
  const base = {
    order_id: order.id,
    order_number: orderNumberOf(order),
    market_id: "",
    requested_by_user_id: "",
    status: "pending" as const,
  };

  const request = readExtraCostRequest(order.extra_cost_request);
  if (request) {
    if (request.status !== "pending" || !request.action) return null;
    return {
      ...base,
      id: request.id,
      action: request.action,
      amount: request.amount,
      mode: request.mode,
      items: request.items,
      requester_comment: request.requester_comment ?? null,
      auto_approve_at: request.auto_approve_at,
      ...(request.created_at ? { createdAt: request.created_at } : {}),
    };
  }

  const server = readServerPendingApproval(order.pending_extra_cost_approval);
  if (!server?.id || !isExtraCostAction(server.action)) return null;
  return {
    ...base,
    id: server.id,
    action: server.action,
    amount: server.amount,
    mode: "replay",
    items: [],
    auto_approve_at: server.auto_approve_at,
    ...(server.created_at ? { createdAt: server.created_at } : {}),
  };
};
