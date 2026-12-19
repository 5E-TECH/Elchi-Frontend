import { expect, test, type Page } from "@playwright/test";
import { mockCourierFilters } from "./support/courierFilters";

/**
 * Sekin internet, chekka hududdagi kuryer: qidiruvga yozdi va darhol menyudan boshqa bo'limni bosdi. Bo'lim fayli
 * yuklanayotganda eski sahifa ekranda turadi — uning kechikkan qidiruv yozuvi (`?search=`) o'tishni bekor qilib,
 * kuryerni «Buyurtmalar» da qoldirardi.
 */
test.describe.configure({ timeout: 120_000 });

/** Bundan keyin so'ralgan ilova fayllari `release()` gacha kelmaydi (dev server — `.tsx`, build — `/assets/*.js`). */
const holdSectionFiles = async (page: Page) => {
  const origin = new URL(page.url()).origin;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const held: string[] = [];
  await page.route(
    (url) => url.origin === origin && /\.(js|ts|tsx)$/.test(url.pathname),
    async (route) => {
      held.push(route.request().url());
      await gate;
      await route.continue();
    },
  );
  return { held, release };
};
const pathOf = (page: Page) => page.evaluate(() => window.location.pathname);

test("⭐ qidiruvga yozib darhol boshqa bo'lim bosilsa — o'sha bo'lim ochiladi", async ({ page }) => {
  const { requests, leaked } = await mockCourierFilters(page);
  await page.goto("/orders");
  const search = page.getByRole("searchbox", { name: /Buyurtmalarni ism/ });
  await expect(page.getByText("Jasur Karimov").first()).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => window.location.search)).toContain("status=waiting");

  const files = await holdSectionFiles(page);
  await search.fill("Feruza");
  await page.locator('a[href="/"]:visible').first().click();
  await expect.poll(() => files.held.length).toBeGreaterThan(0);
  expect(await pathOf(page)).toBe("/");

  // Kechikkan qidiruv yozuvi vaqti o'tadi: eski sahifa hali ekranda, lekin manzilga tegmaydi.
  await page.waitForTimeout(1_200);
  await expect(search).toBeVisible();
  expect(await pathOf(page)).toBe("/");

  files.release();
  await expect(search).toHaveCount(0, { timeout: 30_000 });
  expect(await pathOf(page)).toBe("/");
  expect(requests.some((params) => params.has("search"))).toBe(false);
  expect(leaked).toEqual([]);
});
