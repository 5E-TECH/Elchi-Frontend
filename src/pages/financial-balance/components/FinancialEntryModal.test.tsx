import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  isPending: false,
  onClose: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock("../../../entities/payments/financeCoverage", () => ({
  useFinanceCoverage: () => ({
    createFinancialBalanceEntry: { mutate: mocks.mutate, isPending: mocks.isPending },
  }),
}));

// «Maosh» chipi — `entities/salary` (`GET finance/salaries`, `POST finance/salaries/pay`) haqiqiy, faqat HTTP soxta.
vi.mock("../../../shared/api/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/api/api")>()),
  api: { get: mocks.get, post: mocks.post },
}));

import FinancialEntryModal from "./FinancialEntryModal";

/**
 * «Yozuv qo'shish» (GtAoqHlk) — dizayn v2 oynasi (`superadmin-balance-entry-dialog`).
 * Xulq tekshiruvlari v1 dagidek: payload AYNAN `{amount, source_type, comment}`, ishora, Idempotency-Key
 * (qayta urinishda o'sha kalit), validatsiya, server/tarmoq xatosi oynada, yuborilayotganda yopilmaydi.
 * Ega 2026-12-07: «Maosh» — faqat superadmin, daftar yozuvi emas, tanlangan xodimga BANK orqali maosh to'lovi.
 */

const open = (role: string | null = "superadmin") =>
  renderWithProviders(<FinancialEntryModal open onClose={mocks.onClose} />, {
    preloadedState: { role: { id: `${role}-1`, role, region: null, name: role } } as never,
  });
const dialog = () => screen.getByRole("dialog", { name: "Qo'lda yozuv qo'shish" });
const amountInput = () => within(dialog()).getByLabelText(/^Summa/);
const commentInput = () => within(dialog()).getByLabelText(/^Izoh/);
const chipLabels = () =>
  within(dialog())
    .getAllByRole("button")
    .filter((button) => button.hasAttribute("aria-pressed"))
    .map((button) => button.textContent);

/** `GET finance/salaries?scope=main` — maoshini HQ to'laydigan xodimlar (o'chirilgani tanlanmaydi). */
const salaryRow = (userId: string, name: string, role: string, balance: number, extra: Record<string, unknown> = {}) => ({
  user_id: userId,
  name,
  role,
  phone_number: "+998901112233",
  status: "active",
  is_deleted: false,
  salary: 3000000,
  payment_day: 10,
  hired_at: "2026-01-10",
  payer: "hq",
  payer_explicit: null,
  branch: null,
  balance,
  last_accrued_period: "2026-11",
  next_payment_date: "2026-12-10",
  last_payment: null,
  ...extra,
});
const SALARY_LIST = {
  statusCode: 200,
  message: "salaries",
  data: {
    scope: "main",
    branch_id: null,
    rows: [
      salaryRow("91", "Kamola Rustamova", "registrator", 1500000),
      salaryRow("92", "Jasur Logist", "logist", -100000),
      salaryRow("93", "Eski Xodim", "courier", 0, { is_deleted: true }),
    ],
    totals: { count: 3, balance: 1400000, debt: 1500000 },
  },
};

const payResult = (extra: Record<string, unknown> = {}) => ({
  data: {
    statusCode: 200,
    message: "paid",
    data: {
      entry: { id: "501", user_id: "91", kind: "payment", amount: -1000000, balance_after: 500000 },
      balance_after: 500000,
      advance: false,
      idempotent: false,
      ...extra,
    },
  },
});

const httpError = (status: number | null, message = "xato") =>
  Object.assign(new Error(message), {
    isAxiosError: true,
    ...(status === null ? {} : { response: { status, data: { statusCode: status, message } } }),
  });

beforeEach(() => {
  mocks.mutate.mockReset();
  mocks.onClose.mockReset();
  mocks.isPending = false;
  mocks.post.mockReset();
  mocks.get.mockReset().mockImplementation((url: string) =>
    url === "finance/salaries"
      ? Promise.resolve({ data: SALARY_LIST })
      : Promise.reject(new Error(`kutilmagan so'rov: ${url}`)),
  );
});

