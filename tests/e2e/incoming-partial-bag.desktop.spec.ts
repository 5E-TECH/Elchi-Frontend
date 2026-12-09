import { expect, test, type Page } from "@playwright/test";
import { BATCH_ORDERS, BATCH_REF, BATCH_TOKEN, mockIncomingApi, openIncoming, OTHER_ORDER, scanCard, scanToken } from "./support/incomingBatch";

/**
 * DamKku7C — chala qop, 1440px. Hamkor 6 ta dedi, 5 tasi keldi. Sonlar backenddan (`meta.batches`), frontend o'zi
 * sanamaydi. Skanerlash = qabul (2026-12-09): tasdiq oynasi yo'q, xabar sariq. Maket `superadmin-neworders-incoming-scan-partial`.
 */
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const PARTIAL = BATCH_ORDERS.slice(1);
const META = {
  external_batch_token: BATCH_TOKEN,
  external_batch_ref: BATCH_REF,
  external_batch_size: 6,
  received_count: 0,
  pending_count: 5,
};
const alertRegion = (page: Page) => page.getByRole("region", { name: "1 ta qop chala keldi" });

test("⭐ chala qop: ogohlantirish, «5/6»; qop QR'i darhol qabul qiladi — sariq «5/6 — 1 tasi yetishmaydi», tasdiq oynasi yo'q", async ({ page }) => {
  const { leaked, received } = await mockIncomingApi(page, {
    items: () => [...PARTIAL, OTHER_ORDER],
    batches: [META],
  });
  await openIncoming(page);

  await expect(alertRegion(page)).toContainText(`Qop ${BATCH_REF} — hamkor 6 ta dedi, 5 tasi keldi`);
  await expect(page.getByText("5/6", { exact: false })).toHaveCount(5);

  await scanToken(page, BATCH_TOKEN);
  const entry = scanCard(page).getByRole("listitem").filter({ hasText: `Qop ${BATCH_REF}: 5/6 qabul qilindi — 1 tasi yetishmaydi` });
  await expect(entry).toBeVisible();
  await expect(entry).toHaveAttribute("data-tone", "warning");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(received).toEqual([[BATCH_TOKEN]]);
  expect(leaked).toEqual([]);
});

test("⭐ qop to'liq: ogohlantirish yo'q, «6/6», yashil xabar", async ({ page }) => {
  const { received } = await mockIncomingApi(page, { batches: [{ ...META, pending_count: 6 }] });
  await openIncoming(page);

  await expect(page.getByText("6/6", { exact: false })).toHaveCount(6);
  await expect(page.getByRole("region", { name: /qop chala keldi/ })).toHaveCount(0);

  await scanToken(page, BATCH_TOKEN);
  const entry = scanCard(page).getByRole("listitem").filter({ hasText: "Qop: 6 ta posilka qabul qilindi" });
  await expect(entry).toBeVisible();
  await expect(entry).toHaveAttribute("data-tone", "success");
  expect(received).toEqual([[BATCH_TOKEN]]);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("⭐ ilgari qabul qilingan a'zo kamomad emas: 1 + 5 = 6/6", async ({ page }) => {
  await mockIncomingApi(page, {
    items: () => [...PARTIAL, OTHER_ORDER],
    batches: [{ ...META, received_count: 1 }],
  });
  await openIncoming(page);
  await expect(page.getByText("6/6", { exact: false })).toHaveCount(5);
  await expect(page.getByRole("region", { name: /qop chala keldi/ })).toHaveCount(0);
});

test("⭐ hamkor hajmni aytmagan: ogohlantirish va belgi yo'q", async ({ page }) => {
  await mockIncomingApi(page, {
    items: () => PARTIAL.map((order) => ({ ...order, external_batch_size: null })),
    batches: [{ ...META, external_batch_size: null }],
  });
  await openIncoming(page);
  await expect(page.getByRole("region", { name: /qop chala keldi/ })).toHaveCount(0);
  await expect(page.getByText(/\d\/\d/)).toHaveCount(0);
});

test("⭐ `meta.batches` yo'q (eski backend): frontend o'zi sanamaydi", async ({ page }) => {
  await mockIncomingApi(page, { items: () => [...PARTIAL, OTHER_ORDER] });
  await openIncoming(page);
  await expect(page.getByRole("region", { name: /qop chala keldi/ })).toHaveCount(0);
  await expect(page.getByText(/\d\/\d/)).toHaveCount(0);
});
