import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Orders from "./index";
import { renderWithProviders } from "../../test/test-utils";
import type { MarketConfirmResult } from "../../entities/orders/marketConfirm";

/**
 * Ega 2026-12-09 (BeePost kabi): Telegram botda yaratilgan buyurtma market guruhida tasdiqlanguncha `created` —
 * Elchi xodimlari ko'rmaydi. Market va operatori «Tasdiqlanmagan» tabida ko'radi, tanlab tasdiqlaydi (Elchi
 * qabuliga) yoki bekor qiladi (tasdiq oynasi bilan). Barcha ma'lumot soxta.
 */

const baseRow = {
  market_id: "77",
  customer_id: "c-1",
  product_quantity: 1,
  where_deliver: "address",
  total_price: 96000,
  to_be_paid: 0,
  paid_amount: 0,
  district_id: "5",
  region_id: "12",
  address: null,
  operator: null,
  comment: null,
  post_id: null,
  createdAt: "2026-12-09T08:00:00.000Z",
  updatedAt: "2026-12-09T08:00:00.000Z",
  deleted: false,
  items: [],
  market: { id: "77", name: "Baraka Shop" },
  district: { id: "5", name: "Urgut tumani", region: { id: "12", name: "Samarqand" } },
};

const rows = [
  { ...baseRow, id: "10401", status: "created", customer: { id: "c-1", name: "Bekzod Aliyev", phone_number: "+998913302774" } },
  { ...baseRow, id: "10402", status: "created", customer: { id: "c-2", name: "Laylo Karimova", phone_number: "+998904419205" } },
];

vi.mock("../../entities/order/api/orderStatusCounts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../entities/order/api/orderStatusCounts")>()),
  useOrderStatusCounts: () => ({ data: undefined, isPlaceholderData: false, isFetching: false, refetch: async () => undefined }),
}));
vi.mock("../../entities/order/api/orderApi", () => ({
  useOrders: () => ({
    useGetOrders: () => ({
      data: { data: rows, total: rows.length, page: 1, limit: 10 },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    }),
  }),
}));

const marketConfirm = vi.fn<(body: { order_ids: string[]; decision: string }) => Promise<MarketConfirmResult[]>>();
const idleMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };

vi.mock("../../entities/orders", () => ({
  useOrders: () => ({
    SellOrder: idleMutation,
    PartlySellOrder: idleMutation,
    CancelOrder: idleMutation,
    RollbackOrder: idleMutation,
    SendToPost: idleMutation,
    MarketConfirmOrders: { mutateAsync: marketConfirm, isPending: false },
  }),
}));

vi.mock("./list/OrderFilters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./list/OrderFilters")>()),
  default: () => null,
}));
vi.mock("./list/courier/index", () => ({ default: () => null }));
vi.mock("./list/courier/list/SellModal", () => ({ default: () => null }));
vi.mock("./list/courier/list/CancelModal", () => ({ default: () => null }));

const roleState = (role: string) => ({ role: { id: "77", role, region: null, name: "Baraka Shop" } }) as never;
const ok = (ids: string[]): MarketConfirmResult[] => ids.map((orderId) => ({ orderId, ok: true, code: null }));

beforeEach(() => {
  marketConfirm.mockReset();
});

describe("Orders — «Tasdiqlanmagan» tabi (market tasdig'i)", () => {
  it("market: tab «Barchasi» dan keyin; izoh; tanlab «Tasdiqlash» — tanlanganlar yuboriladi, xabar chiqadi", async () => {
    const user = userEvent.setup();
    marketConfirm.mockResolvedValue(ok(["10401", "10402"]));
    renderWithProviders(<Orders />, { route: "/orders?status=created", preloadedState: roleState("market") });

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent ?? "");
    expect(tabs[0]).toContain("Barchasi");
    expect(tabs[1]).toContain("Tasdiqlanmagan");
    expect(screen.getByRole("tab", { name: /Tasdiqlanmagan/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("note")).toHaveTextContent("market guruhida tasdiqlanishini kutmoqda");
    expect(screen.queryByRole("region", { name: "Tanlangan buyurtmalar" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Sahifadagi tasdiqlanmagan buyurtmalarni tanlash" }));
    const bar = screen.getByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(within(bar).getByText("2 ta buyurtma tanlandi")).toBeInTheDocument();

    await user.click(within(bar).getByRole("button", { name: "Tasdiqlash" }));

    expect(marketConfirm).toHaveBeenCalledWith({ order_ids: ["10401", "10402"], decision: "confirm" });
    expect(await screen.findByText("2 ta buyurtma tasdiqlandi — Elchi qabuliga yuborildi")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Tanlangan buyurtmalar" })).not.toBeInTheDocument();
  });

  it("operator: «Bekor qilish» — tasdiq oynasi («Orqaga» bilan), tasdiqlangach `cancel` yuboriladi", async () => {
    const user = userEvent.setup();
    marketConfirm.mockResolvedValue(ok(["10402"]));
    renderWithProviders(<Orders />, { route: "/orders?status=created", preloadedState: roleState("market_operator") });

    await user.click(screen.getByRole("checkbox", { name: "№10402 ni tanlash" }));
    await user.click(
      within(screen.getByRole("region", { name: "Tanlangan buyurtmalar" })).getByRole("button", { name: "Bekor qilish" }),
    );

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("1 ta buyurtmani bekor qilasizmi?")).toBeInTheDocument();
    expect(marketConfirm).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Orqaga" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Bekor qilish" }));

    await waitFor(() => expect(marketConfirm).toHaveBeenCalledWith({ order_ids: ["10402"], decision: "cancel" }));
    expect(await screen.findByText("1 ta buyurtma bekor qilindi")).toBeInTheDocument();
  });

  it("guruhda allaqachon tasdiqlangan / topilmagan — alohida xabarlar", async () => {
    const user = userEvent.setup();
    marketConfirm.mockResolvedValue([
      { orderId: "10401", ok: true, code: null },
      { orderId: "10402", ok: false, code: "not_pending" },
    ]);
    renderWithProviders(<Orders />, { route: "/orders?status=created", preloadedState: roleState("market") });

    await user.click(screen.getByRole("checkbox", { name: "Sahifadagi tasdiqlanmagan buyurtmalarni tanlash" }));
    await user.click(
      within(screen.getByRole("region", { name: "Tanlangan buyurtmalar" })).getByRole("button", { name: "Tasdiqlash" }),
    );

    expect(await screen.findByText("1 ta buyurtma tasdiqlandi — Elchi qabuliga yuborildi")).toBeInTheDocument();
    expect(await screen.findByText("1 ta buyurtma allaqachon tasdiqlangan")).toBeInTheDocument();
  });

  it("Elchi xodimi (admin): «Tasdiqlanmagan» tabi yo'q", () => {
    renderWithProviders(<Orders />, { route: "/orders", preloadedState: roleState("admin") });
    expect(screen.queryByRole("tab", { name: /Tasdiqlanmagan/ })).not.toBeInTheDocument();
  });
});
