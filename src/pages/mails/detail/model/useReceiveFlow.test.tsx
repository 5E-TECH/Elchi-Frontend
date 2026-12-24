import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import type { CanceledPostActionResult } from "../../../../entities/mails";
import i18n, { i18nReady } from "../../../../i18n";
import { renderWithProviders } from "../../../../test/test-utils";
import { ReceiveRestDialog } from "../ui/ReceiveRestDialog";
import { useReceiveFlow, type ReceiveMode, type RestReturnTarget } from "./useReceiveFlow";

/** Pochtani qabul qilish oqimi (2026-12-19): aniq tanlov, aniq maydon, natija — serverdagi sonlar bilan. */
const receive = vi.fn();
const receiveCanceled = vi.fn();
const onHandled = vi.fn();
const onClosed = vi.fn();
const onRejected = vi.fn();

const COURIER: RestReturnTarget = { to: "courier", name: "Alisher" };
const BRANCH: RestReturnTarget = { to: "branch", name: "Navoiy filiali" };

type HarnessProps = { mode?: ReceiveMode; selected: string[]; target?: RestReturnTarget | null };

const Harness = ({ mode = "post", selected, target = COURIER }: HarnessProps) => {
  const flow = useReceiveFlow({
    postId: "7",
    mode,
    orderIds: ["101", "102", "103"],
    selectedIds: new Set(selected),
    returnTarget: target,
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
      <button type="button" onClick={flow.startNone}>
        hech biri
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

  it("⭐ bir zumda ikki marta bosilsa — bitta so'rov; tugagach yana qabul qilsa bo'ladi (staging 2026-12-20)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    receive.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    renderWithProviders(<Harness selected={["101", "102", "103"]} />);
    const button = screen.getByRole("button", { name: "boshla" });
    button.click();
    button.click();
    expect(receive).toHaveBeenCalledTimes(1);

    finish({ statusCode: 200, data: [], not_received_order_ids: [] });
    expect(await screen.findByText("3 ta buyurtma qabul qilindi")).toBeInTheDocument();
    button.click();
    await waitFor(() => expect(receive).toHaveBeenCalledTimes(2));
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

/** Ega 2026-12-20 (BeePost kabi): qabul qilinmagani jo'natuvchining bekorlariga qaytadi — Bosh ofisda ham. */
describe("useReceiveFlow — bekor pochta, qabul qilinmagani jo'natuvchiga", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    receiveCanceled.mockReset();
  });

  it("⭐ Bosh ofis: sukut — filialga qaytadi; raqamlari ko'rinadi, aniq ro'yxat yuboriladi", async () => {
    receiveCanceled.mockResolvedValue(
      refusedResult({ orderIds: ["101"], returnedOrderIds: ["102", "103"], returnedTo: "branch", postClosed: true, postStatus: "canceled_received" }),
    );
    const user = await start({ mode: "refusedHq", selected: ["101"], target: BRANCH });
    const dialog = await screen.findByRole("dialog", { name: "2 ta buyurtma belgilanmagan" });
    expect(within(dialog).getByRole("radio", { name: "Qabul qilinmadi — filialga qaytsin" })).toBeChecked();
    expect(within(dialog).getByTestId("receive-rest-orders")).toHaveTextContent("№EL-100102, №EL-100103");
    expect(within(dialog).getByText(/Navoiy filiali ro'yxatidagi bekor buyurtmalarda/)).toBeInTheDocument();
    expect(receiveCanceled).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Qabul qilish — 1 ta" }));
    expect(receiveCanceled).toHaveBeenCalledWith({
      postId: "7",
      payload: { order_ids: ["101"], return_order_ids: ["102", "103"] },
    });
    expect(await screen.findByText("1 ta buyurtma qabul qilindi")).toBeInTheDocument();
    expect(screen.getByText("2 tasi filialga qaytarildi.")).toBeInTheDocument();
    expect(onHandled).toHaveBeenCalledWith(["101", "102", "103"]);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("⭐ Bosh ofis kuryeri pochtasi: matn — kuryerga; «pochtada tursin» — bo'sh ro'yxat, pochta ochiq", async () => {
    receiveCanceled.mockResolvedValue(refusedResult({ orderIds: ["101"], remainingOrderIds: ["102", "103"] }));
    const user = await start({ mode: "refusedHq", selected: ["101"] });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: "Qabul qilinmadi — kuryerga qaytsin" })).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: "Qolgani pochtada tursin" }));
    await user.click(within(dialog).getByRole("button", { name: "Qabul qilish — 1 ta" }));
    expect(receiveCanceled).toHaveBeenCalledWith({ postId: "7", payload: { order_ids: ["101"], return_order_ids: [] } });
    expect(await screen.findByText(/2 tasi shu pochtada qoldi/)).toBeInTheDocument();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("⭐ «Hech biri kelmadi» — tanlovsiz oyna, hammasi qaytadi, «qabul qilindi» deyilmaydi", async () => {
    receiveCanceled.mockResolvedValue(
      refusedResult({ returnedOrderIds: ["101", "102", "103"], returnedTo: "courier", postClosed: true, postStatus: "canceled_received" }),
    );
    const user = userEvent.setup();
    renderWithProviders(<Harness mode="refusedBranch" selected={[]} />);
    await user.click(screen.getByRole("button", { name: "boshla" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "hech biri" }));
    const dialog = await screen.findByRole("dialog", { name: "Hech biri kelmadi — 3 ta buyurtma" });
    expect(within(dialog).queryByRole("radio")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Qaytarish — 3 ta" }));
    expect(receiveCanceled).toHaveBeenCalledWith({
      postId: "7",
      payload: { order_ids: [], return_order_ids: ["101", "102", "103"] },
    });
    expect(await screen.findByText("Hech bir buyurtma qabul qilinmadi")).toBeInTheDocument();
    expect(screen.getByText("3 tasi kuryerga qaytarildi.")).toBeInTheDocument();
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});

describe("useReceiveFlow — bekor pochta, Bosh ofis", () => {
  it("⭐ qaytaradigan joy yo'q (noma'lum) — oyna baribir chiqadi: yagona tanlov «pochtada tursin» (staging 2026-12-24)", async () => {
    receiveCanceled.mockReset().mockRejectedValue(reject(409, { data: { reason: "canceled_post_busy" } }));
    const user = await start({ mode: "refusedHq", selected: ["101"], target: null });
    const dialog = await screen.findByRole("dialog", { name: "2 ta buyurtma belgilanmagan" });
    expect(receiveCanceled).not.toHaveBeenCalled();
    expect(within(dialog).getByText("Belgilangan 1 tasi qabul qilinadi, qolganlari shu pochtada qoladi.")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("radio")).toHaveLength(1);
    expect(within(dialog).getByRole("radio", { name: "Qolgani pochtada tursin" })).toBeChecked();
    expect(within(dialog).getByTestId("receive-rest-orders")).toHaveTextContent("№EL-100102, №EL-100103");

    await user.click(within(dialog).getByRole("button", { name: "Qabul qilish — 1 ta" }));
    expect(receiveCanceled).toHaveBeenCalledWith({ postId: "7", payload: { order_ids: ["101"], return_order_ids: [] } });
    expect(await screen.findByText("Bu pochtani hozir boshqa xodim qabul qilyapti")).toBeInTheDocument();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("qaytaradigan joy yo'q, oynada «Bekor qilish» — so'rov yo'q", async () => {
    receiveCanceled.mockReset();
    const user = await start({ mode: "refusedHq", selected: ["101"], target: null });
    const dialog = await screen.findByRole("dialog", { name: "2 ta buyurtma belgilanmagan" });
    await user.click(within(dialog).getByRole("button", { name: "Bekor qilish" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(receiveCanceled).not.toHaveBeenCalled();
  });

  it("hammasi belgilangan — oynasiz darhol (hech narsa qaytmaydi, pochtada qolmaydi)", async () => {
    receiveCanceled
      .mockReset()
      .mockResolvedValue(refusedResult({ orderIds: ["101", "102", "103"], postClosed: true, postStatus: "canceled_received" }));
    await start({ mode: "refusedHq", selected: ["101", "102", "103"], target: BRANCH });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(receiveCanceled).toHaveBeenCalledWith({
      postId: "7",
      payload: { order_ids: ["101", "102", "103"], return_order_ids: [] },
    });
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
      hasDetails: true,
    });
    const user = await start({ mode: "refusedHq", selected: ["101", "102"], target: null });
    // Belgilanmagan №103 — «pochtada tursin» oynasi (staging 2026-12-24).
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Qabul qilish — 2 ta" }));
    expect(await screen.findByText("1 ta buyurtma qabul qilinmadi")).toBeInTheDocument();
    expect(screen.getByText(/№EL-100102 — yozilmay qoldi/)).toBeInTheDocument();
    expect(screen.queryByText("Bu buyurtmalar avval qabul qilingan")).toBeNull();
    expect(screen.queryByText("Muvaffaqiyatli")).toBeNull();
    expect(onHandled).toHaveBeenCalledWith(["101"]);
  });
});

const refusedResult = (patch: Partial<CanceledPostActionResult> = {}): CanceledPostActionResult => ({
  orderIds: [],
  remainingOrderIds: [],
  requeuedPostIds: [],
  groupedPostIds: ["7"],
  postStatus: "canceled",
  postClosed: false,
  branchId: null,
  returnBranchId: null,
  alreadyReceivedOrderIds: [],
  returnedOrderIds: [],
  failed: [],
  hasDetails: true,
  ...patch,
});

describe("useReceiveFlow — hamkasbi shu orada qaytarib yuborgan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    receiveCanceled.mockReset();
  });

  it("⭐ tanlanganlarning hammasi qaytarilgan — «qabul qilindi» emas, sababi aytiladi; qatorlar ro'yxatdan ketadi", async () => {
    receiveCanceled.mockResolvedValue(refusedResult({ returnedOrderIds: ["101", "102"], remainingOrderIds: ["103"] }));
    const user = await start({ mode: "refusedHq", selected: ["101", "102"], target: null });
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Qabul qilish — 2 ta" }));
    expect(await screen.findByText("Bu buyurtmalar allaqachon qaytarilgan")).toBeInTheDocument();
    expect(screen.queryByText(/qabul qilindi/)).toBeNull();
    expect(screen.queryByText("Muvaffaqiyatli")).toBeNull();
    expect(onHandled).toHaveBeenCalledWith(["101", "102"]);
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("⭐ bir qismi qaytarilgan — faqat haqiqatan qabul qilingani sanaladi, kuryerga qaytarilgani bilan aralashmaydi", async () => {
    receiveCanceled.mockResolvedValue(
      refusedResult({ orderIds: ["101"], returnedOrderIds: ["102", "103"], postClosed: true, postStatus: "canceled_received" }),
    );
    const user = await start({ mode: "refusedBranch", selected: ["101", "102"] });
    const dialog = await screen.findByRole("dialog", { name: "1 ta buyurtma belgilanmagan" });
    expect(within(dialog).getByRole("radio", { name: "Qabul qilinmadi — kuryerga qaytsin" })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Qabul qilish — 2 ta" }));

    expect(await screen.findByText("1 ta buyurtma qabul qilindi")).toBeInTheDocument();
    expect(
      screen.getByText("1 tasi allaqachon qaytarilgan — qabul qilinmadi. 1 tasi kuryerga qaytarildi."),
    ).toBeInTheDocument();
    expect(onHandled).toHaveBeenCalledWith(["101", "102", "103"]);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("eski backend (yangi maydonlar umuman yo'q, `order_ids` ham bo'sh) — tanlangani sanaladi", async () => {
    receiveCanceled.mockResolvedValue(refusedResult({ hasDetails: false, remainingOrderIds: null }));
    await start({ mode: "refusedBranch", selected: ["101", "102", "103"] });
    expect(await screen.findByText("3 ta buyurtma qabul qilindi")).toBeInTheDocument();
  });
});

describe("useReceiveFlow — javob kelguncha boshqa sahifaga o'tilgan", () => {
  it("⭐ natija xabari chiqadi, lekin odam ro'yxatga qaytarib tortilmaydi", async () => {
    vi.clearAllMocks();
    let finish: (value: CanceledPostActionResult) => void = () => undefined;
    receiveCanceled.mockReset().mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route
          path="/mails/7"
          element={
            <>
              <Harness mode="refusedHq" selected={["101", "102", "103"]} target={null} />
              <Link to="/orders">boshqa</Link>
            </>
          }
        />
        <Route path="/orders" element={<p>buyurtmalar sahifasi</p>} />
      </Routes>,
      { route: "/mails/7" },
    );
    await user.click(screen.getByRole("button", { name: "boshla" }));
    await user.click(screen.getByRole("link", { name: "boshqa" }));
    await act(async () => finish(refusedResult({ orderIds: ["101"], postClosed: true, postStatus: "canceled_received" })));

    expect(await screen.findByText("Muvaffaqiyatli")).toBeInTheDocument();
    expect(onClosed).not.toHaveBeenCalled();
    expect(onHandled).not.toHaveBeenCalled();
    expect(screen.getByText("buyurtmalar sahifasi")).toBeInTheDocument();
  });
});
