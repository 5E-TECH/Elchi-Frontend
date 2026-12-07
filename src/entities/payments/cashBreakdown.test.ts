import { describe, expect, it } from "vitest";
import { readBranchBreakdown, readCourierBreakdown } from "./cashBreakdown";

/** Ega 2026-12-07 — «Kassa tarkibi» javobini o'qish (backend: `finance/cashbox/courier|manager/breakdown`). */
describe("cashBreakdown readers", () => {
  it("kuryer: qatorlar, qoldiq, kassa bilan farq; noma'lum holat — open", () => {
    const res = readCourierBreakdown({
      statusCode: 200,
      data: {
        courier_id: "301",
        rows: [
          {
            settlement_id: "11",
            order_id: "7002",
            order_number: "EL-107002",
            kind: "sale",
            created_at: "2026-12-07T09:00:00.000Z",
            amount: "220000",
            handed: 80000,
            open: 140000,
            stage: "partial",
          },
          { settlement_id: "12", order_id: "7003", kind: "extra_cost_chain", amount: -10000, stage: "credit" },
          { settlement_id: "13", order_id: "7004", amount: 5, stage: "???" },
        ],
        carry: 80000,
        leftover: 0,
        debt: 0,
        total: 130005,
        cashbox_balance: "130005",
        difference: 0,
        truncated: false,
      },
    });
    expect(res).toMatchObject({ courierId: "301", carry: 80000, total: 130005, cashboxBalance: 130005, difference: 0 });
    expect(res.rows.map((row) => [row.orderNumber, row.kind, row.amount, row.stage])).toEqual([
      ["EL-107002", "sale", 220000, "partial"],
      [null, "extra_cost_chain", -10000, "credit"],
      [null, "sale", 5, "open"],
    ]);
  });

  it("kuryer: kassa yo'q — balans va farq null", () => {
    expect(readCourierBreakdown({ data: { cashbox_balance: null, difference: null } })).toMatchObject({
      cashboxBalance: null,
      difference: null,
    });
  });

  it("filial: kuryerlar, kuryerda / filialda, panel raqamlari", () => {
    const res = readBranchBreakdown({
      data: {
        branch_id: "15",
        from_couriers: {
          couriers: [{ courier_id: "301", courier_name: "Ali", rows: [], carry: 0, leftover: 0, debt: 0, total: 100 }],
          total: 100,
        },
        to_hq: {
          at_courier: { rows: [], total: 300 },
          at_branch: { rows: [], carry: 50, total: 150 },
          branch_market_prepaid: 20,
          total: 430,
        },
        kassa: 900,
        olinishi_kerak: 100,
        berilishi_kerak: 430,
        hq_qarzi: 0,
      },
    });
    expect(res).toMatchObject({
      branchId: "15",
      fromCouriersTotal: 100,
      toHqTotal: 430,
      branchMarketPrepaid: 20,
      kassa: 900,
      olinishiKerak: 100,
      berilishiKerak: 430,
      hqQarzi: 0,
    });
    expect(res.couriers[0]).toMatchObject({ courierId: "301", courierName: "Ali", total: 100 });
    expect(res.atBranch).toMatchObject({ carry: 50, total: 150 });
  });
});
