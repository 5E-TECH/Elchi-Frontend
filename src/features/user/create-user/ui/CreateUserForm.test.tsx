import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/test-utils";
import { CreateUserForm } from "./CreateUserForm";

beforeAll(() => {
  // jsdom da yo'q — ro'yxat ochilganda tanlangan bandga aylantiradi.
  Element.prototype.scrollIntoView = vi.fn();
});

/**
 * «Bugun» qotirilgan (Toshkent 2026-12-07, 15:00): «Ishga kirgan sana» sukuti va undan to'lov kuni (7) har kuni bir xil
 * bo'lsin. Faqat `Date` soxta — userEvent / waitFor taymerlari haqiqiy.
 */
const NOW = new Date("2026-12-07T10:00:00Z");
const TODAY = "2026-12-07";

const mocks = vi.hoisted(() => {
  const base = {
    region: { id: "", name: "—" },
    district: { id: "", name: "—" },
    address: "—",
    status: "active" as const,
    employees_count: 0,
    created_at: "2026-10-01T00:00:00.000Z",
  };

  return {
    branches: [
      { ...base, id: "1", name: "Bosh ofis", code: "HQ-TSHKNT", type: "HQ" as const, level: 0 },
      { ...base, id: "15", name: "Surxondaryo", code: "SRX", type: "REGIONAL" as const, level: 1 },
    ],
    createAdmin: vi.fn(),
    createManager: vi.fn(),
    createRegistrator: vi.fn(),
    createMarket: vi.fn(),
    createCourier: vi.fn(),
    createLogist: vi.fn(),
    createInvestorUser: vi.fn(),
    createInvestment: vi.fn(),
    useBranches: vi.fn(),
    navigate: vi.fn(),
  };
});

// Tarif chegarasi so'rovi (ega 2026-12-24) — `tariffLimits.forms.test.tsx` da tekshiriladi.
vi.mock("../../../../entities/user/api/tariffLimits", () => ({ useTariffLimits: () => ({ data: undefined }) }));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => mocks.navigate };
});

vi.mock("../../../../entities/user/api/userApi", () => ({
  useUser: () => ({
    createAdmin: { mutateAsync: mocks.createAdmin, isPending: false },
    createManager: { mutateAsync: mocks.createManager, isPending: false },
    createRegistrator: { mutateAsync: mocks.createRegistrator, isPending: false },
    createMarket: { mutateAsync: mocks.createMarket, isPending: false },
    createCourier: { mutateAsync: mocks.createCourier, isPending: false },
    createLogist: { mutateAsync: mocks.createLogist, isPending: false },
    createInvestorUser: { mutateAsync: mocks.createInvestorUser, isPending: false },
  }),
}));

vi.mock("../../../../entities/investors", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../entities/investors")>()),
  useInvestors: () => ({ createInvestment: { mutateAsync: mocks.createInvestment, isPending: false } }),
}));

// DtKKY0V8: kuryer «Tuman» — viloyat tumanlari (`GET region/:id`), tarmoqsiz.
vi.mock("../../../../entities/logistics/api/logisticsApi", () => ({
  useLogistics: () => ({
    useGetDistricts: (regionId?: string) => ({
      data:
        regionId === "12"
          ? [
              { id: 41, name: "Urgut tumani" },
              { id: 40, name: "Pastdarg'om tumani" },
            ]
          : regionId === "22"
            ? [{ id: 201, name: "Termiz tumani" }]
            : undefined,
      isLoading: false,
      isError: false,
    }),
  }),
}));

vi.mock("../../../../entities/branch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../entities/branch")>()),
  useBranches: mocks.useBranches,
}));

const superadminState = {
  role: { id: "1", role: "superadmin", region: null, name: "Superadmin" },
} as never;

