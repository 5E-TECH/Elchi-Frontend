import { describe, expect, it } from "vitest";
import {
  cleanAnalyticsParams,
  normalizeDashboardResponse,
  normalizeKpiResponse,
  normalizeRevenueResponse,
} from "./index";

describe("dashboard response normalization", () => {
  it("does not send empty date filters to analytics endpoints", () => {
    expect(cleanAnalyticsParams({ start_day: "", end_day: "" })).toBeUndefined();
    expect(cleanAnalyticsParams({ period: "daily", start_day: "" })).toEqual({
      period: "daily",
    });
  });

  it("normalizes numeric strings and snake_case dashboard fields", () => {
    const result = normalizeDashboardResponse({
      statusCode: 200,
      data: {
        orders: {
          accepted_count: "12",
          sold_and_paid: "5",
          cancelled_count: "2",
          profit: "480000",
        },
        top_markets: [
          {
            market_id: 7,
            market_name: "Market",
            total_orders: "10",
            successful_orders: "8",
            success_rate: "80",
          },
        ],
      },
    });

    expect(result.data.orders).toMatchObject({
      acceptedCount: 12,
      soldAndPaid: 5,
      cancelled: 2,
      profit: 480000,
    });
    expect(result.data.topMarkets?.[0]).toMatchObject({
      market_id: "7",
      total_orders: 10,
      successful_orders: 8,
      success_rate: 80,
    });
  });

  it("normalizes market dashboard summary aliases", () => {
    const result = normalizeDashboardResponse({
      statusCode: 200,
      data: {
        summary: {
          accepted: "18",
          sold: "11",
          cancelledCount: "3",
          market_profit: "250000",
          revenue: "790000",
        },
      },
    });

    expect(result.data.orders).toMatchObject({
      acceptedCount: 18,
      soldAndPaid: 11,
      cancelled: 3,
      profit: 250000,
      totalRevenue: 790000,
    });
  });

  it("normalizes nested market dashboard order totals", () => {
    const result = normalizeDashboardResponse({
      data: {
        market_dashboard: {
          orders: {
            total_orders: "9",
            successful_orders: "4",
            cancelled_orders: "2",
            netProfit: "135000",
          },
        },
      },
    });

    expect(result.data.orders).toMatchObject({
      acceptedCount: 9,
      soldAndPaid: 4,
      cancelled: 2,
      profit: 135000,
    });
  });

  it("normalizes market dashboard myStat payload", () => {
    const result = normalizeDashboardResponse({
      statusCode: 200,
      message: "Dashboard infos",
      data: {
        myStat: {
          totalOrders: 38,
          soldOrders: 7,
          canceledOrders: 0,
          inProgress: 12,
          profit: 19060000,
          successRate: 18.42,
        },
      },
    });

    expect(result.data.orders).toMatchObject({
      acceptedCount: 38,
      soldAndPaid: 7,
      cancelled: 0,
      inProgress: 12,
      profit: 19060000,
    });
    expect(result.data.myStat).toEqual({
      totalOrders: 38,
      soldOrders: 7,
      canceledOrders: 0,
      profit: 19060000,
      successRate: 18.42,
      // Dizayn v2: market «Buyurtmalar holati» — «Jarayonda» shundan (additiv maydon).
      inProgress: 12,
    });
  });

  it("8Bn5CEjh: market `myStat.amounts` (snake_case, satr summalar) → camelCase; chala bo'lsa undefined", () => {
    const result = normalizeDashboardResponse({
      data: {
        myStat: {
          totalOrders: 38,
          soldOrders: 7,
          amounts: {
            in_process: "9150.5",
            in_process_net: "8870.5",
            in_process_count: 11,
            sold_net: 7000,
            sold_count: "7",
            confirmed: "6600",
            confirm_hours: 48,
          },
        },
      },
    });
    expect(result.data.myStat?.amounts).toEqual({
      inProcess: 9150.5,
      inProcessNet: 8870.5,
      inProcessCount: 11,
      soldNet: 7000,
      soldCount: 7,
      confirmed: 6600,
      confirmHours: 48,
      // Eski javob (2026-12-11 dan oldingi): oraliq = bitta son, toggle — yoqiq.
      confirmHoursMin: 48,
      confirmHoursMax: 48,
      confirmEnabled: true,
    });

    // 2026-12-11: filial bo'yicha muddat va market toggle'i.
    const perBranch = normalizeDashboardResponse({
      data: {
        myStat: {
          totalOrders: 4,
          amounts: {
            in_process: 0,
            sold_net: 9900,
            confirmed: 4900,
            confirm_hours: 72,
            confirm_hours_min: "24",
            confirm_hours_max: 72,
            confirm_enabled: false,
          },
        },
      },
    });
    expect(perBranch.data.myStat?.amounts).toMatchObject({
      confirmHours: 72,
      confirmHoursMin: 24,
      confirmHoursMax: 72,
      confirmEnabled: false,
    });

    // 2026-12-10: `in_process_net` yo'q yoki null (server tarifni o'qiy olmadi) — null, 0 emas.
    const withoutNet = normalizeDashboardResponse({
      data: {
        myStat: {
          totalOrders: 1,
          amounts: { in_process: 5, in_process_net: null, in_process_count: 1, sold_net: 0, sold_count: 0, confirmed: 0 },
        },
      },
    });
    expect(withoutNet.data.myStat?.amounts?.inProcessNet).toBeNull();

    // Eski (birinchi variant) maydonlar — yangi kartalar uchun yetarli emas.
    const partial = normalizeDashboardResponse({
      data: { myStat: { totalOrders: 1, amounts: { handed_to_post: 1, sold: 10, confirmed: 5 } } },
    });
    expect(partial.data.myStat?.amounts).toBeUndefined();
    const missing = normalizeDashboardResponse({ data: { myStat: { totalOrders: 1 } } });
    expect(missing.data.myStat?.amounts).toBeUndefined();
  });

  it("8Bn5CEjh: filial `cards.amounts` va `visibility.amounts`; yo'q bo'lsa null", () => {
    const result = normalizeDashboardResponse({
      data: {
        branchDashboard: {
          cards: {
            orders: { delivered: 3 },
            amounts: { sold_net: "9350", sold_count: 4, confirmed: 8500, confirm_hours: 24 },
          },
          visibility: { amounts: true },
        },
      },
    });
    expect(result.data.branchDashboard?.cards?.amounts).toEqual({
      soldNet: 9350,
      soldCount: 4,
      confirmed: 8500,
      confirmHours: 24,
    });
    expect(result.data.branchDashboard?.visibility?.amounts).toBe(true);

    const hidden = normalizeDashboardResponse({
      data: {
        branchDashboard: {
          cards: { orders: { delivered: 3 }, amounts: null },
          visibility: { amounts: false },
        },
      },
    });
    expect(hidden.data.branchDashboard?.cards?.amounts).toBeNull();
    expect(hidden.data.branchDashboard?.visibility?.amounts).toBe(false);
  });

  it("normalizes a market's operator leaderboard", () => {
    const result = normalizeDashboardResponse({
      data: {
        topOperators: [
          {
            operator_id: "operator-1",
            operator_name: "Operator Ali",
            total_orders: "20",
            successful_orders: "16",
            success_rate: "80",
          },
        ],
      },
    });

    expect(result.data.topOperators).toEqual([
      {
        operator_id: "operator-1",
        operator_name: "Operator Ali",
        total_orders: 20,
        successful_orders: 16,
        success_rate: 80,
      },
    ]);
  });

  it("normalizes top branches payload", () => {
    const result = normalizeDashboardResponse({
      statusCode: 200,
      message: "Dashboard infos",
      data: {
        topBranches: [
          {
            branch_id: "9",
            branch_name: "Qashqadaryo",
            total_orders: "42",
            successful_orders: "31",
            success_rate: "73.81",
          },
        ],
      },
    });

    expect(result.data.topBranches?.[0]).toMatchObject({
      branch_id: "9",
      branch_name: "Qashqadaryo",
      total_orders: 42,
      successful_orders: 31,
      success_rate: 73.81,
    });
  });

  it("reyting davri meta'si (9zbSDkUI): last_30_days va selected_range; eski backendda null", () => {
    const result = normalizeDashboardResponse({
      statusCode: 200,
      message: "Dashboard infos",
      data: {
        topMarketsMeta: {
          period_rule: "last_30_days",
          period_days: 30,
          from: "2026-09-15T19:00:00.000Z",
          to: "2026-10-15T18:59:59.999Z",
          min_orders: 1,
        },
        top_branches_meta: {
          period_rule: "selected_range",
          period_days: null,
          selected_from: "2026-10-11T19:00:00.000Z",
          selected_to: "2026-10-15T18:59:59.999Z",
        },
      },
    });

    expect(result.data.topMarketsMeta).toEqual({
      periodRule: "last_30_days",
      periodDays: 30,
      from: "2026-09-15T19:00:00.000Z",
      to: "2026-10-15T18:59:59.999Z",
      minOrders: 1,
      filteredOut: null,
    });
    expect(result.data.topBranchesMeta).toEqual({
      periodRule: "selected_range",
      periodDays: null,
      from: "2026-10-11T19:00:00.000Z",
      to: "2026-10-15T18:59:59.999Z",
      minOrders: null,
      filteredOut: null,
    });
    expect(normalizeDashboardResponse({ data: {} }).data.topMarketsMeta).toBeNull();
  });

  it("normalizes the full per-market / per-courier stats (market_stats / courier_stats shape)", () => {
    const result = normalizeDashboardResponse({
      statusCode: 200,
      message: "Dashboard infos",
      data: {
        markets: [
          {
            market: { id: "3", name: "Yandex" },
            totalOrders: "66",
            soldOrders: "16",
            sellingRate: "24.24",
          },
        ],
        couriers: [
          {
            courier: { id: "75", name: "Surxon courier 1" },
            totalOrders: 3,
            soldOrders: 3,
            successRate: 100,
          },
        ],
      },
    });

    expect(result.data.markets).toEqual([
      {
        market_id: "3",
        market_name: "Yandex",
        total_orders: 66,
        successful_orders: 16,
        success_rate: 24.24,
      },
    ]);
    expect(result.data.couriers).toEqual([
      {
        courier_id: "75",
        courier_name: "Surxon courier 1",
        total_orders: 3,
        successful_orders: 3,
        success_rate: 100,
      },
    ]);
  });

  it("normalizes KPI fields", () => {
    const result = normalizeKpiResponse({
      data: {
        average_order_value: "96000",
        average_fulfillment_hours: "24.5",
        on_time_rate: "80",
      },
    });

    expect(result.data).toMatchObject({
      averageOrderValue: 96000,
      averageFulfillmentHours: 24.5,
      onTimeRate: 80,
    });
  });

  it("yrLt5oMi: KPI `deliveryCount` — 0 saqlanadi (o'lchanmagan), yo'q bo'lsa null", () => {
    expect(
      normalizeKpiResponse({ data: { onTimeRate: 0, deliveryCount: 0 } }).data.deliveryCount,
    ).toBe(0);
    expect(
      normalizeKpiResponse({ data: { onTimeRate: 80, delivery_count: "12" } }).data.deliveryCount,
    ).toBe(12);
    expect(normalizeKpiResponse({ data: { onTimeRate: 80 } }).data.deliveryCount).toBeNull();
  });

  it("normalizes branch dashboard cards without requiring every nested object", () => {
    const result = normalizeDashboardResponse({
      data: {
        branch_dashboard: {
          role: "manager",
          todayOrdersCount: "7",
          cards: {
            orders: {
              total: "12",
              onTheRoad: "4",
            },
          },
          visibility: {
            markets: "false",
          },
        },
      },
    });

    expect(result.data.branchDashboard).toMatchObject({
      role: "manager",
      today_orders_count: 7,
      cards: {
        orders: {
          total: 12,
          on_the_road: 4,
        },
        markets: [],
        packages: null,
        couriers: null,
      },
      visibility: {
        markets: false,
      },
    });
  });

  // Haqiqiy backend javobi: GET /analytics/dashboard → data.branchDashboard
  // (branch-service getBranchStats). Kalitlar: orders.cancelled,
  // markets[].market_id/market_name/orders_count/total_price,
  // couriers.branch_couriers.
  const realBranchDashboard = {
    role: "MANAGER",
    today_orders_count: 3,
    week_orders_count: 4,
    active_batches_count: 1,
    couriers_count: 3,
    cards: {
      orders: { total: 8, new: 1, on_the_road: 2, delivered: 6, returned: 0, cancelled: 2 },
      markets: [
        {
          market_id: "201",
          market_name: "Yandex",
          orders_count: 5,
          delivered_count: 3,
          total_price: 750000,
        },
      ],
      packages: { on_the_way: 1, waiting_for_acceptance: 0 },
      couriers: { branch_couriers: 3, active_today: 1 },
    },
    visibility: { orders: true, markets: true, packages: true, couriers: true },
  };

  it("maps the real backend branch dashboard payload", () => {
    const result = normalizeDashboardResponse({
      data: { branchDashboard: realBranchDashboard },
    });

    const cards = result.data.branchDashboard?.cards;
    expect(cards?.orders).toEqual({
      total: 8,
      new: 1,
      on_the_road: 2,
      delivered: 6,
      returned: 2,
    });
    expect(cards?.markets).toEqual([{ id: "201", name: "Yandex", orders: 5, amount: 750000 }]);
    expect(cards?.couriers).toEqual({ total: 3, active: 1 });
  });

  it("maps 'Bekor qilingan' from cancelled even when it is zero", () => {
    const result = normalizeDashboardResponse({
      data: {
        branchDashboard: {
          ...realBranchDashboard,
          cards: {
            ...realBranchDashboard.cards,
            orders: { total: 5, delivered: 2, returned: 3, cancelled: 0 },
          },
        },
      },
    });

    expect(result.data.branchDashboard?.cards?.orders?.returned).toBe(0);
  });

  it("falls back to returned for a legacy backend without cancelled", () => {
    const result = normalizeDashboardResponse({
      data: { branchDashboard: { cards: { orders: { total: 9, returned: 4 } } } },
    });

    expect(result.data.branchDashboard?.cards?.orders?.returned).toBe(4);
  });

  it("fix3 C9: `stats_unavailable` normalizatsiyada saqlanadi (nollar haqiqiy emas belgisi)", () => {
    const unavailable = normalizeDashboardResponse({
      data: {
        branchDashboard: {
          stats_unavailable: true,
          today_orders_count: 0,
          cards: { orders: { total: 0 } },
        },
      },
    });
    expect(unavailable.data.branchDashboard?.stats_unavailable).toBe(true);

    const healthy = normalizeDashboardResponse({
      data: { branchDashboard: { stats_unavailable: false, today_orders_count: 3 } },
    });
    expect(healthy.data.branchDashboard?.stats_unavailable).toBe(false);

    // Eski backend (belgisiz) — kalit qo'shilmaydi.
    const legacy = normalizeDashboardResponse({
      data: { branchDashboard: { today_orders_count: 3 } },
    });
    expect(legacy.data.branchDashboard).not.toHaveProperty("stats_unavailable");
  });

  it("falls back to couriers_count when branch_couriers is missing", () => {
    const result = normalizeDashboardResponse({
      data: {
        branchDashboard: {
          couriers_count: 5,
          cards: { couriers: { active_today: 1 } },
        },
      },
    });

    expect(result.data.branchDashboard?.cards?.couriers).toEqual({ total: 5, active: 1 });
  });

  it("leaves the market name empty when identity returned no name and keeps legacy market keys", () => {
    const result = normalizeDashboardResponse({
      data: {
        branchDashboard: {
          cards: {
            markets: [
              { market_id: "201", market_name: null, orders_count: "5", total_price: "750000" },
              { id: 7, name: "Kimdur", orders: 2, amount: 120000 },
            ],
          },
        },
      },
    });

    expect(result.data.branchDashboard?.cards?.markets).toEqual([
      { id: "201", name: "", orders: 5, amount: 750000 },
      { id: "7", name: "Kimdur", orders: 2, amount: 120000 },
    ]);
  });

  it("normalizes revenue chart and finance numeric strings", () => {
    const result = normalizeRevenueResponse({
      data: {
        summary: {
          totalRevenue: "150000",
          totalOrders: "3",
          avgRevenue: "150000",
        },
        chart: {
          labels: ["2026-06-10"],
          values: ["150000"],
        },
        finance: {
          current_situation: "90000",
          main: { balance: "120000" },
          markets: { markets_total_balance: "20000" },
          couriers: { couriers_total_balanse: "10000" },
        },
      },
    });

    expect(result.data.chart).toEqual({
      labels: ["2026-06-10"],
      values: [150000],
      // l9NNdsCH: eski javobda «Sof foyda» seriyasi yo'q — `null` (0 lar emas).
      profitValues: null,
    });
    expect(result.data.summary).toEqual({
      totalRevenue: 150000,
      totalOrders: 3,
      avgRevenue: 150000,
      totalProfit: null,
    });
    expect(result.data.finance).toMatchObject({
      currentSituation: 90000,
      main: { balance: 120000 },
      markets: { marketsTotalBalans: 20000 },
      couriers: { couriersTotalBalanse: 10000 },
    });
  });

  describe("qisman nosozlik — degraded + failed_parts (VkwhHqvW)", () => {
    it("dashboard: `failed_parts` (data ichida yoki tepada) va `degraded` da `null` bo'lak — failedParts; ro'yxat [] ga aylansa ham yo'qolmaydi", () => {
      const inData = normalizeDashboardResponse({
        statusCode: 200,
        data: {
          orders: { acceptedCount: 3 },
          topMarkets: null,
          top_branches: null,
          couriers: [],
          degraded: true,
          failed_parts: ["couriers"],
        },
      });
      expect(inData.data.degraded).toBe(true);
      expect(new Set(inData.data.failedParts)).toEqual(
        new Set(["couriers", "topMarkets", "topBranches"]),
      );
      expect(inData.data.topMarkets).toEqual([]);

      const topLevel = normalizeDashboardResponse({
        statusCode: 200,
        degraded: true,
        failed_parts: ["topCouriers"],
        data: { orders: {} },
      });
      expect(topLevel.data.failedParts).toEqual(["topCouriers"]);
    });

    it("sog' javob — degraded yo'q, failedParts bo'sh; `null` bo'lak degraded bo'lmasa olinmagan hisoblanmaydi", () => {
      const ok = normalizeDashboardResponse({
        statusCode: 200,
        data: { orders: {}, topMarkets: null },
      });
      expect(ok.data.degraded).toBe(false);
      expect(ok.data.failedParts).toEqual([]);
    });

    it("KPI `fulfillment` va revenue `finance` olinmasa — degraded", () => {
      const kpi = normalizeKpiResponse({
        data: { averageOrderValue: 1, degraded: true, failed_parts: ["fulfillment"] },
      });
      expect(kpi.data).toMatchObject({ degraded: true, failedParts: ["fulfillment"] });

      const revenue = normalizeRevenueResponse({
        data: { summary: { totalRevenue: 1 }, finance: null, degraded: true },
      });
      expect(revenue.data).toMatchObject({ degraded: true, failedParts: ["finance"] });
    });
  });
});

