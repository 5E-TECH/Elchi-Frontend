import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocation } from "react-router-dom";
import { renderWithProviders } from "../../../test/test-utils";
import UserListPage from "./UserListPage";

/**
 * `/all-users` (dizayn v2): holat URL'da — `role` (tab), `status`, `search`, `page`, `limit`; filtr o'zgarsa
 * sahifa 1 ga qaytadi; so'rov parametrlari URL'dan. KPI faqat superadmin/admin; menejerda — 4 ta tab (Hammasi ·
 * Kuryerlar · Ro'yxatchilar · Menejerlar — o'z filiali xodimlari), PICKUP/HYBRID da 5-tab «Marketlar» (o'zi yaratgan
 * marketlar, 2026-11-12), KPI va amallar yo'q.
 */

const mocks = vi.hoisted(() => ({
  useGetUser: vi.fn(),
  useInvestorIdsByUser: vi.fn(),
  updateMarketExtraCost: vi.fn(),
}));

// LIuf0DcD: investor kabineti xaritasi (`GET /investors`) — tarmoqqa chiqmasin; `enabled` sharti tekshiriladi.
vi.mock("../../../entities/investors", () => ({
  useInvestorIdsByUser: (enabled: boolean) => mocks.useInvestorIdsByUser(enabled),
}));

