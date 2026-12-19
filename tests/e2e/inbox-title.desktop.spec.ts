import { expect, test } from "@playwright/test";
import { setupShellSession } from "./support/shellSession";

/**
 * 17HWafL7 + 2026-12-19 (FE-7) — `/inbox` sarlavhasi hamma rolda «Bildirishnomalar» (faqat shaxsiy quti); yon
 * menyudagi «Xabar yuborish» (`/notifications`) quti ochilganda faol emas, quti sahifasida yuborish havolalari yo'q.
 */
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });

const CASES = [
  { role: "superadmin", title: "Bildirishnomalar" },
  { role: "admin", title: "Bildirishnomalar" },
  { role: "market", title: "Bildirishnomalar" },
  { role: "courier", title: "Bildirishnomalar" },
];

for (const { role, title } of CASES) {
  test(`⭐ ${role}: sarlavha «${title}»`, async ({ page }) => {
    const { leaked } = await setupShellSession(page, role, "Sinov");
    await page.goto("/inbox");
    const heading = page
      .locator("[data-shell-slot=content]")
      .getByRole("heading", { level: 1, name: title, exact: true });
    await expect(heading).toBeVisible({ timeout: 60_000 });
    if (role === "superadmin" || role === "admin") {
      // 17HWafL7: /inbox ochilganda yon menyudagi «Xabar yuborish» (/notifications) faol EMAS.
      const sendLink = page
        .getByRole("navigation", { name: "Asosiy bo'limlar" })
        .getByRole("link", { name: "Xabar yuborish" });
      await expect(sendLink).toBeVisible();
      await expect(sendLink).not.toHaveAttribute("aria-current", /.+/);
      // 2026-12-19 (FE-7): quti sahifasida yuborish / SMS havolalari yo'q — ular «Xabar yuborish» bo'limida.
      const content = page.locator("[data-shell-slot=content]");
      await expect(content.getByRole("link", { name: "Xabar yuborish" })).toHaveCount(0);
      await expect(content.getByRole("link", { name: "SMS" })).toHaveCount(0);
    }
    expect(leaked).toEqual([]);
  });
}
