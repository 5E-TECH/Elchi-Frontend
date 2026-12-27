import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import Markets from "./index";

/**
 * «Qabul va yaratish» → «Marketlar» (dizayn v2, maket `superadmin-neworders-markets`): jadval, kunlik xulosa,
 * mijoz tomonidagi qidiruv va saralash, holatlar (bo'sh, natija yo'q, xato), telefonda kartalar, market roli
 * yo'naltirilishi.
 */

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../../shared/api/api", () => ({
  api: { get: mocks.get, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  API_TIMEOUT_MS: 20_000,
  LONG_REQUEST_TIMEOUT_MS: 120_000,
}));

const TODAY_MARKETS = [
  { market_id: "11", orders_count: 9, total_price_sum: 4860000, market: { name: "Nur Elektronika", phone_number: "+998936041872" } },
  { market_id: "12", orders_count: 14, total_price_sum: 3420000, market: { name: "Baraka Shop", phone_number: "+998903152241" } },
  { market_id: "13", orders_count: 2, total_price_sum: 310000, market: { name: "Oila Market", phone_number: "+998952407658" } },
];

const respondWith = (markets: unknown) => {
  mocks.get.mockImplementation((url: string) =>
    url === "orders/markets/new"
      ? markets instanceof Error
        ? Promise.reject(markets)
        : Promise.resolve({ data: { data: markets } })
      : Promise.resolve({ data: { data: [] } }),
  );
};

const LocationProbe = () => <span data-testid="location">{useLocation().pathname}</span>;
const FullLocationProbe = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{`${pathname}${search}`}</span>;
};

const stateFor = (role: string, branchType?: string, id = `${role}-1`) =>
  ({
    role: { id, role, region: null, name: role },
    user: {
      user: { id, role, ...(branchType ? { branch: { id: "1", type: branchType } } : {}) },
      isAuthenticated: true,
      accessToken: null,
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  }) as never;

const renderMarkets = (role = "admin", branchType?: string, id?: string) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/new-orders" element={<Markets />} />
        <Route path="/new-orders/:marketId" element={<p>Market sahifasi</p>} />
      </Routes>
      <LocationProbe />
    </>,
    { route: "/new-orders", preloadedState: stateFor(role, branchType, id) },
  );

const bodyRows = () => within(screen.getByRole("table", { name: "Marketlar" })).getAllByRole("row").slice(1);
const marketNames = () => bodyRows().map((row) => within(row).getAllByRole("link")[0].textContent);

