import { screen, waitFor, within } from "@testing-library/react";
import type { AxiosRequestConfig } from "axios";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RootState } from "../../app/config/store";
import { api } from "../../shared/api/api";
import { renderWithProviders } from "../../test/test-utils";
import InvestorDashboardPage from "./InvestorDashboardPage";

/**
 * vpKijXce — superadmin investor kabinetini nazorat uchun ko'radi: `GET investors/:id/dashboard` (javob investorniki
 * bilan bir xil). Ro'yxatlar (`investors/me/*`) so'ralmaydi; investor holat ekrani va «Chiqish» ko'rsatilmaydi.
 */

const logoutAndRedirect = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../../auth/authService", () => ({ default: { logoutAndRedirect } }));

const NOW = new Date(2026, 9, 21, 12, 0);

const dashboardBody = {
  statusCode: 200,
  data: {
    investor: { id: "7", name: "Habibulla Nazirov", phone_number: "+998901112233", status: "active" },
    summary: {
      total_invested: 450_000_000,
      investments_count: 5,
      last_invested_at: "2026-08-01T12:00:00+05:00",
      total_paid_profit: 34_300_000,
      total_unpaid_profit: 6_200_000,
      total_profit: 40_500_000,
      profit_shares_count: 9,
      current_percentage: 12.5,
      last_paid_at: "2026-09-05T10:00:00+05:00",
    },
    monthly: { months: 12, items: [{ month: "2026-09", paid_amount: 5_000_000, unpaid_amount: 0, total_amount: 5_000_000 }] },
  },
};

const superadmin = { role: { id: "1", role: "superadmin", region: null, name: "Bosh admin" } } as unknown as Partial<RootState>;

const calls: Array<{ url: string; params?: unknown }> = [];
const mockApi = (dashboard: () => Promise<unknown> = () => Promise.resolve({ data: dashboardBody })) => {
  calls.length = 0;
  vi.spyOn(api, "get").mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
    calls.push({ url, params: config?.params });
    if (url === "investors/7/dashboard") return dashboard();
    return { data: { data: { items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } } } };
  });
};

const renderControl = () =>
  renderWithProviders(<InvestorDashboardPage now={NOW} investorId="7" />, { route: "/investor/7", preloadedState: superadmin });

afterEach(() => {
  vi.restoreAllMocks();
  logoutAndRedirect.mockClear();
});

const termsBody = {
  statusCode: 200,
  data: {
    ...dashboardBody.data,
    investor: { ...dashboardBody.data.investor, share_percent: 15, profit_basis: "gross" },
    summary: {
      ...dashboardBody.data.summary,
      accrued_profit: 2_100_000,
      accrued_through: "2026-10-21",
      share_started_at: "2026-09-01",
      profit_basis: "gross",
    },
    share_terms: [
      { share_percent: 10, profit_basis: "net", effective_from: "2026-09-01", effective_to: "2026-10-01" },
      { share_percent: 15, profit_basis: "gross", effective_from: "2026-10-01", effective_to: null },
    ],
  },
};

