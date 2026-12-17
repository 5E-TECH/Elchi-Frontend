import { expect, test } from "@playwright/test";
import { BRANCH_ID, MARKET_ID, marketTransferHandlers } from "./support/marketTransfer";
import { setupShellSession } from "./support/shellSession";

/**
 * (2026-12-17, Dilshod; maket tasdiqlangan) «Marketga o'tkazma» qarshi tomoni (desktop, 1440): superadmin filial
 * kassasidagi o'tkazma tafsilotida — «Qaysi marketga» (market + telefon, kiritgan xodim emas), market kassasidagi
 * o'sha o'tkazmada — «Kimdan tushdi» (filial + menejer); ikkala oynada summa bir xil. Faqat o'qish (`leaked`).
 */
test.use({ viewport: { width: 1440, height: 900 } });

test("superadmin: filial kassasida «Qaysi marketga», market kassasida «Kimdan tushdi», summa bir xil", async ({ page }) => {
  const { leaked } = await setupShellSession(page, "superadmin", "Shodiyor Ergashev", marketTransferHandlers());

  await page.goto(`/payments/cash-detail/${BRANCH_ID}?type=branch`);
  await page.getByRole("button", { name: /^Filialdan marketga o'tkazma/ }).first().click();
  const branchDialog = page.getByRole("dialog", { name: "Chiqim operatsiyasi" });
  await expect(branchDialog).toContainText("Operatsiyalar tarixi · #48812");
  await expect(branchDialog.locator("[data-history-amount]")).toHaveText("−1 200 000so'm");
  const toMarket = branchDialog.locator("dd", { has: page.locator("[data-history-transfer-market]") });
  await expect(toMarket).toContainText("Baraka Shop");
  await expect(toMarket).toContainText("Market");
  await expect(toMarket).toContainText("+998 90 123 45 67");
  await expect(branchDialog.getByText("Qaysi marketga", { exact: true })).toBeVisible();
  await expect(branchDialog.getByText("Qayerga", { exact: true })).toHaveCount(0);
  await expect(branchDialog).not.toContainText("Shodiyor Ergashev");
  await branchDialog.getByRole("button", { name: "Yopish" }).last().click();
  await expect(branchDialog).toHaveCount(0);

  await page.goto(`/payments/cash-detail/${MARKET_ID}?type=market`);
  await page.getByRole("button", { name: /^Market to'lovi/ }).first().click();
  const marketDialog = page.getByRole("dialog", { name: "Chiqim operatsiyasi" });
  await expect(marketDialog).toContainText("Operatsiyalar tarixi · #48815");
  await expect(marketDialog.locator("[data-history-amount]")).toHaveText("−1 200 000so'm");
  const from = marketDialog.locator("dd", { has: page.locator("[data-history-transfer-from='branch']") });
  await expect(from).toContainText("Buxoro filiali");
  await expect(from).toContainText("Filial");
  await expect(from).toContainText("Menejer: Akmal Karimov");
  await expect(from).toContainText("+998 91 555 12 34");
  await expect(marketDialog.getByText("Kimdan tushdi", { exact: true })).toBeVisible();
  await expect(marketDialog.getByText("Qayerga", { exact: true })).toHaveCount(0);

  expect(leaked).toEqual([]);
});
