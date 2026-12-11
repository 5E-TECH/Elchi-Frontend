import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { api } from "../../../shared/api/api";
import { BranchCashBreakdownCard, CourierCashBreakdownCard } from "./CashBreakdownCard";

/**
 * Ega 2026-12-07 — «Kassa tarkibi»: kuryer kassasi buyurtmalar bo'yicha (FIFO, qisman), kassa bilan farq ochiq
 * ko'rsatiladi; filial — kuryerlardan olinishi va bosh ofisga berilishi kerak.
 */
const courierPayload = (over: Record<string, unknown> = {}) => ({
  statusCode: 200,
  data: {
    courier_id: "301",
    rows: [
      {
        settlement_id: "11",
        order_id: "7002",
        order_number: "EL-107002",
        kind: "sale",
        created_at: "2026-12-07T09:00:00.000Z",
        amount: 220000,
        handed: 80000,
        open: 140000,
        stage: "partial",
      },
      {
        settlement_id: "12",
        order_id: "7003",
        order_number: "EL-107003",
        kind: "sale",
        created_at: "2026-12-07T10:00:00.000Z",
        amount: 220000,
        handed: 0,
        open: 220000,
        stage: "open",
      },
    ],
    carry: 80000,
    leftover: 0,
    debt: 0,
    total: 360000,
    cashbox_balance: 360000,
    difference: 0,
    truncated: false,
    ...over,
  },
});

let getSpy: MockInstance;
let response: unknown;
beforeEach(() => {
  response = courierPayload();
  getSpy = vi.spyOn(api, "get").mockImplementation(async () => ({ data: response }));
});
afterEach(() => getSpy.mockRestore());

const state = (role: string) => ({ role: { id: "1", role, region: null, name: role } }) as never;

describe("CourierCashBreakdownCard", () => {
  it("⭐ qatorlar FIFO tartibida, qisman qator, oldindan topshirilgan va jami", async () => {
    renderWithProviders(<CourierCashBreakdownCard />, { preloadedState: state("courier") });
    const card = await screen.findByTestId("cash-breakdown");
    expect(getSpy).toHaveBeenCalledWith("finance/cashbox/courier/breakdown", { params: undefined });
    expect(await within(card).findByRole("link", { name: "EL-107002" })).toHaveAttribute("href", "/orders/edit/7002");
    expect(within(card).getByText(/Qisman: 80 000 so'm topshirilgan/)).toBeInTheDocument();
    expect(within(card).getAllByText("Topshirilmagan").length).toBeGreaterThan(0);
    expect(within(card).getByText("Oldindan topshirilgan pul")).toBeInTheDocument();
    expect(within(card).getByText("Jami topshirilishi kerak")).toBeInTheDocument();
    expect(within(card).getByText("360 000 so'm")).toBeInTheDocument();
    // Farq 0 — ogohlantirish yo'q.
    expect(within(card).queryByRole("status")).toBeNull();
  });

  it("kassa bilan farq bo'lsa — ochiq ogohlantirish", async () => {
    response = courierPayload({ cashbox_balance: 370000, difference: 10000 });
    renderWithProviders(<CourierCashBreakdownCard />, { preloadedState: state("courier") });
    expect(await screen.findByRole("status")).toHaveTextContent("10 000 so'm farq qiladi");
  });

  it("topshirilmagan buyurtma yo'q — bo'sh holat", async () => {
    response = courierPayload({ rows: [], carry: 0, total: 0, cashbox_balance: 0 });
    renderWithProviders(<CourierCashBreakdownCard />, { preloadedState: state("courier") });
    expect(await screen.findByText("Topshirilmagan buyurtma yo'q")).toBeInTheDocument();
  });

  it("xato — qayta urinish", async () => {
    getSpy.mockRejectedValue(Object.assign(new Error("500"), { isAxiosError: true, response: { status: 500 } }));
    renderWithProviders(<CourierCashBreakdownCard />, { preloadedState: state("courier") });
    expect(await screen.findByText("Kassa tarkibini yuklab bo'lmadi")).toBeInTheDocument();
  });
});

describe("BranchCashBreakdownCard", () => {
  it("⭐ kuryerlardan olinishi, pul kuryerda / filialda, HQ'ga berilishi", async () => {
    response = {
      data: {
        branch_id: "15",
        from_couriers: {
          couriers: [
            {
              courier_id: "301",
              courier_name: "Ali Valiyev",
              rows: [courierPayload().data.rows[1]],
              carry: 0,
              leftover: 0,
              debt: 0,
              total: 220000,
            },
            { courier_id: "302", courier_name: "Bo'sh kuryer", rows: [], carry: 0, leftover: 0, debt: 0, total: 0 },
          ],
          total: 220000,
        },
        to_hq: {
          at_courier: { rows: [courierPayload().data.rows[1]], carry: 0, leftover: 0, debt: 0, total: 220000 },
          at_branch: { rows: [], carry: 0, leftover: 0, debt: 0, total: 0 },
          branch_market_prepaid: 0,
          total: 220000,
        },
        kassa: 0,
        olinishi_kerak: 220000,
        berilishi_kerak: 220000,
        hq_qarzi: 0,
      },
    };
    renderWithProviders(<BranchCashBreakdownCard />, { preloadedState: state("manager") });
    const card = await screen.findByTestId("cash-breakdown");
    expect(getSpy).toHaveBeenCalledWith("finance/cashbox/manager/breakdown", { params: undefined });
    expect(await within(card).findByText("Ali Valiyev")).toBeInTheDocument();
    // Pul yo'q kuryer ro'yxatda chiqmaydi.
    expect(within(card).queryByText("Bo'sh kuryer")).toBeNull();
    expect(within(card).getAllByText("Kuryerlardan olinishi kerak").length).toBeGreaterThan(0);
    expect(within(card).getByText("Pul hali kuryerda")).toBeInTheDocument();
    expect(within(card).getByText("Filialda bosh ofisga topshirilmagan buyurtma yo'q")).toBeInTheDocument();
    expect(within(card).getAllByText("Bosh ofisga berilishi kerak").length).toBeGreaterThan(0);
  });

  it("HQ ortiqcha olgan — «Bosh ofisdan olinishi kerak»", async () => {
    response = {
      data: {
        branch_id: "15",
        from_couriers: { couriers: [], total: 0 },
        to_hq: {
          at_courier: { rows: [] },
          at_branch: { rows: [], carry: 30000, total: -30000 },
          branch_market_prepaid: 0,
          total: -30000,
        },
      },
    };
    renderWithProviders(<BranchCashBreakdownCard />, { preloadedState: state("manager") });
    expect((await screen.findAllByText("Bosh ofisdan olinishi kerak")).length).toBeGreaterThan(0);
  });
});