describe("Investor kabineti — «Investor shartlari» (ega 2026-11-28 / 2026-12-07)", () => {
  it("⭐ tur, joriy ulush, investorlik sanasi, hisoblangan, to'lanishi kerak va shartlar tarixi", async () => {
    mockApi(() => Promise.resolve({ data: termsBody }));
    renderControl();

    const card = await screen.findByRole("region", { name: "Investor shartlari" });
    expect(within(card).getByText("Investor turi").closest("div")).toHaveTextContent(
      "Investor turiDaromaddanXarajat ayrilmaydi",
    );
    expect(within(card).getByText("Joriy ulush").closest("div")).toHaveTextContent("Joriy ulush15 %");
    expect(within(card).getByText("Investorlik sanasi").closest("div")).toHaveTextContent(
      "Investorlik sanasi01.09.2026Muddatsiz",
    );
    expect(within(card).getByText("Hisoblangan · 21.10.2026 gacha").closest("div")).toHaveTextContent(
      "2 100 000 so'mTo'lanishi kerak: 6 200 000 so'm",
    );
    const rows = within(within(card).getByRole("table", { name: "Shartlar tarixi" })).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("01.10.2026 dan hozirgachaDaromaddan15 %");
    // `effective_to` eksklyuziv — oxirgi kun 30.09.
    expect(rows[2]).toHaveTextContent("01.09.2026 – 30.09.2026Sof foydadan10 %");
  });

  it("⭐ «Shartni o'zgartirish» → PUT share-terms (tur, foiz, bugungi sana, muddatsiz); dashboard qayta so'raladi", async () => {
    const user = userEvent.setup();
    mockApi(() => Promise.resolve({ data: termsBody }));
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: { statusCode: 200 } } as never);
    renderControl();

    const card = await screen.findByRole("region", { name: "Investor shartlari" });
    await user.click(within(card).getByRole("button", { name: "Shartni o'zgartirish" }));
    const dialog = await screen.findByRole("dialog", { name: "Shartni o'zgartirish" });
    const share = within(dialog).getByRole("textbox", { name: "Ulush (%)" });
    expect(share).toHaveValue("15");
    expect(within(dialog).getByRole("radio", { name: "Daromaddan" })).toBeChecked();

    await user.clear(share);
    await user.type(share, "12,5");
    await user.click(within(dialog).getByRole("radio", { name: "Sof foydadan" }));
    const before = calls.filter((call) => call.url === "investors/7/dashboard").length;
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith("investors/7/share-terms", {
        profit_basis: "net",
        share_percent: 12.5,
        effective_from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        ends_at: null,
      }),
    );
    expect(await screen.findByText("Ulush sharti saqlandi")).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.filter((call) => call.url === "investors/7/dashboard").length).toBeGreaterThan(before),
    );
  });

  it("⭐ «Oylik to'lov» turiga o'tish: summa majburiy, PUT da `monthly_amount`, ulush yo'q", async () => {
    const user = userEvent.setup();
    mockApi(() => Promise.resolve({ data: termsBody }));
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: { statusCode: 200 } } as never);
    renderControl();

    const card = await screen.findByRole("region", { name: "Investor shartlari" });
    await user.click(within(card).getByRole("button", { name: "Shartni o'zgartirish" }));
    const dialog = await screen.findByRole("dialog", { name: "Shartni o'zgartirish" });
    await user.click(within(dialog).getByRole("radio", { name: "Oylik to'lov" }));
    expect(within(dialog).queryByRole("textbox", { name: "Ulush (%)" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    expect(await within(dialog).findByText("Oylik summani kiriting")).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();

    await user.type(within(dialog).getByRole("textbox", { name: "Oyiga summa" }), "5000000");
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith("investors/7/share-terms", {
        profit_basis: "fixed",
        monthly_amount: 5_000_000,
        effective_from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        ends_at: null,
      }),
    );
  });

  it("⭐ «To'lov qilish»: summa sukut — to'lanishi kerak, tasdiqdan keyin POST payouts", async () => {
    const user = userEvent.setup();
    mockApi(() => Promise.resolve({ data: termsBody }));
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { statusCode: 201 } } as never);
    renderControl();

    const card = await screen.findByRole("region", { name: "Investor shartlari" });
    await user.click(within(card).getByRole("button", { name: "To'lov qilish" }));
    const dialog = await screen.findByRole("dialog", { name: "Investorga to'lov" });
    expect(within(dialog).getByRole("textbox", { name: "Summa" })).toHaveValue("6 200 000");
    await user.type(within(dialog).getByRole("textbox", { name: "Izoh" }), "Oktabr");
    await user.click(within(dialog).getByRole("button", { name: "To'lash" }));

    const confirmDialog = await screen.findByRole("alertdialog", { name: "To'lovni tasdiqlang" });
    expect(confirmDialog).toHaveTextContent("Asosiy kassadan 6 200 000 so'm chiqim bo'ladi");
    expect(post).not.toHaveBeenCalled();
    await user.click(within(confirmDialog).getByRole("button", { name: "To'lash" }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("investors/7/payouts", { amount: 6_200_000, comment: "Oktabr" }),
    );
    expect(await screen.findByText("To'lov yozildi")).toBeInTheDocument();
  });

  it("noto'g'ri ulush — maydon ostida xato, so'rov ketmaydi", async () => {
    const user = userEvent.setup();
    mockApi(() => Promise.resolve({ data: termsBody }));
    const put = vi.spyOn(api, "put");
    renderControl();

    const card = await screen.findByRole("region", { name: "Investor shartlari" });
    await user.click(within(card).getByRole("button", { name: "Shartni o'zgartirish" }));
    const dialog = await screen.findByRole("dialog", { name: "Shartni o'zgartirish" });
    const share = within(dialog).getByRole("textbox", { name: "Ulush (%)" });
    await user.clear(share);
    await user.type(share, "101");
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));

    expect(
      await within(dialog).findByText("Ulush 0 dan 100 gacha, ko'pi bilan 2 kasr xonali son bo'lsin"),
    ).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
  });

  it("shart hali yo'q — «Shart belgilash», «To'lov qilish» va «Sanani tuzatish» yo'q", async () => {
    mockApi();
    renderControl();

    const card = await screen.findByRole("region", { name: "Investor shartlari" });
    expect(within(card).getByText("Shart kiritilmagan — hisob hali boshlanmagan")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Shart belgilash" })).toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "To'lov qilish" })).toBeNull();
    expect(within(card).queryByRole("button", { name: "Sanani tuzatish" })).toBeNull();
  });
});

