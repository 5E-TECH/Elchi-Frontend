import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import CancelledMarketDetail from "./detail";

/**
 * BELGILAB TOPSHIRISH (ega qarori 2026-12-08, BeePost naqshi): topshiruvchi xodim ro'yxatdan bir nechtasini yoki
 * hammasini belgilab topshiradi. Ruxsat tirik — token bilan, QR talab qilinmasa — tokensiz (sabab so'ralmaydi);
 * market QR'i yo'q — faqat superadmin, «QR'siz topshirish» oynasida yopiq ro'yxatdan sabab bilan.
 */

type ScannerOptions = {
  orders: { id: string }[];
  onMatch: (order: { id: string }, raw: string) => void;
  onMissing: (raw: string) => void;
};

const mocks = vi.hoisted(() => ({
  handoverMutateAsync: vi.fn(),
  scanMutateAsync: vi.fn(),
  scanner: { current: null as ScannerOptions | null },
  qrRequired: { current: true as boolean | undefined },
}));

const order = (id: string, name: string, total: number) => ({
  id,
  status: "cancelled",
  where_deliver: "center",
  total_price: total,
  paid_amount: 0,
  to_be_paid: 0,
  createdAt: "2026-10-01T08:00:00.000Z",
  comment: null,
  address: null,
  qr_code_token: `tok-${id}`,
  items: [{ id: `i-${id}`, product_id: null, product_name: "Qishki shapka", quantity: 2 }],
  customer: { id: `c-${id}`, name, phone_number: "+998901112233" },
  district: { id: "d1", name: "Sergeli tumani", region: { id: "r1", name: "Toshkent sh." } },
  market: { id: "201", name: "Baraka Shop", cancelled_handover_qr_required: mocks.qrRequired.current },
});

const responses = new Map<string, unknown>();
const ordersResponse = () => {
  const key = String(mocks.qrRequired.current);
  if (!responses.has(key)) {
    responses.set(key, {
      data: [order("501", "Malika Yusupova", 96000), order("502", "Dilfuza Hasanova", 245000), order("503", "Aziz Karimov", 120000)],
    });
  }
  return responses.get(key);
};

const idleQuery = () => ({ status: "pending", data: undefined, isLoading: false, isError: false, refetch: vi.fn() });

vi.mock("../../../entities/orders", () => ({
  useOrders: () => ({
    useGetTodayOrders: idleQuery,
    useGetTodayOrdersByMarket: idleQuery,
    useCancelledMarkets: idleQuery,
    useCancelledOrdersByMarket: () => ({
      status: "success",
      isSuccess: true,
      data: ordersResponse(),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    }),
    generateCancelledMarketQr: { mutate: vi.fn(), isPending: false },
    scanMarketCancelledQr: { mutate: vi.fn(), mutateAsync: mocks.scanMutateAsync, isPending: false },
    verifyMarketCancelledPin: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
    handoverCancelledOrders: { mutate: vi.fn(), mutateAsync: mocks.handoverMutateAsync, isPending: false },
  }),
}));

vi.mock("../../../shared/lib/useOrderQrScanner", () => ({
  useOrderQrScanner: (options: ScannerOptions) => {
    mocks.scanner.current = options;
  },
}));

vi.mock("../../../shared/lib/scanner/feedback", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/lib/scanner/feedback")>()),
  playScanFeedback: vi.fn(),
}));

const staffState = (role: string) => ({ role: { id: `${role}-1`, role, region: null, name: role } }) as never;

const renderDetail = (role: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/new-orders/cancelled/:marketId" element={<CancelledMarketDetail />} />
    </Routes>,
    { route: "/new-orders/cancelled/201", preloadedState: staffState(role) },
  );

const pendingTable = () => screen.getByRole("table", { name: "Bekor qilingan buyurtmalar" });
const pendingRow = (id: string) => within(pendingTable()).queryByRole("link", { name: `№EL-${Number(id) + 100000}` });
const bar = () => screen.getByRole("region", { name: "Tanlanganlar" });

