import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import NewOrderUpdate from "./new_orderUpdate";
import { renderWithProviders } from "../../../test/test-utils";
import { api } from "../../../shared/api/api";

/**
 * Logist (ega 2026-12-19 «Ha, ko'ra olsin») — header qidiruvidan topgan buyurtmasini ochadi: umumiy ko'rinish, FAQAT
 * O'QISH. Sarlavhada amal yo'q (chop etish ham), tahrir yo'q, «To'lov» kartasi va dalillar yo'q (backend logistga pul
 * maydonlarini bermaydi, `files/:key/content` — 403). Tarix bor (`/tracking` logistga o'z viloyatida ochiq). Ro'yxat
 * (`/orders`) logistga yopiq — to'g'ridan-to'g'ri ochilganda «←» bosh sahifaga.
 */

let getSpy: MockInstance;
beforeEach(() => {
  getSpy = vi.spyOn(api, "get").mockResolvedValue({ data: { data: [], meta: { page: 1, limit: 20, total: 0 } } });
});
afterEach(() => getSpy.mockRestore());

const orderState: Record<string, unknown> = {};
/** Backend logist proyeksiyasi: pul maydonlari yo'q (`total_price`, tariflar, `to_be_paid` …). */
const baseOrder = {
  id: "380",
  order_number: "EL-100380",
  status: "waiting",
  market_id: "7",
  region_id: "6",
  where_deliver: "address",
  comment: null,
  address: "Mustaqillik 1",
  qr_code_token: "tok-380",
  customer: { id: "c1", name: "Dilnoza Karimova", phone_number: "+998901112233", extra_number: "+998907771104" },
  items: [{ id: "i1", quantity: 2, product_id: "8", product: { id: "8", name: "Krossovka" } }],
};
const idleMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };

vi.mock("./detail/aiTrace/OrderAiTrace", () => ({ OrderAiTraceRow: () => null }));
vi.mock("../../../entities/orders", () => ({
  useOrders: () => ({
    useGetOrderById: () => ({ data: { data: { ...baseOrder, ...orderState } }, isLoading: false }),
    updateNewOrder: idleMutation,
    SellOrder: idleMutation,
    PartlySellOrder: idleMutation,
    CancelOrder: idleMutation,
    RollbackOrder: idleMutation,
  }),
}));
vi.mock("../../../entities/user/api/userApi", () => ({
  useUser: () => ({ updateUser: idleMutation }),
}));
vi.mock("../../../entities/logistics/api/logisticsApi", () => ({
  useLogistics: () => ({
    useGetRegions: () => ({ data: undefined }),
    useGetDistricts: () => ({ data: undefined }),
  }),
}));

const renderAs = (role: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/" element={<p>Bosh sahifa ekrani</p>} />
      <Route path="/orders" element={<p>Buyurtmalar ro'yxati</p>} />
      <Route path="/orders/edit/:orderId" element={<NewOrderUpdate />} />
    </Routes>,
    {
      route: "/orders/edit/380",
      preloadedState: {
        role: { id: `${role}-1`, role, region: null, name: role },
        user: {
          user: { id: `${role}-1`, role },
          isAuthenticated: true,
          accessToken: null,
          loading: false,
          isAppInitializing: false,
          error: null,
        },
      } as never,
    },
  );

const calls = (part: string) => getSpy.mock.calls.filter(([url]) => String(url).includes(part));

describe("NewOrderUpdate — logist (faqat ko'rish)", () => {
  beforeEach(() => {
    for (const key of Object.keys(orderState)) delete orderState[key];
  });

  it("⭐ mijoz, manzil va mahsulot ko'rinadi; amal, tahrir va chop etish yo'q; «Faqat ko'rish uchun»", async () => {
    renderAs("logist");

    expect(await screen.findByText("Dilnoza Karimova")).toBeInTheDocument();
    expect(screen.getByText("Krossovka")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /EL-100380/ })).toBeInTheDocument();

    const note = screen.getByTestId("logist-read-only");
    expect(note).toHaveTextContent("Faqat ko'rish uchun");
    expect(note).toHaveTextContent("summa va to'lov ma'lumotlari ko'rsatilmaydi");
    // Qulf izohlari (logist baribir hech narsani o'zgartirmaydi) — yo'q.
    expect(screen.queryByText("Tahrirlash yopiq.")).not.toBeInTheDocument();

    for (const name of [
      /tahrirlash/i,
      /^Sotish/,
      /^Bekor qilish/,
      /Qaytarish/,
      /Ortga qaytarish/,
      /Marketga topshirish/,
      /O'chirish/,
      /Chop etish/,
      /Operator biriktirish/,
    ]) {
      expect(screen.queryByRole("button", { name }), String(name)).not.toBeInTheDocument();
    }
  });

  it("«To'lov» kartasi va pul belgilari yo'q (LG-S1)", async () => {
    Object.assign(orderState, {
      extra_cost_request: { status: "pending" },
      cash_handover: { state: "with_courier" },
    });
    renderAs("logist");

    expect(await screen.findByText("Dilnoza Karimova")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "To'lov" })).not.toBeInTheDocument();
    expect(screen.queryByText(/so'm/)).not.toBeInTheDocument();
  });

  it("dalillar kartasi yo'q va `files/` so'ralmaydi (logistga 403); tarix so'raladi", async () => {
    Object.assign(orderState, { proof_files: ["proofs/380/a.jpg"] });
    renderAs("logist");

    expect(await screen.findByText("Dilnoza Karimova")).toBeInTheDocument();
    await waitFor(() => expect(calls("orders/380/tracking").length).toBeGreaterThan(0));
    expect(screen.queryByRole("heading", { name: "Dalillar" })).not.toBeInTheDocument();
    expect(calls("files/")).toEqual([]);
  });

  it("to'g'ridan-to'g'ri ochilganda «← Bosh sahifa» bosh sahifaga olib boradi (`/orders` logistga yopiq)", async () => {
    const user = userEvent.setup();
    renderAs("logist");

    expect(await screen.findByText("Dilnoza Karimova")).toBeInTheDocument();
    const header = screen.getByRole("heading", { level: 1, name: /EL-100380/ }).closest("header") ?? document.body;
    await user.click(within(header as HTMLElement).getByRole("button", { name: /Bosh sahifa/ }));
    expect(await screen.findByText("Bosh sahifa ekrani")).toBeInTheDocument();
  });

  it("menejerda o'zgarmagan: «To'lov» kartasi bor, «Faqat ko'rish uchun» yo'q", async () => {
    Object.assign(orderState, { total_price: 150000 });
    renderAs("manager");

    expect(await screen.findByText("Dilnoza Karimova")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "To'lov" })).toBeInTheDocument();
    expect(screen.queryByTestId("logist-read-only")).not.toBeInTheDocument();
  });
});
