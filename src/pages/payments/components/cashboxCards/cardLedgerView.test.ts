import i18n from "i18next";
import uz from "../../../../locales/uz/payments.json";
import uzUi from "../../../../locales/uz/ui.json";
import type { CashboxCardLedgerRow } from "../../../../entities/payments/cashboxCards";
import { cardLedgerDayLabel, cardLedgerRowView, groupCardLedgerByDay, shortPersonName } from "./cardLedgerView";

/**
 * Karta ko'chirmasi qatori (maket v3, ega 2026-12-19): sarlavha — kimga / nima, ostida tur, kun guruhlari va
 * kun sarlavhasi. Matnlar — haqiqiy uz tarjimasi.
 */

const t18 = i18n.createInstance();
void t18.init({
  lng: "uz",
  resources: { uz: { payments: uz, ui: uzUi } },
  defaultNS: "payments",
  interpolation: { escapeValue: false },
  initAsync: false,
});
const t = (key: string, options?: Record<string, unknown>) => t18.t(key, options) as string;

const row = (patch: Partial<CashboxCardLedgerRow>): CashboxCardLedgerRow => ({
  key: `history:${patch.id ?? "1"}`,
  source: "history",
  id: "1",
  kind: "expense",
  created_at: "2026-12-19T08:01:00.000Z",
  amount: 1000,
  delta: -1000,
  balance_after: 0,
  comment: null,
  counterparty_card_id: null,
  source_type: null,
  payment_method: "click",
  source_id: null,
  expense_category_name: null,
  reverses_history_id: null,
  created_by: null,
  created_by_user: null,
  source_user: null,
  source_branch: null,
  day_key: "2026-12-19",
  ...patch,
});

const viewer = { role: "superadmin", cashboxType: "main", cardNames: new Map([["1", "Asosiy karta"]]) };

describe("cardLedgerRowView", () => {
  it("market / courier / branch: the counterparty is the title, the source label goes under it", () => {
    expect(
      cardLedgerRowView(
        row({
          source_type: "market_payment",
          source_user: { id: "501", name: "Elchi_Netline" },
          created_by_user: { id: "77", name: "Bekzod Ismatov" },
        }),
        t,
        viewer,
      ),
    ).toEqual({
      icon: "market",
      title: "Elchi_Netline",
      typeLabel: "Market to'lovi",
      typeLabelShort: "Market to'lovi",
      actor: "Bekzod Ismatov",
      comment: null,
    });

    expect(
      cardLedgerRowView(row({ kind: "income", source_type: "courier_payment", source_user: { id: "7", name: "Rustam" } }), t, viewer),
    ).toMatchObject({ icon: "courier", title: "Rustam", typeLabel: "Kuryer to'lovi" });
    // Filial kassasi kartasida — «Kuryerdan filialga o'tkazma».
    expect(
      cardLedgerRowView(row({ source_type: "courier_payment", source_user: { id: "7", name: "Rustam" } }), t, {
        ...viewer,
        cashboxType: "branch",
      }).typeLabel,
    ).toBe("Kuryerdan filialga o'tkazma");

    expect(
      cardLedgerRowView(row({ kind: "income", source_type: "branch_to_main", source_branch: { id: "13", name: "Qiziltepa filiali" } }), t, viewer),
    ).toMatchObject({
      icon: "branch",
      title: "Qiziltepa filiali",
      typeLabel: "Filialdan bosh ofisga o'tkazma",
      // Telefon qatori (maket v3) — qisqa.
      typeLabelShort: "Filialdan o'tkazma",
    });
    expect(
      cardLedgerRowView(
        row({ source_type: "branch_to_main", payment_method: "click_to_market", source_branch: { id: "13", name: "Qiziltepa" } }),
        t,
        viewer,
      ).typeLabel,
    ).toBe("Filialdan marketga o'tkazma");
    expect(
      cardLedgerRowView(
        row({ source_type: "branch_to_main", payment_method: "click_to_market", source_branch: { id: "13", name: "Qiziltepa" } }),
        t,
        viewer,
      ).typeLabelShort,
    ).toBe("Filialdan marketga o'tkazma");
  });

  it("manual expense: the category is the title, the comment stays separate; without a category the label is the title", () => {
    expect(
      cardLedgerRowView(
        row({ source_type: "manual_expense", expense_category_name: "Qaytarilgan pullar", comment: "viktorya sekrek" }),
        t,
        viewer,
      ),
    ).toEqual({
      icon: "expense",
      title: "Qaytarilgan pullar",
      typeLabel: "Qo'lda chiqim",
      typeLabelShort: "Qo'lda chiqim",
      actor: null,
      comment: "viktorya sekrek",
    });
    // Sarlavha tur bilan bir xil — ostida takrorlanmaydi.
    expect(cardLedgerRowView(row({ source_type: "manual_expense", comment: "Ijara" }), t, viewer)).toMatchObject({
      title: "Qo'lda chiqim",
      typeLabel: null,
      comment: "Ijara",
    });
  });

  it("order-linked sources and reversals", () => {
    expect(cardLedgerRowView(row({ source_type: "sell", source_id: "4512" }), t, viewer)).toMatchObject({
      icon: "order",
      title: "Buyurtma №4512",
      typeLabel: "Sotuv",
    });
    expect(
      cardLedgerRowView(
        row({ source_type: "payment_reversal", reverses_history_id: "4512", source_user: { id: "7", name: "Rustam" } }),
        t,
        viewer,
      ),
    ).toMatchObject({ icon: "reversal", title: "Rustam", typeLabel: "To'lovni qaytarish · #4512" });
    // Nomi kelmagan qaytarish — sarlavha tur, ostida yozuv raqami.
    expect(cardLedgerRowView(row({ source_type: "payment_reversal", reverses_history_id: "9" }), t, viewer)).toMatchObject({
      title: "To'lovni qaytarish",
      typeLabel: "#9",
    });
  });

  it("salary: the employee is the title, «Maosh» goes under it; without a name only «Maosh»", () => {
    // Backend 2026-12-19: maosh qatori `source_party: user` — gateway xodim ismini `source_user` ga qo'yadi.
    expect(
      cardLedgerRowView(
        row({ source_type: "salary", source_id: "9", source_user: { id: "9", name: "TEST Claude registrator" } }),
        t,
        viewer,
      ),
    ).toMatchObject({ icon: "expense", title: "TEST Claude registrator", typeLabel: "Maosh" });
    // `source_id` — xodim id si, buyurtma emas: «Buyurtma №9» chiqmaydi.
    expect(cardLedgerRowView(row({ source_type: "salary", source_id: "9" }), t, viewer)).toMatchObject({
      title: "Maosh",
      typeLabel: null,
    });
  });

  it("history row without a source type falls back to the kind label", () => {
    expect(cardLedgerRowView(row({ kind: "income", source_type: null }), t, viewer)).toMatchObject({
      icon: "expense",
      title: "Kirim",
      typeLabel: null,
    });
  });

  it("movements: the other card or the cash desk is the title", () => {
    const movement = (patch: Partial<CashboxCardLedgerRow>) => row({ source: "movement", source_type: null, ...patch });
    expect(cardLedgerRowView(movement({ kind: "transfer_out", counterparty_card_id: "1" }), t, viewer)).toMatchObject({
      icon: "transfer",
      title: "Asosiy karta kartasiga",
      typeLabel: "O'tkazma (chiqim)",
    });
    expect(cardLedgerRowView(movement({ kind: "transfer_in", counterparty_card_id: "1" }), t, viewer).title).toBe(
      "Asosiy karta kartasidan",
    );
    expect(cardLedgerRowView(movement({ kind: "transfer_in", counterparty_card_id: "99" }), t, viewer)).toMatchObject({
      title: "O'tkazma (kirim)",
      typeLabel: "o'chirilgan karta",
    });
    expect(cardLedgerRowView(movement({ kind: "card_to_cash" }), t, viewer)).toMatchObject({
      icon: "cash",
      title: "Naqd kassaga",
      typeLabel: "Naqdga",
    });
    expect(cardLedgerRowView(movement({ kind: "cash_to_card" }), t, viewer).title).toBe("Naqd kassadan");
    // en: sarlavha va tur bir xil («To cash») — ostida takrorlanmaydi.
    const en = (key: string) => (key === "cashboxCards.ledger.toCash" || key === "cashboxCards.ledger.kind.card_to_cash" ? "To cash" : key);
    expect(cardLedgerRowView(movement({ kind: "card_to_cash" }), en, viewer)).toMatchObject({
      title: "To cash",
      typeLabel: null,
      typeLabelShort: null,
    });
  });
});

