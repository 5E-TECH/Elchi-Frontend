import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/test-utils";
import {
  addToDispatchBasket,
  DISPATCH_BASKET_TTL_MS,
  dispatchBasketStorageKey,
  resetDispatchBaskets,
} from "../../features/dispatch-basket";
import { getActiveScanTarget, resetScanTargets } from "../../shared/lib/scanner/scanTargets";
import DispatchPage from "./index";

const mocks = vi.hoisted(() => ({
  carrierLinks: vi.fn(),
  useGetCouriers: vi.fn(),
  assign: vi.fn(),
  fetchScanDetail: vi.fn(),
  feedback: vi.fn(() => Promise.resolve()),
  branchDetail: vi.fn(),
}));

vi.mock("../../entities/user/api/userApi", () => ({
  useUser: () => ({ useGetCouriers: mocks.useGetCouriers }),
}));

// 2-xil tashqi yetkazuvchilar (`GET integrations/dispatch-carriers` — superadmin, admin, menejer, registrator) — `enabled` bilan.
vi.mock("../../entities/integrations/dispatch", () => ({
  useDispatchCarrierLinks: (enabled: boolean) => ({ data: enabled ? mocks.carrierLinks() : undefined }),
}));

// SA/admin: tanlangan buyurtmalar filiali nomi (`GET branches/:id`) — kuryer oynasi sarlavhasi uchun.
vi.mock("../../entities/branch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../entities/branch")>()),
  useBranchDetail: (id?: string) => ({ data: id ? mocks.branchDetail(id) : undefined }),
}));

vi.mock("../../entities/order/api/orderApi", () => ({
  useOrders: () => ({
    assignCourier: { mutateAsync: mocks.assign, isPending: false },
  }),
}));

vi.mock("../scan/lib/scanResource", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../scan/lib/scanResource")>()),
  fetchScanDetail: mocks.fetchScanDetail,
}));

vi.mock("../../shared/lib/scanner/feedback", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/lib/scanner/feedback")>()),
  playScanFeedback: mocks.feedback,
}));

// Savat qurilmada (ega D2) — testlar bir-biriga savat qoldirmasin.
beforeEach(() => {
  window.localStorage.clear();
  resetDispatchBaskets();
  resetScanTargets();
  mocks.carrierLinks.mockReset();
});

const stateFor = (role: string, user: Record<string, unknown> | null) =>
  ({
    role: { id: `${role}-1`, role, region: null, name: role },
    user: {
      user,
      isAuthenticated: true,
      accessToken: null,
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  }) as never;

// HQ registratori: filial turi HQ, viloyat YO'Q (HQ ning region_id si NULL).
const HQ_SCOPE = { userId: "269", branchId: "1" };
const hqRegistrator = stateFor("registrator", {
  id: "269",
  role: "registrator",
  region_id: null,
  branch: { id: "1", type: "HQ", region_id: null },
});

// Superadmin: filialsiz (savat kaliti — foydalanuvchi + filial yo'q).
const SA_SCOPE = { userId: "1", branchId: null };
const superadmin = stateFor("superadmin", { id: "1", role: "superadmin" });

type CourierItem = { id: string; name: string; phone_number?: string; region?: { name: string } | null };

const couriersResponse = (items: CourierItem[]) => ({
  data: { data: { items } },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
});

const lastCourierQuery = () => {
  const calls = mocks.useGetCouriers.mock.calls;
  return calls[calls.length - 1] as [Record<string, unknown>, boolean | undefined];
};

const orderDetail = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  type: "order",
  data: {
    statusCode: 200,
    data: {
      id,
      status: "received",
      total_price: 185000,
      where_deliver: "address",
      createdAt: "2026-10-06T14:05:00.000Z",
      customer: { name, phone_number: "+998907421836" },
      district: { name: "Chilonzor tumani", region: { name: "Toshkent sh." } },
      market: { name: "Baraka Shop" },
      ...over,
    },
  },
});

/**
 * USB (HID) skaner: tez ketma-ket tugmalar + Enter (`useKeyboardScanner` oynada tinglaydi). Har skandan oldin
 * soat 1 s oldinga suriladi (sahifa darvozasi olib tashlangan — skan auditi #31; soat boshqa testlar uchun).
 */
let clock = 1_000_000;
const scan = async (value: string) => {
  clock += 1000;
  vi.spyOn(Date, "now").mockReturnValue(clock);
  await act(async () => {
    for (const key of value) fireEvent.keyDown(window, { key });
    fireEvent.keyDown(window, { key: "Enter" });
  });
};

