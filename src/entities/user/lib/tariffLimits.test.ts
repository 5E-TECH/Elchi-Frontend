import { describe, expect, it } from "vitest";
import { findTariffIssue, readTariffLimits } from "./tariffLimits";

const limits = readTariffLimits({
  statusCode: 200,
  data: {
    market_min: { home: { amount: 60000, name: "Menejer A" }, center: { amount: 40000, name: "Menejer A" } },
    seller_max: { home: null, center: { amount: 40000, name: "Market A" } },
    covered_loss: { home: 5000, center: 5000 },
  },
});

describe("tariffLimits", () => {
  it("javobni o'qiydi; bo'sh javob — chegara yo'q", () => {
    expect(limits.marketMin.center).toEqual({ amount: 40000, name: "Menejer A" });
    expect(limits.sellerMax.home).toBeNull();
    expect(limits.coveredLoss).toEqual({ home: 5000, center: 5000 });
    expect(readTariffLimits(null).marketMin).toEqual({ home: null, center: null });
    expect(readTariffLimits({ data: { covered_loss: null } }).coveredLoss).toEqual({ home: 0, center: 0 });
  });

  it("market: past yangi tarif to'siladi, teng va o'zgarmagani o'tadi", () => {
    expect(findTariffIssue(limits, "market", "center", 35000, null)?.kind).toBe("min");
    expect(findTariffIssue(limits, "market", "center", 40000, null)).toBeNull();
    expect(findTariffIssue(limits, "market", "center", 35000, 35000)).toBeNull();
    expect(findTariffIssue(limits, "market", "center", 36000, 35000)?.kind).toBe("min");
  });

  it("menejer / kuryer: faqat oshirilganda tekshiriladi", () => {
    expect(findTariffIssue(limits, "seller", "center", 45000, 30000)?.kind).toBe("max");
    expect(findTariffIssue(limits, "seller", "center", 45000, 50000)).toBeNull();
    expect(findTariffIssue(limits, "seller", "home", 99000, 0)).toBeNull();
    expect(findTariffIssue(undefined, "seller", "center", 99000, 0)).toBeNull();
  });
});