describe("groupCardLedgerByDay", () => {
  it("keeps the order, uses backend day totals, falls back to the page sum", () => {
    const days = groupCardLedgerByDay(
      [
        row({ id: "4", day_key: "2026-12-19", delta: -1_600_000 }),
        row({ id: "3", day_key: "2026-12-19", delta: -10_000_000 }),
        row({ id: "2", day_key: "2026-12-17", delta: 20_000_000 }),
        row({ id: "1", day_key: "2026-12-16", delta: -5 }),
      ],
      { "2026-12-19": { total_in: 0, total_out: 17_000_000, net: -17_000_000, count: 5 } },
    );
    expect(days.map((day) => [day.key, day.rows.map((r) => r.id), day.net])).toEqual([
      ["2026-12-19", ["4", "3"], -17_000_000],
      ["2026-12-17", ["2"], 20_000_000],
      ["2026-12-16", ["1"], -5],
    ]);
  });

  it("old backend without `day_key`: the day comes from `created_at`", () => {
    const days = groupCardLedgerByDay([row({ day_key: null, created_at: "2026-12-19T08:01:00+05:00" })], {});
    expect(days).toHaveLength(1);
    expect(days[0].key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("cardLedgerDayLabel", () => {
  const labels = { today: "Bugun", yesterday: "Kecha", monthsOf: uzUi.date.monthsOf };
  it("today, yesterday, this year, another year", () => {
    expect(cardLedgerDayLabel("2026-12-19", "2026-12-19", t, labels)).toBe("Bugun · 19 dekabr");
    expect(cardLedgerDayLabel("2026-12-18", "2026-12-19", t, labels)).toBe("Kecha · 18 dekabr");
    expect(cardLedgerDayLabel("2026-12-17", "2026-12-19", t, labels)).toBe("17 dekabr");
    expect(cardLedgerDayLabel("2025-12-31", "2026-01-01", t, labels)).toBe("Kecha · 31 dekabr 2025");
    expect(cardLedgerDayLabel("", "2026-12-19", t, labels)).toBe("—");
  });
});

describe("shortPersonName", () => {
  it("first name and the initial of the last name", () => {
    expect(shortPersonName("Bekzod Ismatov")).toBe("Bekzod I.");
    expect(shortPersonName("  Umid  ")).toBe("Umid");
    expect(shortPersonName("Saidjon ismatov Akbarovich")).toBe("Saidjon I.");
  });
});
