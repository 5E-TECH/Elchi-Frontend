import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { superadmin } from "../../../test/cashboxCardFixtures";
import CashboxFormPopup, { type CashboxFormPayload } from "./CashboxFormPopup";

/**
 * «Kassadan xarajat» dagi «Maosh» kategoriyasi (ega 2026-12-07, maket `superadmin-balance-entry-dialog-salary`):
 * `ledger_category: "salary"` kategoriya tanlansa — xarajat yozilmaydi (saqlash bloklanadi, backend ham 400), maydon
 * ostida ogohlantirish va «Maosh to'lash» tugmasi: oyna yopiladi va `onSalaryCategory` (asosiy kassa maosh oynasini
 * ochadi). Boshqa kategoriya — avvalgidek.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("../../../shared/api/api", () => ({
  api: http,
  API_TIMEOUT_MS: 20_000,
  LONG_REQUEST_TIMEOUT_MS: 120_000,
}));

const CATEGORIES_URL = "finance/cashbox/expense-categories";

const category = (id: string, name: string, ledgerCategory: string | null) => ({
  id,
  name,
  description: null,
  sort_order: Number(id),
  ledger_category: ledgerCategory,
  is_deleted: false,
});

beforeEach(() => {
  Object.values(http).forEach((fn) => fn.mockReset());
  http.get.mockImplementation(async (url: string) => {
    if (url === CATEGORIES_URL) {
      return {
        data: {
          statusCode: 200,
          message: "Xarajat kategoriyalari",
          data: { items: [category("2", "Yoqilg'i", "fuel"), category("7", "Maosh", "salary")] },
        },
      };
    }
    if (url === "finance/receipt-settings") {
      return { data: { statusCode: 200, message: "ok", data: { manual_expense: { photo_required: false, ai_enabled: false } } } };
    }
    return { data: { statusCode: 200, message: "success", data: {} } };
  });
});

const renderSpend = ({ withSalaryAction = true } = {}) => {
  const onClose = vi.fn();
  const onSalaryCategory = vi.fn();
  const onSubmit = vi.fn<(data: CashboxFormPayload) => void>();
  renderWithProviders(
    <CashboxFormPopup
      isOpen
      onClose={onClose}
      variant="spend"
      title="Kassadan xarajat"
      description="Chiqim operatsiyasi · Asosiy kassa"
      submitLabel="Xarajatni saqlash"
      sourceTypes={[
        { id: "cash", name: "Naqd" },
        { id: "click", name: "Karta (Click)" },
      ]}
      requireType
      confirm={{ title: "Xarajatni tasdiqlang", cashboxLabel: "Asosiy kassa" }}
      onSubmit={onSubmit}
      onSalaryCategory={withSalaryAction ? onSalaryCategory : undefined}
    />,
    { route: "/payments/main-cashbox", preloadedState: superadmin },
  );
  return { onClose, onSalaryCategory, onSubmit };
};

const chooseCategory = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
  const dialog = await screen.findByRole("dialog", { name: "Kassadan xarajat" });
  await user.click(within(dialog).getByRole("combobox", { name: /Xarajat kategoriyasi/ }));
  await user.click(await screen.findByRole("option", { name }));
  return dialog;
};

describe("Kassadan xarajat — «Maosh» kategoriyasi maosh oynasiga yo'naltiradi", () => {
  it("salary category: notice + «Maosh to'lash», submit blocked; the button closes the popup and calls onSalaryCategory", async () => {
    const user = userEvent.setup();
    const { onClose, onSalaryCategory, onSubmit } = renderSpend();

    const dialog = await chooseCategory(user, /^Maosh/);
    const notice = within(dialog).getByText("Maosh bu oynada to'lanmaydi").closest<HTMLElement>('[role="status"]');
    if (!notice) throw new Error("ogohlantirish (role=status) topilmadi");
    expect(notice).toHaveTextContent(/«Maosh to'lash» orqali to'lanadi/);

    const save = within(dialog).getByRole("button", { name: "Xarajatni saqlash" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription(/Maosh bu oynada to'lanmaydi/);

    await user.type(within(dialog).getByLabelText(/^Summa/), "150000");
    await user.click(within(dialog).getByRole("radio", { name: "Naqd" }));
    await user.click(save);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(within(notice).getByRole("button", { name: "Maosh to'lash" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSalaryCategory).toHaveBeenCalledTimes(1);
    expect(http.patch).not.toHaveBeenCalled();
  });

  it("another category: no notice, submit works as before", async () => {
    const user = userEvent.setup();
    renderSpend();

    const dialog = await chooseCategory(user, /^Yoqilg'i/);
    expect(within(dialog).queryByText("Maosh bu oynada to'lanmaydi")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Xarajatni saqlash" })).toBeEnabled();
  });

  it("without onSalaryCategory: the notice has no button but submit is still blocked", async () => {
    const user = userEvent.setup();
    renderSpend({ withSalaryAction: false });

    const dialog = await chooseCategory(user, /^Maosh/);
    expect(within(dialog).getByText("Maosh bu oynada to'lanmaydi")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Maosh to'lash" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Xarajatni saqlash" })).toBeDisabled();
  });
});
