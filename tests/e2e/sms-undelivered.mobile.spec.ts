import { test } from "@playwright/test";
import { checkUndelivered } from "./support/smsUndelivered";

/** «Yetkazilmagan SMS'lar» (2026-12-19 BE-10) — 390px: kartalar, oqib ketish yo'q, tugma barmoqqa yetarli. */
test.describe("SMS — Yetkazilmagan, 390px", () => {
  test("⭐ kartalar: sabab, OTP matni yashirin; «Qayta yuborish» → tasdiq → navbatga", async ({ page }) => {
    await checkUndelivered(page, 390);
  });
});
