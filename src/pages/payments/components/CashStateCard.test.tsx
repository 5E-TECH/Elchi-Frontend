import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import CashStateCard from "./CashStateCard";

/** «Kassa holati» ro'yxatidagi qator qiymati (`dt` → `dd`). */
const rowValue = (label: string) =>
  screen.getByText(label, { selector: "dt" }).closest("div")?.querySelector("dd")?.textContent ?? null;

describe("CashStateCard (qzjTMWPb)", () => {
  it("sof holat = kassa + qabul qilinishi kerak − berilishi kerak", () => {
    renderWithProviders(
      <CashStateCard cash={24_615_000} receive={9_870_000} give={13_458_000} loading={false} isError={false} />,
    );
    const card = screen.getByRole("region", { name: "Kassa holati" });
    expect(card).toHaveTextContent("21 027 000");
    expect(card).toHaveTextContent("Ijobiy");
    // Staging 2026-12-24: qatorda ko'rsatkichning o'zi — KPI kartasidagi bilan bir xil (hissa «+/−» emas).
    expect(rowValue("Qabul qilinishi kerak")).toBe("9 870 000 so'm");
    expect(rowValue("Berilishi kerak")).toBe("13 458 000 so'm");
    expect(card).not.toHaveTextContent("−13 458 000");
    expect(screen.queryByTestId("cash-state-give-negative")).toBeNull();
    expect(screen.getByRole("img", { name: /^Sof holat 21 027 000 so'm/ })).toBeInTheDocument();
  });

  it("manfiy holat — «Salbiy»", () => {
    renderWithProviders(<CashStateCard cash={100} receive={0} give={300} loading={false} isError={false} />);
    expect(screen.getByRole("region", { name: "Kassa holati" })).toHaveTextContent("Salbiy");
  });

  it("⭐ berilishi kerak manfiy (avanslar ko'p) — KPI bilan bir xil «−500 000», sof holatga qo'shiladi, izoh bor", () => {
    renderWithProviders(<CashStateCard cash={100_000} receive={0} give={-500_000} loading={false} isError={false} />);
    const card = screen.getByRole("region", { name: "Kassa holati" });
    expect(card).toHaveTextContent("600 000");
    expect(card).toHaveTextContent("Ijobiy");
    // Staging 2026-12-24: KPI «Berilishi kerak −764,8 ming», bu yerda «+764 829» edi — endi ikkalasida bir ishora.
    expect(rowValue("Berilishi kerak")).toBe("−500 000 so'm");
    expect(card).not.toHaveTextContent("+500 000");
    expect(card).not.toHaveTextContent("−−");
    expect(screen.getByTestId("cash-state-give-negative")).toHaveTextContent(
      "«Berilishi kerak» manfiy: marketlarning avansi va qarzi ularga beriladigan puldan 500 000 so'm ko'p — sof holatga qo'shiladi.",
    );
    // Izoh belgisi grafikdagi «up» qadam rangida.
    const giveRow = screen.getByText("Berilishi kerak").closest("div");
    expect(giveRow?.querySelector("dt > span")).toHaveClass("bg-chart-1");
  });

  it("xato — raqamlar va «Ijobiy» chizilmaydi (0 emas)", () => {
    renderWithProviders(<CashStateCard cash={0} receive={0} give={0} loading={false} isError onRetry={vi.fn()} />);
    expect(screen.getByText("Kassa holatini yuklab bo'lmadi")).toBeInTheDocument();
    expect(screen.queryByText("Ijobiy")).not.toBeInTheDocument();
    expect(screen.queryByText(/0 so'm/)).not.toBeInTheDocument();
  });
});
