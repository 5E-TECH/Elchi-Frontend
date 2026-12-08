import { describe, expect, it } from "vitest";
import { toOrderListLimit } from "./useOrderSearch";

/**
 * Staging (2026-12-08): `GET /orders` faqat `limit` 10/25/50/100 ni qabul qiladi — header «yana yuklash» 20 yuborganda
 * 400 qaytib, buyurtmalar ro'yxatdan yo'qolardi.
 */
describe("toOrderListLimit", () => {
  it.each([
    [1, 10],
    [10, 10],
    [11, 25],
    [20, 25],
    [25, 25],
    [30, 50],
    [40, 50],
    [50, 50],
    [60, 100],
    [500, 100],
  ])("%i → %i (faqat ruxsat etilgan qiymat)", (limit, expected) => {
    expect(toOrderListLimit(limit)).toBe(expected);
  });
});
