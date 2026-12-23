import { getThisMonthRange, getThisWeekRange, getTodayRange } from "../../../shared/lib/dateRange";
import {
  buildOrderListParams,
  countPanelFilters,
  EMPTY_ORDER_FILTERS,
  FILTER_STATUSES,
  getOrderFilterScope,
  matchOrderStatusTab,
  matchQuickPeriod,
  normalizeFilterStatuses,
  parseCancelStage,
  parseStatusValues,
  readOrdersTotal,
  type OrderFilterValues,
} from "./orderFilterModel";

const filled: OrderFilterValues = {
  marketId: "m1",
  branchId: "b1",
  regionId: "r1",
  districtId: "d1",
  courierId: "c1",
  deliveryType: "address",
  statuses: ["waiting", "sold"],
  dateFrom: "2026-10-01",
  dateTo: "2026-10-08",
};

describe("orderFilterModel", () => {
  it("parses the URL status list and drops unknown values and duplicates", () => {
    expect(parseStatusValues("waiting, sold,bogus,waiting")).toEqual(["waiting", "sold"]);
    expect(parseStatusValues("cancelled,cancelled (sent)")).toEqual(["cancelled", "cancelled (sent)"]);
    expect(parseStatusValues("")).toEqual([]);
    expect(parseStatusValues(undefined)).toEqual([]);
  });

  it("«Marketga topshirildi» filtri: `status=returned_to_market` (taklif §5.1; backend enum'ida bor)", () => {
    expect(FILTER_STATUSES).toContain("returned_to_market");
    expect(FILTER_STATUSES.indexOf("returned_to_market")).toBe(FILTER_STATUSES.indexOf("cancelled") + 1);
    expect(parseStatusValues("returned_to_market,bogus")).toEqual(["returned_to_market"]);
    expect(normalizeFilterStatuses(["returned_to_market", "cancelled (sent)"])).toEqual(["returned_to_market"]);
    // 2026-11-10: «Marketga topshirildi» tabi bilan bir ta'rif — so'rov server bosqichi `cancel_stage=market`
    // (xom holat emas: omborga qaytgan ombor buyurtmasisiz, F4 dan oldingi market qo'lidagi `closed` bilan).
    const params = buildOrderListParams({ ...EMPTY_ORDER_FILTERS, statuses: ["returned_to_market"] }, "superadmin", {
      page: 1,
      limit: 25,
    });
    expect(params.cancel_stage).toBe("market");
    expect(params).not.toHaveProperty("status");
  });

  it("ega 2026-12-16 (BE #936): «Omborga qaytdi» — virtual `status=returned_to_warehouse`, `cancel_stage` emas", () => {
    expect(FILTER_STATUSES.indexOf("returned_to_warehouse")).toBe(FILTER_STATUSES.indexOf("returned_to_market") + 1);
    expect(parseStatusValues("returned_to_warehouse,bogus")).toEqual(["returned_to_warehouse"]);
    expect(matchOrderStatusTab(["returned_to_warehouse"])).toBe("returned_to_warehouse");
    for (const role of ["superadmin", "manager", "market"]) {
      const params = buildOrderListParams({ ...EMPTY_ORDER_FILTERS, statuses: ["returned_to_warehouse"] }, role, {
        page: 1,
        limit: 25,
      });
      expect(params.status).toEqual(["returned_to_warehouse"]);
      expect(params).not.toHaveProperty("cancel_stage");
    }
    // Boshqa holatlar bilan aralash — vergulli ro'yxat (backend shu qiymatni boshqalar bilan qabul qiladi).
    expect(
      buildOrderListParams(
        { ...EMPTY_ORDER_FILTERS, statuses: ["returned_to_market", "returned_to_warehouse"] },
        "superadmin",
        { page: 1, limit: 25 },
      ).status,
    ).toEqual(["returned_to_market", "returned_to_warehouse"]);
  });

  it("keeps only the «Holat» filter options when the status filter changes", () => {
    expect(normalizeFilterStatuses(["cancelled (sent)", "sold", "new"])).toEqual(["new", "sold"]);
  });

  it("matches a status set to its tab regardless of order", () => {
    expect(matchOrderStatusTab(["waiting"])).toBe("waiting");
    expect(matchOrderStatusTab(["partly_paid", "paid"])).toBe("paid");
    expect(matchOrderStatusTab(["cancelled (sent)", "cancelled"])).toBe("cancelled");
    expect(matchOrderStatusTab([])).toBe("all");
    expect(matchOrderStatusTab(["waiting", "sold"])).toBeNull();
    expect(matchOrderStatusTab(["cancelled"])).toBeNull();
  });

  it("builds GET /orders params with the same role rules as the page", () => {
    expect(buildOrderListParams({ ...filled, search: "12" }, "superadmin", { page: 1, limit: 10 })).toEqual({
      page: 1,
      limit: 10,
      market_id: "m1",
      branch_id: "b1",
      region_id: "r1",
      courier_id: "c1",
      status: ["waiting", "sold"],
      where_deliver: "address",
      start_day: "2026-10-01",
      end_day: "2026-10-08",
      search: "12",
    });
    // Registrator: filial yo'q; menejer: viloyat o'rniga tuman; market: market va kuryer yo'q.
    expect(buildOrderListParams(filled, "registrator", { page: 1, limit: 1 })).not.toHaveProperty("branch_id");
    const manager = buildOrderListParams(filled, "manager", { page: 1, limit: 1 });
    expect(manager).toMatchObject({ district_id: "d1", market_id: "m1", courier_id: "c1" });
    expect(manager).not.toHaveProperty("region_id");
    const market = buildOrderListParams(filled, "market", { page: 1, limit: 1 });
    expect(market).toMatchObject({ region_id: "r1", where_deliver: "address" });
    expect(market).not.toHaveProperty("market_id");
    expect(market).not.toHaveProperty("courier_id");
    expect(buildOrderListParams(EMPTY_ORDER_FILTERS, "admin", { page: 2, limit: 10 })).toEqual({ page: 2, limit: 10 });
  });

  it("rwAy8Qyk / FoCaUF10: «№EL-100081» bilan qidiruv — backendga kanonik «EL-100081» ketadi (faqat ID bo'yicha)", () => {
    expect(buildOrderListParams({ ...EMPTY_ORDER_FILTERS, search: "№EL-100081" }, "admin", { page: 1, limit: 10 })).toEqual({
      page: 1,
      limit: 10,
      search: "EL-100081",
    });
    expect(buildOrderListParams({ ...EMPTY_ORDER_FILTERS, search: "Ali" }, "admin", { page: 1, limit: 10 }).search).toBe("Ali");
  });

  it("counts panel filters per role, with several statuses as one filter", () => {
    expect(countPanelFilters(filled, getOrderFilterScope("superadmin"))).toBe(6);
    expect(countPanelFilters(filled, getOrderFilterScope("registrator"))).toBe(5);
    expect(countPanelFilters(filled, getOrderFilterScope("market"))).toBe(3);
    expect(countPanelFilters(filled, getOrderFilterScope("superadmin"), { includeStatus: false })).toBe(5);
    expect(countPanelFilters(EMPTY_ORDER_FILTERS, getOrderFilterScope("admin"))).toBe(0);
  });

  it("MO-3: market operatori — o'z marketi; market, kuryer va viloyat (GET /region 403, N11) parametrlari ketmaydi", () => {
    const scope = getOrderFilterScope("market_operator");
    expect(scope).toEqual({
      marketSelect: false,
      market: false,
      branch: false,
      area: "none",
      courier: false,
      source: false,
      courierHold: false,
      cashHandover: false,
      overdue: false,
    });
    expect(buildOrderListParams({ ...filled, search: "Ali" }, "market_operator", { page: 1, limit: 10 })).toEqual({
      page: 1,
      limit: 10,
      status: ["waiting", "sold"],
      where_deliver: "address",
      start_day: "2026-10-01",
      end_day: "2026-10-08",
      search: "Ali",
    });
    // Yetkazish turi va holat — 2 ta (viloyat URL'da qolgan bo'lsa ham sanalmaydi).
    expect(countPanelFilters(filled, scope)).toBe(2);
  });

  it("recognises the quick periods of the phone sheet", () => {
    const today = getTodayRange();
    const week = getThisWeekRange();
    const month = getThisMonthRange();
    expect(matchQuickPeriod(today.from, today.to)).toBe("today");
    expect(matchQuickPeriod("", "")).toBe("all");
    expect(matchQuickPeriod("2000-01-01", "2000-01-05")).toBeNull();
    // Hafta/oy bugun bilan ustma-ust tushishi mumkin (dushanba, 1-sana) — birinchi mosi qaytadi.
    expect(["today", "week"]).toContain(matchQuickPeriod(week.from, week.to));
    expect(["today", "week", "month"]).toContain(matchQuickPeriod(month.from, month.to));
  });

  it("⭐ bosilgan tugma oraliq unga teng ekan o'zi qaytadi (dushanba «Bu hafta», 1-kun «Bu oy» = «Bugun»)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 26, 12)); // dushanba
    try {
      expect(matchQuickPeriod("2026-10-26", "2026-10-26")).toBe("today");
      expect(matchQuickPeriod("2026-10-26", "2026-10-26", "week")).toBe("week");
      expect(matchQuickPeriod("2026-10-26", "2026-10-26", "today")).toBe("today");
      // Teng emas — oddiy moslik.
      expect(matchQuickPeriod("2026-10-26", "2026-10-26", "month")).toBe("today");
      expect(matchQuickPeriod("2026-10-20", "2026-10-26", "week")).toBeNull();
      vi.setSystemTime(new Date(2026, 9, 1, 12)); // oyning 1-kuni
      expect(matchQuickPeriod("2026-10-01", "2026-10-01", "month")).toBe("month");
    } finally {
      vi.useRealTimers();
    }
  });

  it("6kHnNH9j: «Manba» — superadmin, admin, registrator, menejer; market tomonida param ketmaydi", () => {
    const withSource: OrderFilterValues = { ...EMPTY_ORDER_FILTERS, fulfillmentSource: "WAREHOUSE" };
    for (const role of ["superadmin", "admin", "registrator", "manager"]) {
      expect(getOrderFilterScope(role).source).toBe(true);
      expect(buildOrderListParams(withSource, role, { page: 1, limit: 10 })).toMatchObject({ fulfillment_source: "WAREHOUSE" });
      expect(countPanelFilters(withSource, getOrderFilterScope(role))).toBe(1);
    }
    for (const role of ["market", "market_operator"]) {
      expect(getOrderFilterScope(role).source).toBe(false);
      expect(buildOrderListParams(withSource, role, { page: 1, limit: 10 })).not.toHaveProperty("fulfillment_source");
      expect(countPanelFilters(withSource, getOrderFilterScope(role))).toBe(0);
    }
    // Noma'lum qiymat (URL'dan) — yuborilmaydi.
    expect(
      buildOrderListParams({ ...EMPTY_ORDER_FILTERS, fulfillmentSource: "SKLAD" as never }, "admin", { page: 1, limit: 10 }),
    ).not.toHaveProperty("fulfillment_source");
  });

  it("reads the total from the list response", () => {
    expect(readOrdersTotal({ data: [], total: 124 })).toBe(124);
    expect(readOrdersTotal({ data: { meta: { total: 7 } } })).toBe(7);
    expect(readOrdersTotal({ data: [] })).toBeNull();
    expect(readOrdersTotal(undefined)).toBeNull();
  });
});

