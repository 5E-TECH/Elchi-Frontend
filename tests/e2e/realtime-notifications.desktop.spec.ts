import { expect, test } from "@playwright/test";
import { mockRealtime } from "./support/realtime";

/**
 * uRkw6lk0 — bildirishnomalar jonli kanal orqali (socket.io `/realtime`), sahifani yangilamasdan. 1440px.
 * Soxta API + soxta socket.io serveri (`support/realtime.ts`).
 */
test.describe("Jonli bildirishnomalar — 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.describe.configure({ timeout: 120_000 });

  test("⭐ TC1/TC2/TC3/TC10: WebSocket ulanadi; dispatch — badge oshadi, xabar chiqadi, inbox ro'yxati boshida, «Ochish» — xabarning o'zi", async ({ page }) => {
    const { state, dispatch } = await mockRealtime(page);
    await page.goto("/inbox");

    await expect(page.getByRole("button", { name: "Bildirishnomalar, 2 ta yangi" })).toBeVisible({ timeout: 90_000 });
    await expect.poll(() => state.auth.length).toBe(1);
    expect(state.socketUrls[0]).toMatch(/\/socket\.io\/\?EIO=4&transport=websocket/);
    expect(state.auth[0]).toEqual({ token: "e2e.local.token" });
    await expect(page.getByText("Kun yakuni eslatmasi").first()).toBeVisible();
    // Sahifa qayta yuklanmasligini tekshirish uchun belgi.
    await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
    const unreadBefore = state.unreadRequests;

    dispatch({ id: "n-2", title: "Buyurtma sotildi", body: "№10225 · Baraka Shop", category: "order", link: "/orders/10225" });

    await expect(page.getByRole("button", { name: "Bildirishnomalar, 3 ta yangi" })).toBeVisible();
    expect(state.unreadRequests).toBeGreaterThan(unreadBefore);
    const toasts = page.getByRole("region", { name: "Bildirishnomalar", exact: true });
    await expect(toasts.getByText("Buyurtma sotildi", { exact: true })).toBeVisible();
    await expect(toasts.getByText("Buyurtma · №10225 · Baraka Shop")).toBeVisible();
    // Inbox ochiq — yangi qator ro'yxat boshida.
    const content = page.locator("[data-shell-slot=content]");
    const fresh = content.getByText("Buyurtma sotildi").first();
    await expect(fresh).toBeVisible();
    const older = content.getByText("Kun yakuni eslatmasi").first();
    expect((await fresh.boundingBox())!.y).toBeLessThan((await older.boundingBox())!.y);
    expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);

    // 2026-12-21: «Ochish» — avval xabarning o'zi (`/inbox/:id`, to'liq matn), havolaga o'tish — u yerdagi tugma.
    await toasts.getByRole("button", { name: "Ochish" }).click();
    await expect(page).toHaveURL(/\/inbox\/n-2$/);
    const detail = page.getByRole("dialog", { name: "Buyurtma sotildi" });
    await expect(detail.getByText("№10225 · Baraka Shop")).toBeVisible();
    // Backend havolasi `/orders/:id` — buyurtma tafsilotiga (`/orders/edit/:id`) o'tadi, 404 emas (prod 2026-10-23).
    await detail.getByRole("link", { name: "Buyurtmani ochish" }).click();
    await expect(page).toHaveURL(/\/orders\/edit\/10225$/);
    await expect(page.getByRole("heading", { name: "Bu sahifa topilmadi" })).toHaveCount(0);
  });

  test("⭐ TC3: qo'ng'iroqcha menyusidagi bildirishnoma — avval xabarning o'zi, so'ng «Buyurtmani ochish» (404 emas)", async ({ page }) => {
    const { dispatch } = await mockRealtime(page);
    await page.goto("/orders");
    await expect(page.getByRole("button", { name: "Bildirishnomalar, 2 ta yangi" })).toBeVisible({ timeout: 90_000 });

    dispatch({ id: "n-9", title: "Yangi buyurtma", body: "Buyurtma #EL-100095 yaratildi.", category: "order", link: "/orders/95" });
    await page.getByRole("button", { name: "Bildirishnomalar, 3 ta yangi" }).click();
    const panel = page.getByRole("dialog", { name: "Bildirishnomalar" });
    await panel.getByRole("list", { name: "Yangi" }).getByRole("link", { name: /Yangi buyurtma/ }).click();

    await expect(page).toHaveURL(/\/inbox\/n-9$/);
    const detail = page.getByRole("dialog", { name: "Yangi buyurtma" });
    await expect(detail.getByText("Buyurtma #EL-100095 yaratildi.")).toBeVisible();
    await detail.getByRole("link", { name: "Buyurtmani ochish" }).click();
    await expect(page).toHaveURL(/\/orders\/edit\/95$/);
    await expect(page.getByRole("heading", { name: "Bu sahifa topilmadi" })).toHaveCount(0);
  });

  test("⭐ TC3: Inbox qatori — xabar quti ustida ochiladi (ro'yxat orqada), Esc — ro'yxatga; «Buyurtmani ochish» (404 emas)", async ({ page }) => {
    const { dispatch } = await mockRealtime(page);
    await page.goto("/inbox");
    await expect(page.getByRole("button", { name: "Bildirishnomalar, 2 ta yangi" })).toBeVisible({ timeout: 90_000 });

    dispatch({ id: "n-7", title: "Buyurtma qabul qilindi", body: "№10231 · Baraka Shop", category: "order", link: "/orders/10231" });
    const row = page.locator("[data-shell-slot=content]").getByText("Buyurtma qabul qilindi").first();
    await expect(row).toBeVisible();
    await row.click();

    await expect(page).toHaveURL(/\/inbox\/n-7$/);
    const detail = page.getByRole("dialog", { name: "Buyurtma qabul qilindi" });
    await expect(detail).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(detail).toHaveCount(0);

    await row.click();
    await page.getByRole("dialog", { name: "Buyurtma qabul qilindi" }).getByRole("link", { name: "Buyurtmani ochish" }).click();
    await expect(page).toHaveURL(/\/orders\/edit\/10231$/);
    await expect(page.getByRole("heading", { name: "Bu sahifa topilmadi" })).toHaveCount(0);
  });

  test("⭐ TC7: bitta hodisa ikki marta kelsa — xabar bitta", async ({ page }) => {
    const { state } = await mockRealtime(page);
    await page.goto("/inbox");
    await expect.poll(() => state.auth.length, { timeout: 90_000 }).toBe(1);

    const frame = `42/realtime,${JSON.stringify(["notification:new", { id: "n-5", title: "Kassa topshirildi", body: null, category: "finance", link: "/cash-box" }])}`;
    state.sockets[0].send(frame);
    state.sockets[0].send(frame);

    const toasts = page.getByRole("region", { name: "Bildirishnomalar", exact: true });
    await expect(toasts.getByText("Kassa topshirildi", { exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(toasts.getByText("Kassa topshirildi", { exact: true })).toHaveCount(1);
  });

  test("⭐ 2026-12-20: muhim xabar ko'p oddiylar ostida qolsa ham qo'ng'iroqcha panelida birinchi turadi", async ({ page }) => {
    const { dispatch } = await mockRealtime(page, { important: true });
    await page.goto("/inbox");
    await expect(page.getByRole("button", { name: "Bildirishnomalar, 2 ta yangi" })).toBeVisible({ timeout: 90_000 });

    dispatch({ id: "h-1", title: "Filial to'lovi qaytarildi", body: "500 000 so'm", category: "finance", link: "/cash-box", priority: "high" });
    for (let n = 1; n <= 8; n += 1) {
      dispatch({ id: `o-${n}`, title: `Holat ${n}`, body: null, category: "order", link: "/orders/1" });
    }
    await page.getByRole("button", { name: "Bildirishnomalar, 11 ta yangi" }).click();
    const panel = page.getByRole("dialog", { name: "Bildirishnomalar" });
    // 2026-12-21: «Yangi» (o'qilmaganlar) — muhimi birinchi, jami 5 ta; o'qilgani yo'q — «Avvalgilar» chiqmaydi.
    const fresh = panel.getByRole("list", { name: "Yangi" });
    await expect(fresh.getByRole("link")).toHaveCount(5);
    await expect(fresh.getByRole("listitem").first()).toContainText("Filial to'lovi qaytarildi");
    await expect(panel.getByRole("list", { name: "Avvalgilar" })).toHaveCount(0);
    // Panel balandligi oynadan chiqmaydi, ostidagi havola ko'rinadi.
    await expect(panel.getByRole("link", { name: /Barchasini ko'rish/ })).toBeInViewport();
  });

  test("⭐ 2026-12-20: past muhimlik va `id` siz signal — xabar chiqmaydi, ro'yxat yangilanadi; muhimi alohida", async ({ page }) => {
    const { state, dispatch, emit } = await mockRealtime(page, { important: true });
    await page.goto("/inbox");
    await expect(page.getByRole("button", { name: "Bildirishnomalar, 2 ta yangi" })).toBeVisible({ timeout: 90_000 });
    await expect.poll(() => state.auth.length).toBe(1);
    const toasts = page.getByRole("region", { name: "Bildirishnomalar", exact: true });

    dispatch({ id: "l-1", title: "Mayda xabar", body: null, category: "system", link: null, priority: "low" });
    await expect(page.getByRole("button", { name: "Bildirishnomalar, 3 ta yangi" })).toBeVisible();
    const before = state.unreadRequests;
    emit("notification:new", { type: "order.cancelled", category: "order", priority: "low" });
    await expect.poll(() => state.unreadRequests).toBeGreaterThan(before);
    await expect(toasts).toHaveCount(0);

    for (const n of [1, 2]) dispatch({ id: `o-${n}`, title: `Holat ${n}`, body: null, category: "order", link: "/orders/1" });
    dispatch({ id: "h-1", title: "Filial to'lovi qaytarildi", body: null, category: "finance", link: "/cash-box", priority: "high" });
    await expect(toasts.getByText("2 ta yangi bildirishnoma")).toBeVisible();
    await expect(toasts.getByText("Filial to'lovi qaytarildi", { exact: true })).toBeVisible();
  });

  test("⭐ TC4: aloqa uzilsa — sanoq darhol so'raladi (polling zaxirasi) va socket o'zi qayta ulanadi", async ({ page }) => {
    const { state } = await mockRealtime(page);
    await page.goto("/inbox");
    await expect.poll(() => state.auth.length, { timeout: 90_000 }).toBe(1);
    const unreadBefore = state.unreadRequests;

    await state.sockets[0].close({ code: 1006, reason: "network" });

    await expect.poll(() => state.unreadRequests).toBeGreaterThan(unreadBefore);
    await expect.poll(() => state.auth.length, { timeout: 30_000 }).toBe(2);
  });

  test("⭐ TC5: chiqishda socket uziladi va qayta ulanmaydi", async ({ page }) => {
    const { state } = await mockRealtime(page);
    await page.goto("/inbox");
    await expect.poll(() => state.auth.length, { timeout: 90_000 }).toBe(1);

    await page.getByRole("button", { name: /Profil menyusi/ }).first().click();
    await page.getByRole("menuitem", { name: "Chiqish" }).click();
    const confirm = page.getByRole("alertdialog");
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button", { name: "Chiqish" }).click();

    await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
    await expect.poll(() => state.closed).toBeGreaterThanOrEqual(1);
    await page.waitForTimeout(3000);
    expect(state.sockets).toHaveLength(1);
  });
});
