import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import CashDetail, { normalizeType } from "./cashDetail";

type CashboxCall = { id: unknown; enabled: unknown; params: Record<string, unknown>; options?: unknown };

const cashboxState = vi.hoisted(() => ({
  response: undefined as unknown,
  calls: [] as CashboxCall[],
  /** Shu paramlar bilan so'rov yiqiladi (masalan tab/sana almashgach). */
  failWhen: undefined as ((params: Record<string, unknown>) => boolean) | undefined,
  /** Kassa so'rovi shu xato bilan yiqiladi (63HO6cBU: menejer market kassasi — 403 / 503). */
  error: undefined as unknown,
}));
/** Kassani qayta o'qish — sukut bo'yicha serverdagi (joriy) javobni qaytaradi. */
const cashboxRefetch = vi.hoisted(() => vi.fn(async () => ({ data: cashboxState.response })));
const marketsState = vi.hoisted(() => ({ data: undefined as unknown }));
/** GET /finance/history (filial sahifasi) — sukut bo'yicha bo'sh. */
const historyState = vi.hoisted(() => ({
  data: undefined as unknown,
  /** 2026-11-15: `useGetFinanceHistory` chaqiruvlari (params, enabled). */
  calls: [] as Array<{ params: unknown; enabled: unknown }>,
}));
const marketPayment = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const courierPayment = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const branchPayment = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
/**
 * CB-2: `GET finance/shift/current` (joriy foydalanuvchi kassasi). Sukut — ochiq smena (qulf yo'q);
 * `null` — smena yo'q (qulf), `"error"` — holat noma'lum (403 / tarmoq).
 */
const shiftState = vi.hoisted(() => ({
  shift: { id: "5", status: "open", opened_by: "1" } as Record<string, unknown> | null | "error",
  refetch: vi.fn(),
  balanceRequests: [] as boolean[],
  /** Qayta o'qishdan keyingi qayta chizish uchun (`setShift`) — mock `useSyncExternalStore` bilan obuna. */
  version: 0,
  listeners: new Set<() => void>(),
}));
/** Smena holatini «server» da o'zgartiradi va mock so'rov obunachilarini yangilaydi (refetch natijasi). */
const setShift = (value: typeof shiftState.shift) => {
  shiftState.shift = value;
  shiftState.version += 1;
  shiftState.listeners.forEach((listener) => listener());
};
const OPEN_SHIFT = { id: "5", status: "open", opened_by: "1" };
/** `useGetUserById` (ochgan xodim ismi) ga berilgan ID lar — CB-2 ekranlari so'ramasligi kerak. */
const userByIdCalls = vi.hoisted(() => [] as unknown[]);
const openShiftMutation = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const idleQuery = { data: undefined, isLoading: false, refetch: vi.fn() };

// qzjTMWPb: kunlik agregatlar bu testda emas — 403 holati: bloklar chizilmaydi, sahifa o'zgarmaydi.
// cards1111b — kassa kartalari (karta tanlovi): sukut — faqat Asosiy karta (maydon chizilmaydi). `cardPickerState.cards`
// to'ldirilsa — haqiqiy maydon (`CashboxCardSelectField`) chiziladi; `branch` — filial kassasi kartalari (`branchId`).
const cardPickerState = vi.hoisted(() => ({
  cards: [] as Array<{ id: string; name: string; balance: number; is_default: boolean; is_active: boolean; kind: null; last4: string | null; bank_name: null; holder_name: null }>,
  branchCards: [] as Array<{ id: string; name: string; balance: number; is_default: boolean; is_active: boolean; kind: null; last4: string | null; bank_name: null; holder_name: null }>,
  calls: [] as Array<{ enabled: boolean; branchId?: string | null }>,
}));
vi.mock("./cashboxCards/useCashboxCardPicker", () => ({
  useCashboxCardPicker: ({ enabled, branchId }: { enabled: boolean; branchId?: string | null }) => {
    cardPickerState.calls.push({ enabled, branchId });
    const cards = enabled ? (branchId ? cardPickerState.branchCards : cardPickerState.cards) : [];
    const defaultCard = cards.find((card) => card.is_default) ?? null;
    return {
      cards,
      defaultCard,
      available: cards.length > 1,
      loading: false,
      failed: false,
      retry: () => undefined,
      resolve: (id: string | null | undefined) => (id ? cards.find((card) => card.id === id) : undefined) ?? defaultCard,
      requestId: (id: string | null | undefined) => {
        const card = id ? cards.find((item) => item.id === id) : undefined;
        return card && !card.is_default ? card.id : undefined;
      },
      shortOf: (id: string | null | undefined, amount: number) => {
        const card = id ? cards.find((item) => item.id === id) : undefined;
        return card && !card.is_default && amount > 0 && amount > card.balance ? card : null;
      },
    };
  },
}));
const pickerCard = (id: string, name: string, balance: number, isDefault = false) => ({
  id,
  name,
  balance,
  is_default: isDefault,
  is_active: true,
  kind: null,
  last4: null,
  bank_name: null,
  holder_name: null,
});

vi.mock("../../../entities/payments/financeDaily", async (importOriginal) => {
  const forbidden = () => ({ isError: true, error: { response: { status: 403 } }, isLoading: false, refetch: vi.fn() });
  return {
    ...(await importOriginal<object>()),
    useFinanceHistoryDaily: forbidden,
    useFinancialBalanceDaily: forbidden,
  };
});

vi.mock("../../../entities/payments", async (importOriginal) => {
  const { useSyncExternalStore } = await vi.importActual<typeof import("react")>("react");
  return {
    ...(await importOriginal<typeof import("../../../entities/payments")>()),
    // Chek rasmi o'chiq — bu testlar formaning o'zi haqida (chek: QlLf33Ma-receipt.test.tsx).
    useReceiptSettings: () => ({
      data: {
        manual_expense: { photo_required: false, ai_enabled: false },
        hq_transfer: { photo_required: false, ai_enabled: false },
        updated_at: null,
        updated_by: null,
      },
      isLoading: false,
      refetch: vi.fn(),
    }),
    useUploadReceipt: () => ({ mutateAsync: vi.fn() }),
    useCashBox: () => ({
      useGetCurrentShift: () => {
        useSyncExternalStore(
          (listener) => {
            shiftState.listeners.add(listener);
            return () => void shiftState.listeners.delete(listener);
          },
          () => shiftState.version,
        );
        return shiftState.shift === "error"
          ? { isSuccess: false, isError: true, data: undefined, refetch: shiftState.refetch }
          : {
              isSuccess: true,
              isError: false,
              data: { data: { shift: shiftState.shift, required: true } },
              refetch: shiftState.refetch,
            };
      },
      openShift: openShiftMutation,
      // «Ochilish qoldig'i» — faqat oyna ochiq bo'lganda so'raladi.
      useGetCashBoxMain: (_params: unknown, enabled: boolean) => {
        shiftState.balanceRequests.push(enabled);
        return enabled
          ? { isSuccess: true, data: { data: { cashbox: { balance_cash: 1200000, balance_card: 300000 } } } }
          : { isSuccess: false, data: undefined };
      },
      useGetCashBoxById: (id: unknown, enabled: unknown, params: Record<string, unknown>, options?: unknown) => {
        cashboxState.calls.push({ id, enabled, params, options });
        if (cashboxState.error) {
          return { data: undefined, isLoading: false, isError: true, error: cashboxState.error, refetch: cashboxRefetch };
        }
        if (cashboxState.failWhen?.(params)) {
          return { data: undefined, isLoading: false, isError: true, error: new Error("boom"), refetch: cashboxRefetch };
        }
        return {
          data: cashboxState.response,
          isLoading: false,
          refetch: cashboxRefetch,
        };
      },
      useGetFinanceHistory: (params: unknown, enabled?: unknown) => {
        historyState.calls.push({ params, enabled });
        return { ...idleQuery, data: historyState.data };
      },
      useGetFinanceHistoryById: () => idleQuery,
      createPaymentCourier: courierPayment,
      createPaymentBranchToMain: branchPayment,
      createPaymentMarket: marketPayment,
    }),
  };
});
vi.mock("../../../entities/payments/financeCoverage", () => ({
  useFinanceCoverage: () => ({
    useGetManagerPayableToHq: () => idleQuery,
    useGetManagerSettlement: () => idleQuery,
  }),
}));
// GET /branches (menejersiz filiallar / HQ filial sahifasidagi server summasi). Sukut — javob yo'q; P0 63HO6cBU testlari
// filial qatorini (`cashbox_debt_enabled`) beradi.
const branchesState = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("../../../entities/branch/api/useBranches", () => ({
  useBranches: () => ({
    data: branchesState.data,
    isLoading: false,
    refetch: vi.fn(async () => ({ data: branchesState.data })),
  }),
}));

vi.mock("../../../entities/markets", () => ({
  useMarkets: () => ({ useGetMarkets: () => ({ data: marketsState.data, isLoading: false }) }),
}));
vi.mock("../../../entities/user/api/userApi", () => ({
  useUser: () => ({
    useGetUser: () => ({ data: undefined, isLoading: false }),
    useGetUserById: (id: unknown) => {
      userByIdCalls.push(id);
      return { data: undefined };
    },
    // Menejer kuryer kassasi summasi (T2VHX1Y7) — `GET /couriers`.
    useGetCouriers: () => ({ data: undefined, isLoading: false }),
  }),
}));

const superadmin = { role: { id: "1", role: "superadmin", region: null, name: "Admin" } } as never;
const manager = { role: { id: "198", role: "manager", region: null, name: "Menejer" } } as never;

/** uz-UZ guruhlash belgisi U+00A0 — Testing Library matnni oddiy bo'shliqqa normallaydi. */
// Dizayn v2: uz valyutasi "so'm" (payments.currency — ilgari "UZS" edi).
const money = (amount: number) => `${amount.toLocaleString("uz-UZ")} so'm`.replace(/\s+/g, " ");
const normalizeText = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
/**
 * Summa bitta element matni sifatida (dizayn v2 katta summasida raqam va «so'm» alohida qismlarda) —
 * shu summani to'liq ko'rsatgan eng ichki element.
 */
const moneyText = (amount: number) => (_content: string, element: Element | null) =>
  Boolean(element) &&
  normalizeText(element?.textContent) === money(amount) &&
  !Array.from(element?.children ?? []).some((child) => normalizeText(child.textContent) === money(amount));

/**
 * GET /finance/cashbox/user/:id?cashbox_type=couriers — superadmin/admin uchun
 * gateway (C3) `user`, `is_hq_courier`, `can_receive`, `receive_check_failed`,
 * `olinishi_kerak` qo'shadi. Tekshiruv xizmati ishlamasa: `receive_check_failed:
 * true`, `is_hq_courier`/`can_receive` = null, `olinishi_kerak = max(0, balance)`.
 */
const courierDetailResponse = (overrides: Record<string, unknown> = {}) => ({
  statusCode: 200,
  data: {
    cashbox: { id: "70", cashbox_type: "couriers", user_id: "263", balance: 250000 },
    history: [],
    user: {
      id: "263",
      name: "Ali Valiyev",
      phone_number: "+998901234567",
      role: "courier",
      status: "active",
    },
    is_hq_courier: true,
    can_receive: true,
    receive_check_failed: false,
    olinishi_kerak: 250000,
    counterparty: "HQ",
    ...overrides,
  },
});

/** finance-service: shu Idempotency-Key bilan pul avval o'tgan (takroriy so'rov). */
const idempotentReplayResponse = {
  data: {
    statusCode: 200,
    message: "To'lov allaqachon qabul qilingan (takroriy so'rov)",
    data: { idempotent: true },
  },
};
const paymentAccepted = { data: { statusCode: 200, message: "success", data: {} } };
/** Javob kelmay qolgan urinish (axios `timeoutErrorMessage`). */
const requestTimeout = () =>
  Object.assign(new Error("So'rov vaqti tugadi"), { code: "ECONNABORTED" });

const ALREADY_RECORDED = "Bu to'lov allaqachon yozilgan — kassa yangilandi, summani tekshiring";
const RECEIVE_SUCCESS = "Kuryerdan to'lov muvaffaqiyatli qabul qilindi";
const CHECK_FAILED = "Tekshiruv xizmati javob bermadi — to'lov yuborilsa server qayta tekshiradi";
const HQ_COURIER_HAS_BRANCH_SALES =
  "Kuryerda filialga tegishli topshirilmagan savdo bor — ularni filial menejeri qabul qiladi";
const BRANCH_COURIER = "Bu kuryer filialga tegishli — pulni filial menejeri qabul qiladi";

/** State'siz ochish = F5, ulashilgan havola yoki yangi tab. */
const openWithoutState = (route: string, preloadedState = superadmin) =>
  renderWithProviders(
    <Routes>
      <Route path="/payments/cash-detail/:id" element={<CashDetail />} />
    </Routes>,
    { route, preloadedState },
  );

const lastCashboxParams = () => cashboxState.calls.at(-1)?.params;

/** KRN902pg: URL'dagi so'rov qatori (filtrlar `useSearchParams` orqali yoziladi). */
const SearchProbe = () => <span data-testid="search">{useLocation().search}</span>;

const setAmount = (amount: string) =>
  fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: amount } });

/** Dizayn v2: tugma matnida summa bor («100 000 so'm qabul qilish»), summa yo'q bo'lsa «Qabul qilish». */
const RECEIVE_BUTTON = /qabul qilish$/i;
const CONFIRM_TITLE = "To'lovni tasdiqlang";
const findConfirm = () => screen.findByRole("alertdialog", { name: CONFIRM_TITLE });

/**
 * Yuborish: forma tugmasi → (5hBeDuyn) tasdiq oynasi ochilsa, undagi «Tasdiqlash».
 * Oyna ochilmasa (forma xatosi / bloklangan) — hech narsa bosilmaydi.
 */
const submitCourierPayment = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
  const dialog = await findConfirm().catch(() => null);
  if (dialog) {
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  }
};

const chooseMethod = (method: string) =>
  userEvent.setup().click(screen.getByRole("radio", { name: method }));

const chooseMarket = async (market: string) => {
  const user = userEvent.setup();
  // v2 `Select`: maydon — «Market *» yorlig'i bilan nomlangan combobox.
  await user.click(screen.getByRole("combobox", { name: "Market" }));
  await user.click(screen.getByRole("option", { name: market }));
};

const fillCourierPayment = async (amount: string, method = "Naqd") => {
  setAmount(amount);
  await chooseMethod(method);
  await submitCourierPayment();
};

/**
 * Menejerning kuryerdan qabuli (P0 63HO6cBU, ega 2026-11-17): filial kassasi bitta jami — «To'lov turi» yo'q, faqat
 * summa.
 */
const fillManagerCourierPayment = async (amount: string) => {
  setAmount(amount);
  await submitCourierPayment();
};

const courierPaymentCalls = () =>
  courierPayment.mutateAsync.mock.calls.map(
    ([arg]) => arg as { data: Record<string, unknown>; idempotencyKey: string },
  );

describe("normalizeType", () => {
  it("recognises a branch cashbox", () => {
    expect(normalizeType("branch")).toBe("branch");
    expect(normalizeType("main")).toBe("branch");
    expect(normalizeType(undefined, "branch")).toBe("branch");
  });

  it("recognises courier and market cashboxes", () => {
    expect(normalizeType("couriers")).toBe("courier");
    expect(normalizeType("markets")).toBe("market");
  });

  it("returns null (not market) when the type cannot be determined", () => {
    expect(normalizeType(undefined)).toBeNull();
    expect(normalizeType("something-else")).toBeNull();
  });
});

