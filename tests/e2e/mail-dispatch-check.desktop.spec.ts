import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Trello ZQ5cb1KC (1-bosqich): Bosh ofis registratori pochtani jo'natadi — tanlov faqat QR skan bilan, skanerlanmagan
 * buyurtma sababsiz qolib ketmaydi. Soxta backend: pochta №2601 (`new`, Sirdaryo), 3 buyurtma; №10303 avvalgi
 * jo'natishda «Keyingi qop bilan» sababi bilan qoldirilgan (`left_behind`).
 */
const ORIGIN = "http://127.0.0.1:4173";
const POST_ID = "2601";
const cors = {
  "access-control-allow-origin": ORIGIN,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
};
const reply = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });

const REGION = { id: "12", name: "Sirdaryo" };
const order = (id: string, name: string, leftBehind: unknown = null) => ({
  id,
  createdAt: "2026-12-24T06:00:00.000Z",
  updatedAt: "2026-12-24T06:00:00.000Z",
  market_id: "m1",
  customer_id: `c${id}`,
  product_quantity: 1,
  where_deliver: "address",
  total_price: 120000,
  to_be_paid: 120000,
  paid_amount: 0,
  status: "received",
  qr_code_token: `tok-${id}`,
  customer: { id: `c${id}`, name, phone_number: "+998901112233" },
  market: { id: "m1", name: "Test Market" },
  district: { id: "5", name: "Guliston sh.", region_id: REGION.id, region: REGION },
  region: REGION,
  items: [],
  left_behind: leftBehind,
});

const ORDERS = [
  order("10301", "Mijoz Bir"),
  order("10302", "Mijoz Ikki"),
  order("10303", "Mijoz Uch", {
    order_id: "10303",
    reason: "next_bag",
    note: null,
    first_left_at: "2026-12-24T07:30:00.000Z",
  }),
];

type DispatchBody = {
  destination_branch_id?: string;
  order_ids?: string[];
  scanned_order_ids?: string[];
  manual_order_ids?: string[];
  left_behind?: { order_ids: string[]; reason: string; note?: string };
};

const mockApi = async (page: Page) => {
  const dispatched: DispatchBody[] = [];
  const leaked: string[] = [];
  await page.context().route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === ORIGIN) return route.continue();
    if (!/api\.elchipochta\.uz|:3004$/.test(url.host)) return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = url.pathname.replace(/^\//, "");

    if (path === "auth/my-profile") {
      return reply(route, {
        statusCode: 200,
        data: {
          id: "9",
          role: "registrator",
          name: "Bosh ofis registratori",
          status: "active",
          branch: { id: "1", name: "Bosh ofis", type: "HQ" },
          branch_id: "1",
          settings: { appearance: { theme: "light", themeChosen: true } },
        },
      });
    }
    if (path === `post/orders/${POST_ID}`) {
      return reply(route, {
        statusCode: 200,
        message: "ok",
        data: {
          allOrdersByPostId: ORDERS,
          homeOrders: { homeOrders: 0, homeOrdersTotalPrice: 0 },
          centerOrders: { centerOrders: 0, centerOrdersTotalPrice: 0 },
          post: {
            id: POST_ID,
            status: "new",
            region_id: REGION.id,
            region: REGION,
            qr_code_token: `qr-post-${POST_ID}`,
            order_quantity: ORDERS.length,
            createdAt: "2026-12-26T06:00:00.000Z",
          },
        },
      });
    }
    if (path === "branches/dispatch-destinations") {
      return reply(route, {
        statusCode: 200,
        data: {
          items: [
            {
              id: "15",
              name: "Sirdaryo filiali",
              type: "REGIONAL",
              status: "active",
              has_manager: true,
              phone_number: "+998903009002",
              region: REGION,
              region_id: REGION.id,
            },
          ],
          total: 1,
          page: 1,
          limit: 10,
        },
      });
    }
    if (path === `branches/posts/${POST_ID}/courier-destinations`) {
      return reply(route, {
        statusCode: 200,
        data: { post_id: POST_ID, region_id: REGION.id, is_hq_region: false, couriers: [], carrier_lookup_failed: false },
      });
    }
    if (request.method() === "POST" && path === `branches/posts/${POST_ID}/dispatch`) {
      const body = request.postDataJSON() as DispatchBody;
      dispatched.push(body);
      return reply(route, {
        statusCode: 200,
        message: "ok",
        data: {
          order_ids: body.order_ids,
          left_behind_order_ids: body.left_behind?.order_ids ?? [],
          left_behind_reason: body.left_behind?.reason ?? null,
          destination_posts: [],
        },
      });
    }
    if (request.method() !== "GET") {
      leaked.push(`${request.method()} ${path}`);
      return reply(route, { message: "e2e: yozish taqiqlangan" }, 403);
    }
    return reply(route, { statusCode: 200, data: [] });
  });
  await page.addInitScript(() => {
    window.localStorage.setItem("theme", "light");
    window.localStorage.setItem("theme-version", "2");
    const far = Date.now() + 86_400_000;
    window.sessionStorage.setItem("accessToken", "e2e.local.token");
    window.sessionStorage.setItem(
      "authSessionMetadata",
      JSON.stringify({ accessTokenExpiresAt: far, refreshTokenExpiresAt: far, refreshTokenWarnAt: far }),
    );
  });
  return { dispatched, leaked };
};