vi.mock("../../../entities/user/api/userApi", () => ({
  useUser: () => ({
    useGetUser: mocks.useGetUser,
    updateUserStatus: { mutate: vi.fn() },
    deleteUser: { mutate: vi.fn(), isPending: false },
    useGetUserById: () => ({ data: undefined, isLoading: false }),
    updateUser: { mutateAsync: vi.fn(), isPending: false },
    updateMyProfile: { mutateAsync: vi.fn(), isPending: false },
    updateMarketExtraCost: { mutate: mocks.updateMarketExtraCost, isPending: false },
  }),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  mocks.useInvestorIdsByUser.mockReset().mockReturnValue({ data: undefined });
});

const ITEMS = [
  { id: "1", name: "Mehr Kosmetika", phone_number: "+998941173984", role: "market", status: "active", createdAt: "2026-10-01T09:40:00.000Z" },
  { id: "2", name: "Jasur Tursunov", phone_number: "+998904121855", role: "courier", status: "inactive", createdAt: "2026-10-06T09:30:00.000Z" },
];

/** Menejer ro'yxati — faqat o'z filiali a'zolari (backend `branch_users` bo'yicha), market yo'q. */
const BRANCH_ITEMS = [
  { id: "2", name: "Jasur Tursunov", phone_number: "+998904121855", role: "courier", status: "inactive", createdAt: "2026-10-06T09:30:00.000Z" },
  { id: "70", name: "Shodiyor Ergashev", phone_number: "+998901112233", role: "manager", status: "active", createdAt: "2026-09-01T09:30:00.000Z" },
];

const listResponse = (overrides: Record<string, unknown> = {}, items: unknown[] = ITEMS) => ({
  data: {
    data: {
      items,
      meta: { page: 1, limit: 10, total: 1286, totalPages: 129, totalMarket: 342, totalEmployees: 944, totalUsers: 1286, ...overrides },
    },
  },
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
});

/** Joriy URL — sahifa yozgan parametrlarni tekshirish uchun. */
const LocationProbe = () => {
  const location = useLocation();
  return <output data-testid="location">{location.search}</output>;
};
const currentSearch = () => new URLSearchParams(screen.getByTestId("location").textContent ?? "");

const listCalls = () =>
  mocks.useGetUser.mock.calls.filter(([params]) => !(params?.page === 1 && params?.limit === 1));
const lastListParams = () => listCalls().at(-1)?.[0];

const render = (route: string, role = "superadmin", user?: Record<string, unknown>) =>
  renderWithProviders(
    <>
      <UserListPage />
      <LocationProbe />
    </>,
    {
      route,
      preloadedState: {
        role: { id: "1", role, region: null, name: role },
        ...(user
          ? {
              user: {
                user,
                isAuthenticated: true,
                accessToken: null,
                loading: false,
                isAppInitializing: false,
                error: null,
              },
            }
          : {}),
      } as never,
    },
  );

beforeEach(() => {
  mocks.useGetUser.mockReset().mockImplementation(() => listResponse());
});

describe("UserListPage — superadmin/admin (maket `superadmin-users-list`)", () => {
  it("sarlavha, «Foydalanuvchi qo'shish», KPI va 9 ta rol tabi (FY-S1 tartibi)", () => {
    render("/all-users");

    expect(screen.getByRole("heading", { level: 1, name: "Foydalanuvchilar" })).toBeInTheDocument();
    expect(screen.getByText("Xodimlar, marketlar va mijozlar hisoblarini boshqarish")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Foydalanuvchi qo'shish" })).toHaveAttribute("href", "/all-users/create-user");
    const kpi = screen.getAllByRole("region", { name: "Foydalanuvchilar soni" })[0];
    expect(kpi).toHaveTextContent("1 286");
    expect(kpi).toHaveTextContent("Jamining 26,6%");
    expect(kpi).toHaveTextContent("Jamining 73,4%");
    // Mijozlar — `GET /users` da yo'q: «shundan … mijoz» chizilmaydi.
    expect(kpi).not.toHaveTextContent("mijoz");
    const tabs = screen.getByRole("tablist", { name: "Rol bo'yicha" });
    expect(within(tabs).getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Hammasi",
      "Adminlar",
      "Menejerlar",
      "Ro'yxatchilar",
      "Kuryerlar",
      "Logistlar",
      "Marketlar",
      "Market operatorlari",
      "Investorlar",
    ]);
    // Eski «Operatorlar» tabi olindi.
    expect(within(tabs).queryByRole("tab", { name: "Operatorlar" })).not.toBeInTheDocument();
    // KPI — filtrsiz alohida yengil so'rov.
    expect(mocks.useGetUser).toHaveBeenCalledWith({ page: 1, limit: 1 }, true, { silentError: true });
    expect(lastListParams()).toEqual({ page: 1, limit: 10 });
    expect(screen.getByText("1–10 / 1 286 ta foydalanuvchi")).toBeInTheDocument();
  });

  it("«Telegram boti» ustuni izohi filtrlar ostida ko'rinadi (TG-B, `*-users-list-telegram`; sarlavha `title` i faqat sichqonchada)", () => {
    render("/all-users", "admin");
    const filters = screen.getByRole("group", { name: "Filtrlar" });
    expect(within(filters).getByText("Shaxsiy Elchi boti ulanishi. Market guruhlari holati — foydalanuvchi tafsilotida, «Telegram guruhi» kartasida.")).toBeInTheDocument();
  });

  it("yA31z7Rr: «Telegram boti: Barchasi · Ulangan · Ulanmagan» — server filtri `telegram_linked`, URL `telegram`, sahifa 1", async () => {
    const user = userEvent.setup();
    render("/all-users?page=3");

    const group = screen.getByRole("group", { name: "Telegram boti:" });
    expect(within(group).getAllByRole("button").map((chip) => chip.textContent)).toEqual([
      "Barchasi",
      "Ulangan",
      "Ulanmagan",
    ]);
    expect(within(group).getByRole("button", { name: "Barchasi" })).toHaveAttribute("aria-pressed", "true");
    // Taklif belgisi endi yo'q — filtr ishlaydi.
    expect(screen.queryByText(/Taklif/)).not.toBeInTheDocument();

    await user.click(within(group).getByRole("button", { name: "Ulangan" }));
    expect(currentSearch().get("telegram")).toBe("linked");
    expect(currentSearch().get("page")).toBe("1");
    expect(lastListParams()).toEqual({ page: 1, limit: 10, telegram_linked: "true" });
    expect(within(group).getByRole("button", { name: "Ulangan" })).toHaveAttribute("aria-pressed", "true");

    await user.click(within(group).getByRole("button", { name: "Ulanmagan" }));
    expect(lastListParams()).toEqual({ page: 1, limit: 10, telegram_linked: "false" });

    await user.click(within(group).getByRole("button", { name: "Barchasi" }));
    expect(currentSearch().has("telegram")).toBe(false);
    expect(lastListParams()).toEqual({ page: 1, limit: 10 });
    // KPI — filtrsiz (Telegram filtri unga ta'sir qilmaydi).
    expect(mocks.useGetUser).toHaveBeenLastCalledWith({ page: 1, limit: 1 }, true, { silentError: true });
  });

  it("yA31z7Rr: URL `telegram=unlinked` boshqa filtrlar bilan AND; noma'lum qiymat — so'rovga ketmaydi; «Filtrlarni tozalash» uni ham oladi", async () => {
    mocks.useGetUser.mockImplementation((params: { limit?: number }) =>
      params?.limit === 1 ? listResponse() : { ...listResponse(), data: { data: { items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 1 } } } },
    );
    const user = userEvent.setup();
    const { unmount } = render("/all-users?role=courier&telegram=unlinked");
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "courier", telegram_linked: "false" });
    expect(screen.getByText("Mos foydalanuvchi topilmadi")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Filtrlarni tozalash" }));
    expect(currentSearch().has("telegram")).toBe(false);
    unmount();

    render("/all-users?telegram=yes");
    expect(lastListParams()).toEqual({ page: 1, limit: 10 });
  });

  it("2CBnPAeg: superadmin tablarida son yo'q (maket `superadmin-users-list`) — countsByRole bo'lsa ham", () => {
    mocks.useGetUser.mockImplementation(() => listResponse({ countsByRole: { courier: 3, market: 342 } }));
    render("/all-users");
    expect(screen.getByRole("tab", { name: "Kuryerlar" }).textContent).toBe("Kuryerlar");
  });

  it("URL'dagi filtrlar so'rovga o'tadi", () => {
    render("/all-users?role=courier&status=inactive&search=Jasur&page=3&limit=25");

    expect(lastListParams()).toEqual({ page: 3, limit: 25, role: "courier", status: "inactive", search: "Jasur" });
    expect(screen.getByRole("tab", { name: "Kuryerlar" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("searchbox", { name: "Foydalanuvchilarni qidirish" })).toHaveValue("Jasur");
    expect(screen.getByRole("combobox", { name: "Holat" })).toHaveTextContent("Nofaol");
  });

  it.each([
    ["Logistlar", "logist"],
    ["Market operatorlari", "market_operator"],
    ["Investorlar", "investor"],
  ])("yangi «%s» tabi — `role=%s` so'rovga ketadi", async (label, role) => {
    const user = userEvent.setup();
    render("/all-users");

    await user.click(screen.getByRole("tab", { name: label }));

    expect(currentSearch().get("role")).toBe(role);
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role });
  });

  it("eski yoki ko'rinuvchida tabi yo'q rol (`operator`) — «Hammasi», so'rovga ketmaydi", () => {
    render("/all-users?role=operator");

    expect(screen.getByRole("tab", { name: "Hammasi" })).toHaveAttribute("aria-selected", "true");
    expect(lastListParams()).toEqual({ page: 1, limit: 10 });
  });

  it("telefon: tablar o'rnida «Rol: Hammasi» tanlovi — «Xodimlar» va «Tashqi hisoblar» guruhlari, URL `role`", async () => {
    const user = userEvent.setup();
    render("/all-users?page=3");

    // Tablar telefonda yashirin (`max-md:hidden`), tanlov — faqat telefonda (`md:hidden`).
    expect(screen.getByRole("tablist", { name: "Rol bo'yicha" }).closest(".max-md\\:hidden")).not.toBeNull();
    const select = screen.getByRole("combobox", { name: "Rol" });
    expect(select.closest(".md\\:hidden")).not.toBeNull();
    expect(select).toHaveTextContent("Hammasi");

    await user.click(select);
    const list = screen.getByRole("listbox", { name: "Rol bo'yicha" });
    expect(within(list).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Hammasi",
      "Adminlar",
      "Menejerlar",
      "Ro'yxatchilar",
      "Kuryerlar",
      "Logistlar",
      "Marketlar",
      "Market operatorlari",
      "Investorlar",
    ]);
    const staff = within(list).getByRole("group", { name: "Xodimlar" });
    expect(within(staff).getAllByRole("option")).toHaveLength(5);
    const external = within(list).getByRole("group", { name: "Tashqi hisoblar" });
    expect(within(external).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Marketlar",
      "Market operatorlari",
      "Investorlar",
    ]);

    await user.click(within(external).getByRole("option", { name: "Market operatorlari" }));
    expect(currentSearch().get("role")).toBe("market_operator");
    expect(currentSearch().get("page")).toBe("1");
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "market_operator" });
    expect(screen.getByRole("tab", { name: "Market operatorlari" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("combobox", { name: "Rol" })).toHaveTextContent("Market operatorlari");
  });

  it("tab almashsa — `role` URL'ga yoziladi va sahifa 1 ga qaytadi", async () => {
    const user = userEvent.setup();
    render("/all-users?page=4");

    await user.click(screen.getByRole("tab", { name: "Marketlar" }));

    expect(currentSearch().get("role")).toBe("market");
    expect(currentSearch().get("page")).toBe("1");
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "market" });
  });

  it("holat filtri — URL `status`, × → «Barchasi»", async () => {
    const user = userEvent.setup();
    render("/all-users?page=2");

    await user.click(screen.getByRole("combobox", { name: "Holat" }));
    await user.click(screen.getByRole("option", { name: "Faol" }));

    expect(currentSearch().get("status")).toBe("active");
    expect(currentSearch().get("page")).toBe("1");

    await user.click(screen.getByRole("combobox", { name: "Holat" }));
    await user.click(screen.getByRole("option", { name: "Barchasi" }));
    expect(currentSearch().has("status")).toBe(false);
  });

  it("qidiruv — kechikib URL `search` ga yoziladi; Enter — darhol", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render("/all-users");

      const box = screen.getByRole("searchbox", { name: "Foydalanuvchilarni qidirish" });
      await user.type(box, "Mehr");
      expect(currentSearch().has("search")).toBe(false);
      await act(async () => {
        vi.advanceTimersByTime(600);
      });
      await waitFor(() => expect(currentSearch().get("search")).toBe("Mehr"));
      expect(lastListParams()).toEqual({ page: 1, limit: 10, search: "Mehr" });

      await user.clear(box);
      await user.type(box, "Jasur{Enter}");
      expect(currentSearch().get("search")).toBe("Jasur");
    } finally {
      vi.useRealTimers();
    }
  });

  it("eski `userRole/userStatus/userSearch` kalitlari yangisiga ko'chiriladi (`marketing` → `market`)", async () => {
    render("/all-users?userRole=marketing&userStatus=active&userSearch=Baraka");

    await waitFor(() => expect(currentSearch().get("role")).toBe("market"));
    expect(currentSearch().get("status")).toBe("active");
    expect(currentSearch().get("search")).toBe("Baraka");
    expect(currentSearch().has("userRole")).toBe(false);
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "market", status: "active", search: "Baraka" });
  });

  it("filtr bilan bo'sh — «Mos foydalanuvchi topilmadi» va filtrlarni tozalash", async () => {
    mocks.useGetUser.mockImplementation((params: { limit?: number }) =>
      params?.limit === 1 ? listResponse() : { ...listResponse(), data: { data: { items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 1 } } } },
    );
    const user = userEvent.setup();
    render("/all-users?status=inactive&search=zzz");

    expect(screen.getByText("Mos foydalanuvchi topilmadi")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Filtrlarni tozalash" }));

    expect(currentSearch().has("status")).toBe(false);
    expect(currentSearch().has("search")).toBe(false);
  });

  it("xato — «Foydalanuvchilarni yuklab bo'lmadi» + «Qayta urinish»", async () => {
    const refetch = vi.fn();
    mocks.useGetUser.mockImplementation((params: { limit?: number }) =>
      params?.limit === 1
        ? listResponse()
        : { data: undefined, isLoading: false, isError: true, error: { response: { status: 500 } }, refetch },
    );
    const user = userEvent.setup();
    render("/all-users");

    expect(screen.getByText("Foydalanuvchilarni yuklab bo'lmadi")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("KPI so'rovi yiqilsa — skelet emas, xato holati va «Qayta urinish» (ro'yxat ishlayveradi)", async () => {
    const kpiRefetch = vi.fn();
    mocks.useGetUser.mockImplementation((params: { limit?: number }) =>
      params?.limit === 1
        ? { data: undefined, isLoading: false, isFetching: false, isError: true, error: { response: { status: 500 } }, refetch: kpiRefetch }
        : listResponse(),
    );
    const user = userEvent.setup();
    render("/all-users");

    const kpi = screen.getByRole("region", { name: "Foydalanuvchilar soni" });
    await user.click(within(kpi).getByRole("button", { name: "Qayta urinish" }));
    expect(kpiRefetch).toHaveBeenCalled();
    expect(screen.getAllByText("Mehr Kosmetika").length).toBeGreaterThan(0);
  });
});

const MANAGER_USER = { id: "70", role: "manager", branch: { branch: { id: "44", name: "Urgut filiali", type: "HYBRID" } } };
const managerOf = (type: string) => ({ id: "70", role: "manager", branch: { branch: { id: "44", name: "Urgut filiali", type } } });

describe("UserListPage — menejer (maket `manager-users-list`)", () => {
  beforeEach(() => {
    mocks.useGetUser.mockImplementation(() => listResponse({}, BRANCH_ITEMS));
  });

  it("sarlavha «{filial} xodimlari», KPI yo'q, HYBRID — 5 ta tab (2026-11-12: «Marketlar» — o'zi yaratganlar), amallar o'rnida «Ochish»", () => {
    render("/all-users", "manager", MANAGER_USER);

    expect(screen.getByText("Urgut filiali xodimlari")).toBeInTheDocument();
    expect(screen.queryByText(/marketlari/)).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Foydalanuvchilar soni" })).not.toBeInTheDocument();
    expect(mocks.useGetUser).toHaveBeenCalledWith({ page: 1, limit: 1 }, false, { silentError: true });
    const tabs = screen.getByRole("tablist", { name: "Rol bo'yicha" });
    expect(within(tabs).getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Hammasi",
      "Kuryerlar",
      "Ro'yxatchilar",
      "Menejerlar",
      "Marketlar",
    ]);
    // «Telegram boti» ustuni ham, uning izohi ham yo'q.
    expect(screen.queryByText(/Shaxsiy Elchi boti ulanishi/)).not.toBeInTheDocument();
    // Menejerda 4–5 ta tab — telefonda ham tablar (suriladi), «Rol» tanlovi yo'q.
    expect(screen.queryByRole("combobox", { name: "Rol" })).not.toBeInTheDocument();
    expect(tabs.closest(".max-md\\:hidden")).toBeNull();
    expect(screen.queryByRole("button", { name: /amallari$/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Jasur Tursunov tafsilotlari" })[0]).toHaveAttribute("href", "/all-users/2");
    expect(screen.getAllByRole("link", { name: "Shodiyor Ergashev tafsilotlari" })[0]).toHaveAttribute("href", "/all-users/70");
  });

  it.each([["PICKUP", true], ["HYBRID", true], ["REGIONAL", false], ["HQ", false]])(
    "2026-11-12: %s menejeri — «Marketlar» tabi: %s (market yarata oladigan turlar)",
    (type, hasMarketTab) => {
      render("/all-users", "manager", managerOf(type as string));
      const tabs = screen.getByRole("tablist", { name: "Rol bo'yicha" });
      const labels = within(tabs).getAllByRole("tab").map((tab) => tab.textContent);
      expect(labels.slice(0, 4)).toEqual(["Hammasi", "Kuryerlar", "Ro'yxatchilar", "Menejerlar"]);
      expect(labels.includes("Marketlar")).toBe(hasMarketTab);
    },
  );

  it("2026-11-12: PICKUP menejeri «Marketlar» tabi — `role=market` so'rovga ketadi, o'zi yaratgan market qatori «Ochish» bilan", async () => {
    mocks.useGetUser.mockImplementation(() =>
      listResponse({ total: 1, totalUsers: 4, countsByRole: { courier: 2, manager: 1, market: 1 } }, [
        { id: "700", name: "Chilonzor Market", phone_number: "+998901234500", role: "market", status: "active", createdAt: "2026-11-12T09:30:00.000Z" },
      ]),
    );
    const user = userEvent.setup();
    render("/all-users", "manager", managerOf("PICKUP"));

    await user.click(screen.getByRole("tab", { name: /Marketlar/ }));
    expect(currentSearch().get("role")).toBe("market");
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "market" });
    expect(screen.getByRole("tab", { name: /Marketlar/ }).textContent?.replace(/\s/g, " ")).toBe("Marketlar 1");
    expect(screen.getAllByRole("link", { name: "Chilonzor Market tafsilotlari" })[0]).toHaveAttribute("href", "/all-users/700");
  });

  it("filial nomi bo'lmasa — «Filialingiz xodimlari»", () => {
    render("/all-users", "manager", { id: "70", role: "manager" });
    expect(screen.getByText("Filialingiz xodimlari")).toBeInTheDocument();
  });

  it("2CBnPAeg: tab sonlari `meta.countsByRole` dan (filial ko'lami), «Hammasi» — `totalUsers`; tab almashsa ham o'zgarmaydi", async () => {
    mocks.useGetUser.mockImplementation(() =>
      listResponse(
        {
          total: 13,
          totalUsers: 13,
          countsByRole: { admin: 0, manager: 2, courier: 8, registrator: 3, market: 0 },
        },
        BRANCH_ITEMS,
      ),
    );
    const user = userEvent.setup();
    render("/all-users", "manager", MANAGER_USER);

    const tabs = screen.getByRole("tablist", { name: "Rol bo'yicha" });
    const texts = () => within(tabs).getAllByRole("tab").map((tab) => (tab.textContent ?? "").replace(/\s/g, " "));
    expect(texts()).toEqual(["Hammasi 13", "Kuryerlar 8", "Ro'yxatchilar 3", "Menejerlar 2", "Marketlar 0"]);

    await user.click(within(tabs).getByRole("tab", { name: /Kuryerlar/ }));
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "courier" });
    expect(texts()).toEqual(["Hammasi 13", "Kuryerlar 8", "Ro'yxatchilar 3", "Menejerlar 2", "Marketlar 0"]);

    await user.click(within(tabs).getByRole("tab", { name: /Menejerlar/ }));
    expect(currentSearch().get("role")).toBe("manager");
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "manager" });
  });

  it("havola `role=market` (va eski `marketing`): HYBRID — «Marketlar»; REGIONAL — «Hammasi», `role` so'rovga ketmaydi", () => {
    const { unmount } = render("/all-users?role=market", "manager", MANAGER_USER);
    expect(screen.getByRole("tab", { name: "Marketlar" })).toHaveAttribute("aria-selected", "true");
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "market" });
    unmount();

    const second = render("/all-users?role=marketing", "manager", managerOf("REGIONAL"));
    expect(screen.getByRole("tab", { name: "Hammasi" })).toHaveAttribute("aria-selected", "true");
    expect(lastListParams()).toEqual({ page: 1, limit: 10 });
    second.unmount();

    render("/all-users?role=market", "manager", managerOf("REGIONAL"));
    expect(screen.getByRole("tab", { name: "Hammasi" })).toHaveAttribute("aria-selected", "true");
    expect(lastListParams()).toEqual({ page: 1, limit: 10 });
  });

  it("menejer: Telegram chiplari yo'q, URL `telegram` so'rovga ketmaydi", () => {
    render("/all-users?telegram=linked", "manager", MANAGER_USER);
    expect(screen.queryByRole("group", { name: "Telegram boti:" })).not.toBeInTheDocument();
    expect(lastListParams()).toEqual({ page: 1, limit: 10 });
  });
});

