import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { normalizeFinancialBalance } from "../lib/financialBalance";
import SettlementRanks from "./SettlementRanks";

const device = vi.hoisted(() => ({ phone: false }));

vi.mock("../../../shared/ui/primitives/date/useIsPhone", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/ui/primitives/date/useIsPhone")>()),
  useIsPhone: () => device.phone,
}));

const MARKETS = "Marketlar bilan hisob-kitob";
const COURIERS = "Kuryerlar bilan hisob-kitob";

const party = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${i + 1}`, balance: 100_000 * (count - i), user: { name: `${prefix} ${i + 1}` } }));

const render = (markets: Record<string, unknown>, couriers: Record<string, unknown> = { allCourierCashboxes: [] }) => {
  const data = normalizeFinancialBalance({ statusCode: 200, data: { main: { balance: 0 }, markets, couriers } });
  if (!data) throw new Error("normalizeFinancialBalance null qaytardi");
  return renderWithProviders(<SettlementRanks data={data} />);
};

const rowsOf = (title: string) => within(screen.getByRole("list", { name: title })).getAllByRole("listitem");

describe("SettlementRanks — marketlar va kuryerlar ro'yxati (IaMK2tf2)", () => {
  beforeEach(() => {
    device.phone = false;
  });

  const uz = (value: number) => formatMoneyLocalized(value, { language: "uz" });
  /** Qator summasining `<span>` i (rang klassi shu yerda). */
  const amountIn = (row: HTMLElement, value: number) => within(row).getByText(uz(value));
  const marketsCard = () => screen.getByRole("list", { name: MARKETS }).closest("[data-card-variant]") as HTMLElement;

  it("⭐ BeePost'dagidek (2026-12-15): summa market kassasi ishorasida — biz to'laydigan musbat yashil, bizga qarzdor manfiy qizil", () => {
    render({
      allMarketCashboxes: [
        { id: "1", balance: 4_820_000, user: { name: "Baraka Shop" } },
        { id: "2", balance: -150_000, user: { name: "Oldindan to'lagan" } },
      ],
      marketsTotalBalans: -4_670_000,
    });

    const [weOwe, owesUs] = rowsOf(MARKETS);
    expect(weOwe).toHaveTextContent("Baraka Shop");
    expect(amountIn(weOwe, 4_820_000)).toHaveClass("text-success-fg");
    expect(weOwe).not.toHaveTextContent(uz(-4_820_000));
    expect(weOwe).not.toHaveTextContent("bizga qarzdor");
    expect(owesUs).toHaveTextContent("Oldindan to'lagan");
    expect(amountIn(owesUs, -150_000)).toHaveClass("text-danger-fg");
    // Ulush |summa| / Σ|summa|: 150 000 / 4 970 000 = 3%.
    expect(within(owesUs).getByText("bizga qarzdor · 3%")).toBeInTheDocument();
  });

  it("⭐ katta avansli market (prod: beepost −500 mln) ro'yxat boshida, qizil «−» va «bizga qarzdor» bilan — oq «500 000 000» emas", () => {
    render({
      allMarketCashboxes: [
        { id: "16011", balance: -500_000_000, user: { name: "beepost" } },
        { id: "1", balance: 79_117_000, user: { name: "8810 Noyabr" } },
        { id: "2", balance: -12_005_000, user: { name: "Abror888(beepost)" } },
      ],
      marketsTotalBalans: 432_888_000,
    });

    const [first, second, third] = rowsOf(MARKETS);
    expect(first).toHaveTextContent("beepost");
    expect(amountIn(first, -500_000_000)).toHaveClass("text-danger-fg");
    expect(within(first).queryByText(uz(500_000_000))).not.toBeInTheDocument();
    expect(within(first).getByText(/^bizga qarzdor · /)).toBeInTheDocument();
    expect(amountIn(second, 79_117_000)).toHaveClass("text-success-fg");
    expect(amountIn(third, -12_005_000)).toHaveClass("text-danger-fg");
    // «Jami» — BeePost va «Marketlar bizga qarzdor» KPI dagidek `marketsTotalBalans` (+432 888 000), qizil emas.
    const total = within(marketsCard()).getByText(uz(432_888_000));
    expect(total).toHaveClass("text-text");
    expect(total).not.toHaveClass("text-danger-fg");
  });

  it("⭐ «Jami» BeePost /m-balance va shu sahifadagi «Marketlar qarzi» KPI dagidek (−Σ kassa) — to'liq ro'yxatda qatorlar yig'indisiga teskari; «eng katta N tasi» izohi yo'q", () => {
    render({
      allMarketCashboxes: [
        { id: "1", balance: 4_820_000, user: { name: "Baraka Shop" } },
        { id: "2", balance: 3_145_500, user: { name: "Nur Elektronika" } },
        { id: "3", balance: -150_000, user: { name: "Oldindan to'lagan" } },
      ],
      nonZeroCount: 3,
      truncated: false,
      // Backend jami: −(4 820 000 + 3 145 500 − 150 000).
      marketsTotalBalans: -7_815_500,
    });

    const card = marketsCard();
    const rows = rowsOf(MARKETS);
    expect(rows).toHaveLength(3);
    // Qatorlar: 4 820 000 + 3 145 500 + (−150 000) = 7 815 500 = Σ kassa; «Jami» = −7 815 500 (qizil, KPI bilan bir xil).
    expect(within(rows[0]).getByText(uz(4_820_000))).toBeInTheDocument();
    expect(within(rows[1]).getByText(uz(3_145_500))).toBeInTheDocument();
    expect(within(rows[2]).getByText(uz(-150_000))).toBeInTheDocument();
    expect(within(card).getByText("3 ta")).toBeInTheDocument();
    expect(within(card).getByText(uz(-7_815_500))).toHaveClass("text-danger-fg");
    expect(within(card).queryByText(uz(7_815_500))).not.toBeInTheDocument();
    expect(screen.queryByText(/Eng katta/)).not.toBeInTheDocument();
  });

  it("nol kassa — kulrang, «bizga qarzdor» yo'q; nol «Jami» — oddiy rang", () => {
    render({
      allMarketCashboxes: [{ id: "1", balance: 0, user: { name: "Nol market" } }],
      marketsTotalBalans: 0,
    });

    const [row] = rowsOf(MARKETS);
    expect(amountIn(row, 0)).toHaveClass("text-text-muted");
    expect(row).not.toHaveTextContent("bizga qarzdor");
    // Ikkinchi «0 so'm» — karta pastidagi «Jami».
    const total = within(marketsCard()).getAllByText(uz(0)).at(-1);
    expect(total).toHaveClass("text-text");
    expect(total).not.toHaveClass("text-success-fg");
    expect(total).not.toHaveClass("text-danger-fg");
  });

  it("⭐ sanoq `nonZeroCount` dan; kesilgan ro'yxat — «Yana ko'rsatish · N ta» ochiladigan qatorlar, keyin «eng katta N tasi» izohi", async () => {
    const user = userEvent.setup();
    render({ allMarketCashboxes: party(20, "Market"), nonZeroCount: 57, truncated: true, marketsTotalBalans: -1 });

    expect(screen.getByText("57 ta")).toBeInTheDocument();
    expect(rowsOf(MARKETS)).toHaveLength(10);
    expect(screen.queryByText(/Eng katta/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Yana ko'rsatish · 10 ta" }));

    expect(rowsOf(MARKETS)).toHaveLength(20);
    expect(screen.getByText("Eng katta 20 tasi ko'rsatilgan · jami 57 ta")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kamroq ko'rsatish" })).toHaveAttribute("aria-expanded", "true");
  });

  it("kesilgan ro'yxat sig'adigan bo'lsa — tugma yo'q, izoh darhol; sanoq kuryerlarda ham `nonZeroCount` dan", () => {
    render({ allMarketCashboxes: [] }, { allCourierCashboxes: party(5, "Kuryer"), nonZeroCount: 8, truncated: true });

    expect(rowsOf(COURIERS)).toHaveLength(5);
    expect(screen.getByText("8 ta")).toBeInTheDocument();
    expect(screen.getByText("Eng katta 5 tasi ko'rsatilgan · jami 8 ta")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Yana ko'rsatish/ })).not.toBeInTheDocument();
  });

  it("telefonda (maket) — 3 qator va «Yana ko'rsatish · 3 ta»; eski javobda sanoq yuklangan qatorlardan, izoh yo'q", async () => {
    device.phone = true;
    const user = userEvent.setup();
    render({ allMarketCashboxes: party(6, "Market"), marketsTotalBalans: -1 });

    expect(screen.getByText("6 ta")).toBeInTheDocument();
    expect(rowsOf(MARKETS)).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: "Yana ko'rsatish · 3 ta" }));

    expect(rowsOf(MARKETS)).toHaveLength(6);
    expect(screen.queryByText(/Eng katta/)).not.toBeInTheDocument();
  });
});