describe("DispatchPage — kuryerlar ro'yxati", () => {
  beforeEach(() => {
    mocks.useGetCouriers.mockReturnValue(couriersResponse([{ id: "263", name: "HQ kuryer" }]));
  });

  it("HQ registratori: so'rov yoqilgan, region_id yo'q, faqat faol kuryerlar", () => {
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    const [params, enabled] = lastCourierQuery();
    expect(enabled).toBe(true);
    expect(params).toEqual({ page: 1, limit: 10_000, status: "active" });
    expect(params).not.toHaveProperty("region_id");
  });

  it("viloyati bor menejer ham region_id yubormaydi — backend filialga o'zi cheklaydi", () => {
    renderWithProviders(<DispatchPage />, {
      preloadedState: stateFor("manager", {
        id: "198",
        role: "manager",
        region_id: "12",
        branch: { id: "15", type: "REGIONAL", region_id: "12" },
      }),
    });

    const [params, enabled] = lastCourierQuery();
    expect(enabled).toBe(true);
    expect(params).toEqual({ page: 1, limit: 10_000, status: "active" });
  });

  // revMyIKg: nofaol kuryer SA/admin ro'yxatida ham chiqmaydi (unga biriktirish backendda 400 «Kuryer faol emas»).
  it.each(["superadmin", "admin"])("%s ham faqat faol kuryerlarni so'raydi (status: active)", (role) => {
    renderWithProviders(<DispatchPage />, {
      preloadedState: stateFor(role, { id: "1", role }),
    });

    const [params, enabled] = lastCourierQuery();
    expect(enabled).toBe(true);
    expect(params).toEqual({ page: 1, limit: 10_000, status: "active" });
    expect(params).not.toHaveProperty("region_id");
    expect(params).not.toHaveProperty("branch_id");
  });

  it("superadmin: tanlov oynasida faqat backend qaytargan faol kuryerlar, nofaoli yo'q", async () => {
    // Backend `status: "active"` bo'yicha saralaydi: parametrsiz so'rov nofaol kuryerni ham qaytarardi.
    mocks.useGetCouriers.mockImplementation((params: Record<string, unknown>) =>
      couriersResponse([
        { id: "263", name: "Faol kuryer A" },
        { id: "264", name: "Faol kuryer B" },
        ...(params.status === "active" ? [] : [{ id: "265", name: "Nofaol kuryer" }]),
      ]),
    );
    addToDispatchBasket(SA_SCOPE, BASKET_ORDER);
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: superadmin });

    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    expect(within(dialog).getByRole("radio", { name: /Faol kuryer A/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /Faol kuryer B/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("radio", { name: /Nofaol kuryer/ })).not.toBeInTheDocument();
  });

  it("superadmin: 2-xil yetkazuvchi kuryeri alohida guruhda «Avtomatik jo'natiladi» belgisi bilan, tanlanganda izoh", async () => {
    mocks.useGetCouriers.mockReturnValue(
      couriersResponse([
        { id: "263", name: "Akmal Rasulov" },
        { id: "604", name: "FCargo (LDG) kuryeri" },
      ]),
    );
    mocks.carrierLinks.mockReturnValue(
      new Map([["604", { integrationId: "21", name: "FCargo (LDG)", auto: true, template: "ldg" }]]),
    );
    addToDispatchBasket(SA_SCOPE, BASKET_ORDER);
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: superadmin });

    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    expect(within(dialog).getByText("Kuryerlar")).toBeInTheDocument();
    expect(within(dialog).getByText("Tashqi yetkazuvchilar")).toBeInTheDocument();
    const external = within(dialog).getByRole("radio", { name: /FCargo \(LDG\) kuryeri/ });
    expect(within(dialog).getByText("Avtomatik jo'natiladi")).toBeInTheDocument();
    expect(within(dialog).queryByText(/API'siga yuboriladi/)).not.toBeInTheDocument();

    await user.click(external);
    expect(within(dialog).getByText("1 ta posilka «FCargo (LDG)» API'siga yuboriladi")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /Akmal Rasulov/ }));
    expect(within(dialog).queryByText(/API'siga yuboriladi/)).not.toBeInTheDocument();
  });

  // 2026-12-06 (BE #843): manba `GET integrations/dispatch-carriers` — menejer va registratorga ham ochiq, belgi hammada.
  it.each([
    ["registrator", hqRegistrator, HQ_SCOPE],
    [
      "menejer",
      stateFor("manager", { id: "198", role: "manager", branch: { id: "15", type: "REGIONAL", name: "Urgut filiali" } }),
      { userId: "198", branchId: "15" },
    ],
  ] as const)("%s: 2-xil yetkazuvchi kuryeri ham «Avtomatik jo'natiladi» belgisi va izoh bilan", async (_label, state, scope) => {
    mocks.useGetCouriers.mockReturnValue(
      couriersResponse([
        { id: "263", name: "Akmal Rasulov" },
        { id: "604", name: "FCargo (LDG) kuryeri" },
      ]),
    );
    mocks.carrierLinks.mockReturnValue(
      new Map([["604", { integrationId: "21", name: "FCargo (LDG)", auto: true, template: "ldg" }]]),
    );
    addToDispatchBasket(scope, BASKET_ORDER);
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: state });

    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    expect(within(dialog).getByText("Tashqi yetkazuvchilar")).toBeInTheDocument();
    expect(within(dialog).getByText("Avtomatik jo'natiladi")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /FCargo \(LDG\) kuryeri/ }));
    expect(within(dialog).getByText("1 ta posilka «FCargo (LDG)» API'siga yuboriladi")).toBeInTheDocument();
  });

  // Staging 2026-12-24: SA ro'yxatida 64 ta begona filial kuryeri chiqardi, tanlansa backend 400 berardi.
  it("superadmin: faqat tanlangan buyurtmalar filiali kuryerlari (`branch_id`), oynada filial nomi; bitta kuryerda ham oyna", async () => {
    mocks.assign.mockReset();
    mocks.branchDetail.mockImplementation((id: string) => (id === "14" ? { id: "14", name: "Urgut filiali" } : undefined));
    addToDispatchBasket(SA_SCOPE, { ...BASKET_ORDER, branchId: "14" });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: superadmin });

    expect(lastCourierQuery()[0]).toEqual({ page: 1, limit: 10_000, status: "active", branch_id: "14" });
    expect(mocks.branchDetail).toHaveBeenCalledWith("14");

    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    expect(dialog).toHaveTextContent("Urgut filialining faol kuryerlari · 1 ta");
    expect(within(dialog).getByRole("radio", { name: /HQ kuryer/ })).toBeInTheDocument();
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it("superadmin: turli filial buyurtmalari — ogohlantirish, biriktirish o'chiq; bittasini olib tashlasa — o'sha filial kuryerlari", async () => {
    mocks.branchDetail.mockReturnValue(undefined);
    addToDispatchBasket(SA_SCOPE, { ...BASKET_ORDER, branchId: "14" });
    addToDispatchBasket(SA_SCOPE, { ...BASKET_ORDER, id: "10317", token: "tok-10317", branchId: "9" });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: superadmin });

    expect(await screen.findByText("Buyurtmalar turli filiallarda")).toBeInTheDocument();
    expect(screen.getByText(/tanlanganlar 2 ta filialda/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kuryerga biriktirish — 2 ta" })).toBeDisabled();
    expect(lastCourierQuery()[0]).not.toHaveProperty("branch_id");

    await user.click(screen.getByRole("checkbox", { name: "№EL-110317 ni tanlash" }));
    expect(screen.queryByText("Buyurtmalar turli filiallarda")).not.toBeInTheDocument();
    expect(lastCourierQuery()[0]).toEqual({ page: 1, limit: 10_000, status: "active", branch_id: "14" });
    expect(screen.getByRole("button", { name: "Kuryerga biriktirish — 1 ta" })).toBeEnabled();
  });

  it("menejer: buyurtma filiali `branch_id` sifatida yuborilmaydi (server o'z filialiga cheklaydi), bitta kuryer — oynasiz", async () => {
    mocks.assign.mockReset();
    mocks.assign.mockResolvedValue({});
    const scope = { userId: "198", branchId: "15" };
    addToDispatchBasket(scope, { ...BASKET_ORDER, branchId: "15" });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, {
      preloadedState: stateFor("manager", { id: "198", role: "manager", branch: { id: "15", type: "REGIONAL", name: "Urgut filiali" } }),
    });

    expect(lastCourierQuery()[0]).not.toHaveProperty("branch_id");
    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith({ courier_id: "263", order_ids: ["10316"] }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("superadmin: holat o'zgarib qayta chizilganda ham so'rov faqat faol kuryerlar uchun", async () => {
    addToDispatchBasket(SA_SCOPE, BASKET_ORDER);
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: superadmin });

    const before = mocks.useGetCouriers.mock.calls.length;
    // Tanlovni o'zgartirish sahifani qayta chizadi.
    await user.click(await screen.findByRole("checkbox", { name: "№EL-110316 ni tanlash" }));
    const calls = mocks.useGetCouriers.mock.calls;
    expect(calls.length).toBeGreaterThan(before);
    // Har bir chaqiruvda — eski SA shakli ({ page, limit }, status'siz) hech qachon qaytmaydi.
    for (const [params] of calls) {
      expect(params).toEqual({ page: 1, limit: 10_000, status: "active" });
    }
  });

  it("kuryer bo'lmasa — bo'sh holat matni chiqadi va biriktirish tugmasi o'chiq", () => {
    mocks.useGetCouriers.mockReturnValue(couriersResponse([]));

    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    expect(screen.getByText("Filialda faol kuryer yo'q")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Kuryerga biriktirish/ })).toBeDisabled();
  });

  it("kuryer yo'q: filial nomi bo'lsa — «… filialining faol kuryerlari», menejerga «Foydalanuvchilar» havolasi", () => {
    mocks.useGetCouriers.mockReturnValue(couriersResponse([]));

    renderWithProviders(<DispatchPage />, {
      preloadedState: stateFor("manager", {
        id: "198",
        role: "manager",
        branch: { id: "15", type: "REGIONAL", name: "Urgut filiali" },
      }),
    });

    expect(screen.getByText(/Ro'yxatda faqat Urgut filialining faol kuryerlari ko'rinadi\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Foydalanuvchilar" })).toHaveAttribute("href", "/all-users");
  });

  it("kuryer bor bo'lsa bo'sh holat matni chiqmaydi", () => {
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    expect(screen.queryByText("Filialda faol kuryer yo'q")).not.toBeInTheDocument();
  });

  it("yuklanayotganda yoki xatoda bo'sh holat matni chiqmaydi", () => {
    mocks.useGetCouriers.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() });
    const { unmount } = renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });
    expect(screen.queryByText("Filialda faol kuryer yo'q")).not.toBeInTheDocument();
    unmount();

    mocks.useGetCouriers.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch: vi.fn() });
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });
    expect(screen.queryByText("Filialda faol kuryer yo'q")).not.toBeInTheDocument();
  });

  it("kuryerlar yuklanmasa — sahifa tepasida xato va «Qayta urinish» qayta so'raydi", async () => {
    const refetch = vi.fn();
    mocks.useGetCouriers.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Kuryerlar ro'yxatini yuklab bo'lmadi. Skanerlash mumkin, lekin biriktirish uchun qayta urinib ko'ring.",
    );
    await user.click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Kuryerga biriktirish/ })).toBeDisabled();
  });
});

