import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { getTodayRange } from "../../../shared/lib/dateRange";
import BranchDashboardPage from "./BranchDashboardPage";

const getDashboardMock = vi.hoisted(() => vi.fn());

vi.mock("../../../entities/dashboard", () => ({
  useDashboard: () => ({ getDashboard: getDashboardMock }),
}));

const branchDashboard = {
  role: "MANAGER",
  today_orders_count: 0,
  week_orders_count: 0,
  active_batches_count: 2,
  couriers_count: 4,
  cards: {
    orders: { total: 7, new: 1, on_the_road: 2, delivered: 3, returned: 1 },
    markets: [
      { id: "m1", name: "Baraka Shop", orders: 5, amount: 4_800_000 },
      { id: "m2", name: "Nur Elektronika", orders: 2, amount: 6_100_000 },
    ],
    packages: { on_the_way: 3, waiting_for_acceptance: 2 },
    couriers: { total: 8, active: 6 },
  },
};

const topBranches = Array.from({ length: 7 }, (_, index) => ({
  branch_id: index === 6 ? "branch-1" : `b-${index}`,
  branch_name: index === 6 ? "Urgut filiali" : `Filial ${index + 1}`,
  total_orders: 30,
  successful_orders: 25 - index,
  success_rate: ((25 - index) / 30) * 100,
}));

const response = (dashboard: unknown = branchDashboard) => ({
  data: {
    data: {
      orders: { acceptedCount: 99, soldAndPaid: 3, cancelled: 1, profit: 0, totalRevenue: 0 },
      branchDashboard: dashboard,
      topBranches,
    },
  },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
});