describe("BG4 `cancel_stage` — «Bekor qilingan» tabidagi bosqich chipi (vOczoOUE 2-bosqich)", () => {
  const cancelledTab: OrderFilterValues = { ...EMPTY_ORDER_FILTERS, statuses: ["cancelled", "cancelled (sent)"] };
  const paging = { page: 1, limit: 25 };

  it.each(["courier", "in_transit", "branch", "hq", "market"] as const)(
    "%s → `cancel_stage` yuboriladi, `status` yo'q (market — returned_to_market, AND bo'sh qilardi)",
    (stage) => {
      const params = buildOrderListParams({ ...cancelledTab, cancelStage: stage }, "superadmin", paging);
      expect(params.cancel_stage).toBe(stage);
      expect(params).not.toHaveProperty("status");
    },
  );

  it("«Barchasi» (bo'sh) — avvalgidek `status=cancelled,cancelled (sent)`", () => {
    const params = buildOrderListParams({ ...cancelledTab, cancelStage: "" }, "manager", paging);
    expect(params.status).toEqual(["cancelled", "cancelled (sent)"]);
    expect(params).not.toHaveProperty("cancel_stage");
  });

  it("boshqa holat tanlangan bo'lsa bosqich e'tiborsiz (faqat bekor tabida)", () => {
    const params = buildOrderListParams(
      { ...EMPTY_ORDER_FILTERS, statuses: ["sold"], cancelStage: "hq" },
      "superadmin",
      paging,
    );
    expect(params.status).toEqual(["sold"]);
    expect(params).not.toHaveProperty("cancel_stage");
  });

  it("«Marketga topshirildi» tabi (`returned_to_market` yolg'iz) → `cancel_stage=market`, `status` yo'q (har rolda)", () => {
    for (const role of ["superadmin", "manager", "market"] as const) {
      const params = buildOrderListParams({ ...EMPTY_ORDER_FILTERS, statuses: ["returned_to_market"] }, role, paging);
      expect(params.cancel_stage).toBe("market");
      expect(params).not.toHaveProperty("status");
    }
    // Boshqa holat bilan birga tanlansa — oddiy holat filtri.
    const mixed = buildOrderListParams(
      { ...EMPTY_ORDER_FILTERS, statuses: ["returned_to_market", "sold"] },
      "superadmin",
      paging,
    );
    expect(mixed.status).toEqual(["returned_to_market", "sold"]);
    expect(mixed).not.toHaveProperty("cancel_stage");
  });

  it("URL qiymati: ma'lum bosqich (harf farqsiz), boshqasi — bo'sh (backend 400 bermasin)", () => {
    expect(parseCancelStage("HQ")).toBe("hq");
    expect(parseCancelStage(" in_transit ")).toBe("in_transit");
    expect(parseCancelStage("warehouse")).toBe("");
    expect(parseCancelStage(undefined)).toBe("");
  });
});

