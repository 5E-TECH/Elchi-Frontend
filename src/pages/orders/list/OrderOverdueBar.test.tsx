import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import OrderOverdueBar from "./OrderOverdueBar";

/** Ega 2026-12-23 — «Limitdan oshganlar» paneli: muddat (24 · 48 limit · 72) va «Qayerda» chiplari, yopish. */
describe("OrderOverdueBar", () => {
  const setup = (holder: "" | "BRANCH" = "") => {
    const handlers = { onHoursChange: vi.fn(), onHolderChange: vi.fn(), onClose: vi.fn() };
    renderWithProviders(<OrderOverdueBar hours={48} holder={holder} {...handlers} />);
    return handlers;
  };

  it("sarlavha, limit izohi va tanlangan chiplar", () => {
    setup("BRANCH");
    expect(screen.getByRole("heading", { name: "Limitdan oshganlar" })).toBeInTheDocument();
    expect(screen.getByText(/limit — 48 soat/)).toBeInTheDocument();
    const hours = screen.getByRole("group", { name: "Muddat" });
    expect(hours).toHaveTextContent("24 soatdan ko'p");
    expect(screen.getByRole("button", { name: "48 soatdan ko'p (limit)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "72 soatdan ko'p" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Filialda" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Barchasi" })).toHaveAttribute("aria-pressed", "false");
    // Telefon: chip ≥ 44px.
    expect(screen.getByRole("button", { name: "Kuryerda" })).toHaveClass("max-md:h-11");
  });

  it("chiplar va «×» chaqiruvlari", async () => {
    const user = userEvent.setup();
    const handlers = setup();
    await user.click(screen.getByRole("button", { name: "72 soatdan ko'p" }));
    expect(handlers.onHoursChange).toHaveBeenCalledWith(72);
    await user.click(screen.getByRole("button", { name: "Bosh ofisda" }));
    expect(handlers.onHolderChange).toHaveBeenCalledWith("HQ");
    await user.click(screen.getByRole("button", { name: "«Limitdan oshganlar» ni yopish" }));
    expect(handlers.onClose).toHaveBeenCalled();
  });
});