describe("FinancialEntryModal — qo'lda yozuv (GtAoqHlk)", () => {
  it("qo'lda chiqim: payload AYNAN {amount, source_type, comment}, summa manfiy, Idempotency-Key bilan", () => {
    open();
    fireEvent.change(amountInput(), { target: { value: "50 000" } });
    fireEvent.change(commentInput(), { target: { value: "  Ofis ijarasi  " } });
    // «Balansga ta'siri» — ishorali (haqiqiy minus), uz «so'm».
    expect(within(dialog()).getByRole("status")).toHaveTextContent(/^Balansga ta'siri: −50 000 so'm$/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    const [{ data, idempotencyKey }] = mocks.mutate.mock.calls[0] as [{ data: unknown; idempotencyKey: string }];
    expect(data).toStrictEqual({ amount: -50000, source_type: "manual_expense", comment: "Ofis ijarasi" });
    expect(idempotencyKey).toEqual(expect.any(String));
  });

  it("qo'lda kirim musbat; tuzatishda yo'nalishni operator tanlaydi", () => {
    open();
    fireEvent.change(amountInput(), { target: { value: "1000" } });
    fireEvent.change(commentInput(), { target: { value: "Qaytim" } });

    fireEvent.click(within(dialog()).getByRole("button", { name: "Qo'lda kirim" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));
    expect((mocks.mutate.mock.calls[0][0] as { data: { amount: number } }).data.amount).toBe(1000);

    fireEvent.click(within(dialog()).getByRole("button", { name: "Tuzatish" }));
    fireEvent.click(within(dialog()).getByRole("radio", { name: "Kirim (+)" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));
    expect(mocks.mutate.mock.calls[1][0]).toMatchObject({ data: { amount: 1000, source_type: "correction" } });
  });

  it("yo'nalish segmenti doim ko'rinadi: qat'iy manbada tanlangan va o'chiq, tuzatishda faol", () => {
    open();
    const income = () => within(dialog()).getByRole("radio", { name: "Kirim (+)" });
    const expense = () => within(dialog()).getByRole("radio", { name: "Chiqim (−)" });

    // Sukut — qo'lda chiqim: chiqim tanlangan, ikkalasi o'chiq.
    expect(expense()).toHaveAttribute("aria-checked", "true");
    expect(income()).toBeDisabled();
    expect(expense()).toBeDisabled();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Qo'lda kirim" }));
    expect(income()).toHaveAttribute("aria-checked", "true");
    expect(income()).toBeDisabled();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Tuzatish" }));
    expect(within(dialog()).getByRole("button", { name: "Tuzatish" })).toHaveAttribute("aria-pressed", "true");
    expect(income()).toBeEnabled();
    expect(expense()).toBeEnabled();
  });

  it("⭐ yKhhqPLE: «Qo'lda chiqim / kirim» — kassa harakati daftarga o'zi yozilishi haqida ogohlantirish; boshqa turlarda yo'q", () => {
    open();
    const cashboxNote = () => within(dialog()).queryByTestId("cashbox-auto-note");
    const TEXT = "Kassa kirim/chiqimi daftarga avtomatik yoziladi — bu yerda faqat kassaga tegmaydigan yozuvlarni kiriting.";
    // Sukut — «Qo'lda chiqim».
    expect(cashboxNote()).toHaveTextContent(TEXT);
    expect(within(dialog()).getAllByRole("note")).toHaveLength(1);
    // «Maosh» — o'rniga bank to'lovi izohi.
    fireEvent.click(within(dialog()).getByRole("button", { name: "Maosh" }));
    expect(cashboxNote()).not.toBeInTheDocument();
    expect(within(dialog()).getByRole("note")).toHaveTextContent("Bank orqali maosh to'lovi — kassaga tegmaydi.");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Tuzatish" }));
    expect(within(dialog()).queryByRole("note")).not.toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Qo'lda kirim" }));
    expect(cashboxNote()).toHaveTextContent(TEXT);
  });

  it("chiplar maket tartibida va matnida (MANUAL_ENTRY_SOURCES): superadmin — «Maosh» bilan", () => {
    open("superadmin");
    expect(chipLabels()).toEqual(["Qo'lda chiqim", "Qo'lda kirim", "Hisob-fakturalar", "Maosh", "Tuzatish"]);
  });

  it.each(["admin", null])("%s — «Maosh» chipi yo'q (bank to'lovi faqat superadmin), xodimlar so'ralmaydi", (role) => {
    open(role);
    expect(chipLabels()).toEqual(["Qo'lda chiqim", "Qo'lda kirim", "Hisob-fakturalar", "Tuzatish"]);
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("summa yoki sabab bo'lmasa yuborilmaydi", () => {
    open();
    expect(within(dialog()).getByText("Sababini yozing — kamida 3 belgi.")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));

    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(within(dialog()).getByText("Summani kiriting")).toBeInTheDocument();
    expect(within(dialog()).getByText("Sababini yozing (kamida 3 belgi)")).toBeInTheDocument();
  });

  it("server xatosi oynada ko'rinadi, oyna yopilmaydi", () => {
    mocks.mutate.mockImplementation((_vars: unknown, options: { onError: (e: unknown) => void }) =>
      options.onError(
        new AxiosError("Request failed with status code 400", "ERR_BAD_REQUEST", undefined, undefined, {
          status: 400,
          data: { message: "property foo should not exist" },
        } as AxiosResponse),
      ),
    );
    open();
    fireEvent.change(amountInput(), { target: { value: "1000" } });
    fireEvent.change(commentInput(), { target: { value: "Ijara" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));

    expect(within(dialog()).getByRole("alert")).toHaveTextContent("property foo should not exist");
    expect(mocks.onClose).not.toHaveBeenCalled();
  });

  it("tarmoq xatosi: oynada xom \"Network Error\" emas, \"Tarmoq xatosi\"; qayta urinish o'sha kalit bilan", () => {
    mocks.mutate.mockImplementationOnce((_vars: unknown, options: { onError: (e: unknown) => void }) =>
      options.onError(new AxiosError("Network Error", "ERR_NETWORK")),
    );
    open();
    fireEvent.change(amountInput(), { target: { value: "1000" } });
    fireEvent.change(commentInput(), { target: { value: "Ijara" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));

    const alert = within(dialog()).getByRole("alert");
    expect(alert).toHaveTextContent("Tarmoq xatosi");
    expect(alert).not.toHaveTextContent("Network Error");

    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));
    const [first, second] = mocks.mutate.mock.calls.map((call) => call[0] as { idempotencyKey: string });
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
  });

  it("muvaffaqiyatdan keyin oyna yopiladi va keyingi yozuv YANGI kalit oladi", () => {
    mocks.mutate.mockImplementation((_vars: unknown, options: { onSuccess: () => void }) => options.onSuccess());
    open();
    fireEvent.change(amountInput(), { target: { value: "1000" } });
    fireEvent.change(commentInput(), { target: { value: "Ijara" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));
    expect(mocks.onClose).toHaveBeenCalledTimes(1);

    fireEvent.change(amountInput(), { target: { value: "2000" } });
    fireEvent.change(commentInput(), { target: { value: "Kommunal" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));
    const [first, second] = mocks.mutate.mock.calls.map((call) => call[0] as { idempotencyKey: string });
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it("yuborilayotganda: «Saqlash» qayta yubormaydi, «Bekor qilish» o'chiq, oyna yopilmaydi", () => {
    mocks.isPending = true;
    open();
    fireEvent.change(amountInput(), { target: { value: "1000" } });
    fireEvent.change(commentInput(), { target: { value: "Ijara" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Saqlash" }));

    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(within(dialog()).getByRole("button", { name: "Bekor qilish" })).toBeDisabled();
    fireEvent.keyDown(dialog(), { key: "Escape" });
    expect(mocks.onClose).not.toHaveBeenCalled();
  });
});

describe("FinancialEntryModal — «Maosh»: bank orqali maosh to'lovi (ega 2026-12-07)", () => {
  const openSalary = async (user: ReturnType<typeof userEvent.setup>) => {
    open("superadmin");
    await user.click(within(dialog()).getByRole("button", { name: "Maosh" }));
  };
  const pickEmployee = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
    await user.click(within(dialog()).getByRole("combobox", { name: /^Xodim/ }));
    await user.click(await screen.findByRole("option", { name }));
  };

  it("xodim, summa, izoh → tasdiq → `POST finance/salaries/pay` (method bank, Idempotency-Key); daftarga yozilmaydi", async () => {
    mocks.post.mockResolvedValue(payResult());
    const user = userEvent.setup();
    await openSalary(user);

    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith("finance/salaries", { params: { scope: "main" } }));
    // Yo'nalish segmenti yo'q (to'lov — doim chiqim), «Saqlash» o'rniga «To'lash».
    expect(within(dialog()).queryByRole("radio", { name: "Kirim (+)" })).not.toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "Saqlash" })).not.toBeInTheDocument();

    // Tekshiruv: xodim va summa majburiy, izoh ixtiyoriy.
    await user.click(within(dialog()).getByRole("button", { name: "To'lash" }));
    expect(within(dialog()).getByText("Maosh kimga to'lanishini tanlang")).toBeInTheDocument();
    expect(within(dialog()).getByText("Summani kiriting")).toBeInTheDocument();
    expect(within(dialog()).queryByText("Sababini yozing (kamida 3 belgi)")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    // O'chirilgan xodim ro'yxatda yo'q; variantda rol va qoldiq.
    await user.click(within(dialog()).getByRole("combobox", { name: /^Xodim/ }));
    expect(await screen.findByRole("option", { name: /Kamola Rustamova/ })).toHaveTextContent(
      "Ro'yxatchi · Kompaniya qarzi: 1 500 000 so'm",
    );
    expect(screen.getByRole("option", { name: /Jasur Logist/ })).toHaveTextContent("Avans: 100 000 so'm");
    expect(screen.queryByRole("option", { name: /Eski Xodim/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: /Kamola Rustamova/ }));
    expect(dialog()).toHaveTextContent("Kompaniya qarzi: 1 500 000 so'm");

    fireEvent.change(amountInput(), { target: { value: "1 000 000" } });
    fireEvent.change(commentInput(), { target: { value: "  Noyabr maoshi " } });
    expect(within(dialog()).getByRole("status")).toHaveTextContent("−1 000 000 so'm");
    await user.click(within(dialog()).getByRole("button", { name: "To'lash" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "Maosh to'lovini tasdiqlang" });
    expect(confirmDialog).toHaveTextContent("Bank orqali — kassaga tegmaydi.");
    expect(confirmDialog).toHaveTextContent("1 000 000");
    expect(confirmDialog).toHaveTextContent("Kamola Rustamova");
    expect(confirmDialog).toHaveTextContent("Bank");
    expect(confirmDialog).toHaveTextContent("Kompaniya qarzi: 500 000 so'm");
    expect(confirmDialog).toHaveTextContent("Noyabr maoshi");
    expect(mocks.post).not.toHaveBeenCalled();

    await user.click(within(confirmDialog).getByRole("button", { name: "To'lash" }));

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1));
    expect(mocks.post).toHaveBeenCalledWith(
      "finance/salaries/pay",
      { user_id: "91", amount: 1000000, method: "bank", comment: "Noyabr maoshi" },
      { headers: { "Idempotency-Key": expect.any(String) } },
    );
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(await screen.findByText("Maosh to'landi")).toBeInTheDocument();
    expect(screen.getByText("Kamola Rustamova · 1 000 000 so'm · Bank")).toBeInTheDocument();
    await waitFor(() => expect(mocks.onClose).toHaveBeenCalledTimes(1));
  });

  it("izohsiz — `comment` yuborilmaydi; qoldiqdan ortiq — tasdiqda «Avans», xabarda avans izohi", async () => {
    mocks.post.mockResolvedValue(payResult({ balance_after: -300000, advance: true }));
    const user = userEvent.setup();
    await openSalary(user);
    await pickEmployee(user, /Jasur Logist/);
    fireEvent.change(amountInput(), { target: { value: "200000" } });
    await user.click(within(dialog()).getByRole("button", { name: "To'lash" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "Maosh to'lovini tasdiqlang" });
    expect(confirmDialog).toHaveTextContent("Avans: 300 000 so'm");
    await user.click(within(confirmDialog).getByRole("button", { name: "To'lash" }));

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        "finance/salaries/pay",
        { user_id: "92", amount: 200000, method: "bank" },
        { headers: { "Idempotency-Key": expect.any(String) } },
      ),
    );
    expect(await screen.findByText(/Qoldiqdan ortiq to'landi — xodim avans oldi\./)).toBeInTheDocument();
  });

  it("javob kelmadi (504) — xato tasdiq ichida, qayta bosish O'SHA kalit bilan; takror — «allaqachon yozilgan»", async () => {
    mocks.post.mockRejectedValueOnce(httpError(504)).mockResolvedValue(payResult({ idempotent: true }));
    const user = userEvent.setup();
    await openSalary(user);
    await pickEmployee(user, /Kamola Rustamova/);
    fireEvent.change(amountInput(), { target: { value: "500000" } });
    await user.click(within(dialog()).getByRole("button", { name: "To'lash" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "Maosh to'lovini tasdiqlang" });
    await user.click(within(confirmDialog).getByRole("button", { name: "To'lash" }));
    expect(
      await within(confirmDialog).findByText("Javob kelmadi. Qayta bosing — to'lov ikki marta yozilmaydi."),
    ).toBeInTheDocument();
    expect(mocks.onClose).not.toHaveBeenCalled();

    await user.click(within(confirmDialog).getByRole("button", { name: "To'lash" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
    const keyOf = (call: number) =>
      (mocks.post.mock.calls[call][2] as { headers: Record<string, string> }).headers["Idempotency-Key"];
    expect(keyOf(1)).toBe(keyOf(0));
    expect(await screen.findByText("Bu to'lov allaqachon yozilgan edi")).toBeInTheDocument();
    await waitFor(() => expect(mocks.onClose).toHaveBeenCalledTimes(1));
  });

  it("backend rad etsa (400) — tasdiq ichida backend matni, oyna yopilmaydi", async () => {
    mocks.post.mockRejectedValue(httpError(400, "Maoshni filial to'laydi"));
    const user = userEvent.setup();
    await openSalary(user);
    await pickEmployee(user, /Kamola Rustamova/);
    fireEvent.change(amountInput(), { target: { value: "500000" } });
    await user.click(within(dialog()).getByRole("button", { name: "To'lash" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "Maosh to'lovini tasdiqlang" });
    await user.click(within(confirmDialog).getByRole("button", { name: "To'lash" }));
    expect(await within(confirmDialog).findByText("Maoshni filial to'laydi")).toBeInTheDocument();
    expect(mocks.onClose).not.toHaveBeenCalled();
    expect(screen.queryByText("Maosh to'landi")).not.toBeInTheDocument();
  });

  it("xodimlar ro'yxati yuklanmasa — xato va «Qayta urinish», «To'lash» o'chiq", async () => {
    let calls = 0;
    mocks.get.mockImplementation(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(httpError(500)) : Promise.resolve({ data: SALARY_LIST });
    });
    const user = userEvent.setup();
    await openSalary(user);

    const alert = await within(dialog()).findByRole("alert");
    expect(alert).toHaveTextContent("Xodimlar ro'yxatini yuklab bo'lmadi");
    expect(within(dialog()).getByRole("button", { name: "To'lash" })).toBeDisabled();

    await user.click(within(alert).getByRole("button", { name: "Qayta urinish" }));
    await waitFor(() => expect(within(dialog()).queryByRole("alert")).not.toBeInTheDocument());
    expect(within(dialog()).getByRole("button", { name: "To'lash" })).toBeEnabled();
  });

  it("«Maosh»dan boshqa chipga qaytsa — oddiy daftar yozuvi (`salary` hech qachon daftarga ketmaydi)", async () => {
    const user = userEvent.setup();
    await openSalary(user);
    await user.click(within(dialog()).getByRole("button", { name: "Hisob-fakturalar" }));
    fireEvent.change(amountInput(), { target: { value: "1000" } });
    fireEvent.change(commentInput(), { target: { value: "Internet" } });
    await user.click(within(dialog()).getByRole("button", { name: "Saqlash" }));

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect((mocks.mutate.mock.calls[0][0] as { data: unknown }).data).toStrictEqual({
      amount: -1000,
      source_type: "bills",
      comment: "Internet",
    });
    expect(mocks.post).not.toHaveBeenCalled();
  });
});