describe("onXzDc5n `courier_hold` — «Kuryerda turgan vaqti» filtri", () => {
  it("⭐ superadmin / admin / menejer / kuryer / market — filtr bor; registrator / operator / market operatori / logist — yo'q", () => {
    for (const role of ["superadmin", "admin", "manager", "courier", "market"]) {
      expect(getOrderFilterScope(role).courierHold, role).toBe(true);
    }
    for (const role of ["registrator", "operator", "market_operator", "logist", null]) {
      expect(getOrderFilterScope(role).courierHold, String(role)).toBe(false);
    }
  });

  it("⭐ API parametri: tanlangan qiymat `courier_hold` bo'lib ketadi, ruxsatsiz rolda va noma'lumida — yuborilmaydi", () => {
    const values = { ...EMPTY_ORDER_FILTERS, courierHold: "over_72" as const };
    expect(buildOrderListParams(values, "admin", { page: 1, limit: 25 })).toMatchObject({ courier_hold: "over_72" });
    expect(buildOrderListParams(values, "market", { page: 1, limit: 25 })).toMatchObject({ courier_hold: "over_72" });
    expect(buildOrderListParams(values, "registrator", { page: 1, limit: 25 })).not.toHaveProperty("courier_hold");
    expect(buildOrderListParams(values, "market_operator", { page: 1, limit: 25 })).not.toHaveProperty("courier_hold");
    expect(
      buildOrderListParams({ ...EMPTY_ORDER_FILTERS, courierHold: "" }, "admin", { page: 1, limit: 25 }),
    ).not.toHaveProperty("courier_hold");
  });

  it("«Filtrlar N» soniga kiradi (faqat ruxsatli rolda)", () => {
    const values = { ...EMPTY_ORDER_FILTERS, courierHold: "near_48" as const };
    expect(countPanelFilters(values, getOrderFilterScope("manager"))).toBe(1);
    expect(countPanelFilters(values, getOrderFilterScope("registrator"))).toBe(0);
  });
});

