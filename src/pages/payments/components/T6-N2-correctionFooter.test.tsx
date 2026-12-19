import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import FinanceHistoryDetailPopup from "./FinanceHistoryDetailPopup";
import type { PaymentRow } from "./patmentHistoryTable";

/**
 * T6 N2 — tarix tafsiloti pastki qismi (maketlar `superadmin-payments-history-detail-dialog-correctable`, `…-locked`)
 * va tuzatish oqimi oynada: faqat superadmin (admin — tasodifiy `correctable` bo'lsa ham tugma yo'q), har `correctable`
 * holati (ruxsat · zanjir · qulf turlari · ALREADY_CORRECTED · `null` · yuklanish), telefon tartibi, amal tanlansa
 * tafsilot yashirinadi, «Bekor qilish» — qaytadi, muvaffaqiyat va ALREADY_CORRECTED dan keyin — hamma oyna yopiladi,
 * «Smenani ochish» — smena oynasi tasdiq ustida, ochilgach eski xato qutisi yo'q; doimiy hukmdan (COURIER_MOVED) keyin
 * tafsilot qayta o'qiladi (qulf); oqim tugagach fokus oynani ochgan elementga qaytadi.
 *
 * Tafsilot so'rovi haqiqiy `useQuery` (`["finance-history", id]`, boshlang'ich ma'lumot `state.byId` dan — sinxron):
 * mutatsiya hook'ining keshni eskirtirishi tafsilotni qayta o'qiydi.
 */

const state = vi.hoisted(() => ({
  byId: {} as Record<string, unknown>,
  loading: false,
  post: vi.fn(),
  openShift: vi.fn(),
}));

vi.mock("../../../shared/api/api", () => ({
  api: { get: vi.fn(() => new Promise(() => {})), post: state.post, patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  API_TIMEOUT_MS: 20_000,
  LONG_REQUEST_TIMEOUT_MS: 120_000,
}));

vi.mock("../../../entities/payments", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../entities/payments")>();
  const { useQuery } = await import("@tanstack/react-query");
  const read = (id: string | null) => (id && state.byId[id] ? { data: state.byId[id] } : undefined);
  return {
    ...actual,
    useCashBox: () => ({
      useGetFinanceHistoryById: (id: string | null, enabled = true) => {
        const query = useQuery({
          queryKey: [actual.financeHistory, id],
          queryFn: async () => read(id) ?? null,
          initialData: () => read(id),
          enabled: enabled && !!id && !state.loading,
          staleTime: 30_000,
        });
        return state.loading
          ? { data: undefined, isLoading: true, isError: false, refetch: vi.fn() }
          : { data: query.data ?? undefined, isLoading: false, isError: false, refetch: query.refetch };
      },
      useGetCurrentShift: () => ({ data: { data: { shift: null, required: true } }, isSuccess: true, isError: false, refetch: vi.fn() }),
      useGetCashBoxMain: () => ({ data: undefined, isSuccess: false }),
      openShift: { mutateAsync: state.openShift, isPending: false },
    }),
  };
});

const http = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`Request failed with status code ${status}`), { isAxiosError: true, response: { status, data }, request: {} });

const PAID_AT = "2026-10-06T09:32:00.000Z";
const DEADLINE = "2026-11-07T09:32:00.000Z";

const row: PaymentRow = {
  id: "4512",
  amount: 1_850_000,
  operation_type: "income",
  source_type: "courier_payment",
  payment_method: "cash",
  cashbox_id: "1",
  cashbox_type: "main",
  comment: "Kunlik topshiriq",
  payment_date: PAID_AT,
};

const transfer = {
  kind: "courier_payment",
  payment_method: "cash",
  amount: 1_850_000,
  receiver: { cashbox_type: "main", branch_id: null, name: null },
  courier: { id: "263", name: "Jasur Tursunov" },
  market: null,
};

