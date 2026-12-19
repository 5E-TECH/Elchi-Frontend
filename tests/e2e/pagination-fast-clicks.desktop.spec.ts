import { expect, test, type Page } from "@playwright/test";
import { customerName, openListState, userName, warehouseName } from "./support/listState";

// Koordinator (2026-12-19): ombor ro'yxatida «Keyingi sahifa» bosilganda sahifa ba'zan almashmasdi. Ro'yxat yangilanayotganda
// tugmalar o'chiq edi (yoki raqam serverning eski javobidan olinardi) — shu payt bosilgani jim yo'qolardi.

test.use({ viewport: { width: 1440, height: 900 } });

const RESPONSE_MS = 300;

/** Haqiqiy tarmoqdagidek: ro'yxat javobi kechikadi. */
const openSlow = async (page: Page, path: string, firstRow: string) => {
  await openListState(page);
  await page.route(/\/(orders|users|warehouses)\?/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, RESPONSE_MS));
    await route.fallback();
  });
  await page.goto(path);
  const content = page.locator("[data-shell-slot=content]");
  await expect(content.getByText(firstRow, { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  const pages = page.getByRole("navigation", { name: "Sahifalar" });
  return { content, pages, next: pages.getByRole("button", { name: "Keyingi sahifa" }) };
};

for (const [path, firstRow] of [
  ["/warehouses", warehouseName(1)],
  ["/all-users", userName(1)],
  ["/orders", customerName(1)],
] as const) {
  test(`${path}: javob kelmasdan ketma-ket bosilgan «Keyingi sahifa» yo'qolmaydi`, async ({ page }) => {
    const { pages, next } = await openSlow(page, path, firstRow);

    // `dispatchEvent` — kutmasdan bosiladi; o'chiq tugmaga bosish esa foydalanuvchidagidek yo'qoladi.
    for (let click = 0; click < 3; click += 1) {
      await next.dispatchEvent("click");
      await page.waitForTimeout(80);
    }

    await expect(pages.locator("[aria-current=page]")).toHaveText("4");
    await expect(page).toHaveURL(/[?&]page=4\b/);
  });
}

test("qidiruv natijasi kutilayotganda bosilgan «Keyingi sahifa» yo'qolmaydi", async ({ page }) => {
  const { content, pages, next } = await openSlow(page, "/warehouses", warehouseName(1));
  // Yangi qidiruv so'rovi yuborildi, javobi hali yo'q: eski qatorlar turibdi.
  const searching = page.waitForRequest((request) => /\/warehouses\?.*search=ombor/.test(request.url()));
  await content.getByRole("searchbox", { name: /^Omborlarni nomi/ }).fill("ombor");
  await searching;

  await next.dispatchEvent("click");

  await expect(pages.locator("[aria-current=page]")).toHaveText("2");
  await expect(page).toHaveURL(/[?&]search=ombor&page=2\b/);
});

for (const path of ["/warehouses", "/all-users"]) {
  test(`${path}: ro'yxat qisqarib, saqlangan sahifa endi yo'q bo'lsa — bo'sh sahifa emas, oxirgisi ochiladi`, async ({ page }) => {
    await openListState(page);
    await page.goto(`${path}?page=99`);

    const pages = page.getByRole("navigation", { name: "Sahifalar" });
    await expect(pages.getByRole("button", { name: "Keyingi sahifa" })).toBeDisabled({ timeout: 60_000 });
    await expect(page).not.toHaveURL(/page=99/);
    const last = await pages.locator("[aria-current=page]").textContent();
    await expect(page).toHaveURL(new RegExp(`[?&]page=${last}\\b`));
    await expect(page.locator("[data-shell-slot=content] tbody tr").first()).toBeVisible();
  });
}
