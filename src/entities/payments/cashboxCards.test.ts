import { setBusinessDaySchedule } from "../../shared/lib/businessDay";
import { cashboxCardLedgerQuery, normalizeCashboxCardLedger } from "./cashboxCards";

/**
 * Karta ko'chirmasi normalizatori (2026-12-19, maket v3): tarix qatorining manba maydonlari, gateway nomlari
 * (`{ id, name }`), ish kuni kaliti va kun jami. Eski backend (kalitlarsiz) javobi ham buzilmaydi.
 */
describe("normalizeCashboxCardLedger", () => {
  it("reads source fields, names, day keys and day totals", () => {
    const ledger = normalizeCashboxCardLedger({
      statusCode: 200,
      data: {
        cashbox_type: "main",
        items: [
          {
            kind: "expense",
            source: "history",
            id: 301,
            created_at: "2026-12-19T08:01:00.000Z",
            amount: "10000000",
            delta: -10_000_000,
            balance_after: 6_324_000,
            comment: "  ",
            source_type: "market_payment",
            payment_method: "click",
            source_id: null,
            source_user_id: "501",
            expense_category_name: null,
            reverses_history_id: null,
            created_by: 77,
            created_by_user: { id: "77", name: "Bekzod Ismatov", phone_number: "+998901112233" },
            source_user: { id: "501", name: "9028 (beepost)" },
            source_branch: null,
            day_key: "2026-12-19",
          },
          {
            kind: "transfer_out",
            source: "movement",
            id: "7",
            created_at: "2026-12-18T10:00:00.000Z",
            amount: 500,
            delta: -500,
            balance_after: 100,
            counterparty_card_id: "9",
            created_by: null,
            day_key: "19.12.2026",
          },
          { kind: "unknown", id: "x" },
        ],
        day_totals: {
          "2026-12-19": { total_in: 0, total_out: 10_000_000, net: -10_000_000, count: 1 },
          "2026-12-18": { net: "-500" },
          bad: { net: 1 },
          "2026-12-17": { net: null },
        },
        summary: { opening_balance: 0, closing_balance: 100, total_in: 0, total_out: 10_000_500, current_balance: 100 },
        pagination: { total: 2 },
      },
    });

    expect(ledger.cashbox_type).toBe("main");
    expect(ledger.total).toBe(2);
    expect(ledger.items).toHaveLength(2);
    const [market, movement] = ledger.items;
    expect(market).toEqual({
      key: "history:301",
      source: "history",
      id: "301",
      kind: "expense",
      created_at: "2026-12-19T08:01:00.000Z",
      amount: 10_000_000,
      delta: -10_000_000,
      balance_after: 6_324_000,
      comment: null,
      counterparty_card_id: null,
      source_type: "market_payment",
      payment_method: "click",
      source_id: null,
      expense_category_name: null,
      reverses_history_id: null,
      created_by: "77",
      // Faqat `{ id, name }` — telefon kabi boshqa maydonlar olinmaydi.
      created_by_user: { id: "77", name: "Bekzod Ismatov" },
      source_user: { id: "501", name: "9028 (beepost)" },
      source_branch: null,
      day_key: "2026-12-19",
    });
    expect(movement).toMatchObject({
      key: "movement:7",
      source: "movement",
      counterparty_card_id: "9",
      source_type: null,
      created_by: null,
      created_by_user: null,
      // `YYYY-MM-DD` emas — e'tiborsiz (guruh `created_at` dan hisoblanadi).
      day_key: null,
    });
    expect(ledger.day_totals).toEqual({
      "2026-12-19": { total_in: 0, total_out: 10_000_000, net: -10_000_000, count: 1 },
      "2026-12-18": { total_in: 0, total_out: 0, net: -500, count: 0 },
    });
  });

  it("old backend without the new keys still works (names null, no day totals)", () => {
    const ledger = normalizeCashboxCardLedger({
      data: {
        items: [{ kind: "income", amount: 1000, created_at: "2026-10-25T10:00:00.000Z" }],
        summary: {},
      },
    });
    expect(ledger.cashbox_type).toBeNull();
    expect(ledger.day_totals).toEqual({});
    expect(ledger.items[0]).toMatchObject({
      key: "row:0",
      source: null,
      delta: 1000,
      created_by_user: null,
      source_user: null,
      source_branch: null,
      day_key: null,
    });
  });

  it("drops a name reference without an id or a name", () => {
    const ledger = normalizeCashboxCardLedger({
      data: {
        items: [
          {
            kind: "income",
            source: "history",
            id: "1",
            amount: 1,
            created_by_user: { id: "77" },
            source_user: { name: "Ism" },
            source_branch: "Qiziltepa",
          },
        ],
      },
    });
    expect(ledger.items[0]).toMatchObject({ created_by_user: null, source_user: null, source_branch: null });
  });
});

describe("cashboxCardLedgerQuery — davr chegaralari ish kuni bo'yicha", () => {
  afterEach(() => setBusinessDaySchedule([]));

  it("default 00:00: Tashkent midnight to the end of the last day", () => {
    expect(cashboxCardLedgerQuery({ from: "2026-12-01", to: "2026-12-19" })).toEqual({
      from_date: "2026-11-30T19:00:00.000Z",
      to_date: "2026-12-19T18:59:59.999Z",
    });
  });

  it("«Kun almashish vaqti» 03:00: from the 03:00 start of the first day to 02:59:59.999 after the last day", () => {
    setBusinessDaySchedule([{ from: "2026-01-01", time: "03:00" }]);
    // 1-dekabr 01:30 dagi to'lov 30-noyabr ish kuniga tegishli — dekabr ko'chirmasiga kirmaydi; 20-dekabr 01:00 dagisi
    // esa 19-dekabr ish kuniga — kiradi (guruh `day_key` bilan bir xil qoida).
    expect(cashboxCardLedgerQuery({ from: "2026-12-01", to: "2026-12-19" })).toEqual({
      from_date: "2026-11-30T22:00:00.000Z",
      to_date: "2026-12-19T21:59:59.999Z",
    });
  });

  it("no period / invalid key — no bound", () => {
    expect(cashboxCardLedgerQuery({ from: "", to: "" })).toEqual({});
    expect(cashboxCardLedgerQuery({ from: "19.12.2026", to: "x" })).toEqual({});
  });
});