/** Menejer profili: filial (ichma-ich `branch.branch`) va hudud — `readViewerBranch` o'qiydi. */
const managerState = (type: "REGIONAL" | "HYBRID" | "PICKUP" | "HQ") =>
  ({
    role: { id: "70", role: "manager", region: null, name: "Menejer" },
    user: {
      user: {
        id: "70",
        role: "manager",
        region: { id: "12", name: "Samarqand viloyati" },
        branch: { branch: { id: "44", name: "Urgut filiali", type, region_id: "12" } },
      },
      isAuthenticated: true,
      accessToken: null,
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  }) as never;

type User = ReturnType<typeof userEvent.setup>;

const pickRole = async (user: User, name: string) => {
  // Dizayn v2: rol — radio-kartochkalar («Foydalanuvchi roli»), nomi «Rol + izoh».
  await user.click(screen.getByRole("radio", { name: new RegExp(`^${name}`) }));
};

const fill = async (user: User, container: HTMLElement, name: string, value: string) => {
  // aidsxJ2H: parol maydoni faqat «Qo'lda kiritish» da (sukut — «Tizim yaratsin va SMS yuborsin»).
  if (name === "password" && !container.querySelector('input[name="password"]')) {
    await user.click(screen.getByRole("radio", { name: /^Qo'lda kiritish/ }));
  }
  const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!input) throw new Error(`input not found: ${name}`);
  await user.type(input, value);
  // xtXKLUwT: «Qo'lda kiritish» — parol + takror maydoni.
  if (name === "password") await fill(user, container, "passwordRepeat", value);
};

const save = (user: User) => user.click(screen.getByRole("button", { name: "Saqlash" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const fn of [
    mocks.createAdmin,
    mocks.createManager,
    mocks.createRegistrator,
    mocks.createMarket,
    mocks.createCourier,
    mocks.createLogist,
    mocks.createInvestorUser,
    mocks.createInvestment,
  ]) {
    fn.mockReset().mockResolvedValue({ statusCode: 201 });
  }
  mocks.navigate.mockReset();
  mocks.useBranches.mockReset().mockReturnValue({ data: { data: mocks.branches }, isLoading: false });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CreateUserForm — sahifa (maket `superadmin-users-create`)", () => {
  it("sarlavha, rol kartasi (superadmin — 7 rol, izohlari bilan), izoh va forma kartasi", () => {
    renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    expect(screen.getByRole("heading", { level: 1, name: "Yangi foydalanuvchi" })).toBeInTheDocument();
    expect(screen.getByText("Rolni tanlang va ma'lumotlarni kiriting · majburiy maydonlar * bilan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Foydalanuvchilar" })).toHaveAttribute("href", "/all-users");
    const group = screen.getByRole("group", { name: "Foydalanuvchi roli" });
    expect(within(group).getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual([
      "admin",
      "manager",
      "registrator",
      "logist",
      "courier",
      "marketing",
      "investor",
    ]);
    expect(screen.getByRole("radio", { name: /^Kuryer/ })).toHaveAccessibleName("Kuryer Maosh yoki buyurtma tarifi");
    expect(screen.getByRole("radio", { name: /^Investor/ })).toHaveAccessibleName(
      "Investor Kabinetga kirish va boshlang'ich kapital",
    );
    expect(screen.getByRole("radio", { name: /^Logist/ })).toHaveAccessibleName(
      "Logist Buyurtmalar va holat tarixi, moliyasiz",
    );
    // aidsxJ2H: sukut — parolni tizim yaratadi va SMS yuboradi (maket `superadmin-users-create-password-sms`).
    expect(screen.getByText("Login va parol SMS orqali boradi")).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Admin qo'shish" })).toBeInTheDocument();
  });

  it("superadmin uchun filiallar so'raladi", () => {
    renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    expect(mocks.useBranches).toHaveBeenCalledWith({ page: 1, limit: 10_000 }, true);
  });
});

describe("CreateUserForm — filial ro'yxati rolga qarab", () => {
  it("menejerda HQ yo'q, registratorda HQ bor", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Menejer");
    await user.click(screen.getByRole("combobox", { name: "Filial" }));

    expect(screen.getByRole("option", { name: /Surxondaryo/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /HQ-TSHKNT/ })).not.toBeInTheDocument();

    await user.keyboard("{Escape}");
    await pickRole(user, "Ro'yxatchi");
    await user.click(screen.getByRole("combobox", { name: "Filial" }));

    expect(screen.getByRole("option", { name: /HQ-TSHKNT/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Surxondaryo/ })).toBeInTheDocument();
  });
});

describe("CreateUserForm — «To'lov kuni» 1–30 ro'yxati (ega qarori 2026-10-16)", () => {
  it("kalendar emas — «1» … «30» (31 yo'q); sukut — ishga kirgan kundan (bugun → 7); tanlangan kun API'ga son bo'lib ketadi", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    const day = screen.getByRole("combobox", { name: "To'lov kuni" });
    expect(day).toHaveAttribute("aria-haspopup", "listbox");
    // 2026-12-07: to'lov kuni sukut bo'yicha ishga kirgan sanadan (bugun, 07.12.2026).
    expect(day).toHaveTextContent("7");
    await user.click(day);
    const list = screen.getByRole("listbox", { name: "To'lov kuni" });
    const labels = within(list).getAllByRole("option").map((option) => option.textContent);
    expect(labels).toHaveLength(30);
    expect(labels[0]).toBe("1");
    expect(labels[29]).toBe("30");
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "15" }));
    expect(day).toHaveTextContent("15");

    await fill(user, container, "fullName", "Yangi Admin");
    await fill(user, container, "phone", "901234567");
    await fill(user, container, "password", "Secret-2026x");
    await fill(user, container, "salary", "5000000");
    await save(user);

    await waitFor(() => expect(mocks.createAdmin).toHaveBeenCalledTimes(1));
    expect(mocks.createAdmin).toHaveBeenCalledWith({
      name: "Yangi Admin",
      phone_number: "+998901234567",
      password: "Secret-2026x",
      password_mode: "manual",
      must_change_password: true,
      hired_at: TODAY,
      salary: 5000000,
      payment_day: 15,
    });
    expect(await screen.findByText("Admin yaratish")).toBeInTheDocument();
    expect(mocks.navigate).toHaveBeenCalledWith("/all-users");
  });

  it("kun tanlanmasa — ishga kirgan kundan olinadi (2026-12-07 → 7), xatosiz yuboriladi", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await fill(user, container, "fullName", "Yangi Admin");
    await fill(user, container, "phone", "901234567");
    await fill(user, container, "password", "Secret-2026x");
    await fill(user, container, "salary", "5000000");
    await save(user);

    await waitFor(() => expect(mocks.createAdmin).toHaveBeenCalledTimes(1));
    expect(mocks.createAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ hired_at: TODAY, salary: 5000000, payment_day: 7 }),
    );
    expect(screen.queryByText("Sana kiritilmadi")).not.toBeInTheDocument();
  });
});