describe("ega 2026-12-18 `cash_handover` — «Pul holati» filtri (BE #973)", () => {
  it("⭐ superadmin / admin / menejer / filial / kuryer — filtr bor; registrator / market / operator — yo'q (backend 403)", () => {
    for (const role of ["superadmin", "admin", "manager", "branch", "courier"]) {
      expect(getOrderFilterScope(role).cashHandover, role).toBe(true);
    }
    for (const role of ["registrator", "market", "operator", "market_operator", "logist", null]) {
      expect(getOrderFilterScope(role).cashHandover, String(role)).toBe(false);
    }
  });

  it("⭐ API parametri: tanlangan qiymat `cash_handover` bo'lib ketadi; ruxsatsiz rolda va noma'lumida — yuborilmaydi", () => {
    const values = { ...EMPTY_ORDER_FILTERS, cashHandover: "open" as const };
    expect(buildOrderListParams(values, "manager", { page: 1, limit: 25 })).toMatchObject({ cash_handover: "open" });
    expect(buildOrderListParams(values, "superadmin", { page: 1, limit: 25 })).toMatchObject({ cash_handover: "open" });
    expect(buildOrderListParams(values, "registrator", { page: 1, limit: 25 })).not.toHaveProperty("cash_handover");
    expect(buildOrderListParams(values, "market", { page: 1, limit: 25 })).not.toHaveProperty("cash_handover");
    expect(
      buildOrderListParams(
        { ...EMPTY_ORDER_FILTERS, cashHandover: "paid" as never },
        "manager",
        { page: 1, limit: 25 },
      ),
    ).not.toHaveProperty("cash_handover");
  });

  it("«Filtrlar N» soniga kiradi (faqat ruxsatli rolda)", () => {
    const values = { ...EMPTY_ORDER_FILTERS, cashHandover: "handed" as const };
    expect(countPanelFilters(values, getOrderFilterScope("admin"))).toBe(1);
    expect(countPanelFilters(values, getOrderFilterScope("market"))).toBe(0);
  });
});

