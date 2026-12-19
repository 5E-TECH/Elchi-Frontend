import { expect, test } from "@playwright/test";
import { mockActivityLogsApi, openActivityLogs } from "./support/activityLogs";
import { mockShipmentsApi, openShipments, shipmentRows } from "./support/integrationShipments";

/**
 * Ega 2026-12-19 («har qanday page'da»): filtr, sahifa va tab xotirada turgan qolgan ro'yxatlar ham URL'ga o'tdi.
 * Bu yerda uning ikki shakli: ichki tabli sahifadagi ro'yxat (integratsiya posilkalari) va filtrlari ko'p jurnal.
 * 1440px, soxta API; asosiy ro'yxatlar — `list-state-back.desktop.spec.ts`.
 */
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 60_000 });

test("⭐ integratsiya posilkalari: filtr → buyurtma → «Orqaga» — filtr joyida; boshqa tab toza ochiladi", async ({ page }) => {
  const { leaked, requests } = await mockShipmentsApi(page);
  await openShipments(page);
  await page.getByRole("button", { name: /Nomuvofiqlik/ }).click();
  await expect(shipmentRows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/[?&]status=mismatch\b/);
  const listUrl = page.url();

  await shipmentRows(page).first().getByRole("link", { name: "#1252" }).click();
  await expect(page).toHaveURL(/\/orders\/edit\/1252$/);
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(shipmentRows(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Nomuvofiqlik/ })).toHaveAttribute("aria-pressed", "true");
  expect(requests.filter((request) => request.startsWith("GET integrations/7/shipments")).at(-1)).toContain("filter=mismatch");

  // Boshqa tab — o'z filtri bilan, posilkalarnikisiz.
  await page.getByRole("tab", { name: /Hodisalar/ }).click();
  await expect(page).toHaveURL(/\?t=log$/);
  expect(leaked).toEqual([]);
});

test("⭐ faoliyat jurnali: «Amal» filtri F5 va «Orqaga» dan keyin ham joyida, menyudan — toza", async ({ page }) => {
  const { leaked } = await mockActivityLogsApi(page);
  await openActivityLogs(page);
  const table = page.getByRole("table", { name: "Faoliyat jurnali yozuvlari" });
  const action = page.getByRole("combobox", { name: "Amal" });
  await action.click();
  await page.getByRole("listbox", { name: "Amal" }).getByRole("option", { name: "Qo'lda chiqim" }).click();
  await expect(table.getByRole("row")).toHaveCount(2);
  const listUrl = page.url();

  await page.reload();
  await expect(table.getByRole("row")).toHaveCount(2, { timeout: 60_000 });
  await expect(action).toContainText("Qo'lda chiqim");

  const menu = page.getByRole("navigation", { name: "Asosiy bo'limlar" });
  await menu.getByRole("link", { name: "Bosh sahifa" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(table.getByRole("row")).toHaveCount(2);

  await menu.getByRole("link", { name: "Faoliyat jurnali" }).click();
  await expect(page).toHaveURL(/\/activity-logs$/);
  await expect(table.getByRole("row")).toHaveCount(5);
  expect(leaked).toEqual([]);
});
