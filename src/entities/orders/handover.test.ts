import { describe, expect, it } from "vitest";
import { cashHandoverBadge, readOrderCashHandover } from "./handover";

/** Ega 2026-12-07 — «Pul holati» (BE `handover`): o'qish va rol bo'yicha bitta belgi. */
describe("readOrderCashHandover", () => {
  it("maydon yo'q / null / buzuq — null", () => {
    expect(readOrderCashHandover({ id: "1" })).toBeNull();
    expect(readOrderCashHandover({ id: "1", handover: null })).toBeNull();
    expect(readOrderCashHandover({ id: "1", handover: { courier: { stage: "weird" } } })).toBeNull();
  });

  it("matnli summalar songa, `to` sukut — branch", () => {
    expect(
      readOrderCashHandover({
        handover: {
          courier: { stage: "partial", amount: "220000.00", handed: "80000", open: "140000" },
          branch: { stage: "at_courier", amount: 220000, handed: 0, open: 220000, paid_to_market_by_branch: "0" },
        },
      }),
    ).toEqual({
      courier: { to: "branch", stage: "partial", amount: 220000, handed: 80000, open: 140000 },
      branch: { stage: "at_courier", amount: 220000, handed: 0, open: 220000, paid_to_market_by_branch: 0 },
    });
  });
});

describe("cashHandoverBadge", () => {
  const leg = (stage: string, extra: Record<string, unknown> = {}) => ({
    stage,
    amount: 220000,
    handed: 80000,
    open: 140000,
    ...extra,
  });
  const read = (handover: unknown) => readOrderCashHandover({ handover });

  it.each([
    ["open", "cashHandover.courier.open", "warning"],
    ["partial", "cashHandover.courier.partial", "info"],
    ["covered", "cashHandover.courier.covered", "info"],
    ["handed", "cashHandover.courier.handed", "success"],
    ["nothing_due", "cashHandover.courier.nothing_due", "neutral"],
  ])("kuryer: %s → %s (%s)", (stage, key, tone) => {
    expect(cashHandoverBadge(read({ courier: leg(stage), branch: null }), "courier")).toMatchObject({ key, tone });
  });

  it("HQ kuryeri — «Bosh ofisga topshirilgan»", () => {
    expect(cashHandoverBadge(read({ courier: leg("handed", { to: "hq" }), branch: null }), "courier")?.key).toBe(
      "cashHandover.courierHq.handed",
    );
  });

  it("⭐ menejer: pul kuryerda — kuryer bo'g'ini «Pul kuryerda / qisman»; filialda — filial bo'g'ini", () => {
    expect(
      cashHandoverBadge(read({ courier: leg("partial"), branch: leg("at_courier") }), "manager")?.key,
    ).toBe("cashHandover.staffCourier.partial");
    expect(cashHandoverBadge(read({ courier: leg("handed"), branch: leg("open") }), "manager")?.key).toBe(
      "cashHandover.branch.open",
    );
    expect(cashHandoverBadge(read({ courier: leg("handed"), branch: leg("handed") }), "superadmin")).toMatchObject({
      key: "cashHandover.branch.handed",
      tone: "success",
    });
  });

  it("menejer sotgan (kuryersiz) — filial bo'g'ini; HQ kuryeri sotuvi (filialsiz) — kuryer bo'g'ini", () => {
    expect(cashHandoverBadge(read({ courier: null, branch: leg("partial") }), "manager")?.key).toBe(
      "cashHandover.branch.partial",
    );
    expect(cashHandoverBadge(read({ courier: leg("open", { to: "hq" }), branch: null }), "superadmin")?.key).toBe(
      "cashHandover.staffCourierHq.open",
    );
  });

  it("kuryer bo'g'ini yo'q (menejer sotgan) — kuryerga belgi yo'q; handover null — null", () => {
    expect(cashHandoverBadge(read({ courier: null, branch: leg("open") }), "courier")).toBeNull();
    expect(cashHandoverBadge(null, "manager")).toBeNull();
  });
});
