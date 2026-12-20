import { expect, type Page, type Route } from "@playwright/test";

/**
 * Bekor qilinganlarni marketga topshirish (`/new-orders/cancelled/:marketId`) e2e — soxta backend.
 * Biznes qoida: marketga topshirish FAQAT market QR skanerlangach (yoki PIN kod kiritilgach) — topshirish tokeni
 * olinadi; QR / kod hech narsani avtomatik tanlamaydi va yubormaydi. SKAN = TOPSHIRISH (ega qarori 2026-11-15,
 * BeePost naqshi): ruxsat ichida har buyurtma skani alohida `POST …/handover { order_ids: [id] }` (backend ruxsatni
 * ko'p marta qabul qiladi), qator ro'yxatdan chiqib «Topshirildi» ga o'tadi; buzilgan buyurtma QR — «QR buzilganini
 * tasdiqlash» oynasi → «Qo'lda topshirish» (sabab — enum kodi).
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
const wrap = (data: unknown) => ({ statusCode: 200, message: "ok", data });

export const MARKET_QR = "MCR-201-e2e-0001";
/** zkRab9M2 (BG6): market QR oynasidagi 6 xonali kod (boshidagi nol — kod qismi). */
export const MARKET_PIN = "042917";
export const CANCELLED_ORDERS = [
  ["10235", "Malika Yusupova", 96000],
  ["10220", "Dilfuza Hasanova", 245000],
  ["10213", "Kamron Islomov", 420000],
].map(([id, name, total]) => ({
  id,
  status: "cancelled",
  where_deliver: "center",
  total_price: total,
  paid_amount: 0,
  to_be_paid: 0,
  createdAt: "2026-10-05T08:00:00.000Z",
  comment: null,
  address: null,
  qr_code_token: `tok-${id}`,
  items: [{ id: `i-${id}`, product_id: "p1", quantity: 1, product: { id: "p1", name: "Qishki shapka" } }],
  customer: { id: `c-${id}`, name, phone_number: "+998901112233" },
  district: { id: "d1", name: "Sergeli tumani", region: { id: "r1", name: "Toshkent sh." } },
  market: { id: "201", name: "Baraka Shop", cancelled_handover_qr_required: true },
}));

export type HandoverBody = {
  order_ids: string[];
  authorization_token?: string;
  manual_overrides?: unknown;
  /** Belgilab topshirish (2026-12-08). */
  selected?: boolean;
  admin_override?: { reason: string; comment?: string };
};

export const mockCancelledApi = async (page: Page) => {
  const leaked: string[] = [];
  const scanned: string[] = [];
  const pins: Array<{ market_id: string; pin: string }> = [];
  const handovers: HandoverBody[] = [];
  await page.context().route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === ORIGIN) return route.continue();
    if (!/api\.elchipochta\.uz|:3004$/.test(url.host)) return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = url.pathname.replace(/^\//, "");
    if (path === "auth/my-profile") {
      return reply(route, wrap({ id: "1", role: "superadmin", name: "Bosh admin", status: "active" }));
    }
    // Haqiqiy backend kabi: topshirilgani endi «bekor, HQ'da» emas — ro'yxat yangilansa kelmaydi.
    if (path === "orders/markets/201/cancelled") {
      const handed = new Set(handovers.flatMap((body) => body.order_ids));
      return reply(route, wrap(CANCELLED_ORDERS.filter((order) => !handed.has(order.id))));
    }
    if (path === "scan/market-cancelled" && request.method() === "POST") {
      const body = request.postDataJSON() as { qr_token?: string; market_id?: string; pin?: string };
      // Kod yo'li (`{ market_id, pin }`): to'g'ri kod — QR bilan bir xil ruxsat; noto'g'ri — 400 + qolgan urinishlar.
      if (body.pin !== undefined) {
        pins.push({ market_id: String(body.market_id), pin: body.pin });
        if (body.pin !== MARKET_PIN) {
          const remaining = Math.max(0, 5 - pins.filter((item) => item.pin !== MARKET_PIN).length);
          return reply(
            route,
            {
              statusCode: 400,
              message: `Kod noto‘g‘ri — yana ${remaining} ta urinish qoldi`,
              data: {
                reason: remaining === 0 ? "market_cancelled_pin_blocked" : "market_cancelled_pin_invalid",
                details: { remaining_attempts: remaining, max_attempts: 5 },
              },
            },
            400,
          );
        }
        return reply(route, wrap({ authorization_token: "auth-pin-e2e", remaining_seconds: 300, method: "pin" }));
      }
      scanned.push(String(body.qr_token));
      return reply(route, wrap({ authorization_token: "auth-e2e", remaining_seconds: 300, method: "qr" }));
    }
    if (path === "orders/markets/201/cancelled/handover" && request.method() === "POST") {
      handovers.push(request.postDataJSON() as HandoverBody);
      return reply(route, wrap({ ok: true }));
    }
    if (request.method() !== "GET") {
      leaked.push(`${request.method()} ${path}`);
      return reply(route, { message: "e2e: yozish taqiqlangan" }, 403);
    }
    return reply(route, wrap([]));
  });
  await page.addInitScript(() => {
    const far = Date.now() + 86_400_000;
    window.sessionStorage.setItem("accessToken", "e2e.local.token");
    window.sessionStorage.setItem(
      "authSessionMetadata",
      JSON.stringify({ accessTokenExpiresAt: far, refreshTokenExpiresAt: far, refreshTokenWarnAt: far }),
    );
  });
  return { leaked, scanned, pins, handovers };
};

export const openHandover = async (page: Page) => {
  await page.goto("/new-orders/cancelled/201");
  await expect(page.getByRole("heading", { level: 1, name: "Baraka Shop" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Kamron Islomov")).toBeVisible();
};

/** USB skaner — klaviatura kabi tez yozadi va Enter bosadi (maydonda emas, sahifada). */
export const usbScan = async (page: Page, value: string) => {
  await page.keyboard.type(value, { delay: 10 });
  await page.keyboard.press("Enter");
};

/** Hali topshirilmaganlar kartasi (jadval yoki telefonda kartalar). */
export const pendingCard = (page: Page) =>
  page.getByRole("region", { name: "Bekor qilingan buyurtmalarni topshirish" });

/** Ro'yxatdagi buyurtma: jadvalda «№10235» havolasi, telefon kartasida «№10235 · tuman · sana». */
export const pendingOrder = (page: Page, id: string) => pendingCard(page).getByText(new RegExp(`№EL-${Number(id) + 100_000}(?!\\d)`));

/**
 * Buyurtma QR'larini birma-bir skanerlaydi: har biri O'SHA ZAHOTI topshiriladi — ro'yxatdan chiqadi va «Topshirildi»
 * kartasiga o'tadi (ega qarori 2026-11-15). `handovers` berilsa — har skan alohida so'rov ekani ham tekshiriladi.
 */
export const scanOrders = async (page: Page, ids: readonly string[], handovers?: HandoverBody[]) => {
  for (const id of ids) {
    const before = handovers?.length ?? 0;
    await usbScan(page, `tok-${id}`);
    await expect(pendingOrder(page, id)).toHaveCount(0);
    await expect(page.getByTestId("handed-over-card").getByText(new RegExp(`№EL-${Number(id) + 100_000}(?!\\d)`)).first()).toBeVisible();
    if (handovers) {
      expect(handovers.length).toBe(before + 1);
      expect(handovers.at(-1)!.order_ids).toEqual([id]);
    }
  }
};
