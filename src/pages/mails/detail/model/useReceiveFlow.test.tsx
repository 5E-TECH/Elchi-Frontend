import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import i18n, { i18nReady } from "../../../../i18n";
import { renderWithProviders } from "../../../../test/test-utils";
import { ReceiveRestDialog } from "../ui/ReceiveRestDialog";
import { useReceiveFlow, type ReceiveMode } from "./useReceiveFlow";

/** Pochtani qabul qilish oqimi (2026-12-19): aniq tanlov, aniq maydon, natija — serverdagi sonlar bilan. */
const receive = vi.fn();
const receiveCanceled = vi.fn();
const onHandled = vi.fn();
const onClosed = vi.fn();
const onRejected = vi.fn();

const Harness = ({ mode = "post", selected }: { mode?: ReceiveMode; selected: string[] }) => {
  const flow = useReceiveFlow({
    postId: "7",
    mode,
    orderIds: ["101", "102", "103"],
    selectedIds: new Set(selected),
    canReturnToCourier: true,
    offerHqSend: false,
    receivePost: { mutateAsync: receive },
    receiveCanceledPost: { mutateAsync: receiveCanceled },
    onHandled,
    onClosed,
    onRejected,
  });
  return (
    <>
      <button type="button" onClick={flow.start}>
        boshla
      </button>
      <ReceiveRestDialog
        value={flow.rest}
        busy={false}
        onClose={flow.closeRest}
        onSubmit={(choice) => void flow.submitRest(choice)}
      />
    </>
  );
};

const start = async (props: Parameters<typeof Harness>[0]) => {
  const user = userEvent.setup();
  renderWithProviders(<Harness {...props} />);
  await user.click(screen.getByRole("button", { name: "boshla" }));
  return user;
};

const reject = (status: number, data: Record<string, unknown>) => ({ response: { status, data } });

describe("useReceiveFlow — yangi pochta", () => {
  beforeAll(async () => {
    await i18nReady;
    await i18n.changeLanguage("uz");
  });
  beforeEach(() => {
    vi.clearAllMocks();
    receive.mockResolvedValue({ statusCode: 200, data: [], not_received_order_ids: [] });
  });

  it("⭐ «Qolgani kelmagan» — faqat ko'rinib turgan belgilanmaganlar yuboriladi, soni aytiladi", async () => {
    const user = await start({ selected: ["101"] });
    const dialog = await screen.findByRole("dialog", { name: "2 ta buyurtma belgilanmagan" });
    expect(within(dialog).getByRole("radio", { name: "Qolgani keyin" })).toBeChecked();
    expect(receive).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("radio", { name: "Qolgani kelmagan" }));
    await user.click(within(dialog).getByRole("button", { name: "Qabul qilish — 1 ta" }));

    expect(receive).toHaveBeenCalledWith({
      postId: "7",
      payload: { order_ids: ["101"], not_arrived_order_ids: ["102", "103"] },
    });
    expect(await screen.findByText("1 ta buyurtma qabul qilindi")).toBeInTheDocument();
    expect(screen.getByText("2 tasi «kelmagan» deb belgilandi.")).toBeInTheDocument();
    expect(onHandled).toHaveBeenCalledWith(["101", "102", "103"]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("«Qolgani keyin» — bo'sh ro'yxat aniq yuboriladi; bekor qilinsa — so'rov yo'q", async () => {
    const user = await start({ selected: ["101"] });
    let dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(receive).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "boshla" }));
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Qabul qilish — 1 ta" }));
    expect(receive).toHaveBeenCalledWith({ postId: "7", payload: { order_ids: ["101"], not_arrived_order_ids: [] } });
    expect(await screen.findByText("2 tasi pochtada qoldi — keyin qabul qilasiz.")).toBeInTheDocument();
    expect(onHandled).toHaveBeenCalledWith(["101"]);
  });

  it("qayta bosish (`already_received`) — xato emas", async () => {
    receive.mockResolvedValue({ statusCode: 200, data: [], not_received_order_ids: [], already_received: true });
    await start({ selected: ["101", "102", "103"] });
    expect(await screen.findByText("Bu buyurtmalar avval qabul qilingan")).toBeInTheDocument();
    expect(onHandled).toHaveBeenCalledWith(["101", "102", "103"]);
  });

  it.each([
    ["504 — natija noma'lum", reject(504, { data: { reason: "upstream_timeout" } }), "Javob kechikdi — natija tekshirilmoqda"],
    ["409 band", reject(409, { data: { reason: "post_receive_busy" } }), "Bu pochtani hozir boshqa xodim qabul qilyapti"],
    ["503 — server matni", reject(503, { message: "Filial ma'lumoti vaqtincha olinmadi" }), "Filial ma'lumoti vaqtincha olinmadi"],
  ])("%s: tanlov va ro'yxat joyida qoladi", async (_name, error, text) => {
    receive.mockRejectedValue(error);
    await start({ selected: ["101", "102", "103"] });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(onHandled).not.toHaveBeenCalled();
  });
});

describe("useReceiveFlow — bekor pochta, Bosh ofis", () => {
  it("oyna yo'q va `return_order_ids` yuborilmaydi — qolgani doim pochtada", async () => {
    receiveCanceled.mockReset().mockRejectedValue(reject(409, { data: { reason: "canceled_post_busy" } }));
    await start({ mode: "refusedHq", selected: ["101"] });
    expect(receiveCanceled).toHaveBeenCalledWith({ postId: "7", payload: { order_ids: ["101"] } });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("Bu pochtani hozir boshqa xodim qabul qilyapti")).toBeInTheDocument();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("⭐ hozir hech biri qabul qilinmagan (bittasi avval, bittasi bajarilmadi) — muvaffaqiyat ko'rsatilmaydi", async () => {
    receiveCanceled.mockReset().mockResolvedValue({
      orderIds: [],
      remainingOrderIds: ["102", "103"],
      requeuedPostIds: [],
      groupedPostIds: [],
      postStatus: "canceled",
      postClosed: false,
      branchId: null,
      returnBranchId: null,
      alreadyReceivedOrderIds: ["101"],
      returnedOrderIds: [],
      failed: [{ orderId: "102", reason: "update_failed", message: null }],
    });
    await start({ mode: "refusedHq", selected: ["101", "102"] });
    expect(await screen.findByText("1 ta buyurtma qabul qilinmadi")).toBeInTheDocument();
    expect(screen.getByText(/№102 — yozilmay qoldi/)).toBeInTheDocument();
    expect(screen.queryByText("Bu buyurtmalar avval qabul qilingan")).toBeNull();
    expect(screen.queryByText("Muvaffaqiyatli")).toBeNull();
    expect(onHandled).toHaveBeenCalledWith(["101"]);
  });
});