describe("Marketlar — jadval va xulosa", () => {
  beforeEach(() => respondWith(TODAY_MARKETS));

  it("qatorlar: buyurtmalar soni bo'yicha kamayish (sukut), havolalar, telefon va summa formati", async () => {
    renderMarkets();

    await waitFor(() => expect(marketNames()).toEqual(["Baraka Shop", "Nur Elektronika", "Oila Market"]));
    const header = screen.getByRole("columnheader", { name: /Buyurtmalar/ });
    expect(header).toHaveAttribute("aria-sort", "descending");

    const [first] = bodyRows();
    expect(within(first).getByRole("link", { name: "Baraka Shop" })).toHaveAttribute("href", "/new-orders/12");
    expect(within(first).getByRole("link", { name: "Baraka Shop ni ochish" })).toHaveAttribute("href", "/new-orders/12");
    expect(first).toHaveTextContent("+998 90 315 22 41");
    expect(first).toHaveTextContent("14 ta");
    expect(first).toHaveTextContent("3 420 000 so'm");
  });

  it("tablar variantida xulosa qidiruv yonida, «Bugun:» siz", async () => {
    renderMarkets("superadmin");

    const card = screen.getByRole("region", { name: "Qabul kutayotgan buyurtmalar" });
    await waitFor(() =>
      expect(within(card).getByText(/ta market/).closest("p")).toHaveTextContent(
        "3 ta market · 25 ta buyurtma · jami 8 590 000 so'm",
      ),
    );
    expect(within(card).queryByText(/Bugun:/)).not.toBeInTheDocument();
  });

  it("HQ registratori (tablar bor): xulosa «Bugun: …» bilan, havola «… buyurtmalarini ochish» (maket registrator-new-orders-markets)", async () => {
    renderMarkets("registrator", "HQ");

    const card = screen.getByRole("region", { name: "Qabul kutayotgan buyurtmalar" });
    await waitFor(() =>
      expect(within(card).getByText(/ta market/).closest("p")).toHaveTextContent(
        "Bugun: 3 ta market · 25 ta buyurtma · jami 8 590 000 so'm",
      ),
    );
    const [first] = bodyRows();
    expect(within(first).getByRole("link", { name: "Baraka Shop buyurtmalarini ochish" })).toHaveAttribute(
      "href",
      "/new-orders/12",
    );
  });

  it.each([
    ["manager", "HQ", ["Marketlar", "Kiruvchi posilkalar"]],
    // 9rzmWFVm: registratorda «Tashqi saytlar» va «Filial paketlari» ham.
    ["registrator", "REGIONAL", ["Marketlar", "Kiruvchi posilkalar", "Tashqi saytlar", "Filial paketlari"]],
  ])("%s (%s): karta tablar bilan (alohida «Marketlar» sarlavhasi yo'q), «Bugun: …» qidiruv yonida", async (role, branchType, tabNames) => {
    renderMarkets(role, branchType);

    const card = screen.getByRole("region", { name: "Qabul kutayotgan buyurtmalar" });
    const tabs = within(card).getByRole("navigation", { name: "Qabul manbalari" });
    expect(within(tabs).getAllByRole("link").map((link) => link.textContent?.replace(/\s*\d+$/, ""))).toEqual(
      tabNames,
    );
    expect(within(card).queryByRole("heading", { level: 2, name: "Marketlar" })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(card).getByText(/ta market/).closest("p")).toHaveTextContent(
        "Bugun: 3 ta market · 25 ta buyurtma · jami 8 590 000 so'm",
      ),
    );
  });

  it("saralash: «Market» bosilsa nom bo'yicha, yana bosilsa teskari", async () => {
    const user = userEvent.setup();
    renderMarkets();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));

    await user.click(screen.getByRole("button", { name: /^Market/ }));
    expect(marketNames()).toEqual(["Baraka Shop", "Nur Elektronika", "Oila Market"]);
    await user.click(screen.getByRole("button", { name: /^Market/ }));
    expect(marketNames()).toEqual(["Oila Market", "Nur Elektronika", "Baraka Shop"]);

    await user.click(screen.getByRole("button", { name: /Umumiy summa/ }));
    expect(marketNames()).toEqual(["Nur Elektronika", "Baraka Shop", "Oila Market"]);
  });

  it("qatorni bosish market buyurtmalarini ochadi (v1 dagidek)", async () => {
    const user = userEvent.setup();
    renderMarkets();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));

    await user.click(within(bodyRows()[1]).getByText("+998 93 604 18 72"));
    expect(screen.getByTestId("location")).toHaveTextContent("/new-orders/11");
  });
});

describe("Marketlar — qidiruv (mijoz tomonida)", () => {
  beforeEach(() => respondWith(TODAY_MARKETS));

  it("nom va telefon raqami bo'yicha; natija yo'q — «Qidiruvni tozalash»", async () => {
    const user = userEvent.setup();
    renderMarkets();
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
    const search = screen.getByRole("searchbox", { name: "Marketlarni qidirish" });
    expect(search).toHaveAttribute("placeholder", "Market nomi yoki telefon raqami");

    await user.type(search, "oila");
    expect(marketNames()).toEqual(["Oila Market"]);

    await user.clear(search);
    await user.type(search, "93 604");
    expect(marketNames()).toEqual(["Nur Elektronika"]);

    await user.clear(search);
    await user.type(search, "Chilonzor");
    const noMatch = screen.getByText("Bu qidiruv bo'yicha market topilmadi").parentElement as HTMLElement;
    // Maydondagi × ham «Qidiruvni tozalash» — bo'sh holatdagi tugmani bosamiz.
    await user.click(within(noMatch).getByRole("button", { name: "Qidiruvni tozalash" }));
    expect(bodyRows()).toHaveLength(3);
    expect(search).toHaveValue("");

    // Qidiruv backendga yuborilmaydi (endpoint qidiruvni qabul qilmaydi) — so'rov bitta.
    expect(mocks.get.mock.calls.filter(([url]) => url === "orders/markets/new")).toHaveLength(1);
  });
});

