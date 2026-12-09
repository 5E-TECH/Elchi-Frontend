import { expect, test } from "@playwright/test";
import {
  BATCH_ORDERS,
  BATCH_REF,
  BATCH_TOKEN,
  mockIncomingApi,
  openIncoming,
  OTHER_ORDER,
  scanToken,
} from "./support/incomingBatch";

/** DamKku7C — chala qop, 390px: ogohlantirish va qop skani natijasi ekranga sig'adi (tasdiq oynasi yo'q). */
test.describe.configure({ timeout: 90_000 });

test("⭐ ogohlantirish, kartadagi «5/6» va qop skani natijasi ekranga sig'adi", async ({ page }) => {
  await mockIncomingApi(page, {
    items: () => [...BATCH_ORDERS.slice(1), OTHER_ORDER],
    batches: [
      {
        external_batch_token: BATCH_TOKEN,
        external_batch_ref: BATCH_REF,
        external_batch_size: 6,
        received_count: 0,
        pending_count: 5,
      },
    ],
  });
  await openIncoming(page);

  const alert = page.getByRole("region", { name: "1 ta qop chala keldi" });
  await expect(alert).toContainText("hamkor 6 ta dedi, 5 tasi keldi");
  const box = (await alert.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await expect(page.getByText("5/6", { exact: false }).first()).toBeVisible();

  await scanToken(page, BATCH_TOKEN);
  // Skanerlash = qabul (2026-12-09): tasdiq varag'i yo'q, natija sariq xabar va u ekranga sig'adi.
  const entry = page
    .getByLabel("Skanerlash", { exact: true })
    .getByRole("listitem")
    .filter({ hasText: `Qop ${BATCH_REF}: 5/6 qabul qilindi — 1 tasi yetishmaydi` });
  await expect(entry).toBeVisible();
  const entryBox = (await entry.boundingBox())!;
  expect(entryBox.x + entryBox.width).toBeLessThanOrEqual(390);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
