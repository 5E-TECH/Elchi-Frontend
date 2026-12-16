import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { hidesMarketMoney } from "../../../../entities/order/model/marketMoney";
import { renderWithProviders } from "../../../../test/test-utils";
import { normalizeOrderDetail } from "./orderDetailModel";
import { PaymentCard } from "./PaymentCard";

const order = normalizeOrderDetail({ id: "95", total_price: 150000, to_be_paid: 80000, paid_amount: 5000 })!;

/** D5NxxpJW (ega 2026-11-25): «To'lanishi kerak» = jami − market tarifi — filial xodimiga ko'rinmaydi. */
describe("PaymentCard — market puli (D5NxxpJW)", () => {
  it("⭐ filial xodimi — faqat birinchi qator («Mijozdan olinadi»)", () => {
    renderWithProviders(<PaymentCard order={order} hideMarketMoney />);
    expect(screen.getByText("Mijozdan olinadi")).toBeInTheDocument();
    expect(screen.queryByText("Marketga to'lanadi")).not.toBeInTheDocument();
    expect(screen.queryByText("Marketga to'langan")).not.toBeInTheDocument();
  });

  it("superadmin, admin — uchala qator: kim kimga to'lashi yorliqda", () => {
    renderWithProviders(<PaymentCard order={order} />);
    expect(screen.getByText("Mijozdan olinadi")).toBeInTheDocument();
    expect(screen.getByText("Marketga to'lanadi")).toBeInTheDocument();
    expect(screen.getByText("Marketga to'langan")).toBeInTheDocument();
  });

  it("market — «Sizga to'lanadi / to'langan»", () => {
    renderWithProviders(<PaymentCard order={order} audience="market" />);
    expect(screen.getByText("Sizga to'lanadi")).toBeInTheDocument();
    expect(screen.getByText("Sizga to'langan")).toBeInTheDocument();
  });

  it("rollar: menejer, filial, registrator", () => {
    expect(["manager", "branch", "registrator", "MANAGER"].every(hidesMarketMoney)).toBe(true);
    expect(["superadmin", "admin", "market", "market_operator", "courier", null, undefined].some(hidesMarketMoney)).toBe(false);
  });
});

/** Ega 2026-12-16 (UX tahlili, 1-bosqich): «Jami» o'rniga holatga qarab aniq yorliq. */
describe("PaymentCard — birinchi qator yorlig'i holatga qarab", () => {
  it.each([
    ["waiting", "Mijozdan olinadi"],
    ["new", "Mijozdan olinadi"],
    ["on the road", "Mijozdan olinadi"],
    ["sold", "Mijozdan olingan"],
    ["paid", "Mijozdan olingan"],
    ["partly_paid", "Mijozdan olingan"],
    ["cancelled", "Buyurtma summasi"],
    ["cancelled (sent)", "Buyurtma summasi"],
    ["returned_to_market", "Buyurtma summasi"],
    ["closed", "Buyurtma summasi"],
  ])("%s → «%s»", (status, label) => {
    renderWithProviders(<PaymentCard order={{ ...order, status }} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText("Jami")).not.toBeInTheDocument();
  });
});