describe("CreateUserForm — har rol payload'i", () => {
  it("menejer: filial, ixtiyoriy maosh va ikkala tarif", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Menejer");
    await fill(user, container, "fullName", "Menejer Bir");
    await fill(user, container, "phone", "901112233");
    await fill(user, container, "password", "Secret-2026x");
    await user.click(screen.getByRole("combobox", { name: "Filial" }));
    await user.click(screen.getByRole("option", { name: /Surxondaryo/ }));
    await fill(user, container, "homeRate", "10000");
    await fill(user, container, "centerRate", "8000");
    await save(user);

    await waitFor(() => expect(mocks.createManager).toHaveBeenCalledTimes(1));
    expect(mocks.createManager).toHaveBeenCalledWith({
      name: "Menejer Bir",
      phone_number: "+998901112233",
      password: "Secret-2026x",
      password_mode: "manual",
      must_change_password: true,
      hired_at: TODAY,
      // Superadmin: «Maoshni kim to'laydi» — sukut «Avtomatik» (`null`).
      salary_payer: null,
      branch_id: "15",
      tariff_home: 10000,
      tariff_center: 8000,
    });
  });

  it("menejer: filialsiz yuborilmaydi", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Menejer");
    await fill(user, container, "fullName", "Menejer Bir");
    await fill(user, container, "phone", "901112233");
    await fill(user, container, "password", "Secret-2026x");
    await save(user);

    expect(await screen.findByText("Filial tanlang")).toBeInTheDocument();
    expect(mocks.createManager).not.toHaveBeenCalled();
  });

  it("ro'yxatchi: filial, maosh va to'lov kuni", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Ro'yxatchi");
    await fill(user, container, "fullName", "Ro'yxatchi Bir");
    await fill(user, container, "phone", "907778899");
    await fill(user, container, "password", "Secret-2026x");
    await user.click(screen.getByRole("combobox", { name: "Filial" }));
    await user.click(screen.getByRole("option", { name: /HQ-TSHKNT/ }));
    await fill(user, container, "salary", "3000000");
    await user.click(screen.getByRole("combobox", { name: "To'lov kuni" }));
    await user.click(screen.getByRole("option", { name: "5" }));
    await save(user);

    await waitFor(() => expect(mocks.createRegistrator).toHaveBeenCalledTimes(1));
    expect(mocks.createRegistrator).toHaveBeenCalledWith({
      name: "Ro'yxatchi Bir",
      phone_number: "+998907778899",
      password: "Secret-2026x",
      password_mode: "manual",
      must_change_password: true,
      hired_at: TODAY,
      salary_payer: null,
      salary: 3000000,
      payment_day: 5,
      branch_id: "1",
    });
  });

  it("market: nom, login, parol, asosiy tarif «Markazgacha» → `center`", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Market");

    expect(screen.getByRole("form", { name: "Market qo'shish" })).toBeInTheDocument();
    expect(screen.getByText("Market o'z kabinetiga login va parol bilan kiradi")).toBeInTheDocument();
    await fill(user, container, "fullName", "Zarafshon Market");
    await fill(user, container, "phone", "934552017");
    await fill(user, container, "username", "zarafshon_market");
    await fill(user, container, "password", "Zarafshon26");
    await user.click(screen.getByRole("radio", { name: "Markazgacha" }));
    await fill(user, container, "homeRate", "35000");
    await fill(user, container, "centerRate", "25000");
    await save(user);

    await waitFor(() => expect(mocks.createMarket).toHaveBeenCalledTimes(1));
    expect(mocks.createMarket).toHaveBeenCalledWith({
      name: "Zarafshon Market",
      phone_number: "+998934552017",
      username: "zarafshon_market",
      password: "Zarafshon26",
      password_mode: "manual",
      must_change_password: true,
      tariff_home: 35000,
      tariff_center: 25000,
      default_tariff: "center",
    });
  });

  it("market: asosiy tarif tanlanmasa — xato", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Market");
    await fill(user, container, "fullName", "Zarafshon Market");
    await fill(user, container, "phone", "934552017");
    await fill(user, container, "username", "zarafshon_market");
    await fill(user, container, "password", "Zarafshon26");
    await fill(user, container, "homeRate", "35000");
    await fill(user, container, "centerRate", "25000");
    await save(user);

    expect(await screen.findByText("Tur tanlang")).toBeInTheDocument();
    expect(mocks.createMarket).not.toHaveBeenCalled();
  });

  it("backend maydon xatosi maydon ostida, sahifadan chiqilmaydi", async () => {
    mocks.createAdmin.mockRejectedValue({
      response: { status: 409, data: { message: "Telefon band", errors: { phone_number: "Bu raqam band" } } },
    });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await fill(user, container, "fullName", "Yangi Admin");
    await fill(user, container, "phone", "901234567");
    await fill(user, container, "password", "Secret-2026x");
    await fill(user, container, "salary", "5000000");
    await user.click(screen.getByRole("combobox", { name: "To'lov kuni" }));
    await user.click(screen.getByRole("option", { name: "1" }));
    await save(user);

    expect(await screen.findByText("Bu raqam band")).toBeInTheDocument();
    expect(await screen.findByText("Telefon band")).toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});

describe("CreateUserForm — menejer (maketlar `manager-users-create-courier`, `-hybrid`)", () => {
  it("REGIONAL: rol tanlanmaydi, «Biriktirish» kartasi; kuryer filial va hudud bilan yuboriladi; filiallar so'ralmaydi", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: managerState("REGIONAL") });

    expect(mocks.useBranches).toHaveBeenCalledWith({ page: 1, limit: 10_000 }, false);
    expect(screen.queryByRole("group", { name: "Foydalanuvchi roli" })).not.toBeInTheDocument();
    expect(screen.getByText("Filialingiz uchun kuryer qo'shing · majburiy maydonlar * bilan")).toBeInTheDocument();
    expect(screen.getByText("Biriktirish")).toBeInTheDocument();
    expect(screen.getByText("Urgut filiali")).toBeInTheDocument();
    expect(screen.getByText("Samarqand viloyati")).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Kuryer qo'shish" })).toBeInTheDocument();

    await fill(user, container, "fullName", "Azamat To'g'ayev");
    await fill(user, container, "phone", "946273051");
    await fill(user, container, "password", "Urgut-2026x");
    await fill(user, container, "homeRate", "20000");
    await fill(user, container, "centerRate", "15000");
    await save(user);

    await waitFor(() => expect(mocks.createCourier).toHaveBeenCalledTimes(1));
    expect(mocks.createCourier).toHaveBeenCalledWith({
      name: "Azamat To'g'ayev",
      phone_number: "+998946273051",
      password: "Urgut-2026x",
      password_mode: "manual",
      must_change_password: true,
      // Ega 2026-12-07: menejer maosh qo'ymaydi (maydonlar yo'q, `salary` / `payment_day` / `salary_payer` yuborilmaydi).
      hired_at: TODAY,
      branch_id: "44",
      tariff_home: 20000,
      tariff_center: 15000,
    });
  });

  it("HYBRID: 3 rol (Kuryer, Ro'yxatchi, Market) va izoh; ro'yxatchi menejer filialiga, filial tanlovisiz", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: managerState("HYBRID") });

    const group = screen.getByRole("group", { name: "Foydalanuvchi roli" });
    expect(within(group).getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual([
      "courier",
      "registrator",
      "marketing",
    ]);
    expect(screen.getByText("Kuryer va ro'yxatchi Urgut filialiga avtomatik biriktiriladi.")).toBeInTheDocument();

    await pickRole(user, "Ro'yxatchi");
    expect(screen.queryByRole("combobox", { name: "Filial" })).not.toBeInTheDocument();
    // Ega 2026-12-07: maosh va to'lov kunini faqat superadmin belgilaydi — menejerda maydonlar yo'q.
    expect(container.querySelector('input[name="salary"]')).toBeNull();
    expect(screen.queryByRole("combobox", { name: "To'lov kuni" })).not.toBeInTheDocument();
    await fill(user, container, "fullName", "Kamola Rustamova");
    await fill(user, container, "phone", "938061952");
    await fill(user, container, "password", "Secret-2026x");
    await save(user);

    await waitFor(() => expect(mocks.createRegistrator).toHaveBeenCalledTimes(1));
    const payload = mocks.createRegistrator.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).toMatchObject({ branch_id: "44", hired_at: TODAY });
    expect(payload).not.toHaveProperty("salary");
    expect(payload).not.toHaveProperty("payment_day");
    expect(payload).not.toHaveProperty("salary_payer");
  });

  it("2026-11-12: PICKUP («Qabul punkti») — 2 rol (Kuryer, Market), HYBRID izohisiz; ro'yxatchi yo'q", () => {
    renderWithProviders(<CreateUserForm />, { preloadedState: managerState("PICKUP") });

    const group = screen.getByRole("group", { name: "Foydalanuvchi roli" });
    expect(within(group).getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual([
      "courier",
      "marketing",
    ]);
    expect(screen.queryByText(/avtomatik biriktiriladi/)).not.toBeInTheDocument();
    expect(mocks.useBranches).toHaveBeenCalledWith({ page: 1, limit: 10_000 }, false);
  });

  it("2026-11-12: HQ menejeri — avvalgidek faqat kuryer (rol tanlanmaydi, market yo'q)", () => {
    renderWithProviders(<CreateUserForm />, { preloadedState: managerState("HQ") });
    expect(screen.queryByRole("group", { name: "Foydalanuvchi roli" })).not.toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Kuryer qo'shish" })).toBeInTheDocument();
  });
});

