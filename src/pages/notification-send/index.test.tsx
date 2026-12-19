import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { api } from "../../shared/api/api";
import { renderWithProviders } from "../../test/test-utils";
import NotificationSendPage from "./index";

describe("NotificationSendPage", () => {
  it("v2 page header: «Xabar yuborish» + section tabs (no «← Bildirishnomalar» — 2026-12-19, FE-10)", () => {
    const getSpy = vi
      .spyOn(api, "get")
      .mockResolvedValue({ data: { data: { items: [], meta: { total: 0 } } } });
    renderWithProviders(<NotificationSendPage />, {
      preloadedState: { role: { id: "1", role: "superadmin", region: null, name: "SA" } } as never,
    });

    expect(screen.getByRole("heading", { level: 1, name: "Xabar yuborish" })).toBeInTheDocument();
    expect(screen.getByText("Tizim ichidagi foydalanuvchilarga va mijozlarga bildirishnoma")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Bildirishnomalar" })).not.toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Xabar yuborish formasi" })).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Xabar yuborish bo'limlari" });
    expect(within(tabs).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Yangi xabar", "/notifications/send"],
      ["Yuborilganlar", "/notifications/sent"],
      ["SMS", "/notifications/sms"],
      ["Telegram guruhlari", "/notifications/telegram-groups"],
    ]);
    expect(within(tabs).getByRole("link", { name: "Yangi xabar" })).toHaveAttribute("aria-current", "page");
    getSpy.mockRestore();
  });

  it("previews the message as the real inbox card — title, text, category and priority chips, no actions", async () => {
    const getSpy = vi
      .spyOn(api, "get")
      .mockResolvedValue({ data: { data: { items: [], meta: { total: 0 } } } });
    const user = userEvent.setup();
    renderWithProviders(<NotificationSendPage />);

    await user.type(screen.getByRole("textbox", { name: "Sarlavha" }), "Yangi tarif");
    await user.type(screen.getByRole("textbox", { name: "Matn" }), "1-oktabrdan kuchga kiradi");

    const preview = screen.getByTestId("dispatch-preview");
    expect(within(preview).getByText("Yangi tarif")).toBeInTheDocument();
    expect(within(preview).getByText("1-oktabrdan kuchga kiradi")).toBeInTheDocument();
    expect(within(preview).getByText(/Tizim/)).toBeInTheDocument();
    // Inbox'dagidek: "Oddiy" muhimlik chip'siz, "Yuqori" — chip bilan.
    expect(within(preview).queryByText("Oddiy")).not.toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "Muhimlik" }));
    await user.click(await screen.findByRole("option", { name: "Yuqori" }));
    expect(within(preview).getByText("Yuqori")).toBeInTheDocument();
    expect(within(preview).getByText(/hozir/)).toBeInTheDocument();
    // Hali yuborilmagan xabar — o'qildi/o'chirish tugmalari yo'q.
    expect(
      within(preview).queryByRole("button", { name: /O'qilgan deb belgilash|O'chirish/ }),
    ).not.toBeInTheDocument();
    getSpy.mockRestore();
  });
});
