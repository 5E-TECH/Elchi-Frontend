import { expect, test } from "@playwright/test";
import { MARKET_ID, marketTransferHandlers } from "./support/marketTransfer";
import { setupShellSession } from "./support/shellSession";

/**
 * (2026-12-17) «Marketga o'tkazma» qarshi tomoni, telefon 390: market kassasidagi o'tkazma tafsiloti pastki varaqada
 * «Kimdan tushdi» — filial, menejer va telefon to'liq ko'rinadi, gorizontal toshish yo'q.
 */
test("telefon: market kassasida «Kimdan tushdi» sig'adi, toshish yo'q", async ({ page }) => {
  const { leaked } = await setupShellSession(page, "superadmin", "Shodiyor Ergashev", marketTransferHandlers());

  await page.goto(`/payments/cash-detail/${MARKET_ID}?type=market`);
  await page.getByRole("button", { name: /^Market to'lovi/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Chiqim operatsiyasi" });
  const from = dialog.locator("dd", { has: page.locator("[data-history-transfer-from='branch']") });
  await expect(from).toContainText("Buxoro filiali");
  await expect(from).toContainText("Menejer: Akmal Karimov");
  const phone = from.getByText("+998 91 555 12 34", { exact: true });
  await expect(phone).toBeVisible();
  // Telefon qatori kesilmaydi: matn o'z qutisiga sig'adi va oyna ichida.
  const fits = await phone.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return node.scrollWidth <= node.clientWidth + 1 && box.right <= window.innerWidth;
  });
  expect(fits).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(leaked).toEqual([]);
});
