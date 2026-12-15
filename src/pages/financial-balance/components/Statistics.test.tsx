import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { normalizeFinancialBalance } from "../lib/financialBalance";
import Statistics from "./Statistics";

/** Backend `financial-balanse` javobi: `marketsTotalBalans` IMZOLI (−Σ market kassalari). */
const render = (marketsTotalBalans: number, main: number, chainReceivable: number) => {
  const data = normalizeFinancialBalance({
    statusCode: 200,
    data: {
      currentSituation: main + chainReceivable + marketsTotalBalans,
      main: { balance: main },
      chain: { chainReceivable, providerReceivable: 0 },
      markets: { marketsTotalBalans },
      couriers: { couriersTotalBalanse: 0 },
    },
  });
  if (!data) throw new Error("normalizeFinancialBalance null qaytardi");
  return renderWithProviders(<Statistics data={data} updatedAt={Date.UTC(2026, 11, 15, 12)} />);
};

describe("Balans tarkibi — marketlar imzoli (2026-12-15)", () => {
  it("odatiy holat: marketlarga qarzmiz — «Kimga tegishli» da qizil «Marketlar qarzi», ikkala chiziq teng", () => {
    render(-12_000_000, 24_000_000, 8_000_000);

    expect(screen.getByText("Kassa va yo'ldagi pul")).toBeInTheDocument();
    expect(screen.getByText("Marketlarniki va bizniki")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: /^Kimga tegishli: Marketlar qarzi −12 000 000 so'm \(.+\), Umumiy balans 20 000 000 so'm \(.+\)$/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Pul qayerda: / }).getAttribute("aria-label")).not.toContain("Marketlar");
    // Qiymat qizil (qator `text-danger-fg` — ichki `max-md:hidden` span'ning otasi).
    expect(screen.getAllByText("−12 000 000 so'm")[0].parentElement).toHaveClass("text-danger-fg");
    expect(screen.queryByText("Marketlar bizga qarzdor")).not.toBeInTheDocument();
    // Ikkala blok sarlavhasi va izoh — bir xil jami (kassa + yo'ldagi pul = marketlar qarzi + umumiy balans).
    expect(screen.getByRole("heading", { name: "Pul qayerda" }).parentElement?.nextElementSibling).toHaveTextContent(
      "32 000 000 so'm",
    );
    expect(screen.getByRole("heading", { name: "Kimga tegishli" }).parentElement?.nextElementSibling).toHaveTextContent(
      "32 000 000 so'm",
    );
    expect(screen.getByText(/^Ikkala chiziq bir xil — 32 000 000 so'm/)).toBeInTheDocument();
  });

  it("avanslar ko'p (marketlar bizga qarzdor): bo'lak «Pul qayerda» da, «Kimga tegishli» da marketlar qarzi yo'q, tenglik saqlanadi", () => {
    render(1_348_889, 1_000_000, 2_000_000);

    expect(screen.getByText("Kassa, yo'ldagi pul va marketlarning bizga qarzi")).toBeInTheDocument();
    expect(screen.getByText("Hammasi bizniki")).toBeInTheDocument();
    expect(screen.getAllByText("1 348 889 so'm")[0].parentElement).not.toHaveClass("text-danger-fg");
    expect(
      screen.getByRole("img", { name: /^Pul qayerda: .*Marketlar bizga qarzdor 1 348 889 so'm/ }),
    ).toBeInTheDocument();
    const owner = screen.getByRole("img", { name: /^Kimga tegishli: / }).getAttribute("aria-label") ?? "";
    expect(owner).not.toContain("Marketlar qarzi");
    expect(owner).toMatch(/^Kimga tegishli: Umumiy balans 4 348 889 so'm \(100/);
    expect(screen.queryByText("Marketlar qarzi")).not.toBeInTheDocument();
    expect(screen.queryByText(/−1 348 889/)).not.toBeInTheDocument();
    // «Pul qayerda» jami = kassa + yo'ldagi pul + marketlar qarzi = umumiy balans; ikkala sarlavha va izoh bir xil.
    expect(screen.getByRole("heading", { name: "Pul qayerda" }).parentElement?.nextElementSibling).toHaveTextContent(
      "4 348 889 so'm",
    );
    expect(screen.getByRole("heading", { name: "Kimga tegishli" }).parentElement?.nextElementSibling).toHaveTextContent(
      "4 348 889 so'm",
    );
    expect(screen.getByText(/^Ikkala chiziq bir xil — 4 348 889 so'm/)).toBeInTheDocument();
  });
});
