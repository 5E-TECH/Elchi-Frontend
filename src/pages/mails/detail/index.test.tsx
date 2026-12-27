import { act, screen, waitFor, within } from "@testing-library/react";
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
  /** Sahifa `useOrderQrScanner` ga bergan oxirgi sozlama — testda skanni (onMatch) shu orqali beramiz. */
  scanner: { current: null as null | { onMatch: (order: { id: string }, raw: string, source: string) => void } },
}));

vi.mock("../../../entities/branch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../entities/branch")>()),
  getDispatchDestinations: mocks.getDispatchDestinations,
  getBranches: mocks.getBranches,
  getActiveManagerBranchIds: mocks.getActiveManagerBranchIds,
}));

vi.mock("../../../entities/mails", async () => ({
  // ZQ5cb1KC: sabablar ro'yxati, chegaralar va so'rov maydonlari — haqiqiy modul.
  ...(await vi.importActual<typeof import("../../../entities/mails/lib/postLeftBehind")>(
    "../../../entities/mails/lib/postLeftBehind",
  )),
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
  useOrderQrScanner: (options: typeof mocks.scanner.current) => {
    mocks.scanner.current = options;
  },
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

/** QR skan (USB skaner yoki kamera; `manual` — «Kodni qo'lda kiriting»). */
const scan = (id: string, source = "keyboard") =>
  act(() => {
    mocks.scanner.current?.onMatch(order(id), `EL-${Number(id) + 100000}`, source);
  });

/** ZQ5cb1KC: Bosh ofis jo'natishida tanlov faqat skan bilan — ikkala buyurtma skanerlanadi (TC3: oynasiz). */
const selectAllAndSend = async (user: ReturnType<typeof userEvent.setup>) => {
  scan("101");
  scan("102");
  await user.click(screen.getByRole("button", { name: /Pochtani jo'natish/ }));
};

/** Hammasi skanerlangan (TC3) — jo'natish so'rovidagi tanlov ma'lumoti. */
const allScanned = (ids: string[]) => ({
  scannedOrderIds: ids,
  manualOrderIds: [],
  unscannedReason: null,
  leftBehind: null,
});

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
        payload: { destinationBranchId: "15", orderIds: ["101", "102"], selection: allScanned(["101", "102"]) },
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
        payload: { courierId: "77", orderIds: ["101", "102"], selection: allScanned(["101", "102"]) },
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

describe("MailDetailPage — Bosh ofis jo'natishi: skanerlanmaganlar va qoldiq sababi (ZQ5cb1KC)", () => {
  const THREE = [order("101"), order("102"), order("103")];

  beforeEach(() => {
    mocks.useMailDetail.mockImplementation((postId: string) => ({
      data: postId ? { data: { allOrdersByPostId: THREE } } : undefined,
      isLoading: false,
      isError: false,
      // Jo'natilgandan keyin pochtada №103 qoladi — sahifa «Bugungi» ga qaytmaydi.
      refetch: vi.fn().mockResolvedValue({ data: { data: { allOrdersByPostId: [order("103")] } } }),
    }));
    mocks.useRefusedByPostId.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mocks.getDispatchDestinations.mockResolvedValue(destinations([branch15]));
    mocks.getPostCourierDestinations.mockResolvedValue(courierDestinations());
    mocks.dispatchMutateAsync.mockReset();
    mocks.dispatchMutateAsync.mockResolvedValue({ statusCode: 200, data: { left_behind_order_ids: ["103"] } });
  });

  const sendToBranch = async (user: ReturnType<typeof userEvent.setup>) => {
    const dialog = await screen.findByRole("dialog", { name: "Manzilni tanlang" });
    await user.click(within(dialog).getByRole("radio", { name: /E2E Filial Sirdaryo/ }));
    await user.click(within(dialog).getByRole("button", { name: /^Filialga jo'natish — / }));
  };

  it("⭐ TC1/TC2/TC5: 3 tadan 2 tasi skanerlandi — taqqoslash oynasi; sababsiz jo'natib bo'lmaydi; natija yopilguncha turadi", async () => {
    const user = userEvent.setup();
    renderPage(stateFor("registrator", "HQ"));
    scan("101");
    scan("102", "manual");
    await user.click(screen.getByRole("button", { name: /Pochtani jo'natish/ }));

    const check = await screen.findByRole("dialog", { name: "1 ta buyurtma skanerlanmadi" });
    expect(within(check).getByTestId("dispatch-check-summary")).toHaveTextContent(
      "Pochtada 3 · skanerlandi 2 · skanerlanmadi 1",
    );
    const left = within(check).getByTestId("dispatch-check-left");
    expect(within(left).getByText("№EL-100103")).toBeInTheDocument();
    expect(within(left).queryByText("№EL-100101")).toBeNull();
    // Manzil hali so'ralmagan; sabab tanlanmaguncha «qoldirib jo'natish» o'chiq.
    expect(mocks.getDispatchDestinations).not.toHaveBeenCalled();
    const submit = within(check).getByRole("button", { name: "1 tasini qoldirib jo'natish" });
    expect(submit).toBeDisabled();
    await user.click(within(check).getByRole("radio", { name: "Keyingi qop bilan" }));
    expect(submit).toBeEnabled();
    await user.click(submit);

    await sendToBranch(user);
    await waitFor(() =>
      expect(mocks.dispatchMutateAsync).toHaveBeenCalledWith({
        postId: POST_ID,
        payload: {
          destinationBranchId: "15",
          orderIds: ["101", "102"],
          selection: {
            scannedOrderIds: ["101"],
            manualOrderIds: ["102"],
            unscannedReason: null,
            leftBehind: { orderIds: ["103"], reason: "next_bag", note: null },
          },
        },
      }),
    );

    const result = await screen.findByTestId("mail-dispatch-result");
    expect(result).toHaveTextContent("2 ta jo'natildi · 1 ta Bosh ofisda qoldi");
    expect(result).toHaveTextContent("Qoldi (Keyingi qop bilan): №EL-100103.");
    await user.click(within(result).getByRole("button", { name: "Yopish" }));
    expect(screen.queryByTestId("mail-dispatch-result")).toBeNull();
  });

  it("⭐ TC1: «Qaytib skanerlash» — oyna yopiladi, hech narsa jo'natilmaydi; «Boshqa» izohsiz — o'chiq", async () => {
    const user = userEvent.setup();
    renderPage(stateFor("registrator", "HQ"));
    scan("101");
    await user.click(screen.getByRole("button", { name: /Pochtani jo'natish/ }));

    const check = await screen.findByRole("dialog", { name: "2 ta buyurtma skanerlanmadi" });
    await user.click(within(check).getByRole("radio", { name: "Boshqa (izoh)" }));
    const submit = within(check).getByRole("button", { name: "2 tasini qoldirib jo'natish" });
    expect(submit).toBeDisabled();
    await user.type(within(check).getByRole("textbox", { name: /Izoh/ }), "Qop yirtilgan");
    expect(submit).toBeEnabled();

    await user.click(within(check).getByRole("button", { name: "Qaytib skanerlash" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.getDispatchDestinations).not.toHaveBeenCalled();
    expect(mocks.dispatchMutateAsync).not.toHaveBeenCalled();
  });

  it("⭐ TC4: registrator «Barchasini tanlash» bilan (skansiz) tanlasa — tanlov hisobga olinmaydi, oyna hammasini qoldiq deb ko'rsatadi", async () => {
    const user = userEvent.setup();
    renderPage(stateFor("registrator", "HQ"));
    await user.click(screen.getByRole("button", { name: "test-select-all" }));
    scan("103");
    await user.click(screen.getByRole("button", { name: /Pochtani jo'natish/ }));

    const check = await screen.findByRole("dialog", { name: "2 ta buyurtma skanerlanmadi" });
    expect(within(check).getByTestId("dispatch-check-summary")).toHaveTextContent(
      "Pochtada 3 · skanerlandi 1 · skanerlanmadi 2",
    );
    expect(within(check).queryByTestId("dispatch-check-unscanned")).toBeNull();
  });

  it("⭐ TC4: superadmin skansiz tanlasa — sabab majburiy, so'rovga `unscannedReason` bilan ketadi", async () => {
    const user = userEvent.setup();
    mocks.dispatchMutateAsync.mockResolvedValue({ statusCode: 200, data: { left_behind_order_ids: [] } });
    renderPage(stateFor("superadmin"));
    await user.click(screen.getByRole("button", { name: "test-select-all" }));
    scan("101");
    await user.click(screen.getByRole("button", { name: /Pochtani jo'natish/ }));

    const check = await screen.findByRole("dialog", { name: "2 ta buyurtma skansiz tanlangan" });
    expect(within(check).getByTestId("dispatch-check-summary")).toHaveTextContent(
      "Pochtada 3 · skanerlandi 1 · skanerlanmadi 0 · skansiz tanlangan 2",
    );
    const submit = within(check).getByRole("button", { name: "Jo'natishga o'tish" });
    expect(submit).toBeDisabled();
    await user.type(within(check).getByRole("textbox", { name: /Skansiz jo'natish sababi/ }), "Skaner ishlamayapti");
    await user.click(submit);

    await sendToBranch(user);
    await waitFor(() =>
      expect(mocks.dispatchMutateAsync).toHaveBeenCalledWith({
        postId: POST_ID,
        payload: {
          destinationBranchId: "15",
          orderIds: ["101", "102", "103"],
          selection: {
            scannedOrderIds: ["101"],
            manualOrderIds: [],
            unscannedReason: "Skaner ishlamayapti",
            leftBehind: null,
          },
        },
      }),
    );
  });

  it("⭐ poyga: server «pochtada yangi buyurtma bor» (409) desa — oyna yangi buyurtma bilan qayta ochiladi, keyin sabab bilan ketadi", async () => {
    const user = userEvent.setup();
    mocks.dispatchMutateAsync.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          message: "Pochtaga yangi buyurtma tushdi: №EL-100104",
          data: { reason: "post_orders_changed", details: { order_ids: ["104"] } },
        },
      },
    });
    renderPage(stateFor("registrator", "HQ"));
    for (const id of ["101", "102", "103"]) scan(id);
    await user.click(screen.getByRole("button", { name: /Pochtani jo'natish/ }));
    // TC3: hammasi skanerlangan — taqqoslash oynasisiz to'g'ridan-to'g'ri manzil.
    await sendToBranch(user);

    const check = await screen.findByRole("dialog", { name: "1 ta buyurtma skanerlanmadi" });
    expect(within(check).getByRole("alert")).toHaveTextContent("Pochtaga yangi buyurtma tushdi: №EL-100104");
    const left = within(check).getByTestId("dispatch-check-left");
    expect(within(left).getByText("№EL-100104")).toBeInTheDocument();
    expect(within(left).getByText("Pochtaga keyin tushgan")).toBeInTheDocument();
    await user.click(within(check).getByRole("radio", { name: "Posilka topilmadi" }));
    await user.click(within(check).getByRole("button", { name: "1 tasini qoldirib jo'natish" }));

    await sendToBranch(user);
    await waitFor(() => expect(mocks.dispatchMutateAsync).toHaveBeenCalledTimes(2));
    expect(mocks.dispatchMutateAsync).toHaveBeenLastCalledWith({
      postId: POST_ID,
      payload: {
        destinationBranchId: "15",
        orderIds: ["101", "102", "103"],
        selection: {
          scannedOrderIds: ["101", "102", "103"],
          manualOrderIds: [],
          unscannedReason: null,
          leftBehind: { orderIds: ["104"], reason: "not_found", note: null },
        },
      },
    });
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