describe("Investor kabineti — «Investitsiyalar» (ega 2026-12-07)", () => {
  const investmentsBody = {
    data: {
      items: [
        { id: "2", amount: 50_000_000, invested_at: "2026-11-15T05:00:00.000Z" },
        { id: "1", amount: 100_000_000, invested_at: "2026-11-01T05:00:00.000Z" },
      ],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
      summary: { total_amount: 150_000_000 },
    },
  };
  const withInvestments = (empty = false) => {
    calls.length = 0;
    vi.spyOn(api, "get").mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
      calls.push({ url, params: config?.params });
      if (url === "investors/7/dashboard") return { data: dashboardBody };
      if (url === "investors/7/investments") {
        return empty
          ? { data: { data: { items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 1 }, summary: { total_amount: 0 } } } }
          : { data: investmentsBody };
      }
      return { data: { data: { items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } } } };
    });
  };

  it("⭐ ro'yxat (yangi tepada) va jami; so'rov investorning o'z yo'liga", async () => {
    withInvestments();
    renderControl();

    const card = await screen.findByRole("region", { name: "Investitsiyalar" });
    expect(await within(card).findByText("Jami: 150 000 000 so'm")).toBeInTheDocument();
    const rows = within(within(card).getByRole("table", { name: "Investitsiyalar" })).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("15.11.202650 000 000 so'm");
    expect(rows[2]).toHaveTextContent("01.11.2026100 000 000 so'm");
    expect(calls.find((call) => call.url === "investors/7/investments")?.params).toEqual({ page: 1, limit: 10 });
  });

  it("⭐ «Investitsiya qo'shish» → POST (summa, sana, izoh); summasiz — xato, so'rov ketmaydi", async () => {
    const user = userEvent.setup();
    withInvestments(true);
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { statusCode: 201 } } as never);
    renderControl();

    const card = await screen.findByRole("region", { name: "Investitsiyalar" });
    expect(await within(card).findByText("Hali investitsiya yo'q")).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Investitsiya qo'shish" }));
    const dialog = await screen.findByRole("dialog", { name: "Investitsiya qo'shish" });
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    expect(await within(dialog).findByText("Summani kiriting")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    await user.type(within(dialog).getByRole("textbox", { name: "Summa" }), "100000000");
    await user.type(within(dialog).getByRole("textbox", { name: "Izoh" }), "Naqd");
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("investors/7/investments", {
        amount: 100_000_000,
        invested_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        description: "Naqd",
      }),
    );
    expect(await screen.findByText("Investitsiya qo'shildi")).toBeInTheDocument();
  });
});

