import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, type AxiosResponse } from "axios";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import { renderWithProviders } from "../../../test/test-utils";
import NewOrderDetail from "./new_orderDetail";

const mocks = vi.hoisted(() => ({
  receiveMutate: vi.fn(),
  transferMutate: vi.fn(),
  deleteMutateAsync: vi.fn(),
  marketsList: undefined as unknown,
  orders: [] as Record<string, unknown>[],
  printOrderReceipts: vi.fn(),
  /** «Kun tartibi»: yaratilgan buyurtmalarni qabul qilish vaqti tugaganmi (`useOrderIntake().receiveClosed`). */
  receiveClosed: false,
  intakeRefetch: vi.fn(),
  /** wTu14ux7: `GET orders/intake-progress` javobi (`undefined` — hisob kelmagan); oxirgi so'rov parametrlari. */
  progress: undefined as unknown,
  progressParams: [] as unknown[],
}));

// «Kun tartibi» (2026-11-10): qabul chegarasi — sukut ochiq; `GET orders/intake-settings` tarmoqqa chiqmaydi.
vi.mock("../../../entities/order-intake", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../entities/order-intake")>();
  return {
    ...actual,
    useOrderIntake: () => ({
      ...actual.UNSUPPORTED_INTAKE,
      supported: true,
      receiveSupported: true,
      receiveCutoffTime: "16:00",
      receiveReopensAt: mocks.receiveClosed ? "2026-11-11T19:00:00.000Z" : null,
      closed: false,
      receiveClosed: mocks.receiveClosed,
      query: { refetch: mocks.intakeRefetch },
    }),
  };
});

vi.mock("../../../features/print-receipts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../features/print-receipts")>()),
  printOrderReceipts: mocks.printOrderReceipts,
  preloadReceiptPrinting: () => Promise.resolve(),
}));

const baseOrders = () => [
  {
    id: "o1",
    status: "new",
    where_deliver: "address",
    total_price: 50000,
    paid_amount: 0,
    to_be_paid: 50000,
    createdAt: "2026-10-01T08:00:00.000Z",
    comment: null,
    address: "Toshkent",
    items: [{ id: "i1", quantity: 2, product: { id: "p1", name: "Telefon g'ilofi", image_url: null } }],
    customer: { id: "c1", name: "Ali", phone_number: "+998901112233" },
    district: { name: "Chilonzor tumani" },
    region: { name: "Toshkent sh." },
    market: { id: "121", name: "Ipak Yo'li Savdo" },
  },
  {
    id: "o2",
    status: "new",
    where_deliver: "center",
    total_price: 70000,
    paid_amount: 20000,
    to_be_paid: 50000,
    createdAt: "2026-10-01T09:00:00.000Z",
    comment: null,
    address: "Toshkent",
    items: [{ id: "i2", quantity: 1, product: null, product_name: "Himoya oynasi" }],
    customer: { id: "c2", name: "Vali", phone_number: "+998901112244" },
    market: { id: "121", name: "Ipak Yo'li Savdo" },
  },
];

const success = (data: unknown) => ({
  data,
  status: "success",
  isLoading: false,
  isPending: false,
  isSuccess: true,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
});

vi.mock("../../../entities/orders", () => ({
  useOrders: () => ({
    useGetTodayOrdersByMarket: () => success({ data: mocks.orders }),
    useGetTodayOrders: () => success(mocks.marketsList),
    useIntakeProgress: (params?: unknown) => {
      mocks.progressParams.push(params);
      return success(mocks.progress);
    },
    useCancelledMarkets: () => success([]),
    useCancelledOrdersByMarket: () => success([]),
    deleteOrder: { mutate: vi.fn(), mutateAsync: mocks.deleteMutateAsync, isPending: false },
    createReceiveOrder: { mutate: mocks.receiveMutate, isPending: false },
    createTransferBatch: { mutate: mocks.transferMutate, isPending: false },
  }),
}));

vi.mock("../../../shared/lib/useOrderQrScanner", () => ({
  useOrderQrScanner: () => undefined,
}));

type StaffOptions = { branchType?: string; branchName?: string };

