import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import FinanceHistoryDetailPopup from "./FinanceHistoryDetailPopup";
import type { PaymentRow } from "./patmentHistoryTable";
import { renderWithProviders } from "../../../test/test-utils";

const detailState = vi.hoisted(() => ({
  calls: [] as Array<{ id: string | null; enabled: boolean }>,
  result: { data: undefined, isLoading: false, isError: false } as Record<string, unknown>,
  /** T6: ID bo'yicha javob («Bog'liq yozuv» boshqa yozuvni so'raydi); yo'q bo'lsa — `result`. */
  byId: {} as Record<string, Record<string, unknown>>,
  refetch: vi.fn(),
}));

vi.mock("../../../entities/payments", () => ({
  useCashBox: () => ({
    useGetFinanceHistoryById: (id: string | null, enabled: boolean) => {
      detailState.calls.push({ id, enabled });
      return { ...((id && detailState.byId[id]) || detailState.result), refetch: detailState.refetch };
    },
  }),
}));

const asRole = (role: string) => ({ role: { id: "1", role, region: null, name: role } }) as never;

const sellRow: PaymentRow = {
  id: "501",
  amount: 640_000,
  balance_after: 1_850_000,
  operation_type: "income",
  cashbox_id: "77",
  source_type: "sell",
  source_id: "10227",
  cashbox_type: "couriers",
  payment_method: "cash",
  payment_date: "2026-10-06T12:30:00.000Z",
  comment: "Mijoz naqd to'ladi, qaytim berildi",
};

const sellDetail = {
  data: {
    id: "501",
    amount: 640_000,
    cashbox_id: "77",
    cashbox: { id: "77", balance: 1_850_000, cashbox_type: "couriers" },
    created_by_user: { id: "9", name: "Jasur Tursunov", phone_number: "+998904121855", role: "courier" },
    order: {
      id: "10227",
      status: "sold",
      total_price: 640_000,
      to_be_paid: 595_000,
      paid_amount: 0,
      address: "8-mavze, 14-uy, 27-xonadon",
      market: { id: "3", name: "Nur Elektronika" },
      customer: { id: "4", phone_number: "+998909770236" },
      district: { id: "1", name: "Yangihayot tumani" },
      region: { id: "2", name: "Toshkent sh." },
    },
  },
};

const open = (
  row: PaymentRow | null,
  role = "superadmin",
  props: { hideCashboxType?: boolean; rows?: readonly PaymentRow[]; balanceCashboxId?: string | null } = {},
) => {
  const onClose = vi.fn();
  const { unmount } = renderWithProviders(<FinanceHistoryDetailPopup row={row} onClose={onClose} {...props} />, {
    preloadedState: asRole(role),
  });
  return { onClose, unmount };
};

const term = (dialog: HTMLElement, label: string) => within(dialog).getByText(label, { selector: "dt" });
const valueOf = (dialog: HTMLElement, label: string) => term(dialog, label).nextElementSibling as HTMLElement;

beforeEach(() => {
  detailState.calls = [];
  detailState.result = { data: undefined, isLoading: false, isError: false };
  detailState.byId = {};
  detailState.refetch.mockClear();
});

