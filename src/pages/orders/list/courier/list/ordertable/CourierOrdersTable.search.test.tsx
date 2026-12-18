import { screen, within } from "@testing-library/react";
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
