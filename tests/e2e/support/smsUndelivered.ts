import { expect, type Page, type Route } from "@playwright/test";

/**
 * «Yetkazilmagan SMS'lar» (2026-12-19 tekshiruv BE-10) — soxta backend va tekshiruvlar (1440 va 390 px).
 * Yagona yozuv — `POST …/undelivered/41/retry` (soxta javob); boshqa har qanday yozish — 403 va test yiqiladi.
 */
const ORIGIN = "http://127.0.0.1:4173";
const cors = {
  "access-control-allow-origin": ORIGIN,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
};
const reply = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });

const now = new Date();
const ITEM = {
  id: "41",
  to: "+998901112233",
  message_class: "transactional",
  template_code: "order.delivered",
  text: "Buyurtmangiz #1252 yetkazildi. Rahmat, Elchi pochta xizmati!",
  reason: "not_delivered",
  attempts: 1,
  created_at: new Date(now.getTime() - 60 * 60_000).toISOString(),
  sent_at: new Date(now.getTime() - 59 * 60_000).toISOString(),
  campaign_id: null,
  notification_id: "9",
  retried_id: null,
  retryable: true,
  not_retryable_reason: null,
};
const ITEMS = [
  ITEM,
  {
    ...ITEM,
    id: "42",
    to: "+998907776655",
    message_class: "security",
    template_code: "otp.login",
    text: null,
    reason: "provider_error",
    retryable: false,
    not_retryable_reason: "security",
  },
  {
    ...ITEM,
    id: "43",
    to: "+998935554433",
    message_class: "promo",
    text: "Yangi yil chegirmasi: barcha yetkazishlar 20% arzon!",
    reason: "maybe_delivered",
    retryable: false,
    not_retryable_reason: "reason",
  },
];

export const mockUndeliveredApi = async (page: Page) => {
  const writes: string[] = [];
  const leaked: string[] = [];
  await page.context().route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === ORIGIN) return route.continue();
    if (!/api\.elchipochta\.uz|:3004$/.test(url.host)) return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = url.pathname.replace(/^\//, "");
    if (path === "auth/my-profile") {
      return reply(route, { statusCode: 200, data: { id: "1", role: "superadmin", name: "Bosh admin", status: "active" } });
    }
    if (path === "notifications/sms/undelivered") {
      return reply(route, {
        statusCode: 200,
        data: { items: ITEMS, meta: { page: 1, limit: 20, total: ITEMS.length, totalPages: 1 } },
      });
    }
    if (request.method() === "POST" && path === "notifications/sms/undelivered/41/retry") {
      writes.push(path);
      return reply(route, { statusCode: 200, data: { id: "78", retried_from: "41", scheduled_at: null, cost: 95 } });
    }
    if (request.method() !== "GET") {
      leaked.push(`${request.method()} ${path}`);
      return reply(route, { message: "e2e: yozish taqiqlangan" }, 403);
    }
    return reply(route, { statusCode: 200, data: [] });
  });
  await page.addInitScript(() => {
    const far = Date.now() + 86_400_000;
    window.sessionStorage.setItem("accessToken", "e2e.local.token");
    window.sessionStorage.setItem(
      "authSessionMetadata",
      JSON.stringify({ accessTokenExpiresAt: far, refreshTokenExpiresAt: far, refreshTokenWarnAt: far }),
    );
  });
  return { writes, leaked };
};

/** Tab ochiladi, OTP matni yashirin, faqat ruxsat etilgan qatorda tugma; qayta yuborish → tasdiq → POST → xabar. */
export const checkUndelivered = async (page: Page, width: 1440 | 390) => {
  const { writes, leaked } = await mockUndeliveredApi(page);
  await page.goto("/notifications/sms?tab=undelivered");
  await expect(page.getByRole("tab", { name: "Yetkazilmagan" })).toHaveAttribute("aria-selected", "true");
  const body = page.locator("body");
  await expect(body).toContainText("Operator yetkazmadi");
  await expect(body).toContainText("Maxfiy (kod yoki parol) — ko'rsatilmaydi");
  await expect(body).toContainText("Javob kelmadi — yetgan bo'lishi mumkin");
  await expect(body).not.toContainText("otp.login");

  const retryButtons = page.getByRole("button", { name: /qayta yuborish$/i });
  await expect(retryButtons).toHaveCount(1);
  const button = retryButtons.first();
  await expect(button).toHaveAccessibleName("+998 90 111 22 33 raqamiga qayta yuborish");

  if (width === 390) {
    // Telefonda: sahifa eniga sig'adi, tugma barmoq uchun yetarli (≥ 40 px balandlik).
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }

  await button.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("SMS qayta yuborilsinmi?");
  await expect(dialog).toContainText("+998 90 111 22 33");
  await dialog.getByRole("button", { name: "Qayta yuborish" }).click();
  await expect(page.getByText("SMS navbatga qo'yildi").first()).toBeVisible();
  expect(writes).toEqual(["notifications/sms/undelivered/41/retry"]);
  expect(leaked).toEqual([]);
};