describe("ega 2026-12-23 «Limitdan oshganlar» — `overdue` / `holder` rejimi", () => {
  it("⭐ superadmin / admin / menejer / market — rejim bor; registrator / operator / market operatori — yo'q", () => {
    for (const role of ["superadmin", "admin", "manager", "market"]) {
      expect(getOrderFilterScope(role).overdue, role).toBe(true);
    }
    for (const role of ["registrator", "operator", "market_operator", "investor", null]) {
      expect(getOrderFilterScope(role).overdue, String(role)).toBe(false);
    }
  });

  it("⭐ API: soat `overdue`, joy `holder` — qolgan hamma filtr (viloyat, market, kuryer, filial, holat, sana, qidiruv) bilan birga", () => {
    const values = { ...filled, overdueHours: 48 as const, overdueHolder: "BRANCH" as const, search: "Ali" };
    expect(buildOrderListParams(values, "superadmin", { page: 2, limit: 50 })).toMatchObject({
      page: 2,
      limit: 50,
      overdue: 48,
      holder: "BRANCH",
      market_id: "m1",
      branch_id: "b1",
      region_id: "r1",
      courier_id: "c1",
      status: ["waiting", "sold"],
      start_day: "2026-10-01",
      end_day: "2026-10-08",
      search: "Ali",
    });
  });

  it("joy tanlanmagan — `holder` ketmaydi; rejim yo'q — ikkalasi ham ketmaydi; ruxsatsiz rol va noma'lum qiymat — yo'q", () => {
    const params = buildOrderListParams({ ...EMPTY_ORDER_FILTERS, overdueHours: 72 }, "manager", { page: 1, limit: 25 });
    expect(params).toMatchObject({ overdue: 72 });
    expect(params).not.toHaveProperty("holder");
    const off = buildOrderListParams(
      { ...EMPTY_ORDER_FILTERS, overdueHolder: "COURIER" },
      "admin",
      { page: 1, limit: 25 },
    );
    expect(off).not.toHaveProperty("overdue");
    expect(off).not.toHaveProperty("holder");
    expect(
      buildOrderListParams({ ...EMPTY_ORDER_FILTERS, overdueHours: 48 }, "registrator", { page: 1, limit: 25 }),
    ).not.toHaveProperty("overdue");
    expect(
      buildOrderListParams({ ...EMPTY_ORDER_FILTERS, overdueHours: 36 as never }, "admin", { page: 1, limit: 25 }),
    ).not.toHaveProperty("overdue");
  });

  it("rejim — panel filtri emas: «Filtrlar N» soniga kirmaydi", () => {
    const values = { ...EMPTY_ORDER_FILTERS, overdueHours: 48 as const, overdueHolder: "HQ" as const };
    expect(countPanelFilters(values, getOrderFilterScope("admin"))).toBe(0);
  });
});