const stateFor = (role: string, options: StaffOptions = {}) =>
  ({
    role: { id: role === "market" ? "121" : `${role}-1`, role, region: null, name: role },
    user: {
      user: {
        id: `${role}-1`,
        role,
        ...(options.branchType
          ? { branch: { id: "1", type: options.branchType, name: options.branchName ?? null } }
          : {}),
      },
      isAuthenticated: true,
      accessToken: null,
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  }) as never;

const renderPage = (role: string, options: StaffOptions = {}) =>
  renderWithProviders(
    <Routes>
      <Route path="/new-orders/:marketId" element={<NewOrderDetail />} />
      <Route path="/new-orders/:marketId/edit/:orderId" element={<p>EDIT PAGE</p>} />
    </Routes>,
    { route: "/new-orders/121", preloadedState: stateFor(role, options) },
  );

const receiveAllOrders = async () => {
  const user = userEvent.setup();
  // Sukut — hammasi tanlangan (ega 2026-12-20).
  await screen.findByRole("button", { name: "Tanlovni bekor qilish" });
  await user.click(screen.getByRole("button", { name: "Qabul qilish — 2 ta buyurtma" }));
  await user.click(await screen.findByRole("button", { name: "Tasdiqlash" }));
};

beforeEach(() => {
  mocks.receiveMutate.mockReset();
  mocks.transferMutate.mockReset();
  mocks.deleteMutateAsync.mockReset();
  mocks.printOrderReceipts.mockReset();
  mocks.orders = baseOrders();
  mocks.marketsList = undefined;
  mocks.receiveClosed = false;
  mocks.intakeRefetch.mockReset();
  mocks.progress = undefined;
  mocks.progressParams = [];
});

/** wTu14ux7: market 121 — bugun `received` qabul qilingan, `waiting` kutyapti. */
const progressFor121 = (received: number, waiting: number) => ({
  statusCode: 200,
  data: {
    business_day: "2026-12-01",
    totals: { total: received + waiting + 3, received: received + 3, waiting },
    markets: [
      { market_id: "121", total: received + waiting, received, waiting, market: { id: "121", name: "Ipak Yo'li Savdo" } },
      { market_id: "7", total: 3, received: 3, waiting: 0, market: { id: "7", name: "Boshqa" } },
    ],
  },
});

describe("NewOrderDetail — bugun qabul qilinganlar (wTu14ux7)", () => {
  it("⭐ xodim sarlavhasi: «8 / 10 qabul qilindi» (shu market, bugun); so'rov shu market bilan", async () => {
    mocks.progress = progressFor121(8, 2);
    renderPage("superadmin");

    expect(await screen.findByTestId("market-orders-received-today")).toHaveTextContent("8 / 10 qabul qilindi");
    expect(screen.getByText(/Bugungi yangi buyurtmalar/)).toHaveTextContent(
      /2 ta · 120\s000 so'm · 8 \/ 10 qabul qilindi/,
    );
    expect(mocks.progressParams).toContainEqual({ market_id: "121" });
  });

  it("⭐ qabul qilingan buyurtma ro'yxatdan chiqsa — hisob yangilanguncha ham qabul qilinganga qo'shiladi (jami o'zgarmaydi)", async () => {
    mocks.progress = progressFor121(8, 2);
    mocks.receiveMutate.mockImplementation((_vars: unknown, options: { onSuccess?: (body: unknown) => void }) =>
      options.onSuccess?.({}),
    );
    renderPage("superadmin");
    expect(await screen.findByTestId("market-orders-received-today")).toHaveTextContent("8 / 10 qabul qilindi");

    // Bittasi qabul qilinadi (hammasi qabul qilinsa sahifa «Qabul va yaratish» ga qaytadi).
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: "№o2 ni tanlash" }));
    await user.click(screen.getByRole("button", { name: "Qabul qilish — 1 ta buyurtma" }));
    await user.click(await screen.findByRole("button", { name: "Tasdiqlash" }));

    await waitFor(() =>
      expect(screen.getByTestId("market-orders-received-today")).toHaveTextContent("9 / 10 qabul qilindi"),
    );
    expect(screen.getByText(/Bugungi yangi buyurtmalar/)).toHaveTextContent(/1 ta ·/);
  });

  it("bugun shu marketdan hech narsa qabul qilinmagan — «0 / 2»", async () => {
    mocks.progress = { data: { totals: { total: 0, received: 0, waiting: 0 }, markets: [] } };
    renderPage("superadmin");
    expect(await screen.findByTestId("market-orders-received-today")).toHaveTextContent("0 / 2 qabul qilindi");
  });

  it("hisob kelmagan yoki tanilmagan javob — qator chiqmaydi (yolg'on «0» yo'q)", async () => {
    mocks.progress = { data: { message: "xato" } };
    renderPage("superadmin");
    expect(await screen.findByText(/Bugungi yangi buyurtmalar/)).toHaveTextContent(/2 ta · 120\s000 so'm$/);
    expect(screen.queryByTestId("market-orders-received-today")).not.toBeInTheDocument();
  });

  it("⭐ market roli: o'z ro'yxati xulosasida «… · 5 / 7 qabul qilindi»", async () => {
    mocks.progress = progressFor121(5, 2);
    renderPage("market");
    expect(await screen.findByTestId("market-orders-received-today")).toHaveTextContent("5 / 7 qabul qilindi");
    expect(screen.getByText(/Bugun ·/)).toHaveTextContent(
      /Bugun · 2 ta buyurtma · jami 120\s000 so'm · 5 \/ 7 qabul qilindi/,
    );
  });
});

