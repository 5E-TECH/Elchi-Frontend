import { expect, test } from "@playwright/test";
import { BATCH_TOKEN, mockIncomingApi, openIncoming, scanCard, scanToken } from "./support/incomingBatch";

/** Skanerlash = qabul, 390px: qop skani natijasi ekranga sig'adi, tugma yo'q, gorizontal skroll yo'q. */
test.describe("Kiruvchi posilkalar — qop skani, 390px", () => {
  test.describe.configure({ timeout: 90_000 });

  test("qop tokeni → darhol qabul; xabar ekranga sig'adi, gorizontal skroll yo'q", async ({ page }) => {
    const { leaked, received } = await mockIncomingApi(page);
    await openIncoming(page);

    await scanToken(page, BATCH_TOKEN);

    const note = scanCard(page).getByRole("listitem").filter({ hasText: "Qop: 6 ta posilka qabul qilindi" });
    await expect(note).toBeVisible();
    const box = (await note.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await expect(page.getByRole("button", { name: /^Qabul qilish/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(received).toEqual([[BATCH_TOKEN]]);
    expect(leaked).toEqual([]);
  });
});
