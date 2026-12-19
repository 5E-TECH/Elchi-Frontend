import { expect, test, type Page } from "@playwright/test";
import { asInstalledApp, customerName, goToPage, openListState, userName, warehouseName } from "./support/listState";

/**
 * Ega 2026-12-19: ro'yxatda filtr, qidiruv va sahifa bilan topilgan narsaning ichiga kirib orqaga qaytilsa, hammasi
 * tozalanib 1-sahifadan boshlanardi. Endi ro'yxat holati URL'da: sahifadagi «←», brauzer «Orqaga»si va o'rnatilgan
 * ilovadagi yuqori panel tugmalari ro'yxatni avvalgi filtri, qidiruvi va sahifasi bilan ochadi. 1440px, soxta API.
 */
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 60_000 });

const main = (page: Page) => page.locator("[data-shell-slot=content]");
const historyGroup = (page: Page) => page.getByRole("group", { name: "Sahifalar tarixi" });

test("⭐ foydalanuvchilar: rol + qidiruv → 3-sahifa → ichiga → «←» va brauzer «Orqaga»", async ({ page }) => {
  const { listQueries, leaked } = await openListState(page);
  await page.goto("/all-users?role=courier");
  await expect(main(page).getByText(userName(1), { exact: true })).toBeVisible({ timeout: 60_000 });
  const search = main(page).getByRole("searchbox", { name: "Foydalanuvchilarni qidirish" });
  await search.fill("xodim");
  await expect(page).toHaveURL(/[?&]search=xodim\b/);
  await goToPage(page, 3);
  const listUrl = page.url();

  const expectList = async () => {
    await expect(page).toHaveURL(listUrl);
    await expect(main(page).getByText(userName(21), { exact: true })).toBeVisible();
    await expect(main(page).getByText(userName(1), { exact: true })).toHaveCount(0);
    await expect(search).toHaveValue("xodim");
    const last = listQueries.users.at(-1)!;
    expect([last.get("role"), last.get("search"), last.get("page")]).toEqual(["courier", "xodim", "3"]);
  };
  await expectList();

  const openDetail = async () => {
    await main(page).getByText(userName(21), { exact: true }).click();
    await expect(page).toHaveURL(/\/all-users\/21$/);
    await expect(main(page).getByRole("heading", { name: userName(21) })).toBeVisible();
  };
  await openDetail();
  await main(page).getByRole("link", { name: /Foydalanuvchilar/ }).first().click();
  await expectList();

  await openDetail();
  await page.goBack();
  await expectList();

  // Yon menyudan ochilgan bo'lim — toza ro'yxat.
  await page.getByRole("navigation", { name: "Asosiy bo'limlar" }).getByRole("link", { name: "Foydalanuvchilar" }).click();
  await expect(page).toHaveURL(/\/all-users$/);
  await expect(main(page).getByText(userName(1), { exact: true })).toBeVisible();
  await expect(search).toHaveValue("");
  expect(leaked).toEqual([]);
});

test("⭐ buyurtmalar: holat filtri → 3-sahifa → buyurtma → «Orqaga»", async ({ page }) => {
  const { listQueries, leaked } = await openListState(page);
  await page.goto("/orders?status=waiting");
  await expect(main(page).getByText(customerName(1), { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await goToPage(page, 3);
  const listUrl = page.url();
  const first = (3 - 1) * Number(listQueries.orders.at(-1)!.get("limit")) + 1;
  await main(page).getByText(customerName(first), { exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/orders/edit/${first}$`));

  await main(page).getByRole("button", { name: /^(Orqaga|Buyurtmalar)/ }).first().click();
  await expect(page).toHaveURL(listUrl);
  await expect(main(page).getByText(customerName(first), { exact: true }).first()).toBeVisible();
  const last = listQueries.orders.at(-1)!;
  expect([last.get("status"), last.get("page")]).toEqual(["waiting", "3"]);
  expect(leaked).toEqual([]);
});

test("⭐ omborlar: holat + qidiruv → 3-sahifa → ombor → «←»", async ({ page }) => {
  const { listQueries, leaked } = await openListState(page);
  await page.goto("/warehouses");
  await expect(main(page).getByText(warehouseName(1), { exact: true })).toBeVisible({ timeout: 60_000 });
  await main(page).getByRole("group", { name: "Holat bo'yicha" }).getByRole("button", { name: /^Faol/ }).click();
  const search = main(page).getByRole("searchbox", { name: /^Omborlarni nomi/ });
  await search.fill("ombor");
  await expect(page).toHaveURL(/[?&]search=ombor\b/);
  await goToPage(page, 3);
  const listUrl = page.url();
  const first = (3 - 1) * Number(listQueries.warehouses.at(-1)!.get("limit")) + 1;
  await main(page).getByText(warehouseName(first), { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/warehouses/${first}$`));
  await main(page).getByRole("link", { name: /Omborlar/ }).first().click();
  await expect(page).toHaveURL(listUrl);
  await expect(main(page).getByText(warehouseName(first), { exact: true })).toBeVisible();
  await expect(search).toHaveValue("ombor");
  const last = listQueries.warehouses.at(-1)!;
  expect([last.get("status"), last.get("search"), last.get("page")]).toEqual(["ACTIVE", "ombor", "3"]);
  expect(leaked).toEqual([]);
});

test("⭐ o'rnatilgan ilova: yuqori paneldagi «Orqaga» / «Oldinga» — filtr bilan, F5 dan keyin ham", async ({ page }) => {
  await asInstalledApp(page);
  await openListState(page);
  await page.goto("/all-users?role=courier");
  await expect(main(page).getByText(userName(1), { exact: true })).toBeVisible({ timeout: 60_000 });
  const back = historyGroup(page).getByRole("button", { name: "Orqaga" });
  const forward = historyGroup(page).getByRole("button", { name: "Oldinga" });
  await expect(back).toBeDisabled();
  await expect(forward).toBeDisabled();

  await goToPage(page, 3);
  const listUrl = page.url();
  await main(page).getByText(userName(21), { exact: true }).click();
  await expect(page).toHaveURL(/\/all-users\/21$/);
  await page.reload();
  await expect(main(page).getByRole("heading", { name: userName(21) })).toBeVisible({ timeout: 60_000 });
  await expect(forward).toBeDisabled();
  await back.click();
  await expect(page).toHaveURL(listUrl);
  await expect(main(page).getByText(userName(21), { exact: true })).toBeVisible();

  // Klaviatura bilan ham.
  await forward.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/all-users\/21$/);
  await expect(forward).toBeDisabled();
});

test("oddiy brauzer oynasida yuqori panelda «Orqaga» / «Oldinga» yo'q", async ({ page }) => {
  await openListState(page);
  await page.goto("/all-users");
  await expect(main(page).getByText(userName(1), { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(historyGroup(page)).toHaveCount(0);
});
