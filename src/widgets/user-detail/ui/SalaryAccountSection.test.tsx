import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import uzSalary from "../../../locales/uz/salary.json";
import ruSalary from "../../../locales/ru/salary.json";
import enSalary from "../../../locales/en/salary.json";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock("../../../shared/api/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/api/api")>()),
  api: mocks,
}));

import { SalaryAccountSection } from "./SalaryAccountSection";

/**
 * Ega 2026-12-07 — maoshli xodim tafsilotidagi «Maosh hisobi»: `GET finance/salaries/:user_id` (qoldiq, yozuvlar),
 * `GET finance/salaries/:user_id/changes`; superadmin — «Tuzatish» (`POST finance/salaries/adjust` + `Idempotency-Key`)
 * va to'lov qatorida «Qaytarish» (`POST finance/salaries/entries/:id/reverse`). 403/404 — bo'lim jim yashiriladi.
 */

type Raw = Record<string, unknown>;

const entry = (id: string, extra: Raw): Raw => ({
  id,
  kind: "payment",
  amount: -500000,
  balance_after: 0,
  period: null,
  worked_days: null,
  period_days: null,
  payment_method: null,
  cashbox_type: null,
  branch_id: null,
  reverses_entry_id: null,
  reversed: false,
  comment: null,
  created_at: "2026-11-20T10:00:00.000Z",
  created_by: { id: "1", name: "Shodiyor Ergashev", role: "superadmin" },
  ...extra,
});

/** Yangisi tepada: filial kassasidan to'lov, asosiy kassadan to'lov, qaytarilgan bank to'lovi va uning teskarisi, hisoblash, tuzatish. */
const ENTRIES = [
  entry("e6", {
    amount: -500000,
    balance_after: 1500000,
    payment_method: "cash",
    cashbox_type: "branch",
    branch_id: "7",
    comment: "Noyabr avansi",
    created_at: "2026-11-20T10:00:00.000Z",
    created_by: { id: "2", name: "Aziz Menejer", role: "manager" },
  }),
  entry("e5", {
    amount: -400000,
    balance_after: 2000000,
    payment_method: "click",
    cashbox_type: "main",
    created_at: "2026-11-18T10:00:00.000Z",
  }),
  entry("e4", {
    kind: "reversal",
    amount: 300000,
    balance_after: 2400000,
    payment_method: "bank",
    reverses_entry_id: "e3",
    comment: "Summa xato",
    created_at: "2026-11-16T10:00:00.000Z",
  }),
  entry("e3", {
    amount: -300000,
    balance_after: 2100000,
    payment_method: "bank",
    reversed: true,
    created_at: "2026-11-15T10:00:00.000Z",
  }),
  entry("e2", {
    kind: "accrual",
    amount: 1500000,
    balance_after: 2400000,
    period: "2026-11",
    worked_days: 15,
    period_days: 30,
    created_at: "2026-11-10T00:05:00.000Z",
    created_by: null,
  }),
  entry("e1", {
    kind: "adjustment",
    amount: 900000,
    balance_after: 900000,
    comment: "Oktyabr bonusi",
    created_at: "2026-11-02T10:00:00.000Z",
  }),
];

const account = ({
  balance = 1500000,
  role = "registrator",
  salary = 3000000,
  ownership = "partner",
  payer = "branch",
  payerExplicit = null,
  entries = ENTRIES,
}: {
  balance?: number;
  role?: string;
  salary?: number;
  ownership?: string;
  payer?: string;
  payerExplicit?: string | null;
  entries?: Raw[];
} = {}) => ({
  statusCode: 200,
  message: "salary account",
  data: {
    user: {
      id: "263",
      name: "Kamola Rustamova",
      role,
      status: "active",
      salary,
      payment_day: 10,
      hired_at: "2026-01-10",
      payer,
      payer_explicit: payerExplicit,
      branch: { id: "7", name: "Samarqand filiali", ownership },
    },
    balance,
    last_accrued_period: "2026-11",
    next_payment_date: "2026-12-10",
    entries,
  },
});

