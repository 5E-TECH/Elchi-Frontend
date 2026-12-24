import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/test-utils";
import type { User } from "../../entities/user/types/user";
import { readTariffLimits } from "../../entities/user/lib/tariffLimits";
import { CreateUserForm } from "./create-user/ui/CreateUserForm";
import { UpdateUserModal } from "./update-user/ui/UpdateUserModal";

/** Ega 2026-12-24: Pochta kamida 0 ga ishlasin — zararli tarif formada ham to'xtaydi (market 35 000 holati). */

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  createCourier: vi.fn(),
  useTariffLimits: vi.fn(),
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("../../entities/user/api/tariffLimits", () => ({ useTariffLimits: mocks.useTariffLimits }));
vi.mock("../../entities/user/api/userApi", () => ({
  useUser: () => ({
    useGetUserById: () => ({ data: undefined, isLoading: false }),
    updateUser: { mutateAsync: mocks.updateUser, isPending: false },
    updateMyProfile: mocks.mutation(),
    createAdmin: mocks.mutation(),
    createManager: mocks.mutation(),
    createRegistrator: mocks.mutation(),
    createMarket: mocks.mutation(),
    createCourier: { mutateAsync: mocks.createCourier, isPending: false },
    createLogist: mocks.mutation(),
    createInvestorUser: mocks.mutation(),
  }),
}));
vi.mock("../../entities/branch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../entities/branch")>()),
  useBranches: () => ({ data: { data: [] }, isLoading: false }),
}));
vi.mock("../../entities/logistics/api/logisticsApi", () => ({
  useLogistics: () => ({ useGetDistricts: () => ({ data: [], isLoading: false, isError: false }) }),
}));
vi.mock("../../shared/lib/useLogout", () => ({ useLogout: () => ({ logout: vi.fn() }) }));

const limits = readTariffLimits({
  data: {
    market_min: { home: { amount: 60000, name: "Menejer A" }, center: { amount: 40000, name: "Menejer A" } },
    seller_max: { home: { amount: 60000, name: "Market A" }, center: { amount: 40000, name: "Market A" } },
    covered_loss: { home: 5000, center: 5000 },
  },
});

const stateFor = (role: string) =>
  ({ role: { id: "1", role, region: null, name: "Foydalanuvchi" } }) as never;

const lowMarket: User = {
  id: "37",
  name: "Market A",
  phone_number: "+998900000000",
  username: "lowMarket",
  role: "market",
  status: "active",
  salary: 0,
  payment_day: null,
  createdAt: "2026-03-12T09:00:00.000Z",
  updatedAt: "2026-09-28T09:00:00.000Z",
  is_deleted: false,
  tariff_home: 55000,
  tariff_center: 35000,
  default_tariff: "center",
} as User;

const plain = (value: string) => value.replace(/\s/g, " ");
const hasText = (text: string) => plain(document.body.textContent ?? "").includes(text);
const input = (name: string) => {
  const element = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!element) throw new Error(`input not found: ${name}`);
  return element;
};

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  mocks.updateUser.mockReset().mockResolvedValue({ statusCode: 200 });
  mocks.createCourier.mockReset().mockResolvedValue({ statusCode: 201 });
  mocks.useTariffLimits.mockReset().mockReturnValue({ data: limits });
});

describe("Tarif chegarasi — market tahriri", () => {
  const open = () => {
    const user = userEvent.setup();
    renderWithProviders(<UpdateUserModal userId="37" initialUser={lowMarket} onClose={vi.fn()} />, {
      preloadedState: stateFor("superadmin"),
    });
    return user;
  };
  const save = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("button", { name: "O'zgarishlarni saqlash" }));

  it("chegara va Pochta qoplayotgan summa ko'rinadi", () => {
    open();
    expect(mocks.useTariffLimits).toHaveBeenLastCalledWith({ marketId: "37", enabled: true });
    expect(hasText("Kamida 40 000 so'm (Menejer A ulushi)")).toBe(true);
    expect(hasText("Hozir Pochta har buyurtmada 5 000 so'm gacha qoplaydi")).toBe(true);
  });

  it("past yangi tarif yuborilmaydi, yetarlisi yuboriladi", async () => {
    const user = open();
    await user.clear(input("tariff_center"));
    await user.type(input("tariff_center"), "38000");
    await save(user);
    await waitFor(() => expect(hasText("Kamida 40 000 so'm bo'lsin")).toBe(true));
    expect(mocks.updateUser).not.toHaveBeenCalled();

    await user.clear(input("tariff_center"));
    await user.type(input("tariff_center"), "40000");
    await save(user);
    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({ id: "37", data: { tariff_center: 40000 } }));
  });

  it("tarif o'zgarmasa boshqa maydon saqlanadi", async () => {
    const user = open();
    await user.type(input("name"), " Uz");
    await save(user);
    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({ id: "37", data: { name: "Market A Uz" } }));
  });

  it("backend maydon xatosi (`data.details`) maydon ostida chiqadi", async () => {
    mocks.useTariffLimits.mockReturnValue({ data: undefined });
    mocks.updateUser.mockRejectedValue({
      response: {
        status: 400,
        data: {
          statusCode: 400,
          message: "Umumiy matn",
          data: { reason: "tariff_below_share", details: { tariff_center: "Markazga narx past" } },
        },
      },
    });
    const user = open();
    await user.clear(input("tariff_center"));
    await user.type(input("tariff_center"), "38000");
    await save(user);
    expect(await screen.findByText("Markazga narx past")).toBeInTheDocument();
  });
});

describe("Tarif chegarasi — yangi kuryer", () => {
  it("marketdan yuqori tarif yuborilmaydi", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CreateUserForm />, { preloadedState: stateFor("superadmin") });
    await user.click(screen.getByRole("radio", { name: /^Kuryer/ }));
    await user.type(input("fullName"), "Yangi Kuryer");
    await user.type(input("phone"), "901234567");
    await user.type(input("homeRate"), "50000");
    await user.type(input("centerRate"), "45000");
    await user.click(screen.getByRole("button", { name: /^(Saqlash|Yaratish)/ }));
    await waitFor(() => expect(hasText("Ko'pi bilan 40 000 so'm: «Market A»")).toBe(true));
    expect(mocks.createCourier).not.toHaveBeenCalled();
  });

  it("menejer uchun chegara so'ralmaydi", () => {
    renderWithProviders(<CreateUserForm />, { preloadedState: stateFor("manager") });
    expect(mocks.useTariffLimits).toHaveBeenLastCalledWith({ enabled: false });
  });
});
