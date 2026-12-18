import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockProductsApi } from "./support/products";

/**
 * «Mahsulotlar» jadvali (superadmin) — ombor e2e 2026-12-18: yon menyu ochiq bo'lsa 1024 px da jadval 979 px, o'ram
 * 695 px («Hisob vazni» va «Amallar» ko'rinmasdi), 1280 px da 979 / 951 (qalam 28 px kesilardi); ega mahsulot QR
 * stikerini chop etadigan joyni (qalam → tahrirlash oynasi) topa olmadi. Endi:
 * - `xl` (1280 px) dan tor ekranda «Og'irlik» va «O'lcham» yashirin («Hisob vazni» qoladi), kataklar zich;
 * - «Amallar» ustuni o'ngga yopishgan — jadval sig'masa ham qalam va o'chirish aylantirishsiz ko'rinadi;
 * - 1440 px avvalgidek (hamma ustun, jadval sig'adi).
 * Ma'lumot ataylab keng (uzun nom va market, «hajm hisobga olinmaydi») — 1280 px da jadval o'ramdan kengroq.
 */
const NAMES = ["Kir yuvish mashinasi Samsung 7 kg", "Changyutgich-robot Xiaomi-Mijia-S10+", "Elektr choynak Tefal 1,7 l", "Termos 1 l"];
const ITEMS = NAMES.map((name, i) => ({
  id: String(500 + i),
  name,
  image_url: null,
  price: 1_250_000 + i * 10_000,
  user_id: "7",
  market: {
    id: "7",
    name: i % 2 ? "Baraka Shop" : "Texnomart-Samarqand-Markaziy",
    phone_number: "+998901234567",
    status: "active",
  },
  weight_kg: 12.5 + i,
  length_cm: 160,
  width_cm: 155,
  height_cm: 185,
  volumetric_enabled: i !== 1,
  createdAt: "2026-10-01T09:00:00.000Z",
}));

const openProducts = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await mockProductsApi(page, "superadmin");
  const origin = new URL(test.info().project.use.baseURL!).origin;
  // `page.route` `context().route` dan oldin tekshiriladi — ro'yxat javobi shu keng ma'lumot bilan.
  await page.route(/\/product(\?.*)?$/, (route) => {
    const request = route.request();
    if (new URL(request.url()).origin === origin || request.method() === "OPTIONS") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" },
      body: JSON.stringify({ statusCode: 200, data: ITEMS, total: ITEMS.length, page: 1, limit: 10 }),
    });
  });
  await page.goto("/products");
  const table = page.getByRole("table", { name: "Mahsulotlar ro'yxati" });
  await expect(table.getByText(NAMES[0])).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("navigation").first()).toBeVisible();
  return table;
};

const fits = (table: Locator) =>
  table.evaluate((element) => ({ table: element.scrollWidth, wrap: (element.parentElement as HTMLElement).clientWidth }));

/** Tugma to'liq ko'rinadi va ustida boshqa narsa yo'q (o'ram uni kesmaydi). */
const expectReachable = async (button: Locator) => {
  await expect(button).toBeInViewport({ ratio: 1 });
  const onTop = await button.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return Boolean(hit && element.contains(hit));
  });
  expect(onTop).toBe(true);
};

const header = (table: Locator, name: string) => table.getByRole("columnheader", { name, exact: true });

test.describe("Mahsulotlar jadvali — qalam kichik ekranda ham ko'rinadi (superadmin, desktop)", () => {
  test.describe.configure({ timeout: 120_000 });

  test("1024 px, yon menyu ochiq — jadval sig'adi, «Og'irlik»/«O'lcham» yashirin, «Hisob vazni» va qalam ko'rinadi", async ({ page }) => {
    const table = await openProducts(page, 1024);
    const size = await fits(table);
    expect(size.table, `jadval ${size.table} px, o'rami ${size.wrap} px`).toBeLessThanOrEqual(size.wrap);
    await expect(header(table, "Og'irlik")).toBeHidden();
    await expect(header(table, "O'lcham, sm")).toBeHidden();
    await expect(header(table, "Hisob vazni")).toBeInViewport({ ratio: 1 });
    for (const name of NAMES) {
      await expectReachable(table.getByRole("button", { name: `${name} — tahrirlash` }));
    }
  });

  test("1280 px — jadval o'ramdan keng, lekin «Amallar» o'ngga yopishgan: qalam va o'chirish aylantirishsiz", async ({ page }) => {
    const table = await openProducts(page, 1280);
    const size = await fits(table);
    expect(size.table, "bu ma'lumot bilan 1280 px da jadval sig'maydi (yopishgan ustun tekshiriladi)").toBeGreaterThan(size.wrap);
    await expect(header(table, "Og'irlik")).toBeVisible();
    for (const name of NAMES) {
      await expectReachable(table.getByRole("button", { name: `${name} — tahrirlash` }));
      await expectReachable(table.getByRole("button", { name: `${name} — o'chirish` }));
    }
  });

  test("1440 px — avvalgidek: hamma ustun, jadval sig'adi, qalam joyida", async ({ page }) => {
    const table = await openProducts(page, 1440);
    const size = await fits(table);
    expect(size.table).toBeLessThanOrEqual(size.wrap);
    await expect(header(table, "Og'irlik")).toBeVisible();
    await expect(header(table, "O'lcham, sm")).toBeVisible();
    await expectReachable(table.getByRole("button", { name: `${NAMES[0]} — tahrirlash` }));
  });
});
