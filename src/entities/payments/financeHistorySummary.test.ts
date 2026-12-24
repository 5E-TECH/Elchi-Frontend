import { describe, expect, it } from "vitest";
import { normalizeHistorySummary } from "./financeHistorySummary";

const period = (from: string, income: unknown, expense: unknown) => ({ from, to: "2026-12-24", income, expense });
const response = (overrides: Record<string, unknown> = {}) => ({
  statusCode: 200,
  message: "Finance history summary",
  data: {
    timezone: "Asia/Tashkent",
    periods: {
      today: period("2026-12-24", 6_970_000, 2_400_000),
      week: period("2026-12-21", 7_970_000, 2_400_000),
      month: period("2026-12-01", 7_970_000, 2_900_000),
    },
    month_sources: {
      income: [
        { source_type: "courier_payment", amount: 6_970_000 },
        { source_type: "manual_income", amount: 1_000_000 },
      ],
      expense: [{ source_type: "market_payment", amount: 2_900_000 }],
    },
    ...overrides,
  },
});

describe("normalizeHistorySummary — GET /finance/history/summary", () => {
  it("davrlar va manbalar serverdagidek o'tadi (tartibi ham)", () => {
    expect(normalizeHistorySummary(response())).toEqual({
      periods: {
        today: { from: "2026-12-24", to: "2026-12-24", income: 6_970_000, expense: 2_400_000 },
        week: { from: "2026-12-21", to: "2026-12-24", income: 7_970_000, expense: 2_400_000 },
        month: { from: "2026-12-01", to: "2026-12-24", income: 7_970_000, expense: 2_900_000 },
      },
      monthSources: {
        income: [
          { sourceType: "courier_payment", amount: 6_970_000 },
          { sourceType: "manual_income", amount: 1_000_000 },
        ],
        expense: [{ sourceType: "market_payment", amount: 2_900_000 }],
      },
    });
  });

  it("operatsiyasiz kassa — haqiqiy nol, `null` emas", () => {
    const summary = normalizeHistorySummary(
      response({
        periods: {
          today: period("2026-12-24", 0, 0),
          week: period("2026-12-21", 0, 0),
          month: period("2026-12-01", 0, 0),
        },
        month_sources: { income: [], expense: [] },
      }),
    );
    expect(summary?.periods.today).toEqual({ from: "2026-12-24", to: "2026-12-24", income: 0, expense: 0 });
    expect(summary?.monthSources).toEqual({ income: [], expense: [] });
  });

  it.each([
    ["javob yo'q", undefined],
    ["bo'sh ob'ekt", { data: {} }],
    ["ro'yxat (eski backend yoki kutilmagan javob)", { data: [] }],
    ["davr yetishmaydi", response({ periods: { today: period("2026-12-24", 1, 1), week: period("2026-12-21", 1, 1) } })],
    [
      "summa buzuq",
      response({
        periods: {
          today: period("2026-12-24", "abc", 0),
          week: period("2026-12-21", 0, 0),
          month: period("2026-12-01", 0, 0),
        },
      }),
    ],
    [
      "summa yo'q",
      response({
        periods: {
          today: period("2026-12-24", null, 0),
          week: period("2026-12-21", 0, 0),
          month: period("2026-12-01", 0, 0),
        },
      }),
    ],
    ["manbalar yo'q", response({ month_sources: { income: [] } })],
    ["manba summasi buzuq", response({ month_sources: { income: [{ source_type: "salary" }], expense: [] } })],
  ])("%s — `null` (yolg'on nol chizilmaydi)", (_label, value) => {
    expect(normalizeHistorySummary(value)).toBeNull();
  });
});