describe("DispatchPage — skanerlash va biriktirish", () => {
  beforeEach(() => {
    mocks.useGetCouriers.mockReturnValue(couriersResponse([{ id: "263", name: "HQ kuryer" }]));
    mocks.fetchScanDetail.mockReset();
    mocks.assign.mockReset();
    mocks.assign.mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("bo'sh ro'yxat: «Hali buyurtma qo'shilmagan» va skanerlash ko'rsatmasi", () => {
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    expect(screen.getByRole("heading", { level: 1, name: "Kuryerga biriktirish" })).toBeInTheDocument();
    expect(screen.getByText("Hali buyurtma qo'shilmagan")).toBeInTheDocument();
    expect(screen.getByText("Buyurtma QR kodlarini skanerlang")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kuryerga biriktirish — 0 ta" })).toBeDisabled();
  });

  it("USB skaner buyurtmani ro'yxatga qo'shadi va tanlaydi", async () => {
    mocks.fetchScanDetail.mockResolvedValue(orderDetail("10285", "Zarina Mirzayeva"));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");

    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
    expect(mocks.fetchScanDetail).toHaveBeenCalledWith("tok-10285", expect.objectContaining({ fresh: false }));
    expect(screen.getByRole("checkbox", { name: "№EL-110285 ni tanlash" })).toBeChecked();
    expect(screen.getByText("1 ta buyurtma qo'shilgan")).toBeInTheDocument();
    expect(screen.getByText("Qabul qilindi")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kuryerga biriktirish — 1 ta" })).toBeEnabled();
  });

  it("takror skan — ogohlantirish, qayta so'ralmaydi", async () => {
    mocks.fetchScanDetail.mockResolvedValue(orderDetail("10285", "Zarina Mirzayeva"));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();

    // Takror darvozasidan (2,6 s) keyin — ro'yxatda bor buyurtma.
    clock += 5000;
    await scan("tok-10285");

    expect(await screen.findByText("Bu buyurtma allaqachon ro'yxatga qo'shilgan")).toBeInTheDocument();
    expect(mocks.fetchScanDetail).toHaveBeenCalledTimes(1);
  });

  it("paket QR — «Faqat buyurtma QR kodlarini skanerlash mumkin», so'rov yuborilmaydi", async () => {
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("BTB-0412");

    expect(await screen.findByRole("alert")).toHaveTextContent("Faqat buyurtma QR kodlarini skanerlash mumkin");
    expect(mocks.fetchScanDetail).not.toHaveBeenCalled();
  });

  it("begona QR (403 order_not_in_your_branch, #620) — lokal matn (backend matni emas), ro'yxatga qo'shilmaydi", async () => {
    mocks.fetchScanDetail.mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { statusCode: 403, message: "backend matni", data: { reason: "order_not_in_your_branch" } } },
    });
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("ORD-77031");

    expect(await screen.findByRole("alert")).toHaveTextContent("Bu buyurtma sizning filialingizda emas");
    expect(screen.queryByText("backend matni")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /ni tanlash/ })).not.toBeInTheDocument();
  });

  it("Rizo e2e: sotilgan buyurtma savatga qo'shilmaydi — skan paytida aniq o'zbekcha sabab", async () => {
    mocks.fetchScanDetail.mockResolvedValue(orderDetail("588", "Rizo mijozi", { status: "sold" }));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-588");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "№EL-100588 — sotilgan buyurtmani kuryerga biriktirib bo'lmaydi",
    );
    expect(screen.queryByRole("checkbox", { name: "№EL-100588 ni tanlash" })).not.toBeInTheDocument();
    expect(screen.getByText("Hali buyurtma qo'shilmagan")).toBeInTheDocument();
    expect(mocks.feedback).toHaveBeenCalledWith("error", "№EL-100588 — sotilgan buyurtmani kuryerga biriktirib bo'lmaydi");
    expect(window.localStorage.getItem(dispatchBasketStorageKey(HQ_SCOPE))).toBeNull();
  });

  it("bekor qilingan va boshqa mos bo'lmagan holat ham rad etiladi; kutilayotgan buyurtma qo'shiladi", async () => {
    mocks.fetchScanDetail
      .mockResolvedValueOnce(orderDetail("601", "Bekor mijoz", { status: "cancelled" }))
      .mockResolvedValueOnce(orderDetail("602", "Yo'ldagi mijoz", { status: "on the road" }))
      .mockResolvedValueOnce(orderDetail("603", "Kutayotgan mijoz", { status: "waiting" }));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-601");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "№EL-100601 — bekor qilingan buyurtmani kuryerga biriktirib bo'lmaydi",
    );

    await scan("tok-602");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "№EL-100602 — «Yo'lda» holatidagi buyurtmani kuryerga biriktirib bo'lmaydi. Faqat yangi, qabul qilingan yoki kutilayotgan buyurtma biriktiriladi",
    );

    await scan("tok-603");
    expect(await screen.findByRole("checkbox", { name: "№EL-100603 ni tanlash" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "№EL-100601 ni tanlash" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "№EL-100602 ni tanlash" })).not.toBeInTheDocument();
  });

  it("noma'lum sababli xato — avvalgidek backend matni", async () => {
    mocks.fetchScanDetail.mockRejectedValue({ response: { status: 400, data: { message: "Buyurtma bekor qilingan" } } });
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("ORD-77032");

    expect(await screen.findByRole("alert")).toHaveTextContent("Buyurtma bekor qilingan");
  });

  it("skan auditi #31/#63: xato bergan kod darhol qayta skanerlansa — jim emas, qayta so'raladi", async () => {
    mocks.fetchScanDetail
      .mockRejectedValueOnce({ isAxiosError: true, code: "ERR_NETWORK", request: {} })
      .mockResolvedValueOnce(orderDetail("10285", "Zarina Mirzayeva"));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    expect(await screen.findByRole("alert")).toHaveTextContent("Internet aloqasi yo'q");
    // Soat surilmaydi — avval 2,6 s takror oynasi va 600 ms pauza skanni ovozsiz yutardi.
    clock -= 1000;
    await scan("tok-10285");

    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
    expect(mocks.fetchScanDetail).toHaveBeenCalledTimes(2);
  });

  it("xatodan darhol keyin skanerlangan BOSHQA posilka ham qabul qilinadi (600 ms pauza yo'q)", async () => {
    mocks.fetchScanDetail
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 404, data: { message: "Buyurtma topilmadi" } } })
      .mockResolvedValueOnce(orderDetail("10286", "Ali Valiyev"));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-404");
    expect(await screen.findByRole("alert")).toHaveTextContent("Buyurtma topilmadi");
    clock -= 1000;
    await scan("tok-10286");

    expect(await screen.findByText("№EL-110286")).toBeInTheDocument();
  });

  it("#55: 5xx / 429 — backend matni yoki «topilmadi» emas, sababi bilan", async () => {
    mocks.fetchScanDetail
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 504, data: { message: "Gateway Timeout" } } })
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 429, data: { message: "ThrottlerException" } } });
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-504");
    expect(await screen.findByRole("alert")).toHaveTextContent("Server xatosi (504)");
    await scan("tok-429");
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Juda tez skanerlanmoqda — bir soniya kuting va qayta skanerlang"),
    );
  });

  it("tekshirilayotgan kodning qayta o'qilishi — «tekshirilmoqda» signali, ikkinchi so'rov yo'q", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    mocks.fetchScanDetail.mockReturnValue(new Promise((done) => (resolve = done)));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    await scan("tok-10285");

    expect(mocks.feedback).toHaveBeenCalledWith("duplicate", "Bu buyurtma hali tekshirilmoqda — natijani kuting", undefined, {
      voice: false,
    });
    expect(mocks.fetchScanDetail).toHaveBeenCalledTimes(1);
    await act(async () => resolve(orderDetail("10285", "Zarina Mirzayeva")));
    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
  });

  it("tekshiruv ketayotganda «N ta buyurtma tekshirilmoqda...» va biriktirish o'chiq", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    mocks.fetchScanDetail.mockReturnValue(new Promise((done) => (resolve = done)));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");

    expect(await screen.findByText("1 ta buyurtma tekshirilmoqda...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Kuryerga biriktirish/ })).toBeDisabled();

    await act(async () => resolve(orderDetail("10285", "Zarina Mirzayeva")));
    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
    expect(screen.queryByText("1 ta buyurtma tekshirilmoqda...")).not.toBeInTheDocument();
  });

  it("bitta kuryer — oynasiz to'g'ridan-to'g'ri biriktiriladi, biriktirilganlar ro'yxatdan olinadi", async () => {
    const user = userEvent.setup();
    mocks.fetchScanDetail.mockResolvedValue(orderDetail("10285", "Zarina Mirzayeva"));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith({ courier_id: "263", order_ids: ["10285"] }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByText("1 ta buyurtma HQ kuryerga biriktirildi")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("№EL-110285")).not.toBeInTheDocument());
  });

  it("bir nechta kuryer — oyna: tanlangach biriktiradi, tanlanmagan buyurtma ro'yxatda qoladi", async () => {
    mocks.useGetCouriers.mockReturnValue(
      couriersResponse([
        { id: "263", name: "Jasur Tursunov", phone_number: "+998904121855", region: { name: "Toshkent sh." } },
        { id: "264", name: "Sherzod Komilov", phone_number: "+998932204710", region: null },
      ]),
    );
    mocks.fetchScanDetail.mockImplementation(async (token: string) =>
      token === "tok-1" ? orderDetail("10285", "Zarina Mirzayeva") : orderDetail("10282", "Jahongir Alimov"),
    );
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-1");
    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
    await scan("tok-2");
    expect(await screen.findByText("№EL-110282")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "№EL-110282 ni tanlash" }));

    await user.click(screen.getByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    expect(dialog).toHaveTextContent("1 ta buyurtma shu kuryerga biriktiriladi");
    const submit = within(dialog).getByRole("button", { name: "Biriktirish — 1 ta" });
    expect(submit).toBeDisabled();

    // Qidiruv — yuklangan ro'yxat ichida, telefon raqami bo'yicha ham.
    await user.type(within(dialog).getByRole("searchbox", { name: "Kuryerni qidirish" }), "220 47");
    expect(within(dialog).queryByRole("radio", { name: /Jasur Tursunov/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /Sherzod Komilov/ }));
    await user.click(submit);

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith({ courier_id: "264", order_ids: ["10285"] }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("1 ta buyurtma Sherzod Komilovga biriktirildi")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("№EL-110285")).not.toBeInTheDocument());
    expect(screen.getByText("№EL-110282")).toBeInTheDocument();
  });

  it("kuryer oynasi: qidiruv tanlangan kuryerni yashirsa — «Biriktirish» o'chadi, so'rov ketmaydi", async () => {
    mocks.useGetCouriers.mockReturnValue(
      couriersResponse([
        { id: "263", name: "Jasur Tursunov" },
        { id: "264", name: "Sherzod Komilov" },
      ]),
    );
    mocks.fetchScanDetail.mockResolvedValue(orderDetail("10285", "Zarina Mirzayeva"));
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    const submit = within(dialog).getByRole("button", { name: "Biriktirish — 1 ta" });
    await user.click(within(dialog).getByRole("radio", { name: /Jasur Tursunov/ }));
    expect(submit).toBeEnabled();

    await user.click(within(dialog).getByRole("searchbox", { name: "Kuryerni qidirish" }));
    await user.paste("Sherzod");
    expect(within(dialog).queryByRole("radio", { name: /Jasur Tursunov/ })).not.toBeInTheDocument();
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(mocks.assign).not.toHaveBeenCalled();

    await user.clear(within(dialog).getByRole("searchbox", { name: "Kuryerni qidirish" }));
    expect(within(dialog).getByRole("radio", { name: /Jasur Tursunov/ })).toBeChecked();
    expect(submit).toBeEnabled();
  });

  it("biriktirish xatosi — xato xabari, oyna ochiq qoladi, ro'yxat o'zgarmaydi", async () => {
    mocks.useGetCouriers.mockReturnValue(
      couriersResponse([
        { id: "263", name: "Jasur Tursunov" },
        { id: "264", name: "Sherzod Komilov" },
      ]),
    );
    mocks.fetchScanDetail.mockResolvedValue(orderDetail("10285", "Zarina Mirzayeva"));
    mocks.assign.mockRejectedValue({ response: { data: { message: "Buyurtma kuryerga biriktirib bo'lmaydi" } } });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    await user.click(within(dialog).getByRole("radio", { name: /Jasur Tursunov/ }));
    await user.click(within(dialog).getByRole("button", { name: "Biriktirish — 1 ta" }));

    expect(await screen.findByText("Buyurtma kuryerga biriktirib bo'lmaydi")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Kuryerni tanlang" })).toBeInTheDocument();
    expect(screen.getByText("№EL-110285")).toBeInTheDocument();
  });

  it("qisman biriktirildi: yozilmay qolgani savatda qoladi; javob kechiksa — xato emas, savat turadi", async () => {
    mocks.useGetCouriers.mockReturnValue(couriersResponse([{ id: "263", name: "Jasur Tursunov" }]));
    mocks.fetchScanDetail
      .mockResolvedValueOnce(orderDetail("10285", "Zarina Mirzayeva"))
      .mockResolvedValueOnce(orderDetail("588", "Ali Valiyev"));
    mocks.assign
      .mockRejectedValueOnce({ response: { status: 504, data: { message: "upstream" } } })
      .mockResolvedValueOnce({ data: { assigned_order_ids: ["10285"], failed: [{ order_id: "588", reason: "changed", message: "x" }] } });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    await scan("tok-588");
    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 2 ta" }));
    expect(await screen.findByText("Javob kechikdi — natija noma'lum")).toBeInTheDocument();
    expect(screen.getByText("№EL-110285")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Kuryerga biriktirish — 2 ta" }));
    expect(await screen.findByText("1 ta buyurtma biriktirildi, 1 tasi biriktirilmadi")).toBeInTheDocument();
    expect(screen.getByText(/№EL-100588 — shu orada boshqa xodim o'zgartirdi\. Ular savatda qoldi/)).toBeInTheDocument();
    expect(screen.queryByText("№EL-110285")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kuryerga biriktirish — 1 ta" })).toBeInTheDocument();
  });

  it("⭐ savatda qolib ketgan sotilgan buyurtma — o'zi chiqariladi, sababi aytiladi; qolgani savatda va qayta biriktiriladi", async () => {
    mocks.useGetCouriers.mockReturnValue(
      couriersResponse([
        { id: "263", name: "Jasur Tursunov" },
        { id: "264", name: "Sherzod Komilov" },
      ]),
    );
    mocks.fetchScanDetail
      .mockResolvedValueOnce(orderDetail("10285", "Zarina Mirzayeva"))
      .mockResolvedValueOnce(orderDetail("588", "Ali Valiyev"));
    mocks.assign.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          statusCode: 400,
          message: "Buyurtma №EL-100588 holati mos emas",
          data: { reason: "orders_not_assignable", details: { order_ids: ["588"], statuses: ["sold"] } },
        },
      },
    });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    await scan("tok-588");
    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 2 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    await user.click(within(dialog).getByRole("radio", { name: /Jasur Tursunov/ }));
    await user.click(within(dialog).getByRole("button", { name: "Biriktirish — 2 ta" }));

    // Izoh oynaning ICHIDA: toast «Biriktirish» tugmasini yopib qo'yardi.
    expect(await within(dialog).findByText("1 ta buyurtma savatdan chiqarildi")).toBeInTheDocument();
    expect(
      screen.getAllByText(/Kuryerga biriktirib bo'lmaydi: №EL-100588 — .+\. Qolgan 1 ta buyurtma hali biriktirilmadi/),
    ).toHaveLength(1);
    expect(screen.queryByText("№EL-100588")).not.toBeInTheDocument();
    expect(screen.getByText("№EL-110285")).toBeInTheDocument();

    // Kuryer tanlovi turibdi — foydalanuvchi qayta bosadi, so'rovda faqat yaroqli buyurtma.
    await user.click(within(dialog).getByRole("button", { name: "Biriktirish — 1 ta" }));
    await waitFor(() => expect(mocks.assign).toHaveBeenLastCalledWith({ courier_id: "263", order_ids: ["10285"] }));
    await waitFor(() => expect(screen.queryByText("1 ta buyurtma savatdan chiqarildi")).not.toBeInTheDocument());
  });

  it("izohdan keyin oyna yopilsa — izoh sahifada qoladi, oyna qayta ochilsa — eskisi ko'rinmaydi", async () => {
    mocks.useGetCouriers.mockReturnValue(
      couriersResponse([
        { id: "263", name: "Jasur Tursunov" },
        { id: "264", name: "Sherzod Komilov" },
      ]),
    );
    mocks.fetchScanDetail
      .mockResolvedValueOnce(orderDetail("10285", "Zarina Mirzayeva"))
      .mockResolvedValueOnce(orderDetail("588", "Ali Valiyev"));
    mocks.assign.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { data: { reason: "orders_not_assignable", details: { order_ids: ["588"], statuses: ["sold"] } } },
      },
    });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-10285");
    await scan("tok-588");
    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 2 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    await user.click(within(dialog).getByRole("radio", { name: /Jasur Tursunov/ }));
    await user.click(within(dialog).getByRole("button", { name: "Biriktirish — 2 ta" }));
    await within(dialog).findByText("1 ta buyurtma savatdan chiqarildi");

    await user.click(within(dialog).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("1 ta buyurtma savatdan chiqarildi")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    expect(screen.queryByText("1 ta buyurtma savatdan chiqarildi")).not.toBeInTheDocument();
  });

  it("savatdagi hamma buyurtma eskirgan — savat bo'shaydi, kuryer oynasi yopiladi", async () => {
    mocks.useGetCouriers.mockReturnValue(
      couriersResponse([
        { id: "263", name: "Jasur Tursunov" },
        { id: "264", name: "Sherzod Komilov" },
      ]),
    );
    mocks.fetchScanDetail.mockResolvedValue(orderDetail("588", "Ali Valiyev"));
    mocks.assign.mockRejectedValue({
      response: {
        status: 404,
        data: { data: { reason: "orders_not_assignable", details: { order_ids: ["588"], statuses: ["deleted"] } } },
      },
    });
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-588");
    await user.click(await screen.findByRole("button", { name: "Kuryerga biriktirish — 1 ta" }));
    const dialog = await screen.findByRole("dialog", { name: "Kuryerni tanlang" });
    await user.click(within(dialog).getByRole("radio", { name: /Jasur Tursunov/ }));
    await user.click(within(dialog).getByRole("button", { name: "Biriktirish — 1 ta" }));

    expect(await screen.findByText("Kuryerga biriktirib bo'lmaydi: №EL-100588 — topilmadi.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText("№EL-100588")).not.toBeInTheDocument();
  });

  it("`/scan/:token` savatga qo'shgan buyurtma sahifada tanlangan holda turadi — qayta so'ralmaydi", async () => {
    addToDispatchBasket(HQ_SCOPE, {
      id: "10316",
      token: "tok-10316",
      market: "Nur Elektronika",
      name: "Aziz Rahimov",
      phone: null,
      district: "Pastdarg'om tumani",
      region: null,
      amount: 232500,
      deliveryKind: "home",
      createdAt: null,
      status: "received",
    });
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    expect(await screen.findByText("№EL-110316")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "№EL-110316 ni tanlash" })).toBeChecked();
    expect(mocks.fetchScanDetail).not.toHaveBeenCalled();
  });

  it("savat qurilmada saqlanadi: sahifa qayta ochilganda buyurtmalar va tanlov joyida", async () => {
    mocks.fetchScanDetail.mockImplementation(async (token: string) =>
      token === "tok-1" ? orderDetail("10285", "Zarina Mirzayeva") : orderDetail("10282", "Jahongir Alimov"),
    );
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-1");
    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
    await scan("tok-2");
    expect(await screen.findByText("№EL-110282")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "№EL-110282 ni tanlash" }));
    unmount();

    // Yangi sessiya (sahifa yangilandi): xotira tozalangan, savat qurilmadan o'qiladi.
    resetDispatchBaskets();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "№EL-110285 ni tanlash" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "№EL-110282 ni tanlash" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Kuryerga biriktirish — 1 ta" })).toBeEnabled();
  });

  it("savat boshqa foydalanuvchi yoki filialga ko'rinmaydi, eskirgan yozuv tashlanadi", async () => {
    const stale = Date.now() - DISPATCH_BASKET_TTL_MS - 60_000;
    window.localStorage.setItem(
      dispatchBasketStorageKey(HQ_SCOPE),
      JSON.stringify({ items: [{ order: { id: "10200", token: "tok-old" }, selected: true, addedAt: stale }] }),
    );
    addToDispatchBasket({ userId: "269", branchId: "2" }, { ...BASKET_ORDER, id: "10201", token: "tok-other-branch" });
    addToDispatchBasket({ userId: "300", branchId: "1" }, { ...BASKET_ORDER, id: "10202", token: "tok-other-user" });

    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    expect(screen.getByText("Hali buyurtma qo'shilmagan")).toBeInTheDocument();
    expect(screen.queryByText("№EL-110200")).not.toBeInTheDocument();
    expect(screen.queryByText("№EL-110201")).not.toBeInTheDocument();
    expect(screen.queryByText("№EL-110202")).not.toBeInTheDocument();
    // Eskirgani qurilmadan ham olib tashlandi.
    await waitFor(() => expect(window.localStorage.getItem(dispatchBasketStorageKey(HQ_SCOPE))).toBeNull());
  });

  it("qatordan olib tashlash va «Tanlovni bekor qilish»", async () => {
    mocks.fetchScanDetail.mockImplementation(async (token: string) =>
      token === "tok-1" ? orderDetail("10285", "Zarina Mirzayeva") : orderDetail("10282", "Jahongir Alimov"),
    );
    const user = userEvent.setup();
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await scan("tok-1");
    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
    await scan("tok-2");
    expect(await screen.findByText("№EL-110282")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tanlovni bekor qilish" }));
    expect(screen.getByRole("button", { name: "Kuryerga biriktirish — 0 ta" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "№EL-110285 ni ro'yxatdan olib tashlash" }));
    expect(screen.queryByText("№EL-110285")).not.toBeInTheDocument();
    expect(screen.getByText("1 ta buyurtma qo'shilgan")).toBeInTheDocument();
  });
});