describe("ega 2026-12-07 — filial xodimiga market to'lovi ko'rinmaydi", () => {
  it("menejer / filial / registrator: «To'langan» tabi va paid / partly_paid filtri yo'q", async () => {
    const { visibleFilterStatuses, visibleOrderStatusTabs } = await import("./orderFilterModel");
    for (const role of ["manager", "branch", "registrator"]) {
      expect(visibleOrderStatusTabs(role).map((tab) => tab.id)).not.toContain("paid");
      expect(visibleFilterStatuses(role)).not.toContain("paid");
      expect(visibleFilterStatuses(role)).not.toContain("partly_paid");
      expect(visibleFilterStatuses(role)).toContain("sold");
    }
  });
  it("ega 2026-12-09: «Tasdiqlanmagan» (`created`) tabi — faqat market va operatorida, «Barchasi» dan keyin", async () => {
    const { visibleOrderStatusTabs, matchOrderStatusTab } = await import("./orderFilterModel");
    for (const role of ["market", "market_operator"]) {
      expect(visibleOrderStatusTabs(role).map((tab) => tab.id).slice(0, 3)).toEqual(["all", "created", "new"]);
    }
    for (const role of ["superadmin", "admin", "manager", "registrator", "branch", "logist", null]) {
      expect(visibleOrderStatusTabs(role).map((tab) => tab.id)).not.toContain("created");
    }
    expect(matchOrderStatusTab(["created"])).toBe("created");
  });
  it("ega 2026-12-09: «Holat» filtrida `created` ham faqat market tomonida", async () => {
    const { visibleFilterStatuses } = await import("./orderFilterModel");
    expect(visibleFilterStatuses("market")).toContain("created");
    expect(visibleFilterStatuses("market_operator")).toContain("created");
    for (const role of ["superadmin", "admin", "manager", "registrator", null]) {
      expect(visibleFilterStatuses(role)).not.toContain("created");
      expect(visibleFilterStatuses(role)).toContain("new");
    }
  });
  it("superadmin / admin / market — o'zgarishsiz", async () => {
    const { visibleFilterStatuses, visibleOrderStatusTabs } = await import("./orderFilterModel");
    for (const role of ["superadmin", "admin", "market", null]) {
      expect(visibleOrderStatusTabs(role).map((tab) => tab.id)).toContain("paid");
      expect(visibleFilterStatuses(role)).toContain("partly_paid");
    }
  });
});
