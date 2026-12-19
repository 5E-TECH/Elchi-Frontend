import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

/**
 * BO'LIM FAYLI XATOSI — PROD BUILD ustida (sekin internet, 6-qadam; `shared/lib/chunkWarmup.ts`). Brauzer yiqilgan
 * `import()` ni sahifa yopilguncha eslab qoladi, shuning uchun qayta urinish haqiqiy brauzerda tekshiriladi: sahifa
 * qayta yuklanmaydi va bo'lim o'sha sahifaning o'zida ochiladi.
 */
const ORIGIN = "http://127.0.0.1:4175";
const cors = {
  "access-control-allow-origin": ORIGIN,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
};
const reply = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const wrap = (data: unknown) => ({ statusCode: 200, message: "ok", data });

const loggedInManager = async (context: BrowserContext) => {
  await context.addInitScript(() => {
    const far = Date.now() + 86_400_000;
    window.sessionStorage.setItem("accessToken", "e2e.local.token");
    window.sessionStorage.setItem(
      "authSessionMetadata",
      JSON.stringify({ accessTokenExpiresAt: far, refreshTokenExpiresAt: far, refreshTokenWarnAt: far }),
    );
  });
  await context.route(/api\.elchipochta\.uz|:3004\//, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname.replace(/^\//, "");
    if (path === "auth/my-profile") {
      return reply(route, wrap({ id: "42", role: "manager", name: "E2E menejer", status: "active", settings: {} }));
    }
    if (path === "notifications/inbox/unread-count") return reply(route, wrap({ unread: 0 }));
    if (request.method() !== "GET") return reply(route, { message: "e2e: yozish taqiqlangan" }, 403);
    return reply(route, wrap([]));
  });
};

/** Ochiq ilova; `assets.mode` — bundan keyingi bo'lim fayllariga javob. Sahifa qayta yuklansa `window` belgisi yo'qoladi. */
const openApp = async (page: Page, context: BrowserContext) => {
  await loggedInManager(context);
  await page.goto("/inbox");
  await expect(page.locator('[data-shell-slot="banner"]')).toBeAttached({ timeout: 60_000 });
  await expect(ordersLink(page)).toBeVisible();
  await page.evaluate(() => Object.assign(window, { __sameDocument: true }));
  const assets: { mode: "ok" | "down" | "gone"; blocked: number } = { mode: "ok", blocked: 0 };
  await page.route(`${ORIGIN}/assets/*.js`, (route) => {
    if (assets.mode === "ok") return route.continue();
    assets.blocked += 1;
    return assets.mode === "down"
      ? route.abort("failed")
      : route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" });
  });
  return assets;
};
const ordersLink = (page: Page) => page.locator('a[href="/orders"]:visible').first();
const sameDocument = (page: Page) => page.evaluate(() => "__sameDocument" in window);
const ordersHeading = (page: Page) => page.getByRole("heading", { level: 1, name: "Buyurtmalar" });

test.describe("bo'lim fayli yuklanmasa", () => {
  test("⭐ qisqa uzilish: menyuga olib borish ham, ochish ham sahifani qayta yuklamaydi; bo'lim o'zi ochiladi", async ({
    page,
    context,
  }) => {
    const assets = await openApp(page, context);
    assets.mode = "down";
    await ordersLink(page).hover();
    await expect.poll(() => assets.blocked).toBeGreaterThan(0);
    await ordersLink(page).click();
    await page.waitForTimeout(500);
    expect(await sameDocument(page)).toBe(true);

    assets.mode = "ok";
    await expect(ordersHeading(page)).toBeVisible({ timeout: 20_000 });
    expect(await sameDocument(page)).toBe(true);
  });

  test("⭐ uzoq uzilish: «Bo'lim yuklanmadi», «Qayta urinish» shu sahifaning o'zida ochadi", async ({ page, context }) => {
    test.setTimeout(90_000);
    const assets = await openApp(page, context);
    assets.mode = "down";
    await ordersLink(page).click();
    await expect(page.getByText("Bo'lim yuklanmadi")).toBeVisible({ timeout: 30_000 });
    expect(await sameDocument(page)).toBe(true);

    assets.mode = "ok";
    await page.getByRole("button", { name: "Qayta urinish" }).click();
    await expect(ordersHeading(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Bo'lim yuklanmadi")).toHaveCount(0);
    expect(await sameDocument(page)).toBe(true);
  });

  test("yangi versiya (fayl serverda yo'q): fonda — faqat banner, sahifa qayta yuklanmaydi", async ({ page, context }) => {
    const assets = await openApp(page, context);
    assets.mode = "gone";
    await ordersLink(page).hover();
    await expect(page.locator("[data-update-banner]")).toBeVisible({ timeout: 15_000 });
    expect(await sameDocument(page)).toBe(true);
  });
});
