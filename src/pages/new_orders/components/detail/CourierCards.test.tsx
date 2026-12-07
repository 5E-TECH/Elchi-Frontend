import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../../test/test-utils";
import { CourierPaymentCard } from "./CourierCards";
import { courierCollectAmount, normalizeOrderDetail } from "./orderDetailModel";

/**
 * Ega 2026-12-07 — kuryer to'lov kartasi: market to'lovi (`to_be_paid` / `paid_amount`) o'rniga mijozdan olinadigan
 * naqd va «Pul holati».
 */
const order = (extra: Record<string, unknown> = {}) =>
  normalizeOrderDetail({ id: "7002", status: "sold", total_price: 250000, ...extra })!;

describe("courierCollectAmount", () => {
  it("sotuv snapshoti bor — o'sha", () => {
    expect(courierCollectAmount(order({ sale_collectible_amount: "230000.00", paid_online_amount: 50000 }))).toBe(230000);
  });
  it("snapshot yo'q — jami − onlayn to'langan (manfiy emas)", () => {
    expect(courierCollectAmount(order({ paid_online_amount: 50000 }))).toBe(200000);
    expect(courierCollectAmount(order({ paid_online_amount: 999999 }))).toBe(0);
    expect(courierCollectAmount(order())).toBe(250000);
  });
});

describe("CourierPaymentCard", () => {
  it("⭐ «Mijozdan olinadi», onlayn to'langan qatori, «Pul holati» — qisman", () => {
    renderWithProviders(
      <CourierPaymentCard
        order={order({
          paid_online_amount: 30000,
          handover: {
            courier: { to: "branch", stage: "partial", amount: 220000, handed: 80000, open: 140000 },
            branch: null,
          },
        })}
      />,
    );
    expect(screen.getByText("Mijozdan olinadi")).toBeInTheDocument();
    expect(screen.getAllByText(/Onlayn to'langan/).length).toBeGreaterThan(0);
    expect(screen.getByText("Qisman topshirilgan: 80 000 so'm / 220 000 so'm")).toBeInTheDocument();
    expect(screen.queryByText("To'lanishi kerak")).not.toBeInTheDocument();
  });

  it("onlayn to'lov yo'q — qator yo'q; handover yo'q — belgi yo'q", () => {
    renderWithProviders(<CourierPaymentCard order={order({ to_be_paid: 80000, paid_amount: 80000 })} />);
    expect(screen.queryByText(/Onlayn to'langan/)).not.toBeInTheDocument();
    expect(screen.queryByText(/topshirilgan/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/To'langan/)).not.toBeInTheDocument();
  });
});
