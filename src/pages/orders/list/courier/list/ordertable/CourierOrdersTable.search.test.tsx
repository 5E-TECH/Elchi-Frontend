import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import CourierOrdersTable from "./CourierOrdersTable";
import type { Order } from "./courierOrdersModel";
import { renderWithProviders } from "../../../../../../test/test-utils";

const order = {
  id: "653",
  order_number: "EL-100653",
  created_at: "2026-12-19T10:00:00.000Z",
  status: "waiting",
  total_price: 120000,
  where_deliver: "address",
  product_quantity: 1,
  market: { name: "Fresh Market" },
  customer: { name: "Ali Valiyev", phone_number: "+998958285220", extra_number: "+998907771104" },
  district: { name: "Yunusobod" },
  region: { name: "Toshkent" },
  items: [],
} as unknown as Order;

const mockPhone = () =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query === "(max-width: 767px)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList,
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CourierOrdersTable — qidiruv mosligi (ega 2026-12-19)", () => {
  it("jadval: qo'shimcha raqam bo'yicha topilsa — o'sha raqam yorlig'i bilan, qo'ng'iroq ham shunga", () => {
    renderWithProviders(<CourierOrdersTable variant="all" orders={[order]} label="Buyurtmalar" searchQuery="71104" />);
    const extra = screen.getByTestId("order-extra-phone");
    expect(extra).toHaveTextContent("Qo'shimcha raqam: +998 90 777 11 04");
    expect(extra).toHaveAttribute("href", expect.stringContaining("998907771104"));
    expect(within(extra).getByTestId("search-match")).toHaveTextContent("7 11 04");
  });

  it("jadval: «EL-» siz raqam va ism belgilanadi", () => {
    renderWithProviders(<CourierOrdersTable variant="all" orders={[order]} label="Buyurtmalar" searchQuery="100653" />);
    expect(screen.getAllByTestId("search-match").map((mark) => mark.textContent)).toEqual(["100653"]);
  });

  it("telefon kartasi: telefon bo'yicha topilsa — mos raqam qatori; ism bo'yicha — qator yo'q", () => {
    mockPhone();
    const { unmount } = renderWithProviders(
      <CourierOrdersTable variant="all" orders={[order]} label="Buyurtmalar" searchQuery="907771104" />,
    );
    expect(screen.getByTestId("order-extra-phone")).toHaveTextContent("Qo'shimcha raqam: +998 90 777 11 04");
    unmount();
    renderWithProviders(<CourierOrdersTable variant="all" orders={[order]} label="Buyurtmalar" searchQuery="ali" />);
    expect(screen.queryByTestId("order-extra-phone")).not.toBeInTheDocument();
    expect(screen.queryByText("+998 95 828 52 20")).not.toBeInTheDocument();
    // «Ali Valiyev»: ism boshida ham, familiya ichida ham.
    expect(screen.getAllByTestId("search-match").map((mark) => mark.textContent)).toEqual(["Ali", "ali"]);
  });
});

describe("CourierOrdersTable — kartadagi qo'ng'iroq: ikki raqam bo'lsa tanlov (ega 2026-12-19)", () => {
  it("ikki raqam — tugma menyu ochadi: «Asosiy raqam» va «Qo'shimcha raqam», har biri o'z raqamiga", async () => {
    mockPhone();
    const user = userEvent.setup();
    renderWithProviders(<CourierOrdersTable variant="all" orders={[order]} label="Buyurtmalar" searchQuery="" />);
    const trigger = screen.getByRole("button", { name: "Ali Valiyevga qo'ng'iroq: raqamni tanlang" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    // Kartada to'g'ridan-to'g'ri `tel:` havola yo'q — qaysi raqamga ekanini kuryer tanlaydi.
    expect(screen.queryByRole("link", { name: /qo'ng'iroq qilish/ })).not.toBeInTheDocument();

    await user.click(trigger);
    const menu = screen.getByRole("menu", { name: "Qaysi raqamga qo'ng'iroq qilasiz?" });
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
      "Asosiy raqam: +998 95 828 52 20",
      "Qo'shimcha raqam: +998 90 777 11 04",
    ]);
    expect(items.map((item) => item.getAttribute("href"))).toEqual(["tel:+998958285220", "tel:+998907771104"]);
  });

  it("raqam bitta (qo'shimchasi asosiy bilan bir xil) — avvalgidek bir bosishda qo'ng'iroq", () => {
    mockPhone();
    const single = {
      ...order,
      customer: { ...order.customer, extra_number: "95 828 52 20" },
    } as unknown as Order;
    renderWithProviders(<CourierOrdersTable variant="all" orders={[single]} label="Buyurtmalar" searchQuery="" />);
    expect(screen.queryByTestId("call-customer-menu-trigger")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ali Valiyevga qo'ng'iroq qilish, +998 95 828 52 20" })).toHaveAttribute(
      "href",
      "tel:+998958285220",
    );
  });
});