describe("Investor kabineti — superadmin nazorati (vpKijXce)", () => {
  it("⭐ `investors/7/dashboard` so'raladi, `investors/me/*` hech qachon; sarlavhada investor nomi va «Nazorat»", async () => {
    mockApi();
    renderControl();

    expect(await screen.findByRole("heading", { level: 1, name: "Investor kabineti · Habibulla Nazirov" })).toBeInTheDocument();
    expect(screen.getByText("Nazorat")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Investorlar/ })).toHaveAttribute("href", "/all-users?role=investor");
    expect(calls.find((call) => call.url === "investors/7/dashboard")?.params).toEqual({ months: 12 });
    expect(calls.some((call) => call.url.startsWith("investors/me"))).toBe(false);
  });

  it("⭐ KPI investor ko'rinishidagidek; ro'yxatlar o'rnida izoh", async () => {
    mockApi();
    renderControl();

    expect(await screen.findByText("Mening investitsiyam")).toBeInTheDocument();
    const kpis = screen.getByRole("region", { name: "Asosiy ko'rsatkichlar" });
    // Yorliqlar yuklanishda ham turadi — qiymat kelguncha kutiladi.
    expect(await within(kpis).findByText("5 ta investitsiya · oxirgisi 01.08.2026")).toBeInTheDocument();
    const values = Array.from(kpis.querySelectorAll("[data-stat-value]")).map((el) => el.textContent);
    expect(values).toEqual(["450 mln so'm", "12,5 %", "34,3 mln so'm", "6,2 mln so'm"]);
    // Ega 2026-12-07: ro'yxat izohi o'rnida «Investitsiyalar» kartasi.
    expect(await screen.findByRole("region", { name: "Investitsiyalar" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "So'nggi investitsiyalar" })).toBeNull();
  });

  it("davr almashsa — o'sha investorga yangi `months` bilan", async () => {
    const user = userEvent.setup();
    mockApi();
    renderControl();

    await user.click(await screen.findByRole("radio", { name: "24 oy" }));
    await waitFor(() => expect(calls.filter((call) => call.url === "investors/7/dashboard").at(-1)?.params).toEqual({ months: 24 }));
  });

  it("⭐ boshqa investor ochilsa — uning so'rovi, oldingisining ismi qolmaydi", async () => {
    const { Route, Routes, useNavigate } = await import("react-router-dom");
    const InvestorControlPage = (await import("./InvestorControlPage")).default;
    calls.length = 0;
    vi.spyOn(api, "get").mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
      calls.push({ url, params: config?.params });
      if (url === "investors/7/dashboard") return { data: dashboardBody };
      if (url === "investors/8/dashboard") return new Promise(() => undefined);
      return { data: { data: { items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } } } };
    });
    const Next = () => {
      const navigate = useNavigate();
      return <button onClick={() => navigate("/investor/8")}>Keyingi</button>;
    };
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/investor/:investorId" element={<><Next /><InvestorControlPage /></>} />
      </Routes>,
      { route: "/investor/7", preloadedState: superadmin },
    );

    expect(await screen.findByRole("heading", { level: 1, name: "Investor kabineti · Habibulla Nazirov" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keyingi" }));

    await waitFor(() => expect(calls.some((call) => call.url === "investors/8/dashboard")).toBe(true));
    expect(screen.queryByText("Investor kabineti · Habibulla Nazirov")).toBeNull();
  });

  it("⭐ 404 — «Investor topilmadi», investor holat ekrani va «Chiqish» yo'q", async () => {
    mockApi(() => Promise.reject({ isAxiosError: true, response: { status: 404, data: { message: "raw backend" } } }));
    renderControl();

    expect(await screen.findByText("Investor topilmadi")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Chiqish" })).toBeNull();
    expect(screen.queryByText(/raw backend/)).toBeNull();
    expect(logoutAndRedirect).not.toHaveBeenCalled();
  });

  it("investor o'zi — avvalgidek `investors/me/*`, nazorat belgisi yo'q", async () => {
    mockApi();
    vi.spyOn(api, "get").mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
      calls.push({ url, params: config?.params });
      if (url === "investors/me/dashboard") return { data: dashboardBody };
      return { data: { data: { items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } } } };
    });
    renderWithProviders(<InvestorDashboardPage now={NOW} />, {
      route: "/",
      preloadedState: { role: { id: "42", role: "investor", region: null, name: "Habibulla Nazirov" } } as unknown as Partial<RootState>,
    });

    expect(await screen.findByRole("heading", { level: 1, name: "Bosh sahifa" })).toBeInTheDocument();
    expect(screen.queryByText("Nazorat")).toBeNull();
    expect(calls.some((call) => call.url === "investors/me/dashboard")).toBe(true);
    expect(calls.some((call) => /^investors\/\d+\/dashboard$/.test(call.url))).toBe(false);
  });
});
