import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import MainCashbox from "./mainCashbox";
import { historyPageResponse, historySummaryResponse } from "../../../test/cashboxHistorySummary";
import { renderWithProviders } from "../../../test/test-utils";

/**
 * «Asosiy kassa» tarixi server sahifalashi bilan (2026-12-24). Ilgari sahifa butun tarixni (`limit=10000`) yuklab,
 * davr jamlari, manbalar, iz juftlari va sahifalashni brauzerda qilardi. Endi: `GET finance/history?page=&limit=` —
 * faqat ko'rinayotgan qatorlar, `GET finance/history/summary` — jamlar. Kartalardagi raqamlar o'zgarmaydi: ular
 * sahifadagi 10 qatordan emas, BUTUN tarixdan. Faqat HTTP qatlami almashtirilgan.
 */

type RequestConfig = { params?: Record<string, unknown> };
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));

vi.mock("../../../shared/api/api", () => ({
  api: http,
  API_TIMEOUT_MS: 20_000,
  LONG_REQUEST_TIMEOUT_MS: 120_000,
}));
vi.mock("./lib/exportMainCashboxReport", () => ({ exportMainCashboxReport: vi.fn() }));
vi.mock("../../../entities/markets", () => ({
  useMarkets: () => ({ useGetMarkets: () => ({ data: undefined, isLoading: false }) }),
}));
vi.mock("../../../entities/branch/api/useBranches", () => ({
  useBranches: () => ({ data: undefined, isLoading: false }),
}));
vi.mock("./SalaryPayDialog", () => ({ default: () => null }));
vi.mock("./CashboxFormPopup", () => ({ default: () => null }));
vi.mock("./MainCashboxBalanceChart", () => ({ default: () => null }));

const HISTORY_URL = "finance/history";
const SUMMARY_URL = "finance/history/summary";

const superadmin = { role: { id: "1", role: "superadmin", region: null, name: "Admin" } } as never;
const manager = { role: { id: "198", role: "manager", region: null, name: "Menejer" } } as never;

// Payshanba, 08.10.2026 18:00 (Toshkent) — hafta dushanbadan (05.10), oy 1-kunidan.
const NOW = new Date("2026-10-08T13:00:00.000Z");

const row = (id: number, overrides: Record<string, unknown> = {}) => ({
  id: String(id),
  amount: 100_000,
  operation_type: "income",
  source_type: "courier_payment",
  payment_method: "cash",
  cashbox_type: "main",
  comment: `Izoh ${id}`,
  createdAt: "2026-10-08T05:00:00.000Z",
  ...overrides,
});

/**
 * 25 ta qator (yangisi tepada), server tartibida. Birinchi sahifa (10 ta) — faqat bugungi kirimlar; chiqimlar, hafta
 * va oy yozuvlari keyingi sahifalarda: jamlar sahifadagi qatorlardan olinsa — raqamlar darhol noto'g'ri chiqadi.
 */
const ROWS = [
  // O'tkazma izi — serverda bitta qator bo'lib keladi (jufti `pass_through_partner` da), jamlarga kirmaydi.
  row(700, {
    amount: 300_000,
    comment: "Iz",
    pass_through: true,
    pass_through_pair_id: "699",
    source_user: { id: "5", name: "Ali Valiyev", role: "courier" },
    pass_through_partner: {
      ...row(699, { amount: 300_000, operation_type: "expense", source_type: "market_payment", comment: "Iz" }),
      pass_through: true,
      pass_through_pair_id: "700",
      source_user: { id: "9", name: "Baraka Shop", role: "market" },
    },
  }),
  ...Array.from({ length: 12 }, (_, index) => row(600 - index)),
  row(500, { amount: 450_000, operation_type: "expense", source_type: "market_payment" }),
  row(499, { amount: 2_000_000, source_type: "manual_income", createdAt: "2026-10-06T05:00:00.000Z" }),
  row(498, {
    amount: 750_000,
    operation_type: "expense",
    source_type: "manual_expense",
    createdAt: "2026-10-02T05:00:00.000Z",
  }),
  // O'tgan oy — kartalarga kirmaydi, ro'yxatda bor.
  ...Array.from({ length: 9 }, (_, index) => row(400 - index, { createdAt: "2026-09-20T05:00:00.000Z" })),
];

const LocationProbe = () => {
  const { search } = useLocation();
  return <span data-testid="search">{search}</span>;
};
const currentSearch = () => screen.getByTestId("search").textContent ?? "";

const calls = (url: string) =>
  http.get.mock.calls
    .filter(([calledUrl]) => calledUrl === url)
    .map(([, config]) => (config as RequestConfig | undefined)?.params);

const httpError = (status: number) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data: { statusCode: status, message: "RAW_BACKEND_TEXT" } },
  });

