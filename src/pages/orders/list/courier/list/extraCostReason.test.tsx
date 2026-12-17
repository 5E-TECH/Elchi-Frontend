import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import SellModal from "./SellModal";
import CancelModal from "./CancelModal";
import { renderWithProviders } from "../../../../../test/test-utils";
import { isExtraCostReasonMissing } from "../../../../../entities/orders/extraCostReason";

/**
 * Ega 2026-12-17 («Ko'rinsin va majburiy»): kuryer yoki menejer qo'shimcha xarajat yozsa, sababi «Izoh» da majburiy —
 * market uni tasdiq so'rovida, ro'yxatda va xabarda ko'radi. Backend (gateway) bilan bir xil qoida: bo'shliqlarsiz
 * kamida 3 belgi. Xarajat 0 — izoh avvalgidek ixtiyoriy. Tasdiqli va tasdiqsiz marketda bir xil.
 */

const HINT = "Xarajat sababini yozing — market uni ko'radi";
const BLOCK = "Izohga xarajat sababini yozing";

const order = (approval: boolean | undefined = true) => ({
  id: "o-7",
  status: "waiting",
  total_price: 120000,
  where_deliver: "center",
  market: { name: "BeePost", ...(approval === undefined ? {} : { extra_cost_requires_approval: approval }) },
  customer: { name: "Ali Valiyev", phone_number: "+998901234567" },
  district: { name: "Asaka" },
  items: [
    { id: "i-1", quantity: 2, product: { id: "p-1", name: "Quloqchin" } },
  ],
});

const note = () => screen.getByLabelText(/^Izoh/);
const extraCost = () => screen.getByLabelText("Qo'shimcha xarajat");

describe("isExtraCostReasonMissing — backend `assertExtraCostReason` bilan bir xil", () => {
  it.each([
    [0, "", false],
    [0.4, "", false],
    [5000, "", true],
    [5000, "  a b ", true],
    [5000, "a b c", false],
    [5000, "Yo'l", false],
  ])("xarajat %s, izoh %j → yetishmaydi: %s", (amount, comment, missing) => {
    expect(isExtraCostReasonMissing(amount, comment)).toBe(missing);
  });
});

describe("Sotish oynasi — xarajat sababi majburiy", () => {
  const renderSell = (props: Partial<Parameters<typeof SellModal>[0]> = {}) =>
    renderWithProviders(
      <SellModal order={order()} open onClose={vi.fn()} onSell={vi.fn()} onPartlySell={vi.fn()} {...props} />,
    );
  const sellButton = () => screen.getByRole("button", { name: /^Sotish$/ });

  it("xarajatsiz — izoh ixtiyoriy, eslatma yo'q, sotish ochiq", async () => {
    const user = userEvent.setup();
    const onSell = vi.fn();
    renderSell({ onSell });
    expect(note()).not.toBeRequired();
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
    await user.click(sellButton());
    expect(onSell).toHaveBeenCalledWith("o-7", expect.objectContaining({ extraCost: 0, comment: "" }));
  });

  it("xarajat yozilsa — izoh majburiy, eslatma ko'rinadi, sababsiz «Sotish» o'chiq (sababi tugma yonida)", async () => {
    const user = userEvent.setup();
    const onSell = vi.fn();
    renderSell({ onSell });
    await user.type(extraCost(), "10000");

    expect(note()).toBeRequired();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(note()).toHaveAttribute("placeholder", "Masalan: mijoz manzilni o'zgartirdi");
    expect(sellButton()).toBeDisabled();
    expect(sellButton()).toHaveAccessibleDescription(BLOCK);

    // 2 belgi — hali yetarli emas (backend ham 400 qaytaradi).
    await user.type(note(), "ab");
    expect(sellButton()).toBeDisabled();

    await user.type(note(), "c — mijoz kutdirdi");
    expect(sellButton()).toBeEnabled();
    await user.click(sellButton());
    expect(onSell).toHaveBeenCalledWith(
      "o-7",
      expect.objectContaining({ extraCost: 10000, comment: "abc — mijoz kutdirdi" }),
    );
  });

  it("tasdiqsiz marketda ham sabab majburiy (market uni xabarda ko'radi)", async () => {
    const user = userEvent.setup();
    const onSell = vi.fn();
    renderSell({ onSell, order: order(false) });
    await user.type(extraCost(), "5000");
    expect(sellButton()).toBeDisabled();
    await user.type(note(), "Qavatga ko'tarildi");
    await user.click(sellButton());
    expect(onSell).toHaveBeenCalledWith("o-7", expect.objectContaining({ comment: "Qavatga ko'tarildi" }));
  });

  it("qisman sotishda ham: xarajat + sababsiz — «Sotish» o'chiq; sabab yozilgach yuboriladi", async () => {
    const user = userEvent.setup();
    const onPartlySell = vi.fn();
    renderSell({ onPartlySell });
    await user.click(screen.getByRole("switch", { name: /Qisman sotish/ }));
    await user.click(screen.getByRole("button", { name: "Quloqchin sonini kamaytirish" }));
    await user.type(screen.getByLabelText(/^To'lov summasi/), "60000");
    await user.type(extraCost(), "7000");
    expect(sellButton()).toBeDisabled();

    await user.type(note(), "Bitta qaytarildi");
    await user.click(sellButton());
    expect(onPartlySell).toHaveBeenCalledWith(
      "o-7",
      expect.objectContaining({ extraCost: 7000, comment: "Bitta qaytarildi" }),
    );
  });
});

describe("Bekor qilish oynasi — xarajat sababi majburiy", () => {
  const renderCancel = (props: Partial<Parameters<typeof CancelModal>[0]> = {}) =>
    renderWithProviders(<CancelModal order={order()} open onClose={vi.fn()} onCancel={vi.fn()} {...props} />);
  const submit = () => screen.getAllByRole("button", { name: /^Bekor qilish$/ }).at(-1)!;
  const chooseReason = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("combobox", { name: /^Sabab/ }));
    await user.click(await screen.findByRole("option", { name: "Mijoz rad etdi" }));
  };

  it("xarajatsiz — izoh ixtiyoriy (sabab tanlansa yetarli)", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderCancel({ onCancel });
    await chooseReason(user);
    expect(note()).not.toBeRequired();
    await user.click(submit());
    expect(onCancel).toHaveBeenCalledWith("o-7", { reason: "CUSTOMER_REFUSED", comment: "", extraCost: 0 });
  });

  it("xarajat yozilsa — izoh majburiy: sababsiz o'chiq va sababi tugma yonida; yozilgach yuboriladi", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderCancel({ onCancel });
    await chooseReason(user);
    await user.type(extraCost(), "15000");

    expect(note()).toBeRequired();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    expect(submit()).toHaveAccessibleDescription(BLOCK);

    await user.type(note(), "Ikki marta borildi");
    expect(submit()).toBeEnabled();
    await user.click(submit());
    expect(onCancel).toHaveBeenCalledWith("o-7", {
      reason: "CUSTOMER_REFUSED",
      comment: "Ikki marta borildi",
      extraCost: 15000,
    });
  });
});
