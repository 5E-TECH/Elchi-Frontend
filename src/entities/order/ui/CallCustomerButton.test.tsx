import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { CallCustomerButton } from "./CallCustomerButton";

const singleLabel = (phone: string) => `Aliga qo'ng'iroq qilish, ${phone}`;

const render = (phones: { phone: string; extra: boolean }[], query?: string) =>
  renderWithProviders(
    <CallCustomerButton phones={phones} name="Ali" singleLabel={singleLabel} query={query} className="call" />,
  );

describe("CallCustomerButton — ikki raqam bo'lsa qaysiga qo'ng'iroq (ega 2026-12-19)", () => {
  it("raqam yo'q yoki buzuq — hech narsa chizilmaydi", () => {
    const { container } = render([{ phone: "+998 90 123", extra: false }]);
    expect(container).toBeEmptyDOMElement();
  });

  it("bitta raqam — to'g'ridan-to'g'ri `tel:` havola (menyusiz)", () => {
    render([
      { phone: "+998958285220", extra: false },
      { phone: "chala", extra: true },
    ]);
    const link = screen.getByRole("link", { name: "Aliga qo'ng'iroq qilish, +998 95 828 52 20" });
    expect(link).toHaveAttribute("href", "tel:+998958285220");
    expect(link).toHaveClass("call");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("ikki raqam — tugma menyu ochadi, birinchi bandga fokus; Esc yopadi va fokus tugmaga qaytadi", async () => {
    const user = userEvent.setup();
    render(
      [
        { phone: "+998958285220", extra: false },
        { phone: "+998907771104", extra: true },
      ],
      "71104",
    );
    const trigger = screen.getByRole("button", { name: "Aliga qo'ng'iroq: raqamni tanlang" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveClass("call");

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: "Qaysi raqamga qo'ng'iroq qilasiz?" });
    const [primary, extra] = within(menu).getAllByRole("menuitem");
    expect(primary).toHaveAttribute("href", "tel:+998958285220");
    expect(primary).toHaveTextContent("Asosiy raqam+998 95 828 52 20");
    expect(extra).toHaveAttribute("href", "tel:+998907771104");
    expect(extra).toHaveTextContent("Qo'shimcha raqam+998 90 777 11 04");
    // Qidiruv so'zi menyudagi raqamda ham belgilanadi.
    expect(within(extra).getByTestId("search-match")).toHaveTextContent("7 11 04");
    await vi.waitFor(() => expect(primary).toHaveFocus());

    await user.keyboard("{ArrowDown}");
    expect(extra).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(primary).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("tashqariga bosish menyuni yopadi", async () => {
    const user = userEvent.setup();
    render([
      { phone: "+998958285220", extra: false },
      { phone: "+998907771104", extra: true },
    ]);
    await user.click(screen.getByRole("button"));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.click(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
