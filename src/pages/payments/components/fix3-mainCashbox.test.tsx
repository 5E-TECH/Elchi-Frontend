import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import MainCashbox from "./mainCashbox";
import { renderWithProviders } from "../../../test/test-utils";

/**
 * FIX3 — Asosiy kassa:
 *  - FE-PAY-07: "Maosh to'lash" eski oqimda (har doim 400/403) yashirin edi; ega 2026-12-07 (Bepost oqimi,
 *    `POST finance/salaries/pay`) — superadmin, admin va menejerda ko'rinadi (oyna — SalaryPayDialog.test.tsx);
 *  - FE-PAY-13: "Marketga to'lov" ro'yxati status=active filtrisiz,
 *    bloklangan puli bor market belgi bilan.
 * FE-PAY-06 (smena ochish/yopish) endi ulangan — fix3b-mainCashbox.test.tsx.
 */

const page = vi.hoisted(() => ({ markets: undefined as unknown, marketParams: [] as unknown[] }));

const idleMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };
const emptyQuery = { data: undefined, isLoading: false, isFetching: false };

// qzjTMWPb: kunlik agregatlar bu testda emas — 403 holati: bloklar chizilmaydi, sahifa o'zgarmaydi.
vi.mock("../../../entities/payments/financeDaily", async (importOriginal) => {
  const forbidden = () => ({ isError: true, error: { response: { status: 403 } }, isLoading: false, refetch: vi.fn() });
  return {
    ...(await importOriginal<object>()),
    useFinanceHistoryDaily: forbidden,
    useFinancialBalanceDaily: forbidden,
  };
});

// Davr jamlari bu testda emas — server xatosi holati («—»), sahifa qolgan qismi o'zgarmaydi.
vi.mock("../../../entities/payments/financeHistorySummary", () => ({
  useFinanceHistorySummary: () => ({ data: undefined, isError: true, isLoading: false, refetch: vi.fn() }),
}));

vi.mock("../../../entities/user/api/userApi", () => ({
  useUser: () => ({
    useGetUser: () => emptyQuery,
    useGetUserById: () => emptyQuery,
    useGetManagers: () => emptyQuery,
    useGetCouriers: () => emptyQuery,
  }),
}));
vi.mock("../../../entities/markets", () => ({
  useMarkets: () => ({
    useGetMarkets: (params: unknown, enabled: boolean) => {
      if (enabled) page.marketParams.push(params);
      return { data: enabled ? page.markets : undefined, isLoading: false };
    },
  }),
}));
vi.mock("../../../entities/branch/api/useBranches", () => ({
  useBranches: () => ({ data: undefined, isLoading: false }),
}));
vi.mock("../../../entities/payments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../entities/payments")>()),
  useCashBox: () => ({
    cashboxSpand: idleMutation,
    cashboxFill: idleMutation,
    openShift: idleMutation,
    closeShift: idleMutation,
    useGetCurrentShift: () => ({ data: undefined, isLoading: false, isSuccess: false, isError: false, refetch: vi.fn() }),
    useGetCashBoxInfo: () => emptyQuery,
    useGetFinanceHistory: () => emptyQuery,
    useGetFinanceHistoryById: () => emptyQuery,
    useGetCashBoxMain: () => emptyQuery,
    useGetHqCourierReceivables: () => ({ data: undefined, isLoading: false }),
  }),
}));
vi.mock("../../../widgets/Sidebar/model/menuConfig", () => ({ getUserBranchType: () => null }));
vi.mock("./MainCashboxBalanceChart", () => ({ default: () => null }));

const superadmin = { role: { id: "1", role: "superadmin", region: null, name: "Admin" } } as never;
const manager = { role: { id: "198", role: "manager", region: null, name: "Menejer" } } as never;
const admin = { role: { id: "7", role: "admin", region: null, name: "Admin" } } as never;

const open = (preloadedState: never) =>
  renderWithProviders(<MainCashbox />, { route: "/payments/main-cashbox", preloadedState });

beforeEach(() => {
  page.markets = undefined;
  page.marketParams = [];
});

describe("MainCashbox — «Maosh to'lash» is now available (ega 2026-12-07)", () => {
  it.each([
    ["superadmin", superadmin],
    ["admin", admin],
    ["manager", manager],
  ])("%s: 'Maosh to'lash' action is visible; Excel stays", (_label, preloadedState) => {
    open(preloadedState as never);

    expect(screen.getByRole("button", { name: /Maosh to'lash/ })).toBeEnabled();
    expect(screen.getByText("Maosh to'lash")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Excel/ })).toBeInTheDocument();
    // Qolgan amallar joyida (P0 63HO6cBU: menejerda xarajat / to'ldirish yo'q — alohida testlar fix3b-mainCashbox'da).
    if (_label !== "manager") {
      expect(screen.getByRole("button", { name: /Kassadan xarajat/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Kassani to'ldirish/ })).toBeInTheDocument();
    } else {
      expect(screen.queryByRole("button", { name: /Kassadan xarajat/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Kassani to'ldirish/ })).not.toBeInTheDocument();
    }
  });
});

describe("MainCashbox — 'Marketga to'lov' list (FE-PAY-13)", () => {
  it("requests markets without status=active and keeps a blocked market that is still owed money", async () => {
    page.markets = {
      data: {
        items: [
          { id: "201", name: "Yandex", status: "active", cashbox: { balance: 1_000_000 } },
          { id: "202", name: "Kimdur", status: "inactive", cashbox: { balance: 300_000 } },
          { id: "203", name: "Eski market", status: "inactive", cashbox: { balance: 0 } },
        ],
      },
    };
    open(superadmin);

    await userEvent.setup().click(screen.getByRole("button", { name: /Marketga to'lov/ }));
    const dialog = await screen.findByRole("dialog", { name: "Berilishi kerak" });

    expect(page.marketParams.at(-1)).not.toHaveProperty("status");
    const rows = within(dialog).getAllByRole("option");
    expect(rows.map((row) => row.getAttribute("data-key"))).toEqual(["201", "202"]);
    // Bloklangan, lekin puli qolgan market — «Nofaol» belgisi bilan (v2 matni).
    expect(within(rows[1]).getByText("Nofaol")).toBeInTheDocument();
    expect(within(rows[0]).queryByText("Nofaol")).not.toBeInTheDocument();
  });
});
