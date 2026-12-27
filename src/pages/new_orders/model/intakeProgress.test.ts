import { describe, expect, it } from "vitest";
import { extractIntakeProgress, intakeProgressForMarket, liveMarketProgress } from "./intakeProgress";
import { intakeHistoryRows, sumTodayMarkets, withIntakeProgress, type TodayMarketRow } from "./todayMarkets";

/** wTu14ux7 — «Qabul va yaratish» kunlik hisobi: javobni o'qish, ro'yxat bilan birlashtirish, sarlavha soni. */
const BODY = {
  statusCode: 200,
  data: {
    business_day: "2026-12-01",
    totals: { total: 12, received: 8, waiting: 4 },
    markets: [
      { market_id: "37", total: 10, received: 6, waiting: 4, market: { id: "37", name: " TEST market ", phone_number: "+998901112233" } },
      { market_id: 16, total: 2, received: 2, waiting: 0, received_amount: "450000", market: null },
    ],
  },
};

const row = (id: string, orders: number, amount = 0): TodayMarketRow => ({
  market_id: id,
  name: `M${id}`,
  phone_number: "",
  orders_count: orders,
  total_price_sum: amount,
});

describe("extractIntakeProgress", () => {
  it("⭐ `{ data }` o'ramidan: kun, jami, market qatorlari (nom kesiladi, profilsiz — «—»)", () => {
    expect(extractIntakeProgress(BODY)).toEqual({
      businessDay: "2026-12-01",
      totals: { total: 12, received: 8, waiting: 4 },
      markets: [
        { market_id: "37", total: 10, received: 6, waiting: 4, name: "TEST market", phone_number: "+998901112233", received_amount: 0 },
        { market_id: "16", total: 2, received: 2, waiting: 0, name: "—", phone_number: "", received_amount: 450000 },
      ],
    });
    // O'ramsiz ham.
    expect(extractIntakeProgress(BODY.data)?.totals.received).toBe(8);
  });

  it("total — har doim received + waiting (zid son ko'rsatilmaydi)", () => {
    const res = extractIntakeProgress({ data: { totals: { total: 99, received: "3", waiting: 2 }, markets: [] } });
    expect(res?.totals).toEqual({ total: 5, received: 3, waiting: 2 });
  });

  it("tanilmagan javob — null (sahifa hisobsiz)", () => {
    for (const body of [undefined, null, [], { data: [] }, { data: { message: "x" } }, { totals: { received: -1, waiting: 2 } }]) {
      expect(extractIntakeProgress(body)).toBeNull();
    }
  });

  it("yaroqsiz market qatorlari tashlanadi", () => {
    const res = extractIntakeProgress({
      data: {
        totals: { received: 1, waiting: 0 },
        markets: [{ market_id: "", received: 1, waiting: 0 }, { market_id: "5", received: "x", waiting: 0 }, "x"],
      },
    });
    expect(res?.markets).toEqual([]);
  });
});

describe("intakeProgressForMarket / liveMarketProgress", () => {
  const progress = extractIntakeProgress(BODY);

  it("market qatori; yo'q bo'lsa 0/0; hisob noma'lum — null", () => {
    expect(intakeProgressForMarket(progress, 37)).toEqual({ total: 10, received: 6, waiting: 4 });
    expect(intakeProgressForMarket(progress, "999")).toEqual({ total: 0, received: 0, waiting: 0 });
    expect(intakeProgressForMarket(null, "37")).toBeNull();
  });

  it("⭐ sahifada kamaygan kutayotganlar qabul qilinganga qo'shiladi, yangi buyurtma jamini oshiradi", () => {
    const counts = { total: 10, received: 6, waiting: 4 };
    expect(liveMarketProgress(counts, 4)).toEqual({ total: 10, received: 6, waiting: 4 });
    expect(liveMarketProgress(counts, 1)).toEqual({ total: 10, received: 9, waiting: 1 });
    expect(liveMarketProgress(counts, 6)).toEqual({ total: 12, received: 6, waiting: 6 });
    expect(liveMarketProgress(null, 3)).toBeNull();
  });
});

describe("withIntakeProgress / sumTodayMarkets", () => {
  const progress = extractIntakeProgress(BODY);

  it("⭐ qatorlarga received_count; bugun hammasi qabul qilingan market qo'shiladi (0 ta, summa 0)", () => {
    const rows = withIntakeProgress([row("37", 4, 500), row("5", 1, 100)], progress);
    expect(rows).toEqual([
      { ...row("37", 4, 500), received_count: 6 },
      { ...row("5", 1, 100), received_count: 0 },
      { market_id: "16", name: "—", phone_number: "", orders_count: 0, total_price_sum: 0, received_count: 2 },
    ]);
    expect(sumTodayMarkets(rows)).toEqual({ markets: 3, orders: 5, amount: 600, received: 8 });
  });

  it("hisob yo'q — qatorlar o'zgarishsiz, xulosada received yo'q", () => {
    const rows = withIntakeProgress([row("37", 4, 500)], null);
    expect(rows).toEqual([row("37", 4, 500)]);
    expect(sumTodayMarkets(rows)).toEqual({ markets: 1, orders: 4, amount: 500 });
  });
});

describe("intakeHistoryRows (rW9GHdyU)", () => {
  it("⭐ faqat qabul qilingani bor marketlar: son va summa — qabul qilinganlarniki", () => {
    const progress = extractIntakeProgress({
      data: {
        totals: { received: 5, waiting: 9 },
        markets: [
          { market_id: "1", received: 5, waiting: 2, received_amount: 700000, market: { name: "A" } },
          { market_id: "2", received: 0, waiting: 7, received_amount: 0, market: { name: "B" } },
        ],
      },
    });
    const rows = intakeHistoryRows(progress);
    expect(rows).toEqual([{ market_id: "1", name: "A", phone_number: "", orders_count: 5, total_price_sum: 700000 }]);
    expect(sumTodayMarkets(rows)).toEqual({ markets: 1, orders: 5, amount: 700000 });
    expect(intakeHistoryRows(null)).toEqual([]);
  });
});
