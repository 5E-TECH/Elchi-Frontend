import { expect, test } from "@playwright/test";
import { mockCourierFilters } from "./support/courierFilters";

/**
 * BRAUZER TARJIMASI — ILOVA TILIGA O'TISH TAKLIFI (2026-12-16, ega: «Ha, taklif qilsin»). 390px, telefon tili ruscha.
 *
 * Shikoyat: kuryer telefonida Chrome o'zbekcha sahifani ruschaga tarjima qilgan, buyurtmaga kirganda «Kutilmagan
 * xato». Chrome tarjimani boshlaganda `<html>` ga `translated-ltr` qo'yadi — test shu belgini qo'yadi (haqiqiy
 * tarjima xizmati yo'q). Taklif ruscha, «Открыть на русском» → ilova ruscha, sozlama serverga yoziladi,
 * qayta yuklangandan keyin ham ruscha (`SettingsSync` eski tilni qaytarmaydi), `<html lang="ru">`.
 */
test.use({ locale: "ru-RU" });

const ORIGIN = process.env.E2E_ORIGIN ?? "http://127.0.0.1:4173";
const cors = {
  "access-control-allow-origin": ORIGIN,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
};

test.describe("Brauzer tarjimasi — ilova tiliga o'tish taklifi (390px, ruscha telefon)", () => {
  test.describe.configure({ timeout: 90_000 });

  test("tarjima boshlansa — ruscha taklif; «Открыть на русском» → ilova ruscha, sozlama serverda", async ({ page }) => {
    const { leaked } = await mockCourierFilters(page);
    // Serverdagi sozlama: PATCH saqlanadi, profil o'shani qaytaradi (qayta yuklashdan keyin SettingsSync o'qiydi).
    let settings: Record<string, unknown> | undefined;
    const settingsWrites: unknown[] = [];
    await page.context().route(/api\.elchipochta\.uz\/auth\/my-(profile|settings)$/, async (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (request.method() === "PATCH") {
        const body = request.postDataJSON() as { settings: Record<string, unknown> };
        settings = body.settings;
        settingsWrites.push(body.settings);
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: cors,
        body: JSON.stringify({
          statusCode: 200,
          data: { id: "26", role: "courier", name: "Kuryer", status: "active", ...(settings ? { settings } : {}) },
        }),
      });
    });

    await page.goto("/orders");
    const nav = page.getByRole("navigation", { name: /Asosiy bo'limlar|Основные разделы/ }).last();
    await expect(page.locator("html")).toHaveAttribute("lang", "uz");
    const offer = page.locator("[data-translate-offer]");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
    await expect(offer).toHaveCount(0);

    // Chrome tarjimani boshladi.
    await page.evaluate(() => document.documentElement.classList.add("translated-ltr"));
    await expect(offer).toBeVisible();
    await expect(offer).toContainText("Страница переведена браузером.");
    await expect(offer).toHaveAttribute("translate", "no");
    const switchButton = offer.getByRole("button", { name: "Открыть на русском" });
    const box = (await switchButton.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(32);
    expect(box.x + box.width).toBeLessThanOrEqual(390);

    await Promise.all([page.waitForEvent("load"), switchButton.click()]);

    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    await expect(nav.getByText("Заказы")).toBeVisible({ timeout: 60_000 });
    await expect(offer).toHaveCount(0);
    expect(settingsWrites).toEqual([expect.objectContaining({ appearance: expect.objectContaining({ language: "ru" }) })]);
    expect(await page.evaluate(() => localStorage.getItem("app-language"))).toBe("ru");
    expect(leaked).toEqual([]);
  });

  test("«Не сейчас» — taklif yopiladi, til o'zgarmaydi va qayta yuklanganda yana chiqmaydi", async ({ page }) => {
    const { leaked } = await mockCourierFilters(page);
    await page.goto("/orders");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
    const offer = page.locator("[data-translate-offer]");

    await page.evaluate(() => document.documentElement.classList.add("translated-ltr"));
    await offer.getByRole("button", { name: "Не сейчас" }).click();
    await expect(offer).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("lang", "uz");

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => document.documentElement.classList.add("translated-ltr"));
    await page.waitForTimeout(500);
    await expect(offer).toHaveCount(0);
    expect(leaked).toEqual([]);
  });
});
