import { expect, test, type Page, type Route } from "@playwright/test";
import { rawWarehouse } from "../../src/test/warehouseFixtures";
import { setupShellSession } from "./support/shellSession";

/**
 * «Ombordan ketadigan buyurtmalar» (filial menejeri, ombor tafsiloti) — ombor e2e 2026-12-17: 1024 px da yon menyu
 * ochiq bo'lsa kontent ~700 px, jadval esa 756 px edi — «Holat» ustuni ~60 px yonga surilardi (jadval ichida
 * aylantirish kerak edi). Endi `xl` (1280 px) dan tor ekranda kataklar zich, mijoz ismi, tuman va sana ikki qatorga
 * tushadi; 1280 px dan boshlab avvalgidek bir qatorda. Ma'lumot ataylab uzun (ism, tuman, «Filialda — qaytgan»).
 */
const WAREHOUSE = rawWarehouse();
const STOCK = {
  warehouse: { id: "3", name: WAREHOUSE.name, status: "ACTIVE" },
  data: [],
  total: 0,
  page: 1,
  limit: 20,
  facets: { levels: { all: 0, ok: 0, low: 0, out: 0 }, markets: [] },
};
const order = (id: string, status: string, name: string, product: string, extra: Record<string, unknown> = {}) => ({
  id,
  status,
  fulfillment_source: "WAREHOUSE",
  warehouse: { id: "3", name: WAREHOUSE.name, branch_id: "11" },
  createdAt: "2026-12-16T09:05:00Z",
  customer: { id: `c${id}`, name, phone_number: "+998901234567" },
  market: { id: "121", name: "Baraka Shop" },
  district: { id: "45", name: "Kattaqo'rg'on tumani" },
  items: [{ id: `i${id}`, product_id: "142", quantity: 1, product: { id: "142", name: product } }],
  ...extra,
});
const COURIER = { holder_type: "COURIER", holder_courier_id: "77", courier_id: "77", courier: { id: "77", name: "Jasur Tursunov" } };
const ROWS = [
  order("10244", "received", "Dilnoza Karimova", "Simsiz quloqchin", { holder_type: "BRANCH" }),
  order("10237", "waiting", "Abdulaziz Rahmonberdiyev", "Kir yuvish mashinasi 7 kg", COURIER),
  order("10236", "on the road", "Malika Yusupova", "Termos 1 l", COURIER),
  order("10235", "waiting", "Sevara Tursunova", "Elektr choynak", { holder_type: "BRANCH", courier_id: null, courier: null }),
];

const openCard = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await setupShellSession(page, "manager", "Dilshod Usmonov", {}, {
    branch_id: "11",
    branch: { id: "11", name: "Samarqand filiali", type: "REGIONAL" },
  });
  const origin = new URL(test.info().project.use.baseURL!).origin;
  const cors = {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
  };
  const reply = (route: Route, body: unknown) =>
    route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
  await page.route(/\/(warehouses|orders)(\/[^?]*)?(\?.*)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.fallback();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = url.pathname.replace(/^\//, "");
    if (path === "warehouses/3") return reply(route, WAREHOUSE);
    if (path === "warehouses/3/stock") return reply(route, STOCK);
    if (path === "orders") return reply(route, { data: ROWS, total: ROWS.length, page: 1, limit: 10 });
    return route.fallback();
  });
  await page.goto("/warehouses/3");
  const table = page.getByRole("table", { name: "Ombordan ketadigan buyurtmalar" });
  await expect(table.getByText("Abdulaziz Rahmonberdiyev")).toBeVisible({ timeout: 60_000 });
  return table;
};

/** Jadval o'z o'ramiga (`overflow-x-auto`) sig'adimi va kerakli kataklar bir qatordami. */
const measure = (table: ReturnType<Page["getByRole"]>) =>
  table.evaluate((element) => {
    const wrap = element.parentElement as HTMLElement;
    const headers = Array.from(element.querySelectorAll("thead th"));
    const column = (name: string) => headers.findIndex((th) => th.textContent?.trim() === name);
    const cell = (index: number) => element.querySelectorAll("tbody tr")[1]?.children[index] as HTMLElement;
    const nameLine = cell(column("Mijoz"))?.querySelector("span > span") as HTMLElement;
    const status = headers[column("Holat")]?.getBoundingClientRect();
    return {
      table: element.scrollWidth,
      wrap: wrap.clientWidth,
      statusInside: status ? status.right <= wrap.getBoundingClientRect().right + 0.5 : false,
      name: getComputedStyle(nameLine).whiteSpace,
      district: getComputedStyle(cell(column("Tuman"))).whiteSpace,
      created: getComputedStyle(cell(column("Yaratilgan"))).whiteSpace,
    };
  });

test.describe("Ombordan ketadigan buyurtmalar — kenglik (menejer, desktop)", () => {
  test.describe.configure({ timeout: 90_000 });

  test("1024 px, yon menyu ochiq — jadval kartaga sig'adi, «Holat» yonga surilmaydi", async ({ page }) => {
    const table = await openCard(page, 1024);
    await expect(page.getByRole("navigation").first()).toBeVisible();
    const m = await measure(table);
    expect(m.table, `jadval ${m.table} px, o'rami ${m.wrap} px`).toBeLessThanOrEqual(m.wrap);
    expect(m.statusInside).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect([m.name, m.district, m.created]).toEqual(["normal", "normal", "normal"]);
  });

  for (const width of [1280, 1440]) {
    test(`${width} px — avvalgidek: ism, tuman va sana bir qatorda, jadval sig'adi`, async ({ page }) => {
      const table = await openCard(page, width);
      const m = await measure(table);
      expect(m.table).toBeLessThanOrEqual(m.wrap);
      expect([m.name, m.district, m.created]).toEqual(["nowrap", "nowrap", "nowrap"]);
    });
  }
});