describe("FinanceHistoryDetailPopup (v2)", () => {
  it("is closed (renders nothing) without a row", () => {
    open(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("income row: title, signed amount, balance after, dl rows, party, comment and the linked order", async () => {
    detailState.result = { data: sellDetail, isLoading: false, isError: false };
    const { onClose } = open(sellRow);

    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(within(dialog).getByText(/^Operatsiyalar tarixi · /)).toBeInTheDocument();
    expect(dialog.querySelector("[data-history-amount]")).toHaveTextContent("+640 000so'm");
    expect(within(dialog).getByText("1 850 000 so'm")).toBeInTheDocument();

    expect(valueOf(dialog, "Manba turi")).toHaveTextContent("Sotuv");
    expect(valueOf(dialog, "Kassa turi")).toHaveTextContent("Kuryer kassasi");
    const party = valueOf(dialog, "Qayerdan");
    expect(party).toHaveTextContent("Jasur Tursunov");
    expect(within(party).getByText("Kuryer")).toBeInTheDocument();
    expect(within(party).getByText("+998 90 412 18 55")).toBeInTheDocument();
    expect(valueOf(dialog, "To'lov turi")).toHaveTextContent("Naqd");
    expect(within(dialog).getByText("Mijoz naqd to'ladi, qaytim berildi")).toBeInTheDocument();

    const orderLink = within(dialog).getByRole("link", { name: "Buyurtma №10227 ni ochish" });
    expect(orderLink).toHaveAttribute("href", "/orders/edit/10227");
    expect(orderLink).toHaveTextContent("№10227");
    expect(valueOf(dialog, "Market")).toHaveTextContent("Nur Elektronika");
    expect(valueOf(dialog, "Holat")).toHaveTextContent("Sotilgan");
    expect(valueOf(dialog, "Tuman")).toHaveTextContent("Yangihayot tumani, Toshkent sh.");
    expect(valueOf(dialog, "Manzil")).toHaveTextContent("8-mavze, 14-uy, 27-xonadon");
    expect(valueOf(dialog, "Mijoz telefoni")).toHaveTextContent("+998 90 977 02 36");
    // Uch summa: kompyuter bloki va telefon `dl` (CSS bilan almashadi) — ikkalasida ham.
    expect(within(dialog).getAllByText("595 000 so'm")).toHaveLength(2);

    // Tafsilot shu qatorning ID si bilan so'raladi.
    expect(detailState.calls.at(-1)).toEqual({ id: "501", enabled: true });

    await userEvent.setup().click(within(dialog).getAllByRole("button", { name: "Yopish" }).at(-1)!);
    expect(onClose).toHaveBeenCalled();
  });

  it("P0 63HO6cBU (ega Q2): menejer filial kassasi qatorida «To'lov turi» ni ko'radi; kuryer ko'rmaydi; usulsiz qator — «—»", async () => {
    const branchRow: PaymentRow = { ...sellRow, id: "601", cashbox_type: "branch", source_type: "courier_payment", source_id: undefined };
    const managerView = open(branchRow, "manager");
    expect(valueOf(await screen.findByRole("dialog"), "To'lov turi")).toHaveTextContent("Naqd");
    managerView.unmount();

    const courierView = open(branchRow, "courier");
    const courierDialog = await screen.findByRole("dialog");
    expect(within(courierDialog).queryByText("To'lov turi", { selector: "dt" })).not.toBeInTheDocument();
    courierView.unmount();

    const adminView = open(branchRow, "superadmin");
    expect(valueOf(await screen.findByRole("dialog"), "To'lov turi")).toHaveTextContent("Naqd");
    adminView.unmount();

    // BE PR-A: kuryer ko'rinishida `branch_leg` qatorida `payment_method: null` — yiqilmaydi, «—».
    open({ ...sellRow, id: "602", payment_method: null } as unknown as PaymentRow, "courier");
    expect(valueOf(await screen.findByRole("dialog"), "To'lov turi")).toHaveTextContent("—");
  });

  it("expense row: «Chiqim operatsiyasi», minus amount and «Qayerga»", async () => {
    detailState.result = {
      data: {
        data: {
          id: "502",
          amount: 2_400_000,
          cashbox_id: "1",
          source_user: { id: "3", name: "Baraka Shop", role: "market" },
        },
      },
      isLoading: false,
      isError: false,
    };
    open({ id: "502", amount: 2_400_000, operation_type: "expense", source_type: "market_payment", cashbox_id: "1", cashbox_type: "main" });

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(dialog.querySelector("[data-history-amount]")).toHaveTextContent("−2 400 000so'm");
    expect(valueOf(dialog, "Manba turi")).toHaveTextContent("Market to'lovi");
    expect(valueOf(dialog, "Kassa turi")).toHaveTextContent("Asosiy kassa");
    expect(valueOf(dialog, "Qayerga")).toHaveTextContent("Baraka Shop");
  });

  it("D2: the market viewer sees an HQ → market transfer as «Chiqim −» (even when the row says income)", async () => {
    open(
      { id: "503", amount: 2_000_000, operation_type: "income", source_type: "market_payment", cashbox_type: "markets" },
      "market",
    );

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(dialog.querySelector("[data-history-amount]")).toHaveTextContent("−2 000 000so'm");
    expect(valueOf(dialog, "Manba turi")).toHaveTextContent("Bosh ofisdan marketga o'tkazma");
  });

  it("other roles keep the row direction for market_payment", async () => {
    open({ id: "504", amount: 2_000_000, operation_type: "income", source_type: "market_payment", cashbox_type: "markets" });
    expect(await screen.findByRole("dialog", { name: "Kirim operatsiyasi" })).toBeInTheDocument();
  });

  it("courier view (hideCashboxType): no «Kassa turi» row", async () => {
    open(sellRow, "courier", { hideCashboxType: true });
    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(within(dialog).queryByText("Kassa turi")).not.toBeInTheDocument();
    expect(valueOf(dialog, "Manba turi")).toHaveTextContent("Sotuv");
  });

  it("loading: summary from the row immediately, the rest as a skeleton", async () => {
    detailState.result = { data: undefined, isLoading: true, isError: false };
    open(sellRow);

    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(dialog.querySelector("[data-history-amount]")).toHaveTextContent("+640 000so'm");
    expect(within(dialog).getByRole("status", { name: "Tafsilot yuklanmoqda" })).toBeInTheDocument();
    expect(within(dialog).queryByText("Manba turi")).not.toBeInTheDocument();
  });

  it("error: «Tafsilotni yuklab bo'lmadi» with a retry that refetches", async () => {
    detailState.result = { data: undefined, isLoading: false, isError: true, error: new Error("500") };
    open(sellRow);

    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(within(dialog).getByText("Tafsilotni yuklab bo'lmadi")).toBeInTheDocument();
    await userEvent.setup().click(within(dialog).getByRole("button", { name: "Qayta urinish" }));
    expect(detailState.refetch).toHaveBeenCalled();
  });

  it("a non-numeric (virtual) row id is never requested — row data only", async () => {
    open({ id: "pending-branch-to-hq-16", amount: 500_000, operation_type: "expense", source_type: "branch_to_main", cashbox_type: "branch" }, "manager");

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(detailState.calls.every((call) => call.id === null && call.enabled === false)).toBe(true);
    expect(valueOf(dialog, "Manba turi")).toHaveTextContent("Filialdan bosh ofisga o'tkazma");
    // Menejer uchun filial kassasi — uning «Asosiy kassa»si.
    expect(valueOf(dialog, "Kassa turi")).toHaveTextContent("Asosiy kassa");
  });

  it("mismatch guard: a detail from another cashbox is ignored (row data only, no order)", async () => {
    detailState.result = {
      data: { data: { ...sellDetail.data, cashbox_id: "999", cashbox: { id: "999", balance: 0, cashbox_type: "markets" } } },
      isLoading: false,
      isError: false,
    };
    open(sellRow);

    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(within(dialog).queryByText("Bog'langan buyurtma")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Jasur Tursunov")).not.toBeInTheDocument();
  });
});

describe("FinanceHistoryDetailPopup — kuryer kvitansiyasi javobi (2crjWf7v)", () => {
  const courierPayment = (payment_ack: PaymentRow["payment_ack"] | undefined): PaymentRow => ({
    id: "47",
    amount: 1000,
    operation_type: "expense",
    source_type: "courier_payment",
    cashbox_id: "9",
    cashbox_type: "couriers",
    payment_method: "cash",
    payment_date: "2026-10-17T07:34:00.000Z",
    ...(payment_ack === undefined ? {} : { payment_ack }),
  });

  it("xodim, disputed → «Kvitansiya javobi: Kuryer: noto'g'ri» (maket manager-payments-history-detail-dialog-ack)", async () => {
    open(courierPayment("disputed"), "manager");
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    const badge = within(valueOf(dialog, "Kvitansiya javobi")).getByText("Kuryer: noto'g'ri");
    expect(badge).toHaveAttribute("data-payment-ack", "disputed");
    expect(badge).toHaveAttribute("title", "Kuryer botdagi kvitansiyaga «Noto'g'ri» deb javob berdi");
  });

  it("xodim, confirmed → «Kuryer tasdiqladi»", async () => {
    open(courierPayment("confirmed"), "manager");
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(within(valueOf(dialog, "Kvitansiya javobi")).getByText("Kuryer tasdiqladi")).toHaveAttribute(
      "data-payment-ack",
      "confirmed",
    );
  });

  it("kuryerning o'zi, confirmed → «Siz tasdiqlagansiz» (KI-S1)", async () => {
    open(courierPayment("confirmed"), "courier", { hideCashboxType: true });
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    const badge = within(valueOf(dialog, "Kvitansiya javobi")).getByText("Siz tasdiqlagansiz");
    expect(badge).toHaveAttribute("data-payment-ack", "confirmed");
    expect(badge).toHaveAttribute("title", "Botdagi kvitansiyani siz tasdiqlagansiz");
  });

  it("kuryerning o'zi, disputed → «Siz: noto'g'ri»", async () => {
    open(courierPayment("disputed"), "courier", { hideCashboxType: true });
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    const badge = within(valueOf(dialog, "Kvitansiya javobi")).getByText("Siz: noto'g'ri");
    expect(badge).toHaveAttribute("title", "Botdagi kvitansiyaga siz «Noto'g'ri» deb javob bergansiz");
    expect(within(dialog).queryByText(/^Kuryer(: noto'g'ri| tasdiqladi)$/)).not.toBeInTheDocument();
  });

  it("javob yo'q (null) → «Javob yo'q»; maydon kelmagan qatorda qator umuman yo'q", async () => {
    open(courierPayment(null), "manager");
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(valueOf(dialog, "Kvitansiya javobi")).toHaveTextContent("Javob yo'q");
  });

  it("boshqa qatorda (payment_ack yo'q) «Kvitansiya javobi» chizilmaydi", async () => {
    open(courierPayment(undefined), "manager");
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(within(dialog).queryByText("Kvitansiya javobi", { selector: "dt" })).not.toBeInTheDocument();
  });
});

describe("FinanceHistoryDetailPopup — xarajat kategoriyasi (Elchi Pochta №1)", () => {
  const spendRow: PaymentRow = {
    id: "740",
    amount: 150_000,
    balance_after: 2_350_000,
    operation_type: "expense",
    cashbox_id: "1",
    source_type: "manual_expense",
    cashbox_type: "main",
    payment_method: "cash",
    payment_date: "2026-10-21T09:15:00.000Z",
    comment: "Benzin, oktabr",
    expense_category_id: "2",
    expense_category_name: "Yoqilg'i",
  };

  it("qatordagi nom (yozilgan paytdagi nusxa) — «Manba turi» dan keyin «Kategoriya» qatori", async () => {
    open(spendRow);
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(valueOf(dialog, "Kategoriya")).toHaveTextContent("Yoqilg'i");
    const terms = within(dialog).getAllByText(/./, { selector: "dt" }).map((node) => node.textContent);
    expect(terms.indexOf("Kategoriya")).toBe(terms.indexOf("Manba turi") + 1);
  });

  it("qatorda bo'lmasa — tafsilot javobidan; kategoriyasiz yozuvda qator yo'q", async () => {
    detailState.result = {
      data: { data: { id: "740", amount: 150_000, cashbox_id: "1", expense_category_name: "Ijara (arenda)" } },
      isLoading: false,
      isError: false,
    };
    open({ ...spendRow, expense_category_name: undefined });
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(valueOf(dialog, "Kategoriya")).toHaveTextContent("Ijara (arenda)");
  });

  it("kategoriyasiz chiqim — «Kategoriya» qatori chizilmaydi", async () => {
    open({ ...spendRow, expense_category_id: null, expense_category_name: null });
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(within(dialog).queryByText("Kategoriya", { selector: "dt" })).not.toBeInTheDocument();
  });
});

/**
 * T6-FE-1 (XXyAZ9ge) — «Qaytarish va tahrir» bloki (maketlar `*-history-detail-dialog-corrected`, `…-replacement`):
 * izohda `#id`, «Summa» yonida belgi (summa chizilmaydi), blok xulosadan keyin (qatordan darhol, tafsilot
 * kelgach undan), «Bog'liq yozuv» shu oynada `related.id` ni ochadi; «Tuzatilgan» sanasi — tuzatish vaqti (C1);
 * teskari yozuvda sababni takrorlovchi «Izoh» yashirin (C6). Barcha rollarga, sabab bilan.
 */
describe("FinanceHistoryDetailPopup — to'lov tuzatish (T6)", () => {
  const PAID = "2026-10-08T08:05:00.000Z"; // Bugun, 13:05 (Toshkent)
  const EDITED = "2026-10-08T10:10:00.000Z"; // Bugun, 15:10
  const EDIT_REASON = "Marketga 2 000 000 so'm o'tkazilgan, summa xato kiritilgan";
  const REVERSE_REASON = "Boshqa kuryer tanlab yuborilgan — pul Rustam Qosimovdan olingan";

  const editCorrection = (role: string, related: Record<string, unknown> | null, extra: Record<string, unknown> = {}) => ({
    id: "13",
    action: "edit",
    payment_kind: "market_payment",
    role,
    reason: EDIT_REASON,
    created_by_name: "Shodiyor Ergashev",
    created_at: EDITED,
    original_amount: 2_400_000,
    new_amount: 2_000_000,
    related_history_id: related ? String(related.id) : null,
    related,
    ...extra,
  });
  const replacementRelated = {
    id: "4522", source_type: "market_payment", role: "replacement", operation_type: "expense", amount: 2_000_000, created_at: EDITED,
  };
  const originalRelated = {
    id: "4498", source_type: "market_payment", role: "original", operation_type: "expense", amount: 2_400_000, created_at: PAID,
  };

  const editedRow = (overrides: Partial<PaymentRow> = {}): PaymentRow => ({
    id: "4498",
    amount: 2_400_000,
    balance_after: 22_215_000,
    operation_type: "expense",
    cashbox_id: "1",
    source_type: "market_payment",
    cashbox_type: "main",
    payment_method: "click",
    payment_date: PAID,
    createdAt: PAID,
    comment: "Oktabr, 1-hafta hisobi",
    source_user: { id: "101", name: "Baraka Shop", role: "market" },
    correction: editCorrection("original", replacementRelated) as unknown as PaymentRow["correction"],
    ...overrides,
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-08T13:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const section = (dialog: HTMLElement) =>
    within(dialog).getByRole("region", { name: "Qaytarish va tahrir" });
  const kv = (scope: HTMLElement, label: string) =>
    within(scope).getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;

  it("tahrirlangan asl to'lov: #id izohda, «Tahrirlangan» belgisi, blok va «Bog'liq yozuv»", async () => {
    open(editedRow());
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(dialog).toHaveAccessibleDescription("Operatsiyalar tarixi · #4498 · Bugun, 13:05");
    // Sana bir qatorda (telefonda bo'linmaydi).
    expect(within(dialog).getByText("Bugun, 13:05", { selector: "span" })).toHaveClass("whitespace-nowrap");

    const badge = within(dialog).getByText("Tahrirlangan");
    expect(badge).toHaveAttribute("data-payment-correction", "edited");
    expect(badge.parentElement).toHaveTextContent(/^SummaTahrirlangan$/);
    // Ega qarori: summa chizilmaydi, xiralashmaydi.
    const amount = dialog.querySelector("[data-history-amount]") as HTMLElement;
    expect(amount).toHaveClass("text-danger-fg");
    expect(amount.className).not.toMatch(/line-through|opacity/);

    const block = section(dialog);
    expect(kv(block, "Amal")).toHaveTextContent("Summa tahrirlandi");
    expect(kv(block, "Summa")).toHaveTextContent("2 400 000 so'm → 2 000 000 so'm");
    expect(kv(block, "Sana")).toHaveTextContent("Bugun, 15:10");
    expect(kv(block, "Kim")).toHaveTextContent("Shodiyor Ergashev");
    expect(kv(block, "Sabab")).toHaveTextContent(EDIT_REASON);
    expect(kv(block, "Sabab")).toHaveClass("font-medium");
    const related = within(block).getByRole("button", {
      name: "Bog'liq yozuv: Market to'lovi, Tuzatilgan, #4522, −2 000 000 so'm, tafsilotni ochish",
    });
    expect(related).toHaveTextContent("#4522 · Bugun, 15:10");
    // Blok xulosadan keyin, asosiy `dl` dan oldin.
    const mainTerm = within(dialog).getByText("Manba turi", { selector: "dt" });
    expect(block.compareDocumentPosition(mainTerm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).getByText("Oktabr, 1-hafta hisobi")).toBeInTheDocument();
  });

  it("«Bog'liq yozuv» shu oynada related.id ni ochadi (GET finance/history/4522)", async () => {
    detailState.byId["4522"] = {
      data: {
        data: {
          id: "4522",
          amount: 2_000_000,
          balance_after: 25_015_000,
          cashbox_id: "1",
          cashbox: { id: "1", balance: 25_015_000, cashbox_type: "main" },
          operation_type: "expense",
          source_type: "market_payment",
          payment_method: "click",
          payment_date: PAID,
          createdAt: EDITED,
          comment: "Oktabr, 1-hafta hisobi",
          correction: editCorrection("replacement", originalRelated),
        },
      },
      isLoading: false,
      isError: false,
    };
    const user = userEvent.setup();
    open(editedRow());
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    await user.click(within(dialog).getByRole("button", { name: /^Bog'liq yozuv: Market to'lovi, Tuzatilgan/ }));

    expect(detailState.calls).toContainEqual({ id: "4522", enabled: true });
    expect(dialog).toHaveAccessibleDescription("Operatsiyalar tarixi · #4522 · Bugun, 15:10");
    expect(within(dialog).getByText("Tuzatilgan")).toHaveAttribute("data-payment-correction", "replacement");
    // C1: «Tuzatilgan» to'lov sanasi — tuzatish vaqti (backend asl payment_date ni nusxalaydi).
    expect(valueOf(dialog, "To'lov sanasi")).toHaveTextContent("Bugun, 15:10");
    expect(
      within(section(dialog)).getByRole("button", {
        name: "Bog'liq yozuv: asl to'lov, Market to'lovi, Tahrirlangan, #4498, −2 400 000 so'm, tafsilotni ochish",
      }),
    ).toHaveTextContent("Asl to'lov · #4498 · Bugun, 13:05");
    expect(dialog).toHaveTextContent("25 015 000 so'm");
  });

  it("teskari yozuv: Summa qatori yo'q, sababni takrorlovchi «Izoh» yashirin (C6)", async () => {
    open(
      editedRow({
        id: "4521",
        operation_type: "income",
        source_type: "payment_reversal",
        payment_date: undefined,
        createdAt: EDITED,
        comment: ` ${EDIT_REASON} `,
        reverses_history_id: "4498",
        correction: editCorrection("reversal", originalRelated) as unknown as PaymentRow["correction"],
      }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(within(dialog).getByText("Teskari yozuv")).toBeInTheDocument();
    const block = section(dialog);
    expect(within(block).queryByText("Summa", { selector: "dt" })).not.toBeInTheDocument();
    expect(kv(block, "Sabab")).toHaveTextContent(EDIT_REASON);
    expect(within(dialog).queryByText("Izoh")).not.toBeInTheDocument();
    expect(valueOf(dialog, "Manba turi")).toHaveTextContent("To'lovni qaytarish");
    expect(
      within(block).getByRole("button", { name: /^Bog'liq yozuv: asl to'lov, Market to'lovi, Tahrirlangan, #4498/ }),
    ).toBeInTheDocument();
  });

  it("teskari yozuvdagi boshqa izoh ko'rinadi", async () => {
    open(
      editedRow({
        id: "4521",
        operation_type: "income",
        source_type: "payment_reversal",
        comment: "Boshqa izoh",
        correction: editCorrection("reversal", originalRelated) as unknown as PaymentRow["correction"],
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Izoh")).toBeInTheDocument();
    expect(within(dialog).getByText("Boshqa izoh")).toBeInTheDocument();
  });

  it("kuryer (o'z kassasi): «Qaytarildi», sabab ko'rinadi, bog'liq teskari yozuv «+»", async () => {
    open(
      {
        id: "4512",
        amount: 1_850_000,
        balance_after: 0,
        operation_type: "expense",
        cashbox_id: "70",
        source_type: "courier_payment",
        cashbox_type: "couriers",
        payment_method: "cash",
        createdAt: "2026-10-08T09:32:00.000Z",
        comment: "Kunlik topshiriq",
        correction: {
          id: "12",
          action: "reverse",
          payment_kind: "courier_payment",
          role: "original",
          reason: REVERSE_REASON,
          created_by_name: null,
          created_at: "2026-10-08T11:40:00.000Z",
          original_amount: 1_850_000,
          new_amount: null,
          related_history_id: "4530",
          related: {
            id: "4530", source_type: "payment_reversal", role: "reversal", operation_type: "income", amount: 1_850_000,
            created_at: "2026-10-08T11:40:00.000Z",
          },
        } as unknown as PaymentRow["correction"],
      },
      "courier",
      { hideCashboxType: true },
    );
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(within(dialog).getByText("Qaytarildi")).toHaveAttribute("data-payment-correction", "reversed");
    const block = section(dialog);
    expect(kv(block, "Amal")).toHaveTextContent("To'liq qaytarildi");
    expect(kv(block, "Summa")).toHaveTextContent(/^1 850 000 so'm$/);
    // Ism qidiruvi yiqilgan (null) — «—».
    expect(kv(block, "Kim")).toHaveTextContent("—");
    expect(kv(block, "Sabab")).toHaveTextContent(REVERSE_REASON);
    const related = within(block).getByRole("button", {
      name: "Bog'liq yozuv: To'lovni qaytarish, Teskari yozuv, #4530, +1 850 000 so'm, tafsilotni ochish",
    });
    expect(within(related).getByText("+1 850 000 so'm")).toHaveClass("text-success-fg");
  });

  it("market: bog'liq yozuv sarlavhasi market nuqtai nazaridan, related yo'q — «Bog'liq yozuv» yo'q", async () => {
    const { unmount } = open(editedRow({ cashbox_type: "markets", cashbox_id: "55" }), "market");
    const dialog = await screen.findByRole("dialog");
    expect(
      within(section(dialog)).getByRole("button", { name: /^Bog'liq yozuv: Bosh ofisdan marketga o'tkazma, Tuzatilgan, #4522/ }),
    ).toBeInTheDocument();
    unmount();

    open(
      editedRow({
        cashbox_type: "markets",
        cashbox_id: "55",
        correction: editCorrection("original", null) as unknown as PaymentRow["correction"],
      }),
      "market",
    );
    const withoutRelated = await screen.findByRole("dialog");
    expect(section(withoutRelated)).toBeInTheDocument();
    expect(within(withoutRelated).queryByText("Bog'liq yozuv")).not.toBeInTheDocument();
  });

  it("related yo'q — «Bog'liq yozuv» bo'limi chizilmaydi, qolgan blok bor", async () => {
    open(editedRow({ correction: editCorrection("original", null) as unknown as PaymentRow["correction"] }), "admin");
    const dialog = await screen.findByRole("dialog");
    expect(section(dialog)).toBeInTheDocument();
    expect(within(dialog).queryByText("Bog'liq yozuv")).not.toBeInTheDocument();
  });

  it("tafsilotdagi tuzatish eskirgan qatordan ustun", async () => {
    detailState.result = {
      data: {
        data: {
          id: "4498",
          amount: 2_400_000,
          cashbox_id: "1",
          cashbox: { id: "1", balance: 22_215_000, cashbox_type: "main" },
          correction: editCorrection("original", replacementRelated),
        },
      },
      isLoading: false,
      isError: false,
    };
    open(editedRow({ correction: null }), "manager");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Tahrirlangan")).toBeInTheDocument();
    expect(section(dialog)).toBeInTheDocument();
  });

  it("tuzatilmagan yozuv: belgi va blok yo'q; virtual qatorda #id yo'q", async () => {
    open(editedRow({ id: "pending-4498", correction: null }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector("[data-payment-correction]")).toBeNull();
    expect(within(dialog).queryByRole("region", { name: "Qaytarish va tahrir" })).not.toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription("Operatsiyalar tarixi · Bugun, 13:05");
  });

  it("correction kelmagan teskari yozuv (backend fail-open): «Teskari yozuv» belgisi ro'yxatdagidek, blok yo'q", async () => {
    detailState.byId["4521"] = {
      data: { data: { id: "4521", cashbox_id: "1", source_type: "payment_reversal", correction: null } },
      isLoading: false,
      isError: false,
    };
    open(
      editedRow({
        id: "4521",
        operation_type: "income",
        source_type: "payment_reversal",
        payment_date: undefined,
        createdAt: EDITED,
        reverses_history_id: "4498",
        correction: null,
      }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(dialog.querySelector("[data-payment-correction]")).toHaveAttribute("data-payment-correction", "reversal");
    expect(within(dialog).getByText("Teskari yozuv")).toBeInTheDocument();
    expect(within(dialog).queryByRole("region", { name: "Qaytarish va tahrir" })).not.toBeInTheDocument();
  });

  describe("«Bog'liq yozuv» ro'yxat qatorini ochadi (kvitansiya javobi saqlanadi)", () => {
    const REVERSED_AT = "2026-10-08T11:40:00.000Z";
    const reverseCorrection = (role: string, related: Record<string, unknown>) =>
      ({
        id: "12",
        action: "reverse",
        payment_kind: "courier_payment",
        role,
        reason: REVERSE_REASON,
        created_by_name: "Shodiyor Ergashev",
        created_at: REVERSED_AT,
        original_amount: 1_850_000,
        new_amount: null,
        related_history_id: String(related.id),
        related: { ...related, created_at: REVERSED_AT },
      }) as unknown as PaymentRow["correction"];
    const courierOriginal: PaymentRow = {
      id: "4512",
      amount: 1_850_000,
      operation_type: "expense",
      cashbox_id: "70",
      cashbox_type: "couriers",
      source_type: "courier_payment",
      payment_method: "cash",
      payment_date: "2026-10-08T09:32:00.000Z",
      createdAt: "2026-10-08T09:32:00.000Z",
      comment: "Kunlik topshiriq",
      payment_ack: "disputed",
      correction: reverseCorrection("original", {
        id: "4530", source_type: "payment_reversal", role: "reversal", operation_type: "income", amount: 1_850_000,
      }),
    };
    const courierReversal: PaymentRow = {
      id: "4530",
      amount: 1_850_000,
      operation_type: "income",
      cashbox_id: "70",
      cashbox_type: "couriers",
      source_type: "payment_reversal",
      payment_method: "cash",
      createdAt: REVERSED_AT,
      comment: REVERSE_REASON,
      reverses_history_id: "4512",
      correction: reverseCorrection("reversal", {
        id: "4512", source_type: "courier_payment", role: "original", operation_type: "expense", amount: 1_850_000,
      }),
    };

    it("ro'yxatda bor — o'sha qator: «Kvitansiya javobi» ko'rinadi; qaytishda — ro'yxatdan ochilgan qator", async () => {
      const user = userEvent.setup();
      open(courierReversal, "manager", { rows: [courierReversal, courierOriginal] });
      const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
      expect(within(dialog).queryByText("Kvitansiya javobi", { selector: "dt" })).not.toBeInTheDocument();

      await user.click(within(section(dialog)).getByRole("button", { name: /^Bog'liq yozuv: asl to'lov/ }));
      expect(dialog).toHaveAccessibleDescription(/^Operatsiyalar tarixi · #4512 · /);
      expect(within(valueOf(dialog, "Kvitansiya javobi")).getByText("Kuryer: noto'g'ri")).toHaveAttribute(
        "data-payment-ack",
        "disputed",
      );
      expect(within(dialog).getByText("Kunlik topshiriq")).toBeInTheDocument();

      await user.click(within(section(dialog)).getByRole("button", { name: /^Bog'liq yozuv: To'lovni qaytarish/ }));
      expect(dialog).toHaveAccessibleDescription(/^Operatsiyalar tarixi · #4530 · /);
      expect(within(dialog).getByText("Teskari yozuv")).toHaveAttribute("data-payment-correction", "reversal");
    });

    it("ro'yxatda yo'q (boshqa sahifada) — sintetik qator: kvitansiya javobi qatori yo'q", async () => {
      const user = userEvent.setup();
      open(courierReversal, "manager");
      const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
      await user.click(within(section(dialog)).getByRole("button", { name: /^Bog'liq yozuv: asl to'lov/ }));
      expect(dialog).toHaveAccessibleDescription(/^Operatsiyalar tarixi · #4512 · /);
      expect(detailState.calls).toContainEqual({ id: "4512", enabled: true });
      expect(within(dialog).queryByText("Kvitansiya javobi", { selector: "dt" })).not.toBeInTheDocument();
    });
  });
});

describe("FinanceHistoryDetailPopup — «Qayerdan» filial va karta (2026-11-14)", () => {
  const branchRow: PaymentRow = {
    id: "293",
    amount: 5_000_000,
    balance_after: 7_096_000,
    operation_type: "income",
    cashbox_id: "1",
    cashbox_type: "main",
    source_type: "branch_to_main",
    payment_method: "cash",
    payment_date: "2026-11-11T15:57:00.000Z",
  };
  const branchDetail = (extra: Record<string, unknown> = {}) => ({
    data: {
      id: "293",
      amount: 5_000_000,
      cashbox_id: "1",
      cashbox: { id: "1", cashbox_type: "main" },
      source_type: "branch_to_main",
      created_by_user: { id: "1", name: "Super Admin", phone_number: "+998900000000", role: "superadmin" },
      source_branch: { id: "15", name: "Samarqand filiali" },
      transfer_source_user: null,
      card: null,
      ...extra,
    },
  });

  it("⭐ naqd filial → HQ kirimi: «Qayerdan» — filial, kiritgan xodim emas; karta va «Kim o'tkazdi» yo'q", async () => {
    detailState.result = { data: branchDetail(), isLoading: false, isError: false };
    open(branchRow);

    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    const party = valueOf(dialog, "Qayerdan");
    expect(party).toHaveTextContent("Samarqand filiali");
    expect(within(party).getByText("Filial kassasi")).toBeInTheDocument();
    expect(party).not.toHaveTextContent("Super Admin");
    expect(party).not.toHaveTextContent("+998");
    expect(within(dialog).queryByText("Kim o'tkazdi", { selector: "dt" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Qaysi kartaga", { selector: "dt" })).not.toBeInTheDocument();
  });

  it("2026-12-19: shu o'tkazmaning asosiy kassadagi teskari yozuvi — «Qayerga» da filial, qaytargan xodim emas", async () => {
    detailState.result = {
      data: branchDetail({ source_type: "payment_reversal", operation_type: "expense" }),
      isLoading: false,
      isError: false,
    };
    open({ ...branchRow, source_type: "payment_reversal", operation_type: "expense" });

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    const party = valueOf(dialog, "Qayerga");
    expect(party).toHaveTextContent("Samarqand filiali");
    expect(party).not.toHaveTextContent("Super Admin");
  });

  it("⭐ karta (Click) bilan: «Kim o'tkazdi» va «Qaysi kartaga» — nom, bank · tizim · •••• 4821 · egasi", async () => {
    detailState.result = {
      data: branchDetail({
        payment_method: "click",
        transfer_source_user: { id: "25", name: "Aziz Menejer", phone_number: "+998901234567", role: "manager" },
        card: {
          id: "7",
          name: "Humo biznes",
          is_default: false,
          bank_name: "Kapitalbank",
          card_network: "Humo",
          last4: "4821",
          holder_name: "Elchi MCHJ",
        },
      }),
      isLoading: false,
      isError: false,
    };
    open({ ...branchRow, payment_method: "click" });

    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(valueOf(dialog, "Qayerdan")).toHaveTextContent("Samarqand filiali");
    const transferredBy = valueOf(dialog, "Kim o'tkazdi");
    expect(transferredBy).toHaveTextContent("Aziz Menejer");
    expect(within(transferredBy).getByText("Menejer")).toBeInTheDocument();
    expect(within(transferredBy).getByText("+998 90 123 45 67")).toBeInTheDocument();
    const card = valueOf(dialog, "Qaysi kartaga");
    expect(card).toHaveTextContent("Humo biznes");
    expect(card).toHaveTextContent("Kapitalbank · Humo · •••• 4821 · Elchi MCHJ");
  });

  it("Asosiy karta — tarjima qilingan nom; chiqimda «Qaysi kartadan»", async () => {
    detailState.result = {
      data: {
        data: {
          id: "502",
          amount: 1_500_000,
          cashbox_id: "1",
          source_user: { id: "3", name: "Baraka Shop", role: "market" },
          card: { id: "3", name: "Asosiy karta", is_default: true, last4: null },
        },
      },
      isLoading: false,
      isError: false,
    };
    open({
      id: "502",
      amount: 1_500_000,
      operation_type: "expense",
      source_type: "market_payment",
      cashbox_id: "1",
      cashbox_type: "main",
      payment_method: "click",
    });

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(valueOf(dialog, "Qayerga")).toHaveTextContent("Baraka Shop");
    expect(valueOf(dialog, "Qaysi kartadan")).toHaveTextContent("Asosiy karta");
    expect(within(dialog).queryByText("Qaysi kartaga", { selector: "dt" })).not.toBeInTheDocument();
  });

  // (2026-12-21, Dilshod) «A marketga Humo kartadan 5 000 000 o'tkazdim — market tarixidagi −5 000 000 ni bosganda qaysi
  // kartadan ekani ham chiqsin», «Superadmin bn admin ga ko'rinsin». Backend `card` + `card_leg` ni faqat SA/admin'ga
  // beradi; yorliq `card_leg.operation_type` (HQ qatori yo'nalishi) dan.
  const humo = {
    id: "8",
    name: "Humo",
    is_default: false,
    bank_name: "Kapitalbank",
    card_network: "Humo",
    last4: "4821",
    holder_name: "Elchi MCHJ",
  };

  it.each(["superadmin", "admin"])(
    "⭐ %s — market kassasidagi HQ to'lovi (chiqim): «Qaysi kartadan: Humo» (card_leg — HQ chiqim qatori)",
    async (role) => {
      detailState.result = {
        data: {
          data: {
            id: "419",
            amount: 5_000_000,
            cashbox_id: "9",
            cashbox: { id: "9", cashbox_type: "markets" },
            source_user: { id: "629", name: "A market", role: "market" },
            card: humo,
            card_leg: { id: "418", operation_type: "expense" },
          },
        },
        isLoading: false,
        isError: false,
      };
      open(
        {
          id: "419",
          amount: 5_000_000,
          operation_type: "expense",
          source_type: "market_payment",
          cashbox_id: "9",
          cashbox_type: "markets",
          payment_method: "click",
        },
        role,
      );

      const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
      const card = valueOf(dialog, "Qaysi kartadan");
      expect(card).toHaveTextContent("Humo");
      expect(card).toHaveTextContent("Kapitalbank · Humo · •••• 4821 · Elchi MCHJ");
      expect(within(dialog).queryByText("Qaysi kartaga", { selector: "dt" })).not.toBeInTheDocument();
    },
  );

  it("⭐ kuryer HQ kartasiga topshirgan: kuryer qatori CHIQIM, lekin karta pul TUSHGAN joy — «Qaysi kartaga» (card_leg income)", async () => {
    detailState.result = {
      data: {
        data: {
          id: "625",
          amount: 300_000,
          cashbox_id: "12",
          cashbox: { id: "12", cashbox_type: "couriers" },
          card: humo,
          card_leg: { id: "626", operation_type: "income" },
        },
      },
      isLoading: false,
      isError: false,
    };
    open({
      id: "625",
      amount: 300_000,
      operation_type: "expense",
      source_type: "courier_payment",
      cashbox_id: "12",
      cashbox_type: "couriers",
      payment_method: "click",
    });

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(valueOf(dialog, "Qaysi kartaga")).toHaveTextContent("Humo");
    expect(within(dialog).queryByText("Qaysi kartadan", { selector: "dt" })).not.toBeInTheDocument();
  });

  it("qaytarilgan market to'lovi (market kirim, HQ kirim): «Qaysi kartaga» — pul kartaga qaytgan", async () => {
    detailState.result = {
      data: {
        data: {
          id: "431",
          amount: 5_000_000,
          cashbox_id: "9",
          cashbox: { id: "9", cashbox_type: "markets" },
          card: humo,
          card_leg: { id: "430", operation_type: "income" },
        },
      },
      isLoading: false,
      isError: false,
    };
    open({
      id: "431",
      amount: 5_000_000,
      operation_type: "income",
      source_type: "payment_reversal",
      cashbox_id: "9",
      cashbox_type: "markets",
      payment_method: "click",
    });

    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(valueOf(dialog, "Qaysi kartaga")).toHaveTextContent("Humo");
  });

  // P0 63HO6cBU (ega 2026-11-17): filial kassasi bitta jami — filial oyog'ida karta va o'tkazma manbasi ma'nosiz. Backend
  // ularni olib tashlaydi; FE ham himoyalangan (eski / tuzatilmagan javob kelsa ham chizilmaydi).
  const cardBlock = {
    id: "3",
    name: "Asosiy karta",
    is_default: true,
    bank_name: "Kapitalbank",
    card_network: "Humo",
    last4: "4821",
    holder_name: "Urgut filiali",
  };
  const transferSource = { id: "25", name: "Aziz Menejer", phone_number: "+998901234567", role: "manager" };
  const branchLegRow: PaymentRow = {
    ...branchRow,
    id: "294",
    operation_type: "expense",
    cashbox_id: "20",
    cashbox_type: "branch",
    payment_method: "click",
    branch_leg: true,
  };

  it.each([
    ["superadmin", "click"],
    ["admin", "click"],
    ["manager", undefined],
  ])("P0 63HO6cBU: %s — branch_leg qatorida (javobda karta bo'lsa ham) karta va «Kim o'tkazdi» yo'q", async (role, method) => {
    detailState.result = {
      data: branchDetail({
        id: "294",
        cashbox_id: "20",
        cashbox: { id: "20", cashbox_type: "branch" },
        branch_leg: true,
        payment_method: method ?? null,
        card: cardBlock,
        transfer_source_user: transferSource,
      }),
      isLoading: false,
      isError: false,
    };
    open({ ...branchLegRow, payment_method: method }, role);

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(within(dialog).queryByText("Qaysi kartadan", { selector: "dt" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Qaysi kartaga", { selector: "dt" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Kim o'tkazdi", { selector: "dt" })).not.toBeInTheDocument();
    expect(dialog.querySelector("[data-history-card]")).toBeNull();
    expect(dialog).not.toHaveTextContent("•••• 4821");
    expect(dialog).not.toHaveTextContent("Aziz Menejer");
  });

  it("P0 63HO6cBU: kuryer / registrator — usulsiz qatorda (branch_leg belgisi kelmasa ham) karta va o'tkazma manbasi yo'q", async () => {
    for (const role of ["courier", "registrator"]) {
      detailState.result = {
        data: branchDetail({ payment_method: null, card: cardBlock, transfer_source_user: transferSource }),
        isLoading: false,
        isError: false,
      };
      const view = open({ ...branchRow, payment_method: undefined }, role);
      const dialog = await screen.findByRole("dialog");
      expect(dialog.querySelector("[data-history-card]")).toBeNull();
      expect(within(dialog).queryByText("Kim o'tkazdi", { selector: "dt" })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it("P0 63HO6cBU: superadmin — asosiy kassa (MAIN) qatorida karta va «Kim o'tkazdi» avvalgidek", async () => {
    detailState.result = {
      data: branchDetail({ payment_method: "click", card: cardBlock, transfer_source_user: transferSource }),
      isLoading: false,
      isError: false,
    };
    open({ ...branchRow, payment_method: "click" }, "superadmin");

    const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(valueOf(dialog, "Qaysi kartaga")).toHaveTextContent("Asosiy karta");
    expect(valueOf(dialog, "Qaysi kartaga")).toHaveTextContent("Kapitalbank · Humo · •••• 4821 · Urgut filiali");
    expect(valueOf(dialog, "Kim o'tkazdi")).toHaveTextContent("Aziz Menejer");
  });

  it("eski backend (source_branch yo'q) — «Qayerdan» avvalgidek; filial kassasidagi chiqim oyog'iga filial qo'yilmaydi", async () => {
    detailState.result = {
      data: { data: { ...branchDetail().data, source_branch: undefined } },
      isLoading: false,
      isError: false,
    };
    const first = open(branchRow);
    let dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    expect(valueOf(dialog, "Qayerdan")).toHaveTextContent("Super Admin");
    first.unmount();

    detailState.result = {
      data: branchDetail({ cashbox_id: "20", cashbox: { id: "20", cashbox_type: "branch" } }),
      isLoading: false,
      isError: false,
    };
    open({ ...branchRow, operation_type: "expense", cashbox_id: "20", cashbox_type: "branch" });
    dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(valueOf(dialog, "Qayerga")).not.toHaveTextContent("Samarqand filiali");
  });

  describe("filial sahifasidagi asosiy kassa jufti (`balanceCashboxId`, 2026-12-03)", () => {
    const BRANCH_CASHBOX = "20";
    const branchLeg: PaymentRow = {
      ...branchRow,
      id: "292",
      operation_type: "expense",
      cashbox_id: BRANCH_CASHBOX,
      cashbox_type: "branch",
      balance_after: 341_111,
    };

    it("⭐ asosiy kassa yozuvi: «Kassa turi: Asosiy kassa», «Qayerdan» — filial; asosiy kassa qoldig'i chiqmaydi", async () => {
      detailState.result = { data: branchDetail({ balance_after: 7_096_000 }), isLoading: false, isError: false };
      open(branchRow, "superadmin", { balanceCashboxId: BRANCH_CASHBOX });

      const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
      expect(dialog.querySelector("[data-history-amount]")).toHaveTextContent("+5 000 000so'm");
      expect(valueOf(dialog, "Kassa turi")).toHaveTextContent("Asosiy kassa");
      expect(valueOf(dialog, "Qayerdan")).toHaveTextContent("Samarqand filiali");
      expect(within(dialog).queryByText("Operatsiyadan keyingi balans")).not.toBeInTheDocument();
      expect(dialog).not.toHaveTextContent("7 096 000");
    });

    it("⭐ J2LZT8tG: juft filial oyog'i topilgan (`viewed_balance_after`) — «Operatsiyadan keyingi balans» = filial qoldig'i", async () => {
      detailState.result = { data: branchDetail({ balance_after: 7_096_000 }), isLoading: false, isError: false };
      open({ ...branchRow, viewed_balance_after: 300_111 }, "superadmin", { balanceCashboxId: BRANCH_CASHBOX });

      const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
      expect(valueOf(dialog, "Kassa turi")).toHaveTextContent("Asosiy kassa");
      expect(within(dialog).getByText("Operatsiyadan keyingi balans")).toBeInTheDocument();
      expect(within(dialog).getByText("300 111 so'm")).toBeInTheDocument();
      expect(dialog).not.toHaveTextContent("7 096 000");
    });

    it("yozuv qatorida kassa ID si yo'q — tafsilotdagi kassa bo'yicha (asosiy kassa) qoldiq chiqmaydi", async () => {
      detailState.result = { data: branchDetail(), isLoading: false, isError: false };
      open({ ...branchRow, cashbox_id: undefined }, "superadmin", { balanceCashboxId: BRANCH_CASHBOX });

      const dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
      expect(within(dialog).queryByText("Operatsiyadan keyingi balans")).not.toBeInTheDocument();
    });

    it("filialning o'z yozuvi — o'zgarmagan: «Filial kassasi» va filial qoldig'i", async () => {
      detailState.result = {
        data: branchDetail({ id: "292", cashbox_id: BRANCH_CASHBOX, cashbox: { id: BRANCH_CASHBOX, cashbox_type: "branch" } }),
        isLoading: false,
        isError: false,
      };
      open(branchLeg, "superadmin", { balanceCashboxId: BRANCH_CASHBOX });

      const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
      expect(valueOf(dialog, "Kassa turi")).toHaveTextContent("Filial kassasi");
      expect(within(dialog).getByText("Operatsiyadan keyingi balans")).toBeInTheDocument();
      expect(within(dialog).getByText("341 111 so'm")).toBeInTheDocument();
    });

    it("⭐ J2LZT8tG: kechikkan tuzatishdan keyin qayta hisoblangan qoldiq (`restated_balance_after`) — qatordan, bo'lmasa tafsilotdan", async () => {
      detailState.result = {
        data: branchDetail({ id: "292", cashbox_id: BRANCH_CASHBOX, cashbox: { id: BRANCH_CASHBOX, cashbox_type: "branch" } }),
        isLoading: false,
        isError: false,
      };
      const first = open(
        { ...branchLeg, balance_after: 1_110_000, restated_balance_after: 990_000 },
        "superadmin",
        { balanceCashboxId: BRANCH_CASHBOX },
      );
      let dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
      expect(within(dialog).getByText("990 000 so'm")).toBeInTheDocument();
      expect(dialog).not.toHaveTextContent("1 110 000");
      first.unmount();

      // Qatorda kalit yo'q (masalan boshqa ro'yxatdan ochilgan) — tafsilotdagi qayta hisoblangan qoldiq.
      detailState.result = {
        data: branchDetail({
          id: "292",
          cashbox_id: BRANCH_CASHBOX,
          cashbox: { id: BRANCH_CASHBOX, cashbox_type: "branch" },
          restated_balance_after: 990_000,
        }),
        isLoading: false,
        isError: false,
      };
      open({ ...branchLeg, balance_after: undefined }, "manager");
      dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
      expect(within(dialog).getByText("990 000 so'm")).toBeInTheDocument();
    });

    it("asosiy kassa sahifasi (o'z kassasi yoki `balanceCashboxId` yo'q) — qoldiq avvalgidek chiqadi", async () => {
      detailState.result = { data: branchDetail(), isLoading: false, isError: false };
      const first = open(branchRow, "superadmin", { balanceCashboxId: "1" });
      let dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
      expect(within(dialog).getByText("7 096 000 so'm")).toBeInTheDocument();
      first.unmount();

      open(branchRow, "superadmin");
      dialog = await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
      expect(within(dialog).getByText("7 096 000 so'm")).toBeInTheDocument();
    });
  });
});

describe("FinanceHistoryDetailPopup — qaytarish ↔ sotuv (ega 2026-12-07, #7175)", () => {
  const rollbackRow: PaymentRow = {
    id: "8485",
    amount: 765_000,
    balance_after: 34_434_000,
    operation_type: "expense",
    cashbox_id: "9",
    source_type: "correction",
    source_id: "7175",
    cashbox_type: "markets",
    payment_method: "cash",
    payment_date: "2026-12-03T14:52:06.000Z",
    comment: "[ROLLBACK] Menejer tezkor amal orqali sotildi deb yakunladi",
  };
  const saleRow = {
    id: "6763",
    source_type: "sell",
    operation_type: "income",
    amount: 765_000,
    balance_after: 21_779_000,
    comment: "Menejer tezkor amal orqali sotildi deb yakunladi",
    created_at: "2026-12-01T16:17:44.000Z",
  };

  it("⭐ qaytarish qatori: qaysi sotuvni bekor qilgani, «#6763 yozuvini ochish» shu oynada ochadi", async () => {
    detailState.byId["8485"] = {
      data: {
        data: {
          id: "8485",
          amount: 765_000,
          cashbox_id: "9",
          operation_type: "expense",
          source_type: "correction",
          rollback_of: saleRow,
          order: { id: "7175", status: "sold", total_price: 420_000, to_be_paid: 365_000, paid_amount: 0 },
        },
      },
      isLoading: false,
      isError: false,
    };
    detailState.byId["6763"] = {
      data: { data: { ...saleRow, cashbox_id: "9", reversed_by: { ...saleRow, id: "8485", source_type: "correction" } } },
      isLoading: false,
      isError: false,
    };
    const user = userEvent.setup();
    open(rollbackRow);
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });

    const link = dialog.querySelector("[data-history-rollback-link]") as HTMLElement;
    expect(link).toHaveAttribute("data-history-rollback-link", "of");
    expect(link).toHaveTextContent("Bekor qilingan sotuv");
    expect(link).toHaveTextContent("765 000 so'mlik sotuvni bekor qildi");
    // Bog'liq buyurtma — hozirgi holat (420 000), amal paytidagi summa emas.
    expect(dialog.querySelector("[data-history-order-current]")).toBeInTheDocument();

    await user.click(within(link).getByRole("button", { name: "#6763 yozuvini ochish" }));
    expect(detailState.calls).toContainEqual({ id: "6763", enabled: true });
    const reversed = dialog.querySelector("[data-history-rollback-link]") as HTMLElement;
    expect(reversed).toHaveAttribute("data-history-rollback-link", "by");
    expect(reversed).toHaveTextContent("Sotuv qaytarilgan");
  });

  it("bog'lanish kelmasa (eski backend) — blok yo'q", async () => {
    detailState.result = {
      data: { data: { id: "8485", amount: 765_000, cashbox_id: "9", source_type: "correction" } },
      isLoading: false,
      isError: false,
    };
    open(rollbackRow);
    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(dialog.querySelector("[data-history-rollback-link]")).toBeNull();
  });
});

describe("FinanceHistoryDetailPopup — «Marketga o'tkazma» qarshi tomoni (2026-12-17)", () => {
  const market = { id: "201", name: "Baraka Shop", phone_number: "+998901234567" };
  const branchFrom = {
    kind: "branch",
    id: "15",
    name: "Buxoro filiali",
    phone_number: null,
    manager: { id: "15001", name: "Akmal Karimov", phone_number: "+998915551234" },
    via_branch: null,
  };
  const transfer = (leg: string, from: Record<string, unknown> = branchFrom) => ({
    variant: from.kind === "branch" ? "branch_click_market" : "courier_click_branch",
    leg,
    amount: 1_200_000,
    market,
    from,
  });
  const branchLegRow: PaymentRow = {
    id: "48812",
    amount: 1_200_000,
    balance_after: 3_450_000,
    operation_type: "expense",
    cashbox_id: "20",
    cashbox_type: "branch",
    source_type: "branch_to_main",
    payment_method: "click_to_market",
    branch_leg: true,
    payment_date: "2026-12-17T10:40:00.000Z",
  };
  const marketLegRow: PaymentRow = {
    id: "48815",
    amount: 1_200_000,
    balance_after: 2_300_000,
    operation_type: "expense",
    cashbox_id: "30",
    cashbox_type: "markets",
    source_type: "market_payment",
    payment_method: "click_to_market",
    payment_date: "2026-12-17T10:40:00.000Z",
  };
  const detailOf = (row: PaymentRow, extra: Record<string, unknown>) => ({
    data: {
      id: row.id,
      amount: row.amount,
      cashbox_id: row.cashbox_id,
      cashbox: { id: row.cashbox_id, cashbox_type: row.cashbox_type },
      source_type: row.source_type,
      payment_method: row.payment_method,
      created_by_user: { id: "1", name: "Super Admin", phone_number: "+998900000000", role: "superadmin" },
      ...extra,
    },
  });

  it("⭐ filial kassasi yozuvi: «Qaysi marketga» — market, «Market» belgisi, telefon; kiritgan xodim «Qayerga» da chiqmaydi", async () => {
    detailState.result = {
      data: detailOf(branchLegRow, { market_transfer: transfer("payer") }),
      isLoading: false,
      isError: false,
    };
    open(branchLegRow);

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(dialog.querySelector("[data-history-amount]")).toHaveTextContent("−1 200 000so'm");
    expect(valueOf(dialog, "Manba turi")).toHaveTextContent("Filialdan marketga o'tkazma");
    const value = valueOf(dialog, "Qaysi marketga");
    expect(value.querySelector("[data-history-transfer-market]")).not.toBeNull();
    expect(value).toHaveTextContent("Baraka Shop");
    expect(within(value).getByText("Market")).toBeInTheDocument();
    expect(within(value).getByText("+998 90 123 45 67")).toBeInTheDocument();
    expect(within(dialog).queryByText("Qayerga", { selector: "dt" })).not.toBeInTheDocument();
    expect(dialog).not.toHaveTextContent("Super Admin");
  });

  it("menejer o'z filiali yozuvida ham «Qaysi marketga» ni ko'radi", async () => {
    detailState.result = {
      data: detailOf(branchLegRow, { market_transfer: transfer("payer") }),
      isLoading: false,
      isError: false,
    };
    open(branchLegRow, "manager");
    const dialog = await screen.findByRole("dialog");
    expect(valueOf(dialog, "Qaysi marketga")).toHaveTextContent("Baraka Shop");
  });

  it("⭐ market kassasi yozuvi: «Kimdan tushdi» — filial, «Filial» belgisi, menejer ismi va telefoni; summa filial yozuvidagi bilan bir xil", async () => {
    detailState.result = {
      data: detailOf(marketLegRow, {
        source_user: { id: "201", name: "Baraka Shop", role: "market" },
        market_transfer: transfer("market"),
      }),
      isLoading: false,
      isError: false,
    };
    open(marketLegRow);

    const dialog = await screen.findByRole("dialog", { name: "Chiqim operatsiyasi" });
    expect(dialog.querySelector("[data-history-amount]")).toHaveTextContent("−1 200 000so'm");
    const value = valueOf(dialog, "Kimdan tushdi");
    expect(value.querySelector("[data-history-transfer-from='branch']")).not.toBeNull();
    expect(value).toHaveTextContent("Buxoro filiali");
    expect(within(value).getByText("Filial")).toBeInTheDocument();
    expect(within(value).getByText("Menejer: Akmal Karimov")).toBeInTheDocument();
    expect(within(value).getByText("+998 91 555 12 34")).toBeInTheDocument();
    // Ilgari «Qayerga» da marketning o'zi chiqardi.
    expect(within(dialog).queryByText("Qayerga", { selector: "dt" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Qayerdan", { selector: "dt" })).not.toBeInTheDocument();
  });

  it("kuryer filial orqali o'tkazgan: «Kimdan tushdi» — kuryer, telefon va «Buxoro filiali orqali»", async () => {
    detailState.result = {
      data: detailOf(marketLegRow, {
        market_transfer: transfer("market", {
          kind: "courier",
          id: "26",
          name: "Jasur Tursunov",
          phone_number: "+998904121855",
          manager: null,
          via_branch: { id: "15", name: "Buxoro filiali" },
        }),
      }),
      isLoading: false,
      isError: false,
    };
    open(marketLegRow);

    const value = valueOf(await screen.findByRole("dialog"), "Kimdan tushdi");
    expect(value.querySelector("[data-history-transfer-from='courier']")).not.toBeNull();
    expect(value).toHaveTextContent("Jasur Tursunov");
    expect(within(value).getByText("Kuryer")).toBeInTheDocument();
    expect(within(value).getByText("+998 90 412 18 55")).toBeInTheDocument();
    expect(within(value).getByText("Buxoro filiali orqali")).toBeInTheDocument();
  });

  it("nom kelmasa — #id; menejer yo'q — faqat filial", async () => {
    detailState.result = {
      data: detailOf(marketLegRow, {
        market_transfer: transfer("market", { ...branchFrom, name: null, manager: null }),
      }),
      isLoading: false,
      isError: false,
    };
    open(marketLegRow);
    const value = valueOf(await screen.findByRole("dialog"), "Kimdan tushdi");
    expect(value).toHaveTextContent("#15");
    expect(value).not.toHaveTextContent("Menejer");
  });

  it("oraliq iz (trace) va kalit yo'q (market / kuryer roli, eski backend) — avvalgidek «Qayerga»", async () => {
    const mainLegRow: PaymentRow = { ...marketLegRow, id: "48814", cashbox_id: "1", cashbox_type: "main" };
    detailState.result = {
      data: detailOf(mainLegRow, {
        source_user: { id: "201", name: "Baraka Shop", role: "market" },
        market_transfer: transfer("trace"),
      }),
      isLoading: false,
      isError: false,
    };
    const trace = open(mainLegRow);
    let dialog = await screen.findByRole("dialog");
    expect(valueOf(dialog, "Qayerga")).toHaveTextContent("Baraka Shop");
    expect(within(dialog).queryByText("Kimdan tushdi", { selector: "dt" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Qaysi marketga", { selector: "dt" })).not.toBeInTheDocument();
    trace.unmount();

    detailState.result = {
      data: detailOf(branchLegRow, {}),
      isLoading: false,
      isError: false,
    };
    open(branchLegRow);
    dialog = await screen.findByRole("dialog");
    expect(valueOf(dialog, "Qayerga")).toHaveTextContent("Super Admin");
    expect(within(dialog).queryByText("Qaysi marketga", { selector: "dt" })).not.toBeInTheDocument();
  });
});
