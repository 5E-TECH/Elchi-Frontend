import { describe, expect, it } from "vitest";
import { orderStatusCountsQueryKey, parseOrderStatusCounts, toStatusCountsParams } from "./orderStatusCounts";

/** GaBIPi3Z — `GET /orders/status-counts` javobi va parametrlari (FRONTEND_CHANGELOG 2026-10-26). */
describe("parseOrderStatusCounts", () => {
  const data = {
    all: 71,
    new: 12,
    received: 8,
    on_the_road: 6,
    waiting: 5,
    sold: 21,
    paid: 4,
    cancelled: 7,
    returned_to_market: 3,
    new_incoming: 12,
    by_status: { waiting_customer: 1, returned_to_market: 2 },
    search_truncated: false,
  };

  it("`successRes` konverti → 9 tab soni (jumladan «Marketga topshirildi») + `new_incoming`", () => {
    expect(parseOrderStatusCounts({ statusCode: 200, data })).toEqual({
      all: 71,
      new: 12,
      received: 8,
      on_the_road: 6,
      waiting: 5,
      sold: 21,
      paid: 4,
      cancelled: 7,
      returned_to_market: 3,
      new_incoming: 12,
      // `by_status` da `created` yo'q (GROUP BY qatori yo'q) — 0.
      created: 0,
      // BE #936 dan oldingi javob — kalit yo'q, «Omborga qaytdi» tabi yashirin.
      returned_to_warehouse: null,
    });
  });

  it("ega 2026-12-16 (BE #936): «Omborga qaytdi» soni — `by_status.returned_to_warehouse`", () => {
    expect(
      parseOrderStatusCounts({ data: { ...data, by_status: { returned_to_warehouse: 5 } } })?.returned_to_warehouse,
    ).toBe(5);
    expect(
      parseOrderStatusCounts({ data: { ...data, by_status: { returned_to_warehouse: "0" } } })?.returned_to_warehouse,
    ).toBe(0);
    expect(parseOrderStatusCounts({ data: { ...data, by_status: undefined } })?.returned_to_warehouse).toBeNull();
    // Yuqori darajadagi son (doim keladi, 0 ham) — ustun; `by_status` da 0 li kalit kelmaydi.
    expect(parseOrderStatusCounts({ data: { ...data, returned_to_warehouse: 3 } })?.returned_to_warehouse).toBe(3);
    expect(
      parseOrderStatusCounts({ data: { ...data, returned_to_warehouse: 0, by_status: { returned_to_market: 2 } } })
        ?.returned_to_warehouse,
    ).toBe(0);
  });

  it("ega 2026-12-09: «Tasdiqlanmagan» soni — `by_status.created`; `by_status` yo'q (eski javob) — `null`", () => {
    expect(
      parseOrderStatusCounts({ data: { ...data, by_status: { created: 4, new: 12 } } })?.created,
    ).toBe(4);
    expect(parseOrderStatusCounts({ data: { ...data, by_status: { created: "2" } } })?.created).toBe(2);
    expect(parseOrderStatusCounts({ data: { ...data, by_status: undefined } })?.created).toBeNull();
  });

  it("`returned_to_market` yo'q (eski backend) — `null` (xom `by_status` olinmaydi: ro'yxat bilan mos emas); javob `null` bo'lmaydi", () => {
    const legacy: Record<string, unknown> = { ...data };
    delete legacy.returned_to_market;
    expect(
      parseOrderStatusCounts({ data: { ...legacy, by_status: { returned_to_market: "9" } } })?.returned_to_market,
    ).toBeNull();
    expect(parseOrderStatusCounts({ data: { ...legacy, by_status: undefined } })).toMatchObject({
      returned_to_market: null,
      sold: 21,
    });
    expect(parseOrderStatusCounts({ data: { ...data, returned_to_market: "4" } })?.returned_to_market).toBe(4);
    // Majburiy kalit buzilsa — avvalgidek butun javob `null`.
    expect(parseOrderStatusCounts({ data: { ...data, sold: "x" } })).toBeNull();
    // `closed` endi tab emas — javobda bo'lsa ham o'qilmaydi.
    expect(parseOrderStatusCounts({ data: { ...data, closed: 5 } })).not.toHaveProperty("closed");
  });

  it("`new_incoming: null` (operator, kuryer, logist) — `null`, tab sonlari qoladi", () => {
    const parsed = parseOrderStatusCounts({ data: { ...data, new_incoming: null } });
    expect(parsed?.new_incoming).toBeNull();
    expect(parsed?.all).toBe(71);
  });

  it("satr ko'rinishidagi son ham qabul qilinadi; 0 — 0", () => {
    expect(parseOrderStatusCounts({ data: { ...data, all: "1248", new: 0 } })).toMatchObject({ all: 1248, new: 0 });
  });

  it.each([
    ["konvertsiz", data],
    ["bo'sh", null],
    ["massiv", { data: [] }],
    ["tab soni yo'q", { data: { ...data, sold: undefined } }],
    ["manfiy son", { data: { ...data, paid: -1 } }],
    ["son emas", { data: { ...data, waiting: "ko'p" } }],
  ])("shakl boshqacha (%s) — `null` (tablar sonsiz)", (_label, body) => {
    expect(parseOrderStatusCounts(body)).toBeNull();
  });
});

describe("toStatusCountsParams / kalit", () => {
  it("holat, sahifa, saralash olib tashlanadi — filtrlar qoladi", () => {
    expect(
      toStatusCountsParams({
        page: 3,
        limit: 25,
        status: ["cancelled", "cancelled (sent)"],
        sort_by: "created_at",
        sort_dir: "desc",
        market_id: "37",
        region_id: "5",
        start_day: "2026-10-01",
        end_day: "2026-10-26",
        search: "Ali",
        where_deliver: "address",
      }),
    ).toEqual({
      market_id: "37",
      region_id: "5",
      start_day: "2026-10-01",
      end_day: "2026-10-26",
      search: "Ali",
      where_deliver: "address",
    });
  });

  it("tab yoki sahifa almashsa kalit o'zgarmaydi; filtrsiz kalit — badge bilan umumiy `{}`", () => {
    expect(orderStatusCountsQueryKey({ page: 1, limit: 10, status: ["new"] })).toEqual(["orders", "status-counts", {}]);
    expect(orderStatusCountsQueryKey({ page: 2, limit: 50 })).toEqual(orderStatusCountsQueryKey({}));
  });
});