describe("CashDetail without router state (F5 / shared link)", () => {
  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
    marketPayment.mutateAsync.mockReset();
    courierPayment.mutateAsync.mockReset();
  });

  it("opens a branch cashbox as the branch → HQ form, never as a market payment", () => {
    // Jonli #13 — Andijon filiali: GET /finance/cashbox/user/13 → cashbox_type "branch".
    cashboxState.response = { data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 0 } } };
    openWithoutState("/payments/cash-detail/13");

    expect(screen.queryByRole("heading", { name: "Marketga to'lov" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "To'lash" })).not.toBeInTheDocument();
    expect(screen.queryByText("Market kassasi")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Filialdan qabul qilish" })).toBeInTheDocument();
    expect(screen.getByText("Pul filial kassasidan asosiy kassaga tushadi")).toBeInTheDocument();
  });

  it("⭐ Dilshod 2026-12-03: HQ filial tarixi — faqat filial kassasi; asosiy kassa jufti (`source_branch_id`, «yashil» +X) so'ralmaydi", () => {
    historyState.calls = [];
    openWithoutState("/payments/cash-detail/11?type=branch");

    const enabledParams = historyState.calls.filter((call) => call.enabled !== false).map((call) => call.params);
    expect(enabledParams).toContainEqual(expect.objectContaining({ user_id: "11", cashbox_type: "branch" }));
    expect(enabledParams).not.toContainEqual(expect.objectContaining({ cashbox_type: "main" }));
    expect(historyState.calls.some((call) => Object.hasOwn(call.params as object, "source_branch_id"))).toBe(false);
    // 2026-11-15: id'si filialnikiga teng market to'lovi aralashmasin — `source_user_id` bilan so'ralmaydi.
    expect(historyState.calls.some((call) => Object.hasOwn(call.params as object, "source_user_id"))).toBe(false);
  });

  it("keeps the type from the URL (?type=branch) even before the cashbox loads", () => {
    openWithoutState("/payments/cash-detail/13?type=branch");

    expect(screen.queryByRole("heading", { name: "Marketga to'lov" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "To'lash" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Filialdan qabul qilish" })).toBeInTheDocument();
  });

  it("shows no payment form at all when the type cannot be determined", () => {
    cashboxState.response = { data: { cashbox: { id: "99", user_id: "13" } } };
    openWithoutState("/payments/cash-detail/13");

    expect(screen.getByRole("alert")).toHaveTextContent("Kassa turi aniqlanmadi");
    expect(screen.queryByRole("heading", { name: "Marketga to'lov" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "To'lash" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: RECEIVE_BUTTON })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Naqd" })).not.toBeInTheDocument();
  });

  it("still opens a real market cashbox as a market payment", () => {
    cashboxState.response = { data: { cashbox: { id: "40", cashbox_type: "markets", user_id: "3", balance: 0 } } };
    openWithoutState("/payments/cash-detail/3");

    expect(screen.getByRole("heading", { name: "Marketga to'lov" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "To'lash" })).toBeInTheDocument();
  });
});

describe("CashDetail — courier cashbox (HQ courier → Asosiy kassa)", () => {
  const scrollIntoView = Element.prototype.scrollIntoView;

  beforeAll(() => {
    // FilterSelect ochilganda variantni ko'rinishga aylantiradi — jsdom'da yo'q.
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterAll(() => {
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
    marketsState.data = undefined;
    courierPayment.mutateAsync.mockReset();
  });

  it("requests the courier cashbox (cashbox_type=couriers) for a superadmin opening ?type=courier without state", () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    expect(cashboxState.calls.at(-1)?.id).toBe("263");
    expect(lastCashboxParams()).toEqual(
      expect.objectContaining({ cashbox_type: "couriers", with_history: true }),
    );
  });

  it("shows the courier name from data.user and 'Qabul qilinishi kerak' (not 'Foydalanuvchi' / 'Umumiy balans 0')", () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    expect(screen.getAllByText("Ali Valiyev").length).toBeGreaterThan(0);
    expect(screen.queryByText("Foydalanuvchi")).not.toBeInTheDocument();
    expect(screen.getAllByText("Qabul qilinishi kerak").length).toBeGreaterThan(0);
    expect(screen.queryByText("Umumiy balans")).not.toBeInTheDocument();
    expect(screen.getAllByText(moneyText(250000)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Qabul qilish" })).toBeInTheDocument();
    // Hammasi joyida — hech qanday ogohlantirish yo'q.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to the phone number when the courier has no name", () => {
    cashboxState.response = courierDetailResponse({
      user: { id: "263", name: "", phone_number: "+998901234567", role: "courier" },
    });
    openWithoutState("/payments/cash-detail/263?type=courier");

    expect(screen.getAllByText("+998901234567").length).toBeGreaterThan(0);
    expect(screen.queryByText("Foydalanuvchi")).not.toBeInTheDocument();
  });

  describe("receive state alerts (C3)", () => {
    it("branch courier (is_hq_courier=false, can_receive=false): branch alert, no form", () => {
      cashboxState.response = courierDetailResponse({
        is_hq_courier: false,
        can_receive: false,
        olinishi_kerak: 0,
      });
      openWithoutState("/payments/cash-detail/209?type=courier");

      expect(screen.getByRole("alert")).toHaveTextContent(BRANCH_COURIER);
      expect(screen.queryByText(HQ_COURIER_HAS_BRANCH_SALES)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: RECEIVE_BUTTON })).not.toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Naqd" })).not.toBeInTheDocument();
    });

    it("HQ courier with branch-linked unsettled sales (is_hq_courier=true, can_receive=false): its own alert, no form", () => {
      cashboxState.response = courierDetailResponse({
        is_hq_courier: true,
        can_receive: false,
        olinishi_kerak: 0,
      });
      openWithoutState("/payments/cash-detail/263?type=courier");

      expect(screen.getByRole("alert")).toHaveTextContent(HQ_COURIER_HAS_BRANCH_SALES);
      // "Filial kuryeri" deb noto'g'ri aytilmaydi — u HQ kuryeri.
      expect(screen.queryByText(BRANCH_COURIER)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: RECEIVE_BUTTON })).not.toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Naqd" })).not.toBeInTheDocument();
    });

    it("check service outage (receive_check_failed=true, flags null): keeps the form with a warning and still sends", async () => {
      courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
      cashboxState.response = courierDetailResponse({
        receive_check_failed: true,
        is_hq_courier: null,
        can_receive: null,
        olinishi_kerak: 250000,
      });
      openWithoutState("/payments/cash-detail/263?type=courier");

      expect(screen.getByRole("alert")).toHaveTextContent(CHECK_FAILED);
      expect(screen.queryByText(BRANCH_COURIER)).not.toBeInTheDocument();
      expect(screen.queryByText(HQ_COURIER_HAS_BRANCH_SALES)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Qabul qilish" })).toBeEnabled();

      // Server (C4) qayta tekshiradi — forma so'rovni yuboradi.
      await fillCourierPayment("100000");
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
      expect(courierPaymentCalls()[0].data).toEqual(
        expect.objectContaining({ courier_id: "263", amount: 100000 }),
      );
    });
  });

  describe("over-balance guard", () => {
    it("SA/ADMIN with a server limit (olinishi_kerak): blocks a larger amount without sending a request", async () => {
      cashboxState.response = courierDetailResponse();
      openWithoutState("/payments/cash-detail/263?type=courier");

      await fillCourierPayment("300000");

      expect(
        await screen.findByText(
          `Summa ko'rsatilgan balansdan (${money(250000).replace(" so'm", "")} so'm) oshmasligi kerak`,
        ),
      ).toBeInTheDocument();
      expect(courierPayment.mutateAsync).not.toHaveBeenCalled();
    });

    it("SA/ADMIN without a server limit (no olinishi_kerak): no client-side cap — the backend caps", async () => {
      courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
      cashboxState.response = courierDetailResponse({ olinishi_kerak: undefined });
      openWithoutState("/payments/cash-detail/263?type=courier");

      await fillCourierPayment("300000");

      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
      expect(courierPaymentCalls()[0].data).toEqual(expect.objectContaining({ amount: 300000 }));
      expect(screen.queryByText(/oshmasligi kerak/)).not.toBeInTheDocument();
    });

    it("manager: no client-side cap above the displayed amount (previous behaviour, backend caps)", async () => {
      courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
      cashboxState.response = {
        statusCode: 200,
        data: {
          cashbox: { id: "60", cashbox_type: "couriers", user_id: "209", balance: 70000 },
          history: [],
          user: { id: "209", name: "Filial kuryeri", role: "courier" },
        },
      };
      openWithoutState("/payments/cash-detail/209?type=courier", manager);

      await fillManagerCourierPayment("90000");

      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
      expect(courierPaymentCalls()[0].data).toEqual(
        expect.objectContaining({ courier_id: "209", amount: 90000 }),
      );
      // P0 63HO6cBU: usul va karta yuborilmaydi — server naqd yozadi.
      expect(courierPaymentCalls()[0].data).not.toHaveProperty("payment_method");
      expect(courierPaymentCalls()[0].data).not.toHaveProperty("card_id");
      expect(screen.queryByText(/oshmasligi kerak/)).not.toBeInTheDocument();
    });
  });

  describe("Idempotency-Key bound to the payment fingerprint", () => {
    // Javobsiz to'lov kalitlari sessionStorage'da — testlar bir-biriga ta'sir qilmasin.
    beforeEach(() => sessionStorage.clear());

    it("keeps the key for an identical retry after a failure and renews it after success", async () => {
      courierPayment.mutateAsync
        .mockRejectedValueOnce(requestTimeout())
        .mockResolvedValue(paymentAccepted);
      cashboxState.response = courierDetailResponse();
      openWithoutState("/payments/cash-detail/263?type=courier");

      // 1) javob kelmadi (xato) → 2) aynan o'sha to'lovni qayta yuborish → muvaffaqiyat.
      await fillCourierPayment("100000");
      expect(await screen.findByText("So'rov vaqti tugadi")).toBeInTheDocument();
      await submitCourierPayment();
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(2));
      expect(await screen.findByText(RECEIVE_SUCCESS)).toBeInTheDocument();
      // Muvaffaqiyatdan keyin forma tozalanadi — kalit ham shu paytda yangilangan.
      await waitFor(() => expect(screen.getByPlaceholderText("0")).toHaveValue(""));
      // 3) keyingi (yangi) to'lov — summa avvalgisi bilan bir xil bo'lsa ham.
      await fillCourierPayment("100000");
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(3));

      const [first, retry, next] = courierPaymentCalls();
      expect(first).toEqual({
        data: expect.objectContaining({ courier_id: "263", amount: 100000, payment_method: "cash" }),
        idempotencyKey: expect.any(String),
      });
      expect(first.idempotencyKey).not.toBe("");
      expect(retry.idempotencyKey).toBe(first.idempotencyKey);
      expect(next.data).toEqual(expect.objectContaining({ courier_id: "263", amount: 100000 }));
      expect(next.idempotencyKey).not.toBe(first.idempotencyKey);
    });

    it("rotates the key when the amount or the payment method changes after a failure", async () => {
      courierPayment.mutateAsync.mockRejectedValue(requestTimeout());
      cashboxState.response = courierDetailResponse();
      openWithoutState("/payments/cash-detail/263?type=courier");

      await fillCourierPayment("100000"); // 1) 100 000 naqd
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
      setAmount("120000"); // 2) summa o'zgardi — boshqa to'lov
      await submitCourierPayment();
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(2));
      await submitCourierPayment(); // 3) 2-to'lovning aynan o'zi — qayta urinish
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(3));
      await chooseMethod("O'tkazma"); // 4) usul o'zgardi — boshqa to'lov
      await submitCourierPayment();
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(4));

      const [first, changedAmount, retry, changedMethod] = courierPaymentCalls();
      expect(changedAmount.data).toEqual(expect.objectContaining({ amount: 120000, payment_method: "cash" }));
      expect(changedAmount.idempotencyKey).not.toBe(first.idempotencyKey);
      expect(retry.idempotencyKey).toBe(changedAmount.idempotencyKey);
      expect(changedMethod.data).toEqual(expect.objectContaining({ amount: 120000, payment_method: "click" }));
      expect(changedMethod.idempotencyKey).not.toBe(retry.idempotencyKey);
      expect(changedMethod.idempotencyKey).not.toBe(first.idempotencyKey);
    });

    it("rotates the key when the market changes (click_to_market)", async () => {
      courierPayment.mutateAsync.mockRejectedValue(requestTimeout());
      marketsState.data = {
        data: {
          items: [
            { id: "3", name: "Yandex" },
            { id: "4", name: "Kimdur" },
          ],
        },
      };
      cashboxState.response = courierDetailResponse();
      openWithoutState("/payments/cash-detail/263?type=courier");

      setAmount("100000");
      await chooseMethod("Marketga o'tkazma");
      await chooseMarket("Yandex");
      await submitCourierPayment();
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
      await chooseMarket("Kimdur");
      await submitCourierPayment();
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(2));
      await submitCourierPayment();
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(3));

      const [yandex, kimdur, kimdurRetry] = courierPaymentCalls();
      expect(yandex.data).toEqual(
        expect.objectContaining({ payment_method: "click_to_market", market_id: "3" }),
      );
      expect(kimdur.data).toEqual(expect.objectContaining({ market_id: "4" }));
      expect(kimdur.idempotencyKey).not.toBe(yandex.idempotencyKey);
      expect(kimdurRetry.idempotencyKey).toBe(kimdur.idempotencyKey);
    });

    it("duplicate (idempotent) response: warning instead of success, cashbox refetched, amount not subtracted", async () => {
      courierPayment.mutateAsync.mockResolvedValueOnce(idempotentReplayResponse);
      cashboxState.response = courierDetailResponse();
      openWithoutState("/payments/cash-detail/263?type=courier");

      await fillCourierPayment("100000");

      expect(await screen.findByText(ALREADY_RECORDED)).toBeInTheDocument();
      expect(screen.queryByText(RECEIVE_SUCCESS)).not.toBeInTheDocument();
      await waitFor(() => expect(cashboxRefetch).toHaveBeenCalled());
      // Mahalliy 250 000 − 100 000 = 150 000 hisoblanmaydi — summa serverdan.
      expect(screen.getAllByText(moneyText(250000)).length).toBeGreaterThan(0);
      expect(screen.queryAllByText(moneyText(150000))).toHaveLength(0);
      // Forma tozalangan — bir bosishda ikkinchi to'lov ketib qolmaydi.
      expect(screen.getByPlaceholderText("0")).toHaveValue("");

      // Keyingi to'lov (garchi bir xil bo'lsa ham) — yangi mantiqiy to'lov, yangi kalit.
      courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
      await fillCourierPayment("100000");
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(2));

      const [duplicate, next] = courierPaymentCalls();
      expect(next.idempotencyKey).not.toBe(duplicate.idempotencyKey);
      expect(await screen.findByText(RECEIVE_SUCCESS)).toBeInTheDocument();
    });

    it("⭐ A javobsiz → B xato → A qayta: A o'z kalitini qayta ishlatadi (pul ikki marta o'tmaydi)", async () => {
      courierPayment.mutateAsync.mockRejectedValue(requestTimeout());
      cashboxState.response = courierDetailResponse();
      openWithoutState("/payments/cash-detail/263?type=courier");

      await fillCourierPayment("100000"); // A
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
      setAmount("50000"); // B — boshqa to'lov
      await submitCourierPayment();
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(2));
      setAmount("100000"); // A yana
      await submitCourierPayment();
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(3));

      const [a, b, aAgain] = courierPaymentCalls();
      expect(b.idempotencyKey).not.toBe(a.idempotencyKey);
      expect(aAgain.idempotencyKey).toBe(a.idempotencyKey);
    });

    it("sahifa qayta ochilganda (F5 / orqaga) javobsiz to'lovning kaliti saqlanadi", async () => {
      courierPayment.mutateAsync.mockRejectedValue(requestTimeout());
      cashboxState.response = courierDetailResponse();
      const first = openWithoutState("/payments/cash-detail/263?type=courier");

      await fillCourierPayment("100000");
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
      first.unmount();

      openWithoutState("/payments/cash-detail/263?type=courier");
      await fillCourierPayment("100000");
      await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(2));

      const [beforeRemount, afterRemount] = courierPaymentCalls();
      expect(afterRemount.idempotencyKey).toBe(beforeRemount.idempotencyKey);
    });

    it("menejer (router state summasi): takroriy javobdan keyin ekrandagi summa ham kamayadi", async () => {
      courierPayment.mutateAsync.mockResolvedValueOnce(idempotentReplayResponse);
      cashboxState.response = {
        statusCode: 200,
        data: {
          cashbox: { id: "60", cashbox_type: "couriers", user_id: "209", balance: 250000 },
          history: [],
          user: { id: "209", name: "Filial kuryeri", role: "courier" },
        },
      };
      renderWithProviders(
        <Routes>
          <Route path="/payments/cash-detail/:id" element={<CashDetail />} />
        </Routes>,
        {
          route: {
            pathname: "/payments/cash-detail/209",
            search: "?type=courier",
            state: { type: "courier", entity: { id: "209", name: "Filial kuryeri", amount: 250000 } },
          },
          preloadedState: manager,
        },
      );
      expect(screen.getAllByText(moneyText(250000)).length).toBeGreaterThan(0);

      await fillManagerCourierPayment("100000");

      expect(await screen.findByText(ALREADY_RECORDED)).toBeInTheDocument();
      await waitFor(() => expect(screen.getAllByText(moneyText(150000)).length).toBeGreaterThan(0));
    });
  });

  it("manager: still requests cashbox_type=couriers and gets the receive form (no can_receive for managers)", () => {
    cashboxState.response = {
      statusCode: 200,
      data: {
        cashbox: { id: "60", cashbox_type: "couriers", user_id: "209", balance: 70000 },
        history: [],
        user: { id: "209", name: "Filial kuryeri", role: "courier" },
      },
    };
    openWithoutState("/payments/cash-detail/209?type=courier", manager);

    expect(lastCashboxParams()).toEqual(expect.objectContaining({ cashbox_type: "couriers" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getAllByText("Filial kuryeri").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Qabul qilish" })).toBeInTheDocument();
  });
});

/**
 * 5hBeDuyn — pul yuborishdan OLDIN tasdiq oynasi; javobsiz (504) holatda
 * kuryer oyog'i ham "natija noma'lum" deb ogohlantiradi (market/filial kabi).
 */
describe("CashDetail — kuryerdan qabul: tasdiq va noma'lum natija (5hBeDuyn)", () => {
  const OUTCOME_UNKNOWN =
    "Server javob bermadi — to'lov o'tgan bo'lishi mumkin. Kassa yangilandi, summani tekshiring: aynan shu to'lovni qayta yuborsangiz, u ikki marta yozilmaydi";

  beforeEach(() => {
    courierPayment.mutateAsync.mockReset();
    cashboxRefetch.mockClear();
  });

  it("⭐ tasdiq oynasi summa, amal, kuryer va to'lov turini ko'rsatadi; \"Bekor qilish\" — so'rov KETMAYDI", async () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();

    setAmount("150000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));

    // Oyna: summa, to'lov turi badge'i va qayerdan → qayerga (kuryer kassasi → asosiy kassa).
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent(/150\D?000\s*so'm/);
    expect(within(dialog).getByText("Naqd")).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/Qayerdan\s*Kuryer kassasi\s*Ali Valiyev/);
    expect(dialog).toHaveTextContent(/Qayerga\s*Asosiy kassa/);
    expect(within(dialog).getByRole("button", { name: "Tasdiqlash" })).toBeInTheDocument();
    expect(courierPayment.mutateAsync).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(courierPayment.mutateAsync).not.toHaveBeenCalled();
    // Forma joyida qoladi — operator summani tuzatishi mumkin.
    expect(screen.getByPlaceholderText("0")).not.toHaveValue("");
  });

  it("⭐ tasdiqlangandagina POST ketadi", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    await fillCourierPayment("150000");

    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(RECEIVE_SUCCESS)).toBeInTheDocument();
  });

  it("⭐ 504 / javob kelmadi — xato + \"natija noma'lum, qayta yubormang\" ogohlantirishi, kassa qayta o'qiladi", async () => {
    courierPayment.mutateAsync.mockRejectedValue(requestTimeout());
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    await fillCourierPayment("150000");

    expect(await screen.findByText(OUTCOME_UNKNOWN)).toBeInTheDocument();
    await waitFor(() => expect(cashboxRefetch).toHaveBeenCalled());
  });
});

