import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import RefusedMails from "./refusedMails";
import { renderWithProviders } from "../../../test/test-utils";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";

const getRefusedMailsMock = vi.fn();
const getRefusedMailsCourierMock = vi.fn();
const getOutgoingMock = vi.fn();
const getBranchWaitingMock = vi.fn();
/** Jo'natilmagan bekorlar: `unsent` — server aynan jo'natadigani (`null` — olib bo'lmadi), `courier` — tab soni. */
const unsentMocks = vi.hoisted(() => ({ courier: 0, unsent: null as number | null }));

vi.mock("../../../entities/orders", () => ({
  useOrders: () => ({
    useGetCourierOrderCounts: ({ enabled }: { enabled: boolean }) => ({
      data: enabled ? { waiting: 0, all: 0, cancelled: unsentMocks.courier } : undefined,
    }),
  }),
}));
vi.mock("../../../entities/order/api/unsentCancelledCount", () => ({
  useUnsentCancelledCount: ({ enabled }: { enabled: boolean }) => (enabled ? unsentMocks.unsent : undefined),
}));

vi.mock("../../../entities/mails", () => ({
  useMails: () => ({
    useGetOutgoingRefusedMails: getOutgoingMock,
    useGetBranchWaitingRefusedMails: getBranchWaitingMock,
    useGetRefusedMails: getRefusedMailsMock,
    useGetRefusedMailsCourier: getRefusedMailsCourierMock,
  }),
  // CY4FfGex «Universal qabul» (ichki tab) — so'rov shu faylda tekshirilmaydi (`quickReceive/*.test.tsx`).
  useHqQuickReceiveCancelled: () => ({ mutateAsync: vi.fn() }),
}));

const roleState = (role: string) => ({ role: { id: "1", role, region: null, name: role } });

/** Menejer filial turi bilan (HQ — jadval, qolganlari — kartalar; `model/mailsCardView.ts`). */
const managerState = (branchType: string) => ({
  ...roleState("manager"),
  user: {
    user: { id: "m-1", role: "manager", branch: { id: "1", type: branchType } },
    isAuthenticated: true,
    accessToken: null,
    loading: false,
    isAppInitializing: false,
    error: null,
  },
});

const dateOf = (iso: string) => formatDateTimeLocalized(iso, { language: "uz" });

const LocationProbe = () => {
  const location = useLocation();
  return (
    <>
      <output data-testid="location">{location.pathname}</output>
      <output data-testid="location-search">{location.search}</output>
      <output data-testid="location-state">{JSON.stringify(location.state ?? null)}</output>
    </>
  );
};

const renderRefused = (layout: "card" | "page", role: string, state: unknown = roleState(role)) =>
  renderWithProviders(
    <>
      <RefusedMails layout={layout} />
      <LocationProbe />
    </>,
    { route: "/mails/refused", preloadedState: state as never },
  );

const REFUSED_STATE_2459 = {
  fromTab: "refused",
  type: "refused",
  fallbackRegionId: "3",
  fallbackRegionName: "Andijon",
};

/** «N kundan beri kutmoqda» vaqtga bog'liq — soat 2026-10-09 10:00 (UTC) da qotirilgan. */
const NOW = new Date("2026-10-09T10:00:00.000Z");

const MAILS = [
  {
    id: "2471",
    createdAt: "2026-10-07T11:02:00.000Z",
    updatedAt: "2026-10-07T11:02:00.000Z",
    courier_id: "5",
    post_total_price: 1_860_000,
    order_quantity: 9,
    qr_code_token: "qr-2471",
    branch_id: "16",
    region_id: "21",
    region: { id: "21", name: "Surxondaryo", sato_code: "" },
    status: "canceled",
    courier: { id: "5", name: "Sherzod Komilov" },
    sender: { id: "5", name: "Sherzod Komilov", role: "courier", branch: { id: "16", name: "Urgut filiali" } },
    destination_branch: { id: "1", name: "Bosh ofis (Toshkent)" },
    returned_from_post_id: null,
  },
  {
    id: "2459",
    createdAt: "2026-10-05T14:05:00.000Z",
    updatedAt: "2026-10-05T14:05:00.000Z",
    courier_id: "7",
    post_total_price: 813_000,
    order_quantity: 4,
    qr_code_token: "qr-2459",
    branch_id: "40",
    region_id: "3",
    region: { id: "3", name: "Andijon", sato_code: "" },
    status: "canceled",
    courier: { id: "7", name: "Jasur Tursunov" },
  },
];