describe("CreateUserForm — kuryer «Ish hududi» (DtKKY0V8, maketlar `*-users-create-courier-district`)", () => {
  const REGIONAL_BRANCHES = [
    { ...mocks.branches[0], region: { id: "11", name: "Toshkent shahri" } },
    { ...mocks.branches[1], region: { id: "22", name: "Surxondaryo viloyati" } },
    { ...mocks.branches[1], id: "17", name: "Chilonzor punkt", code: "PNK", type: "PICKUP" as const, level: 2 },
  ];

  const fillCourier = async (user: User, container: HTMLElement) => {
    await fill(user, container, "fullName", "Sardor Qodirov");
    await fill(user, container, "phone", "931184625");
    await fill(user, container, "password", "Kuryer2026");
    await fill(user, container, "homeRate", "20000");
    await fill(user, container, "centerRate", "15000");
  };

  it("menejer: faqat «Tuman» — o'z filiali viloyati tumanlari; tanlansa `district_id` yuboriladi", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: managerState("REGIONAL") });

    expect(screen.getByText("Ish hududi")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Filial" })).not.toBeInTheDocument();
    const district = screen.getByRole("combobox", { name: "Tuman" });
    expect(district).toHaveAccessibleDescription("Ixtiyoriy · faqat Samarqand viloyati tumanlari, qidirib tanlanadi");
    await user.click(district);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Pastdarg'om tumani",
      "Urgut tumani",
    ]);
    await user.click(screen.getByRole("option", { name: "Pastdarg'om tumani" }));

    await fillCourier(user, container);
    await save(user);

    await waitFor(() => expect(mocks.createCourier).toHaveBeenCalledTimes(1));
    expect(mocks.createCourier).toHaveBeenCalledWith(
      expect.objectContaining({ branch_id: "44", district_id: "40" }),
    );
  });

  it("superadmin: Filial (ixtiyoriy, PICKUP yo'q) → Viloyat → Tuman; filial almashsa tuman tozalanadi", async () => {
    mocks.useBranches.mockReturnValue({ data: { data: REGIONAL_BRANCHES }, isLoading: false });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Kuryer");

    const district = screen.getByRole("combobox", { name: "Tuman" });
    expect(district).toBeDisabled();
    expect(district).toHaveAccessibleDescription("Avval filialni tanlang — tumanlar filial viloyatidan olinadi");
    expect(screen.getByRole("textbox", { name: "Viloyat" })).toHaveValue("—");

    await user.click(screen.getByRole("combobox", { name: "Filial" }));
    const options = screen.getAllByRole("option").map((option) => option.textContent ?? "");
    expect(options.some((label) => label.includes("Chilonzor punkt"))).toBe(false);
    await user.click(screen.getByRole("option", { name: /Surxondaryo/ }));

    expect(screen.getByRole("textbox", { name: "Viloyat" })).toHaveValue("Surxondaryo viloyati");
    await user.click(screen.getByRole("combobox", { name: "Tuman" }));
    await user.click(screen.getByRole("option", { name: "Termiz tumani" }));

    await fillCourier(user, container);
    await save(user);

    await waitFor(() => expect(mocks.createCourier).toHaveBeenCalledTimes(1));
    expect(mocks.createCourier).toHaveBeenCalledWith({
      name: "Sardor Qodirov",
      phone_number: "+998931184625",
      password_mode: "manual",
      password: "Kuryer2026",
      must_change_password: true,
      hired_at: TODAY,
      salary_payer: null,
      branch_id: "15",
      district_id: "201",
      tariff_home: 20000,
      tariff_center: 15000,
    });

    // Filial almashsa — tuman tozalanadi (boshqa viloyat tumani 400 bo'lardi).
    await user.click(screen.getByRole("combobox", { name: "Filial" }));
    await user.click(screen.getByRole("option", { name: /Bosh ofis/ }));
    expect(screen.getByRole("combobox", { name: "Tuman" })).toHaveValue("");
  });

  it("superadmin: filialsiz — avvalgidek HQ (`branch_id` va `district_id` yuborilmaydi)", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Kuryer");
    await fillCourier(user, container);
    await save(user);

    await waitFor(() => expect(mocks.createCourier).toHaveBeenCalledTimes(1));
    const payload = mocks.createCourier.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("branch_id");
    expect(payload).not.toHaveProperty("district_id");
  });

  it("400 «Tuman topilmadi» — «Tuman» ostida va xabarda i18n matni, sahifada qoladi", async () => {
    mocks.createCourier.mockRejectedValue({
      isAxiosError: true,
      response: { status: 400, data: { statusCode: 400, message: "Tuman topilmadi" } },
    });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: managerState("REGIONAL") });
    await user.click(screen.getByRole("combobox", { name: "Tuman" }));
    await user.click(screen.getByRole("option", { name: "Urgut tumani" }));
    await fillCourier(user, container);
    await save(user);

    const text = "Tuman topilmadi — ro'yxatdan qayta tanlang";
    await waitFor(() => expect(screen.getAllByText(text).length).toBe(2));
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});

