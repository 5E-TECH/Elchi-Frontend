import { expect, test } from "@playwright/test";
import { mockCourierHold } from "./support/courierHold";

/**
 * «LIMITDAN OSHGANLAR», 1440px (ega 2026-12-23): /orders sarlavhasidagi tugma («Excelga yuklash» dan oldin) ro'yxatni
 * rejimga o'tkazadi — kuryerda, filialda va Bosh ofisda muddatidan ko'p turgan buyurtmalar; muddat (24 · 48 · 72) va
 * «Qayerda» chiplari, qolgan filtrlar (viloyat …) bilan birga. Eski `/courier-hold` (onXzDc5n) admin uchun shu rejimga
 * yo'naltiradi; /orders dagi «Kuryerda turgan vaqti» filtri o'zgarmagan.
 */
test.describe("Limitdan oshganlar — 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.describe.configure({ timeout: 90_000 });

  test("⭐ superadmin: sarlavhadagi tugma, kuryer + filial + Bosh ofis, chiplar va viloyat filtri", async ({ page }) => {
    const { leaked, listQueries } = await mockCourierHold(page);
    await page.goto("/orders");

    const button = page.getByTestId("orders-overdue-button");
    await expect(button).toBeVisible({ timeout: 60_000 });
    await expect(button).toHaveText("Limitdan oshganlar");
    // Joyi: «Excelga yuklash» va «Bekor qilish sabablari» dan oldin.
    const order = await page
      .locator("[data-testid=orders-overdue-button], button:has-text('Excelga yuklash'), a:has-text('Bekor qilish sabablari')")
      .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim() ?? ""));
    expect(order[0]).toBe("Limitdan oshganlar");
    expect(order.slice(1).some((text) => text.includes("Excelga yuklash"))).toBe(true);

    await button.click();
    await expect(page).toHaveURL(/[?&]overdue=48(&|$)/);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => listQueries.at(-1)?.get("overdue")).toBe("48");
    expect(listQueries.at(-1)?.has("holder")).toBe(false);

    const bar = page.getByTestId("order-overdue-bar");
    await expect(bar).toContainText("Limitdan oshganlar");
    const held = page.getByTestId("order-held-time");
    // 98 · 80 · 60 (filial) · 50 soat — kuryer va filial birga, eng uzoq turgani birinchi.
    await expect(held).toHaveCount(4);
    await expect(held.first()).toContainText("Kuryerda · 98 soat");
    await expect(page.getByTestId("order-held-time").filter({ hasText: "Filialda · 60 soat" })).toHaveCount(1);

    await bar.getByRole("button", { name: "Filialda" }).click();
    await expect(page).toHaveURL(/[?&]holder=BRANCH(&|$)/);
    await expect.poll(() => listQueries.at(-1)?.get("holder")).toBe("BRANCH");
    await expect(held).toHaveCount(1);

    await bar.getByRole("button", { name: /^24 soatdan ko'p/ }).click();
    await expect.poll(() => listQueries.at(-1)?.get("overdue")).toBe("24");
    expect(listQueries.at(-1)?.get("holder")).toBe("BRANCH");

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(leaked).toEqual([]);
  });

  test("⭐ rejim boshqa filtrlar bilan birga: viloyat URL'dan so'rovga, yopilsa rejim so'rovdan ketadi", async ({ page }) => {
    const { listQueries } = await mockCourierHold(page);
    await page.goto("/orders?overdue=48&orderRegionId=2");

    await expect.poll(() => listQueries.at(-1)?.get("overdue"), { timeout: 60_000 }).toBe("48");
    expect(listQueries.at(-1)?.get("region_id")).toBe("2");
    await expect(page.getByTestId("order-held-time")).toHaveCount(1);
    await expect(page.getByTestId("order-held-time")).toContainText("Filialda · 60 soat");

    await page.getByRole("button", { name: "«Limitdan oshganlar» ni yopish" }).click();
    await expect.poll(() => listQueries.at(-1)?.has("overdue")).toBe(false);
    expect(listQueries.at(-1)?.get("region_id")).toBe("2");
    await expect(page.getByTestId("order-overdue-bar")).toHaveCount(0);
  });

  test("⭐ eski /courier-hold admin uchun «Limitdan oshganlar» ga yo'naltiradi; «Kuryerda turgan vaqti» filtri ishlaydi", async ({ page }) => {
    const { listQueries } = await mockCourierHold(page);
    await page.goto("/courier-hold");
    await expect(page).toHaveURL(/\/orders\?overdue=72&holder=COURIER$/, { timeout: 60_000 });
    await expect.poll(() => listQueries.at(-1)?.get("overdue")).toBe("72");
    expect(listQueries.at(-1)?.get("holder")).toBe("COURIER");

    await page.goto("/orders?courier_hold=over_72");
    await expect.poll(() => listQueries.at(-1)?.get("courier_hold")).toBe("over_72");
    const chip = page.getByRole("button", { name: /Kuryerda turgan vaqti/ }).last();
    await expect(chip).toBeVisible();
    await chip.click();
    await expect.poll(() => listQueries.at(-1)?.has("courier_hold")).toBe(false);
  });
});