const server = {
  rows: ROWS as unknown[],
  summaryError: null as number | null,
  summaryBody: null as unknown,
  /** Mos kelgan ro'yxat so'rovining javobi `release()` gacha kutadi (sekin internet). */
  hold: null as ((params: Record<string, unknown>) => boolean) | null,
  release: () => {},
};

const open = (route = "/payments/main-cashbox", preloadedState: never = superadmin) =>
  renderWithProviders(
    <>
      <MainCashbox />
      <LocationProbe />
    </>,
    { route, preloadedState },
  );

const historyTable = () => screen.findByRole("table", { name: "Operatsiyalar tarixi" });
const comments = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((tableRow) => /Izoh \d+/.exec(tableRow.textContent ?? "")?.[0] ?? "Iz");
const nextPage = () => screen.getByRole("button", { name: "Keyingi sahifa" });
/** Kompyuter kartalari va telefon kartasi ikkalasi DOM'da — «Bugun» ikki marta. */
const periodLabels = () => [
  ...new Set(
    screen
      .getAllByRole("img")
      .map((image) => (image.getAttribute("aria-label") ?? "").replace(/\s/g, " "))
      .filter((label) => /^(Bugun|Bu hafta|Bu oy):/.test(label)),
  ),
];
const FULL_HISTORY_LABELS = [
  expect.stringMatching(/^Bugun: kirim 1 200 000 so'm, chiqim 450 000 so'm/),
  expect.stringMatching(/^Bu hafta: kirim 3 200 000 so'm, chiqim 450 000 so'm/),
  expect.stringMatching(/^Bu oy: kirim 3 200 000 so'm, chiqim 1 200 000 so'm/),
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  window.sessionStorage.clear();
  Object.values(http).forEach((fn) => fn.mockReset());
  server.rows = ROWS;
  server.summaryError = null;
  server.summaryBody = null;
  server.hold = null;
  server.release = () => {};
  http.get.mockImplementation(async (url: string, config?: RequestConfig) => {
    if (url === HISTORY_URL) {
      if (server.hold?.(config?.params ?? {})) {
        await new Promise<void>((resolve) => (server.release = resolve));
      }
      return { data: historyPageResponse(server.rows, config?.params) };
    }
    if (url === SUMMARY_URL) {
      if (server.summaryError) throw httpError(server.summaryError);
      return { data: server.summaryBody ?? historySummaryResponse(server.rows, NOW) };
    }
    return { data: { statusCode: 200, message: "success", data: {} } };
  });
});