describe("NewOrderDetail — 'Qabul qilish' endpointi", () => {
  it("HQ registratori POST /orders/receive (createReceiveOrder) ishlatadi", async () => {
    renderPage("registrator", { branchType: "HQ" });

    await receiveAllOrders();

    await waitFor(() =>
      expect(mocks.receiveMutate).toHaveBeenCalledWith({ orderIds: ["o1", "o2"] }, expect.any(Object)),
    );
    expect(mocks.transferMutate).not.toHaveBeenCalled();
  });

  it("HQ menejeri ham POST /orders/receive ishlatadi", async () => {
    renderPage("manager", { branchType: "HQ" });

    await receiveAllOrders();

    await waitFor(() => expect(mocks.receiveMutate).toHaveBeenCalledTimes(1));
    expect(mocks.transferMutate).not.toHaveBeenCalled();
  });

  it.each(["HYBRID", "PICKUP"])("%s registratori hozirgidek transfer-batches ishlatadi", async (branchType) => {
    renderPage("registrator", { branchType });

    await receiveAllOrders();

    await waitFor(() =>
      expect(mocks.transferMutate).toHaveBeenCalledWith({ orderIds: ["o1", "o2"] }, expect.any(Object)),
    );
    expect(mocks.receiveMutate).not.toHaveBeenCalled();
  });

  it("superadmin hozirgidek POST /orders/receive ishlatadi", async () => {
    renderPage("superadmin");

    await receiveAllOrders();

    await waitFor(() => expect(mocks.receiveMutate).toHaveBeenCalledTimes(1));
    expect(mocks.transferMutate).not.toHaveBeenCalled();
  });
});

describe("NewOrderDetail — qabul vaqti tugagan («Kun tartibi», 2026-11-10)", () => {
  it("«Qabul qilish» o'chiq, tanlov bo'lsa ham; ogohlantirish chegara va ochilish vaqti bilan", async () => {
    mocks.receiveClosed = true;
    renderPage("registrator", { branchType: "HQ" });

    const alert = await screen.findByTestId("market-orders-receive-closed");
    expect(alert).toHaveTextContent("Bugungi qabul vaqti tugadi (16:00)");
    expect(alert).toHaveTextContent("Yangi buyurtmalarni qabul qilish 00:00 da, kun almashganda ochiladi.");
    expect(screen.getByRole("button", { name: "Qabul qilish — 2 ta buyurtma" })).toBeDisabled();
    expect(mocks.receiveMutate).not.toHaveBeenCalled();
    // Skaner ham o'chiq — «QR skanerlansa … qabul qilinadi» maslahati va «USB skaner tayyor» ko'rinmaydi.
    expect(screen.queryByText("QR skanerlansa, buyurtma darhol qabul qilinadi")).not.toBeInTheDocument();
    expect(screen.queryByText("USB skaner tayyor")).not.toBeInTheDocument();
  });

  it("qabul ochiq — ogohlantirish yo'q, «Qabul qilish» ishlaydi", async () => {
    renderPage("registrator", { branchType: "HQ" });
    expect(await screen.findByText("QR skanerlansa, buyurtma darhol qabul qilinadi")).toBeInTheDocument();
    await receiveAllOrders();
    await waitFor(() => expect(mocks.receiveMutate).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("market-orders-receive-closed")).toBeNull();
  });

  it("server shu orada yopgan (409 `ORDER_RECEIVE_CLOSED`) — backend matni xabarda, qabul holati qayta o'qiladi", async () => {
    const message = "Bugungi qabul vaqti tugadi (16:00). Qabul 00:00 da ochiladi.";
    mocks.receiveMutate.mockImplementation((_vars: unknown, options: { onError?: (error: unknown) => void }) =>
      options.onError?.(
        new AxiosError("Conflict", "ERR_BAD_REQUEST", undefined, undefined, {
          status: 409,
          data: { code: "ORDER_RECEIVE_CLOSED", message },
        } as AxiosResponse),
      ),
    );
    renderPage("registrator", { branchType: "HQ" });
    await receiveAllOrders();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mocks.intakeRefetch).toHaveBeenCalledTimes(1);
  });

  it("boshqa qabul xatosi — qabul holati qayta o'qilmaydi", async () => {
    mocks.receiveMutate.mockImplementation((_vars: unknown, options: { onError?: (error: unknown) => void }) =>
      options.onError?.(
        new AxiosError("Bad Request", "ERR_BAD_REQUEST", undefined, undefined, {
          status: 400,
          data: { message: "Buyurtma topilmadi" },
        } as AxiosResponse),
      ),
    );
    renderPage("registrator", { branchType: "HQ" });
    await receiveAllOrders();
    expect(await screen.findByText("Buyurtma topilmadi")).toBeInTheDocument();
    expect(mocks.intakeRefetch).not.toHaveBeenCalled();
  });
});

