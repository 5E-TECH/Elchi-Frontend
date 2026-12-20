import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import type { Branch } from "../../../entities/branch";
import MailDetailPage from "./index";

const mocks = vi.hoisted(() => ({
  getDispatchDestinations: vi.fn(),
  getPostCourierDestinations: vi.fn(),
  dispatchCourierMutateAsync: vi.fn(),
  getBranches: vi.fn(),
  getActiveManagerBranchIds: vi.fn(),
  useMailDetail: vi.fn(),
  useRefusedByPostId: vi.fn(),
  dispatchMutateAsync: vi.fn(),
  receivePostMutateAsync: vi.fn(),
  receiveCanceledMutateAsync: vi.fn(),
  returnCanceledMutateAsync: vi.fn(),
}));

vi.mock("../../../entities/branch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../entities/branch")>()),
  getDispatchDestinations: mocks.getDispatchDestinations,
  getBranches: mocks.getBranches,
  getActiveManagerBranchIds: mocks.getActiveManagerBranchIds,
}));

vi.mock("../../../entities/mails", () => ({
  useMails: () => ({ useGetRefusedMailsCourierByPostId: mocks.useRefusedByPostId }),
  useMailDetail: mocks.useMailDetail,
  useReceivePost: () => ({ mutateAsync: mocks.receivePostMutateAsync, isPending: false }),
  useRequestOrderReturn: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useReceiveCanceledPost: () => ({ mutateAsync: mocks.receiveCanceledMutateAsync, isPending: false }),
  useReturnCanceledOrders: () => ({ mutateAsync: mocks.returnCanceledMutateAsync, isPending: false }),
  useDeleteOrdersFromPost: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDispatchPostToBranch: () => ({
    mutateAsync: mocks.dispatchMutateAsync,
    isPending: false,
    reset: vi.fn(),
  }),
  useDispatchPostToCourier: () => ({
    mutateAsync: mocks.dispatchCourierMutateAsync,
    isPending: false,
    reset: vi.fn(),
  }),
  getPostCourierDestinations: mocks.getPostCourierDestinations,
}));