const CHANGES = {
  statusCode: 200,
  message: "salary changes",
  data: [
    {
      id: "c2",
      kind: "change",
      old_salary: 2500000,
      new_salary: 3000000,
      old_payment_day: 5,
      new_payment_day: 10,
      old_payer: null,
      new_payer: "branch",
      old_hired_at: "2026-01-10",
      new_hired_at: "2026-01-10",
      effective_from: "2026-11-01",
      reason: "Lavozim oshdi",
      created_at: "2026-10-28T09:00:00.000Z",
      changed_by: { id: "1", name: "Shodiyor Ergashev", role: "superadmin" },
    },
    {
      id: "c1",
      kind: "initial",
      old_salary: null,
      new_salary: 2500000,
      old_payment_day: null,
      new_payment_day: 5,
      old_payer: null,
      new_payer: null,
      old_hired_at: null,
      new_hired_at: "2026-01-10",
      effective_from: "2026-01-10",
      reason: null,
      created_at: "2026-01-10T09:00:00.000Z",
      changed_by: { id: "3", name: "Dilnoza Admin", role: "admin" },
    },
  ],
};

const httpError = (status: number | null, message = "ichki xato") =>
  Object.assign(new Error(message), {
    isAxiosError: true,
    ...(status === null ? {} : { response: { status, data: { statusCode: status, message } } }),
  });

const mockApi = ({ accountReply = account() as unknown, changesReply = CHANGES as unknown } = {}) => {
  mocks.get.mockImplementation((url: string) => {
    const reply = (value: unknown) => (value instanceof Error ? Promise.reject(value) : Promise.resolve({ data: value }));
    if (url === "finance/salaries/263") return reply(accountReply);
    if (url === "finance/salaries/263/changes") return reply(changesReply);
    return Promise.reject(new Error(`kutilmagan so'rov: ${url}`));
  });
};

const paymentResult = (extra: Raw = {}) => ({
  data: {
    statusCode: 200,
    message: "ok",
    data: {
      entry: { id: "e9", user_id: "263", kind: "adjustment", amount: -200000, balance_after: 1300000 },
      balance_after: 1300000,
      idempotent: false,
      ...extra,
    },
  },
});

const renderSection = ({
  viewerRole = "superadmin",
  userRole = "registrator",
  isSelf = false,
}: { viewerRole?: string | null; userRole?: string; isSelf?: boolean } = {}) =>
  renderWithProviders(
    <SalaryAccountSection
      userId="263"
      userName="Kamola Rustamova"
      userRole={userRole}
      viewerRole={viewerRole}
      isSelf={isSelf}
    />,
    { route: "/all-users/263" },
  );

const summary = () => screen.getByRole("region", { name: "Maosh hisobi" });
const cardOf = (title: string) =>
  screen.getByRole("heading", { level: 2, name: title }).closest("section") as HTMLElement;
const entryRows = async () => {
  const table = await screen.findByRole("table", { name: "To'lovlar va hisoblashlar" });
  return within(table).getAllByRole("row").slice(1);
};

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
});