/**
 * Dizayn v2 (maket `*-payments-cash-detail-*`): sarlavha, «Hisob-kitob holati», tasdiq oynasi mazmuni,
 * ikki marta yuborishdan himoya, «Marketga o'tkazma», operatsiyalar ro'yxati va «Balans harakati».
 */
describe("CashDetail — dizayn v2", () => {
  const scrollIntoView = Element.prototype.scrollIntoView;
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterAll(() => {
    Element.prototype.scrollIntoView = scrollIntoView;
  });
  beforeEach(() => {
    sessionStorage.clear();
    courierPayment.mutateAsync.mockReset();
    courierPayment.isPending = false;
  });
  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
    cashboxState.failWhen = undefined;
    marketsState.data = undefined;
    historyState.data = undefined;
    courierPayment.isPending = false;
  });

  const twoRowHistory = [
    {
      id: "2",
      cashbox_id: "70",
      source_type: "courier_payment",
      operation_type: "expense",
      amount: 100000,
      balance_after: 150000,
      payment_method: "cash",
      createdAt: "2026-10-16T10:00:00.000Z",
    },
    {
      id: "1",
      cashbox_id: "70",
      source_type: "sell",
      source_id: "10236",
      operation_type: "income",
      amount: 250000,
      balance_after: 250000,
      payment_method: "cash",
      createdAt: "2026-10-14T10:00:00.000Z",
    },
  ];

  it("«To'lov o'tkazmalari»: qatorlar ketma-ket emas — «Davr boshida»/«Hozir» va grafik yo'q, Kirim/Chiqim qoladi", async () => {
    cashboxState.response = courierDetailResponse({ history: twoRowHistory });
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();

    const movement = screen.getByRole("region", { name: "Balans harakati" });
    expect(movement).toHaveTextContent(/Davr boshida/);
    expect(within(movement).getByRole("radio", { name: "Grafik" })).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "To'lov o'tkazmalari" }));
    const filtered = screen.getByRole("region", { name: "Balans harakati" });
    expect(filtered).not.toHaveTextContent(/Davr boshida|Hozir/);
    expect(within(filtered).queryByRole("radio", { name: "Grafik" })).not.toBeInTheDocument();
    expect(filtered).toHaveTextContent(/Kirim\s*\+250\D000 so'm/);
    expect(filtered).toHaveTextContent(/Chiqim\s*−100\D000 so'm/);
  });

  it("tab almashgach kassa so'rovi yiqilsa — eski tarix ko'rsatilmaydi, ro'yxat o'rnida xato + «Qayta urinish»", async () => {
    cashboxState.response = courierDetailResponse({ history: twoRowHistory });
    cashboxState.failWhen = (params) => Boolean(params.sourceTypes);
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();
    expect(screen.getByRole("button", { name: /^Sotuv · №10236/ })).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "To'lov o'tkazmalari" }));
    expect(screen.queryByRole("button", { name: /^Sotuv · №10236/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Balans harakati" })).not.toBeInTheDocument();
    // Sahifa (kassa, forma) saqlangan javob bilan qoladi.
    expect(screen.getByRole("heading", { name: "Kuryerdan qabul qilish" })).toBeInTheDocument();
    cashboxRefetch.mockClear();
    await user.click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(cashboxRefetch).toHaveBeenCalled();
  });

  it("sarlavha: ism, «Kuryer kassasi» badge'i, «HQ kuryeri · telefon»; karta «Qarshi tomon: Asosiy kassa»", () => {
    cashboxState.response = courierDetailResponse({
      cashbox: { id: "70", cashbox_type: "couriers", user_id: "263", balance: 250000, balance_cash: 100000, balance_card: 150000 },
    });
    openWithoutState("/payments/cash-detail/263?type=courier");

    expect(screen.getByRole("heading", { level: 1, name: "Ali Valiyev" })).toBeInTheDocument();
    expect(screen.getByText("Kuryer kassasi")).toBeInTheDocument();
    expect(screen.getByText("Bosh ofis kuryeri · +998 90 123 45 67")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Hisob-kitob holati" })).toBeInTheDocument();
    expect(screen.getByText("Qarshi tomon: Asosiy kassa")).toBeInTheDocument();
    // Kassadagi summa: naqd / o'tkazma bo'linmasi.
    expect(screen.getByRole("img", { name: /naqd 100\D000 so'm \(40%\), o'tkazma 150\D000 so'm \(60%\)/ })).toBeInTheDocument();
    // Qarama-qarshi qator: «Berilishi kerak 0 so'm».
    expect(screen.getByText("Berilishi kerak")).toBeInTheDocument();
    // Summa ko'rsatmasi — server chegarasi bilan.
    expect(screen.getByText(/^Ko'pi bilan 250\D000 so'm — qabul qilinishi kerak bo'lgan summa$/)).toBeInTheDocument();
    // Excel — superadmin/admin.
    expect(screen.getByRole("button", { name: "Excelga yuklash" })).toBeInTheDocument();
  });

  it("«Summalarni yashirish»: summalar «••••••» bo'ladi, qayta bosilsa qaytadi", async () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();
    const toggle = screen.getByRole("button", { name: "Summalarni yashirish" });

    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryAllByText(moneyText(250000))).toHaveLength(0);
    expect(screen.getAllByText(/••••••/).length).toBeGreaterThan(0);

    await user.click(toggle);
    expect(screen.getAllByText(moneyText(250000)).length).toBeGreaterThan(0);
  });

  it("tugma matnida kiritilgan summa: «Qabul qilish» → «150 000 so'm qabul qilish»", () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    expect(screen.getByRole("button", { name: "Qabul qilish" })).toBeInTheDocument();
    setAmount("150000");
    expect(screen.getByRole("button", { name: /^150\D000 so'm qabul qilish$/ })).toBeInTheDocument();
  });

  it("⭐ tasdiq oynasi ochiq paytida forma qayta yuborilsa ikkinchi oyna ochilmaydi; tasdiqdan keyin bitta POST", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();

    setAmount("100000");
    await chooseMethod("Naqd");
    const submitButton = screen.getByRole("button", { name: RECEIVE_BUTTON });
    await user.click(submitButton);
    const dialog = await findConfirm();
    // Ikkinchi yuborish (Enter / ikki marta bosish) — qulf: yangi oyna yo'q.
    fireEvent.submit(submitButton.closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getAllByRole("alertdialog")).toHaveLength(1));

    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));
    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    // Navbatda ikkinchi tasdiq qolmagan: oyna qayta ochilmaydi, ikkinchi POST yo'q.
    await expect(findConfirm()).rejects.toThrow();
    expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("⭐ to'lov ketayotganda (isPending) tugma «Yuklanmoqda…» va bosilmaydi — tasdiq ochilmaydi", async () => {
    courierPayment.isPending = true;
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();

    setAmount("100000");
    await chooseMethod("Naqd");
    const busy = screen.getByRole("button", { name: "Yuklanmoqda…" });
    expect(busy).toHaveAttribute("aria-busy", "true");
    await user.click(busy);

    await expect(findConfirm()).rejects.toThrow();
    expect(courierPayment.mutateAsync).not.toHaveBeenCalled();
  });

  it("tasdiq oynasi izohni ko'rsatadi; payload'dagi izoh — kesilgan, maydonlar o'zgarmagan", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();

    setAmount("100000");
    await chooseMethod("O'tkazma");
    fireEvent.change(screen.getByPlaceholderText("Izoh..."), { target: { value: "  Kunlik topshiriq  " } });
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent(/Izoh\s*Kunlik topshiriq/);
    expect(within(dialog).getByText("O'tkazma")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));
    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(courierPaymentCalls()[0].data).toEqual({
      courier_id: "263",
      amount: 100000,
      payment_method: "click",
      market_id: null,
      payment_date: expect.any(String),
      comment: "Kunlik topshiriq",
    });
  });

  it("«Marketga o'tkazma»: market tanlanmaguncha tugma faol emas (izoh bilan); tasdiqda market nomi", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    marketsState.data = { data: { items: [{ id: "3", name: "Yandex" }] } };
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();

    setAmount("100000");
    await chooseMethod("Marketga o'tkazma");
    expect(screen.getByText("Market tanlanmaguncha qabul qilish tugmasi faol emas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: RECEIVE_BUTTON })).toBeDisabled();

    await chooseMarket("Yandex");
    expect(screen.queryByText("Market tanlanmaguncha qabul qilish tugmasi faol emas")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent(/Market\s*Yandex/);
    expect(within(dialog).getByText("Marketga o'tkazma")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(courierPayment.mutateAsync).not.toHaveBeenCalled();
  });

  it("operatsiyalar ro'yxati va «Balans harakati»: sarlavha, qarshi qator, izoh, ishorali summa; davr boshi → hozir", async () => {
    cashboxState.response = courierDetailResponse({
      cashbox: { id: "70", cashbox_type: "couriers", user_id: "263", balance: 0 },
      olinishi_kerak: 0,
      history: [
        {
          id: "3",
          cashbox_id: "70",
          source_type: "courier_payment",
          operation_type: "expense",
          amount: 300000,
          balance_after: 0,
          payment_method: "cash",
          comment: "Kunlik topshiriq",
          created_by_user: { id: "1", name: "Shodiyor Ergashev" },
          createdAt: "2026-10-16T10:00:00.000Z",
        },
        {
          id: "2",
          cashbox_id: "70",
          source_type: "sell",
          source_id: "10237",
          operation_type: "income",
          amount: 200000,
          balance_after: 300000,
          payment_method: "click",
          created_by_user: { id: "263", name: "Ali Valiyev" },
          createdAt: "2026-10-15T10:00:00.000Z",
        },
        {
          id: "1",
          cashbox_id: "70",
          source_type: "sell",
          source_id: "10236",
          operation_type: "income",
          amount: 100000,
          balance_after: 100000,
          payment_method: "cash",
          created_by_user: { id: "263", name: "Ali Valiyev" },
          createdAt: "2026-10-14T10:00:00.000Z",
        },
      ],
    });
    openWithoutState("/payments/cash-detail/263?type=courier");

    // Ro'yxat (maket qatori): «Sotuv · №10237», «Ali Valiyev · O'tkazma», +200 000 so'm.
    const sale = screen.getByRole("button", { name: /^Sotuv · №10237, Kirim \+200\D000 so'm/ });
    expect(within(sale).getByText("Ali Valiyev · O'tkazma")).toBeInTheDocument();
    const handover = screen.getByRole("button", { name: /^Kuryer to'lovi, Chiqim −300\D000 so'm/ });
    expect(within(handover).getByText("Shodiyor Ergashev · Naqd")).toBeInTheDocument();
    expect(within(handover).getByText("Kunlik topshiriq")).toBeInTheDocument();

    // «Balans harakati»: davr boshida = eng eski qoldiq − uning summasi (100 000 − 100 000).
    const movement = screen.getByRole("region", { name: "Balans harakati" });
    expect(movement).toHaveTextContent(/Davr boshida\s*0 so'm/);
    expect(movement).toHaveTextContent(/Kirim\s*\+300\D000 so'm/);
    expect(movement).toHaveTextContent(/Chiqim\s*−300\D000 so'm/);
    expect(movement).toHaveTextContent(/Hozir\s*0 so'm/);

    // «Jadval» ko'rinishi — qoldiqlar.
    await userEvent.setup().click(within(movement).getByRole("radio", { name: "Jadval" }));
    expect(within(movement).getAllByText(moneyText(300000)).length).toBeGreaterThan(0);

    // Qator bosilsa — tafsilot oynasi.
    await userEvent.setup().click(handover);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  // Dilshod, 2026-11-14: HQ (superadmin/admin) menejerdan pul qabul qilganda filialning o'z kassasidagi pul kerak emas —
  // «Hisob-kitob holati» da faqat «Qabul qilinishi kerak». Forma va uning izohi o'zgarmaydi.
  it.each([
    ["superadmin", superadmin],
    ["admin", { role: { id: "2", role: "admin", region: null, name: "Admin" } } as never],
  ])("%s filial kassasi: faqat «Qabul qilinishi kerak» — «Kassadagi summa», naqd / o'tkazma bo'linmasi va «Hozir» yo'q", (_role, viewer) => {
    cashboxState.response = {
      data: {
        cashbox: { id: "30", cashbox_type: "branch", user_id: "10", balance: 306111, balance_cash: 306111, balance_card: 0 },
        kassadagi_summa: 306111,
        history: [],
      },
    };
    // Filialning o'z kassasi qatorlari (cashbox 30) — «Balans harakati» chiziladi.
    historyState.data = {
      data: {
        items: [
          {
            id: "21",
            cashbox_id: "30",
            source_type: "sell",
            source_id: "414",
            operation_type: "income",
            amount: 125000,
            balance_after: 306111,
            payment_method: "cash",
            createdAt: "2026-11-14T11:51:00.000Z",
          },
          {
            id: "20",
            cashbox_id: "30",
            source_type: "sell",
            source_id: "415",
            operation_type: "income",
            amount: 181111,
            balance_after: 181111,
            payment_method: "cash",
            createdAt: "2026-11-13T10:20:00.000Z",
          },
        ],
      },
    };
    renderWithProviders(
      <Routes>
        <Route path="/payments/cash-detail/:id" element={<CashDetail />} />
      </Routes>,
      {
        route: {
          pathname: "/payments/cash-detail/10",
          search: "?type=branch",
          state: {
            type: "branch",
            entity: { id: "10", name: "Shodiyor Ergashev", branch_name: "Toshkent shahar", role: "branch", amount: 266111 },
          },
        },
        preloadedState: viewer,
      },
    );

    const settlement = screen.getByRole("heading", { name: "Hisob-kitob holati" }).closest("section") ?? document.body;
    expect(within(settlement as HTMLElement).getByText("Qabul qilinishi kerak")).toBeInTheDocument();
    expect(within(settlement as HTMLElement).getByText(moneyText(266111))).toBeInTheDocument();
    expect(screen.queryByText("Kassadagi summa")).not.toBeInTheDocument();
    expect(screen.queryByText(moneyText(306111))).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /naqd .* o'tkazma/ })).not.toBeInTheDocument();
    // «Balans harakati»: «Davr boshida», Kirim / Chiqim qoladi, «Hozir» (joriy qoldiq) yo'q.
    const movement = screen.getByRole("region", { name: "Balans harakati" });
    expect(within(movement).getAllByRole("term").map((term) => term.textContent)).toEqual([
      "Davr boshida",
      "Kirim",
      "Chiqim",
    ]);
    expect(movement).toHaveTextContent(/Kirim\s*\+306\D111 so'm/);
    // «Filialdan qabul qilish» formasi va izohi o'zgarmagan.
    expect(screen.getByRole("heading", { name: "Filialdan qabul qilish" })).toBeInTheDocument();
    expect(screen.getByText(/^Qabul qilinishi kerak: 266\D111 so'm$/)).toBeInTheDocument();
  });

  it("market kassasi (superadmin): «Kassadagi summa» va bo'linma qoladi — o'zgarish faqat filial kassasida", () => {
    cashboxState.response = {
      data: {
        cashbox: { id: "40", cashbox_type: "markets", user_id: "3", balance: 500000, balance_cash: 200000, balance_card: 300000 },
        user: { name: "Market" },
        history: [],
      },
    };
    openWithoutState("/payments/cash-detail/3?type=market");

    expect(screen.getByText("Kassadagi summa")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /naqd 200\D000 so'm \(40%\), o'tkazma 300\D000 so'm \(60%\)/ })).toBeInTheDocument();
  });

  it("superadmin filial sahifasi: filial nomi sarlavhada, menejer izohda, «Kuryer: …» qatori, tasdiqda filial → asosiy kassa", async () => {
    cashboxState.response = { data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "15", balance: 400000 }, history: [] } };
    historyState.data = {
      data: {
        items: [
          {
            id: "11",
            cashbox_id: "30",
            source_type: "courier_payment",
            operation_type: "income",
            amount: 180000,
            balance_after: 400000,
            payment_method: "cash",
            source_user: { id: "209", name: "Sardor Qurbonov" },
            created_by_user: { id: "198", name: "Ravshan Ortiqov" },
            createdAt: "2026-10-16T09:00:00.000Z",
          },
        ],
      },
    };
    renderWithProviders(
      <Routes>
        <Route path="/payments/cash-detail/:id" element={<CashDetail />} />
      </Routes>,
      {
        route: {
          pathname: "/payments/cash-detail/15",
          search: "?type=branch",
          state: {
            type: "branch",
            entity: {
              id: "15",
              name: "Ravshan Ortiqov",
              branch_name: "Urgut filiali",
              phone_number: "+998915123407",
              role: "branch",
              amount: 400000,
            },
          },
        },
        preloadedState: superadmin,
      },
    );

    expect(screen.getByRole("heading", { level: 1, name: "Urgut filiali" })).toBeInTheDocument();
    expect(screen.getByText("Menejer: Ravshan Ortiqov · +998 91 512 34 07")).toBeInTheDocument();
    expect(screen.getByText("Filial kassasi")).toBeInTheDocument();
    expect(screen.getByText("Kuryer: Sardor Qurbonov")).toBeInTheDocument();
    expect(screen.getByText("Kuryerdan filialga o'tkazma")).toBeInTheDocument();

    setAmount("100000");
    await chooseMethod("Naqd");
    await userEvent.setup().click(screen.getByRole("button", { name: /^100\D000 so'm qabul qilish$/ }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent(/Qayerdan\s*Filial kassasi\s*Urgut filiali/);
    expect(dialog).toHaveTextContent(/Qayerga\s*Asosiy kassa/);
    await userEvent.setup().click(within(dialog).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});

/**
 * 2026-12-03 (Dilshod: «yashillar kerak emas, faqat chiqim bo'lgani ko'rinsa bo'ldi»): superadmin/admin filial
 * sahifasida tarix faqat filial kassasidan — «Filialdan bosh ofisga o'tkazma» bitta qator (filialdan chiqim −X), asosiy
 * kassa jufti (+X) yo'q. J2LZT8tG: kechikkan tuzatish ta'sir qilgan eski qatorda qayta hisoblangan qoldiq.
 */
describe("CashDetail — HQ filial sahifasi: faqat filial kassasi qatorlari (2026-12-03)", () => {
  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
    historyState.data = undefined;
  });

  it("⭐ o'tkazma — bitta chiqim qatori, yashil +X yo'q; jami va balans filial kassasidan; eski qator 990 000", async () => {
    cashboxState.response = {
      data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "10", balance: 341111 }, history: [] },
    };
    // `GET /finance/history?user_id=10&cashbox_type=branch` — faqat filial kassasi yozuvlari.
    historyState.data = {
      data: {
        items: [
          {
            id: "292",
            cashbox_id: "30",
            cashbox: { id: "30", cashbox_type: "branch" },
            source_type: "branch_to_main",
            operation_type: "expense",
            amount: 2707000,
            balance_after: 341111,
            payment_method: "cash",
            createdAt: "2026-12-02T10:00:00.000Z",
          },
          {
            // J2LZT8tG: kechikkan tuzatish ta'sir qilgan eski qator — backend qayta hisoblagan qoldiq.
            id: "250",
            cashbox_id: "30",
            cashbox: { id: "30", cashbox_type: "branch" },
            source_type: "sell",
            source_id: "477",
            operation_type: "income",
            amount: 75000,
            balance_after: 1110000,
            restated_balance_after: 990000,
            payment_method: "cash",
            createdAt: "2026-11-20T10:00:00.000Z",
          },
        ],
      },
    };
    historyState.calls = [];
    renderWithProviders(
      <Routes>
        <Route path="/payments/cash-detail/:id" element={<CashDetail />} />
      </Routes>,
      {
        route: {
          pathname: "/payments/cash-detail/10",
          search: "?type=branch",
          state: { type: "branch", entity: { id: "10", name: "Ramzi", branch_name: "Qashqadaryo", role: "branch", amount: 341111 } },
        },
        preloadedState: superadmin,
      },
    );
    const user = userEvent.setup();

    // So'rov — faqat filial kassasi.
    const enabledParams = historyState.calls.filter((call) => call.enabled !== false).map((call) => call.params);
    expect(enabledParams.length).toBeGreaterThan(0);
    expect(enabledParams.every((params) => (params as { cashbox_type?: string }).cashbox_type === "branch")).toBe(true);

    // Ro'yxat: o'tkazma bitta qator (chiqim), yashil +2 707 000 yo'q.
    expect(screen.queryByRole("button", { name: /Kirim \+2\D707\D000/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Chiqim [−-]2\D707\D000/ })).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: /Chiqim [−-]2\D707\D000/ }));
    let dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(dialog).toHaveTextContent(/Kassa turi\s*Filial kassasi/);
    expect(dialog).toHaveTextContent(/Operatsiyadan keyingi balans\s*341\D111 so'm/);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chiqim operatsiyasi" })).not.toBeInTheDocument());

    // J2LZT8tG: eski qator — qayta hisoblangan qoldiq (990 000), daftardagi 1 110 000 emas.
    await user.click(screen.getByRole("button", { name: /Sotuv · №477, Kirim \+75\D000/ }));
    dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(dialog).toHaveTextContent(/Operatsiyadan keyingi balans\s*990\D000 so'm/);
    expect(dialog).not.toHaveTextContent(/1\D110\D000/);
  });
});

/**
 * 2crjWf7v — `GET finance/cashbox/user/:id?cashbox_type=couriers` tarixidagi `courier_payment`
 * qatorlarida `payment_ack` bor: tarixda «Kuryer: noto'g'ri» / «Kuryer tasdiqladi» belgisi (KI-S1), `null` — belgisiz.
 */
describe("CashDetail — kuryer kvitansiyasi javobi tarixda (2crjWf7v)", () => {
  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
  });

  const historyRow = (id: string, extra: Record<string, unknown>) => ({
    id,
    amount: -100000,
    operation_type: "expense",
    source_type: "courier_payment",
    payment_method: "cash",
    created_by_user: { id: `m${id}`, name: `Menejer ${id}`, role: "manager" },
    createdAt: `2026-10-17T0${id}:00:00.000Z`,
    ...extra,
  });

  it("carries payment_ack into the history rows and marks disputed / confirmed ones", () => {
    cashboxState.response = courierDetailResponse({
      history: [
        historyRow("1", { payment_ack: "disputed" }),
        historyRow("2", { payment_ack: "confirmed" }),
        historyRow("3", { payment_ack: null }),
      ],
    });
    openWithoutState("/payments/cash-detail/263?type=courier");

    // Ro'yxat qatori (v2 `.el-list`): ostidagi «{yaratgan} · {to'lov turi}» bo'yicha topiladi.
    const rowOf = (name: string) => {
      const buttons = screen
        .getAllByText(new RegExp(`^${name}( ·|$)`))
        .map((element) => element.closest("li")?.querySelector("button"))
        .filter((button): button is HTMLButtonElement => Boolean(button));
      expect(buttons).toHaveLength(1);
      return buttons[0];
    };
    expect(within(rowOf("Menejer 1")).getByText("Kuryer: noto'g'ri")).toHaveAttribute("data-payment-ack", "disputed");
    expect(within(rowOf("Menejer 2")).getByText("Kuryer tasdiqladi")).toHaveAttribute("data-payment-ack", "confirmed");
    expect(rowOf("Menejer 3").querySelector("[data-payment-ack]")).toBeNull();
  });
});

/**
 * T6-FE-1 (XXyAZ9ge) — kassa tafsilotida to'lov tuzatish (maket `superadmin-payments-cash-detail-courier-corrected`):
 * `historyRows` `correction` / `reverses_history_id` ni o'tkazadi, «To'lov o'tkazmalari» `payment_reversal` ni ham
 * so'raydi, menejerning kuryer tabida teskari yozuv qoladi (mijoz filtri tashlamaydi).
 */
describe("CashDetail — to'lov tuzatish (T6)", () => {
  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
  });

  const REASON = "Boshqa kuryer tanlab yuborilgan — pul Rustam Qosimovdan olingan";
  const correction = (role: string, related: Record<string, unknown>) => ({
    id: "12",
    action: "reverse",
    payment_kind: "courier_payment",
    role,
    reason: REASON,
    created_by_name: "Shodiyor Ergashev",
    created_at: "2026-10-17T11:40:00.000Z",
    original_amount: 1_850_000,
    new_amount: null,
    related_history_id: related.id,
    related: { ...related, amount: 1_850_000, created_at: "2026-10-17T11:40:00.000Z" },
  });
  const history = [
    {
      id: "4530",
      cashbox_id: "70",
      amount: 1_850_000,
      operation_type: "income",
      source_type: "payment_reversal",
      payment_method: "cash",
      comment: REASON,
      created_by_user: { id: "1", name: "Shodiyor Ergashev", role: "superadmin" },
      createdAt: "2026-10-17T11:40:00.000Z",
      reverses_history_id: "4512",
      correction: correction("reversal", { id: "4512", source_type: "courier_payment", role: "original", operation_type: "expense" }),
    },
    {
      id: "4512",
      cashbox_id: "70",
      amount: 1_850_000,
      operation_type: "expense",
      source_type: "courier_payment",
      payment_method: "cash",
      comment: "Kunlik topshiriq",
      created_by_user: { id: "7", name: "Mohira Qodirova", role: "manager" },
      createdAt: "2026-10-17T09:32:00.000Z",
      correction: correction("original", { id: "4530", source_type: "payment_reversal", role: "reversal", operation_type: "income" }),
    },
  ];

  it("superadmin: belgilar va «#4512 qaytarildi» (sabab emas); «To'lov o'tkazmalari» payment_reversal ni so'raydi", async () => {
    cashboxState.response = courierDetailResponse({ history });
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();

    const reversal = screen.getByRole("button", { name: /^To'lovni qaytarish, Teskari yozuv, #4512 qaytarildi, Kirim/ });
    expect(within(reversal).getByText("Teskari yozuv")).toHaveAttribute("data-payment-correction", "reversal");
    expect(reversal).not.toHaveTextContent(REASON);
    const original = screen.getByRole("button", { name: /^Kuryer to'lovi, Qaytarildi, Chiqim/ });
    expect(within(original).getByText("Qaytarildi")).toHaveAttribute("data-payment-correction", "reversed");

    await user.click(screen.getByRole("radio", { name: "To'lov o'tkazmalari" }));
    expect(lastCashboxParams()).toEqual(
      expect.objectContaining({ sourceTypes: "courier_payment,market_payment,branch_to_main,payment_reversal" }),
    );
  });

  it("menejer, «To'lov o'tkazmalari»: teskari yozuv va asl to'lov qoladi", async () => {
    cashboxState.response = courierDetailResponse({ history });
    openWithoutState("/payments/cash-detail/263?type=courier", manager);
    const user = userEvent.setup();

    await user.click(screen.getByRole("radio", { name: "To'lov o'tkazmalari" }));
    expect(screen.getByRole("button", { name: /^To'lovni qaytarish, Teskari yozuv, #4512 qaytarildi/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Kuryerdan filialga o'tkazma, Qaytarildi, Chiqim/ })).toBeInTheDocument();
  });
});

/**
 * CB-2 (kfdfYDik, ega javobi CB-S4 — smena hamma kassada majburiy): smena yo'q bo'lsa forma o'rnida «Smena
 * boshlanmagan» bloki + «Smenani ochish» (ayni ochish oynasi); tarix va balans o'zgarmaydi. Maketlar
 * `manager-payments-cash-detail-{courier,branch}-shift-closed`; superadmin/admin — eng yaqini shu (asosiy kassa).
 */
describe("CashDetail — smena qulfi (CB-2)", () => {
  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
    shiftState.shift = { ...OPEN_SHIFT };
    shiftState.refetch.mockReset();
    shiftState.balanceRequests = [];
    userByIdCalls.length = 0;
    openShiftMutation.mutateAsync.mockReset();
    courierPayment.mutateAsync.mockReset();
    marketPayment.mutateAsync.mockReset();
    sessionStorage.clear();
  });

  const managerCourier = () => {
    cashboxState.response = {
      statusCode: 200,
      data: {
        cashbox: { id: "60", cashbox_type: "couriers", user_id: "209", balance: 70000 },
        history: [],
        user: { id: "209", name: "Filial kuryeri", role: "courier" },
      },
    };
    return openWithoutState("/payments/cash-detail/209?type=courier", manager);
  };

  it("⭐ menejer, kuryer kassasi, smena yo'q: forma yo'q — banner, «Smenani ochish», tarix qoladi", () => {
    shiftState.shift = null;
    managerCourier();

    const card = screen.getByTestId("shift-locked-card");
    expect(within(card).getByRole("heading", { name: "Kuryerdan qabul qilish" })).toBeInTheDocument();
    expect(within(card).getByText("Smena ochilgach ishlaydi")).toBeInTheDocument();
    const banner = within(card).getByRole("status");
    expect(banner).toHaveTextContent("Smena boshlanmagan");
    expect(banner).toHaveTextContent("Filial kassasida smena ochilgandan keyin kuryerdan pul qabul qilish ishlaydi.");
    expect(within(card).getByRole("button", { name: "Smenani ochish" })).toHaveAttribute("aria-haspopup", "dialog");
    expect(within(card).getByText("Balans va operatsiyalar tarixi ko'rinib turadi.")).toBeInTheDocument();
    // Forma va to'lov tugmasi chizilmaydi; tarix kartasi joyida.
    expect(screen.queryByPlaceholderText("0")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: RECEIVE_BUTTON })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Operatsiyalar tarixi" })).toBeInTheDocument();
    // Qoldiq oyna ochilmaguncha so'ralmaydi.
    expect(shiftState.balanceRequests.every((enabled) => !enabled)).toBe(true);
  });

  it("⭐ «Smenani ochish» → ayni ochish oynasi (filial kassasi, jonli qoldiq) → POST, oyna yopiladi, «Smena ochildi»", async () => {
    shiftState.shift = null;
    openShiftMutation.mutateAsync.mockResolvedValue({ data: { id: "9", status: "open" } });
    const user = userEvent.setup();
    managerCourier();

    await user.click(screen.getByRole("button", { name: "Smenani ochish" }));
    const dialog = await screen.findByRole("dialog", { name: "Smenani ochish" });
    expect(dialog).toHaveTextContent("Menejer");
    // P0 63HO6cBU: filial kassasi bitta jami — «Ochilish qoldig'i» faqat «Jami» (naqd/karta qatorlari yo'q).
    expect(dialog).toHaveTextContent(/Jami\s*1\D500\D000/);
    expect(dialog).not.toHaveTextContent("Naqd");
    expect(dialog).not.toHaveTextContent("Karta");
    expect(shiftState.balanceRequests).toContain(true);

    await user.click(within(dialog).getByRole("button", { name: "Smenani ochish" }));
    expect(openShiftMutation.mutateAsync).toHaveBeenCalledTimes(1);
    expect(openShiftMutation.mutateAsync).toHaveBeenCalledWith({ comment: undefined });
    expect(await screen.findByText("Smena ochildi")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Smenani ochish" })).not.toBeInTheDocument());
  });

  it("ochish xatosi: oyna ochiq qoladi, faqat i18n xabar, holat qayta o'qiladi", async () => {
    shiftState.shift = null;
    openShiftMutation.mutateAsync.mockRejectedValue(
      Object.assign(new Error("raw"), { response: { data: { message: "Smena allaqachon ochiq (raw)" } } }),
    );
    const user = userEvent.setup();
    managerCourier();

    await user.click(screen.getByRole("button", { name: "Smenani ochish" }));
    const dialog = await screen.findByRole("dialog", { name: "Smenani ochish" });
    await user.type(within(dialog).getByRole("textbox"), "  kechki smena  ");
    await user.click(within(dialog).getByRole("button", { name: "Smenani ochish" }));

    expect(openShiftMutation.mutateAsync).toHaveBeenCalledWith({ comment: "kechki smena" });
    expect(await screen.findByText("Smenani ochishda xatolik yuz berdi")).toBeInTheDocument();
    expect(screen.queryByText(/raw/)).not.toBeInTheDocument();
    expect(shiftState.refetch).toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Smenani ochish" })).toBeInTheDocument();
  });

  it("smena shu ekrandan ochildi: oyna yopiladi, fokus tiklangan formaning «Summa» maydoniga", async () => {
    shiftState.shift = null;
    openShiftMutation.mutateAsync.mockImplementation(async () => {
      setShift({ ...OPEN_SHIFT });
      return { data: { id: "9", status: "open" } };
    });
    const user = userEvent.setup();
    managerCourier();

    await user.click(screen.getByRole("button", { name: "Smenani ochish" }));
    const dialog = await screen.findByRole("dialog", { name: "Smenani ochish" });
    await user.click(within(dialog).getByRole("button", { name: "Smenani ochish" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Smenani ochish" })).not.toBeInTheDocument());
    expect(screen.queryByTestId("shift-locked-card")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByPlaceholderText("0")).toHaveFocus());
  });

  it("400 «allaqachon ochiq» (boshqa xodim ochgan): qayta o'qishdan keyin oyna yopiladi — ikkinchi bosish yo'q", async () => {
    shiftState.shift = null;
    openShiftMutation.mutateAsync.mockRejectedValue(Object.assign(new Error("raw"), { response: { status: 400 } }));
    shiftState.refetch.mockImplementation(() => setShift({ ...OPEN_SHIFT, opened_by: "77" }));
    const user = userEvent.setup();
    managerCourier();

    await user.click(screen.getByRole("button", { name: "Smenani ochish" }));
    const dialog = await screen.findByRole("dialog", { name: "Smenani ochish" });
    await user.click(within(dialog).getByRole("button", { name: "Smenani ochish" }));

    expect(shiftState.refetch).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Smenani ochish" })).not.toBeInTheDocument());
    expect(screen.queryByTestId("shift-locked-card")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("0")).toBeInTheDocument();
    expect(openShiftMutation.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("kuryer to'lovi xatosi (smena boshqa qurilmada yopilgan, 400): holat qayta o'qiladi — forma o'rnida qulf", async () => {
    courierPayment.mutateAsync.mockRejectedValue(Object.assign(new Error("Bad Request"), { response: { status: 400 } }));
    shiftState.refetch.mockImplementation(() => setShift(null));
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");
    expect(screen.queryByTestId("shift-locked-card")).not.toBeInTheDocument();

    await fillCourierPayment("100000");

    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(shiftState.refetch).toHaveBeenCalled();
    expect(await screen.findByTestId("shift-locked-card")).toBeInTheDocument();
  });

  it("market to'lovi xatosi (idempotent yo'l): holat qayta o'qiladi — qulf", async () => {
    marketPayment.mutateAsync.mockRejectedValue(Object.assign(new Error("Bad Request"), { response: { status: 400 } }));
    shiftState.refetch.mockImplementation(() => setShift(null));
    cashboxState.response = {
      data: { cashbox: { id: "40", cashbox_type: "markets", user_id: "3", balance: 0 }, user: { name: "Market" } },
    };
    const user = userEvent.setup();
    openWithoutState("/payments/cash-detail/3?type=market");

    setAmount("50000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    const confirmDialog = await findConfirm();
    await user.click(within(confirmDialog).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(marketPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(shiftState.refetch).toHaveBeenCalled();
    expect(await screen.findByTestId("shift-locked-card")).toBeInTheDocument();
  });

  it("ochgan xodim ismi bu ekranda ko'rsatilmaydi — `GET users/:id` so'ralmaydi", () => {
    shiftState.shift = { ...OPEN_SHIFT, opened_by: "77" };
    managerCourier();
    expect(screen.queryByTestId("shift-locked-card")).not.toBeInTheDocument();
    expect(userByIdCalls).not.toContain("77");
  });

  it("menejer, HQ kassasi (filial kassasi), smena yo'q: qulf emas — «HQ o'zi qabul qiladi» izohi (ega qarori #7)", () => {
    shiftState.shift = null;
    openWithoutState("/payments/cash-detail/16?type=branch", manager);

    expect(screen.queryByTestId("shift-locked-card")).not.toBeInTheDocument();
    expect(screen.getByText(/Filial pulini bosh ofis o'zi qabul qiladi/)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("0")).not.toBeInTheDocument();
  });

  it("superadmin, kuryer kassasi, asosiy kassa smenasi yo'q: «Asosiy kassada …» qulfi", () => {
    shiftState.shift = null;
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    expect(screen.getByTestId("shift-locked-card")).toHaveTextContent(
      "Asosiy kassada smena ochilgandan keyin kuryerdan pul qabul qilish ishlaydi.",
    );
    expect(screen.queryByRole("button", { name: RECEIVE_BUTTON })).not.toBeInTheDocument();
  });

  it("superadmin, market kassasi, asosiy kassa smenasi yo'q: «marketga to'lov» qulfi", () => {
    shiftState.shift = null;
    cashboxState.response = {
      data: { cashbox: { id: "40", cashbox_type: "markets", user_id: "3", balance: 0 }, user: { name: "Market" } },
    };
    openWithoutState("/payments/cash-detail/3?type=market");

    expect(screen.getByTestId("shift-locked-card")).toHaveTextContent(
      "Asosiy kassada smena ochilgandan keyin marketga to'lov ishlaydi.",
    );
  });

  it("menejer, market kassasi, filial smenasi yo'q: qulf matni — filial kassasi (asosiy emas)", () => {
    shiftState.shift = null;
    cashboxState.response = {
      data: {
        cashbox: { id: null, cashbox_type: "markets", user_id: "3", balance: 100 },
        branch_share: 100,
        payable: 100,
        user: { id: "3", name: "Market" },
        history: [],
      },
    };
    openWithoutState("/payments/cash-detail/3?type=market", manager);

    expect(screen.getByTestId("shift-locked-card")).toHaveTextContent(
      "Filial kassasida smena ochilgandan keyin marketga to'lov ishlaydi.",
    );
  });

  it("superadmin, filialdan qabul, asosiy kassa smenasi yo'q: «filialdan pul qabul qilish» qulfi", () => {
    shiftState.shift = null;
    cashboxState.response = { data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 0 } } };
    openWithoutState("/payments/cash-detail/13?type=branch");

    expect(screen.getByTestId("shift-locked-card")).toHaveTextContent(
      "Asosiy kassada smena ochilgandan keyin filialdan pul qabul qilish ishlaydi.",
    );
  });

  it("smena ochiq — forma; holat noma'lum (403 / tarmoq) — forma (qulf chizilmaydi)", () => {
    managerCourier();
    expect(screen.queryByTestId("shift-locked-card")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Qabul qilish" })).toBeInTheDocument();
  });

  it("holat noma'lum (403 / tarmoq) — forma, qulf yo'q", () => {
    shiftState.shift = "error";
    managerCourier();
    expect(screen.queryByTestId("shift-locked-card")).not.toBeInTheDocument();
    expect(screen.queryByText("Smena boshlanmagan")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Qabul qilish" })).toBeInTheDocument();
  });

  it("kuryer qabul qila olmaydi (can_receive=false) — smena yo'q bo'lsa ham o'z ogohlantirishi (qulf emas)", () => {
    shiftState.shift = null;
    cashboxState.response = courierDetailResponse({ is_hq_courier: false, can_receive: false });
    openWithoutState("/payments/cash-detail/209?type=courier");
    expect(screen.getByText(BRANCH_COURIER)).toBeInTheDocument();
    expect(screen.queryByTestId("shift-locked-card")).not.toBeInTheDocument();
  });
});

/**
 * XsoWhKP5 — kassa amali formasi xatolari ekran o'quvchiga: «Qabul qilish» bosilganda fokus birinchi xato
 * maydonga o'tadi (`aria-invalid` + xato matni), «To'lov turi» xatosi `role="alert"`.
 */

/**
 * cards1111b — BeePost kabi: «O'tkazma» (click) da pul qaysi kartaga tushadi / qaysi kartadan chiqadi. Nomli karta —
 * `card_id` (filialdan qabulda filial kartasi — `branch_card_id`), Asosiy karta va naqd / «Marketga o'tkazma» —
 * yuborilmaydi. Karta idempotentlik barmoq iziga kirmaydi.
 */
describe("CashDetail — to'lovda karta tanlash (cards1111b)", () => {
  beforeEach(() => {
    cardPickerState.cards = [pickerCard("1", "Asosiy karta", 900_000, true), pickerCard("2", "Humo virtual", 1_850_000)];
    cardPickerState.branchCards = [pickerCard("11", "Filial asosiy", 300_000, true), pickerCard("12", "Filial Uzcard", 700_000)];
    cardPickerState.calls = [];
    courierPayment.mutateAsync.mockReset();
    marketPayment.mutateAsync.mockReset();
    branchPayment.mutateAsync.mockReset();
  });
  afterEach(() => {
    cardPickerState.cards = [];
    cardPickerState.branchCards = [];
    cashboxState.response = undefined;
  });

  const chooseCard = async (field: RegExp, option: RegExp) => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: field }));
    await user.click(await screen.findByRole("option", { name: option }));
  };

  it("courier → HQ: no card field for «Naqd»; «O'tkazma» + named card → card_id, shown in the confirm", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");
    const user = userEvent.setup();

    setAmount("150000");
    await chooseMethod("Naqd");
    expect(screen.queryByRole("combobox", { name: /Qaysi kartaga/ })).not.toBeInTheDocument();

    await chooseMethod("O'tkazma");
    expect(screen.getByRole("combobox", { name: /Qaysi kartaga/ })).toHaveTextContent("Asosiy karta (asosiy)");
    await chooseCard(/Qaysi kartaga/, /Humo virtual/);

    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent(/Karta\s*Humo virtual/);
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(courierPaymentCalls()[0].data).toEqual(
      expect.objectContaining({ courier_id: "263", amount: 150_000, payment_method: "click", card_id: "2" }),
    );
    expect(courierPaymentCalls()[0].data).not.toHaveProperty("branch_card_id");
  });

  it("courier → HQ: Asosiy karta — no card_id (backend default)", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    await fillCourierPayment("150000", "O'tkazma");

    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(courierPaymentCalls()[0].data).toEqual(expect.objectContaining({ payment_method: "click" }));
    expect(courierPaymentCalls()[0].data).not.toHaveProperty("card_id");
  });

  it("courier: «Marketga o'tkazma» has no card field and sends no card_id even after a card was chosen", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    marketsState.data = { data: { items: [{ id: "3", name: "Kimdur" }] } };
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    setAmount("150000");
    await chooseMethod("O'tkazma");
    await chooseCard(/Qaysi kartaga/, /Humo virtual/);
    await chooseMethod("Marketga o'tkazma");
    expect(screen.queryByRole("combobox", { name: /Qaysi kartaga/ })).not.toBeInTheDocument();
    await chooseMarket("Kimdur");
    await submitCourierPayment();

    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(courierPaymentCalls()[0].data).toEqual(expect.objectContaining({ payment_method: "click_to_market", market_id: "3" }));
    expect(courierPaymentCalls()[0].data).not.toHaveProperty("card_id");
    marketsState.data = undefined;
  });

  it("courier: the card is NOT part of the idempotency fingerprint — a retry with another card reuses the key", async () => {
    courierPayment.mutateAsync.mockRejectedValueOnce(requestTimeout()).mockResolvedValueOnce(paymentAccepted);
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    setAmount("150000");
    await chooseMethod("O'tkazma");
    await chooseCard(/Qaysi kartaga/, /Humo virtual/);
    await submitCourierPayment();
    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));

    await chooseCard(/Qaysi kartaga/, /Asosiy karta/);
    await submitCourierPayment();
    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(2));
    const [first, second] = courierPaymentCalls();
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
  });

  it("market payment: «Qaysi kartadan» (HQ card, out) → card_id; more than the card holds — warned", async () => {
    marketPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = {
      data: { cashbox: { id: "40", cashbox_type: "markets", user_id: "3", balance: 0 }, user: { name: "Market" } },
    };
    openWithoutState("/payments/cash-detail/3?type=market");
    const user = userEvent.setup();

    setAmount("2000000");
    await chooseMethod("O'tkazma");
    await chooseCard(/Qaysi kartadan/, /Humo virtual/);
    expect(screen.getByText(/«Humo virtual» kartasida faqat 1\s850\s000/)).toBeInTheDocument();
    // Xato turibdi — «To'lash» tasdiq oynasini ochmaydi, so'rov ketmaydi.
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: /Qaysi kartadan/ })).toHaveFocus());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(marketPayment.mutateAsync).not.toHaveBeenCalled();

    setAmount("500000");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent(/Karta\s*Humo virtual/);
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(marketPayment.mutateAsync).toHaveBeenCalledTimes(1));
    const call = marketPayment.mutateAsync.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(call.data).toEqual(expect.objectContaining({ market_id: "3", amount: 500_000, payment_method: "click", card_id: "2" }));
  });

  it("⭐ P0 63HO6cBU — branch → HQ: only the HQ card (card_id); no branch card picker, no branch_card_id", async () => {
    branchPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = { data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 900_000 } } };
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    // Filial kartalari umuman o'qilmaydi (filial kassasi bitta jami, nomli kartalari nofaol).
    expect(cardPickerState.calls.every((call) => !call.branchId)).toBe(true);
    setAmount("800000");
    await chooseMethod("O'tkazma");
    expect(screen.queryByRole("combobox", { name: /Filial kartasi/ })).not.toBeInTheDocument();
    await chooseCard(/Bosh ofis kartasi/, /Humo virtual/);
    // Filial kartasi bo'lagi bo'yicha «kartada yetmaydi» yo'q — 800 000 (filialning 900 000 jamisidan) o'tadi.
    expect(screen.queryByText(/kartasida faqat/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent(/Karta\s*Humo virtual/);
    expect(dialog).not.toHaveTextContent("Filial kartasi");
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
    const call = branchPayment.mutateAsync.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(call.data).toEqual(
      expect.objectContaining({ branch_id: "13", amount: 800_000, payment_method: "click", card_id: "2" }),
    );
    expect(call.data).not.toHaveProperty("branch_card_id");
  });

  it("⭐ P0 63HO6cBU — manager receiving from a courier: amount only — no «To'lov turi», no card picker, no method/card in the body", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier", manager);

    expect(screen.queryByRole("group", { name: /To'lov turi/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Naqd" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "O'tkazma" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Qaysi kartaga/ })).not.toBeInTheDocument();
    // Menejerda karta ro'yxati umuman so'ralmaydi.
    expect(cardPickerState.calls.every((call) => !call.enabled)).toBe(true);
    await fillManagerCourierPayment("100000");

    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    const [{ data, idempotencyKey }] = courierPaymentCalls();
    expect(data).toEqual(expect.objectContaining({ courier_id: "263", amount: 100_000 }));
    expect(data).not.toHaveProperty("payment_method");
    expect(data).not.toHaveProperty("card_id");
    expect(data).not.toHaveProperty("branch_card_id");
    expect(data).not.toHaveProperty("market_id");
    expect(idempotencyKey).toEqual(expect.any(String));
  });
});

describe("CashboxActionFormCard — forma xatolari ekran o'quvchiga (XsoWhKP5)", () => {
  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
  });

  it("bo'sh forma: fokus «Summa» maydoniga, u aria-invalid va xato matniga ulangan", async () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    await userEvent.setup().click(screen.getByRole("button", { name: RECEIVE_BUTTON }));

    const amount = screen.getByPlaceholderText("0");
    await waitFor(() => expect(amount).toHaveFocus());
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveAccessibleDescription(/Summa majburiy/);
    expect(screen.getByRole("alert")).toHaveTextContent("To'lov turini tanlang");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("summa bor, to'lov turi yo'q: fokus birinchi radioga, xato darhol aytiladi (role=alert), radiolar aria-invalid", async () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier");

    setAmount("100000");
    await userEvent.setup().click(screen.getByRole("button", { name: RECEIVE_BUTTON }));

    const group = screen.getByRole("group", { name: /To'lov turi/ });
    const radios = within(group).getAllByRole("radio");
    await waitFor(() => expect(radios[0]).toHaveFocus());
    await waitFor(() => radios.forEach((radio) => expect(radio).toHaveAttribute("aria-invalid", "true")));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("To'lov turini tanlang");
    expect(group).toHaveAccessibleDescription("To'lov turini tanlang");
  });

  it("server chegarasidan oshgan summa: xato «Summa» ostida va fokus o'sha maydonda", async () => {
    cashboxState.response = courierDetailResponse({ olinishi_kerak: 50000 });
    openWithoutState("/payments/cash-detail/263?type=courier");

    setAmount("100000");
    await chooseMethod("Naqd");
    await userEvent.setup().click(screen.getByRole("button", { name: RECEIVE_BUTTON }));

    const amount = screen.getByPlaceholderText("0");
    await waitFor(() => expect(amount).toHaveFocus());
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

/**
 * Menejer — marketga: «Marketga to'lov» o'z filiali kassasidan. P0 63HO6cBU (ega 2026-11-17, Q1): filial kassasi bitta
 * jami — menejerda kuryerdan qabul ham, marketga to'lov ham faqat summa (usul va karta yo'q); «Marketga o'tkazma» faqat
 * superadmin/admin'da (HQ kuryeri va filialdan qabul).
 */
describe("Menejer — «Marketga o'tkazma» va «Marketga to'lov» (ega 2026-11-11)", () => {
  beforeEach(() => {
    cardPickerState.cards = [pickerCard("5", "Filial Uzcard", 1_150_000, true), pickerCard("6", "Filial Humo", 300_000)];
    cardPickerState.calls = [];
    courierPayment.mutateAsync.mockReset();
    marketPayment.mutateAsync.mockReset();
    marketsState.data = { data: { items: [{ id: "3", name: "Yandex" }, { id: "4", name: "Kimdur" }] } };
  });
  afterEach(() => {
    cardPickerState.cards = [];
    cashboxState.response = undefined;
    cashboxState.error = undefined;
    marketsState.data = undefined;
  });

  /**
   * 63HO6cBU (BE PR-C): menejer o'z filiali marketini ochsa — `cashbox.balance` = filial ulushi (4,82 mln), «To'lash
   * mumkin» (`payable`) — 2,5 mln (marketga qarz kamroq). Tarix va marketning umumiy qarzi menejerga berilmaydi.
   */
  const marketCashbox = (payable: unknown = 2_500_000) => ({
    statusCode: 200,
    data: {
      cashbox: {
        id: null,
        user_id: "3",
        cashbox_type: "markets",
        balance: 4_820_000,
        balance_cash: 4_820_000,
        balance_card: 0,
      },
      branch_id: "16",
      branch_share: 4_820_000,
      payable,
      user: { id: "3", name: "Yandex", status: "active" },
      history: [],
      cashboxHistory: [],
    },
  });
  const httpError = (status: number, message: string) =>
    Object.assign(new Error(message), { isAxiosError: true, response: { status, data: { statusCode: status, message } } });
  const PAYABLE_EXCEEDED_400 = "Summa to'lash mumkin bo'lgan summadan oshib ketdi (To'lash mumkin: 1 000 000 so'm)";
  const SHARE_CHECK_503 = "Filial ulushini tekshirib bo'lmadi — birozdan so'ng qayta urinib ko'ring";
  const NOT_BRANCH_MARKET_403 = "Bu market sizning filialingizga buyurtma topshirmaydi — to'lov HQ orqali";

  it("⭐ kuryerdan qabul (P0 63HO6cBU, ega 2026-11-17): «To'lov turi» umuman yo'q — faqat summa; tasdiqda summa, kuryer va filial kassasi", async () => {
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = courierDetailResponse({
      cashbox: { id: "60", cashbox_type: "couriers", user_id: "209", balance: 1_280_000 },
      is_hq_courier: false,
    });
    openWithoutState("/payments/cash-detail/209?type=courier", manager);
    const user = userEvent.setup();

    expect(screen.queryByRole("group", { name: /To'lov turi/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Naqd" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "O'tkazma" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Marketga o'tkazma" })).not.toBeInTheDocument();

    setAmount("300000");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent(/300\D000/);
    expect(dialog).toHaveTextContent("Kuryer kassasi");
    expect(dialog).toHaveTextContent("Ali Valiyev");
    expect(dialog).toHaveTextContent("Filial kassasi");
    // Usul belgisi yo'q.
    expect(dialog).not.toHaveTextContent("Naqd");
    expect(dialog).not.toHaveTextContent("O'tkazma");
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    const [{ data }] = courierPaymentCalls();
    // BE PR-A shartnomasi: faqat `{ courier_id, amount, comment?, payment_date? }`.
    expect(Object.keys(data).sort()).toEqual(["amount", "comment", "courier_id", "payment_date"]);
    expect(data).toEqual(expect.objectContaining({ courier_id: "209", amount: 300_000 }));
  });

  it("⭐ marketga to'lov (63HO6cBU, BE PR-C): «Pul filial kassasidan …»; faqat summa — «To'lov turi» va karta yo'q; so'rovda payment_method YO'Q; tasdiq «Filial kassasi → Market kassasi»", async () => {
    marketPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = marketCashbox();
    openWithoutState("/payments/cash-detail/3?type=market", manager);
    const user = userEvent.setup();

    expect(screen.getByRole("heading", { name: "Marketga to'lov" })).toBeInTheDocument();
    expect(screen.getByText("Pul filial kassasidan marketga o'tkaziladi")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /To'lov turi/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Naqd" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "O'tkazma" })).not.toBeInTheDocument();
    // Filial kartalari nofaol — ro'yxat so'ralmaydi, maydon va «kartada yetmaydi» yo'q.
    expect(cardPickerState.calls.every((call) => !call.enabled)).toBe(true);
    expect(screen.queryByRole("combobox", { name: /Qaysi kartadan/ })).not.toBeInTheDocument();
    setAmount("2000000");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent("Filial kassasi");
    expect(dialog).toHaveTextContent("Market kassasi");
    expect(dialog).not.toHaveTextContent("Asosiy kassa");
    // Usul belgisi yo'q.
    expect(dialog).not.toHaveTextContent("Naqd");
    expect(dialog).not.toHaveTextContent("O'tkazma");
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(marketPayment.mutateAsync).toHaveBeenCalledTimes(1));
    const call = marketPayment.mutateAsync.mock.calls[0][0] as { data: Record<string, unknown>; idempotencyKey: string };
    // BE PR-C shartnomasi: `{ market_id, amount, comment?, payment_date? }` — usul, karta, manba yo'q.
    expect(Object.keys(call.data).sort()).toEqual(["amount", "comment", "market_id", "payment_date"]);
    expect(call.data).toEqual(expect.objectContaining({ market_id: "3", amount: 2_000_000 }));
    expect(call.idempotencyKey).toEqual(expect.any(String));
  });

  it("⭐ «To'lash mumkin» = payable (filial ulushi / cashbox.balance emas); «Kassadagi summa» va market tarixi yo'q", () => {
    cashboxState.response = marketCashbox();
    openWithoutState("/payments/cash-detail/3?type=market", manager);

    expect(screen.getByRole("heading", { name: "Yandex" })).toBeInTheDocument();
    expect(screen.getByText("To'lash mumkin")).toBeInTheDocument();
    expect(screen.getByText(moneyText(2_500_000))).toBeInTheDocument();
    expect(screen.getByText("To'lash mumkin: 2 500 000 so'm")).toBeInTheDocument();
    expect(screen.queryByText(/4\D820\D000/)).not.toBeInTheDocument();
    expect(screen.queryByText("Berilishi kerak")).not.toBeInTheDocument();
    expect(screen.queryByText("Kassadagi summa")).not.toBeInTheDocument();
    expect(screen.queryByText("Operatsiyalar tarixi")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Excel/ })).not.toBeInTheDocument();
    // Ko'rinish xatosini sahifa o'zi chizadi — global xabar takrorlanmaydi.
    expect(cashboxState.calls.at(-1)?.options).toEqual({ silentError: true });
  });

  it("⭐ summa «To'lash mumkin» dan oshsa — maydon xatosi, tasdiq ochilmaydi, so'rov ketmaydi", async () => {
    cashboxState.response = marketCashbox();
    openWithoutState("/payments/cash-detail/3?type=market", manager);
    const user = userEvent.setup();

    setAmount("2600000");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    expect(
      await screen.findByText("Summa to'lash mumkin bo'lgan summadan oshib ketdi (To'lash mumkin: 2 500 000 so'm)"),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("0")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(marketPayment.mutateAsync).not.toHaveBeenCalled();

    // Aynan chegara — o'tadi.
    setAmount("2500000");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    expect(await findConfirm()).toBeInTheDocument();
  });

  it("«To'lash mumkin» 0 (yoki javobda yo'q) — har qanday summa rad etiladi, ulush ishlatilmaydi", async () => {
    cashboxState.response = marketCashbox(null);
    openWithoutState("/payments/cash-detail/3?type=market", manager);
    const user = userEvent.setup();

    expect(screen.getByText("To'lash mumkin: 0 so'm")).toBeInTheDocument();
    setAmount("1000");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    expect(
      await screen.findByText("Summa to'lash mumkin bo'lgan summadan oshib ketdi (To'lash mumkin: 0 so'm)"),
    ).toBeInTheDocument();
    expect(marketPayment.mutateAsync).not.toHaveBeenCalled();
  });

  it("⭐ 400 «Summa to'lash mumkin … oshib ketdi» — backend matni summa maydoni ostida, «To'lash mumkin» qayta o'qiladi", async () => {
    marketPayment.mutateAsync.mockRejectedValue(httpError(400, PAYABLE_EXCEEDED_400));
    cashboxState.response = marketCashbox();
    cashboxRefetch.mockClear();
    openWithoutState("/payments/cash-detail/3?type=market", manager);
    const user = userEvent.setup();

    setAmount("2000000");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    expect(await screen.findByText(PAYABLE_EXCEEDED_400)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("0")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByText(PAYABLE_EXCEEDED_400)).toHaveLength(1);
    await waitFor(() => expect(cashboxRefetch).toHaveBeenCalled());
  });

  it("⭐ 503 «Filial ulushini tekshirib bo'lmadi» — backend matni xabarda; pul ko'chmagan — «natija noma'lum» yo'q", async () => {
    marketPayment.mutateAsync.mockRejectedValue(httpError(503, SHARE_CHECK_503));
    cashboxState.response = marketCashbox();
    openWithoutState("/payments/cash-detail/3?type=market", manager);
    const user = userEvent.setup();

    setAmount("2000000");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    expect(await screen.findByText(SHARE_CHECK_503)).toBeInTheDocument();
    expect(screen.queryByText(/to'lov o'tgan bo'lishi mumkin/)).not.toBeInTheDocument();
    // Forma tozalanmaydi — qayta urinish o'sha summa (va o'sha Idempotency-Key) bilan.
    expect(screen.getByPlaceholderText("0")).toHaveValue("2 000 000");
  });

  it("⭐ kassa ochilmadi: 403 (filialga aloqasi yo'q market) — ruxsat holati backend sababi bilan, forma yo'q", () => {
    cashboxState.error = httpError(403, NOT_BRANCH_MARKET_403);
    openWithoutState("/payments/cash-detail/3?type=market", manager);

    expect(screen.getByText("Bu ma'lumotni ko'rishga ruxsatingiz yo'q")).toBeInTheDocument();
    expect(screen.getByText(NOT_BRANCH_MARKET_403)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Marketga to'lov" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Qayta urinish" })).not.toBeInTheDocument();
  });

  it("⭐ kassa ochilmadi: 503 — «Filial ulushini tekshirib bo'lmadi …» + «Qayta urinish»", async () => {
    cashboxState.error = httpError(503, SHARE_CHECK_503);
    cashboxRefetch.mockClear();
    openWithoutState("/payments/cash-detail/3?type=market", manager);

    expect(screen.getByText(SHARE_CHECK_503)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Marketga to'lov" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(cashboxRefetch).toHaveBeenCalled();
  });

  it.each([
    ["umumiy inglizcha «Forbidden resource»", "Forbidden resource", "Bu to'lovga ruxsatingiz yo'q."],
    ["backendning o'zbekcha sababi", NOT_BRANCH_MARKET_403, NOT_BRANCH_MARKET_403],
  ])("to'lov 403 (%s) — xabarda tushunarli matn", async (_label, backendMessage, shown) => {
    marketPayment.mutateAsync.mockRejectedValue(
      Object.assign(new Error("Forbidden"), { response: { status: 403, data: { statusCode: 403, message: backendMessage } } }),
    );
    cashboxState.response = marketCashbox();
    openWithoutState("/payments/cash-detail/3?type=market", manager);
    const user = userEvent.setup();

    setAmount("50000");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(screen.queryByText("Forbidden resource")).not.toBeInTheDocument();
  });

  it("marketga to'lov: karta maydoni yo'q, card_id yuborilmaydi; summasiz — usul xatosi emas, summa xatosi", async () => {
    marketPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = marketCashbox();
    openWithoutState("/payments/cash-detail/3?type=market", manager);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "To'lash" }));
    await waitFor(() => expect(screen.getByPlaceholderText("0")).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText("To'lov turini tanlang")).not.toBeInTheDocument();
    setAmount("50000");
    expect(screen.queryByRole("combobox", { name: /Qaysi kartadan/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(marketPayment.mutateAsync).toHaveBeenCalledTimes(1));
    const call = marketPayment.mutateAsync.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(call.data).toEqual(expect.objectContaining({ market_id: "3", amount: 50_000 }));
    expect(call.data).not.toHaveProperty("payment_method");
    expect(call.data).not.toHaveProperty("card_id");
    expect(call.data).not.toHaveProperty("source_user_id");
  });
});

/**
 * «Marketga o'tkazma» filialdan (ega 2026-11-11): superadmin/admin filial menejeridan pul qabul qilayotganda filial pulni
 * HQ'ga bermay, to'g'ridan-to'g'ri marketga o'tkazgan. `POST finance/cashbox/payment/branch-to-main` —
 * `payment_method: click_to_market` + `market_id`; market majburiy, tasdiqda «Filial kassasi → Market kassasi (nomi)»,
 * chek va karta yo'q. Kuryer sahifasida ham faqat superadmin/admin (menejer — yuqoridagi blok).
 */
describe("Filialdan «Marketga o'tkazma» — superadmin/admin (ega 2026-11-11)", () => {
  const admin = { role: { id: "2", role: "admin", region: null, name: "Admin 2" } } as never;
  const BRANCH_TO_MARKET_SUCCESS = "Filialdan marketga o'tkazma qabul qilindi";
  const branchCashbox = () => ({
    data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 900_000 } },
  });
  const branchPaymentCalls = () =>
    branchPayment.mutateAsync.mock.calls.map((call) => call[0] as { data: Record<string, unknown>; idempotencyKey?: string });

  beforeEach(() => {
    window.sessionStorage.clear();
    branchPayment.mutateAsync.mockReset();
    courierPayment.mutateAsync.mockReset();
    // Kartalar bor — «O'tkazma» da maydonlar chiqadi; «Marketga o'tkazma» da chiqmasligi tekshiriladi.
    cardPickerState.cards = [pickerCard("1", "Asosiy karta", 2_000_000, true), pickerCard("2", "Humo virtual", 500_000)];
    cardPickerState.branchCards = [pickerCard("11", "Asosiy karta", 900_000, true), pickerCard("12", "Filial Uzcard", 700_000)];
    marketsState.data = { data: { items: [{ id: "3", name: "Yandex" }, { id: "4", name: "Kimdur" }] } };
  });
  afterEach(() => {
    cardPickerState.cards = [];
    cardPickerState.branchCards = [];
    cashboxState.response = undefined;
    marketsState.data = undefined;
  });

  it.each([
    ["superadmin", superadmin],
    ["admin", admin],
  ])("⭐ %s: filial sahifasida 3 tanlov; market majburiy; tasdiqda Filial → Market (nomi); market_id, chek/karta yo'q", async (_role, viewer) => {
    branchPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = branchCashbox();
    openWithoutState("/payments/cash-detail/13?type=branch", viewer);
    const user = userEvent.setup();

    expect(screen.getByRole("radio", { name: "Naqd" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "O'tkazma" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Marketga o'tkazma" })).toBeInTheDocument();

    setAmount("250000");
    await chooseMethod("O'tkazma");
    // P0 63HO6cBU: «O'tkazma» da faqat HQ kartasi — filial kartasi tanlovi yo'q.
    expect(screen.getByRole("combobox", { name: /Bosh ofis kartasi/ })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Filial kartasi/ })).not.toBeInTheDocument();
    await chooseMethod("Marketga o'tkazma");
    // Karta tanlovi ishtirok etmaydi; izoh — pul filial kassasidan, HQ'ning marketga qarzi kamayadi.
    expect(screen.queryByRole("combobox", { name: /Filial kartasi/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Bosh ofis kartasi/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Filial pulni bosh ofisga bermay, marketga o'zi o'tkazgan: summa filial kassasidan/)).toBeInTheDocument();
    // Market tanlanmaguncha tugma faol emas.
    expect(screen.getByRole("button", { name: RECEIVE_BUTTON })).toBeDisabled();
    await chooseMarket("Yandex");

    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent("Filial kassasi");
    expect(dialog).toHaveTextContent("Market kassasi");
    expect(dialog).toHaveTextContent("Yandex");
    expect(dialog).toHaveTextContent("Marketga o'tkazma");
    expect(dialog).not.toHaveTextContent("Asosiy kassa");
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
    const [call] = branchPaymentCalls();
    expect(call.data).toEqual(
      expect.objectContaining({ branch_id: "13", amount: 250_000, payment_method: "click_to_market", market_id: "3" }),
    );
    expect(call.data).not.toHaveProperty("card_id");
    expect(call.data).not.toHaveProperty("branch_card_id");
    expect(call.data).not.toHaveProperty("receipt_id");
    expect(call.idempotencyKey).toEqual(expect.any(String));
    expect(await screen.findByText(BRANCH_TO_MARKET_SUCCESS)).toBeInTheDocument();
  });

  it("bir xil summa ikki marketga: javobsiz qolgan birinchisining kaliti ikkinchisiga o'tmaydi", async () => {
    branchPayment.mutateAsync.mockRejectedValueOnce(requestTimeout()).mockResolvedValue(paymentAccepted);
    cashboxState.response = branchCashbox();
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    const send = async (market: string) => {
      setAmount("100000");
      await chooseMethod("Marketga o'tkazma");
      await chooseMarket(market);
      await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
      await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    };
    await send("Yandex");
    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
    await send("Kimdur");
    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(2));

    const [first, second] = branchPaymentCalls();
    expect(first.data).toMatchObject({ market_id: "3" });
    expect(second.data).toMatchObject({ market_id: "4" });
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it("oddiy «Naqd» filial → HQ o'zgarmagan: market_id yo'q, tasdiqda «Asosiy kassa»", async () => {
    branchPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = branchCashbox();
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("300000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    const dialog = await findConfirm();
    expect(dialog).toHaveTextContent("Asosiy kassa");
    expect(dialog).not.toHaveTextContent("Market kassasi");
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(branchPaymentCalls()[0].data).toEqual(
      expect.objectContaining({ branch_id: "13", amount: 300_000, payment_method: "cash" }),
    );
    expect(branchPaymentCalls()[0].data).not.toHaveProperty("market_id");
  });

  it("admin — HQ kuryeri sahifasida ham «Marketga o'tkazma» bor", () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier", admin);

    expect(screen.getByRole("radio", { name: "Marketga o'tkazma" })).toBeInTheDocument();
  });
});

/**
 * P0 63HO6cBU (ega 2026-11-17): FILIAL kassasi naqd/kartaga bo'linmaydi. Superadmin/admin filialdan qabul qilganda summa
 * filial kassasining JAMI qoldig'i bilan solishtiriladi (karta / naqd bo'lagi bilan emas — prod'dagi «Karta hisobida
 * yetarli mablag' yo'q» shu bo'lakdan chiqardi); «Kassa qarzga ishlaydi» yoqilgan filialda chegara yo'q.
 */
describe("P0 63HO6cBU — SA/A filialdan qabul: filial kassasining jami qoldig'i", () => {
  const branchesRow = (debtEnabled: boolean) => ({
    data: [{ id: "13", name: "Urgut filiali", berilishi_kerak: 900_000, hq_qarzi: 0, cashbox_debt_enabled: debtEnabled }],
  });
  // Eski bo'linish: hammasi «karta» bo'lagida, naqd 0 — jami 900 000.
  const branchCashbox = () => ({
    data: {
      cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 900_000, balance_cash: 0, balance_card: 900_000 },
    },
  });
  const branchPaymentData = (index = 0) =>
    (branchPayment.mutateAsync.mock.calls[index][0] as { data: Record<string, unknown> }).data;

  beforeEach(() => {
    window.sessionStorage.clear();
    branchPayment.mutateAsync.mockReset();
    branchPayment.mutateAsync.mockResolvedValue(paymentAccepted);
  });
  afterEach(() => {
    branchesState.data = undefined;
    cashboxState.response = undefined;
  });

  it("⭐ «Kassa qarzga ishlaydi» o'chiq: jamidan ortig'i — xato «Summa» ostida, tasdiq va so'rov yo'q; jami ichida (naqd bo'lagi 0 bo'lsa ham) — o'tadi", async () => {
    branchesState.data = branchesRow(false);
    cashboxState.response = branchCashbox();
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("950000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    expect(await screen.findByText(/Filial kassasida faqat 900\s000\sso'm bor/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByPlaceholderText("0")).toHaveFocus());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(branchPayment.mutateAsync).not.toHaveBeenCalled();

    setAmount("900000");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));
    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(branchPaymentData()).toEqual(expect.objectContaining({ branch_id: "13", amount: 900_000, payment_method: "cash" }));
    expect(branchPaymentData()).not.toHaveProperty("branch_card_id");
  });

  it("«O'tkazma» ham jami bilan solishtiriladi — filial kartasi bo'lagi emas", async () => {
    branchesState.data = branchesRow(false);
    cashboxState.response = {
      data: {
        cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 900_000, balance_cash: 900_000, balance_card: 0 },
      },
    };
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("500000");
    await chooseMethod("O'tkazma");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(branchPaymentData()).toEqual(expect.objectContaining({ amount: 500_000, payment_method: "click" }));
    expect(branchPaymentData()).not.toHaveProperty("branch_card_id");
  });

  it("«Kassa qarzga ishlaydi» yoqiq: jamidan ortiq ham qabul qilinadi (backend hal qiladi)", async () => {
    branchesState.data = branchesRow(true);
    cashboxState.response = branchCashbox();
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("1200000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(branchPaymentData()).toEqual(expect.objectContaining({ amount: 1_200_000 }));
    expect(screen.queryByText(/Filial kassasida faqat/)).not.toBeInTheDocument();
  });

  it("backend 400 «Filial kassasida yetarli mablag' yo'q» — oddiy xato xabarida aynan shu matn", async () => {
    branchPayment.mutateAsync.mockReset();
    branchPayment.mutateAsync.mockRejectedValue(
      Object.assign(new Error("Bad Request"), {
        response: { status: 400, data: { statusCode: 400, message: "Filial kassasida yetarli mablag' yo'q" } },
      }),
    );
    cashboxState.response = branchCashbox();
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("100000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    expect(await screen.findByText("Filial kassasida yetarli mablag' yo'q")).toBeInTheDocument();
  });

  it("C1: keshdagi jami eskirgan — oshganda filial kassasi qayta o'qiladi; yangi jami yetsa — to'smaydi", async () => {
    branchesState.data = branchesRow(false);
    cashboxState.response = branchCashbox();
    cashboxRefetch.mockImplementationOnce(async () => ({
      data: { data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 1_500_000 } } },
    }));
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("1200000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
    expect(branchPaymentData()).toEqual(expect.objectContaining({ amount: 1_200_000 }));
    expect(screen.queryByText(/Filial kassasida faqat/)).not.toBeInTheDocument();
    expect(cashboxRefetch).toHaveBeenCalled();
  });

  it("C1: qayta o'qib bo'lmasa — to'smaydi (backend hal qiladi)", async () => {
    branchesState.data = branchesRow(false);
    cashboxState.response = branchCashbox();
    cashboxRefetch.mockImplementationOnce(async () => {
      throw new Error("network");
    });
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("1200000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));
    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
  });

  it("C2: kasr jami — xabarda aniq qoldiq (yaxlitlanmaydi), 1 000 000 to'siladi", async () => {
    branchesState.data = branchesRow(false);
    cashboxState.response = {
      data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 999_999.6 } },
    };
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("1000000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    expect(await screen.findByText(/Filial kassasida faqat 999\s999,6\sso'm bor/)).toBeInTheDocument();
    expect(branchPayment.mutateAsync).not.toHaveBeenCalled();
  });

  it("backend 400 dan keyin filial kassasi va chegara qayta o'qiladi", async () => {
    branchPayment.mutateAsync.mockReset();
    branchPayment.mutateAsync.mockRejectedValue(
      Object.assign(new Error("Bad Request"), {
        response: { status: 400, data: { statusCode: 400, message: "Filial kassasida yetarli mablag' yo'q" } },
      }),
    );
    cashboxState.response = branchCashbox();
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();
    const before = cashboxRefetch.mock.calls.length;

    setAmount("100000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    expect(await screen.findByText("Filial kassasida yetarli mablag' yo'q")).toBeInTheDocument();
    await waitFor(() => expect(cashboxRefetch.mock.calls.length).toBeGreaterThan(before));
  });

  it("sozlama noma'lum (GET /branches qatori yo'q): chegara yo'q", async () => {
    cashboxState.response = branchCashbox();
    openWithoutState("/payments/cash-detail/13?type=branch");
    const user = userEvent.setup();

    setAmount("1200000");
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: RECEIVE_BUTTON }));
    await user.click(within(await findConfirm()).getByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() => expect(branchPayment.mutateAsync).toHaveBeenCalledTimes(1));
  });
});

describe("P0 63HO6cBU — menejer: ?type siz ochilish va kuryer kassasi bitta jami", () => {
  const courierWithSplit = () => ({
    statusCode: 200,
    data: {
      cashbox: {
        id: "60",
        cashbox_type: "couriers",
        user_id: "209",
        balance: 1_280_000,
        balance_cash: 980_000,
        balance_card: 300_000,
      },
      history: [],
      user: { id: "209", name: "Filial kuryeri", role: "courier" },
    },
  });

  beforeEach(() => {
    window.sessionStorage.clear();
    courierPayment.mutateAsync.mockReset();
    courierPayment.mutateAsync.mockResolvedValue(paymentAccepted);
  });
  afterEach(() => {
    cashboxState.response = undefined;
  });

  it("?type va router state yo'q (F5): tur kassadan aniqlanadi — usulsiz forma, so'rovda payment_method yo'q", async () => {
    cashboxState.response = courierWithSplit();
    openWithoutState("/payments/cash-detail/209", manager);

    expect(await screen.findByRole("heading", { name: "Kuryerdan qabul qilish" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /To'lov turi/ })).not.toBeInTheDocument();
    await fillManagerCourierPayment("100000");

    await waitFor(() => expect(courierPayment.mutateAsync).toHaveBeenCalledTimes(1));
    const [{ data }] = courierPaymentCalls();
    expect(Object.keys(data).sort()).toEqual(["amount", "comment", "courier_id", "payment_date"]);
    expect(screen.queryByText("To'lov turini tanlang")).not.toBeInTheDocument();
  });

  it("menejer: kuryer «Kassadagi summa» — bitta jami, naqd / o'tkazma bo'linmasi yo'q; superadmin — avvalgidek", async () => {
    cashboxState.response = courierWithSplit();
    const view = openWithoutState("/payments/cash-detail/209?type=courier", manager);
    expect(await screen.findByText("Kassadagi summa")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /^Kassadagi summa .*naqd/ })).not.toBeInTheDocument();
    view.unmount();

    cashboxState.response = courierDetailResponse({
      cashbox: { id: "70", cashbox_type: "couriers", user_id: "263", balance: 250_000, balance_cash: 200_000, balance_card: 50_000 },
    });
    openWithoutState("/payments/cash-detail/263?type=courier");
    expect(await screen.findByRole("img", { name: /^Kassadagi summa .*naqd/ })).toBeInTheDocument();
  });
});

describe("KRN902pg — cash-detail tarix filtrlari («To'lov usuli», «Karta»)", () => {
  const courier = { role: { id: "263", role: "courier", region: null, name: "Kuryer" } } as never;
  const marketResponse = {
    data: { cashbox: { id: "40", cashbox_type: "markets", user_id: "3", balance: 0 }, user: { name: "Market" }, history: [] },
  };
  const historyParamsList = () => historyState.calls.map((call) => call.params as Record<string, unknown>);

  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  beforeEach(() => {
    cashboxState.calls = [];
    cashboxState.error = undefined;
    cashboxState.failWhen = undefined;
    historyState.calls = [];
    historyState.data = undefined;
    shiftState.shift = OPEN_SHIFT;
  });

  it("TC6: superadmin, kuryer kassasi — URL'dagi usul va karta `cashbox/user` so'roviga ketadi, maydonlar ko'rinadi", () => {
    cashboxState.response = courierDetailResponse();
    openWithoutState("/payments/cash-detail/263?type=courier&payment_method=cash&card_id=none");

    expect(lastCashboxParams()).toEqual(
      expect.objectContaining({ cashbox_type: "couriers", payment_method: "cash", card_id: "none" }),
    );
    expect(screen.getByLabelText("To'lov usuli")).toHaveTextContent("Naqd");
    expect(screen.getByLabelText("Karta")).toHaveTextContent("Belgilanmagan");
  });

  it("TC6: superadmin, market kassasi — tanlov URL'ga yoziladi va so'rovga ketadi; «Filtrlarni tozalash»", async () => {
    cashboxState.response = marketResponse;
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Routes>
          <Route path="/payments/cash-detail/:id" element={<CashDetail />} />
        </Routes>
        <SearchProbe />
      </>,
      { route: "/payments/cash-detail/3?type=market", preloadedState: superadmin },
    );
    const search = () => screen.getByTestId("search").textContent ?? "";

    expect(screen.queryByRole("button", { name: "Filtrlarni tozalash" })).not.toBeInTheDocument();
    await user.click(screen.getByLabelText("To'lov usuli"));
    await user.click(await screen.findByRole("option", { name: "Marketga o'tkazma" }));

    await waitFor(() => expect(search()).toContain("payment_method=click_to_market"));
    expect(search()).toContain("type=market");
    expect(lastCashboxParams()).toEqual(
      expect.objectContaining({ cashbox_type: "markets", payment_method: "click_to_market" }),
    );

    await user.click(screen.getByRole("button", { name: "Filtrlarni tozalash" }));
    await waitFor(() => expect(search()).not.toContain("payment_method"));
    expect(lastCashboxParams()).not.toHaveProperty("payment_method");
  });

  it("superadmin, filial kassasi — «To'lov usuli» bor, «Karta» yo'q (63HO6cBU: filialda karta yo'q)", () => {
    cashboxState.response = { data: { cashbox: { id: "30", cashbox_type: "branch", user_id: "13", balance: 0 } } };
    openWithoutState("/payments/cash-detail/13?type=branch&payment_method=cash&card_id=3");

    expect(screen.getByLabelText("To'lov usuli")).toBeInTheDocument();
    expect(screen.queryByLabelText("Karta")).not.toBeInTheDocument();
    const historyParams = historyParamsList();
    expect(historyParams.length).toBeGreaterThan(0);
    for (const params of historyParams) {
      expect(params).toEqual(expect.objectContaining({ payment_method: "cash" }));
      expect(params).not.toHaveProperty("card_id");
    }
    expect(lastCashboxParams()).not.toHaveProperty("card_id");
  });

  it("menejer, o'z filiali kassasi — «To'lov usuli» bor, «Karta» yo'q", () => {
    openWithoutState("/payments/cash-detail/16?type=branch&payment_method=click", manager);

    expect(screen.getByLabelText("To'lov usuli")).toBeInTheDocument();
    expect(screen.queryByLabelText("Karta")).not.toBeInTheDocument();
    expect(historyParamsList().at(-1)).toEqual(expect.objectContaining({ payment_method: "click" }));
  });

  it("menejer, market kassasi (filial ulushi, tarix yo'q) — filtrlar yo'q va so'rovga ketmaydi", () => {
    cashboxState.response = {
      data: {
        cashbox: { id: null, cashbox_type: "markets", user_id: "3", balance: 100 },
        branch_share: 100,
        payable: 100,
        user: { id: "3", name: "Market" },
        history: [],
      },
    };
    openWithoutState("/payments/cash-detail/3?type=market&payment_method=cash", manager);

    expect(screen.queryByLabelText("To'lov usuli")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Karta")).not.toBeInTheDocument();
    expect(lastCashboxParams()).not.toHaveProperty("payment_method");
  });

  it("TC7: kuryer filial kassasini ko'rganda usul / karta filtrlari yo'q (63HO6cBU)", () => {
    openWithoutState("/payments/cash-detail/13?type=branch&payment_method=cash&card_id=none", courier);

    expect(screen.queryByLabelText("To'lov usuli")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Karta")).not.toBeInTheDocument();
    for (const params of historyParamsList()) {
      expect(params).not.toHaveProperty("payment_method");
      expect(params).not.toHaveProperty("card_id");
    }
    for (const call of cashboxState.calls) {
      expect(call.params).not.toHaveProperty("payment_method");
    }
  });
});

/**
 * HQ «Marketga to'lov» kartasi (Dilshod 2026-12-10, maket 2): SA/admin market kassasida «Berilishi kerak» = TASDIQLANGAN
 * summa (market bosh sahifasidagi bilan bir xil, `sale_amounts`), ostida «Sotilgan buyurtmalar summasi · N ta» va
 * tasdiqlangan ↔ 48 soat kutayotgan chizig'i. «Kassadagi summa» va Naqd / O'tkazma yo'q.
 */
describe("CashDetail — HQ market kartasi: tasdiqlangan va sotilgan (2026-12-10)", () => {
  const admin = { role: { id: "2", role: "admin", region: null, name: "Admin" } } as never;
  const marketResponse = (saleAmounts: unknown) => ({
    statusCode: 200,
    data: {
      cashbox: { id: "40", cashbox_type: "markets", user_id: "3", balance: 2_400_000, balance_cash: 400_000, balance_card: 2_000_000 },
      user: { name: "Yandex market" },
      berilishi_kerak: 2_400_000,
      olinishi_kerak: 0,
      history: [],
      sale_amounts: saleAmounts,
    },
  });
  const AMOUNTS = { sold_net: 1_500_000, sold_count: 3, confirmed: 1_200_000, confirm_hours: 48 };
  const settlementCard = () =>
    (screen.getByRole("heading", { name: "Hisob-kitob holati" }).closest("section") ?? document.body) as HTMLElement;

  beforeEach(() => {
    marketPayment.mutateAsync.mockReset();
    cashboxRefetch.mockClear();
  });
  afterEach(() => {
    cashboxState.response = undefined;
    cashboxState.calls = [];
  });

  it.each([
    ["superadmin", superadmin],
    ["admin", admin],
  ])("%s: katta son — tasdiqlangan, «Sotilgan buyurtmalar summasi · 3 ta», chiziq; kassa va naqd/o'tkazma yo'q", (_role, viewer) => {
    cashboxState.response = marketResponse(AMOUNTS);
    openWithoutState("/payments/cash-detail/3?type=market", viewer);
    const card = settlementCard();

    expect(within(card).getByText("Berilishi kerak · tasdiqlangan")).toBeInTheDocument();
    expect(within(card).getByText(moneyText(1_200_000))).toBeInTheDocument();
    expect(within(card).getByText("Sotilganiga 48 soatdan oshgan, pochta puli ayrilgan")).toBeInTheDocument();
    expect(within(card).getByText("Sotilgan buyurtmalar summasi · 3 ta")).toBeInTheDocument();
    expect(within(card).getByTestId("hq-market-sold")).toHaveTextContent(money(1_500_000));
    expect(within(card).getByRole("meter", { name: "Sotilgan buyurtmalar summasidan tasdiqlangan qismi" })).toHaveAttribute(
      "aria-valuenow",
      "80",
    );
    expect(card).toHaveTextContent(/Tasdiqlangan 80/);
    expect(card).toHaveTextContent(/48 soat kutmoqda 300\D000 so'm/);
    // Eski kassa qatorlari va «Qabul qilinishi kerak 0» yo'q; kassa qoldig'i (2,4 mln) ko'rsatilmaydi.
    expect(screen.queryByText("Kassadagi summa")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /naqd .* o'tkazma/ })).not.toBeInTheDocument();
    expect(within(card).queryByText("Qabul qilinishi kerak")).not.toBeInTheDocument();
    expect(screen.queryByText(moneyText(2_400_000))).not.toBeInTheDocument();
    // Forma izohi ham tasdiqlangan summa.
    expect(screen.getByText(/^Berilishi kerak: 1\D200\D000 so'm$/)).toBeInTheDocument();
  });

  it("⭐ 2026-12-11: filiallar muddati turlicha — izoh va kutish qatori «24–72 soat»", () => {
    cashboxState.response = marketResponse({
      ...AMOUNTS,
      confirm_hours: 72,
      confirm_hours_min: 24,
      confirm_hours_max: 72,
      confirm_enabled: true,
    });
    openWithoutState("/payments/cash-detail/3?type=market");
    const card = settlementCard();

    expect(within(card).getByText("Sotilganiga 24–72 soatdan oshgan, pochta puli ayrilgan")).toBeInTheDocument();
    expect(card).toHaveTextContent(/24–72 soat kutmoqda 300\D000 so'm/);
  });

  it("⭐ 2026-12-11 (ega javobi 1A): market toggle'i o'chiq — katta son «Sotilgan», chiziq va «Tasdiqlangan» yo'q", () => {
    cashboxState.response = marketResponse({ ...AMOUNTS, confirm_enabled: false });
    openWithoutState("/payments/cash-detail/3?type=market");
    const card = settlementCard();

    expect(within(card).getByText("Berilishi kerak · sotilgan")).toBeInTheDocument();
    expect(within(card).getByText(moneyText(1_500_000))).toBeInTheDocument();
    expect(within(card).getByText("3 ta sotilgan buyurtma, pochta puli ayrilgan")).toBeInTheDocument();
    expect(within(card).queryByText("Berilishi kerak · tasdiqlangan")).not.toBeInTheDocument();
    expect(within(card).queryByTestId("hq-market-sale")).not.toBeInTheDocument();
    expect(within(card).queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByText(moneyText(1_200_000))).not.toBeInTheDocument();
    // Forma izohi ham sotilgan summa.
    expect(screen.getByText(/^Berilishi kerak: 1\D500\D000 so'm$/)).toBeInTheDocument();
  });

  it("server summani hisoblay olmadi (`sale_amounts: null`) — «—» va izoh, kassa summasi ko'rsatilmaydi", () => {
    cashboxState.response = marketResponse(null);
    openWithoutState("/payments/cash-detail/3?type=market");
    const card = settlementCard();

    expect(within(card).getByText("—")).toBeInTheDocument();
    expect(within(card).getByText("Summani hisoblab bo'lmadi — sahifani keyinroq qayta oching")).toBeInTheDocument();
    expect(within(card).queryByTestId("hq-market-sale")).not.toBeInTheDocument();
    expect(screen.queryByText("Kassadagi summa")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Berilishi kerak: /)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "To'lash" })).toBeInTheDocument();
  });

  it("sotilgan 0 — chiziq chizilmaydi; market HQ'ga qarzdor bo'lsa «Qabul qilinishi kerak» qatori qoladi", () => {
    cashboxState.response = marketResponse({ sold_net: 0, sold_count: 0, confirmed: 0, confirm_hours: 48 });
    (cashboxState.response as { data: Record<string, unknown> }).data.olinishi_kerak = 35_000;
    openWithoutState("/payments/cash-detail/3?type=market");
    const card = settlementCard();

    expect(within(card).getByText("Sotilgan buyurtmalar summasi · 0 ta")).toBeInTheDocument();
    expect(within(card).queryByRole("meter")).not.toBeInTheDocument();
    expect(within(card).getByText("Qabul qilinishi kerak")).toBeInTheDocument();
  });

  const payMarket = async (amount: string) => {
    const user = userEvent.setup();
    setAmount(amount);
    await chooseMethod("Naqd");
    await user.click(screen.getByRole("button", { name: "To'lash" }));
    const dialog = await findConfirm();
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));
    await waitFor(() => expect(marketPayment.mutateAsync).toHaveBeenCalledTimes(1));
  };

  it("to'lovdan keyin server summasi hali eski (taqsimot fonda) — berilgan pul ikkala summadan mahalliy ayriladi, kassa yana o'qiladi", async () => {
    marketPayment.mutateAsync.mockResolvedValue(paymentAccepted);
    cashboxState.response = marketResponse(AMOUNTS);
    openWithoutState("/payments/cash-detail/3?type=market");

    await payMarket("500000");
    const card = settlementCard();
    await waitFor(() => expect(within(card).getByText(moneyText(700_000))).toBeInTheDocument());
    expect(within(card).getByTestId("hq-market-sold")).toHaveTextContent(money(1_000_000));
    const callsAfterPayment = cashboxRefetch.mock.calls.length;
    expect(callsAfterPayment).toBeGreaterThan(0);
    // Taqsimot tugashi uchun kassa bir necha soniyadan keyin yana o'qiladi.
    await waitFor(() => expect(cashboxRefetch.mock.calls.length).toBeGreaterThan(callsAfterPayment), { timeout: 5000 });
  }, 10_000);

  it("server summasi to'lov bilan birga yangilangan — pul ikki marta ayrilmaydi", async () => {
    marketPayment.mutateAsync.mockImplementation(async () => {
      cashboxState.response = marketResponse({ sold_net: 1_000_000, sold_count: 3, confirmed: 700_000, confirm_hours: 48 });
      return paymentAccepted;
    });
    cashboxState.response = marketResponse(AMOUNTS);
    openWithoutState("/payments/cash-detail/3?type=market");

    await payMarket("500000");
    const card = settlementCard();
    await waitFor(() => expect(within(card).getByText(moneyText(700_000))).toBeInTheDocument());
    expect(within(card).getByTestId("hq-market-sold")).toHaveTextContent(money(1_000_000));
    expect(within(card).queryByText(moneyText(200_000))).not.toBeInTheDocument();
  });

  it("menejer market kassasi o'zgarmagan — «To'lash mumkin», tasdiqlangan kartasi yo'q", () => {
    cashboxState.response = {
      data: {
        cashbox: { id: "40", cashbox_type: "markets", user_id: "3", balance: 900_000 },
        user: { name: "Yandex market" },
        payable: 600_000,
        history: [],
        sale_amounts: AMOUNTS,
      },
    };
    openWithoutState("/payments/cash-detail/3?type=market", manager);
    const card = settlementCard();

    expect(within(card).getByText("To'lash mumkin")).toBeInTheDocument();
    expect(within(card).queryByText("Berilishi kerak · tasdiqlangan")).not.toBeInTheDocument();
    expect(within(card).queryByTestId("hq-market-sale")).not.toBeInTheDocument();
  });
});