describe("Marketlar — holatlar", () => {
  it("bo'sh kun: «Bugun buyurtma yo'q»", async () => {
    respondWith([]);
    renderMarkets();
    expect(await screen.findByText("Bugun buyurtma yo'q")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("xato: «Qayta urinish» so'rovni qaytaradi, xulosa yozilmaydi", async () => {
    const user = userEvent.setup();
    respondWith(new Error("Network Error"));
    renderMarkets();

    const retry = await screen.findByRole("button", { name: "Qayta urinish" });
    expect(screen.queryByText(/ta market/)).not.toBeInTheDocument();

    respondWith(TODAY_MARKETS);
    await user.click(retry);
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
  });
});

describe("Marketlar — telefon (< 768): kartalar", () => {
  const original = window.matchMedia;
  beforeEach(() => {
    respondWith(TODAY_MARKETS);
    window.matchMedia = ((query: string) => ({
      matches: query.includes("max-width: 767px"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = original;
  });

  it("har market — bitta havola: nom, summa, telefon · buyurtmalar", async () => {
    renderMarkets("manager", "HYBRID");

    const list = await screen.findByRole("list", { name: "Marketlar" });
    const cards = within(list).getAllByRole("link");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveAttribute("href", "/new-orders/12");
    expect(cards[0]).toHaveTextContent("Baraka Shop3 420 000 so'm+998 90 315 22 41 · 14 ta buyurtma");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("⭐ wTu14ux7: kartada «· N / M qabul qilindi»", async () => {
    respondWithProgress(TODAY_MARKETS, PROGRESS);
    renderMarkets("manager", "HYBRID");

    const list = await screen.findByRole("list", { name: "Marketlar" });
    await waitFor(() => expect(within(list).getAllByRole("link")).toHaveLength(4));
    const cards = within(list).getAllByRole("link");
    expect(cards[1]).toHaveTextContent(
      "Nur Elektronika4 860 000 so'm+998 93 604 18 72 · 9 ta buyurtma · 3 / 12 qabul qilindi",
    );
    expect(cards[3]).toHaveTextContent("Yangi Do'kon0 so'm+998 97 700 11 22 · 0 ta buyurtma · 4 / 4 qabul qilindi");
  });
});

/** wTu14ux7: `GET orders/intake-progress` — 11: 3 ta qabul qilingan; 20: bugun hammasi qabul qilingan (4 ta). */
const PROGRESS = {
  statusCode: 200,
  message: "Intake progress",
  data: {
    business_day: "2026-12-01",
    totals: { total: 32, received: 7, waiting: 25 },
    markets: [
      { market_id: "12", total: 14, received: 0, waiting: 14, market: { id: "12", name: "Baraka Shop" } },
      { market_id: "11", total: 12, received: 3, waiting: 9, market: { id: "11", name: "Nur Elektronika" } },
      { market_id: "13", total: 2, received: 0, waiting: 2, market: { id: "13", name: "Oila Market" } },
      {
        market_id: "20",
        total: 4,
        received: 4,
        waiting: 0,
        market: { id: "20", name: "Yangi Do'kon", phone_number: "+998977001122" },
      },
    ],
  },
};

const respondWithProgress = (markets: unknown, progress: unknown) => {
  mocks.get.mockImplementation((url: string) => {
    if (url === "orders/markets/new") {
      return markets instanceof Error ? Promise.reject(markets) : Promise.resolve({ data: { data: markets } });
    }
    if (url === "orders/intake-progress") {
      return progress instanceof Error ? Promise.reject(progress) : Promise.resolve({ data: progress });
    }
    return Promise.resolve({ data: { data: [] } });
  });
};

const rowByName = (name: string) =>
  bodyRows().find((row) => within(row).queryAllByRole("link")[0]?.textContent === name)!;

describe("Marketlar — bugun nechta buyurtma bor va nechtasi qabul qilingan (wTu14ux7)", () => {
  it("⭐ xulosa: jami = kutayotgan + qabul qilingan; summa — kutayotganlarniki", async () => {
    respondWithProgress(TODAY_MARKETS, PROGRESS);
    renderMarkets("registrator", "HQ");

    await waitFor(() =>
      expect(screen.getByTestId("new-orders-markets-summary")).toHaveTextContent(
        "Bugun: 4 ta market · 32 ta buyurtma · 7 tasi qabul qilindi · 25 tasi kutyapti · kutayotganlar 8 590 000 so'm",
      ),
    );
    expect(mocks.get).toHaveBeenCalledWith("orders/intake-progress", expect.objectContaining({ params: undefined }));
  });

  it("⭐ «Qabul qilindi» ustuni «qabul / jami»; bugun hammasi qabul qilingan market «0 ta» va «4 / 4» bilan pastda", async () => {
    respondWithProgress(TODAY_MARKETS, PROGRESS);
    renderMarkets();

    await waitFor(() =>
      expect(marketNames()).toEqual(["Baraka Shop", "Nur Elektronika", "Oila Market", "Yangi Do'kon"]),
    );
    expect(screen.getByRole("columnheader", { name: /Qabul qilindi/ })).toBeInTheDocument();
    expect(within(rowByName("Nur Elektronika")).getByText("3 / 12")).toHaveAttribute(
      "title",
      "Bugun 12 tadan 3 tasi qabul qilindi",
    );
    expect(within(rowByName("Baraka Shop")).getByText("0 / 14")).toBeInTheDocument();
    const done = rowByName("Yangi Do'kon");
    expect(within(done).getByText("0 ta")).toBeInTheDocument();
    expect(within(done).getByText("4 / 4")).toHaveClass("text-success-fg");
    expect(within(done).getByRole("link", { name: "Yangi Do'kon" })).toHaveAttribute("href", "/new-orders/20");
    // Summa: hammasi qabul qilingan marketda kutayotgan summa 0.
    expect(within(done).getByText("0 so'm")).toBeInTheDocument();
  });

  it("saralash: «Qabul qilindi» bosilsa ko'p qabul qilingan tepada", async () => {
    const user = userEvent.setup();
    respondWithProgress(TODAY_MARKETS, PROGRESS);
    renderMarkets();

    await waitFor(() => expect(bodyRows()).toHaveLength(4));
    await user.click(screen.getByRole("button", { name: /^Qabul qilindi/ }));
    expect(marketNames().slice(0, 2)).toEqual(["Yangi Do'kon", "Nur Elektronika"]);
  });

  it("⭐ hisob so'rovi xato — ro'yxat va eski xulosa, ustunda «—» (yolg'on «0» yo'q)", async () => {
    respondWithProgress(TODAY_MARKETS, new Error("Network Error"));
    renderMarkets();

    await waitFor(() =>
      expect(screen.getByTestId("new-orders-markets-summary")).toHaveTextContent(
        "3 ta market · 25 ta buyurtma · jami 8 590 000 so'm",
      ),
    );
    expect(bodyRows()).toHaveLength(3);
    expect(within(rowByName("Nur Elektronika")).getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/qabul qilindi/)).not.toBeInTheDocument();
  });

  it("ro'yxat xato — hisobdagi «hammasi qabul qilingan» qatorlar yolg'iz chiqmaydi", async () => {
    respondWithProgress(new Error("Network Error"), PROGRESS);
    renderMarkets();

    expect(await screen.findByRole("button", { name: "Qayta urinish" })).toBeInTheDocument();
    expect(screen.queryByText("Yangi Do'kon")).not.toBeInTheDocument();
    expect(screen.queryByTestId("new-orders-markets-summary")).not.toBeInTheDocument();
  });

  it("kutayotgan qolmagan, lekin bugun qabul qilingan — «Bugun buyurtma yo'q» o'rniga qabul qilinganlar", async () => {
    respondWithProgress([], {
      data: {
        totals: { total: 4, received: 4, waiting: 0 },
        markets: [PROGRESS.data.markets[3]],
      },
    });
    renderMarkets();

    await waitFor(() => expect(marketNames()).toEqual(["Yangi Do'kon"]));
    expect(screen.queryByText("Bugun buyurtma yo'q")).not.toBeInTheDocument();
    expect(screen.getByTestId("new-orders-markets-summary")).toHaveTextContent(
      "1 ta market · 4 ta buyurtma · 4 tasi qabul qilindi · 0 tasi kutyapti · kutayotganlar 0 so'm",
    );
  });
});

/** rW9GHdyU: 30-noyabr tanlangan — o'sha kuni qabul qilinganlar; kutayotganlar (12) ro'yxatga kirmaydi. */
const HISTORY = {
  statusCode: 200,
  data: {
    business_day: "2026-12-01",
    start_day: "2026-11-30",
    end_day: "2026-11-30",
    totals: { total: 39, received: 25, waiting: 14, received_amount: 5100000 },
    markets: [
      { market_id: "12", total: 14, received: 0, waiting: 14, received_amount: 0, market: { id: "12", name: "Baraka Shop" } },
      { market_id: "11", total: 7, received: 7, waiting: 0, received_amount: 4000000, market: { id: "11", name: "Nur Elektronika" } },
      { market_id: "20", total: 18, received: 18, waiting: 0, received_amount: 1100000, market: { id: "20", name: "Yangi Do'kon" } },
    ],
  },
};

describe("Marketlar — o'tgan kun (rW9GHdyU)", () => {
  // Kun qurilma soatidan: 2026-12-01 15:00 Toshkent.
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T10:00:00.000Z") }));
  afterEach(() => vi.useRealTimers());

  const respondWithHistory = (history: unknown = HISTORY) =>
    mocks.get.mockImplementation((url: string, config?: { params?: { start_day?: string } }) => {
      if (url === "orders/markets/new") return Promise.resolve({ data: { data: TODAY_MARKETS } });
      if (url === "orders/intake-progress") {
        if (!config?.params?.start_day) return Promise.resolve({ data: PROGRESS });
        return history instanceof Error ? Promise.reject(history) : Promise.resolve({ data: history });
      }
      return Promise.resolve({ data: { data: [] } });
    });

  const renderAt = (route: string) =>
    renderWithProviders(
      <>
        <Routes>
          <Route path="/new-orders" element={<Markets />} />
          <Route path="/new-orders/:marketId" element={<p>Market sahifasi</p>} />
        </Routes>
        <FullLocationProbe />
      </>,
      { route, preloadedState: stateFor("registrator", "HQ") },
    );

  it("⭐ TC2: «Kecha» tanlansa — har marketning o'sha kungi soni va summasi; URL'da; qator shu kun bilan ochiladi", async () => {
    const user = userEvent.setup();
    respondWithHistory();
    renderAt("/new-orders");
    await waitFor(() => expect(bodyRows()).toHaveLength(4));

    await user.click(screen.getByRole("button", { name: /^Qabul qilingan kun/ }));
    await user.click(await screen.findByRole("button", { name: "Kecha" }));

    await waitFor(() => expect(marketNames()).toEqual(["Yangi Do'kon", "Nur Elektronika"]));
    expect(screen.getByTestId("location")).toHaveTextContent("/new-orders?from=2026-11-30&to=2026-11-30");
    expect(mocks.get).toHaveBeenCalledWith(
      "orders/intake-progress",
      expect.objectContaining({ params: { start_day: "2026-11-30", end_day: "2026-11-30" } }),
    );
    const [first] = bodyRows();
    expect(within(first).getByText("18 ta")).toBeInTheDocument();
    expect(within(first).getByText("1 100 000 so'm")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /^Buyurtmalar/ })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Qabul qilindi/ })).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByTestId("new-orders-markets-summary")).toHaveTextContent(
      /^2 ta market · 25 tasi qabul qilindi · jami 5 100 000 so'm$/,
    );
    expect(within(first).getByRole("link", { name: "Yangi Do'kon" })).toHaveAttribute(
      "href",
      "/new-orders/20?tab=received&from=2026-11-30&to=2026-11-30",
    );
  });

  it("⭐ sana URL'dan tiklanadi; «Bugun» tanlansa — kunlik ro'yxat va toza manzil", async () => {
    const user = userEvent.setup();
    respondWithHistory();
    renderAt("/new-orders?from=2026-11-30&to=2026-11-30");
    await waitFor(() => expect(marketNames()).toEqual(["Yangi Do'kon", "Nur Elektronika"]));

    await user.click(screen.getByRole("button", { name: /^Qabul qilingan kun/ }));
    await user.click(await screen.findByRole("button", { name: "Bugun" }));

    await waitFor(() => expect(bodyRows()).toHaveLength(4));
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/new-orders$/);
  });

  it("o'sha kuni hech narsa qabul qilinmagan — «Bugunga qaytish»; xato — «Qayta urinish», son yozilmaydi", async () => {
    const user = userEvent.setup();
    respondWithHistory({ data: { ...HISTORY.data, markets: [HISTORY.data.markets[0]] } });
    const { unmount } = renderAt("/new-orders?from=2026-11-30&to=2026-11-30");
    expect(await screen.findByText("Bu sanada buyurtma qabul qilinmagan")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Bugunga qaytish" }));
    await waitFor(() => expect(bodyRows()).toHaveLength(4));
    unmount();

    respondWithHistory(new Error("Network Error"));
    renderAt("/new-orders?from=2026-11-30&to=2026-11-30");
    expect(await screen.findByRole("button", { name: "Qayta urinish" })).toBeInTheDocument();
    expect(screen.queryByTestId("new-orders-markets-summary")).not.toBeInTheDocument();
  });
});

describe("Marketlar — market roli", () => {
  it("o'z «Yangi buyurtmalar» sahifasiga yo'naltiriladi, ro'yxat so'ralmaydi", async () => {
    respondWith(TODAY_MARKETS);
    renderMarkets("market", undefined, "121");

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/new-orders/121"));
    expect(mocks.get.mock.calls.map(([url]) => url)).not.toContain("orders/markets/new");
  });
});