describe("UserListPage — investor kabineti xaritasi (LIuf0DcD)", () => {
  it("faqat superadmin va «Investorlar» yoki «Hammasi» tabida so'raladi", () => {
    render("/all-users?role=investor", "superadmin");
    expect(mocks.useInvestorIdsByUser).toHaveBeenLastCalledWith(true);
  });

  it("boshqa tabda yoki admin uchun so'ralmaydi", () => {
    render("/all-users?role=courier", "superadmin");
    expect(mocks.useInvestorIdsByUser).toHaveBeenLastCalledWith(false);
    mocks.useInvestorIdsByUser.mockClear();
    render("/all-users?role=investor", "admin");
    expect(mocks.useInvestorIdsByUser).toHaveBeenLastCalledWith(false);
  });
});

describe("UserListPage — «Faollik» (pe71yf8L)", () => {
  const listOptions = () => listCalls().at(-1)?.[2] as { refetchInterval?: number | false } | undefined;

  it("⭐ «Marketlar» va «Market operatorlari» tablari — «Faollik» ustuni va 60 s da yangilanish", () => {
    mocks.useGetUser.mockReset().mockReturnValue(listResponse());
    const { unmount } = render("/all-users?role=market");
    expect(listOptions()?.refetchInterval).toBe(60_000);
    expect(screen.getByRole("columnheader", { name: /Faollik/ })).toBeInTheDocument();
    unmount();

    mocks.useGetUser.mockReset().mockReturnValue(listResponse());
    render("/all-users?role=market_operator");
    expect(listOptions()?.refetchInterval).toBe(60_000);
  });

  it("⭐ TC9: «Hammasi» va xodim tablari — ustun yo'q, yangilanish yo'q", () => {
    mocks.useGetUser.mockReset().mockReturnValue(listResponse());
    const { unmount } = render("/all-users");
    expect(listOptions()?.refetchInterval).toBe(false);
    expect(screen.queryByRole("columnheader", { name: /Faollik/ })).not.toBeInTheDocument();
    unmount();

    mocks.useGetUser.mockReset().mockReturnValue(listResponse());
    render("/all-users?role=courier");
    expect(listOptions()?.refetchInterval).toBe(false);
  });
});

