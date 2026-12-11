import { describe, expect, it } from "vitest";
import { dispatchStatusLabel, getDispatchStatusBlock } from "./dispatchOrder";

describe("getDispatchStatusBlock — backend assignOrdersToCourier qoidasi (Rizo e2e)", () => {
  it("yangi, qabul qilingan va kutilayotgan buyurtma biriktiriladi", () => {
    expect(getDispatchStatusBlock("new")).toBeNull();
    expect(getDispatchStatusBlock("received")).toBeNull();
    expect(getDispatchStatusBlock("waiting")).toBeNull();
    expect(getDispatchStatusBlock("WAITING")).toBeNull();
  });

  it("sotilgan / to'langan — `sold`", () => {
    expect(getDispatchStatusBlock("sold")).toBe("sold");
    expect(getDispatchStatusBlock("paid")).toBe("sold");
    expect(getDispatchStatusBlock("partly_paid")).toBe("sold");
  });

  it("bekor qilingan / marketga qaytgan — `cancelled`", () => {
    expect(getDispatchStatusBlock("cancelled")).toBe("cancelled");
    expect(getDispatchStatusBlock("cancelled (sent)")).toBe("cancelled");
    expect(getDispatchStatusBlock("returned_to_market")).toBe("cancelled");
  });

  it("qolgan holatlar va noma'lum yangi holat — `other`", () => {
    expect(getDispatchStatusBlock("created")).toBe("other");
    expect(getDispatchStatusBlock("on the road")).toBe("other");
    expect(getDispatchStatusBlock("waiting_customer")).toBe("other");
    expect(getDispatchStatusBlock("closed")).toBe("other");
    expect(getDispatchStatusBlock("lost_in_transit")).toBe("other");
  });

  it("holat kelmagan — rad etilmaydi (server o'zi aytadi)", () => {
    expect(getDispatchStatusBlock(null)).toBeNull();
    expect(getDispatchStatusBlock(undefined)).toBeNull();
    expect(getDispatchStatusBlock("  ")).toBeNull();
  });
});

describe("dispatchStatusLabel", () => {
  it("ma'lum holat — status kaliti orqali, noma'lum — o'qiladigan xom qiymat", () => {
    expect(dispatchStatusLabel("on the road", (key) => `t:${key}`)).toBe("t:order.on_the_road");
    expect(dispatchStatusLabel("lost_in_transit", (key) => `t:${key}`)).toBe("Lost in transit");
  });
});
