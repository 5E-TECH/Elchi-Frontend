import { describe, expect, it } from "vitest";
import { canAdminDecideExtraCost, readPendingExtraCostDecision } from "./extraCostDecisionModel";

describe("canAdminDecideExtraCost", () => {
  it("faqat superadmin va admin (market — o'z dashboardida, operator — faqat ko'radi)", () => {
    expect(canAdminDecideExtraCost("superadmin")).toBe(true);
    expect(canAdminDecideExtraCost("ADMIN")).toBe(true);
    expect(canAdminDecideExtraCost("market")).toBe(false);
    expect(canAdminDecideExtraCost("market_operator")).toBe(false);
    expect(canAdminDecideExtraCost("registrator")).toBe(false);
    expect(canAdminDecideExtraCost(null)).toBe(false);
  });
});

describe("readPendingExtraCostDecision", () => {
  const request = {
    id: "77",
    status: "pending",
    mode: "replay",
    action: "sell",
    amount: 20000,
    items: [{ order_item_id: "1", product_id: "5", product_name: "Telefon g'ilofi", quantity: 1 }],
    auto_approve_at: "2026-12-12T04:19:00.000Z",
    created_at: "2026-12-11T04:19:00.000Z",
  };

  it("kutilayotgan `extra_cost_request` → dashboard qatori shaklida", () => {
    const approval = readPendingExtraCostDecision({
      id: "559",
      order_number: "EL-100559",
      extra_cost_request: request,
    });
    expect(approval).toMatchObject({
      id: "77",
      order_id: "559",
      order_number: "EL-100559",
      action: "sell",
      amount: 20000,
      status: "pending",
      mode: "replay",
      auto_approve_at: "2026-12-12T04:19:00.000Z",
    });
    expect(approval?.items).toHaveLength(1);
  });

  it("hal qilingan so'rov yoki so'rov yo'q — `null`", () => {
    expect(
      readPendingExtraCostDecision({
        id: "559",
        extra_cost_request: { ...request, status: "approved" },
      }),
    ).toBeNull();
    expect(readPendingExtraCostDecision({ id: "559", extra_cost_request: null })).toBeNull();
    expect(readPendingExtraCostDecision({ id: "559" })).toBeNull();
    expect(readPendingExtraCostDecision(null)).toBeNull();
  });

  it("`extra_cost_request` kelmagan eski javob — `pending_extra_cost_approval` (replay)", () => {
    const approval = readPendingExtraCostDecision({
      id: "559",
      pending_extra_cost_approval: {
        id: "78",
        action: "cancel",
        amount: 15000,
        created_at: "2026-12-11T04:19:00.000Z",
        auto_approve_at: null,
      },
    });
    expect(approval).toMatchObject({
      id: "78",
      order_id: "559",
      action: "cancel",
      amount: 15000,
      mode: "replay",
    });
  });
});
