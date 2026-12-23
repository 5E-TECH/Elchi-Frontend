import { expect, test } from "@playwright/test";
import { mockCourierHold } from "./support/courierHold";

/**
 * Telefon: «KURYERDAGI BUYURTMALAR» (onXzDc5n) — kuryer /orders sarlavhasidagi havola orqali o'z sahifasiga kiradi;
 * admin uchun «LIMITDAN OSHGANLAR» (ega 2026-12-23) — /orders sarlavhasidagi tugma, chiplar ≥ 44px, gorizontal
 * skroll yo'q; ru / en va tungi mavzuda ham.
 */
test.describe("Kuryerdagi buyurtmalar — telefon", () => {
  test.describe.configure({ timeout: 90_000 });

  for (const theme of ["light", "dark"] as const) {
    test(`⭐ ${theme}: kuryer /orders dan ochadi, «48 soatga yaqin» kartasi, skroll yo'q`, async ({ page }) => {
      const { leaked, listQueries } = await mockCourierHold(page, { role: "courier", theme });
      await page.goto("/orders");

      const link = page.getByRole("link", { name: "Kuryerdagi buyurtmalar" }).first();
      await expect(link).toBeVisible({ timeout: 60_000 });
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await link.click();
      await expect(page).toHaveURL(/\/courier-hold$/);

      await page.getByRole("tab", { name: /48 soatga yaqin/ }).click();
      await expect.poll(() => listQueries.at(-1)?.get("courier_hold")).toBe("near_48");
      const cards = page.getByRole("list", { name: "Kuryerdagi buyurtmalar" });
      await expect(cards).toContainText("40 soat");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect(leaked).toEqual([]);
    });
  }

  const LABELS = { ru: "Сверх лимита", en: "Over the limit" } as const;
  for (const language of ["ru", "en"] as const) {
    test(`⭐ ${language}: admin «Limitdan oshganlar» tugmasi va chiplari ≥ 44px, kartalar sig'adi`, async ({ page }) => {
      const { listQueries } = await mockCourierHold(page, { role: "admin", language });
      await page.goto("/orders");
      const button = page.getByTestId("orders-overdue-button");
      await expect(button).toBeVisible({ timeout: 60_000 });
      await expect(button).toHaveText(LABELS[language]);
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await button.click();
      await expect.poll(() => listQueries.at(-1)?.get("overdue")).toBe("48");

      const chips = page.getByTestId("order-overdue-bar").locator("[aria-pressed]");
      await expect(chips.first()).toBeVisible();
      for (const box of await chips.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))) {
        expect(box).toBeGreaterThanOrEqual(44);
      }
      await expect(page.getByTestId("order-held-time").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test("⭐ eski /courier-hold?tab=couriers admin uchun «Limitdan oshganlar» (kuryerda, 48) ga yo'naltiradi", async ({ page }) => {
    const { listQueries } = await mockCourierHold(page, { role: "admin" });
    await page.goto("/courier-hold?tab=couriers");
    await expect(page).toHaveURL(/\/orders\?overdue=48&holder=COURIER$/, { timeout: 60_000 });
    await expect.poll(() => listQueries.at(-1)?.get("holder")).toBe("COURIER");
  });
});