const scanMarketQr = async () => {
  await act(async () => {
    mocks.scanner.current!.onMissing("MCR-baraka-201");
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await screen.findByText("Market QR skanerlandi");
};

describe("Bekor qilinganlarni belgilab topshirish (2026-12-08)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    responses.clear();
    mocks.qrRequired.current = true;
    mocks.scanner.current = null;
    mocks.handoverMutateAsync.mockReset();
    mocks.handoverMutateAsync.mockResolvedValue({ data: {} });
    mocks.scanMutateAsync.mockResolvedValue({ data: { authorization_token: "auth-1", remaining_seconds: 900 } });
  });

  it("market QR'isiz (admin): belgilash mumkin, lekin «Topshirish» o'chiq va hech narsa yuborilmaydi", async () => {
    const user = userEvent.setup();
    renderDetail("admin");

    expect(within(bar()).getByText("Hali buyurtma tanlanmagan")).toBeInTheDocument();
    expect(
      within(bar()).getByText("Topshirish uchun avval market QR'ini skanerlang yoki PIN kodni kiriting"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "№EL-100501 ni tanlash" }));

    expect(within(bar()).getByText(/^1 ta tanlandi · /)).toBeInTheDocument();
    const submit = within(bar()).getByRole("button", { name: "Topshirish (1)" });
    expect(submit).toBeDisabled();
    expect(mocks.handoverMutateAsync).not.toHaveBeenCalled();
  });

  it("⭐ QR ruxsati bilan: «Barchasini tanlash» → bitta so'rov (token, selected), hammasi «Topshirildi» ga", async () => {
    const user = userEvent.setup();
    renderDetail("admin");
    await scanMarketQr();

    expect(within(bar()).getByText("Belgilanganlar market QR ruxsati bilan topshiriladi")).toBeInTheDocument();
    await user.click(within(bar()).getByRole("button", { name: "Barchasini tanlash (3)" }));
    expect(within(bar()).getByText(/^3 ta tanlandi · /)).toBeInTheDocument();
    await user.click(within(bar()).getByRole("button", { name: "Topshirish (3)" }));

    expect(mocks.handoverMutateAsync).toHaveBeenCalledTimes(1);
    expect(mocks.handoverMutateAsync).toHaveBeenCalledWith({
      marketId: "201",
      orderIds: ["501", "502", "503"],
      authorizationToken: "auth-1",
      selected: true,
      adminOverride: undefined,
    });
    expect(await screen.findByText("3 ta buyurtma marketga topshirildi")).toBeInTheDocument();
    expect(screen.getByText("Hammasi topshirildi")).toBeInTheDocument();
    expect(within(screen.getByTestId("handed-over-card")).getByRole("link", { name: "№EL-100502" })).toBeInTheDocument();
  });

  it("QR talab qilinmaydigan market (registrator): tanlanganlar tokensiz, sabab so'ralmaydi", async () => {
    mocks.qrRequired.current = false;
    const user = userEvent.setup();
    renderDetail("registrator");

    expect(within(bar()).getByText("Market QR talab qilmaydi — belgilanganlar darhol topshiriladi")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "№EL-100502 ni tanlash" }));
    await user.click(within(bar()).getByRole("button", { name: "Topshirish (1)" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.handoverMutateAsync).toHaveBeenCalledWith({
      marketId: "201",
      orderIds: ["502"],
      authorizationToken: undefined,
      selected: true,
      adminOverride: undefined,
    });
    expect(await screen.findByText("1 ta buyurtma marketga topshirildi")).toBeInTheDocument();
    expect(pendingRow("502")).toBeNull();
    expect(pendingRow("501")).not.toBeNull();
  });

  it("⭐ superadmin QR'siz: sabab oynasi, «Boshqa sabab» izohsiz o'tmaydi; admin_override bilan, tokensiz", async () => {
    const user = userEvent.setup();
    renderDetail("superadmin");

    expect(
      within(bar()).getByText("Market QR'i yo'q. Superadmin sabab ko'rsatib QR'siz topshira oladi"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "№EL-100501 ni tanlash" }));
    await user.click(screen.getByRole("checkbox", { name: "№EL-100503 ni tanlash" }));
    await user.click(within(bar()).getByRole("button", { name: "QR'siz topshirish (2)" }));

    const dialog = await screen.findByRole("dialog", { name: "QR'siz topshirish" });
    expect(within(dialog).getByText(/^2 ta buyurtma · /)).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: "QR'siz topshirish (2)" });
    expect(confirm).toBeDisabled();

    await user.click(within(dialog).getByRole("radio", { name: "Boshqa sabab" }));
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole("textbox"), "Akt 12");
    expect(confirm).toBeEnabled();
    expect(mocks.handoverMutateAsync).not.toHaveBeenCalled();
    await user.click(confirm);

    expect(mocks.handoverMutateAsync).toHaveBeenCalledWith({
      marketId: "201",
      orderIds: ["501", "503"],
      authorizationToken: undefined,
      selected: true,
      adminOverride: { reason: "other", comment: "Akt 12" },
    });
    expect(await screen.findByText("2 ta buyurtma marketga topshirildi")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("handed-over-card")).getAllByText(/Superadmin, QR'siz — Boshqa sabab/).length,
    ).toBeGreaterThan(0);
    expect(pendingRow("502")).not.toBeNull();
  });

  it("xato (403): to'xtaydi, buyurtmalar ro'yxatda va tanlovda qoladi, ruxsat tozalanadi", async () => {
    mocks.handoverMutateAsync.mockRejectedValue({
      response: { status: 403, data: { statusCode: 403, message: "Ruxsat muddati tugagan" } },
    });
    const user = userEvent.setup();
    renderDetail("manager");
    await scanMarketQr();

    await user.click(screen.getByRole("checkbox", { name: "№EL-100501 ni tanlash" }));
    await user.click(screen.getByRole("checkbox", { name: "№EL-100502 ni tanlash" }));
    await user.click(within(bar()).getByRole("button", { name: "Topshirish (2)" }));

    expect(await screen.findByText("2 ta buyurtma topshirilmadi")).toBeInTheDocument();
    expect(screen.getByText("Ruxsat muddati tugagan")).toBeInTheDocument();
    expect(pendingRow("501")).not.toBeNull();
    expect(pendingRow("502")).not.toBeNull();
    expect(within(bar()).getByText(/^2 ta tanlandi · /)).toBeInTheDocument();
    expect(await screen.findByText("Market QR kerak")).toBeInTheDocument();
    expect(within(bar()).getByRole("button", { name: "Topshirish (2)" })).toBeDisabled();
  });
});