const managerState = (branchType = "HYBRID") =>
  ({
    role: { id: "manager-1", role: "manager", region: null, name: "Manager" },
    user: {
      user: {
        id: "manager-user-1",
        branch_id: "branch-1",
        branch: { name: "Urgut filiali", type: branchType },
      } as never,
      isAuthenticated: true,
      accessToken: "token",
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  }) as never;

const section = (title: string) =>
  screen.getByRole("heading", { name: title }).closest("section") as HTMLElement;

describe("BranchDashboardPage (v2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getDashboardMock.mockReturnValue(response());
  });

  it("sukut — bugun, `branch_id` bilan; «Barchasi» — `all: true` (tya24blo; `start_day=1970-01-01` emas)", async () => {
    const user = userEvent.setup();
    const today = getTodayRange();
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });

    expect(getDashboardMock).toHaveBeenCalledWith(
      { branch_id: "branch-1", start_day: today.from, end_day: today.to },
      true,
      "manager:manager-user-1",
    );
    expect(screen.getByText("Urgut filiali · tanlangan davr ko'rsatkichlari")).toBeInTheDocument();
    expect(screen.getByText("Jonli ma'lumotlar yuklandi")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Yilni tanlash" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Barchasi" }));
    expect(getDashboardMock).toHaveBeenLastCalledWith(
      { branch_id: "branch-1", all: true },
      true,
      "manager:manager-user-1",
    );
  });

  it("⭐ dushanba: «Bu hafta» bosilsa o'zi belgilanadi (oralig'i «Bugun» bilan bir xil)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 26, 12)); // dushanba: «Bu hafta» = «Bugun» oralig'i
    try {
      const user = userEvent.setup();
      renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
      await user.click(screen.getByRole("radio", { name: "Bu hafta" }));
      expect(screen.getByRole("radio", { name: "Bu hafta" })).toBeChecked();
      expect(screen.getByRole("radio", { name: "Bugun" })).not.toBeChecked();
    } finally {
      vi.useRealTimers();
    }
  });

  it("tya24blo: «Barchasi» va `clamped` — sana maydonida haqiqiy oraliq", async () => {
    const user = userEvent.setup();
    getDashboardMock.mockImplementation((params: { all?: boolean }) => {
      const base = response();
      return params?.all
        ? {
            ...base,
            data: {
              data: {
                ...base.data.data,
                appliedRange: { clamped: true, from: "2025-10-21", to: "2026-10-20" },
              },
            },
          }
        : base;
    });
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
    await user.click(screen.getByRole("radio", { name: "Barchasi" }));

    expect(screen.getByText(/^21\.10\.2025\s–\s20\.10\.2026$/)).toBeInTheDocument();
  });

  it("kartalar filial panelidan (boshqa doiradagi `orders` emas)", () => {
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });

    // 3 / 7 = 42,9% — o'rtacha; yaxshi zonaga 2 ta sotuv kerak (ceil(4,9) − 3)
    const success = section("Muvaffaqiyat darajasi");
    expect(success).toHaveTextContent("42,9%");
    expect(success).toHaveTextContent("Yaxshi zonaga (70%) chiqish uchun yana 2 ta sotuv kerak");

    const status = within(section("Buyurtmalar holati")).getByRole("list", {
      name: "Holatlar bo'yicha taqsimot",
    });
    expect(status).toHaveTextContent("Yangi1 ta");
    expect(status).toHaveTextContent("Yo'lda2 ta");
    expect(status).toHaveTextContent("Sotilgan3 ta");
    expect(status).toHaveTextContent("Bekor qilingan1 ta");
    expect(screen.queryByText("99")).not.toBeInTheDocument();

    expect(section("Faol paketlar")).toHaveTextContent("5ta faol paket");
    expect(section("Kuryerlar")).toHaveTextContent("6 / 8 ta");
    expect(section("Kuryerlar")).toHaveTextContent("Bugun faol emas2 ta");
    expect(section("Marketlar bo'yicha")).toHaveTextContent("Baraka Shop");
  });

  it("«Paketlar sahifasini ochish» faqat qabul qobiliyati bor filialda (HQ/PICKUP/HYBRID)", () => {
    const { unmount } = renderWithProviders(<BranchDashboardPage />, {
      preloadedState: managerState("HYBRID"),
    });
    expect(
      within(section("Faol paketlar")).getByRole("link", { name: /Paketlar sahifasini ochish/ }),
    ).toHaveAttribute("href", "/batches");
    unmount();
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState("REGIONAL") });
    expect(
      within(section("Faol paketlar")).queryByRole("link", { name: /Paketlar sahifasini ochish/ }),
    ).not.toBeInTheDocument();
  });

  it("«Top filiallar»: top 5 + o'z filiali 6-qator «Sizning filial»", () => {
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
    const top = within(section("Top filiallar"));
    expect(
      within(top.getByRole("list", { name: "Top filiallar" })).getAllByRole("listitem"),
    ).toHaveLength(5);
    // O'z filiali — alohida ro'yxat, o'z nomi bilan (ekran o'quvchi), raqamlash o'z o'rnidan.
    const own = top.getByRole("list", { name: "Sizning filialingiz o'rni" });
    expect(own).toHaveAttribute("start", "7");
    expect(own).toHaveTextContent("7UFUrgut filialiSizning filial63,3%19 / 30 ta");
    // 9zbSDkUI: v2 karta, izoh maketdagidek; meta yo'q — davr yozilmaydi.
    const ranking = screen.getByTestId("ranking-branches");
    expect(ranking).toHaveTextContent("Top filiallar");
    expect(ranking).toHaveTextContent("Sotuv foizi · top 5 va sizning filial");
    expect(ranking).toHaveTextContent("Sizning filial");
  });

  it("«Top filiallar» izohida reyting davri (9zbSDkUI): `last_30_days` — «oxirgi 30 kun»", () => {
    const base = response();
    getDashboardMock.mockReturnValue({
      ...base,
      data: {
        data: {
          ...base.data.data,
          topBranchesMeta: {
            periodRule: "last_30_days",
            periodDays: 30,
            from: null,
            to: null,
            minOrders: 1,
            filteredOut: 0,
          },
        },
      },
    });
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
    expect(screen.getByTestId("ranking-branches")).toHaveTextContent(
      "Sotuv foizi · top 5 va sizning filial · oxirgi 30 kun",
    );
  });

  it("VkwhHqvW: `failed_parts: branchDashboard` — filial raqamlari 0 emas, «Statistika vaqtincha mavjud emas»", () => {
    const base = response();
    getDashboardMock.mockReturnValue({
      ...base,
      data: { data: { ...base.data.data, degraded: true, failedParts: ["branchDashboard"] } },
    });
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });

    expect(screen.getAllByRole("alert")[0]).toHaveTextContent("Statistika vaqtincha mavjud emas");
    expect(
      screen.queryByRole("heading", { name: "Muvaffaqiyat darajasi" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("42,9%")).not.toBeInTheDocument();
  });

  it("VkwhHqvW: `failed_parts: topBranches` — «Top filiallar» joyida xato kartasi va «Qayta urinish»", async () => {
    const refetch = vi.fn();
    const base = response();
    getDashboardMock.mockReturnValue({
      ...base,
      refetch,
      data: { data: { ...base.data.data, degraded: true, failedParts: ["topBranches"] } },
    });
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });

    const ranking = screen.getByTestId("ranking-branches");
    expect(ranking).toHaveAttribute("data-part-failed");
    expect(ranking).toHaveTextContent("Top filiallar");
    expect(ranking).toHaveTextContent("Ma'lumotni yuklab bo'lmadi");
    expect(within(ranking).queryByText("Urgut filiali")).not.toBeInTheDocument();
    // Filial kartalari joyida.
    expect(section("Muvaffaqiyat darajasi")).toHaveTextContent("42,9%");
    await userEvent.setup().click(within(ranking).getByRole("button", { name: "Qayta urinish" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("«Marketlar bo'yicha»: «Summa» tanlansa — summa bo'yicha tartib", async () => {
    const user = userEvent.setup();
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
    const card = section("Marketlar bo'yicha");
    let rows = within(card)
      .getAllByRole("list", { name: "Marketlar bo'yicha" })[0]
      .querySelectorAll("li");
    expect(rows[0]).toHaveTextContent("Baraka Shop");
    await user.click(within(card).getByRole("radio", { name: "Summa" }));
    rows = within(card)
      .getAllByRole("list", { name: "Marketlar bo'yicha" })[0]
      .querySelectorAll("li");
    expect(rows[0]).toHaveTextContent("Nur Elektronika");
  });

  it("stats_unavailable: nollar o'rniga «Statistika vaqtincha mavjud emas» (fix3 C9)", () => {
    getDashboardMock.mockReturnValue(response({ ...branchDashboard, stats_unavailable: true }));
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Statistika vaqtincha mavjud emas — sahifani yangilang",
    );
    expect(
      screen.queryByRole("heading", { name: "Muvaffaqiyat darajasi" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("42,9%")).not.toBeInTheDocument();
  });

  it("filial paneli kelmasa — `data.orders` (boshqa doira) ga qaytmaydi (fix3 C9)", () => {
    getDashboardMock.mockReturnValue(response(null));
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
    expect(screen.getByRole("alert")).toHaveTextContent("Statistika vaqtincha mavjud emas");
    expect(screen.queryByText("99")).not.toBeInTheDocument();
  });

  it("stats_unavailable: false — raqamlar avvalgidek", () => {
    getDashboardMock.mockReturnValue(response({ ...branchDashboard, stats_unavailable: false }));
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(section("Muvaffaqiyat darajasi")).toHaveTextContent("42,9%");
  });

  it("so'rov xatosi — «Filial ko'rsatkichlarini yuklab bo'lmadi» + qayta urinish", async () => {
    const refetch = vi.fn();
    getDashboardMock.mockReturnValue({ isError: true, isLoading: false, refetch });
    renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
    expect(screen.getByText("Filial ko'rsatkichlarini yuklab bo'lmadi.")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(refetch).toHaveBeenCalled();
  });
  describe("8Bn5CEjh — filial summalari", () => {
    const withAmounts = (amounts: unknown, visible = true) => ({
      ...branchDashboard,
      cards: { ...branchDashboard.cards, amounts },
      visibility: { orders: true, markets: true, packages: true, couriers: true, amounts: visible },
    });

    it("⭐ menejer: «Sotuvdan sof tushum» va «Tasdiqlangan summa» (24 soat, hamma vaqt)", () => {
      getDashboardMock.mockReturnValue(
        response(
          withAmounts({
            soldNet: 7_000_000,
            soldCount: 42,
            confirmed: 6_000_000,
            confirmHours: 24,
          }),
        ),
      );
      renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });

      const grid = screen.getByTestId("branch-amounts-grid");
      expect(grid.children).toHaveLength(2);
      expect(
        screen.getByRole("region", { name: "Summalar · hamma vaqt uchun" }),
      ).toBeInTheDocument();
      const sold = screen.getByTestId("branch-amount-sold-net");
      expect(sold).toHaveTextContent("Sotuvdan sof tushum");
      expect(sold).toHaveTextContent("7 000 000");
      expect(sold).toHaveTextContent("so'm");
      // Hamma vaqt soni — davrdagi «Sotilgan» kartasi (delivered = 3) emas.
      expect(sold).toHaveTextContent("42 ta sotilgan · hamma vaqt");
      const confirmed = screen.getByTestId("branch-amount-confirmed");
      expect(confirmed).toHaveTextContent("Tasdiqlangan summa");
      expect(confirmed).toHaveTextContent("6 000 000");
      expect(confirmed).toHaveTextContent("Sotilganiga 24 soatdan oshgan");
    });

    it("visibility.amounts = false (registrator / filial roli) — kartalar yo'q", () => {
      getDashboardMock.mockReturnValue(
        response(
          withAmounts(
            { soldNet: 7_000_000, soldCount: 1, confirmed: 6_000_000, confirmHours: 24 },
            false,
          ),
        ),
      );
      renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });

      expect(screen.queryByTestId("branch-amounts-grid")).not.toBeInTheDocument();
    });

    it("eski backend (amounts yo'q) yoki statistika olinmasa — yolg'on 0 yo'q", () => {
      renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });
      expect(screen.queryByTestId("branch-amounts-grid")).not.toBeInTheDocument();
    });

    it("stats_unavailable — summalar ham chizilmaydi", () => {
      getDashboardMock.mockReturnValue(
        response({
          ...withAmounts({ soldNet: 1, soldCount: 1, confirmed: 1, confirmHours: 24 }),
          stats_unavailable: true,
        }),
      );
      renderWithProviders(<BranchDashboardPage />, { preloadedState: managerState() });

      expect(screen.queryByTestId("branch-amounts-grid")).not.toBeInTheDocument();
    });
  });
});