describe("dashboard javobi — additiv maydonlar (dizayn v2)", () => {
  it("kuryer reytingi: myRank, myRanking, top*Meta, degraded, market inProgress", () => {
    const response = normalizeDashboardResponse({
      statusCode: 200,
      data: {
        myStat: {
          totalOrders: 27,
          soldOrders: 20,
          canceledOrders: 2,
          profit: 500000,
          successRate: 74.1,
          inProgress: "5",
        },
        topCouriers: [
          {
            courier_id: "100",
            courier_name: "Rustam",
            total_orders: 21,
            successful_orders: 17,
            success_rate: 81,
          },
        ],
        topCouriersMeta: { min_orders: 1, filtered_out: "2", from: "2026-10-13T19:00:00.000Z" },
        topBranchesMeta: { min_orders: 30, filtered_out: 0 },
        myRank: 3,
        myRanking: {
          courier_id: "102",
          courier_name: "Jasur",
          total_orders: 27,
          successful_orders: 20,
          success_rate: 74.1,
        },
        degraded: true,
        failed_parts: ["topMarkets"],
      },
    });
    expect(response.data.myStat?.inProgress).toBe(5);
    expect(response.data.topCouriersMeta).toEqual({
      periodRule: null,
      periodDays: null,
      minOrders: 1,
      filteredOut: 2,
      from: "2026-10-13T19:00:00.000Z",
      to: null,
    });
    expect(response.data.topBranchesMeta?.filteredOut).toBe(0);
    expect(response.data.topMarketsMeta).toBeNull();
    expect(response.data.myRank).toBe(3);
    expect(response.data.myRanking).toMatchObject({ courier_id: "102", success_rate: 74.1 });
    expect(response.data.degraded).toBe(true);
    expect(response.data.failedParts).toEqual(["topMarkets"]);
  });

  it("myRank kelmasa yoki null — null", () => {
    const response = normalizeDashboardResponse({ data: { myRank: null, myRanking: null } });
    expect(response.data.myRank).toBeNull();
    expect(response.data.myRanking).toBeNull();
  });
});
