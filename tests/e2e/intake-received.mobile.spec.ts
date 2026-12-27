import { expect, test, type Page } from "@playwright/test";
import { openIntakeReceived, YESTERDAY } from "./support/intakeReceived";

/**
 * rW9GHdyU, TC6 — «Qabul va yaratish» telefonda (375px): «Kutyapti | Qabul qilingan», qabul kuni va kartalar ekranga
 * sig'adi, sahifada gorizontal skroll yo'q; kunduzgi va tungi ko'rinishda.
 */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("Qabul qilinganlar — telefon (375px)", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  test.describe.configure({ timeout: 120_000 });

  for (const theme of ["light", "dark"] as const) {
    test(`⭐ hammasi qabul qilingan market: tablar, sana va kartalar sig'adi (${theme})`, async ({ page }) => {
      const requests = await openIntakeReceived(page, { theme });
      await page.goto("/new-orders/37");

      const tabs = page.getByRole("radiogroup", { name: "Buyurtmalar holati" });
      const waiting = tabs.getByRole("radio", { name: /Kutyapti/ });
      const received = tabs.getByRole("radio", { name: /Qabul qilingan/ });
      await expect(received).toHaveText("Qabul qilingan18", { timeout: 90_000 });
      await expect(received).toBeChecked();
      const [a, b] = [await waiting.boundingBox(), await received.boundingBox()];
      expect(a!.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(a!.width - b!.width)).toBeLessThan(1);
      // Matn «Qabul qiling…» bo'lib kesilmaydi — uch xonali son bilan ham.
      const clipped = await received.getByText("Qabul qilingan", { exact: true }).evaluate((label) => {
        const count = label.nextElementSibling!;
        count.textContent = "188";
        const result = label.scrollWidth > label.clientWidth;
        count.textContent = "18";
        return result;
      });
      expect(clipped).toBe(false);

      const cards = page.getByRole("list", { name: "Qabul qilingan buyurtmalar" }).getByRole("link");
      await expect(cards).toHaveCount(18);
      const date = page.getByRole("button", { name: /^Qabul qilingan kun/ });
      const dateBox = await date.boundingBox();
      expect(dateBox!.height).toBeGreaterThanOrEqual(44);
      expect(dateBox!.x + dateBox!.width).toBeLessThanOrEqual(375);
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      // Kecha tanlanadi — o'sha kunning buyurtmalari, tanlov manzilda.
      await date.tap();
      await page.getByRole("button", { name: "Kecha", exact: true }).tap();
      await expect(cards).toHaveCount(6);
      await expect(page).toHaveURL(new RegExp(`from=${YESTERDAY}&to=${YESTERDAY}`));
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      expect(requests.leaked).toEqual([]);
    });
  }

  test("«Marketlar»: o'tgan kun — har marketning soni va summasi, market shu kun bilan ochiladi", async ({ page }) => {
    await openIntakeReceived(page);
    await page.goto(`/new-orders?from=${YESTERDAY}&to=${YESTERDAY}`);
    const cards = page.getByRole("list", { name: "Marketlar" }).getByRole("link");
    await expect(cards).toHaveCount(2, { timeout: 90_000 });
    await expect(cards.first()).toContainText("11 ta qabul qilindi");
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await cards.first().tap();
    await expect(page.getByRole("radio", { name: /Qabul qilingan/ })).toHaveText("Qabul qilingan11");
    await expect(page).toHaveURL(new RegExp(`/new-orders/38\\?tab=received&from=${YESTERDAY}&to=${YESTERDAY}`));

    // «← Qabul va yaratish» — tanlangan kun bilan qaytadi.
    await page.getByRole("link", { name: "Qabul va yaratish" }).first().tap();
    await expect(page).toHaveURL(new RegExp(`/new-orders\\?from=${YESTERDAY}&to=${YESTERDAY}$`));
    await expect(cards).toHaveCount(2);
  });
});