describe("CreateUserForm — «Logist» (LG-2, maket `superadmin-users-create-logist`)", () => {
  const fillLogist = async (user: User, container: HTMLElement) => {
    await fill(user, container, "fullName", "Aziz Rahimov");
    await fill(user, container, "phone", "901234567");
    await fill(user, container, "password", "Logist2026");
  };

  it("forma: «Logist qo'shish», maosh majburiy, to'lov kuni ixtiyoriy, «Viloyatlar» izohi; POST → «Logist biriktirish»", async () => {
    mocks.createLogist.mockResolvedValue({ data: { statusCode: 201, data: { id: 57, name: "Aziz Rahimov" } } });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Logist");
    expect(screen.getByRole("form", { name: "Logist qo'shish" })).toBeInTheDocument();
    expect(screen.getByText("Logist o'ziga biriktirilgan viloyatlar statistikasini kuzatadi")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Maosh" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Viloyatlar" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Logist filialga biriktirilmaydi. Saqlagach «Logist biriktirish» sahifasi shu logist tanlangan holda ochiladi — viloyatlarni o'sha yerda belgilaysiz.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Filial" })).not.toBeInTheDocument();

    await fillLogist(user, container);
    await save(user);
    expect(await screen.findByText("Maosh kiritilmadi")).toBeInTheDocument();
    expect(mocks.createLogist).not.toHaveBeenCalled();

    await fill(user, container, "salary", "6000000");
    await user.click(screen.getByRole("combobox", { name: "To'lov kuni" }));
    await user.click(screen.getByRole("option", { name: "10" }));
    await save(user);

    await waitFor(() => expect(mocks.createLogist).toHaveBeenCalledTimes(1));
    expect(mocks.createLogist).toHaveBeenCalledWith({
      name: "Aziz Rahimov",
      phone_number: "+998901234567",
      password: "Logist2026",
      password_mode: "manual",
      must_change_password: true,
      hired_at: TODAY,
      salary: 6000000,
      payment_day: 10,
    });
    expect(await screen.findByText("Logist yaratildi")).toBeInTheDocument();
    expect(screen.getByText("Aziz Rahimov · endi unga viloyatlarni belgilang")).toBeInTheDocument();
    expect(mocks.navigate).toHaveBeenCalledWith("/regions/logist-assignment?logist=57");
  });

  it("to'lov kuni tanlanmasa — ishga kirgan kundan (7); 409 — telefon ostida «Bu telefon raqam allaqachon mavjud», server matni yo'q", async () => {
    mocks.createLogist.mockRejectedValue({
      response: { status: 409, data: { message: "Conflict: phone_number duplicate key" } },
    });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, {
      preloadedState: superadminState,
      route: "/all-users/create-user?role=logist",
    });

    expect(screen.getByRole("radio", { name: /^Logist/ })).toBeChecked();
    await fillLogist(user, container);
    await fill(user, container, "salary", "6000000");
    await save(user);

    await waitFor(() => expect(mocks.createLogist).toHaveBeenCalledTimes(1));
    expect(mocks.createLogist).toHaveBeenCalledWith({
      name: "Aziz Rahimov",
      phone_number: "+998901234567",
      password: "Logist2026",
      password_mode: "manual",
      must_change_password: true,
      hired_at: TODAY,
      salary: 6000000,
      payment_day: 7,
    });
    expect(await screen.findByText("Bu telefon raqam allaqachon mavjud")).toBeInTheDocument();
    expect(screen.queryByText(/duplicate key/)).not.toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("boshqa xato — «Logistni yaratib bo'lmadi», sahifada qoladi", async () => {
    mocks.createLogist.mockRejectedValue({ response: { status: 503, data: { message: "identity timeout" } } });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, {
      preloadedState: { role: { id: "2", role: "admin", region: null, name: "Admin" } } as never,
      route: "/all-users/create-user?role=logist",
    });
    // Admin maosh qo'ymaydi (ega 2026-12-07) — «Maosh» bo'limi yo'q, «Viloyatlar» izohi qoladi.
    expect(container.querySelector('input[name="salary"]')).toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Viloyatlar" })).toBeInTheDocument();
    await fillLogist(user, container);
    await save(user);

    expect(await screen.findByText("Logistni yaratib bo'lmadi")).toBeInTheDocument();
    expect(mocks.createLogist.mock.calls[0][0]).not.toHaveProperty("salary");
    expect(screen.getByText("Ma'lumotlarni tekshirib, qayta urining.")).toBeInTheDocument();
    expect(screen.queryByText("identity timeout")).not.toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("menejerda ?role=logist e'tiborga olinmaydi (logist kartasi yo'q)", () => {
    renderWithProviders(<CreateUserForm />, {
      preloadedState: managerState("HYBRID"),
      route: "/all-users/create-user?role=logist",
    });
    expect(screen.queryByRole("radio", { name: /^Logist/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Kuryer/ })).toBeChecked();
  });
});

describe("CreateUserForm — ism bosh harfi (shaxs ismi; market nomi yozilgandek)", () => {
  const nameInput = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[name="fullName"]')!;

  it("kuryer: fokusdan chiqqanda har so'z bosh harfi katta; Enter bilan (blursiz) yuborilsa ham payload'da katta", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: managerState("REGIONAL") });

    await fill(user, container, "fullName", "azamat  to'g'ayev");
    expect(nameInput(container)).toHaveValue("azamat  to'g'ayev");
    await user.tab();
    expect(nameInput(container)).toHaveValue("Azamat To'g'ayev");

    await user.clear(nameInput(container));
    await fill(user, container, "phone", "946273051");
    await fill(user, container, "password", "Urgut-2026x");
    await fill(user, container, "homeRate", "20000");
    await fill(user, container, "centerRate", "15000");
    // Fokus ism maydonida qoladi — blur bo'lmaydi, Enter formani yuboradi.
    await user.type(nameInput(container), "sardor qodirov-ugli{Enter}");

    await waitFor(() => expect(mocks.createCourier).toHaveBeenCalledTimes(1));
    expect(mocks.createCourier.mock.calls[0][0]).toMatchObject({ name: "Sardor Qodirov-Ugli" });
  });

  it("market: «Market nomi» o'zgartirilmaydi (fokusdan chiqqanda ham, yuborishda ham)", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Market");

    await fill(user, container, "fullName", "zarafshon market");
    await user.tab();
    expect(nameInput(container)).toHaveValue("zarafshon market");
    await fill(user, container, "phone", "934552017");
    await fill(user, container, "username", "zarafshon_market");
    await fill(user, container, "password", "Zarafshon26");
    await user.click(screen.getByRole("radio", { name: "Markazgacha" }));
    await fill(user, container, "homeRate", "35000");
    await fill(user, container, "centerRate", "25000");
    await save(user);

    await waitFor(() => expect(mocks.createMarket).toHaveBeenCalledTimes(1));
    expect(mocks.createMarket.mock.calls[0][0]).toMatchObject({ name: "zarafshon market" });
  });
});

