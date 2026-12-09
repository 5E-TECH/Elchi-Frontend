import { expect, test, type Page } from "@playwright/test";
import { BATCH_ORDERS, BATCH_TOKEN, mockIncomingApi, openIncoming, scanCard, scanToken } from "./support/incomingBatch";

/**
 * Skanerlash = qabul (ega 2026-12-09: «btn bilan emas»), 1440px. Qop QR'i — qopdagi hamma posilka bitta skanda
 * qabul qilinadi, posilka QR'i — shu posilka. «Qabul qilish» tugmasi va belgilash yo'q. Soxta backend.
 */
test.describe("Kiruvchi posilkalar — skanerlash bilan qabul, 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.describe.configure({ timeout: 90_000 });

  test("⭐ qop tokeni → bitta so'rov, «Qop: 6 ta posilka qabul qilindi»; tugma yo'q", async ({ page }) => {
    const { leaked, received } = await mockIncomingApi(page);
    await openIncoming(page);
    await expect(page.getByRole("button", { name: /^Qabul qilish/ })).toHaveCount(0);

    await scanToken(page, BATCH_TOKEN);

    await expect(scanCard(page).getByRole("listitem").filter({ hasText: "Qop: 6 ta posilka qabul qilindi" })).toBeVisible();
    await expect(page.getByTestId("incoming-received-count")).toHaveText("6");
    expect(received).toEqual([[BATCH_TOKEN]]);
    expect(leaked).toEqual([]);
  });

  test("⭐ rQX8TqRV: KATTA harfli va kirill tartibidagi token — serverga asl token ketadi", async ({ page }) => {
    const { received } = await mockIncomingApi(page);
    await openIncoming(page);
    const [upper, cyrillic] = BATCH_ORDERS;

    await scanToken(page, upper.qr_code_token.toUpperCase());
    await expect(scanCard(page).getByRole("listitem").filter({ hasText: "№1251162 — qabul qilindi" })).toBeVisible();
    // `2afcc394ca289bf23aee44d1` rus tartibida: a → ф, b → и, c → с, d → в, e → у, f → а.
    await scanToken(page, cyrillic.qr_code_token.replace(/[a-f]/g, (char) => "фисвуа"["abcdef".indexOf(char)]));
    await expect(scanCard(page).getByRole("listitem").filter({ hasText: "№1251163 — qabul qilindi" })).toBeVisible();

    expect(received).toEqual([[upper.qr_code_token], [cyrillic.qr_code_token]]);
  });

  /** Haqiqiy skaner kabi: fokus qayerda bo'lsa, o'sha yerga harflar va Enter. */
  const usbScan = async (page: Page, token: string) => {
    await page.keyboard.type(token);
    await page.keyboard.press("Enter");
  };

  test("⭐ eo3eeJxs: fokus maydonda bo'lmasa ham skan tutiladi va darhol qabul qilinadi", async ({ page }) => {
    const { received } = await mockIncomingApi(page);
    await openIncoming(page);

    await page.getByRole("heading", { level: 1 }).click();
    await expect(page.getByPlaceholder("QR kodni skanerlang yoki kiriting...")).not.toBeFocused();
    await usbScan(page, BATCH_ORDERS[0].qr_code_token);

    await expect(scanCard(page).getByRole("listitem").filter({ hasText: "№1251162 — qabul qilindi" })).toBeVisible();
    expect(received).toEqual([[BATCH_ORDERS[0].qr_code_token]]);
  });

  test("⭐ eo3eeJxs: «USB skaner tayyor» — faqat tinglaganda; modalda va boshqa maydonda skan ushlanmaydi", async ({ page }) => {
    const { received } = await mockIncomingApi(page);
    await openIncoming(page);
    const badge = page.getByText("USB skaner tayyor");
    await expect(badge).toBeVisible();

    await page.getByRole("heading", { level: 1 }).click();
    await expect(badge).toBeVisible();

    // Modal: «?» — tezkor tugmalar oynasi.
    await page.keyboard.type("?");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(badge).toBeHidden();
    await page.keyboard.type(BATCH_ORDERS[0].qr_code_token);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(badge).toBeVisible();

    // Boshqa maydon: yuqoridagi qidiruv.
    await page.keyboard.press("Control+k");
    await expect(badge).toBeHidden();
    await page.keyboard.type(BATCH_ORDERS[0].qr_code_token);
    expect(received).toEqual([]);
  });
});