/** USB skaner: tez yozish + Enter. */
const usbScan = async (page: Page, value: string) => {
  await page.keyboard.type(value, { delay: 10 });
  await page.keyboard.press("Enter");
};

test.describe("Bosh ofis jo'natishi: skanerlanmaganlar jim qolib ketmaydi (ZQ5cb1KC) — desktop", () => {
  test.describe.configure({ timeout: 90_000 });

  test("⭐ TC4/TC6/TC1/TC2/TC5: faqat skan bilan tanlov, qoldirilgan tepada, sabab bilan jo'natish, natija xabari", async ({ page }) => {
    const { dispatched, leaked } = await mockApi(page);
    await page.goto(`/mails/${POST_ID}`);
    const table = page.getByRole("table", { name: "Pochtadagi buyurtmalar" });
    await expect(table).toBeVisible({ timeout: 60_000 });

    // TC6: avval qoldirilgan buyurtma ro'yxat tepasida, sababi va sanasi bilan; ustida izoh.
    await expect(page.getByTestId("mail-left-behind-notice")).toContainText("1 ta buyurtma avvalgi jo'natishda");
    await expect(table.getByRole("row").nth(1)).toContainText("Mijoz Uch");
    await expect(table.getByTestId("post-order-left-behind")).toContainText("Qoldirilgan: Keyingi qop bilan");

    // TC4: «Barchasini tanlash» yo'q; tanlanmagan qatorda belgi o'chiq, qator bosilsa tanlanmaydi.
    await expect(page.getByRole("button", { name: /Barchasini tanlash/ })).toHaveCount(0);
    await expect(table.getByRole("checkbox", { name: "№EL-110301 — tanlash uchun QR'ni skanerlang" })).toBeDisabled();
    await table.getByText("Mijoz Bir").click();
    await expect(page.getByRole("button", { name: "Pochtani jo'natish — 0 ta" })).toBeDisabled();

    await usbScan(page, "tok-10301");
    await usbScan(page, "tok-10302");
    await expect(table.getByRole("checkbox", { name: "№EL-110301 ni tanlovdan chiqarish" })).toBeChecked();
    await page.getByRole("button", { name: "Pochtani jo'natish — 2 ta" }).click();

    // TC1/TC2: taqqoslash oynasi; sababsiz jo'natib bo'lmaydi.
    const check = page.getByRole("dialog", { name: "1 ta buyurtma skanerlanmadi" });
    await expect(check.getByTestId("dispatch-check-summary")).toHaveText("Pochtada 3 · skanerlandi 2 · skanerlanmadi 1");
    await expect(check.getByTestId("dispatch-check-left")).toContainText("№EL-110303");
    const submit = check.getByRole("button", { name: "1 tasini qoldirib jo'natish" });
    await expect(submit).toBeDisabled();
    await check.getByRole("radio", { name: "Posilka topilmadi" }).check();
    await submit.click();

    const destination = page.getByRole("dialog", { name: "Manzilni tanlang" });
    await destination.getByRole("radio", { name: /Sirdaryo filiali/ }).check();
    await destination.getByRole("button", { name: "Filialga jo'natish — 2 ta" }).click();

    await expect.poll(() => dispatched.length).toBe(1);
    expect(dispatched[0]).toMatchObject({
      destination_branch_id: "15",
      order_ids: ["10301", "10302"],
      scanned_order_ids: ["10301", "10302"],
      manual_order_ids: [],
      left_behind: { order_ids: ["10303"], reason: "not_found" },
    });

    // TC5: natija yopilguncha turadi.
    const result = page.getByTestId("mail-dispatch-result");
    await expect(result).toContainText("2 ta jo'natildi · 1 ta Bosh ofisda qoldi");
    await expect(result).toContainText("Qoldi (Posilka topilmadi): №EL-110303.");
    await result.getByRole("button", { name: "Yopish" }).click();
    await expect(result).toHaveCount(0);
    expect(leaked).toEqual([]);
  });

  test("⭐ TC3: hammasi skanerlangan — taqqoslash oynasisiz to'g'ridan-to'g'ri manzil oynasi", async ({ page }) => {
    const { dispatched } = await mockApi(page);
    await page.goto(`/mails/${POST_ID}`);
    await expect(page.getByRole("table", { name: "Pochtadagi buyurtmalar" })).toBeVisible({ timeout: 60_000 });

    for (const id of ["10301", "10302", "10303"]) await usbScan(page, `tok-${id}`);
    await page.getByRole("button", { name: "Pochtani jo'natish — 3 ta" }).click();

    const destination = page.getByRole("dialog", { name: "Manzilni tanlang" });
    await expect(destination).toBeVisible();
    await expect(page.getByTestId("dispatch-check-summary")).toHaveCount(0);
    await destination.getByRole("radio", { name: /Sirdaryo filiali/ }).check();
    await destination.getByRole("button", { name: "Filialga jo'natish — 3 ta" }).click();

    await expect.poll(() => dispatched.length).toBe(1);
    expect(dispatched[0].left_behind).toBeUndefined();
    expect(dispatched[0].scanned_order_ids).toEqual(["10301", "10302", "10303"]);
    await expect(page.getByTestId("mail-dispatch-result")).toHaveCount(0);
  });
});