const allowed = { allowed: true, deadline: DEADLINE, window_days: 30, root_history_id: "4512", transfer };

const withDetail = (correctable: unknown, id = "4512") => {
  state.byId[id] = {
    ...row,
    id,
    cashbox: { id: "1", cashbox_type: "main", balance: 24_615_000 },
    source_user: { id: "263", name: "Jasur Tursunov", role: "courier" },
    ...(correctable === undefined ? {} : { correctable }),
  };
};

const Harness = ({ initial, onClosed }: { initial: PaymentRow; onClosed: () => void }) => {
  const [current, setCurrent] = useState<PaymentRow | null>(initial);
  return (
    <FinanceHistoryDetailPopup
      row={current}
      onClose={() => {
        onClosed();
        setCurrent(null);
      }}
    />
  );
};

const open = (role = "superadmin", initial: PaymentRow = row) => {
  const onClosed = vi.fn();
  const utils = renderWithProviders(<Harness initial={initial} onClosed={onClosed} />, {
    preloadedState: { role: { id: "1", role, region: null, name: role } } as never,
  });
  return { ...utils, onClosed, user: userEvent.setup() };
};

const detail = () => screen.getByRole("dialog", { name: "Kirim operatsiyasi" });
const footerOf = (dialog: HTMLElement) => dialog.querySelector<HTMLElement>("[data-dialog-footer]")!;
const buttonNames = (element: HTMLElement) => within(element).getAllByRole("button").map((button) => button.textContent);

beforeEach(() => {
  state.byId = {};
  state.loading = false;
});
afterEach(() => {
  state.post.mockReset();
  state.openShift.mockReset();
});