const loaded = (data: unknown[]) => ({ data: { data }, isLoading: false, isError: false, error: null, refetch: vi.fn() });
const idle = { data: undefined, isLoading: false, isError: false, refetch: vi.fn() };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  unsentMocks.courier = 0;
  unsentMocks.unsent = null;
  getRefusedMailsMock.mockReturnValue(idle);
  getRefusedMailsCourierMock.mockReturnValue(idle);
  getOutgoingMock.mockReturnValue(idle);
  getBranchWaitingMock.mockReturnValue(idle);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RefusedMails", () => {

  it("Bosh ofis: «Kimdan» ustuni (jo'natgan filial va odam), «N kundan beri kutmoqda» va «Rad etilgan» belgisi", () => {
    getRefusedMailsMock.mockReturnValue(loaded(MAILS));

    renderRefused("card", "superadmin");

    expect(getRefusedMailsMock).toHaveBeenCalledWith({ enabled: true });
    expect(getRefusedMailsCourierMock).toHaveBeenCalledWith({ enabled: false });
    expect(
      screen.getByText(
        "Filiallar va kuryerlar jo'natgan bekor buyurtmalar. Pochtani oching va buyurtmalarni skanerlab qabul qiling.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText((_, node) => node?.tagName === "P" && node.textContent === "2 ta viloyat · 13 ta buyurtma · jami 2 673 000 so'm")).toBeInTheDocument();

    const table = screen.getByRole("table", { name: "Rad etilgan pochtalar" });
    expect(within(table).getByRole("columnheader", { name: "Kimdan" })).toBeInTheDocument();
    // Har qatorda bir xil «Bosh ofis» chiqaradigan «Filial» ustuni yo'q.
    expect(within(table).queryByRole("columnheader", { name: "Filial" })).not.toBeInTheDocument();
    expect(within(table).getByText("Urgut filiali")).toBeInTheDocument();
    expect(within(table).getByText("Sherzod Komilov")).toBeInTheDocument();
    // Jo'natuvchi noma'lum (eski pochta) — kuryer nomi.
    expect(within(table).getAllByText("Jasur Tursunov").length).toBeGreaterThan(0);
    expect(within(table).getByText("1 kundan beri kutmoqda")).toBeInTheDocument();
    expect(within(table).getByText("3 kundan beri kutmoqda")).toBeInTheDocument();
    expect(within(table).getAllByText("Rad etilgan")).toHaveLength(2);
    expect(within(table).getByRole("link", { name: "№2471 rad etilgan pochtani ochish" })).toBeInTheDocument();
    // «Viloyat» filtri (ega qarori 2026-11-09) — qidiruvli, bo'sh holatda «Barchasi».
    const field = screen.getByRole("combobox", { name: "Viloyat" });
    expect(field.tagName).toBe("INPUT");
    expect(field).toHaveAttribute("placeholder", "Barchasi");
  });

  it("«Viloyat» qidiruvli filtri (ega qarori 2026-11-09): yozib topiladi, «Barchasi» chiqmaydi, Enter filtrlaydi, × tozalaydi", async () => {
    const user = userEvent.setup();
    getRefusedMailsMock.mockReturnValue(loaded(MAILS));

    renderRefused("card", "superadmin");

    const field = screen.getByRole("combobox", { name: "Viloyat" });
    // «a» — Andijon ham, «Barchasi» ham mos; yozilganda «Barchasi» ro'yxatda yo'q.
    await user.type(field, "a");
    expect(within(await screen.findByRole("listbox")).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Andijon",
      "Surxondaryo",
    ]);
    await user.keyboard("{Enter}");

    const table = screen.getByRole("table", { name: "Rad etilgan pochtalar" });
    expect(within(table).getByRole("link", { name: "№2459 rad etilgan pochtani ochish" })).toBeInTheDocument();
    expect(within(table).queryByRole("link", { name: "№2471 rad etilgan pochtani ochish" })).not.toBeInTheDocument();
    expect(screen.getByText((_, node) => node?.tagName === "P" && node.textContent === "1 ta viloyat · 4 ta buyurtma · jami 813 000 so'm")).toBeInTheDocument();
    // Izoh joyida qoladi.
    expect(screen.getByText(/^Filiallar va kuryerlar jo'natgan bekor buyurtmalar\./)).toBeInTheDocument();

    // Mos yo'q — «Topilmadi», filtr o'zgarmaydi.
    await user.click(screen.getByRole("combobox", { name: "Viloyat" }));
    await user.keyboard("xorazm");
    expect(within(await screen.findByRole("listbox")).queryAllByRole("option")).toHaveLength(0);
    await user.keyboard("{Escape}");
    expect(within(table).getByRole("link", { name: "№2459 rad etilgan pochtani ochish" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tozalash" }));
    expect(within(table).getByRole("link", { name: "№2471 rad etilgan pochtani ochish" })).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: "№2459 rad etilgan pochtani ochish" })).toBeInTheDocument();
  });

  it("filial menejeri (kartalar) va kuryer (sahifa) ham «Viloyat» bilan toraytiradi", async () => {
    const user = userEvent.setup();
    getRefusedMailsMock.mockReturnValue(loaded(MAILS));

    const { unmount } = renderRefused("card", "manager", managerState("REGIONAL"));
    await user.type(screen.getByRole("combobox", { name: "Viloyat" }), "surx");
    await user.keyboard("{Enter}");
    let links = within(screen.getByRole("list", { name: "Rad etilgan pochtalar" })).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/mails/2471"]);
    unmount();

    getRefusedMailsCourierMock.mockReturnValue(loaded(MAILS));
    renderRefused("page", "courier");
    await user.type(screen.getByRole("combobox", { name: "Viloyat" }), "andi");
    await user.keyboard("{Enter}");
    links = within(screen.getByRole("list", { name: "Rad etilgan pochtalar" })).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/mails/2459"]);
  });

  it("HQ manager keeps the table and opens the refused mail with type=refused state", async () => {
    const user = userEvent.setup();
    getRefusedMailsMock.mockReturnValue(loaded(MAILS));

    renderRefused("card", "manager", managerState("HQ"));
    expect(screen.queryByRole("list", { name: "Rad etilgan pochtalar" })).not.toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Rad etilgan pochtalar" });
    expect(within(table).getByRole("columnheader", { name: "Kimdan" })).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: "Filial" })).not.toBeInTheDocument();
    expect(within(table).getAllByText("Sherzod Komilov").length).toBeGreaterThan(0);
    await user.click(within(screen.getByRole("table", { name: "Rad etilgan pochtalar" })).getByRole("link", { name: "№2459" }));

    expect(screen.getByTestId("location")).toHaveTextContent("/mails/2459");
    expect(JSON.parse(screen.getByTestId("location-state").textContent ?? "null")).toEqual(REFUSED_STATE_2459);
  });

  it("branch manager: date cards (newest first) with the courier and «Rad etilgan» badge, same router state", async () => {
    const user = userEvent.setup();
    getRefusedMailsMock.mockReturnValue(loaded([MAILS[1], MAILS[0]]));

    renderRefused("card", "manager", managerState("REGIONAL"));

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(
      screen.getByText("Kuryer qaytargan pochtalar. Pochtani oching va buyurtmalarni skanerlab qabul qiling."),
    ).toBeInTheDocument();
    expect(screen.getByText((_, node) => node?.tagName === "P" && node.textContent === "2 ta viloyat · 13 ta buyurtma · jami 2 673 000 so'm")).toBeInTheDocument();

    const list = screen.getByRole("list", { name: "Rad etilgan pochtalar" });
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/mails/2471", "/mails/2459"]);
    expect(links[1]).toHaveAccessibleName(
      `Rad etilgan pochta №2459, Andijon, Rad etilgan, 3 kundan beri kutmoqda, ${dateOf(MAILS[1].createdAt)}, 4 ta buyurtma, 813 000 so'm — ochish`,
    );
    expect(within(links[1]).getByText("Kuryer: Jasur Tursunov")).toBeInTheDocument();
    expect(within(links[1]).getByText("Rad etilgan")).toBeInTheDocument();

    await user.click(links[1]);
    expect(screen.getByTestId("location")).toHaveTextContent("/mails/2459");
    expect(JSON.parse(screen.getByTestId("location-state").textContent ?? "null")).toEqual(REFUSED_STATE_2459);
  });

  it("renders empty state", () => {
    getRefusedMailsMock.mockReturnValue(loaded([]));

    renderRefused("card", "admin");

    expect(screen.getByText("Rad etilgan pochta yo'q")).toBeInTheDocument();
  });

  it("renders the error state with retry", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    getRefusedMailsMock.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error("x"), refetch });

    renderRefused("card", "registrator");

    expect(screen.getByText("Ma'lumotlarni yuklab bo'lmadi")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("courier: read-only note, stat cards and date cards without the courier name", async () => {
    const user = userEvent.setup();
    getRefusedMailsCourierMock.mockReturnValue(loaded(MAILS));

    renderRefused("page", "courier");

    expect(getRefusedMailsCourierMock).toHaveBeenCalledWith({ enabled: true });
    expect(screen.getByRole("note")).toHaveTextContent(
      "Filialga jo'natgan bekor buyurtmalaringiz. Filial qabul qilganlari 14 kun shu yerda turadi, keyin «Eski» bo'limiga o'tadi.",
    );
    expect(screen.getByRole("heading", { name: "Rad etilgan pochtalar" })).toBeInTheDocument();
    expect(screen.getByText("Faqat ko'rish uchun — qabulni filial bajaradi")).toBeInTheDocument();
    expect(screen.getByText("Jami summa")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    const list = screen.getByRole("list", { name: "Rad etilgan pochtalar" });
    const card = within(list).getByRole("link", {
      name: `Rad etilgan pochta №2471, Surxondaryo, Rad etilgan, 1 kundan beri kutmoqda, ${dateOf(MAILS[0].createdAt)}, 9 ta buyurtma, 1 860 000 so'm — ochish`,
    });
    expect(within(card).getByText(dateOf(MAILS[0].createdAt))).toBeInTheDocument();
    expect(within(card).getByText("Pochta №2471")).toBeInTheDocument();
    expect(within(card).getByText("Qayerga: Bosh ofis (Toshkent)")).toBeInTheDocument();
    expect(within(list).queryByText(/Kuryer:/)).not.toBeInTheDocument();

    await user.click(card);
    expect(screen.getByTestId("location")).toHaveTextContent("/mails/2471");
    expect(JSON.parse(screen.getByTestId("location-state").textContent ?? "null")).toMatchObject({
      fromTab: "refused",
      type: "refused",
    });
  });

  it("kuryer: ochiqlari tepada, filial qabul qilgani pastda belgisi bilan; filial olmagani «sizda»; xulosa faqat ochiqlardan", () => {
    getRefusedMailsCourierMock.mockReturnValue(
      loaded([
        { ...MAILS[0], id: "2480", status: "canceled_received", createdAt: "2026-10-09T08:00:00.000Z" },
        { ...MAILS[1], returned_from_post_id: "2440" },
      ]),
    );

    renderRefused("page", "courier");

    const links = within(screen.getByRole("list", { name: "Rad etilgan pochtalar" })).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/mails/2459", "/mails/2480"]);
    expect(within(links[0]).getByText("Filial qabul qilmadi — sizda")).toBeInTheDocument();
    expect(within(links[0]).getByText("3 kundan beri kutmoqda")).toBeInTheDocument();
    expect(within(links[1]).getByText("Filial qabul qildi")).toBeInTheDocument();
    expect(within(links[1]).queryByText(/kutmoqda/)).not.toBeInTheDocument();
    // «Qabul kutayotgan pochtalar» — 1 ta, buyurtmalar — 4 ta (qabul qilingani qo'shilmaydi).
    expect(screen.getByText("Qabul kutayotgan pochtalar")).toBeInTheDocument();
    expect(screen.getAllByText("813 000").length).toBeGreaterThan(0);
  });

  it("kuryer, bo'sh ro'yxat: buyurtmalar qayerdaligi aytiladi, jo'natilmagani — soni va havolasi bilan", () => {
    unsentMocks.courier = 12;
    getRefusedMailsCourierMock.mockReturnValue(loaded([]));

    renderRefused("page", "courier");

    expect(screen.getByText("Rad etilgan pochta yo'q")).toBeInTheDocument();
    expect(screen.getByText(/^Bekor buyurtmalarni filialga jo'natsangiz, pochtasi shu yerda ko'rinadi\./)).toBeInTheDocument();
    expect(screen.getByText("Sizda 12 ta bekor buyurtma turibdi — hali filialga jo'natilmagan.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jo'natishga o'tish" })).toHaveAttribute("href", "/orders?status=cancelled");
  });

  it("Bosh ofis kuryeri: hamma matnda filial emas — Bosh ofis", () => {
    unsentMocks.unsent = 4;
    const base = managerState("HQ");
    const hqCourier = { ...roleState("courier"), user: { ...base.user, user: { ...base.user.user, role: "courier" } } };
    getRefusedMailsCourierMock.mockReturnValue(loaded([{ ...MAILS[0], status: "canceled_received" }]));
    const { unmount } = renderRefused("page", "courier", hqCourier);
    expect(screen.getByText("Sizda 4 ta bekor buyurtma turibdi — hali Bosh ofisga jo'natilmagan.")).toBeInTheDocument();
    expect(screen.getByText(/^Bosh ofisga jo'natgan bekor buyurtmalaringiz\./)).toBeInTheDocument();
    expect(screen.getByText("Faqat ko'rish uchun — qabulni Bosh ofis bajaradi")).toBeInTheDocument();
    expect(screen.getByText("Bosh ofis qabul qildi")).toBeInTheDocument();
    unmount();

    getRefusedMailsCourierMock.mockReturnValue(loaded([]));
    renderRefused("page", "courier", hqCourier);
    expect(screen.getByText(/^Bekor buyurtmalarni Bosh ofisga jo'natsangiz/)).toBeInTheDocument();
  });

  it("⭐ eslatma soni — server aynan jo'natadigani: kuryerda ham tab soni emas, hammasi jo'natilgan bo'lsa eslatma yo'q", () => {
    unsentMocks.courier = 12;
    unsentMocks.unsent = 9;
    getRefusedMailsCourierMock.mockReturnValue(loaded([]));
    const { unmount } = renderRefused("page", "courier");
    expect(screen.getByText("Sizda 9 ta bekor buyurtma turibdi — hali filialga jo'natilmagan.")).toBeInTheDocument();
    unmount();

    unsentMocks.unsent = 0;
    renderRefused("page", "courier");
    expect(screen.queryByRole("link", { name: "Jo'natishga o'tish" })).toBeNull();
  });

  it("courier phone: date cards named «Rad etilgan pochta №X, …» (maket `courier-mails-refused`)", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(max-width: 767px)",
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    getRefusedMailsCourierMock.mockReturnValue(loaded(MAILS));

    renderRefused("page", "courier");

    expect(screen.queryByRole("heading", { name: "Rad etilgan pochtalar" })).not.toBeInTheDocument();
    const card = screen.getByRole("link", {
      name: /^Rad etilgan pochta №2471, Surxondaryo, .+, 9 ta buyurtma, 1 860 000 so'm — ochish$/,
    });
    expect(card).toHaveTextContent(dateOf(MAILS[0].createdAt));
    expect(card).toHaveTextContent("Pochta №2471");
    expect(card).toHaveTextContent("Surxondaryo");
    expect(card).toHaveTextContent("9 ta buyurtma");
    expect(card).toHaveTextContent("Rad etilgan");
    vi.restoreAllMocks();
  });
});

describe("RefusedMails — filial menejeri: «Qabul qilish kerak | Bosh ofisga jo'natilgan»", () => {
  const SENT = [
    { ...MAILS[0], id: "2490", sender: { id: "m-1", name: "Dilshod Rahimov", role: "manager", branch: { id: "16", name: "Urgut filiali" } }, courier: null },
    { ...MAILS[1], id: "2485", status: "canceled_received", sender: null, courier: null },
  ];

  it("⭐ telefon: guruh nomi qisqa va soni ko'rinadi, ekran o'quvchiga — to'liq nomi", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(max-width: 767px)",
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    getRefusedMailsMock.mockReturnValue(loaded([MAILS[1]]));
    getOutgoingMock.mockReturnValue(loaded(SENT));
    renderRefused("card", "manager", managerState("REGIONAL"));

    expect(screen.getByRole("radio", { name: "Qabul qilish kerak · 1" })).toHaveTextContent(/^Kelgan · 1$/);
    expect(screen.getByRole("radio", { name: "Bosh ofisga jo'natilgan · 1" })).toHaveTextContent(/^Jo'natilgan · 1$/);
    vi.restoreAllMocks();
  });

  it("ikki guruh ochiqlari soni bilan; jo'natilgani — faqat ko'rish, holati bilan ochiladi", async () => {
    const user = userEvent.setup();
    getRefusedMailsMock.mockReturnValue(loaded([{ ...MAILS[1], returned_from_post_id: "2400" }]));
    getOutgoingMock.mockReturnValue(loaded(SENT));
    unsentMocks.unsent = 27;

    renderRefused("card", "manager", managerState("REGIONAL"));

    expect(getOutgoingMock).toHaveBeenCalledWith({ enabled: true });
    expect(screen.getByRole("radio", { name: "Qabul qilish kerak · 1" })).toBeChecked();
    // Kelgan, jo'natuvchisi kuryer emas, qaytgan — Bosh ofis qaytargan.
    expect(screen.getByText("Bosh ofis qaytargan")).toBeInTheDocument();
    expect(
      screen.getByText("Filialingizda 27 ta bekor buyurtma turibdi — hali Bosh ofisga jo'natilmagan."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jo'natishga o'tish" })).toHaveAttribute(
      "href",
      "/orders?status=cancelled%2Ccancelled%20(sent)",
    );

    await user.click(screen.getByRole("radio", { name: "Bosh ofisga jo'natilgan · 1" }));
    expect(screen.getByTestId("location-search")).toHaveTextContent("?view=sent");
    const links = within(screen.getByRole("list", { name: "Rad etilgan pochtalar" })).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/mails/2490", "/mails/2485"]);
    expect(within(links[0]).getByText("Qabul kutilmoqda")).toBeInTheDocument();
    expect(within(links[0]).getByText("Jo'natgan: Dilshod Rahimov")).toBeInTheDocument();
    expect(within(links[1]).getByText("Bosh ofis qabul qildi")).toBeInTheDocument();

    await user.click(links[0]);
    expect(JSON.parse(screen.getByTestId("location-state").textContent ?? "null")).toMatchObject({
      type: "refused",
      direction: "outgoing",
    });
  });

  it("qabul qilingan pochta — tarixi ochiladi (ochiq bekorlar ro'yxati u yerda bo'sh)", async () => {
    const user = userEvent.setup();
    getOutgoingMock.mockReturnValue(loaded(SENT));
    renderRefused("card", "manager", managerState("REGIONAL"));
    await user.click(screen.getByRole("radio", { name: "Bosh ofisga jo'natilgan · 1" }));
    await user.click(within(screen.getByRole("list", { name: "Rad etilgan pochtalar" })).getAllByRole("link")[1]);
    const state = JSON.parse(screen.getByTestId("location-state").textContent ?? "null");
    expect(state).toMatchObject({ fromTab: "refused", view: "old", direction: "outgoing" });
    expect(state).not.toHaveProperty("type");
  });

  it("⭐ filial registratori ham ko'radi (jadvalda, jo'natgani bilan); filiali noma'lum yoki Bosh ofis registratori — yo'q", async () => {
    const user = userEvent.setup();
    const registratorState = (branchType: string | null) => {
      const state = managerState(branchType ?? "");
      const branch = branchType ? { id: "16", type: branchType } : null;
      return { ...roleState("registrator"), user: { ...state.user, user: { ...state.user.user, role: "registrator", branch } } };
    };
    getRefusedMailsMock.mockReturnValue(loaded([MAILS[1]]));
    getOutgoingMock.mockReturnValue(loaded(SENT));

    const { unmount } = renderRefused("card", "registrator", registratorState("REGIONAL"));
    // U qabul qila olmaydi (server 403) — «skanerlab qabul qiling» deyilmaydi (staging, P24).
    expect(
      screen.getByText("Kuryer qaytargan pochtalar. Ularni filial menejeri qabul qiladi — siz ro'yxatini ko'ra olasiz."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/skanerlab qabul qiling/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Bosh ofisga jo'natilgan · 1" }));
    const table = screen.getByRole("table");
    expect(within(table).getByText("Qabul kutilmoqda")).toBeInTheDocument();
    expect(within(table).getByText("Bosh ofis qabul qildi")).toBeInTheDocument();
    expect(within(table).getByText("Dilshod Rahimov")).toBeInTheDocument();
    unmount();

    for (const branchType of ["HQ", null]) {
      getOutgoingMock.mockClear();
      const view = renderRefused("card", "registrator", registratorState(branchType));
      expect(getOutgoingMock).toHaveBeenCalledWith({ enabled: false });
      expect(screen.queryByRole("radio", { name: /Bosh ofisga jo'natilgan/ })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it("jo'natilgani yo'q — nima ko'rinishi aytiladi; Bosh ofis xodimida guruh ham, so'rov ham yo'q", async () => {
    const user = userEvent.setup();
    getRefusedMailsMock.mockReturnValue(loaded(MAILS));
    getOutgoingMock.mockReturnValue(loaded([]));

    const { unmount } = renderRefused("card", "manager", managerState("REGIONAL"));
    await user.click(screen.getByRole("radio", { name: "Bosh ofisga jo'natilgan · 0" }));
    expect(screen.getByText("Bosh ofisga jo'natilgan pochta yo'q")).toBeInTheDocument();
    unmount();

    getOutgoingMock.mockClear();
    renderRefused("card", "manager", managerState("HQ"));
    expect(getOutgoingMock).toHaveBeenCalledWith({ enabled: false });
    expect(screen.queryByRole("radio", { name: /Bosh ofisga jo'natilgan/ })).not.toBeInTheDocument();
  });
});

describe("RefusedMails — admin: «Filiallarda kutmoqda» (2026-12-20)", () => {
  const WAITING = [{ ...MAILS[0], id: "2401", destination_branch: { id: "16", name: "Qiziltepa filiali" } }];

  it.each(["admin", "superadmin"])("⭐ %s filial hali qabul qilmagan pochtani topadi va faqat ko'rish uchun ochadi", async (role) => {
    const user = userEvent.setup();
    getRefusedMailsMock.mockReturnValue(loaded(MAILS));
    getBranchWaitingMock.mockReturnValue(loaded(WAITING));
    renderRefused("card", role);

    await user.click(screen.getByRole("radio", { name: "Filiallarda kutmoqda · 1" }));
    expect(screen.getByTestId("location-search")).toHaveTextContent("?view=branches");
    const table = within(screen.getByRole("table"));
    expect(table.getByRole("columnheader", { name: "Filial" })).toBeInTheDocument();
    expect(table.getByText("Qiziltepa filiali")).toBeInTheDocument();
    expect(table.getByText("Sherzod Komilov")).toBeInTheDocument();
    expect(table.queryByText("№2471")).not.toBeInTheDocument();

    await user.click(table.getAllByRole("link", { name: /2401/ })[0]);
    expect(screen.getByTestId("location")).toHaveTextContent("/mails/2401");
    expect(JSON.parse(screen.getByTestId("location-state").textContent ?? "null")).toMatchObject({
      type: "refused",
      direction: "branches",
    });
  });

  it("kutayotgani yo'q — nima ko'rinishi aytiladi; boshqa rolda guruh ham, so'rov ham yo'q", async () => {
    const user = userEvent.setup();
    getRefusedMailsMock.mockReturnValue(loaded(MAILS));
    getBranchWaitingMock.mockReturnValue(loaded([]));
    const { unmount } = renderRefused("card", "admin");
    await user.click(screen.getByRole("radio", { name: "Filiallarda kutmoqda · 0" }));
    expect(screen.getByText("Filiallarda kutayotgan pochta yo'q")).toBeInTheDocument();
    unmount();

    getBranchWaitingMock.mockClear();
    renderRefused("card", "manager", managerState("HQ"));
    expect(getBranchWaitingMock).toHaveBeenCalledWith({ enabled: false });
    expect(screen.queryByRole("radio", { name: /Filiallarda/ })).not.toBeInTheDocument();
  });
});

describe("RefusedMails — ichki tablar «Pochtalar | Universal qabul» (CY4FfGex)", () => {
  beforeEach(() => {
    getRefusedMailsMock.mockReturnValue(loaded(MAILS));
    getRefusedMailsCourierMock.mockReturnValue(idle);
  });

  const hqState = (role: string, branchType: string) => ({
    ...roleState(role),
    user: {
      user: { id: `${role}-1`, role, branch: { id: "1", type: branchType } },
      isAuthenticated: true,
      accessToken: null,
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  });

  it.each([
    ["superadmin", roleState("superadmin")],
    ["admin", roleState("admin")],
    ["HQ menejeri", hqState("manager", "HQ")],
    ["HQ registratori", hqState("registrator", "HQ")],
  ])("%s: ikki tab, sukut «Pochtalar» (ro'yxat avvalgidek); «Universal qabul» → ?view=quick", async (_label, state) => {
    const user = userEvent.setup();
    renderRefused("card", "superadmin", state);
    const group = screen.getByRole("radiogroup", { name: "Rad etilganlar bo'limi" });
    expect(within(group).getByRole("radio", { name: "Pochtalar" })).toBeChecked();
    expect(screen.getByText("Surxondaryo")).toBeInTheDocument();

    await user.click(within(group).getByRole("radio", { name: "Universal qabul" }));
    expect(screen.getByTestId("location-search")).toHaveTextContent("?view=quick");
    expect(screen.getByRole("textbox", { name: "Buyurtma raqami yoki QR kod" })).toBeInTheDocument();
    expect(screen.queryByText("Surxondaryo")).not.toBeInTheDocument();

    await user.click(within(group).getByRole("radio", { name: "Pochtalar" }));
    expect(screen.getByTestId("location-search")).toBeEmptyDOMElement();
    expect(screen.getByText("Surxondaryo")).toBeInTheDocument();
  });

  it.each([
    ["kuryer", "page" as const, roleState("courier")],
    ["viloyat filiali menejeri", "card" as const, hqState("manager", "REGIONAL")],
    ["viloyat registratori", "card" as const, hqState("registrator", "REGIONAL")],
  ])("%s: «Universal qabul» yo'q, ?view=quick e'tiborsiz", (_label, layout, state) => {
    if (layout === "page") getRefusedMailsCourierMock.mockReturnValue(loaded(MAILS));
    renderWithProviders(<RefusedMails layout={layout} />, {
      route: "/mails/refused?view=quick",
      preloadedState: state as never,
    });
    expect(screen.queryByRole("radio", { name: "Universal qabul" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Buyurtma raqami yoki QR kod" })).not.toBeInTheDocument();
  });
});