describe("SalaryAccountSection — ko'rsatkichlar", () => {
  it("qarz > 0: «Kompaniya qarzi», oylik + to'lov kuni, keyingi to'lov, to'lovchi (Filial · avtomatik); faqat shu xodimning GET so'rovlari", async () => {
    mockApi();
    renderSection();

    await waitFor(() => expect(summary()).toHaveTextContent("1 500 000"));
    const region = summary();
    expect(region).toHaveTextContent("Kompaniya qarzi");
    expect(region).toHaveTextContent("Xodimga to'lanishi kerak");
    expect(region).toHaveTextContent("3 000 000");
    expect(region).toHaveTextContent("Har oyning 10-kuni");
    expect(region).toHaveTextContent("10.12.2026");
    expect(region).toHaveTextContent("Oxirgi hisoblash: 2026-11");
    expect(region).toHaveTextContent("Filial");
    expect(region).toHaveTextContent("avtomatik · Samarqand filiali");

    expect(mocks.get.mock.calls.map(([url]) => url).sort()).toEqual([
      "finance/salaries/263",
      "finance/salaries/263/changes",
    ]);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("qoldiq < 0 — «Avans» (summa ishorasiz); 0 — «To'langan»; to'lovchi aniq belgilangan HQ — «avtomatik» yo'q", async () => {
    mockApi({ accountReply: account({ balance: -200000, payer: "hq", payerExplicit: "hq" }) });
    const { unmount } = renderSection();

    await waitFor(() => expect(summary()).toHaveTextContent("Avans"));
    expect(summary()).toHaveTextContent("200 000");
    expect(summary()).not.toHaveTextContent("−200 000");
    expect(summary()).toHaveTextContent("Ortiqcha to'langan — keyingi hisoblashdan ayriladi");
    expect(summary()).toHaveTextContent("Bosh ofis");
    expect(summary()).not.toHaveTextContent("avtomatik");
    expect(summary()).not.toHaveTextContent("Kompaniya qarzi");
    unmount();

    mockApi({ accountReply: account({ balance: 0 }) });
    renderSection();
    // Yuklanishda ham yorliq «To'langan» (qoldiq 0) — javobni sana bo'yicha kutamiz.
    await waitFor(() => expect(summary()).toHaveTextContent("10.12.2026"));
    expect(summary()).toHaveTextContent("To'langan");
    expect(summary()).toHaveTextContent("Qarz ham, avans ham yo'q");
    expect(summary()).not.toHaveTextContent("Avans");
  });

  it("server xatosi (500) — karta ichida «Qayta urinish», qayta so'raydi", async () => {
    let calls = 0;
    mocks.get.mockImplementation((url: string) => {
      if (url === "finance/salaries/263") {
        calls += 1;
        return calls === 1 ? Promise.reject(httpError(500)) : Promise.resolve({ data: account() });
      }
      return Promise.resolve({ data: CHANGES });
    });
    const user = userEvent.setup();
    renderSection();

    await user.click(await within(summary()).findByRole("button", { name: "Qayta urinish" }));
    await waitFor(() => expect(summary()).toHaveTextContent("Kompaniya qarzi"));
  });
});

describe("SalaryAccountSection — kim ko'radi", () => {
  it.each([403, 404])("menejer, %s — bo'lim umuman chizilmaydi (skeletsiz)", async (status) => {
    mockApi({ accountReply: httpError(status), changesReply: httpError(status) });
    const { container } = renderSection({ viewerRole: "manager", userRole: "courier" });

    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith("finance/salaries/263"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it("superadmin, 403 — yuklanishdagi bo'lim javobdan keyin yo'qoladi", async () => {
    mockApi({ accountReply: httpError(403), changesReply: httpError(403) });
    renderSection();

    expect(screen.getByRole("region", { name: "Maosh hisobi" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Maosh hisobi" })).not.toBeInTheDocument());
  });

  it("maoshli rol emas (market) yoki ko'ruvchi ruxsatsiz (ro'yxatchi) — so'rov ham yo'q", () => {
    mockApi();
    const { container, unmount } = renderSection({ userRole: "market" });
    expect(container).toBeEmptyDOMElement();
    unmount();

    renderSection({ viewerRole: "registrator", userRole: "courier" });
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("xodimning o'zi (kuryer) — ko'radi, amallarsiz", async () => {
    mockApi({ accountReply: account({ role: "courier" }) });
    renderSection({ viewerRole: "courier", userRole: "courier", isSelf: true });

    expect(await screen.findByRole("region", { name: "Maosh hisobi" })).toHaveTextContent("Kompaniya qarzi");
    expect(screen.queryByRole("button", { name: "Tuzatish" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /to'lovni qaytarish$/ })).not.toBeInTheDocument();
  });

  it("maoshsiz kuryer (maosh 0, yozuv yo'q, qoldiq 0) — bo'lim yo'q; maoshli kuryer — bor", async () => {
    mockApi({ accountReply: account({ role: "courier", salary: 0, balance: 0, entries: [] }) });
    const { container, unmount } = renderSection({ userRole: "courier" });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith("finance/salaries/263"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container).toBeEmptyDOMElement();
    unmount();

    mockApi({ accountReply: account({ role: "courier", salary: 2500000, balance: 0, entries: [] }) });
    renderSection({ userRole: "courier" });
    expect(await screen.findByRole("region", { name: "Maosh hisobi" })).toHaveTextContent("2 500 000");
    expect(cardOf("To'lovlar va hisoblashlar")).toHaveTextContent("Hali yozuv yo'q");
  });
});

describe("SalaryAccountSection — «To'lovlar va hisoblashlar»", () => {
  it("turi, davr (ishlangan kunlar), ishorali summa, qoldiq, usul + kassa, kim, izoh, «Qaytarilgan»", async () => {
    mockApi();
    renderSection();

    const rows = await entryRows();
    expect(rows).toHaveLength(6);

    expect(rows[0]).toHaveTextContent("20.11.2026");
    expect(rows[0]).toHaveTextContent("To'landi");
    expect(rows[0]).toHaveTextContent("500 000 so'm");
    expect(rows[0]).toHaveTextContent("1 500 000 so'm");
    expect(rows[0]).toHaveTextContent("Naqd · Filial kassasi");
    expect(rows[0]).toHaveTextContent("Aziz Menejer");
    expect(rows[0]).toHaveTextContent("Noyabr avansi");

    expect(rows[1]).toHaveTextContent("Karta · Asosiy kassa");

    expect(rows[2]).toHaveTextContent("Qaytarildi");
    expect(rows[2]).toHaveTextContent("+300 000 so'm");
    expect(rows[2]).toHaveTextContent("Summa xato");

    expect(rows[3]).toHaveTextContent("Qaytarilgan");
    expect(rows[3]).toHaveTextContent("Bank");
    expect(within(rows[3]).getByText(/300 000 so'm$/)).toHaveClass("line-through");

    expect(rows[4]).toHaveTextContent("Hisoblandi");
    expect(rows[4]).toHaveTextContent("2026-11 · 15/30 kun");
    expect(rows[4]).toHaveTextContent("+1 500 000 so'm");
    expect(rows[4]).toHaveTextContent("Avtomatik");

    expect(rows[5]).toHaveTextContent("Tuzatish");
    expect(rows[5]).toHaveTextContent("+900 000 so'm");
    expect(rows[5]).toHaveTextContent("Oktyabr bonusi");

    expect(cardOf("To'lovlar va hisoblashlar")).toHaveTextContent("6 ta yozuv");
  });

  it("10 tadan ko'p yozuv — sahifalash", async () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      entry(`p${index}`, { amount: -(index + 1) * 1000, comment: `To'lov ${index + 1}` }),
    );
    mockApi({ accountReply: account({ entries: many }) });
    const user = userEvent.setup();
    renderSection();

    expect(await entryRows()).toHaveLength(10);
    const card = cardOf("To'lovlar va hisoblashlar");
    expect(card).toHaveTextContent("1–10 / 12 ta yozuv");
    await user.click(within(card).getByRole("button", { name: "Keyingi sahifa" }));
    await waitFor(() => expect(card).toHaveTextContent("11–12 / 12 ta yozuv"));
    expect(await entryRows()).toHaveLength(2);
  });

  it("superadmin: «Qaytarish» — qaytarilmagan to'lovda (hamkor filial kassasi va asosiy kassa), qaytarilganda va boshqa turda yo'q", async () => {
    mockApi();
    renderSection();

    const rows = await entryRows();
    expect(
      within(rows[0]).getByRole("button", { name: "20.11.2026 dagi 500 000 so'm to'lovni qaytarish" }),
    ).toHaveTextContent("Qaytarish");
    expect(within(rows[1]).getByRole("button", { name: /to'lovni qaytarish$/ })).toBeInTheDocument();
    for (const row of rows.slice(2)) {
      expect(within(row).queryByRole("button", { name: /to'lovni qaytarish$/ })).not.toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Tuzatish" })).toBeInTheDocument();
  });

  it("superadmin: o'z (hamkor emas) filial kassasidan to'lov — «Qaytarish» yo'q, asosiy kassadan — bor", async () => {
    mockApi({ accountReply: account({ ownership: "owned" }) });
    renderSection();

    const rows = await entryRows();
    expect(within(rows[0]).queryByRole("button", { name: /to'lovni qaytarish$/ })).not.toBeInTheDocument();
    expect(within(rows[1]).getByRole("button", { name: /to'lovni qaytarish$/ })).toBeInTheDocument();
  });

  it("admin (va menejer): «Tuzatish» ham, «Qaytarish» ham yo'q — faqat ko'rish", async () => {
    mockApi();
    const { unmount } = renderSection({ viewerRole: "admin" });
    expect(await entryRows()).toHaveLength(6);
    expect(screen.queryByRole("button", { name: "Tuzatish" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /to'lovni qaytarish$/ })).not.toBeInTheDocument();
    unmount();

    mockApi();
    renderSection({ viewerRole: "manager" });
    expect(await entryRows()).toHaveLength(6);
    expect(screen.queryByRole("button", { name: "Tuzatish" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /to'lovni qaytarish$/ })).not.toBeInTheDocument();
  });
});

describe("SalaryAccountSection — «Maosh shartlari o'zgarishi»", () => {
  it("«eski → yangi», o'zgarmagan — faqat qiymat; boshlang'ich yozuv; kim va sabab", async () => {
    mockApi();
    renderSection();

    const table = await screen.findByRole("table", { name: "Maosh shartlari o'zgarishi" });
    const [change, initial] = within(table).getAllByRole("row").slice(1);

    expect(change).toHaveTextContent("01.11.2026");
    expect(change).toHaveTextContent("2 500 000 so'm → 3 000 000 so'm");
    expect(change).toHaveTextContent("5-kun → 10-kun");
    expect(change).toHaveTextContent("Avtomatik → Filial");
    expect(change).toHaveTextContent("10.01.2026");
    expect(change).not.toHaveTextContent("10.01.2026 →");
    expect(change).toHaveTextContent("Shodiyor Ergashev");
    expect(change).toHaveTextContent("Lavozim oshdi");
    expect(change).not.toHaveTextContent("Boshlang'ich");

    expect(initial).toHaveTextContent("Boshlang'ich");
    expect(initial).toHaveTextContent("2 500 000 so'm");
    expect(initial).not.toHaveTextContent("→");
    expect(initial).toHaveTextContent("5-kun");
    expect(initial).toHaveTextContent("Avtomatik");
    expect(initial).toHaveTextContent("Dilnoza Admin");
  });

  it("o'zgarishlar 403 — faqat shu karta yo'q, hisob va yozuvlar bor", async () => {
    mockApi({ changesReply: httpError(403) });
    renderSection({ viewerRole: "manager" });

    expect(await entryRows()).toHaveLength(6);
    await waitFor(() =>
      expect(screen.queryByRole("heading", { level: 2, name: "Maosh shartlari o'zgarishi" })).not.toBeInTheDocument(),
    );
  });
});

describe("SalaryAccountSection — «Tuzatish» (superadmin)", () => {
  const openAdjust = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("button", { name: "Tuzatish" }));
    return screen.findByRole("dialog", { name: "Maosh hisobini tuzatish" });
  };

  it("tekshiruv → tasdiq (summa, qoldiq «eski → yangi», sabab) → `POST adjust` ishorali summa + `Idempotency-Key` → xabar", async () => {
    mockApi();
    mocks.post.mockResolvedValue(paymentResult());
    const user = userEvent.setup();
    renderSection();

    const dialog = await openAdjust(user);
    expect(dialog).toHaveTextContent("Kamola Rustamova · joriy qoldiq 1 500 000 so'm");

    await user.click(within(dialog).getByRole("button", { name: "Davom etish" }));
    expect(dialog).toHaveTextContent("Summani kiriting");
    expect(dialog).toHaveTextContent("Sababni yozing — kamida 3 belgi");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("radio", { name: "Ushlab qolish (−)" }));
    await user.type(within(dialog).getByRole("textbox", { name: /^Summa/ }), "200000");
    expect(dialog).toHaveTextContent("Tuzatishdan keyin qoldiq: 1 300 000 so'm");
    await user.type(within(dialog).getByRole("textbox", { name: /^Sabab/ }), "  Noyabr kamomadi ");
    await user.click(within(dialog).getByRole("button", { name: "Davom etish" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "Tuzatishni tasdiqlang" });
    expect(confirmDialog).toHaveTextContent("Kamola Rustamova maosh hisobiga yoziladi.");
    expect(confirmDialog).toHaveTextContent("200 000");
    expect(confirmDialog).toHaveTextContent("Ushlab qolish (−)");
    expect(confirmDialog).toHaveTextContent("1 500 000 so'm → 1 300 000 so'm");
    expect(confirmDialog).toHaveTextContent("Noyabr kamomadi");
    expect(confirmDialog).toHaveTextContent("Kassaga tegmaydi");
    expect(mocks.post).not.toHaveBeenCalled();

    await user.click(within(confirmDialog).getByRole("button", { name: "Tuzatishni yozish" }));

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1));
    expect(mocks.post).toHaveBeenCalledWith(
      "finance/salaries/adjust",
      { user_id: "263", amount: -200000, comment: "Noyabr kamomadi" },
      { headers: { "Idempotency-Key": expect.any(String) } },
    );
    expect(await screen.findByText("Tuzatish yozildi")).toBeInTheDocument();
    expect(screen.getByText("Kamola Rustamova · −200 000 so'm")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Maosh hisobini tuzatish" })).not.toBeInTheDocument(),
    );
  });

  it("javob kelmadi (504) — xato tasdiq ichida, qayta bosish o'sha kalit bilan; yangi oyna — yangi kalit", async () => {
    mockApi();
    mocks.post.mockRejectedValueOnce(httpError(504, "Gateway Timeout")).mockResolvedValue(paymentResult({ idempotent: true }));
    const user = userEvent.setup();
    renderSection();

    let dialog = await openAdjust(user);
    await user.type(within(dialog).getByRole("textbox", { name: /^Summa/ }), "150000");
    await user.type(within(dialog).getByRole("textbox", { name: /^Sabab/ }), "Bonus");
    await user.click(within(dialog).getByRole("button", { name: "Davom etish" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "Tuzatishni tasdiqlang" });
    await user.click(within(confirmDialog).getByRole("button", { name: "Tuzatishni yozish" }));
    expect(
      await within(confirmDialog).findByText("Javob kelmadi. Qayta bosing — tuzatish ikki marta yozilmaydi."),
    ).toBeInTheDocument();

    await user.click(within(confirmDialog).getByRole("button", { name: "Tuzatishni yozish" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
    const keyOf = (call: number) =>
      (mocks.post.mock.calls[call][2] as { headers: Record<string, string> }).headers["Idempotency-Key"];
    expect(mocks.post.mock.calls[1][1]).toEqual({ user_id: "263", amount: 150000, comment: "Bonus" });
    expect(keyOf(1)).toBe(keyOf(0));
    // Takror (idempotent) — «allaqachon yozilgan edi».
    expect(await screen.findByText("Bu tuzatish allaqachon yozilgan edi")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Maosh hisobini tuzatish" })).not.toBeInTheDocument(),
    );

    dialog = await openAdjust(user);
    await user.type(within(dialog).getByRole("textbox", { name: /^Summa/ }), "1000");
    await user.type(within(dialog).getByRole("textbox", { name: /^Sabab/ }), "Yana bonus");
    await user.click(within(dialog).getByRole("button", { name: "Davom etish" }));
    await user.click(
      within(await screen.findByRole("alertdialog", { name: "Tuzatishni tasdiqlang" })).getByRole("button", {
        name: "Tuzatishni yozish",
      }),
    );
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(3));
    expect(keyOf(2)).not.toBe(keyOf(0));
  });

  it("backend rad etsa (400) — tasdiq ichida backend matni", async () => {
    mockApi();
    mocks.post.mockRejectedValue(httpError(400, "Xodim o'chirilgan"));
    const user = userEvent.setup();
    renderSection();

    const dialog = await openAdjust(user);
    await user.type(within(dialog).getByRole("textbox", { name: /^Summa/ }), "1000");
    await user.type(within(dialog).getByRole("textbox", { name: /^Sabab/ }), "Bonus");
    await user.click(within(dialog).getByRole("button", { name: "Davom etish" }));
    const confirmDialog = await screen.findByRole("alertdialog", { name: "Tuzatishni tasdiqlang" });
    await user.click(within(confirmDialog).getByRole("button", { name: "Tuzatishni yozish" }));

    expect(await within(confirmDialog).findByText("Xodim o'chirilgan")).toBeInTheDocument();
    expect(screen.queryByText("Tuzatish yozildi")).not.toBeInTheDocument();
  });
});

describe("SalaryAccountSection — «Qaytarish» (superadmin)", () => {
  it("sabab → qizil tasdiq (qoldiqqa +, filial kassasiga qaytadi) → `POST entries/:id/reverse` → xabar", async () => {
    mockApi();
    mocks.post.mockResolvedValue(
      paymentResult({ entry: { id: "e10", user_id: "263", kind: "reversal", amount: 500000, balance_after: 2000000 } }),
    );
    const user = userEvent.setup();
    renderSection();

    const rows = await entryRows();
    await user.click(within(rows[0]).getByRole("button", { name: /to'lovni qaytarish$/ }));
    const dialog = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    expect(dialog).toHaveTextContent("500 000 so'm · Naqd · 20.11.2026");

    await user.click(within(dialog).getByRole("button", { name: "Davom etish" }));
    expect(dialog).toHaveTextContent("Sababni yozing — kamida 3 belgi");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.type(within(dialog).getByRole("textbox", { name: /^Sabab/ }), "Summa noto'g'ri");
    await user.click(within(dialog).getByRole("button", { name: "Davom etish" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "To'lovni qaytarasizmi?" });
    expect(confirmDialog).toHaveTextContent("Kamola Rustamova · 20.11.2026");
    expect(confirmDialog).toHaveTextContent("Xodim qoldig'iga qo'shiladi: +500 000 so'm");
    expect(confirmDialog).toHaveTextContent("Pul filial kassasiga qaytadi");
    expect(confirmDialog).toHaveTextContent("Summa noto'g'ri");
    await user.click(within(confirmDialog).getByRole("button", { name: "To'lovni qaytarish" }));

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("finance/salaries/entries/e6/reverse", { comment: "Summa noto'g'ri" }),
    );
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("To'lov qaytarildi")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "To'lovni qaytarish" })).not.toBeInTheDocument());
  });

  it("«Orqaga» — so'rov yo'q; asosiy kassadagi to'lov — «Asosiy kassaga qaytadi»", async () => {
    mockApi();
    const user = userEvent.setup();
    renderSection();

    const rows = await entryRows();
    await user.click(within(rows[1]).getByRole("button", { name: /to'lovni qaytarish$/ }));
    const dialog = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    await user.type(within(dialog).getByRole("textbox", { name: /^Sabab/ }), "Ikki marta yozilgan");
    await user.click(within(dialog).getByRole("button", { name: "Davom etish" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "To'lovni qaytarasizmi?" });
    expect(confirmDialog).toHaveTextContent("Pul Asosiy kassaga qaytadi");
    await user.click(within(confirmDialog).getByRole("button", { name: "Orqaga" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(mocks.post).not.toHaveBeenCalled();
  });
});

describe("salary tarjimalari", () => {
  const keysOf = (value: unknown, prefix = ""): string[] =>
    typeof value === "object" && value !== null
      ? Object.entries(value).flatMap(([key, child]) => keysOf(child, prefix ? `${prefix}.${key}` : key))
      : [prefix];

  it("uz / ru / en — kalitlar bir xil", () => {
    const uz = keysOf(uzSalary).sort();
    expect(keysOf(ruSalary).sort()).toEqual(uz);
    expect(keysOf(enSalary).sort()).toEqual(uz);
  });
});
