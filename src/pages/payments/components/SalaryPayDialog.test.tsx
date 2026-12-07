import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { CARD_LIST, admin, httpError, manager, money, superadmin } from "../../../test/cashboxCardFixtures";
import SalaryPayDialog from "./SalaryPayDialog";

/**
 * «Maosh to'lash» oynasi (ega 2026-12-07, Bepost oqimi): xodimlar `GET finance/salaries?scope=` dan (SA/admin — `main`,
 * menejer — `branch`), sukut summa — qolgan qarz, qarzdan ortig'i — ko'rinadigan avans ogohlantirishi (tasdiqda ham),
 * «Bank (kassasiz)» faqat superadminda, «Karta (Click)» — asosiy kassa kartasi (menejerda tanlov yo'q), tasdiqdan keyin
 * `POST finance/salaries/pay` + `Idempotency-Key` (natija noma'lum bo'lsa qayta yuborishda o'sha kalit).
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("../../../shared/api/api", () => ({
  api: http,
  API_TIMEOUT_MS: 20_000,
  LONG_REQUEST_TIMEOUT_MS: 120_000,
}));

const SALARIES_URL = "finance/salaries";
const PAY_URL = "finance/salaries/pay";
const CARDS_URL = "finance/cashbox/cards";

const row = (overrides: Record<string, unknown>) => ({
  user_id: "41",
  name: "Jasur Tursunov",
  role: "courier",
  phone_number: "+998901112233",
  status: "active",
  is_deleted: false,
  salary: 3_000_000,
  payment_day: 10,
  hired_at: "2026-01-05",
  payer: "hq",
  payer_explicit: null,
  branch: null,
  balance: 1_500_000,
  last_accrued_period: "2026-11",
  next_payment_date: "2026-12-10",
  last_payment: { amount: 1_000_000, date: "2026-11-10", method: "cash" },
  ...overrides,
});

const ROWS = [
  row({}),
  row({
    user_id: "52",
    name: "Dilnoza Karimova",
    role: "registrator",
    balance: -300_000,
    last_payment: null,
    branch: { id: "15", name: "Chilonzor", ownership: "own" },
  }),
  row({ user_id: "63", name: "Bobur Aliyev", role: "logist", balance: 0 }),
];

let salaryRows: unknown[] = ROWS;
let listFails = false;

const paid = (overrides: Record<string, unknown> = {}) => ({
  data: {
    statusCode: 201,
    message: "ok",
    data: {
      entry: { id: "900", user_id: "41", kind: "payment", amount: 1_500_000, balance_after: 0 },
      balance_after: 0,
      advance: false,
      idempotent: false,
      ...overrides,
    },
  },
});

beforeEach(() => {
  window.sessionStorage.clear();
  salaryRows = ROWS;
  listFails = false;
  Object.values(http).forEach((fn) => fn.mockReset());
  http.get.mockImplementation(async (url: string, config?: { params?: Record<string, string> }) => {
    if (url === SALARIES_URL) {
      if (listFails) throw httpError(500, "Internal server error");
      return {
        data: {
          statusCode: 200,
          message: "ok",
          data: { scope: config?.params?.scope ?? "main", branch_id: null, rows: salaryRows, totals: { count: 3 } },
        },
      };
    }
    if (url === CARDS_URL) return { data: { statusCode: 200, data: CARD_LIST } };
    return { data: { statusCode: 200, message: "success", data: {} } };
  });
  http.post.mockImplementation(async () => paid());
});

const renderDialog = ({
  state = superadmin,
  scope = "main",
}: { state?: never; scope?: "main" | "branch" } = {}) => {
  const onClose = vi.fn();
  renderWithProviders(<SalaryPayDialog open onClose={onClose} scope={scope} cashboxLabel="Asosiy kassa" />, {
    route: "/payments/main-cashbox",
    preloadedState: state,
  });
  return onClose;
};

const openDialog = () => screen.findByRole("dialog", { name: "Maosh to'lash" });

const chooseEmployee = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, name: RegExp) => {
  await user.click(within(dialog).getByRole("combobox", { name: /Xodim/ }));
  await user.click(await screen.findByRole("option", { name }));
};

const amountInput = (dialog: HTMLElement) => within(dialog).getByRole("textbox", { name: /Summa/ });
const amountDigits = (dialog: HTMLElement) => (amountInput(dialog) as HTMLInputElement).value.replace(/\D/g, "");

const typeAmount = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, value: string) => {
  await user.clear(amountInput(dialog));
  await user.type(amountInput(dialog), value);
};

const salaryGets = () => http.get.mock.calls.filter(([url]) => url === SALARIES_URL);
const cardGets = () => http.get.mock.calls.filter(([url]) => url === CARDS_URL);

const submitAndConfirm = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) => {
  await user.click(within(dialog).getByRole("button", { name: "To'lash" }));
  const confirm = await screen.findByRole("alertdialog", { name: "To'lovni tasdiqlang" });
  return { confirm, approve: () => user.click(within(confirm).getByRole("button", { name: "Tasdiqlash" })) };
};

describe("SalaryPayDialog — xodimlar ro'yxati va sukut summa", () => {
  it("superadmin: GET scope=main; option shows role and debt/advance; picking an employee fills the amount with the debt and shows the account", async () => {
    const user = userEvent.setup();
    renderDialog();
    const dialog = await openDialog();

    await waitFor(() => expect(salaryGets()).toHaveLength(1));
    expect(salaryGets()[0][1]).toEqual({ params: { scope: "main" } });

    await user.click(within(dialog).getByRole("combobox", { name: /Xodim/ }));
    const list = await screen.findByRole("listbox", { name: "Xodimlar" });
    expect(within(list).getAllByRole("option").map((option) => option.textContent)).toEqual([
      `Jasur TursunovKuryer · Qarz: ${money(1_500_000)}`,
      `Dilnoza KarimovaRegistrator · Chilonzor · Avans: ${money(300_000)}`,
      "Bobur AliyevLogist · Qarz yo'q",
    ]);
    await user.click(within(list).getByRole("option", { name: /Jasur Tursunov/ }));

    expect(amountDigits(dialog)).toBe("1500000");
    const account = within(dialog).getByLabelText("Jasur Tursunov maosh hisobi");
    expect(account).toHaveTextContent(money(1_500_000));
    expect(account).toHaveTextContent("Elchi xodimga qarz");
    expect(account).toHaveTextContent(`Oylik maosh${money(3_000_000)}Har oyning 10-kuni`);
    expect(account).toHaveTextContent("Keyingi maosh kuni10.12.2026");
    expect(account).toHaveTextContent(`Oxirgi to'lov${money(1_000_000)}10.11.2026`);
    expect(within(dialog).queryByText("Ortiqcha to'lov — avans")).not.toBeInTheDocument();

    // Avansdagi xodim — sukut summa bo'sh, hisobda «Avans — ortiqcha to'langan».
    await chooseEmployee(user, dialog, /Dilnoza Karimova/);
    expect(amountDigits(dialog)).toBe("");
    const advanceAccount = within(dialog).getByLabelText("Dilnoza Karimova maosh hisobi");
    expect(advanceAccount).toHaveTextContent("Avans — ortiqcha to'langan");
    expect(advanceAccount).toHaveTextContent("Hali to'lanmagan");
  });

  it("empty list: reason under the field, submit blocked", async () => {
    salaryRows = [];
    renderDialog();
    const dialog = await openDialog();

    expect(await within(dialog).findByText("Asosiy kassadan maosh to'lanadigan xodim yo'q")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "To'lash" })).toBeDisabled();
  });

  it("list error: reason + «Qayta urinish» refetches; submit blocked meanwhile", async () => {
    listFails = true;
    const user = userEvent.setup();
    renderDialog();
    const dialog = await openDialog();

    expect(await within(dialog).findByText("Xodimlar ro'yxatini yuklab bo'lmadi")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "To'lash" })).toBeDisabled();

    listFails = false;
    await user.click(within(dialog).getByRole("button", { name: "Qayta urinish" }));
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "To'lash" })).toBeEnabled());
    expect(salaryGets()).toHaveLength(2);
  });
});

describe("SalaryPayDialog — avans ogohlantirishi", () => {
  it("amount above the debt shows the excess (visible + in the confirm); «Summani … ga tenglash» brings it back", async () => {
    const user = userEvent.setup();
    renderDialog();
    const dialog = await openDialog();
    await chooseEmployee(user, dialog, /Jasur Tursunov/);

    await typeAmount(user, dialog, "2000000");
    const alert = within(dialog).getByText("Ortiqcha to'lov — avans").closest<HTMLElement>('[role="status"]');
    if (!alert) throw new Error("avans ogohlantirishi topilmadi");
    expect(alert).toHaveTextContent(`Qarzdan ${money(500_000)} ortiq`);

    const { confirm } = await submitAndConfirm(user, dialog);
    expect(confirm).toHaveTextContent(`${money(500_000)} ortiqcha — avans sifatida yoziladi`);
    expect(confirm).toHaveTextContent(`Qoldiq: ${money(1_500_000)} → ${money(-500_000)}`);
    await user.click(within(confirm).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

    await user.click(within(alert).getByRole("button", { name: `Summani ${money(1_500_000)}ga tenglash` }));
    expect(amountDigits(dialog)).toBe("1500000");
    expect(within(dialog).queryByText("Ortiqcha to'lov — avans")).not.toBeInTheDocument();
    expect(http.post).not.toHaveBeenCalled();
  });

  it("no debt (advance already): the whole amount is an advance, no «tenglash» button", async () => {
    const user = userEvent.setup();
    renderDialog();
    const dialog = await openDialog();
    await chooseEmployee(user, dialog, /Dilnoza Karimova/);

    await typeAmount(user, dialog, "100000");
    expect(within(dialog).getByText(/^Xodimda qarz yo'q — butun summa/)).toHaveTextContent(money(100_000));
    expect(within(dialog).queryByRole("button", { name: /tenglash/ })).not.toBeInTheDocument();
  });
});

describe("SalaryPayDialog — to'lov usuli", () => {
  it("superadmin (main): Naqd · Karta (Click) · Bank; bank — kassasiz hint, no card picker", async () => {
    const user = userEvent.setup();
    renderDialog();
    const dialog = await openDialog();

    expect(within(dialog).getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Naqd",
      "Karta (Click)",
      "Bank",
    ]);
    await user.click(within(dialog).getByRole("radio", { name: "Bank" }));
    expect(within(dialog).getByText(/^Bank \(kassasiz\): pul kassadan chiqmaydi/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("combobox", { name: /Qaysi kartadan/ })).not.toBeInTheDocument();

    await chooseEmployee(user, dialog, /Jasur Tursunov/);
    const { confirm, approve } = await submitAndConfirm(user, dialog);
    expect(confirm).toHaveTextContent("Bank (kassasiz)");
    expect(confirm).not.toHaveTextContent("Asosiy kassa");
    await approve();

    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(http.post.mock.calls[0][1]).toEqual({ user_id: "41", amount: 1_500_000, method: "bank" });
  });

  it("admin (main): no «Bank» option", async () => {
    renderDialog({ state: admin });
    const dialog = await openDialog();

    expect(within(dialog).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Naqd", "Karta (Click)"]);
  });
});

describe("SalaryPayDialog — yuborish va Idempotency-Key", () => {
  it("payload (named card, comment) + Idempotency-Key; success toast shows the balance after; the dialog closes", async () => {
    const user = userEvent.setup();
    const onClose = renderDialog();
    const dialog = await openDialog();
    await chooseEmployee(user, dialog, /Jasur Tursunov/);

    await user.click(within(dialog).getByRole("radio", { name: "Karta (Click)" }));
    await user.click(await within(dialog).findByRole("combobox", { name: /Qaysi kartadan/ }));
    await user.click(await screen.findByRole("option", { name: /Humo virtual/ }));
    await user.type(within(dialog).getByRole("textbox", { name: /Izoh/ }), "Dekabr maoshi");

    const { confirm, approve } = await submitAndConfirm(user, dialog);
    expect(confirm).toHaveTextContent(money(1_500_000));
    expect(confirm).toHaveTextContent("Karta (Click)");
    expect(confirm).toHaveTextContent("Asosiy kassa");
    expect(confirm).toHaveTextContent("Humo virtual");
    expect(confirm).toHaveTextContent("Jasur Tursunov");
    expect(confirm).toHaveTextContent("Dekabr maoshi");
    expect(confirm).toHaveTextContent(`Qoldiq: ${money(1_500_000)} → ${money(0)}`);
    expect(confirm).not.toHaveTextContent("ortiqcha");
    await approve();

    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    const [url, body, config] = http.post.mock.calls[0];
    expect(url).toBe(PAY_URL);
    expect(body).toEqual({ user_id: "41", amount: 1_500_000, method: "click", card_id: "2", comment: "Dekabr maoshi" });
    expect(config).toEqual({ headers: { "Idempotency-Key": expect.any(String) } });
    expect(config.headers["Idempotency-Key"]).not.toBe("");

    expect(await screen.findByText("Maosh to'landi")).toBeInTheDocument();
    expect(screen.getByText("Jasur Tursunov: maosh hisobi yopildi")).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("uncertain error keeps the key (warning toast); the retry reuses it and a replay shows the same balance info", async () => {
    http.post
      .mockRejectedValueOnce(Object.assign(new Error("Network Error"), { isAxiosError: true }))
      .mockImplementationOnce(async () => paid({ idempotent: true, balance_after: 200_000 }));
    const user = userEvent.setup();
    const onClose = renderDialog();
    const dialog = await openDialog();
    await chooseEmployee(user, dialog, /Jasur Tursunov/);

    await (await submitAndConfirm(user, dialog)).approve();
    expect(await screen.findByText("Maoshni to'lab bo'lmadi")).toBeInTheDocument();
    expect(screen.getByText(/^Server javob bermadi — to'lov o'tgan bo'lishi mumkin/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Izoh barmoq iziga kirmaydi — o'sha to'lov, o'sha kalit.
    await user.type(within(dialog).getByRole("textbox", { name: /Izoh/ }), "qayta");
    await (await submitAndConfirm(user, dialog)).approve();
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
    const firstKey = http.post.mock.calls[0][2].headers["Idempotency-Key"];
    expect(http.post.mock.calls[1][2].headers["Idempotency-Key"]).toBe(firstKey);

    expect(
      await screen.findByText(
        `Bu to'lov allaqachon yozilgan — pul ikkinchi marta chiqmadi. Jasur Tursunov: qolgan qarz ${money(200_000)}`,
      ),
    ).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);

    // Javob keldi — kalit o'chirildi: keyingi xuddi shunday to'lov yangi kalit oladi (forma tozalangan — qayta tanlanadi;
    // `onClose` bu yerda spy, oyna ochiq qoladi).
    http.post.mockImplementationOnce(async () => paid());
    await chooseEmployee(user, dialog, /Jasur Tursunov/);
    expect(amountDigits(dialog)).toBe("1500000");
    await (await submitAndConfirm(user, dialog)).approve();
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(3));
    expect(http.post.mock.calls[2][2].headers["Idempotency-Key"]).not.toBe(firstKey);
  });

  it("backend rejection: its message in the toast, the dialog stays open", async () => {
    http.post.mockRejectedValueOnce(httpError(400, "Kassada yetarli naqd yo'q"));
    const user = userEvent.setup();
    const onClose = renderDialog();
    const dialog = await openDialog();
    await chooseEmployee(user, dialog, /Jasur Tursunov/);

    await (await submitAndConfirm(user, dialog)).approve();
    expect(await screen.findByText("Kassada yetarli naqd yo'q")).toBeInTheDocument();
    expect(screen.queryByText(/^Server javob bermadi/)).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "To'lash" })).toBeEnabled();
  });

  it("amount is required and must be > 0; no employee — no request", async () => {
    const user = userEvent.setup();
    renderDialog();
    const dialog = await openDialog();

    await user.click(within(dialog).getByRole("button", { name: "To'lash" }));
    expect(await within(dialog).findByText("Xodimni tanlang")).toBeInTheDocument();
    expect(within(dialog).getByText("Summani kiriting")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(http.post).not.toHaveBeenCalled();
  });
});

describe("SalaryPayDialog — menejer (filial kassasi)", () => {
  it("GET scope=branch; Naqd · Karta (Click) only (no bank), no card picker and no cards request; click without card_id", async () => {
    const user = userEvent.setup();
    renderDialog({ state: manager, scope: "branch" });
    const dialog = await openDialog();

    await waitFor(() => expect(salaryGets()).toHaveLength(1));
    expect(salaryGets()[0][1]).toEqual({ params: { scope: "branch" } });
    expect(within(dialog).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Naqd", "Karta (Click)"]);

    await chooseEmployee(user, dialog, /Jasur Tursunov/);
    await user.click(within(dialog).getByRole("radio", { name: "Karta (Click)" }));
    expect(within(dialog).queryByRole("combobox", { name: /Qaysi kartadan/ })).not.toBeInTheDocument();
    expect(cardGets()).toHaveLength(0);

    await (await submitAndConfirm(user, dialog)).approve();
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(http.post.mock.calls[0][1]).toEqual({ user_id: "41", amount: 1_500_000, method: "click" });
  });
});
