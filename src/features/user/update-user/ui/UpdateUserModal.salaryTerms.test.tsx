import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/test-utils";
import type { User } from "../../../../entities/user/types/user";
import { UpdateUserModal } from "./UpdateUserModal";

/**
 * Maosh shartlari (ega 2026-12-07): maosh, to'lov kuni, ishga kirgan sana va «Maoshni kim to'laydi» — faqat superadmin,
 * barcha xodimlarda (kuryer ham), o'z profilida emas. Admin/menejer maosh maydonlarini ko'rmaydi va yubormaydi (backend
 * o'zgargan qiymatga 403). Faqat o'zgarganlari yuboriladi; «O'zgarish sababi» — kamida bittasi o'zgarganda.
 */

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
}));

// Tarif chegarasi so'rovi (ega 2026-12-24) — `tariffLimits.forms.test.tsx` da tekshiriladi.
vi.mock("../../../../entities/user/api/tariffLimits", () => ({ useTariffLimits: () => ({ data: undefined }) }));

vi.mock("../../../../entities/user/api/userApi", () => ({
  useUser: () => ({
    useGetUserById: () => ({ data: undefined, isLoading: false }),
    updateUser: { mutateAsync: mocks.updateUser, isPending: false },
    updateMyProfile: { mutateAsync: vi.fn(), isPending: false },
  }),
}));

vi.mock("../../../../entities/logistics/api/logisticsApi", () => ({
  useLogistics: () => ({
    useGetDistricts: () => ({ data: [{ id: 41, name: "Urgut tumani" }], isLoading: false, isError: false }),
  }),
}));

vi.mock("../../../../shared/lib/useLogout", () => ({
  useLogout: () => ({ logout: vi.fn() }),
}));

/** «Bugun» qotirilgan (Toshkent 2026-12-07): ishga kirgan sana chegarasi (bugun + 62 kun) har kuni bir xil. */
const NOW = new Date("2026-12-07T10:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  mocks.updateUser.mockReset().mockResolvedValue({ statusCode: 200 });
});

afterEach(() => {
  vi.useRealTimers();
});

const SAMARQAND = { id: "14", name: "Samarqand viloyati", sato_code: "1718", createdAt: "", updatedAt: "" };

const makeUser = (overrides: Partial<User> = {}): User => ({
  id: "263",
  name: "Sherzod Alimov",
  phone_number: "+998935124408",
  username: "sherzod_alimov",
  role: "courier",
  status: "active",
  salary: 0,
  payment_day: null,
  createdAt: "2026-03-12T09:00:00.000Z",
  updatedAt: "2026-09-28T09:00:00.000Z",
  is_deleted: false,
  tariff_home: 25000,
  tariff_center: 15000,
  default_tariff: "home",
  region: SAMARQAND,
  district_id: "41",
  ...overrides,
});

