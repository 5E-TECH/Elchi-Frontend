import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../../test/test-utils";
import { CourierContactCard, CourierPaymentCard } from "./CourierCards";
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

/** Ega 2026-12-19: mijozda 2 ta raqam bo'lsa — qaysiga qo'ng'iroq qilishni so'raydi, ikkinchi raqam ham ko'rinadi. */
describe("CourierContactCard — qo'ng'iroq raqamlari", () => {
  const contact = (customer: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    order({ customer: { id: "c1", name: "Dilshod Rahimov", ...customer }, ...extra });

  it("bitta raqam — avvalgidek to'g'ridan-to'g'ri qo'ng'iroq havolasi", () => {
    renderWithProviders(<CourierContactCard order={contact({ phone_number: "+998907771103" })} />);
    expect(
      screen.getByRole("link", { name: "Dilshod Rahimovga qo'ng'iroq qilish, +998 90 777 11 03" }),
    ).toHaveAttribute("href", "tel:+998907771103");
    expect(screen.queryByTestId("courier-contact-extra-phone")).not.toBeInTheDocument();
  });

  it("ikki raqam — qo'shimcha raqam ko'rinadi, tugma tanlash menyusini ochadi", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <CourierContactCard
        order={contact({ phone_number: "+998907771103" }, { extra_number: "+998907771104" })}
      />,
    );
    expect(screen.getByTestId("courier-contact-extra-phone")).toHaveTextContent("Qo'shimcha raqam: +998 90 777 11 04");
    // Tor ekranda raqam o'rtasidan bo'linmasin (staging 390 px: «…777 11 / 04»).
    expect(within(screen.getByTestId("courier-contact-extra-phone")).getByText("+998 90 777 11 04")).toHaveClass(
      "whitespace-nowrap",
    );
    await user.click(screen.getByRole("button", { name: "Dilshod Rahimovga qo'ng'iroq: raqamni tanlang" }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((item) => item.getAttribute("href"))).toEqual(["tel:+998907771103", "tel:+998907771104"]);
  });
});