describe("UserListPage — «Xarajat tasdig'i» (ega 2026-12-17)", () => {
  const MARKETS = [
    { id: "11", name: "Mehr Kosmetika", phone_number: "+998941173984", role: "market", status: "active", extra_cost_enabled: true, extra_cost_requires_approval: true, createdAt: "2026-10-01T09:40:00.000Z" },
    { id: "12", name: "Baraka Shop", phone_number: "+998901112244", role: "market", status: "active", extra_cost_enabled: true, extra_cost_requires_approval: false, createdAt: "2026-10-02T09:40:00.000Z" },
    { id: "13", name: "Yopiq Market", phone_number: "+998901112255", role: "market", status: "active", extra_cost_enabled: false, extra_cost_requires_approval: true, createdAt: "2026-10-03T09:40:00.000Z" },
  ];

  beforeEach(() => {
    mocks.updateMarketExtraCost.mockReset();
    mocks.useGetUser.mockReset().mockImplementation(() => listResponse({}, MARKETS));
  });

  it("⭐ «Marketlar» tabi: ustun, kalitlar (Tasdiq bilan / Tasdiqsiz), xarajat yopiq marketda kalit yo'q", () => {
    render("/all-users?role=market", "admin");
    expect(screen.getByRole("columnheader", { name: /Xarajat tasdig'i/ })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Mehr Kosmetika: qo'shimcha xarajat market tasdig'idan o'tadi" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("switch", { name: "Baraka Shop: qo'shimcha xarajat market tasdig'idan o'tadi" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    const table = screen.getByRole("table");
    expect(within(table).getByText("Tasdiq bilan")).toBeInTheDocument();
    expect(within(table).getByText("Tasdiqsiz")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /^Yopiq Market/ })).not.toBeInTheDocument();
    expect(within(table).getByText("Xarajat yopiq")).toBeInTheDocument();
  });

  it("boshqa tabda va menejerda — ustun ham, chiplar ham yo'q; URL `extra_cost` so'rovga ketmaydi", () => {
    const { unmount } = render("/all-users?extra_cost=not_required");
    expect(screen.queryByRole("columnheader", { name: /Xarajat tasdig'i/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Xarajat tasdig'i" })).not.toBeInTheDocument();
    expect(lastListParams()).toEqual({ page: 1, limit: 10 });
    unmount();

    render("/all-users?role=market&extra_cost=not_required", "manager", MANAGER_USER);
    expect(screen.queryByRole("switch", { name: /qo'shimcha xarajat market tasdig'idan o'tadi/ })).not.toBeInTheDocument();
    expect(lastListParams()).not.toHaveProperty("extra_cost_approval");
  });

  it("⭐ chiplar «Barchasi · Tasdiq bilan · Tasdiqsiz» — server filtri `extra_cost_approval`, URL `extra_cost`, sahifa 1", async () => {
    const user = userEvent.setup();
    render("/all-users?role=market&page=3");

    const group = screen.getByRole("group", { name: "Xarajat tasdig'i" });
    expect(within(group).getAllByRole("button").map((chip) => chip.textContent)).toEqual([
      "Barchasi",
      "Tasdiq bilan",
      "Tasdiqsiz",
    ]);
    expect(within(group).getByText(/Market rad eta olmaydi, faqat xabar oladi/)).toBeInTheDocument();

    await user.click(within(group).getByRole("button", { name: "Tasdiqsiz" }));
    expect(currentSearch().get("extra_cost")).toBe("not_required");
    expect(currentSearch().get("page")).toBe("1");
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "market", extra_cost_approval: "not_required" });

    await user.click(within(group).getByRole("button", { name: "Tasdiq bilan" }));
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "market", extra_cost_approval: "required" });

    await user.click(within(group).getByRole("button", { name: "Barchasi" }));
    expect(currentSearch().has("extra_cost")).toBe(false);
    expect(lastListParams()).toEqual({ page: 1, limit: 10, role: "market" });
  });

  it("⭐ kalit: tasdiq oynasi («Tasdiqsiz qilish»), so'ng PATCH `extra_cost_requires_approval: false`; «Bekor qilish» — so'rov yo'q", async () => {
    const user = userEvent.setup();
    render("/all-users?role=market");

    const mehr = screen.getByRole("switch", { name: "Mehr Kosmetika: qo'shimcha xarajat market tasdig'idan o'tadi" });
    await user.click(mehr);
    let dialog = await screen.findByRole("alertdialog", { name: "Tasdiqsiz qilinsinmi?" });
    expect(dialog).toHaveTextContent("«Mehr Kosmetika» marketiga yangi qo'shimcha xarajatlar tasdiqsiz, darhol yoziladi.");
    expect(dialog).toHaveTextContent("Hozir kutilayotgan so'rovlar o'z holicha qoladi.");
    await user.click(within(dialog).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(mocks.updateMarketExtraCost).not.toHaveBeenCalled();
    // Optimistik emas — kalit o'zgarmagan.
    expect(mehr).toHaveAttribute("aria-checked", "true");

    await user.click(mehr);
    dialog = await screen.findByRole("alertdialog", { name: "Tasdiqsiz qilinsinmi?" });
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqsiz qilish" }));
    await waitFor(() =>
      expect(mocks.updateMarketExtraCost).toHaveBeenCalledWith(
        { id: "11", extra_cost_requires_approval: false },
        expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
      ),
    );
    // Qator bosilgani tafsilotga o'tkazmaydi (kalit — interaktiv element).
    expect(screen.getByRole("heading", { level: 1, name: "Foydalanuvchilar" })).toBeInTheDocument();
  });

  it("tasdiqsiz marketni qaytarish — «Tasdiq bilan qilish», PATCH `true`; muvaffaqiyat xabari", async () => {
    const user = userEvent.setup();
    mocks.updateMarketExtraCost.mockImplementation((_vars, options: { onSuccess?: () => void; onSettled?: () => void }) => {
      options.onSuccess?.();
      options.onSettled?.();
    });
    render("/all-users?role=market");

    await user.click(screen.getByRole("switch", { name: "Baraka Shop: qo'shimcha xarajat market tasdig'idan o'tadi" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Tasdiq bilan qilinsinmi?" });
    await user.click(within(dialog).getByRole("button", { name: "Tasdiq bilan qilish" }));
    await waitFor(() =>
      expect(mocks.updateMarketExtraCost).toHaveBeenCalledWith(
        { id: "12", extra_cost_requires_approval: true },
        expect.anything(),
      ),
    );
    expect(await screen.findByText("Qo'shimcha xarajat endi market tasdig'idan o'tadi")).toBeInTheDocument();
  });
});
