import { test } from "@playwright/test";
import { checkUndelivered } from "./support/smsUndelivered";

/** «Yetkazilmagan SMS'lar» (2026-12-19 BE-10) — 1440px. Tekshiruvlar va soxta backend — `support/smsUndelivered.ts`. */
test.describe("SMS — Yetkazilmagan, 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("⭐ jadval: sabab, OTP matni yashirin; «Qayta yuborish» → tasdiq → navbatga", async ({ page }) => {
    await checkUndelivered(page, 1440);
  });
});
