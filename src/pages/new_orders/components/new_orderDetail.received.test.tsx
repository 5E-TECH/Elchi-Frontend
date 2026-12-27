import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import NewOrderDetail from "./new_orderDetail";

/**
 * rW9GHdyU — market sahifasi: «Kutyapti | Qabul qilingan», qabul kuni, kim va qachon qabul qilgan. So'rovlar haqiqiy
 * hook'lar orqali (faqat `api` soxta): son va ro'yxat backend shartnomasidagidek keladi.
 */
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../../../shared/api/api", () => ({
  api: { get: mocks.get, post: mocks.post, patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  API_TIMEOUT_MS: 20_000,
  LONG_REQUEST_TIMEOUT_MS: 120_000,
}));
vi.mock("../../../shared/lib/useOrderQrScanner", () => ({ useOrderQrScanner: () => undefined }));

type Params = { start_day?: string; end_day?: string; page?: number; limit?: number };
type Received = { id: string; status?: string; received_at: string; by?: string | null };

const receivedRow = ({ id, status = "received", received_at, by = "TEST registrator" }: Received) => ({
  id,
  order_number: `EL-${id}`,
  market_id: "37",
  status,
  display_status: status,
  total_price: 100000,
  customer: { id: "501", name: `Mijoz ${id}`, phone_number: "+998900000000" },
  district: { id: "12", name: "TEST tuman" },
  region: { id: "3", name: "TEST viloyat" },
  received_at,
  received_by: by === null ? null : { id: "9", name: by, role: "registrator" },
});

const newOrder = (id: string) => ({
  id,
  status: "new",
  where_deliver: "center",
  total_price: 50000,
  paid_amount: 0,
  to_be_paid: 50000,
  createdAt: "2026-12-01T05:00:00.000Z",
  comment: null,
  address: null,
  items: [],
  customer: { id: "c", name: `Yangi ${id}`, phone_number: "+998900000001" },
  market: { id: "37", name: "TEST market" },
});

/** Server: `days[kun]` — o'sha kuni qabul qilinganlar; kun berilmasa — bugun. */
let waiting: ReturnType<typeof newOrder>[] = [];
let days: Record<string, Received[]> = {};
const TODAY = "2026-12-01";

const inRange = (params: Params = {}) =>
  Object.entries(days)
    .filter(([day]) => day >= (params.start_day ?? TODAY) && day <= (params.end_day ?? TODAY))
    .sort(([a], [b]) => b.localeCompare(a))
    .flatMap(([, rows]) => rows);

const respond = (url: string, config?: { params?: Params }) => {
  const params = config?.params;
  if (url === "orders/markets/37/new") return { data: waiting };
  if (url === "orders/intake-progress") {
    const received = inRange(params).length;
    const counts = { total: received + waiting.length, received, waiting: waiting.length };
    return { data: { business_day: TODAY, totals: counts, markets: [{ market_id: "37", ...counts, market: { id: "37", name: "TEST market" } }] } };
  }
  if (url === "orders/markets/37/received") {
    const all = inRange(params);
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 50;
    return {
      data: {
        data: all.slice((page - 1) * limit, page * limit).map(receivedRow),
        total: all.length,
        totals: { orders: all.length, amount: all.length * 100000 },
      },
    };
  }
  return { data: [] };
};

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{`${pathname}${search}`}</span>;
};

const renderPage = (route = "/new-orders/37", role = "registrator") =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/new-orders/:marketId" element={<NewOrderDetail />} />
        <Route path="/orders/edit/:orderId" element={<p>TAFSILOT</p>} />
      </Routes>
      <LocationProbe />
    </>,
    {
      route,
      preloadedState: {
        role: { id: role === "market" ? "37" : "9", role, region: null, name: role },
        user: {
          user: { id: "9", role, ...(role === "registrator" ? { branch: { id: "1", type: "HQ" } } : {}) },
          isAuthenticated: true,
          accessToken: null,
          loading: false,
          isAppInitializing: false,
          error: null,
        },
      } as never,
    },
  );

