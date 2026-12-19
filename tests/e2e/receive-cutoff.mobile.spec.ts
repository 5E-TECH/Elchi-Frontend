import { expect, test, type Page } from "@playwright/test";
import { mockIncomingApi, openIncoming, OTHER_ORDER, scanCard, scanToken } from "./support/incomingBatch";
import { mockNewOrdersCameraApi, openMarket } from "./support/newOrdersCamera";
import { closeReceive, expectReceiveClosedAlert, expectTheme, noHorizontalScroll, serveSuperadminTheme } from "./support/receiveCutoff";

/**
 * «Kun tartibi» (Ops, 2026-11-10), 390px: qabul chegarasi o'tgan — ogohlantirish ekranga sig'adi (matn o'raladi),
 * gorizontal toshish yo'q, «Qabul qilish» (telefonda pastki panelda / sarlavhada) o'chiq, qabul so'rovi ketmaydi.
 */
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}.png`, fullPage: true });
};

const fitsScreen = async (page: Page, testId: string) => {
  const box = (await page.getByTestId(testId).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
};

test.describe("Qabul chegarasi o'tgan — 390px", () => {
  test.describe.configure({ timeout: 90_000 });

  for (const theme of ["light", "dark"] as const) {
    test(`⭐ ${theme}: market yangi buyurtmalari — ogohlantirish sig'adi, «Qabul qilish» o'chiq`, async ({ page }) => {
      const { leaked, received } = await mockNewOrdersCameraApi(page);
      await serveSuperadminTheme(page, theme);
      await closeReceive(page);
      await openMarket(page);
      await expectTheme(page, theme);

      await expectReceiveClosedAlert(page, "market-orders-receive-closed");
      await fitsScreen(page, "market-orders-receive-closed");
      // Sukut — hammasi tanlangan (ega 2026-12-20); qabul yopiq bo'lgani uchun tugma baribir o'chiq.
      await expect(page.getByRole("button", { name: "Tanlovni bekor qilish" }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: /^Qabul qilish — \d+ ta/ })).toBeDisabled();
      expect(await noHorizontalScroll(page)).toBe(true);
      await shot(page, `receive-closed-market-390-${theme}`);
      expect(received).toEqual([]);
      expect(leaked).toEqual([]);
    });

    test(`⭐ ${theme}: kiruvchi posilkalar — ogohlantirish sig'adi; skan serverga ketadi, rad etilsa sababi ko'rsatiladi`, async ({ page }) => {
      const { leaked, received } = await mockIncomingApi(page);
      await serveSuperadminTheme(page, theme);
      await closeReceive(page);
      await openIncoming(page);
      await expectTheme(page, theme);

      await expectReceiveClosedAlert(page, "incoming-receive-closed");
      await fitsScreen(page, "incoming-receive-closed");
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
      await shot(page, `receive-closed-incoming-390-${theme}`);
      expect(received).toEqual([]);
      expect(leaked).toEqual([]);
    });
  }
});
