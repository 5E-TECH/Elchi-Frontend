import { expect, test, type Page } from "@playwright/test";
import { mockIncomingApi, openIncoming, OTHER_ORDER, scanCard, scanToken } from "./support/incomingBatch";
import { mockNewOrdersCameraApi, openMarket } from "./support/newOrdersCamera";
import { closeReceive, expectReceiveClosedAlert, expectTheme, noHorizontalScroll, serveSuperadminTheme } from "./support/receiveCutoff";

/**
 * «Kun tartibi» (Ops, 2026-11-10), 1440px: yaratilgan buyurtmalarni qabul qilish chegarasi o'tgan — market yangi
 * buyurtmalarida va kiruvchi posilkalarda ogohlantirish (chegara va ochilish vaqti), «Qabul qilish» o'chiq, qabul
 * so'rovi ketmaydi (backend ham `409 ORDER_RECEIVE_CLOSED`). Kiruvchi posilkalarda skan serverga ketadi (chegaraga
 * bo'ysunmaydigan hamkor qopi qabul qilinadi), qolganini server rad etadi va sababi ko'rsatiladi.
 */
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}.png`, fullPage: true });
};

test.use({ viewport: { width: 1440, height: 900 } });

test.describe("Qabul chegarasi o'tgan — 1440px", () => {
  test.describe.configure({ timeout: 90_000 });

  for (const theme of ["light", "dark"] as const) {
    test(`⭐ ${theme}: market yangi buyurtmalari — ogohlantirish, tanlansa ham «Qabul qilish» o'chiq`, async ({ page }) => {
      const { leaked, received } = await mockNewOrdersCameraApi(page);
      await serveSuperadminTheme(page, theme);
      await closeReceive(page);
      await openMarket(page);
      await expectTheme(page, theme);

      await expectReceiveClosedAlert(page, "market-orders-receive-closed");
      // Sukut — hammasi tanlangan (ega 2026-12-20); qabul yopiq bo'lgani uchun tugma baribir o'chiq.
      await expect(page.getByRole("button", { name: "Tanlovni bekor qilish" }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: /^Qabul qilish — \d+ ta buyurtma$/ })).toBeDisabled();
      expect(await noHorizontalScroll(page)).toBe(true);
      await shot(page, `receive-closed-market-1440-${theme}`);
      expect(received).toEqual([]);
      expect(leaked).toEqual([]);
    });

    test(`⭐ ${theme}: kiruvchi posilkalar — ogohlantirish; skan serverga ketadi, rad etilsa sababi ko'rsatiladi`, async ({ page }) => {
      const { leaked, received } = await mockIncomingApi(page);
      await serveSuperadminTheme(page, theme);
      await closeReceive(page);
      await openIncoming(page);
      await expectTheme(page, theme);

      await expectReceiveClosedAlert(page, "incoming-receive-closed");
      // Skanerlash = qabul (2026-12-09): kunlik chegaraga bo'ysunmaydigan hamkor qopi qabul qilinadi, qolganini
      // server `409 ORDER_RECEIVE_CLOSED` bilan rad etadi — frontend o'zi to'xtatmaydi.
      const cors = {
        "access-control-allow-origin": "http://127.0.0.1:4173",
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET,POST,OPTIONS",
      };
      await page.route("**/orders/external/receive-by-scan", (route) =>
        route.request().method() === "OPTIONS"
          ? route.fulfill({ status: 204, headers: cors })
          : route.fulfill({
              status: 409,
              contentType: "application/json",
              headers: cors,
              body: JSON.stringify({ statusCode: 409, code: "ORDER_RECEIVE_CLOSED", message: "Bugungi qabul vaqti tugadi (16:00)." }),
            }),
      );
      await scanToken(page, OTHER_ORDER.qr_code_token);
      await expect(scanCard(page).getByRole("listitem").filter({ hasText: "№1251199 — qabul qilinmadi" })).toBeVisible();
      await expect(page.getByRole("button", { name: /^Qabul qilish/ })).toHaveCount(0);
      expect(await noHorizontalScroll(page)).toBe(true);
      await shot(page, `receive-closed-incoming-1440-${theme}`);
      expect(received).toEqual([]);
      expect(leaked).toEqual([]);
    });
  }
});