const tab = (name: RegExp) => screen.getByRole("radio", { name });
const receivedRows = () =>
  within(screen.getByRole("table", { name: "Qabul qilingan buyurtmalar" })).getAllByRole("row").slice(1);
const receivedCalls = () =>
  mocks.get.mock.calls.filter(([url]) => url === "orders/markets/37/received").map(([, config]) => config.params);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T10:00:00.000Z") });
  mocks.get.mockReset();
  mocks.get.mockImplementation((url: string, config?: { params?: Params }) =>
    Promise.resolve({ data: respond(url, config) }),
  );
  waiting = [];
  days = {};
});
afterEach(() => vi.useRealTimers());

describe("Market sahifasi — «Kutyapti | Qabul qilingan» (rW9GHdyU)", () => {
  it("⭐ TC1: bugun hammasi qabul qilingan — «Qabul qilingan» ochiladi, soni ro'yxat bilan teng", async () => {
    days[TODAY] = Array.from({ length: 18 }, (_, i) => ({ id: String(100 + i), received_at: `${TODAY}T05:20:00.000Z` }));
    renderPage();

    await waitFor(() => expect(receivedRows()).toHaveLength(18));
    expect(tab(/^Qabul qilingan 18$/)).toBeChecked();
    expect(tab(/^Kutyapti 0$/)).not.toBeChecked();
    expect(screen.getByTestId("market-orders-received-summary")).toHaveTextContent("18 ta buyurtma · jami 1 800 000 so'm");
    expect(screen.queryByText("Bugun yangi buyurtma yo'q")).not.toBeInTheDocument();
    // Kutayotgan buyurtma yo'q bo'lsa ham sarlavhada market nomi turadi.
    expect(screen.getByRole("heading", { level: 1, name: "TEST market" })).toBeInTheDocument();
    // Qabul qilish tugmasi kutayotganlar ko'rinmay turgan bo'limda chiqmaydi.
    expect(screen.queryByRole("button", { name: /^Qabul qilish/ })).not.toBeInTheDocument();
    expect(receivedCalls()[0]).toEqual({ page: 1, limit: 50 });
  });

  it("⭐ kutayotgan bor — «Kutyapti» ochiladi, qabul qilinganlar so'ralmaydi; tab URL'da qoladi", async () => {
    const user = userEvent.setup();
    waiting = [newOrder("1"), newOrder("2")];
    days[TODAY] = [{ id: "100", received_at: `${TODAY}T05:20:00.000Z` }];
    renderPage();

    await waitFor(() => expect(tab(/^Kutyapti 2$/)).toBeChecked());
    expect(await screen.findByRole("button", { name: /^Qabul qilish — 2 ta/ })).toBeInTheDocument();
    expect(receivedCalls()).toEqual([]);

    await user.click(tab(/^Qabul qilingan 1$/));
    await waitFor(() => expect(receivedRows()).toHaveLength(1));
    expect(screen.getByTestId("location")).toHaveTextContent("/new-orders/37?tab=received");

    // Ochiq tanlov ustun: hammasi qabul qilingan bo'lsa ham xodim «Kutyapti» ni ko'ra oladi.
    await user.click(tab(/^Kutyapti/));
    expect(screen.getByTestId("location")).toHaveTextContent("/new-orders/37?tab=waiting");
  });

  it("⭐ TC2/TC3/TC4: kechagi kun — vaqt, boshqa xodim ham, hozirgi holat; qator tafsilotni ochadi", async () => {
    const user = userEvent.setup();
    waiting = [newOrder("1")];
    days = {
      [TODAY]: [{ id: "300", received_at: `${TODAY}T05:20:00.000Z` }],
      "2026-11-30": [
        { id: "201", status: "sold", received_at: "2026-11-30T12:05:00.000Z", by: "Birinchi xodim" },
        { id: "202", status: "on the road", received_at: "2026-11-30T05:20:00.000Z", by: "Ikkinchi xodim" },
        { id: "203", status: "cancelled", received_at: "2026-11-30T05:10:00.000Z", by: null },
      ],
    };
    // «Marketlar» dan kechagi kun bilan kelingan manzil (sahifa yangilansa ham shu).
    renderPage("/new-orders/37?tab=received&from=2026-11-30&to=2026-11-30");

    await waitFor(() => expect(receivedRows()).toHaveLength(3));
    expect(tab(/^Qabul qilingan 3$/)).toBeChecked();
    // Kutayotganlar — sanadan qat'i nazar hozirgi.
    expect(tab(/^Kutyapti 1$/)).toBeInTheDocument();
    expect(receivedCalls()[0]).toEqual({ start_day: "2026-11-30", end_day: "2026-11-30", page: 1, limit: 50 });
    const [sold, road, cancelled] = receivedRows();
    expect(sold).toHaveTextContent(/Mijoz 201.*Birinchi xodim.*Sotilgan.*100 000 so'm/);
    expect(road).toHaveTextContent(/Ikkinchi xodim.*Yo'lda/);
    expect(cancelled).toHaveTextContent(/Tizim.*Bekor/);

    await user.click(within(road).getByRole("link", { name: "№EL-100202" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/orders/edit/202");
  });

  it("sahifada boshqa kun tanlanadi; shu kuni hech narsa yo'q — «Bugunga qaytish»", async () => {
    const user = userEvent.setup();
    days[TODAY] = [{ id: "300", received_at: `${TODAY}T05:20:00.000Z` }];
    renderPage();
    await waitFor(() => expect(receivedRows()).toHaveLength(1));

    await user.click(screen.getByRole("button", { name: /^Qabul qilingan kun/ }));
    await user.click(await screen.findByRole("button", { name: "Kecha" }));
    expect(await screen.findByText("Bu sanada buyurtma qabul qilinmagan")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("?from=2026-11-30&to=2026-11-30");
    await waitFor(() => expect(tab(/^Qabul qilingan 0$/)).toBeChecked());

    await user.click(screen.getByRole("button", { name: "Bugunga qaytish" }));
    await waitFor(() => expect(receivedRows()).toHaveLength(1));
  });

  it("⭐ sahifalash serverda: 2-sahifa so'raladi, xulosa — butun kun", async () => {
    const user = userEvent.setup();
    days[TODAY] = Array.from({ length: 51 }, (_, i) => ({ id: String(100 + i), received_at: `${TODAY}T05:20:00.000Z` }));
    renderPage();
    await waitFor(() => expect(receivedRows()).toHaveLength(50));
    await user.click(screen.getByRole("button", { name: /Keyingi/ }));
    await waitFor(() => expect(receivedRows()).toHaveLength(1));
    expect(receivedCalls().at(-1)).toEqual({ page: 2, limit: 50 });
    expect(screen.getByTestId("market-orders-received-summary")).toHaveTextContent("51 ta buyurtma");
  });

  it("⭐ TC5: market roli — o'z ro'yxatida ham ikki bo'lim, qabul tugmasi yo'q", async () => {
    days[TODAY] = [{ id: "300", received_at: `${TODAY}T05:20:00.000Z` }];
    renderPage("/new-orders/37", "market");
    await waitFor(() => expect(receivedRows()).toHaveLength(1));
    expect(receivedRows()[0]).toHaveTextContent("TEST registrator");
    expect(screen.queryByRole("button", { name: /^Qabul qilish/ })).not.toBeInTheDocument();
  });

  it("qabul qilinganlar kelmasa — «Qayta urinish», «bo'sh» deyilmaydi", async () => {
    mocks.get.mockImplementation((url: string, config?: { params?: Params }) =>
      url === "orders/markets/37/received"
        ? Promise.reject(new Error("Network Error"))
        : Promise.resolve({ data: respond(url, config) }),
    );
    renderPage("/new-orders/37?tab=received");
    expect(await screen.findByRole("button", { name: "Qayta urinish" })).toBeInTheDocument();
    expect(screen.queryByText("Bugun hali buyurtma qabul qilinmagan")).not.toBeInTheDocument();
  });
});