describe("FinanceHistoryDetailPopup — tuzatish pastki qismi (superadmin)", () => {
  it("ruxsat: muddat izohi, «Qaytarish» (danger-soft) · «Summani tahrirlash» · «Yopish»; telefon tartibi", () => {
    withDetail(allowed);
    open();
    const footer = footerOf(detail());
    expect(footer.textContent?.replace(/\s+/g, " ")).toContain(
      "Qaytarish yoki tahrirlash mumkin: 07.11.2026, 14:32 gacha · muddat 30 kun",
    );
    expect(within(footer).getByText("07.11.2026, 14:32 gacha", { normalizer: (text) => text.replace(/\s+/g, " ") })).toHaveClass(
      "font-semibold",
    );
    expect(buttonNames(footer)).toEqual(["Qaytarish", "Summani tahrirlash", "Yopish"]);
    const [reverse, correct, close] = within(footer).getAllByRole("button");
    expect(reverse).toHaveAttribute("aria-haspopup", "dialog");
    expect(correct).toHaveAttribute("aria-haspopup", "dialog");
    expect(reverse.className).toMatch(/bg-danger-soft/);
    // Telefon: «Summani tahrirlash» tepada, «Qaytarish» ostida, «Yopish» yo'q (X, tutqich, fon).
    expect(reverse).toHaveClass("max-md:order-2", "md:mr-auto");
    expect(correct).toHaveClass("max-md:order-1");
    expect(close).toHaveClass("max-md:hidden");
    expect(footer.querySelector("[data-correction-footer=actions]")).toHaveClass("max-md:flex-col");
  });

  it("⭐ 2026-11-26: filial ishtirokidagi to'lov (`edit_allowed: false`) — faqat «Qaytarish» · «Yopish», izohda nima qilish kerakligi", async () => {
    withDetail({
      ...allowed,
      edit_allowed: false,
      transfer: {
        kind: "market_payment",
        variant: "market_branch",
        payment_method: "cash",
        amount: 200_000,
        receiver: { cashbox_type: "branch", branch_id: "15", name: "Urgut filiali" },
        courier: null,
        market: { id: "77", name: "Baraka Shop" },
      },
    });
    const { user } = open();
    const footer = footerOf(detail());
    const text = footer.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("Faqat qaytarish mumkin: 07.11.2026, 14:32 gacha · muddat 30 kun");
    expect(text).toContain("Summa xato bo'lsa — qaytaring va to'g'ri summani qayta kiriting.");
    expect(buttonNames(footer)).toEqual(["Qaytarish", "Yopish"]);
    await user.click(within(footer).getByRole("button", { name: "Qaytarish" }));
    const dialog = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    expect(dialog.textContent?.replace(/\s+/g, " ")).toContain("Pul Urgut filiali kassasiga qaytadi");
  });

  const branchTransfer = {
    kind: "branch_payment",
    variant: "branch",
    payment_method: "cash",
    amount: 15_000_000,
    receiver: { cashbox_type: "branch", branch_id: "15", name: "Urgut filiali" },
    courier: null,
    market: null,
  };
  const branchLegs: Array<[string, string, PaymentRow]> = [
    [
      "filial kassasi (chiqim)",
      "Chiqim operatsiyasi",
      { ...row, id: "20444", amount: 15_000_000, operation_type: "expense", source_type: "branch_to_main", cashbox_id: "20", cashbox_type: "branch", branch_leg: true },
    ],
    [
      "asosiy kassa (kirim)",
      "Kirim operatsiyasi",
      { ...row, id: "20445", amount: 15_000_000, operation_type: "income", source_type: "branch_to_main" },
    ],
  ];
  it.each(branchLegs)(
    "⭐ 2026-12-19: «Filialdan bosh ofisga o'tkazma» — %s yozuvidan ikkala tugma, «Filial kassasi → Asosiy kassa»",
    async (_label, dialogName, legRow) => {
      state.byId[legRow.id] = {
        ...legRow,
        cashbox: { id: legRow.cashbox_id, cashbox_type: legRow.cashbox_type },
        source_branch: { id: "15", name: "Urgut filiali" },
        correctable: { ...allowed, edit_allowed: true, root_history_id: legRow.id, transfer: branchTransfer },
      };
      const { user } = open("superadmin", legRow);
      const footer = footerOf(screen.getByRole("dialog", { name: dialogName }));
      expect(buttonNames(footer)).toEqual(["Qaytarish", "Summani tahrirlash", "Yopish"]);

      await user.click(within(footer).getByRole("button", { name: "Summani tahrirlash" }));
      const dialog = await screen.findByRole("dialog", { name: "Summani tahrirlash" });
      const text = dialog.textContent?.replace(/\s+/g, " ") ?? "";
      expect(text).toContain(`#${legRow.id} · Filialdan bosh ofisga o'tkazma · Urgut filiali`);
      expect(text).not.toContain("Kuryer");
      expect(text.indexOf("Filial kassasi")).toBeGreaterThan(-1);
      expect(text.indexOf("Filial kassasi")).toBeLessThan(text.indexOf("Asosiy kassa"));
    },
  );

  it("zanjir davomi (`root_history_id` ≠ id): «muddat birinchi to'lovdan (#4498)»", () => {
    withDetail({ ...allowed, root_history_id: "4498" }, "4522");
    open("superadmin", { ...row, id: "4522" });
    expect(footerOf(detail()).textContent?.replace(/\s+/g, " ")).toContain(
      "Qaytarish yoki tahrirlash mumkin: 07.11.2026, 14:32 gacha · muddat birinchi to'lovdan (#4498)",
    );
  });

  const locks: Array<[string, Record<string, unknown>, string]> = [
    [
      "WINDOW_EXPIRED",
      { allowed: false, code: "WINDOW_EXPIRED", deadline: "2026-10-02T12:30:00.000Z", window_days: 30, root_history_id: "4512" },
      "Muddat tugagan: 02.10.2026, 17:30To'lovni 30 kun ichida qaytarish yoki summasini tahrirlash mumkin edi.Muddatni o'zgartirish",
    ],
    [
      "LEGACY_UNLINKED",
      { allowed: false, code: "LEGACY_UNLINKED", deadline: null, window_days: 30, root_history_id: null },
      "Eski yozuvBu to'lov tuzatish imkoniyati qo'shilishidan oldin yozilgan va kassalardagi juft yozuvlari aniqlanmagan — uni qaytarib ham, tahrirlab ham bo'lmaydi.",
    ],
    [
      "NOT_CORRECTABLE reversal_row",
      { allowed: false, code: "NOT_CORRECTABLE", reason: "reversal_row", deadline: null, window_days: 30, root_history_id: null },
      "Tuzatib bo'lmaydiTeskari yozuvni qaytarib ham, tahrirlab ham bo'lmaydi.",
    ],
    [
      "NOT_CORRECTABLE cashbox_deleted (kuryer)",
      { allowed: false, code: "NOT_CORRECTABLE", reason: "cashbox_deleted", deadline: null, window_days: 30, root_history_id: null, transfer },
      "Tuzatib bo'lmaydiKuryer kassasi o'chirilgan.",
    ],
    [
      "COURIER_MOVED (ega qarori)",
      { allowed: false, code: "COURIER_MOVED", deadline: DEADLINE, window_days: 30, root_history_id: "4512", transfer },
      "Tuzatib bo'lmaydi — kuryer boshqa filialga o'tgan.",
    ],
  ];
  it.each(locks)("qulf %s: neytral izoh, faqat «Yopish»", (code, correctable, text) => {
    withDetail(correctable);
    open();
    const footer = footerOf(detail());
    const note = within(footer).getByRole("note");
    expect(note.textContent?.replace(/\s+/g, " ")).toBe(text);
    expect(note).toHaveClass("bg-sunken", "ring-border");
    expect(note.querySelector("svg")).toHaveClass("lucide-lock");
    expect(buttonNames(footer)).toEqual(["Yopish"]);
    expect(within(footer).getByRole("button", { name: "Yopish" })).not.toHaveClass("max-md:hidden");
    expect(footer).not.toHaveTextContent("Qaytarish yoki tahrirlash mumkin");
    const link = within(footer).queryByRole("link", { name: "Muddatni o'zgartirish" });
    if (code === "WINDOW_EXPIRED") expect(link).toHaveAttribute("href", "/ops?tab=shift-settings");
    else expect(link).toBeNull();
  });

  it("«Muddatni o'zgartirish» — sozlamalarga, oyna yopiladi", async () => {
    withDetail(locks[0][1]);
    const { user, onClosed } = open();
    await user.click(within(footerOf(detail())).getByRole("link", { name: "Muddatni o'zgartirish" }));
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  const plain: Array<[string, unknown]> = [
    ["ALREADY_CORRECTED", { allowed: false, code: "ALREADY_CORRECTED", deadline: DEADLINE, window_days: 30, root_history_id: "4512" }],
    ["correctable: null", null],
    ["correctable yo'q", undefined],
  ];
  it.each(plain)("%s — faqat «Yopish», izoh yo'q", (_label, correctable) => {
    withDetail(correctable);
    open();
    const footer = footerOf(detail());
    expect(buttonNames(footer)).toEqual(["Yopish"]);
    expect(within(footer).queryByRole("note")).toBeNull();
    expect(footer).not.toHaveTextContent("mumkin");
  });

  it("admin: `correctable` tasodifan kelsa ham — tugma ham, izoh ham yo'q", () => {
    withDetail(allowed);
    open("admin");
    const footer = footerOf(detail());
    expect(buttonNames(footer)).toEqual(["Yopish"]);
    expect(footer).not.toHaveTextContent("Qaytarish");
  });

  it("tafsilot yuklanayotganda — faqat «Yopish»", () => {
    state.loading = true;
    open();
    expect(buttonNames(footerOf(detail()))).toEqual(["Yopish"]);
  });
});

describe("FinanceHistoryDetailPopup — tuzatish oqimi", () => {
  it("«Qaytarish» → tafsilot o'rnida forma; «Bekor qilish» — tafsilotga qaytadi; «Summani tahrirlash» → forma", async () => {
    withDetail(allowed);
    const { user, onClosed } = open();
    await user.click(within(footerOf(detail())).getByRole("button", { name: "Qaytarish" }));
    const form = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    expect(screen.queryByRole("dialog", { name: "Kirim operatsiyasi" })).not.toBeInTheDocument();
    expect(form).toHaveTextContent("#4512 · Kuryer to'lovi · 06.10.2026, 14:32");
    await user.click(within(form).getByRole("button", { name: "Bekor qilish" }));
    expect(await screen.findByRole("dialog", { name: "Kirim operatsiyasi" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "To'lovni qaytarish" })).not.toBeInTheDocument();
    expect(onClosed).not.toHaveBeenCalled();

    await user.click(within(footerOf(detail())).getByRole("button", { name: "Summani tahrirlash" }));
    const edit = await screen.findByRole("dialog", { name: "Summani tahrirlash" });
    expect(edit).toHaveTextContent("#4512 · Kuryer to'lovi · Jasur Tursunov · 06.10.2026, 14:32");
    expect(screen.queryByRole("dialog", { name: "Kirim operatsiyasi" })).not.toBeInTheDocument();
  });

  it("muvaffaqiyat: xabar, hamma oyna yopiladi (`onClose`)", async () => {
    withDetail(allowed);
    state.post.mockResolvedValueOnce({ data: { data: { correction: { id: "12", action: "reverse" }, idempotent: false } } });
    const { user, onClosed } = open();
    await user.click(within(footerOf(detail())).getByRole("button", { name: "Qaytarish" }));
    const form = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    await user.type(within(form).getByRole("textbox", { name: /^Sabab/ }), "Boshqa kuryer tanlab yuborilgan");
    await user.click(within(form).getByRole("button", { name: "Davom etish" }));
    const confirm = await screen.findByRole("alertdialog", { name: "To'lovni qaytarishni tasdiqlang" });
    await user.click(within(confirm).getByRole("button", { name: "Qaytarish" }));
    expect(await screen.findByText("To'lov qaytarildi")).toBeInTheDocument();
    expect(onClosed).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryAllByRole("dialog")).toHaveLength(0));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(state.post).toHaveBeenCalledWith(
      "finance/history/4512/reverse",
      { reason: "Boshqa kuryer tanlab yuborilgan" },
      expect.objectContaining({ headers: { "Idempotency-Key": expect.any(String) }, silentNetworkError: true }),
    );
  });

  it("ALREADY_CORRECTED: «Orqaga» butun oqimni yopadi (forma ham, tafsilot ham)", async () => {
    withDetail(allowed);
    state.post.mockRejectedValueOnce(http(409, { code: "ALREADY_CORRECTED" }));
    const { user, onClosed } = open();
    await user.click(within(footerOf(detail())).getByRole("button", { name: "Qaytarish" }));
    const form = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    await user.type(within(form).getByRole("textbox", { name: /^Sabab/ }), "Boshqa kuryer tanlab yuborilgan");
    await user.click(within(form).getByRole("button", { name: "Davom etish" }));
    const confirm = await screen.findByRole("alertdialog", { name: "To'lovni qaytarishni tasdiqlang" });
    await user.click(within(confirm).getByRole("button", { name: "Qaytarish" }));
    await within(confirm).findByText("To'lov allaqachon tuzatilgan. Ro'yxat yangilandi.");
    await user.click(within(confirm).getByRole("button", { name: "Orqaga" }));
    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryAllByRole("dialog")).toHaveLength(0));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("SHIFT_REQUIRED: «Smenani ochish» — smena oynasi tasdiq ustida; ochilgach tasdiqqa qaytadi", async () => {
    withDetail(allowed);
    state.post.mockRejectedValueOnce(http(400, { code: "SHIFT_REQUIRED" }));
    state.openShift.mockResolvedValueOnce({});
    const { user } = open();
    await user.click(within(footerOf(detail())).getByRole("button", { name: "Qaytarish" }));
    const form = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    await user.type(within(form).getByRole("textbox", { name: /^Sabab/ }), "Boshqa kuryer tanlab yuborilgan");
    await user.click(within(form).getByRole("button", { name: "Davom etish" }));
    const confirm = await screen.findByRole("alertdialog", { name: "To'lovni qaytarishni tasdiqlang" });
    await user.click(within(confirm).getByRole("button", { name: "Qaytarish" }));
    const alert = await within(confirm).findByRole("alert");
    await user.click(within(alert).getByRole("button", { name: "Smenani ochish" }));
    const shift = await screen.findByRole("dialog", { name: "Smenani ochish" });
    await user.click(within(shift).getByRole("button", { name: "Smenani ochish" }));
    await waitFor(() => expect(state.openShift).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Smenani ochish" })).not.toBeInTheDocument());
    expect(screen.getByRole("alertdialog", { name: "To'lovni qaytarishni tasdiqlang" })).toBeInTheDocument();
    // Smena ochildi — eski «Smena ochilmagan» qutisi va uning «Smenani ochish» havolasi qolmaydi (xabar bilan zid
    // bo'lmasin); fokus «Orqaga» da, tasdiq tugmasi faol.
    expect(await screen.findByText("Smena ochildi")).toBeInTheDocument();
    expect(within(confirm).queryByRole("alert")).not.toBeInTheDocument();
    expect(confirm).not.toHaveTextContent("Smena ochilmagan");
    expect(within(confirm).queryByRole("button", { name: "Smenani ochish" })).not.toBeInTheDocument();
    await waitFor(() => expect(within(confirm).getByRole("button", { name: "Orqaga" })).toHaveFocus());
    expect(within(confirm).getByRole("button", { name: "Qaytarish" })).toBeEnabled();

    // Qayta bosish — o'sha kalit bilan; yangi xato yana ko'rinadi (eski `dismiss` unga tegmaydi).
    state.post.mockRejectedValueOnce(http(409, { code: "CARD_ARCHIVED" }));
    await user.click(within(confirm).getByRole("button", { name: "Qaytarish" }));
    expect(await within(confirm).findByRole("alert")).toHaveTextContent("Karta arxivda");
    const keys = state.post.mock.calls.map(([, , config]) => (config as { headers: Record<string, string> }).headers["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it("COURIER_MOVED (POST): tafsilot qayta o'qiladi — «Orqaga» → «Bekor qilish» dan keyin qulf izohi va faqat «Yopish»", async () => {
    withDetail(allowed);
    // Tafsilotdagi `allowed: true` eskirgan (kuryer keyin o'tgan) — backend endi `COURIER_MOVED` beradi.
    state.post.mockImplementationOnce(async () => {
      withDetail({ allowed: false, code: "COURIER_MOVED", deadline: DEADLINE, window_days: 30, root_history_id: "4512", transfer });
      throw http(409, { code: "COURIER_MOVED" });
    });
    const { user } = open();
    await user.click(within(footerOf(detail())).getByRole("button", { name: "Qaytarish" }));
    const form = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    await user.type(within(form).getByRole("textbox", { name: /^Sabab/ }), "Boshqa kuryer tanlab yuborilgan");
    await user.click(within(form).getByRole("button", { name: "Davom etish" }));
    const confirm = await screen.findByRole("alertdialog", { name: "To'lovni qaytarishni tasdiqlang" });
    await user.click(within(confirm).getByRole("button", { name: "Qaytarish" }));
    expect(await within(confirm).findByRole("alert")).toHaveTextContent("Tuzatib bo'lmaydi — kuryer boshqa filialga o'tgan.");
    await user.click(within(confirm).getByRole("button", { name: "Orqaga" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await user.click(within(screen.getByRole("dialog", { name: "To'lovni qaytarish" })).getByRole("button", { name: "Bekor qilish" }));

    const footer = footerOf(await screen.findByRole("dialog", { name: "Kirim operatsiyasi" }));
    await waitFor(() =>
      expect(within(footer).getByRole("note")).toHaveTextContent("Tuzatib bo'lmaydi — kuryer boshqa filialga o'tgan."),
    );
    expect(buttonNames(footer)).toEqual(["Yopish"]);
    expect(footer).not.toHaveTextContent("Qaytarish yoki tahrirlash mumkin");
  });
});

describe("FinanceHistoryDetailPopup — fokus oqim tugagach oynani ochgan elementga qaytadi", () => {
  const OpenerHarness = ({ onClosed }: { onClosed: () => void }) => {
    const [current, setCurrent] = useState<PaymentRow | null>(null);
    return (
      <>
        <button type="button" onClick={() => setCurrent(row)}>
          Yozuvni ochish
        </button>
        <FinanceHistoryDetailPopup
          row={current}
          onClose={() => {
            onClosed();
            setCurrent(null);
          }}
        />
      </>
    );
  };

  const openFromRow = async () => {
    const onClosed = vi.fn();
    renderWithProviders(<OpenerHarness onClosed={onClosed} />, {
      preloadedState: { role: { id: "1", role: "superadmin", region: null, name: "superadmin" } } as never,
    });
    const user = userEvent.setup();
    const opener = screen.getByRole("button", { name: "Yozuvni ochish" });
    await user.click(opener);
    await screen.findByRole("dialog", { name: "Kirim operatsiyasi" });
    return { user, opener, onClosed };
  };

  const startReverse = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(footerOf(detail())).getByRole("button", { name: "Qaytarish" }));
    const form = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    await user.type(within(form).getByRole("textbox", { name: /^Sabab/ }), "Boshqa kuryer tanlab yuborilgan");
    await user.click(within(form).getByRole("button", { name: "Davom etish" }));
    return screen.findByRole("alertdialog", { name: "To'lovni qaytarishni tasdiqlang" });
  };

  it("muvaffaqiyat", async () => {
    withDetail(allowed);
    state.post.mockResolvedValueOnce({ data: { data: { correction: { id: "12", action: "reverse" }, idempotent: false } } });
    const { user, opener, onClosed } = await openFromRow();
    const confirm = await startReverse(user);
    await user.click(within(confirm).getByRole("button", { name: "Qaytarish" }));
    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryAllByRole("dialog")).toHaveLength(0));
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("ALREADY_CORRECTED → «Orqaga»", async () => {
    withDetail(allowed);
    state.post.mockRejectedValueOnce(http(409, { code: "ALREADY_CORRECTED" }));
    const { user, opener } = await openFromRow();
    const confirm = await startReverse(user);
    await user.click(within(confirm).getByRole("button", { name: "Qaytarish" }));
    await within(confirm).findByText("To'lov allaqachon tuzatilgan. Ro'yxat yangilandi.");
    await user.click(within(confirm).getByRole("button", { name: "Orqaga" }));
    await waitFor(() => expect(screen.queryAllByRole("dialog")).toHaveLength(0));
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("«Qaytarish» → «Bekor qilish» → «Yopish»", async () => {
    withDetail(allowed);
    const { user, opener } = await openFromRow();
    await user.click(within(footerOf(detail())).getByRole("button", { name: "Qaytarish" }));
    const form = await screen.findByRole("dialog", { name: "To'lovni qaytarish" });
    await user.click(within(form).getByRole("button", { name: "Bekor qilish" }));
    await user.click(within(footerOf(await screen.findByRole("dialog", { name: "Kirim operatsiyasi" }))).getByRole("button", { name: "Yopish" }));
    await waitFor(() => expect(screen.queryAllByRole("dialog")).toHaveLength(0));
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