describe("CreateUserForm — «Investor» (BeePost naqshi; maket yo'q — eng yaqini `superadmin-users-create`)", () => {
  const adminState = { role: { id: "2", role: "admin", region: null, name: "Admin" } } as never;
  const created = { data: { statusCode: 201, data: { id: 81, name: "Ali Investor", investor: { id: "5" } } } };

  const fillInvestor = async (user: User, container: HTMLElement) => {
    await fill(user, container, "fullName", "ali investor");
    await fill(user, container, "phone", "901234567");
    await fill(user, container, "password", "Investor2026");
  };

  it("faqat superadmin'da: admin va ?role=investor — kartasi yo'q", () => {
    renderWithProviders(<CreateUserForm />, {
      preloadedState: adminState,
      route: "/all-users/create-user?role=investor",
    });

    expect(screen.queryByRole("radio", { name: /^Investor/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Admin/ })).toBeChecked();
  });

  it("⭐ forma: «Investitsiya» bo'limi; kapital bilan — login, keyin `POST /investments` (bog'langan investor id)", async () => {
    mocks.createInvestorUser.mockResolvedValue(created);
    mocks.createInvestment.mockResolvedValue({ data: { statusCode: 201 } });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Investor");
    expect(screen.getByRole("form", { name: "Investor qo'shish" })).toBeInTheDocument();
    expect(screen.getByText("Investor o'z kabinetida investitsiya va foydasini ko'radi")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Investitsiya" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Filial" })).not.toBeInTheDocument();
    expect(container.querySelector('input[name="salary"]')).toBeNull();

    await fillInvestor(user, container);
    await fill(user, container, "capital", "100000000");
    await save(user);

    await waitFor(() => expect(mocks.createInvestment).toHaveBeenCalledTimes(1));
    expect(mocks.createInvestorUser).toHaveBeenCalledWith({
      name: "Ali Investor",
      phone_number: "+998901234567",
      password: "Investor2026",
      password_mode: "manual",
      must_change_password: true,
      // Ega 2026-11-28: sukut — sof foydadan, investorlik sanasi bo'sh bo'lsa bugun.
      profit_basis: "net",
      share_started_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(mocks.createInvestment).toHaveBeenCalledWith({
      investor_id: "5",
      amount: 100000000,
      invested_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    expect(await screen.findByText("Investor yaratildi")).toBeInTheDocument();
    expect(mocks.navigate).toHaveBeenCalledWith("/all-users");
  });

  it("⭐ «Ulush (%)» (BeePost formasi) — `share_percent` login so'rovida; sana maydoni «Investorlik sanasi»", async () => {
    mocks.createInvestorUser.mockResolvedValue(created);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Investor");
    expect(screen.getByText("Ulush (%)")).toBeInTheDocument();
    expect(screen.getByLabelText("Investorlik sanasi")).toBeInTheDocument();
    await fillInvestor(user, container);
    await fill(user, container, "sharePercent", "12,5");
    await save(user);

    await waitFor(() => expect(mocks.createInvestorUser).toHaveBeenCalledTimes(1));
    expect(mocks.createInvestorUser.mock.calls[0][0]).toMatchObject({ name: "Ali Investor", share_percent: 12.5 });
  });

  it("⭐ «Investor turi»: «Daromaddan» tanlansa — `profit_basis: gross`, izoh o'zgaradi (ega 2026-11-28)", async () => {
    mocks.createInvestorUser.mockResolvedValue(created);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Investor");
    const basis = screen.getByRole("radiogroup", { name: "Investor turi" });
    expect(within(basis).getByRole("radio", { name: "Sof foydadan" })).toBeChecked();
    expect(screen.getByText("Ulush × (daromad − toifali xarajatlar)")).toBeInTheDocument();
    await user.click(within(basis).getByRole("radio", { name: "Daromaddan" }));
    expect(screen.getByText("Ulush × daromad (sotuv foydasi), xarajat ayrilmaydi")).toBeInTheDocument();

    await fillInvestor(user, container);
    await fill(user, container, "sharePercent", "10");
    await save(user);

    await waitFor(() => expect(mocks.createInvestorUser).toHaveBeenCalledTimes(1));
    expect(mocks.createInvestorUser.mock.calls[0][0]).toMatchObject({ share_percent: 10, profit_basis: "gross" });
  });

  it("⭐ «Oylik to'lov» turi: ulush o'rnida oylik summa yoki kapital foizi; so'rovda `monthly_*` (ega 2026-12-07)", async () => {
    mocks.createInvestorUser.mockResolvedValue(created);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Investor");
    await user.click(within(screen.getByRole("radiogroup", { name: "Investor turi" })).getByRole("radio", { name: "Oylik to'lov" }));
    expect(container.querySelector('input[name="sharePercent"]')).toBeNull();
    await fillInvestor(user, container);
    await save(user);
    expect(await screen.findByText("Oylik summani kiriting")).toBeInTheDocument();
    expect(mocks.createInvestorUser).not.toHaveBeenCalled();

    await fill(user, container, "monthlyAmount", "5000000");
    await save(user);
    await waitFor(() => expect(mocks.createInvestorUser).toHaveBeenCalledTimes(1));
    const payload = mocks.createInvestorUser.mock.calls[0][0];
    expect(payload).toMatchObject({ profit_basis: "fixed", monthly_amount: 5_000_000 });
    expect(payload).not.toHaveProperty("share_percent");
    expect(payload).not.toHaveProperty("monthly_percent");
  });

  it("«Oylik to'lov» — kapital foizi bilan: `monthly_percent`", async () => {
    mocks.createInvestorUser.mockResolvedValue(created);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Investor");
    await user.click(within(screen.getByRole("radiogroup", { name: "Investor turi" })).getByRole("radio", { name: "Oylik to'lov" }));
    await user.click(within(screen.getByRole("radiogroup", { name: "Oylik to'lov" })).getByRole("radio", { name: "Kapital foizi" }));
    await fillInvestor(user, container);
    await fill(user, container, "monthlyPercent", "3,5");
    await save(user);

    await waitFor(() => expect(mocks.createInvestorUser).toHaveBeenCalledTimes(1));
    expect(mocks.createInvestorUser.mock.calls[0][0]).toMatchObject({ profit_basis: "fixed", monthly_percent: 3.5 });
  });


  it.each(["101", "12.345", "abc"])("«Ulush (%)» %s — xato, so'rov ketmaydi", async (share) => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Investor");
    await fillInvestor(user, container);
    await fill(user, container, "sharePercent", share);
    await save(user);

    expect(await screen.findByText("Ulush 0 dan 100 gacha, ko'pi bilan 2 kasr xonali son bo'lsin")).toBeInTheDocument();
    expect(mocks.createInvestorUser).not.toHaveBeenCalled();
  });

  it("kapitalsiz — faqat login (investitsiya yozilmaydi)", async () => {
    mocks.createInvestorUser.mockResolvedValue(created);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, {
      preloadedState: superadminState,
      route: "/all-users/create-user?role=investor",
    });

    expect(screen.getByRole("radio", { name: /^Investor/ })).toBeChecked();
    await fillInvestor(user, container);
    await save(user);

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/all-users"));
    expect(mocks.createInvestorUser).toHaveBeenCalledTimes(1);
    expect(mocks.createInvestment).not.toHaveBeenCalled();
  });

  it("kapital yozilmasa — investor yaratilgan bo'lib qoladi, ogohlantirish chiqadi", async () => {
    mocks.createInvestorUser.mockResolvedValue(created);
    mocks.createInvestment.mockRejectedValue({ response: { status: 503 } });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Investor");
    await fillInvestor(user, container);
    await fill(user, container, "capital", "5000000");
    await save(user);

    expect(await screen.findByText("Kapital yozilmadi")).toBeInTheDocument();
    expect(
      screen.getByText("Investor va uning logini yaratildi, lekin boshlang'ich kapital saqlanmadi"),
    ).toBeInTheDocument();
    expect(await screen.findByText("Investor yaratildi")).toBeInTheDocument();
    expect(mocks.navigate).toHaveBeenCalledWith("/all-users");
  });

  it("409 (telefon band) — telefon ostida, sahifada qoladi", async () => {
    mocks.createInvestorUser.mockRejectedValue({
      response: {
        status: 409,
        data: {
          message: "Bu telefon raqam allaqachon mavjud",
          errors: { phone_number: ["Bu telefon raqam allaqachon mavjud"] },
        },
      },
    });
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickRole(user, "Investor");
    await fillInvestor(user, container);
    await save(user);

    await waitFor(() => expect(mocks.createInvestorUser).toHaveBeenCalledTimes(1));
    expect(mocks.createInvestment).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});

describe("CreateUserForm — maosh shartlari (ega 2026-12-07: maoshni faqat superadmin belgilaydi)", () => {
  const adminState = { role: { id: "2", role: "admin", region: null, name: "Admin" } } as never;

  const hireDate = () => screen.getByRole("button", { name: /^Ishga kirgan sana/ });
  const paymentDay = () => screen.getByRole("combobox", { name: "To'lov kuni" });

  /** Kalendardan kun tanlash (joriy oy — dekabr 2026). */
  const pickHireDay = async (user: User, day: RegExp) => {
    await user.click(hireDate());
    await user.click(within(screen.getByRole("dialog", { name: "Sanani tanlash" })).getByRole("gridcell", { name: day }));
  };

  const fillAdmin = async (user: User, container: HTMLElement) => {
    await fill(user, container, "fullName", "Yangi Admin");
    await fill(user, container, "phone", "901234567");
    await fill(user, container, "password", "Secret-2026x");
  };

  it("superadmin: «Ishga kirgan sana» (bugun), maosh va to'lov kuni; «Maoshni kim to'laydi» faqat kuryer/menejer/ro'yxatchida", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    expect(hireDate()).toHaveTextContent("07.12.2026");
    expect(hireDate()).toHaveAccessibleDescription(expect.stringContaining("To'lov kuni shu kundan olinadi (31 → 30)"));
    expect(container.querySelector('input[name="salary"]')).not.toBeNull();
    expect(paymentDay()).toHaveTextContent("7");
    // Admin va logist — doim HQ: to'lovchi tanlovi yo'q.
    expect(screen.queryByRole("combobox", { name: "Maoshni kim to'laydi" })).not.toBeInTheDocument();
    await pickRole(user, "Logist");
    expect(hireDate()).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Maoshni kim to'laydi" })).not.toBeInTheDocument();

    for (const role of ["Kuryer", "Menejer", "Ro'yxatchi"]) {
      await pickRole(user, role);
      const payer = screen.getByRole("combobox", { name: "Maoshni kim to'laydi" });
      expect(payer).toHaveTextContent("Avtomatik");
      expect(payer).toHaveAccessibleDescription(
        expect.stringContaining("Avtomatik: hamkor filial xodimiga filial, qolganlarga bosh ofis to'laydi"),
      );
    }

    // Market va investor — xodim emas: ishga kirgan sana ham yo'q.
    await pickRole(user, "Market");
    expect(screen.queryByRole("button", { name: /^Ishga kirgan sana/ })).not.toBeInTheDocument();
    await pickRole(user, "Investor");
    expect(screen.queryByRole("button", { name: /^Ishga kirgan sana/ })).not.toBeInTheDocument();
  });

  it("superadmin kuryer: to'lovchi «Filial» → `salary_payer: branch`, maosh va to'lov kuni bilan", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });
    await pickRole(user, "Kuryer");
    await user.click(screen.getByRole("combobox", { name: "Maoshni kim to'laydi" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Avtomatik", "Bosh ofis", "Filial"]);
    await user.click(screen.getByRole("option", { name: "Filial" }));
    await fill(user, container, "fullName", "Sardor Qodirov");
    await fill(user, container, "phone", "931184625");
    await fill(user, container, "password", "Kuryer2026");
    await fill(user, container, "salary", "3000000");
    await save(user);

    await waitFor(() => expect(mocks.createCourier).toHaveBeenCalledTimes(1));
    expect(mocks.createCourier.mock.calls[0][0]).toMatchObject({
      hired_at: TODAY,
      salary: 3000000,
      payment_day: 7,
      salary_payer: "branch",
    });
  });

  it("ishga kirgan sana 31-dekabr → to'lov kuni 30 (ro'yxatda 31 yo'q)", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickHireDay(user, /^31-dekabr/);
    expect(hireDate()).toHaveTextContent("31.12.2026");
    expect(paymentDay()).toHaveTextContent("30");

    await fillAdmin(user, container);
    await fill(user, container, "salary", "5000000");
    await save(user);
    await waitFor(() => expect(mocks.createAdmin).toHaveBeenCalledTimes(1));
    expect(mocks.createAdmin.mock.calls[0][0]).toMatchObject({ hired_at: "2026-12-31", payment_day: 30 });
  });

  it("qo'lda tanlangan to'lov kuni ishga kirgan sana keyin o'zgarsa ham saqlanadi", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: superadminState });

    await pickHireDay(user, /^20-dekabr/);
    expect(paymentDay()).toHaveTextContent("20");
    await user.click(paymentDay());
    await user.click(screen.getByRole("option", { name: "15" }));
    await pickHireDay(user, /^31-dekabr/);
    expect(paymentDay()).toHaveTextContent("15");

    await fillAdmin(user, container);
    await fill(user, container, "salary", "5000000");
    await save(user);
    await waitFor(() => expect(mocks.createAdmin).toHaveBeenCalledTimes(1));
    expect(mocks.createAdmin.mock.calls[0][0]).toMatchObject({ hired_at: "2026-12-31", payment_day: 15 });
  });

  it("admin: maosh, to'lov kuni va to'lovchi yo'q; so'rovda faqat `hired_at` (403 bo'lmasin)", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: adminState });

    expect(hireDate()).toHaveTextContent("07.12.2026");
    expect(hireDate()).toHaveAccessibleDescription(
      expect.stringContaining("Maosh va to'lov kunini superadmin belgilaydi"),
    );
    expect(container.querySelector('input[name="salary"]')).toBeNull();
    expect(screen.queryByRole("combobox", { name: "To'lov kuni" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: "Maosh va to'lov kuni" })).not.toBeInTheDocument();

    await pickHireDay(user, /^1-dekabr/);
    await fillAdmin(user, container);
    await save(user);

    await waitFor(() => expect(mocks.createAdmin).toHaveBeenCalledTimes(1));
    expect(mocks.createAdmin).toHaveBeenCalledWith({
      name: "Yangi Admin",
      phone_number: "+998901234567",
      password: "Secret-2026x",
      password_mode: "manual",
      must_change_password: true,
      hired_at: "2026-12-01",
    });
  });

  it("admin kuryer yaratsa: «Kuryer tarifi» (maoshsiz — tariflar majburiy), so'rovda maosh maydonlari yo'q", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CreateUserForm />, { preloadedState: adminState });
    await pickRole(user, "Kuryer");

    expect(screen.getByRole("heading", { level: 3, name: "Kuryer tarifi" })).toBeInTheDocument();
    expect(
      screen.getByText("Kuryer har bir buyurtmadan tarif bo'yicha oladi — ikkala tarif ham majburiy. Maoshni superadmin belgilaydi."),
    ).toBeInTheDocument();
    expect(container.querySelector('input[name="salary"]')).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Maoshni kim to'laydi" })).not.toBeInTheDocument();

    await fill(user, container, "fullName", "Sardor Qodirov");
    await fill(user, container, "phone", "931184625");
    await fill(user, container, "password", "Kuryer2026");
    await save(user);
    expect(await screen.findByText("Maoshsiz kuryerda uy tarifi majburiy")).toBeInTheDocument();
    expect(mocks.createCourier).not.toHaveBeenCalled();

    await fill(user, container, "homeRate", "20000");
    await fill(user, container, "centerRate", "15000");
    await save(user);
    await waitFor(() => expect(mocks.createCourier).toHaveBeenCalledTimes(1));
    const payload = mocks.createCourier.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).toMatchObject({ hired_at: TODAY, tariff_home: 20000, tariff_center: 15000 });
    expect(payload).not.toHaveProperty("salary");
    expect(payload).not.toHaveProperty("payment_day");
    expect(payload).not.toHaveProperty("salary_payer");
  });
});
