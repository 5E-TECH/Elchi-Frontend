import { expect, test, type Page } from "@playwright/test";
import { mockStatusCountsApi, STATUS_COUNTS } from "./support/ordersStatusCounts";

/**
 * Ega 2026-12-09 (BeePost kabi): Telegram botda yaratilgan buyurtma market guruhida tasdiqlanguncha `created` —
 * Elchi xodimlari ko'rmaydi. Market «Tasdiqlanmagan» tabida ko'radi va tanlab tasdiqlaydi
 * (`POST /orders/market-confirm`). 1440px, kunduzgi / tungi. Barcha ma'lumot soxta.
 */

const ORIGIN = process.env.E2E_ORIGIN ?? "http://127.0.0.1:4173";
const norm = (text: string) => text.replace(/[\s\u00a0\u202f]+/g, " ").trim();

const pending = (id: string, name: string) => ({
  id,
  qr_code_token: `tok-${id}`,
  createdAt: "2026-12-09T08:00:00.000Z",
  created_at: "2026-12-09T08:00:00.000Z",
  status: "created",
  total_price: 189000,
  to_be_paid: 0,
  paid_amount: 0,
  where_deliver: "address",
  product_quantity: 1,
  post_id: null,
  market: { id: "37", name: "TEST market" },
  customer: { name, phone_number: "+998907421836" },
  district: { name: "Termiz tumani", region: { name: "Surxondaryo" } },
  region: { name: "Surxondaryo" },
  items: [],
});

const setup = async (page: Page, theme: "light" | "dark") => {
  const { state, leaked } = await mockStatusCountsApi(page, "market", { theme });
  state.orders = [pending("10401", "Sevara Tursunova"), pending("10402", "Dilnoza Karimova")];
  state.counts = { ...STATUS_COUNTS, by_status: { ...STATUS_COUNTS.by_status, created: 2 } };
  const confirmBodies: unknown[] = [];
  // Keyin qo'shilgan route ustun — faqat shu yozish so'rovi ruxsat etiladi.
  await page.context().route("**/orders/market-confirm", async (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": ORIGIN,
          "access-control-allow-credentials": "true",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "POST,OPTIONS",
        },
      });
    }
    const body = route.request().postDataJSON() as { order_ids: string[] };
    confirmBodies.push(body);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true" },
      body: JSON.stringify({
        statusCode: 200,
        message: "success",
        data: { results: body.order_ids.map((order_id) => ({ order_id, ok: true, status: "new" })) },
      }),
    });
  });
  return { leaked, confirmBodies };
};

test.describe("Buyurtmalar — «Tasdiqlanmagan» tabi (market, 1440)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.describe.configure({ timeout: 120_000 });

  for (const theme of ["light", "dark"] as const) {
    test(`⭐ market (${theme}): tab soni, izoh, tanlab «Tasdiqlash»`, async ({ page }) => {
      const { leaked, confirmBodies } = await setup(page, theme);
      await page.goto("/orders?status=created");
      await expect(page.getByRole("heading", { level: 1, name: "Buyurtmalar" })).toBeVisible({ timeout: 60_000 });

      const tabs = page.getByRole("tablist", { name: "Holat bo'yicha" });
      await expect.poll(async () => (await tabs.getByRole("tab").allInnerTexts()).map(norm).slice(0, 2)).toEqual([
        "Barchasi 1 248",
        "Tasdiqlanmagan 2",
      ]);
      await expect(tabs.getByRole("tab", { selected: true })).toHaveText(/^Tasdiqlanmagan/);
      await expect(page.getByRole("note").filter({ hasText: "market guruhida tasdiqlanishini kutmoqda" })).toBeVisible();

      await page.getByRole("checkbox", { name: "Sahifadagi tasdiqlanmagan buyurtmalarni tanlash" }).check();
      const bar = page.getByRole("region", { name: "Tanlangan buyurtmalar" });
      await expect(bar).toContainText("2 ta buyurtma tanlandi");
      await bar.getByRole("button", { name: "Tasdiqlash" }).click();

      await expect(
        page.getByRole("region", { name: "Bildirishnomalar" }).getByText("2 ta buyurtma tasdiqlandi — Elchi qabuliga yuborildi"),
      ).toBeVisible();
      expect(confirmBodies).toEqual([{ order_ids: ["10401", "10402"], decision: "confirm" }]);
      expect(leaked).toEqual([]);
    });
  }
});