describe("NewOrderDetail — REGIONAL xodimi (fix3 CODE-17)", () => {
  it("REGIONAL registratorida 'Qabul qilish' tugmasi yo'q, /dispatch maslahati ko'rinadi", async () => {
    renderPage("registrator", { branchType: "REGIONAL" });

    expect(await screen.findByRole("note")).toHaveTextContent("Biriktirish");
    expect(screen.queryByRole("button", { name: /Qabul qilish/ })).not.toBeInTheDocument();
    // Skaner qabul qilmaydi — «QR skanerlansa…» va «USB skaner tayyor» ham yo'q.
    expect(screen.queryByText("USB skaner tayyor")).not.toBeInTheDocument();
    expect(screen.queryByText("QR skanerlansa, buyurtma darhol qabul qilinadi")).not.toBeInTheDocument();
    // Tanlov chop etish uchun qoladi.
    // Izohda «qabul qilish» yo'q — bu filialda qabul qilinmaydi.
    expect(screen.getByRole("region", { name: "Tanlangan buyurtmalar" })).toHaveTextContent(
      "Chop etish faqat tanlanganlarga qo'llanadi",
    );
    expect(mocks.receiveMutate).not.toHaveBeenCalled();
    expect(mocks.transferMutate).not.toHaveBeenCalled();
  });
});