afterEach(() => {
  vi.useRealTimers();
});

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe("Asosiy kassa — tarix server sahifalashi bilan", () => {
  it("bitta sahifa so'raladi (10 000 emas); soni va jamlar butun tarixdan; o'tkazma izi — bitta qator", async () => {
    open();
    const table = await historyTable();

    expect(comments(table)).toEqual(["Iz", ...Array.from({ length: 9 }, (_, index) => `Izoh ${600 - index}`)]);
    expect(calls(HISTORY_URL)).toEqual([{ page: 1, limit: 10, cashbox_type: "main" }]);
    expect(calls(SUMMARY_URL)).toEqual([{ cashbox_type: "main" }]);
    expect(screen.getByText(/^25 ta operatsiya · barcha vaqt$/)).toBeInTheDocument();
    // Iz qatori jufti bilan: «Ali Valiyev → Baraka Shop».
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Ali Valiyev → Baraka Shop");

    await waitFor(() => expect(periodLabels()).toEqual(expect.arrayContaining(FULL_HISTORY_LABELS)));
    expect(periodLabels()).toHaveLength(3);
  });

  it("manbalar: shu oy, kamayish tartibida — sahifada yo'q yozuvlar ham (qo'lda kirim, xarajat)", async () => {
    open();
    const heading = await screen.findByRole("heading", { name: "Pul qayerdan keldi, qayerga ketdi" });
    const card = heading.closest("section") ?? document.body;
    await waitFor(() => expect(within(card).getAllByRole("listitem")).toHaveLength(4));
    const texts = within(card)
      .getAllByRole("listitem")
      .map((item) => (item.textContent ?? "").replace(/\s/g, " "));
    // Ulush — yo'nalish jamidan (kirim 3,2 mln, chiqim 1,2 mln).
    expect(texts).toEqual([
      expect.stringMatching(/^Qo'lda kirim2 mln · 63%/),
      expect.stringMatching(/^Kuryer to'lovi1,2 mln · 38%/),
      expect.stringMatching(/750 ming · 63%/),
      expect.stringMatching(/^Market to'lovi450 ming · 38%/),
    ]);
  });

  it("keyingi sahifa: faqat ro'yxat so'raladi, kutilayotganda eski qatorlar turadi, kartalar o'zgarmaydi", async () => {
    const user = userEvent.setup();
    open();
    await historyTable();
    await waitFor(() => expect(periodLabels()).toHaveLength(3));
    const before = periodLabels();

    server.hold = (params) => params.page === 2;
    await user.click(nextPage());
    await waitFor(() => expect(calls(HISTORY_URL)).toHaveLength(2));
    // Javob hali yo'q: skelet emas, 1-sahifa qatorlari; soni ham, jamlar ham joyida.
    expect(comments(await historyTable())[1]).toBe("Izoh 600");
    expect(screen.getByText(/^25 ta operatsiya · barcha vaqt$/)).toBeInTheDocument();
    expect(periodLabels()).toEqual(before);

    await act(async () => server.release());
    await waitFor(async () => expect(comments(await historyTable())[0]).toBe("Izoh 591"));
    expect(currentSearch()).toContain("history_page=2");
    expect(calls(HISTORY_URL).at(-1)).toEqual({ page: 2, limit: 10, cashbox_type: "main" });
    expect(calls(SUMMARY_URL)).toHaveLength(1);
    expect(periodLabels()).toEqual(before);
  });

  it("havola `?history_page=3&history_limit=10` — darhol o'sha sahifa; yo'q sahifa — oxirgisiga o'tadi", async () => {
    const view = open("/payments/main-cashbox?history_page=3");
    expect(comments(await historyTable())).toHaveLength(5);
    expect(calls(HISTORY_URL)).toEqual([{ page: 3, limit: 10, cashbox_type: "main" }]);
    view.unmount();

    http.get.mockClear();
    open("/payments/main-cashbox?history_page=9");
    expect(comments(await historyTable())).toHaveLength(5);
    expect(screen.queryByText("Operatsiyalar yo'q")).not.toBeInTheDocument();
    await waitFor(() => expect(currentSearch()).toContain("history_page=3"));
    expect(calls(HISTORY_URL).map((params) => params?.page)).toEqual([9, 3]);
  });

  it("filtr: ro'yxat ham, jamlar ham o'sha sana va to'lov usuli bilan; menejer — `cashbox_type` siz", async () => {
    const query = "?from=2026-10-01&to=2026-10-08&payment_method=cash";
    const filters = { from_date: "2026-10-01", to_date: "2026-10-08", payment_method: "cash" };
    const view = open(`/payments/main-cashbox${query}`);
    await historyTable();
    expect(calls(HISTORY_URL)).toEqual([{ page: 1, limit: 10, cashbox_type: "main", ...filters }]);
    expect(calls(SUMMARY_URL)).toEqual([{ cashbox_type: "main", ...filters }]);
    view.unmount();

    http.get.mockClear();
    open(`/payments/main-cashbox${query}`, manager);
    await historyTable();
    expect(calls(HISTORY_URL)).toEqual([{ page: 1, limit: 10, ...filters }]);
    expect(calls(SUMMARY_URL)).toEqual([filters]);
  });

  it("filtr almashganda eski filtrning soni va sahifalari ko'rsatilmaydi (yangi javob kelguncha)", async () => {
    const user = userEvent.setup();
    open();
    await historyTable();
    expect(screen.getByText(/^25 ta operatsiya · barcha vaqt$/)).toBeInTheDocument();

    server.hold = (params) => params.payment_method === "cash";
    // Kompyuter va telefon filtri ikkalasi DOM'da — birinchisi kompyuterniki.
    await user.click(screen.getAllByLabelText("To'lov usuli")[0]);
    await user.click(await screen.findByRole("option", { name: "Naqd" }));
    await waitFor(() => expect(calls(HISTORY_URL)).toHaveLength(2));
    expect(screen.queryByText(/ta operatsiya · barcha vaqt$/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Keyingi sahifa" })).not.toBeInTheDocument();

    server.rows = ROWS.slice(1, 4);
    await act(async () => server.release());
    expect(await screen.findByText(/^3 ta operatsiya · barcha vaqt$/)).toBeInTheDocument();
  });

  it.each([
    ["xato (403)", () => (server.summaryError = 403)],
    ["buzuq javob", () => (server.summaryBody = { statusCode: 200, data: [] })],
  ])("jamlar yuklanmadi — %s: kartalarda «—», 0 emas; ro'yxat ishlayveradi", async (_label, fail) => {
    fail();
    open();
    expect(comments(await historyTable())).toHaveLength(10);

    // 3 ta davr kartasi, telefon kartasi va «bugungi sof oqim».
    await waitFor(() => expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(5));
    expect(periodLabels()).toEqual([]);
    expect(document.body).not.toHaveTextContent("RAW_BACKEND_TEXT");
  });

  it("jamlar xatosida «Qayta urinish» — faqat jamlar qayta so'raladi", async () => {
    server.summaryBody = { statusCode: 200, data: [] };
    const user = userEvent.setup();
    open();
    const retry = await screen.findByRole("button", { name: "Qayta urinish" });

    server.summaryBody = null;
    await user.click(retry);
    await waitFor(() => expect(periodLabels()).toEqual(expect.arrayContaining(FULL_HISTORY_LABELS)));
    expect(calls(HISTORY_URL)).toHaveLength(1);
  });
});