const BASKET_ORDER = {
  id: "10316",
  token: "tok-10316",
  market: null,
  name: "Aziz Rahimov",
  phone: null,
  district: null,
  region: null,
  amount: 0,
  deliveryKind: null,
  createdAt: null,
  status: null,
} as const;

describe("DispatchPage — kamera (markaziy «Skaner» tugmasi)", () => {
  beforeEach(() => {
    mocks.useGetCouriers.mockReturnValue(couriersResponse([{ id: "263", name: "HQ kuryer" }]));
    mocks.fetchScanDetail.mockReset();
  });

  const target = () => {
    const active = getActiveScanTarget();
    if (!active) throw new Error("kamera maqsadi yo'q");
    return active;
  };

  it("maqsad: «Biriktirish · <filial> · savatda N ta», hisoblagich, sahifada «Kamera» tugmasi yo'q", () => {
    renderWithProviders(<DispatchPage />, {
      preloadedState: stateFor("manager", {
        id: "198",
        role: "manager",
        branch: { id: "15", type: "REGIONAL", name: "Urgut filiali" },
      }),
    });

    expect(target()).toMatchObject({
      id: "dispatch",
      title: "Biriktirish",
      context: "Urgut filiali · savatda 0 ta",
      hint: "Buyurtma yorlig'idagi QR kodni ramkaga oling",
      progress: { done: 0, label: "ta skanerlandi · 0 tasi tanlangan" },
      finish: { label: "Tugatish" },
    });
    expect(screen.queryByRole("button", { name: /Kamera/ })).not.toBeInTheDocument();
  });

  it("kamera skani USB bilan bir handler: buyurtma savatga qo'shiladi, ro'yxatda «Bekor qilish» savatdan oladi", async () => {
    mocks.fetchScanDetail.mockResolvedValue(orderDetail("10285", "Zarina Mirzayeva"));
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await act(async () => {
      await target().onScan("tok-10285", "camera");
    });

    expect(await screen.findByText("№EL-110285")).toBeInTheDocument();
    expect(mocks.fetchScanDetail).toHaveBeenCalledWith("tok-10285", expect.objectContaining({ fresh: false }));
    // «Ovozli xabar»: savatga qo'shildi — ekrandagi «Qo'shildi» bilan bir xil (2026-12-08).
    expect(mocks.feedback).toHaveBeenLastCalledWith("success", "Qo'shildi №EL-110285", undefined, { voice: "added" });
    await waitFor(() => expect(target().progress).toMatchObject({ done: 1, label: "ta skanerlandi · 1 tasi tanlangan" }));
    expect(target().context).toBe("Savatda 1 ta");
    expect(target().list?.[0]).toMatchObject({
      key: "order:10285",
      title: "№EL-110285 · Zarina Mirzayeva",
      tone: "success",
    });

    act(() => target().list![0].onUndo!());
    await waitFor(() => expect(screen.queryByText("№EL-110285")).not.toBeInTheDocument());
    expect(target().list).toEqual([]);
  });

  it("paket QR — rad etiladi: ro'yxatda «Paket … · Rad etildi», savatga kirmaydi, so'rov yo'q", async () => {
    renderWithProviders(<DispatchPage />, { preloadedState: hqRegistrator });

    await act(async () => {
      await target().onScan("BTB-0418", "manual");
    });

    expect(mocks.fetchScanDetail).not.toHaveBeenCalled();
    expect(mocks.feedback).toHaveBeenLastCalledWith(
      "error",
      "Noto'g'ri QR turi — buyurtma yorlig'idagi QR kodni skanerlang",
      undefined,
      { voice: "invalid" },
    );
    await waitFor(() =>
      expect(target().list?.[0]).toMatchObject({
        title: "Paket BTB-0418",
        subtitle: "Rad etildi · buyurtma QR kodi emas",
        tone: "danger",
      }),
    );
    expect(target().progress?.done).toBe(0);
  });
});