vi.mock("../../../entities/batch", () => ({
  useBatchRemainingDetail: () => ({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() }),
  useSendTransferBatch: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("../../../entities/orders", () => ({
  useOrders: () => ({ SendToPost: { mutateAsync: vi.fn(), isPending: false } }),
}));

vi.mock("../../../shared/lib/useOrderQrScanner", () => ({
  useOrderQrScanner: () => undefined,
}));

// Jadval o'rniga yengil stub: sahifa mantig'i (tanlash → tugma → modal) tekshiriladi.
vi.mock("./ui/OrdersTable", () => ({
  default: ({
    orders,
    onToggleAll,
    search,
  }: {
    orders: Array<{ id: string }>;
    onToggleAll: () => void;
    search?: { value: string; visible: Array<{ id: string }> };
  }) => (
    <div>
      <span data-testid="orders-count">{orders.length}</span>
      <span data-testid="search-state">{search ? `${search.value}:${search.visible.length}` : "none"}</span>
      <button type="button" onClick={onToggleAll}>
        test-select-all
      </button>
    </div>
  ),
}));

const POST_ID = "7";
const REGION_ID = "12";

const order = (id: string, status = "received") => ({
  id,
  status,
  region_id: REGION_ID,
  where_deliver: "address",
  total_price: 100000,
  district: { id: "5", name: "Guliston", region_id: REGION_ID, region: { name: "Sirdaryo" } },
});

const branch15: Branch = {
  id: "15",
  name: "E2E Filial Sirdaryo",
  type: "REGIONAL",
  status: "active",
  has_manager: true,
  manager: { id: "300", name: "Sirdaryo menejeri" },
  manager_id: "300",
  phone_number: "+998903009002",
  region: { id: REGION_ID, name: "Sirdaryo" },
  district: { id: "", name: "—" },
  address: "—",
  employees_count: 0,
  created_at: "2026-10-01T00:00:00.000Z",
};

const destinations = (items: Branch[]) => ({ data: items, total: items.length, page: 1, limit: 10 });

const hqCourier = {
  courier_user_id: "77",
  name: "Ali Valiyev",
  phone: "+998901234567",
  region_match: "listed" as const,
  carrier_name: "BeePost",
  carrier_active: true,
};

const courierDestinations = (couriers: (typeof hqCourier)[] = []) => ({
  post_id: POST_ID,
  region_id: REGION_ID,
  is_hq_region: false,
  couriers,
  carrier_lookup_failed: false,
});

const stateFor = (role: string, branchType?: string) =>
  ({
    role: { id: `${role}-1`, role, region: null, name: role },
    user: {
      user: { id: `${role}-1`, role, ...(branchType ? { branch: { id: "1", type: branchType } } : {}) },
      isAuthenticated: true,
      accessToken: null,
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  }) as never;

const renderPage = (preloadedState: never, route = `/mails/${POST_ID}`) =>
  renderWithProviders(
    <Routes>
      <Route path="/mails/:id" element={<MailDetailPage />} />
      <Route path="*" element={<div data-testid="navigated-away" />} />
    </Routes>,
    { route, preloadedState },
  );

const selectAllAndSend = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "test-select-all" }));
  await user.click(screen.getByRole("button", { name: /Pochtani jo'natish/ }));
};

describe("MailDetailPage — pochtani jo'natish (filial yoki HQ kuryeri)", () => {
  beforeEach(() => {
    mocks.useMailDetail.mockImplementation((postId: string) => ({
      data: postId ? { data: { allOrdersByPostId: [order("101"), order("102")] } } : undefined,
      isLoading: false,
      isError: false,
      refetch: vi.fn().mockResolvedValue({ data: { data: { allOrdersByPostId: [] } } }),
    }));
    mocks.useRefusedByPostId.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mocks.getDispatchDestinations.mockResolvedValue(destinations([branch15]));
    mocks.getPostCourierDestinations.mockResolvedValue(courierDestinations());
    mocks.dispatchMutateAsync.mockResolvedValue({ statusCode: 200 });
    mocks.dispatchCourierMutateAsync.mockResolvedValue({ statusCode: 200 });
  });

  it("HQ registratori: faqat getDispatchDestinations chaqiriladi, modal filialni ko'rsatadi, submit dispatch qiladi", async () => {
    const user = userEvent.setup();
    renderPage(stateFor("registrator", "HQ"));

    await selectAllAndSend(user);

    await waitFor(() => expect(mocks.getDispatchDestinations).toHaveBeenCalledTimes(1));
    expect(mocks.getDispatchDestinations).toHaveBeenCalledWith({ region_id: REGION_ID });
    // Ikkala ro'yxat bir bosishda parallel olinadi.
    expect(mocks.getPostCourierDestinations).toHaveBeenCalledTimes(1);
    expect(mocks.getPostCourierDestinations).toHaveBeenCalledWith(POST_ID);
    expect(mocks.getBranches).not.toHaveBeenCalled();
    expect(mocks.getActiveManagerBranchIds).not.toHaveBeenCalled();

    const dialog = await screen.findByRole("dialog", { name: "Manzilni tanlang" });
    expect(within(dialog).getByText("2 ta buyurtma tanlangan filialga jo'natiladi")).toBeInTheDocument();
    expect(within(dialog).getByRole("group", { name: "Sirdaryo viloyatidagi faol filiallar" })).toBeInTheDocument();
    const submit = within(dialog).getByRole("button", { name: "Filialga jo'natish — 2 ta" });
    expect(submit).toBeDisabled();
    await user.click(within(dialog).getByRole("radio", { name: /E2E Filial Sirdaryo/ }));
    expect(within(dialog).getByRole("radio", { name: /E2E Filial Sirdaryo/ })).toBeChecked();
    await user.click(submit);

    await waitFor(() =>
      expect(mocks.dispatchMutateAsync).toHaveBeenCalledWith({
        postId: POST_ID,
        payload: { destinationBranchId: "15", orderIds: ["101", "102"] },
      }),
    );
  });

  it("superadmin uchun jo'natish yo'li ishlaydi", async () => {
    const user = userEvent.setup();
    renderPage(stateFor("superadmin"));

    await selectAllAndSend(user);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("E2E Filial Sirdaryo")).toBeInTheDocument();
    expect(mocks.getDispatchDestinations).toHaveBeenCalledWith({ region_id: REGION_ID });
  });

  it.each(["REGIONAL", "HYBRID", "PICKUP"])(
    "%s registratorida jo'natish tugmasi va modal yo'q (server doim 403 berardi)",
    (branchType) => {
      renderPage(stateFor("registrator", branchType));

      expect(screen.getByTestId("orders-count")).toHaveTextContent("2");
      expect(screen.queryByRole("button", { name: /Pochtani jo'natish/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Pochtani qabul qilish/ })).not.toBeInTheDocument();
      expect(mocks.getDispatchDestinations).not.toHaveBeenCalled();
    },
  );

  it("sahifa ochilganda manzil ro'yxatlari so'ralmaydi — faqat «Pochtani jo'natish» bosilganda", async () => {
    const user = userEvent.setup();
    renderPage(stateFor("superadmin"));
    await user.click(screen.getByRole("button", { name: "test-select-all" }));
    expect(mocks.getDispatchDestinations).not.toHaveBeenCalled();
    expect(mocks.getPostCourierDestinations).not.toHaveBeenCalled();
  });

  it("backend rad etsa (ikkalasi) — backend xabari ko'rinadi", async () => {
    const user = userEvent.setup();
    const forbidden = { response: { status: 403, data: { message: "Pochta jo'natish uchun ruxsat yo'q" } } };
    mocks.getDispatchDestinations.mockRejectedValue(forbidden);
    mocks.getPostCourierDestinations.mockRejectedValue(forbidden);
    renderPage(stateFor("registrator", "HQ"));

    await selectAllAndSend(user);

    expect(await screen.findByText("Pochta jo'natish uchun ruxsat yo'q")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("xabarsiz xatoda — 'Filiallarni yuklab bo'lmadi'", async () => {
    const user = userEvent.setup();
    mocks.getDispatchDestinations.mockRejectedValue({});
    renderPage(stateFor("registrator", "HQ"));

    await selectAllAndSend(user);

    expect(await screen.findByText("Filiallarni yuklab bo'lmadi.")).toBeInTheDocument();
  });

  it("viloyatda mos filial ham, HQ kuryeri ham bo'lmasa — xabar, modal ochilmaydi", async () => {
    const user = userEvent.setup();
    mocks.getDispatchDestinations.mockResolvedValue(
      destinations([{ ...branch15, id: "16", region: { id: "99", name: "Boshqa" } }]),
    );
    renderPage(stateFor("registrator", "HQ"));

    await selectAllAndSend(user);

    expect(await screen.findByText("Bu viloyatda faol filial ham, bosh ofis kuryeri ham yo'q.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("filial yo'q, HQ kuryeri bor — oyna kuryer tabida ochiladi; tasdiqdan keyin POST dispatch-to-courier", async () => {
    const user = userEvent.setup();
    mocks.getDispatchDestinations.mockResolvedValue(destinations([]));
    mocks.getPostCourierDestinations.mockResolvedValue(courierDestinations([hqCourier]));
    renderPage(stateFor("superadmin"));

    await selectAllAndSend(user);

    const dialog = await screen.findByRole("dialog", { name: "Manzilni tanlang" });
    const tabs = within(dialog).getByRole("radiogroup", { name: "Manzil turi" });
    expect(within(tabs).getByRole("radio", { name: "Kuryerga · 1" })).toHaveAttribute("aria-checked", "true");
    expect(within(dialog).getByText("Tashqi: «BeePost»")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /Ali Valiyev/ }));
    await user.click(within(dialog).getByRole("button", { name: "Kuryerga berish — 2 ta" }));
    const confirm = await screen.findByRole("dialog", { name: "Kuryerga berilsinmi?" });
    await user.click(within(confirm).getByRole("button", { name: "Ha, kuryerga berish" }));

    await waitFor(() =>
      expect(mocks.dispatchCourierMutateAsync).toHaveBeenCalledWith({
        postId: POST_ID,
        payload: { courierId: "77", orderIds: ["101", "102"] },
      }),
    );
    expect(mocks.dispatchMutateAsync).not.toHaveBeenCalled();
  });

  it("kuryerlar so'rovi 500, filial bor — oyna filial tabida, kuryer tabida xato paneli", async () => {
    const user = userEvent.setup();
    mocks.getPostCourierDestinations.mockRejectedValue({
      response: { status: 500, data: { message: "Server xatosi" } },
    });
    renderPage(stateFor("superadmin"));

    await selectAllAndSend(user);

    const dialog = await screen.findByRole("dialog", { name: "Manzilni tanlang" });
    const tabs = within(dialog).getByRole("radiogroup", { name: "Manzil turi" });
    expect(within(tabs).getByRole("radio", { name: "Filialga · 1" })).toHaveAttribute("aria-checked", "true");
    await user.click(within(tabs).getByRole("radio", { name: "Kuryerga" }));
    expect(within(dialog).getByText("Kuryerlarni yuklab bo'lmadi.")).toBeInTheDocument();

    // «Qayta urinish» — faqat kuryerlar qayta so'raladi.
    mocks.getPostCourierDestinations.mockResolvedValue(courierDestinations([hqCourier]));
    await user.click(within(dialog).getByRole("button", { name: "Qayta urinish" }));
    expect(await within(dialog).findByRole("radio", { name: /Ali Valiyev/ })).toBeInTheDocument();
    expect(mocks.getPostCourierDestinations).toHaveBeenCalledTimes(2);
    expect(mocks.getDispatchDestinations).toHaveBeenCalledTimes(1);
  });

  it("filiallar bo'sh, kuryerlar xato — kuryer xabari (backend matni)", async () => {
    const user = userEvent.setup();
    mocks.getDispatchDestinations.mockResolvedValue(destinations([]));
    mocks.getPostCourierDestinations.mockRejectedValue({
      response: { status: 503, data: { message: "Filial xizmati javob bermadi" } },
    });
    renderPage(stateFor("superadmin"));

    await selectAllAndSend(user);

    expect(await screen.findByText("Filial xizmati javob bermadi")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("MailDetailPage — bekor qilingan pochta (o'zgarmagan)", () => {
  beforeEach(() => {
    mocks.useMailDetail.mockReturnValue({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() });
    mocks.useRefusedByPostId.mockImplementation((postId: string) => ({
      data: postId ? { data: [order("201", "cancelled"), order("202", "cancelled")] } : undefined,
      isLoading: false,
      isError: false,
    }));
    // `useReceiveCanceledPost` javobni `CanceledPostActionResult` ga keltiradi (hamma buyurtma qabul qilindi).
    mocks.receiveCanceledMutateAsync.mockResolvedValue({
      orderIds: ["201", "202"],
      remainingOrderIds: [],
      requeuedPostIds: [],
      groupedPostIds: [POST_ID],
      postStatus: "canceled_received",
      postClosed: true,
      branchId: "1",
      returnBranchId: null,
      alreadyReceivedOrderIds: [],
      returnedOrderIds: [],
      failed: [],
    });
  });

  it("HQ registratori bekor qilingan pochtani qabul qiladi", async () => {
    const user = userEvent.setup();
    renderPage(stateFor("registrator", "HQ"), `/mails/${POST_ID}?type=refused`);

    await user.click(await screen.findByRole("button", { name: "test-select-all" }));
    const receiveButton = screen.getByRole("button", { name: /Pochtani qabul qilish/ });
    expect(receiveButton).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Pochtani jo'natish/ })).not.toBeInTheDocument();

    await user.click(receiveButton);

    await waitFor(() =>
      expect(mocks.receiveCanceledMutateAsync).toHaveBeenCalledWith({
        postId: POST_ID,
        payload: { order_ids: ["201", "202"], return_order_ids: [] },
      }),
    );
    expect(mocks.getDispatchDestinations).not.toHaveBeenCalled();
  });

  it("REGIONAL registratorida qabul tugmasi avvalgidek ko'rinadi, lekin o'chiq", async () => {
    const user = userEvent.setup();
    renderPage(stateFor("registrator", "REGIONAL"), `/mails/${POST_ID}?type=refused`);

    await user.click(await screen.findByRole("button", { name: "test-select-all" }));

    expect(screen.getByRole("button", { name: /Pochtani qabul qilish/ })).toBeDisabled();
    // Sababi yozuvda (2026-12-19) — ilgari tugma tushuntirishsiz o'chiq turardi.
    expect(screen.getByTestId("mail-refused-no-access")).toHaveTextContent("Bekor pochtani filial menejeri qabul qiladi");
  });

  it("MD-1: rad etilgan pochtada ham qidiruv (ega qarori 2026-11-09); URL tozalanganda `q` qoladi", async () => {
    const { unmount } = renderPage(stateFor("registrator", "HQ"), `/mails/${POST_ID}?type=refused&q=Laylo`);
    // Qidiruv berilgan, `q` URL'dan; pochtada «Laylo» yo'q — natija 0.
    expect(await screen.findByTestId("search-state")).toHaveTextContent("Laylo:0");
    unmount();

    mocks.useMailDetail.mockReturnValue({
      data: { data: { allOrdersByPostId: [order("301"), order("302")], post: { id: POST_ID, status: "new" } } },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    renderPage(stateFor("superadmin"), `/mails/${POST_ID}?from=today&q=301`);
    // Jo'natish rejimi: qidiruv berilgan, `q` URL'dan, natija — №301.
    expect(await screen.findByTestId("search-state")).toHaveTextContent("301:1");
  });
});
