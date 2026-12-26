import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import type { Branch } from "../../../entities/branch";
import { notify } from "../../../shared/lib/notify";
import MailDetailPage from "./index";

/**
 * Ega 2026-12-11 («Ikkalasi ham», A): HQ registratori filialga jo'natgach «Pochta cheki» («Menejer telefoni» bilan)
 * darhol chiqadi — manba dispatch javobidagi `destination_posts`. Kelmasa — «Eski pochtalar»dan chiqarish xabari.
 */

const scannerHolder = vi.hoisted(() => ({
  current: null as null | { onMatch: (order: { id: string }, raw: string, source: string) => void },
}));
const mocks = vi.hoisted(() => ({
  getDispatchDestinations: vi.fn(),
  dispatch: vi.fn(),
  printPostReceipt: vi.fn(),
}));

vi.mock("../../../entities/branch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../entities/branch")>()),
  getDispatchDestinations: mocks.getDispatchDestinations,
}));

vi.mock("./lib/printMode", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/printMode")>()),
  printPostReceipt: mocks.printPostReceipt,
}));

vi.mock("../../../entities/mails", () => ({
  useMails: () => ({
    useGetRefusedMailsCourierByPostId: () => ({ data: undefined, isLoading: false, isError: false }),
  }),
  useMailDetail: (postId: string) => ({
    data: postId
      ? {
          data: {
            allOrdersByPostId: [order("509"), order("510")],
            post: { id: POST_ID, status: "new", courier_id: "0", region_id: REGION, region: { id: REGION, name: "Xorazm" } },
          },
        }
      : undefined,
    isLoading: false,
    isError: false,
    refetch: vi.fn().mockResolvedValue({ data: { data: { allOrdersByPostId: [] } } }),
  }),
  useReceivePost: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRequestOrderReturn: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useReceiveCanceledPost: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useReturnCanceledOrders: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDispatchPostToBranch: () => ({ mutateAsync: mocks.dispatch, isPending: false, reset: vi.fn() }),
  useDispatchPostToCourier: () => ({ mutateAsync: vi.fn(), isPending: false, reset: vi.fn() }),
  getPostCourierDestinations: vi.fn().mockResolvedValue({
    post_id: "",
    region_id: "",
    is_hq_region: false,
    couriers: [],
    carrier_lookup_failed: false,
  }),
  useDeleteOrdersFromPost: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("../../../entities/batch", () => ({
  useBatchRemainingDetail: () => ({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() }),
  useSendTransferBatch: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

// ZQ5cb1KC: Bosh ofis jo'natishida tanlov faqat QR skan bilan — sahifaning skaner sozlamasi ushlab qolinadi.
vi.mock("../../../shared/lib/useOrderQrScanner", () => ({
  useOrderQrScanner: (options: typeof scannerHolder.current) => {
    scannerHolder.current = options;
  },
}));

vi.mock("./ui/OrdersTable", () => ({
  default: (props: { orders: Array<{ id: string }>; onToggleAll: () => void }) => (
    <div>
      <button type="button" onClick={props.onToggleAll}>
        test-select-all
      </button>
      <button
        type="button"
        onClick={() => props.orders.forEach((order) => scannerHolder.current?.onMatch(order, order.id, "keyboard"))}
      >
        test-scan-all
      </button>
    </div>
  ),
}));

const POST_ID = "73";
const REGION = "9";

function order(id: string) {
  return {
    id,
    status: "received",
    region_id: REGION,
    where_deliver: "center",
    total_price: 110000,
    district: { id: "5", name: "Bog'ot", region_id: REGION, region: { name: "Xorazm" } },
  };
}

const destinationBranch: Branch = {
  id: "7",
  name: "TEST Claude E Filial",
  type: "REGIONAL",
  status: "active",
  has_manager: true,
  manager: { id: "700", name: "Sardor Karimov" },
  manager_id: "700",
  phone_number: null,
  region: { id: REGION, name: "Xorazm" },
  district: { id: "", name: "—" },
  address: "—",
  employees_count: 0,
  created_at: "2026-10-01T00:00:00.000Z",
} as unknown as Branch;

const dispatchedPost = {
  id: "160",
  status: "sent",
  courier_id: "0",
  courier: null,
  qr_code_token: "POST-160",
  branch_id: "7",
  branch: { id: "1", name: "HQ Toshkent" },
  region_id: REGION,
  region: { id: REGION, name: "Xorazm" },
  createdAt: "2026-12-11T10:30:00.000Z",
  orders_count: 3,
  recipient_branch: {
    id: "7",
    name: "TEST Claude E Filial",
    phone_number: null,
    manager: { id: "700", name: "Sardor Karimov", phone_number: "+998901234567" },
  },
};

const hqRegistratorState = {
  role: { id: "9", role: "registrator", region: null, name: "registrator" },
  user: {
    user: { id: "9", role: "registrator", branch: { id: "1", type: "HQ" } },
    isAuthenticated: true,
    accessToken: null,
    loading: false,
    isAppInitializing: false,
    error: null,
  },
} as never;

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/mails/today" element={<div data-testid="navigated-away" />} />
      <Route path="/mails/:id" element={<MailDetailPage />} />
      <Route path="*" element={<div data-testid="navigated-away" />} />
    </Routes>,
    {
      route: {
        pathname: `/mails/${POST_ID}`,
        state: { fromTab: "today", fallbackRegionId: REGION, fallbackRegionName: "Xorazm" },
      },
      preloadedState: hqRegistratorState,
    },
  );

const dispatchToBranch = async () => {
  const user = userEvent.setup();
  renderPage();
  await user.click(screen.getByRole("button", { name: "test-scan-all" }));
  await user.click(screen.getByRole("button", { name: /Pochtani jo'natish/ }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("radio", { name: /TEST Claude E Filial/ }));
  await user.click(within(dialog).getByRole("button", { name: "Filialga jo'natish — 2 ta" }));
};

describe("MailDetailPage — filialga jo'natgach pochta cheki darhol (ega 2026-12-11, A)", () => {
  beforeEach(() => {
    mocks.getDispatchDestinations.mockReset().mockResolvedValue({
      data: [destinationBranch],
      total: 1,
      page: 1,
      limit: 10,
    });
    mocks.dispatch.mockReset();
    mocks.printPostReceipt
      .mockReset()
      .mockResolvedValue({ orders: 0, pages: 1, jobs: 1, withoutQr: 0, delivery: ["printed"] });
  });

  it("⭐ javobdagi manzil pochta cheki: №, QR, «Qayerdan», viloyat, son, menejer telefoni; summasiz", async () => {
    mocks.dispatch.mockResolvedValue({
      statusCode: 200,
      data: { moved_order_ids: ["509", "510"], destination_posts: [dispatchedPost] },
    });
    const info = vi.spyOn(notify, "info");

    await dispatchToBranch();

    await waitFor(() =>
      expect(mocks.dispatch).toHaveBeenCalledWith({
        postId: POST_ID,
        payload: {
          destinationBranchId: "7",
          orderIds: ["509", "510"],
          // ZQ5cb1KC: hammasi skanerlangan (TC3) — qoldiqsiz.
          selection: { scannedOrderIds: ["509", "510"], manualOrderIds: [], unscannedReason: null, leftBehind: null },
        },
      }),
    );
    await waitFor(() => expect(mocks.printPostReceipt).toHaveBeenCalledTimes(1));
    const source = mocks.printPostReceipt.mock.calls[0][0] as Record<string, unknown>;
    expect(source).toMatchObject({
      kind: "post",
      id: "160",
      token: "POST-160",
      from: "HQ Toshkent",
      to: "Xorazm",
      ordersCount: 3,
      courier: null,
      recipientBranch: {
        name: "TEST Claude E Filial",
        manager: { name: "Sardor Karimov", phone_number: "+998901234567" },
      },
    });
    expect(source).not.toHaveProperty("totalPrice");
    expect(info).not.toHaveBeenCalledWith("Pochta chekini «Eski pochtalar»dan chiqaring", expect.anything());
    info.mockRestore();
  });

  it("`destination_posts` yo'q (eski backend / o'qib bo'lmadi) — chek yo'q, «Eski pochtalar»dan chiqarish xabari", async () => {
    mocks.dispatch.mockResolvedValue({ statusCode: 200, data: { moved_order_ids: ["509", "510"] } });
    const info = vi.spyOn(notify, "info");

    await dispatchToBranch();

    await waitFor(() =>
      expect(info).toHaveBeenCalledWith(
        "Pochta chekini «Eski pochtalar»dan chiqaring",
        expect.objectContaining({ id: "dispatch-receipt-unavailable" }),
      ),
    );
    expect(mocks.printPostReceipt).not.toHaveBeenCalled();
    info.mockRestore();
  });
});