const stateFor = (role: string, id: string) =>
  ({
    role: { id, role, region: null, name: role },
    user: {
      user: { id, role },
      isAuthenticated: true,
      accessToken: null,
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  }) as never;

const renderModal = (target: User, viewer: { role: string; id: string }, options: { isOwnProfile?: boolean } = {}) =>
  renderWithProviders(
    <UpdateUserModal userId={target.id} initialUser={target} isOwnProfile={options.isOwnProfile} onClose={vi.fn()} />,
    { preloadedState: stateFor(viewer.role, viewer.id) },
  );

const SUPERADMIN = { role: "superadmin", id: "1" };
const ADMIN = { role: "admin", id: "2" };

type UserEvents = ReturnType<typeof userEvent.setup>;

const salaryInput = () => document.querySelector<HTMLInputElement>('input[name="salary"]');
const paymentDay = () => screen.getByRole("combobox", { name: "To'lov kuni (1-30)" });
const hireDate = () => screen.getByRole("button", { name: /^Ishga kirgan sana/ });
const payer = () => screen.getByRole("combobox", { name: "Maoshni kim to'laydi" });
const reason = () => screen.getByRole("textbox", { name: /^O'zgarish sababi/ });
const save = (user: UserEvents) => user.click(screen.getByRole("button", { name: "O'zgarishlarni saqlash" }));

const expectNoSalaryInputs = () => {
  expect(salaryInput()).toBeNull();
  expect(screen.queryByRole("combobox", { name: "To'lov kuni (1-30)" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Ishga kirgan sana/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Maoshni kim to'laydi" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: /^O'zgarish sababi/ })).not.toBeInTheDocument();
};

describe("UpdateUserModal — maosh shartlari faqat superadmin'da (ega 2026-12-07)", () => {
  it("⭐ superadmin kuryer maoshini o'zgartiradi: maosh, to'lov kuni, to'lovchi va sabab bitta PATCH'da", async () => {
    const user = userEvent.setup();
    renderModal(makeUser(), SUPERADMIN);

    expect(screen.getByRole("heading", { name: "Maosh va to'lov kuni" })).toBeInTheDocument();
    expect(salaryInput()).toHaveValue("0");
    expect(paymentDay()).toHaveTextContent("To'lov kunini tanlang");
    expect(hireDate()).toHaveTextContent("Sanani tanlang");
    expect(payer()).toHaveTextContent("Avtomatik");
    expect(screen.getByText("0 / 500")).toBeInTheDocument();

    const salary = salaryInput();
    if (!salary) throw new Error("salary input not found");
    await user.clear(salary);
    await user.type(salary, "3000000");
    await user.click(paymentDay());
    await user.click(screen.getByRole("option", { name: "10" }));
    await user.click(payer());
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Avtomatik", "Bosh ofis", "Filial"]);
    await user.click(screen.getByRole("option", { name: "Filial" }));
    await user.type(reason(), "  Lavozimi oshdi ");
    await save(user);

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledTimes(1));
    expect(mocks.updateUser).toHaveBeenCalledWith({
      id: "263",
      data: { salary: 3000000, payment_day: 10, salary_payer: "branch", salary_change_reason: "Lavozimi oshdi" },
    });
  });

  it("ishga kirgan sana kalendardan; tahrirda to'lov kuni o'zi o'zgarmaydi", async () => {
    const user = userEvent.setup();
    renderModal(
      makeUser({ id: "300", role: "registrator", salary: 4_200_000, payment_day: "3", hired_at: "2026-11-03" }),
      SUPERADMIN,
    );

    expect(hireDate()).toHaveTextContent("03.11.2026");
    await user.click(hireDate());
    await user.click(
      within(screen.getByRole("dialog", { name: "Sanani tanlash" })).getByRole("gridcell", { name: /^20-noyabr/ }),
    );
    expect(hireDate()).toHaveTextContent("20.11.2026");
    expect(paymentDay()).toHaveTextContent("3");
    await save(user);

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledTimes(1));
    expect(mocks.updateUser).toHaveBeenCalledWith({ id: "300", data: { hired_at: "2026-11-20" } });
  });

  it("saqlangan to'lovchi ko'rinadi; o'zgarmasa va maosh o'zgarmasa — sabab yuborilmaydi", async () => {
    const user = userEvent.setup();
    renderModal(makeUser({ role: "manager", salary: 5_000_000, payment_day: "5", salary_payer: "hq" }), SUPERADMIN);

    expect(payer()).toHaveTextContent("Bosh ofis");
    const name = screen.getByRole("textbox", { name: /^Ism familiya/ });
    await user.clear(name);
    await user.type(name, "Sherzod Alimov Yangi");
    await user.type(reason(), "Tasodifiy izoh");
    await save(user);

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledTimes(1));
    expect(mocks.updateUser).toHaveBeenCalledWith({ id: "263", data: { name: "Sherzod Alimov Yangi" } });
  });

  it("«Avtomatik» qaytarilsa — `salary_payer: null`", async () => {
    const user = userEvent.setup();
    renderModal(makeUser({ salary_payer: "branch" }), SUPERADMIN);

    await user.click(payer());
    await user.click(screen.getByRole("option", { name: "Avtomatik" }));
    await save(user);

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledTimes(1));
    expect(mocks.updateUser).toHaveBeenCalledWith({ id: "263", data: { salary_payer: null } });
  });

  it("admin va logist — «Maoshni kim to'laydi» yo'q (doim HQ), qolgan maosh maydonlari bor", () => {
    const { unmount } = renderModal(makeUser({ id: "300", role: "admin", salary: 6_000_000, payment_day: "5" }), SUPERADMIN);
    expect(salaryInput()).toHaveValue("6 000 000");
    expect(hireDate()).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Maoshni kim to'laydi" })).not.toBeInTheDocument();
    unmount();

    renderModal(makeUser({ id: "81", role: "logist", salary: 3_000_000, payment_day: "10" }), SUPERADMIN);
    expect(salaryInput()).toHaveValue("3 000 000");
    expect(screen.queryByRole("combobox", { name: "Maoshni kim to'laydi" })).not.toBeInTheDocument();
  });

  it("⭐ admin: kuryer va ro'yxatchida maosh maydonlari yo'q; o'zgarishda maosh yuborilmaydi", async () => {
    const user = userEvent.setup();
    const { unmount } = renderModal(makeUser({ salary: 2_000_000, payment_day: "5", hired_at: "2026-01-10" }), ADMIN);
    expectNoSalaryInputs();
    expect(screen.queryByRole("heading", { name: "Maosh va to'lov kuni" })).not.toBeInTheDocument();
    // Kuryer tarifi admin'da avvalgidek.
    expect(screen.getByRole("textbox", { name: /^Uyga tarif/ })).toHaveValue("25 000");
    unmount();

    renderModal(makeUser({ id: "300", role: "registrator", salary: 4_200_000, payment_day: "25" }), ADMIN);
    expectNoSalaryInputs();
    const name = screen.getByRole("textbox", { name: /^Ism familiya/ });
    await user.type(name, "!");
    await save(user);

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledTimes(1));
    expect(mocks.updateUser).toHaveBeenCalledWith({ id: "300", data: { name: "Sherzod Alimov!" } });
  });

  it("admin menejerni tahrirlasa — faqat «Tarif» bo'limi (maoshsiz)", () => {
    renderModal(makeUser({ role: "manager", salary: 5_000_000, payment_day: "5", tariff_home: 20000, tariff_center: 15000 }), ADMIN);

    expect(screen.getByRole("heading", { name: "Tarif" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Maosh va tarif" })).not.toBeInTheDocument();
    expectNoSalaryInputs();
    expect(document.querySelector('input[name="tariff_home"]')).toHaveValue("20 000");
  });

  it("menejer kuryerni tahrirlasa ham — maosh maydonlari yo'q", () => {
    renderModal(makeUser({ salary: 2_000_000, payment_day: "5" }), { role: "manager", id: "70" });
    expectNoSalaryInputs();
  });

  it("o'z profilida — maosh maydonlari yo'q", () => {
    renderModal(makeUser({ id: "1", role: "courier", salary: 2_000_000, payment_day: "5" }), SUPERADMIN, {
      isOwnProfile: true,
    });
    expectNoSalaryInputs();
  });
});