describe("NewOrderDetail — xodim sahifasi (dizayn v2)", () => {
  it("sarlavha: «← Qabul va yaratish», market nomi, bugungi soni va summasi; skaner tayyor", async () => {
    renderPage("superadmin");

    expect(await screen.findByRole("heading", { level: 1, name: "Ipak Yo'li Savdo" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Qabul va yaratish/ })).toHaveAttribute("href", "/new-orders");
    expect(screen.getByText(/Bugungi yangi buyurtmalar/)).toHaveTextContent(/2 ta · 120\s000 so'm/);
    expect(screen.getByText("USB skaner tayyor")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Ipak Yo'li Savdo yangi buyurtmalari" })).toBeInTheDocument();
  });

  it("buyurtmalar bo'sh bo'lsa nom marketlar ro'yxatidan olinadi", async () => {
    mocks.orders = [];
    mocks.marketsList = { data: [{ market_id: "121", market: { name: "Urgut Savdo" } }] };
    renderPage("superadmin");

    expect(await screen.findByRole("heading", { level: 1, name: "Urgut Savdo" })).toBeInTheDocument();
    expect(screen.getByText("Bugun yangi buyurtma yo'q")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Tanlangan buyurtmalar" })).not.toBeInTheDocument();
  });

  it("qatorlar: №, mijoz, mahsulot, yetkazish, to'langan; tahrirlash havolasi", async () => {
    renderPage("superadmin");

    const table = await screen.findByRole("table", { name: "Yangi buyurtmalar" });
    const row = within(table).getByRole("checkbox", { name: "№o2 ni tanlash" }).closest("tr") as HTMLElement;
    expect(within(row).getByRole("link", { name: "№o2" })).toHaveAttribute("href", "/new-orders/121/edit/o2");
    expect(within(row).getByText("Vali")).toBeInTheDocument();
    expect(within(row).getByText(/Himoya oynasi/)).toBeInTheDocument();
    expect(within(row).getByText("Markazgacha")).toBeInTheDocument();
    expect(within(row).getByText(/20\s000 so'm to'langan/)).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "№o2 ni tahrirlash" })).toHaveAttribute(
      "href",
      "/new-orders/121/edit/o2",
    );
  });

  it("⭐ ega 2026-12-20: sahifaga kirganda hammasi tanlangan — bittasi belgidan chiqarilsa qolgani qabulga tayyor", async () => {
    const user = userEvent.setup();
    renderPage("superadmin");

    const o1 = await screen.findByRole("checkbox", { name: "№o1 ni tanlash" });
    const region = () => screen.getByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(o1).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "№o2 ni tanlash" })).toBeChecked();
    expect(region()).toHaveClass("bg-action-soft");
    expect(screen.getByRole("button", { name: "Qabul qilish — 2 ta buyurtma" })).toBeEnabled();

    await user.click(o1);
    expect(o1).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Qabul qilish — 1 ta buyurtma" })).toBeEnabled();

    // Hech biri tanlanmagan — panel neytral (ko'k faqat tanlov bo'lganda), tugma o'chiq.
    await user.click(screen.getByRole("checkbox", { name: "№o2 ni tanlash" }));
    expect(region()).toHaveClass("bg-sunken");
    expect(region()).toHaveTextContent("Buyurtma tanlanmagan");
    expect(screen.getByRole("button", { name: "Qabul qilish — 0 ta buyurtma" })).toBeDisabled();
  });

  it("sukut tanlov: tegilmagan bo'lsa yangi kelgan buyurtma ham tanlanadi, tegilgan bo'lsa — yo'q", async () => {
    const user = userEvent.setup();
    mocks.orders = baseOrders().filter((order) => order.id === "o1");
    renderPage("superadmin");
    expect(await screen.findByRole("button", { name: "Qabul qilish — 1 ta buyurtma" })).toBeEnabled();

    const search = screen.getByRole("searchbox", { name: "Buyurtmalarni qidirish" });
    const rerender = async () => {
      await user.type(search, "A");
      await user.clear(search);
    };
    mocks.orders = baseOrders();
    await rerender();
    expect(screen.getByRole("button", { name: "Qabul qilish — 2 ta buyurtma" })).toBeEnabled();

    await user.click(screen.getByRole("checkbox", { name: "№o2 ni tanlash" }));
    mocks.orders = [...baseOrders(), { ...baseOrders()[0], id: "o3" }];
    await rerender();
    expect(screen.getByRole("checkbox", { name: "№o3 ni tanlash" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Qabul qilish — 1 ta buyurtma" })).toBeEnabled();
  });

  it("⭐ qidiruv: faqat topilganlar qabul qilinadi, ko'rinmaganlar tanlovda qoladi va soni aytiladi", async () => {
    const user = userEvent.setup();
    renderPage("superadmin");
    await screen.findByRole("checkbox", { name: "№o1 ni tanlash" });

    await user.type(screen.getByRole("searchbox", { name: "Buyurtmalarni qidirish" }), "o1");
    expect(screen.queryByRole("checkbox", { name: "№o2 ni tanlash" })).not.toBeInTheDocument();
    const region = screen.getByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(region).toHaveTextContent("Qidiruvdan tashqarida yana 1 ta tanlangan");

    await user.click(screen.getByRole("button", { name: "Qabul qilish — 1 ta buyurtma" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Qo'lda qabul qilish" });
    expect(dialog).toHaveTextContent("Qolgan 1 ta buyurtma (№o2) ro'yxatda qoladi.");
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));
    expect(mocks.receiveMutate).toHaveBeenCalledWith({ orderIds: ["o1"] }, expect.any(Object));
  });

  it("⭐ qidiruvda «Topilganlardan belgini olish» / «Topilganlarni tanlash» ko'rinmagan qatorga tegmaydi", async () => {
    const user = userEvent.setup();
    renderPage("superadmin");
    await screen.findByRole("checkbox", { name: "№o1 ni tanlash" });
    const search = screen.getByRole("searchbox", { name: "Buyurtmalarni qidirish" });

    await user.type(search, "o1");
    await user.click(screen.getByRole("button", { name: "Topilganlardan belgini olish" }));
    expect(screen.getByRole("button", { name: "Qabul qilish — 0 ta buyurtma" })).toBeDisabled();
    await user.clear(search);
    expect(screen.getByRole("checkbox", { name: "№o1 ni tanlash" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "№o2 ni tanlash" })).toBeChecked();

    await user.click(screen.getByRole("checkbox", { name: "№o2 ni tanlash" }));
    await user.type(search, "o1");
    await user.click(screen.getByRole("button", { name: "Topilganlarni tanlash" }));
    await user.clear(search);
    expect(screen.getByRole("checkbox", { name: "№o1 ni tanlash" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "№o2 ni tanlash" })).not.toBeChecked();
  });

  it("qabul oynasi: market, son, summa; tanlanmaganlar eslatmasi va faqat tanlanganlar yuboriladi", async () => {
    const user = userEvent.setup();
    renderPage("superadmin");

    await user.click(await screen.findByRole("checkbox", { name: "№o2 ni tanlash" }));
    expect(screen.getByRole("region", { name: "Tanlangan buyurtmalar" })).toHaveTextContent(
      /1 ta buyurtma tanlandi · 50\s000 so'm/,
    );
    await user.click(screen.getByRole("button", { name: "Qabul qilish — 1 ta buyurtma" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Qo'lda qabul qilish" });
    expect(dialog).toHaveTextContent("skanerlamasdan qabul qilishni tasdiqlaysizmi");
    expect(dialog).toHaveTextContent("Ipak Yo'li Savdo");
    expect(dialog).toHaveTextContent(/Buyurtmalar\s*1 ta/);
    expect(dialog).toHaveTextContent(/Jami summa\s*50\s000 so'm/);
    expect(dialog).toHaveTextContent("Qolgan 1 ta buyurtma (№o2) ro'yxatda qoladi.");

    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));
    expect(mocks.receiveMutate).toHaveBeenCalledWith({ orderIds: ["o1"] }, expect.any(Object));
  });

  it("filial nomi ma'lum bo'lsa (HQ registrator) — «… pochtasiga o'tkaziladi»", async () => {
    const user = userEvent.setup();
    renderPage("registrator", { branchType: "HQ", branchName: "Toshkent HQ" });

    await user.click(await screen.findByRole("button", { name: "Qabul qilish — 2 ta buyurtma" }));
    expect(await screen.findByRole("alertdialog", { name: "Qo'lda qabul qilish" })).toHaveTextContent(
      "Ular Toshkent HQ pochtasiga o'tkaziladi.",
    );
  });

  it("«Tanlovni bekor qilish» ↔ «Barchasini tanlash»; 0 tada qabul tugmasi o'chiq", async () => {
    const user = userEvent.setup();
    renderPage("superadmin");

    await user.click(await screen.findByRole("button", { name: "Tanlovni bekor qilish" }));
    expect(screen.getByText("Buyurtma tanlanmagan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Qabul qilish — 0 ta buyurtma" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Barchasini tanlash" }));
    expect(screen.getByRole("button", { name: "Qabul qilish — 2 ta buyurtma" })).toBeEnabled();
  });

  it("tanlangan buyurtma ro'yxatdan chiqsa (boshqa joyda qabul qilingan) — son va qabul faqat qolganlardan", async () => {
    const user = userEvent.setup();
    renderPage("superadmin");

    expect(await screen.findByRole("button", { name: "Qabul qilish — 2 ta buyurtma" })).toBeEnabled();

    // Yangilangan javobda №o2 yo'q; sahifa qayta chiziladi (qidiruv maydoni orqali).
    mocks.orders = baseOrders().filter((order) => order.id === "o1");
    const search = screen.getByRole("searchbox", { name: "Buyurtmalarni qidirish" });
    await user.type(search, "A");
    await user.clear(search);

    expect(screen.queryByRole("checkbox", { name: "№o2 ni tanlash" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Qabul qilish — 1 ta buyurtma" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Qo'lda qabul qilish" });
    expect(dialog).toHaveTextContent(/Buyurtmalar\s*1 ta/);
    expect(dialog).toHaveTextContent(/Jami summa\s*50\s000 so'm/);
    await user.click(within(dialog).getByRole("button", { name: "Tasdiqlash" }));
    expect(mocks.receiveMutate).toHaveBeenCalledWith({ orderIds: ["o1"] }, expect.any(Object));
  });

  it("qidiruv: mijoz bo'yicha filtrlaydi; topilmasa — «Qidiruvni tozalash»", async () => {
    const user = userEvent.setup();
    renderPage("superadmin");

    const search = await screen.findByRole("searchbox", { name: "Buyurtmalarni qidirish" });
    await user.type(search, "Vali");
    expect(screen.queryByRole("checkbox", { name: "№o1 ni tanlash" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "№o2 ni tanlash" })).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "Rustam");
    expect(screen.getByText("Bu qidiruv bo'yicha buyurtma topilmadi")).toBeInTheDocument();
    // Maydonning o'z «×» tugmasi ham shu nomda — bo'sh holatdagi amal oxirgisi.
    const clearButtons = screen.getAllByRole("button", { name: "Qidiruvni tozalash" });
    await user.click(clearButtons[clearButtons.length - 1]);
    expect(screen.getByRole("checkbox", { name: "№o1 ni tanlash" })).toBeInTheDocument();
  });

  it("o'chirish: oyna «№ · mijoz», «market · tuman», summa; tasdiqlansa DELETE", async () => {
    mocks.deleteMutateAsync.mockResolvedValue({});
    const user = userEvent.setup();
    renderPage("manager", { branchType: "HQ" });

    await user.click(await screen.findByRole("button", { name: "№o1 ni o'chirish" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Buyurtmani o'chirish" });
    expect(dialog).toHaveTextContent("Bu buyurtma butunlay o'chiriladi. Davom etasizmi?");
    expect(dialog).toHaveTextContent("№o1 · Ali");
    expect(dialog).toHaveTextContent(/Ipak Yo'li Savdo\s*·\s*Chilonzor tumani/);
    expect(dialog).toHaveTextContent(/Jami summa\s*50\s000 so'm/);

    await user.click(within(dialog).getByRole("button", { name: "O'chirish" }));
    expect(mocks.deleteMutateAsync).toHaveBeenCalledWith("o1");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("o'chirish xatosi oynada ko'rinadi, oyna ochiq qoladi", async () => {
    mocks.deleteMutateAsync.mockRejectedValue(
      new AxiosError("Bad Request", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 400,
        data: { message: "Buyurtma allaqachon qabul qilingan" },
      } as AxiosResponse),
    );
    const user = userEvent.setup();
    renderPage("superadmin");

    await user.click(await screen.findByRole("button", { name: "№o2 ni o'chirish" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Buyurtmani o'chirish" });
    await user.click(within(dialog).getByRole("button", { name: "O'chirish" }));

    expect(await within(dialog).findByText(/allaqachon qabul qilingan/)).toBeInTheDocument();
    expect(screen.getByRole("alertdialog", { name: "Buyurtmani o'chirish" })).toBeInTheDocument();
  });

  it("transfer rejimi: «Paketlar» havolasi faqat /batches ga ruxsat bo'lsa", async () => {
    // PICKUP menejerida `intake` qobiliyati bor (MANAGER_CAPABILITIES) — `/batches` ochiq.
    const { unmount } = renderPage("manager", { branchType: "PICKUP" });
    const region = await screen.findByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(region).toHaveTextContent("Qabul qilinganlar bosh ofisga jo'natish uchun yangi paketga qo'shiladi — Paketlar");
    expect(within(region).getByRole("link", { name: "Paketlar" })).toHaveAttribute("href", "/batches");
    unmount();

    renderPage("registrator", { branchType: "PICKUP" });
    const registratorRegion = await screen.findByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(registratorRegion).toHaveTextContent("— Paketlar");
    expect(within(registratorRegion).queryByRole("link", { name: "Paketlar" })).not.toBeInTheDocument();
  });

  it("qabul rejimida (superadmin) — oddiy izoh, paket havolasi yo'q", async () => {
    renderPage("superadmin");
    const region = await screen.findByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(region).toHaveTextContent("Chop etish va qabul qilish faqat tanlanganlarga qo'llanadi");
    expect(within(region).queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("NewOrderDetail — chek (HJ5sLHiz, features/print-receipts)", () => {
  it("«A4 varaq (12 ta)»: tanlanganlar A4 da; QR tokeni yo'qlari uchun oldindan ogohlantirish", async () => {
    const user = userEvent.setup();
    mocks.orders = [{ ...baseOrders()[0], qr_code_token: "a".repeat(24) }, baseOrders()[1]];
    mocks.printOrderReceipts.mockResolvedValue({ orders: 1, pages: 1, jobs: 1, withoutQr: 1, delivery: ["printed"] });
    renderPage("superadmin");

    await user.click(await screen.findByRole("checkbox", { name: "№o1 ni tanlash" }));
    await user.click(screen.getByRole("button", { name: "Chop etish 1" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Brauzer orqali"),
      expect.stringContaining("PDF (100×60 mm)"),
      expect.stringContaining("A4 varaq (12 ta)"),
    ]);
    await user.click(within(menu).getByRole("menuitem", { name: /A4 varaq/ }));

    expect(mocks.printOrderReceipts).toHaveBeenCalledWith([expect.objectContaining({ id: "o2" })], {
      sheet: "a4",
      output: "browser",
    });
    expect(await screen.findByText("1 ta buyurtmada QR yo'q")).toBeInTheDocument();
  });

  it("PDF — termal 100×60; shrift yuklanmasa xato + «Qayta urinish» (shriftsiz chek yo'q)", async () => {
    const user = userEvent.setup();
    const { ReceiptFontError } = await import("../../../features/print-receipts");
    mocks.printOrderReceipts.mockRejectedValueOnce(new ReceiptFontError("offline"));
    renderPage("superadmin");

    await user.click(await screen.findByRole("button", { name: "Chop etish 2" }));
    await user.click(screen.getByRole("menuitem", { name: /PDF/ }));

    expect(mocks.printOrderReceipts).toHaveBeenCalledWith(expect.any(Array), { sheet: "thermal", output: "pdf" });
    expect(await screen.findByText("Chek chop etilmadi")).toBeInTheDocument();
    expect(screen.getByText(/Chek shriftlari yuklanmadi/)).toBeInTheDocument();
    mocks.printOrderReceipts.mockResolvedValueOnce({ orders: 2, pages: 2, jobs: 1, withoutQr: 0, delivery: ["opened"] });
    await user.click(screen.getByRole("button", { name: "Qayta urinish" }));
    await waitFor(() => expect(mocks.printOrderReceipts).toHaveBeenCalledTimes(2));
  });
});

describe("NewOrderDetail — EN tugma matni (birlik/ko'plik)", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(async () => {
    await i18n.changeLanguage("uz");
  });

  it("«Receive — 1 order» / «Receive — 2 orders»", async () => {
    const user = userEvent.setup();
    renderPage("superadmin");

    expect(await screen.findByRole("button", { name: "Receive — 2 orders" })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "Select №o2" }));
    expect(screen.getByRole("button", { name: "Receive — 1 order" })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "Select №o1" }));
    expect(screen.getByRole("button", { name: "Receive — 0 orders" })).toBeDisabled();
  });
});

describe("NewOrderDetail — market roli (o'z ro'yxati)", () => {
  it("skaner va qabul yo'q (tanlov faqat chop etish uchun); summa qatori; o'chirish va ochish", async () => {
    renderPage("market");

    expect(await screen.findByRole("table", { name: "Yangi buyurtmalar" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "№o1 ni tanlash" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Qabul qilish/ })).not.toBeInTheDocument();
    expect(screen.queryByText("USB skaner tayyor")).not.toBeInTheDocument();
    expect(screen.queryByText(/skanerlansa/)).not.toBeInTheDocument();
    const region = screen.getByRole("region", { name: "Tanlangan buyurtmalar" });
    expect(region).toHaveTextContent(
      "Tanlanganlarning chekini chop etib, posilkaga yopishtiring — qabul qilishni pochta xodimi bajaradi",
    );
    expect(region).not.toHaveTextContent(/qabul qilish faqat tanlanganlarga/);
    expect(within(region).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Buyurtmalarni qidirish" })).toHaveAttribute(
      "placeholder",
      "Shu ro'yxatdan qidirish",
    );
    expect(screen.getByText(/Bugun ·/)).toHaveTextContent(/Bugun · 2 ta buyurtma · jami 120\s000 so'm/);
    expect(screen.getByRole("link", { name: "№o1 ni ochish" })).toHaveAttribute("href", "/new-orders/121/edit/o1");
    expect(screen.getByRole("button", { name: "№o1 ni o'chirish" })).toBeInTheDocument();
    // Sarlavha qobiqda — sahifa o'z h1 ini chizmaydi.
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
  });

  it("market o'chirish oynasi: mahsulot va yetkazish turi", async () => {
    const user = userEvent.setup();
    renderPage("market");

    await user.click(await screen.findByRole("button", { name: "№o1 ni o'chirish" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Buyurtmani o'chirish" });
    expect(dialog).toHaveTextContent("№o1 · Ali");
    expect(dialog).toHaveTextContent("Telefon g'ilofi · 2 ta · Uygacha");
    expect(dialog).toHaveTextContent(/50\s000 so'm/);
  });

  it("qator bosilsa buyurtma ochiladi (tanlanmaydi)", async () => {
    const user = userEvent.setup();
    renderPage("market");

    await user.click(await screen.findByText("Vali"));
    expect(await screen.findByText("EDIT PAGE")).toBeInTheDocument();
  });

  it("⭐ ega 2026-12-18: market o'zi chek chiqaradi — tanlanganlar termal 100×60, qabul so'rovi ketmaydi", async () => {
    const user = userEvent.setup();
    mocks.printOrderReceipts.mockResolvedValue({ orders: 1, pages: 1, jobs: 1, withoutQr: 0, delivery: ["printed"] });
    renderPage("market");

    const print = await screen.findByRole("button", { name: /^Chop etish/ });
    expect(print).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "№o2 ni tanlash" }));
    expect(screen.getByRole("region", { name: "Tanlangan buyurtmalar" })).toHaveTextContent(
      /1 ta buyurtma tanlandi · 70\s000 so'm/,
    );
    await user.click(screen.getByRole("button", { name: "Chop etish 1" }));
    await user.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Brauzer orqali/ }));

    expect(mocks.printOrderReceipts).toHaveBeenCalledWith([expect.objectContaining({ id: "o2" })], {
      sheet: "thermal",
      output: "browser",
    });
    expect(screen.queryByText("EDIT PAGE")).not.toBeInTheDocument();
    expect(mocks.receiveMutate).not.toHaveBeenCalled();
    expect(mocks.transferMutate).not.toHaveBeenCalled();
  });

  it("market: «Barchasini tanlash» → A4 varaq, ikkala buyurtma", async () => {
    const user = userEvent.setup();
    mocks.printOrderReceipts.mockResolvedValue({ orders: 2, pages: 1, jobs: 1, withoutQr: 0, delivery: ["printed"] });
    renderPage("market");

    await user.click(await screen.findByRole("button", { name: "Barchasini tanlash" }));
    await user.click(screen.getByRole("button", { name: "Chop etish 2" }));
    await user.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /A4 varaq/ }));

    expect(mocks.printOrderReceipts).toHaveBeenCalledWith(
      [expect.objectContaining({ id: "o1" }), expect.objectContaining({ id: "o2" })],
      { sheet: "a4", output: "browser" },
    );
  });
});

describe("NewOrderDetail — takroriy telefon raqami ogohlantirishi", () => {
  it("bitta raqamga ikki yangi buyurtma — ogohlantirish va qatorlarda «Takroriy raqam»", async () => {
    const [first, second] = baseOrders();
    mocks.orders = [first, { ...second, customer: { id: "c9", name: "Ali aka", phone_number: "90 111 22 33" } }];
    renderPage("registrator");

    const alert = await screen.findByTestId("market-orders-duplicate-phones");
    expect(alert).toHaveTextContent("Takroriy telefon raqamlar aniqlandi");
    expect(alert).toHaveTextContent("1 ta telefon raqam bir nechta yangi buyurtmada takrorlanmoqda");
    expect(alert).toHaveTextContent("№o1, №o2");
    expect(alert).toHaveTextContent("Ali, Ali aka");
    expect(screen.getAllByText("Takroriy raqam").length).toBeGreaterThanOrEqual(2);
  });

  it("raqamlar har xil — ogohlantirish chiqmaydi", async () => {
    renderPage("registrator");
    await screen.findByRole("button", { name: "Tanlovni bekor qilish" });
    expect(screen.queryByTestId("market-orders-duplicate-phones")).not.toBeInTheDocument();
    expect(screen.queryByText("Takroriy raqam")).not.toBeInTheDocument();
  });
});
