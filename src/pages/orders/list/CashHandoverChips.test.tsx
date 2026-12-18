import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import CashHandoverChips from "./CashHandoverChips";
import { canFilterCashHandover, parseCashHandoverFilter } from "../../../entities/orders/handover";

describe("ega 2026-12-18 — «Pul holati» chiplari (kuryer ro'yxati)", () => {
  it("⭐ Barchasi · Topshirilmagan · Qisman topshirilgan · Topshirilgan; tanlangani aria-pressed, bosilsa qiymat", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<CashHandoverChips value="open" onChange={onChange} />);

    const group = screen.getByRole("group", { name: "Pul holati" });
    const buttons = Array.from(group.querySelectorAll("button"));
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Barchasi",
      "Topshirilmagan",
      "Qisman topshirilgan",
      "Topshirilgan",
    ]);
    expect(screen.getByRole("button", { name: "Topshirilmagan" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Barchasi" })).toHaveAttribute("aria-pressed", "false");

    await user.click(screen.getByRole("button", { name: "Topshirilgan" }));
    expect(onChange).toHaveBeenLastCalledWith("handed");
    await user.click(screen.getByRole("button", { name: "Barchasi" }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("URL qiymati: kichik harf va bo'shliqsiz; noma'lumi — filtr yo'q; rollar backend bilan bir xil", () => {
    expect(parseCashHandoverFilter(" Partial ")).toBe("partial");
    expect(parseCashHandoverFilter("paid")).toBe("");
    expect(parseCashHandoverFilter(undefined)).toBe("");
    for (const role of ["courier", "manager", "branch", "superadmin", "admin"]) {
      expect(canFilterCashHandover(role), role).toBe(true);
    }
    for (const role of ["registrator", "market", "operator", null]) {
      expect(canFilterCashHandover(role), String(role)).toBe(false);
    }
  });
});
