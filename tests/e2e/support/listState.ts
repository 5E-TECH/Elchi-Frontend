import { expect, test, type Page, type Route } from "@playwright/test";
import { rawWarehouse } from "../../../src/test/warehouseFixtures";
import { ORDER_96 } from "./orderDetail";
import { setupShellSession } from "./shellSession";

/**
 * Ro'yxat holati «Orqaga» da saqlanadi (ega 2026-12-19) — soxta backend: buyurtmalar, foydalanuvchilar va omborlar
 * so'ralgan `page` / `limit` bo'yicha qator qaytaradi, shuning uchun qaysi sahifa ochilgani ekrandan ko'rinadi.
 * `listQueries` — ro'yxat so'rovlari: qaytilganda aynan o'sha filtr va sahifa so'ralganini tekshirish uchun.
 */
const TOTAL = 240;

const range = (url: URL, fallback: number) => {
  const page = Number(url.searchParams.get("page") ?? 1);
  const limit = Number(url.searchParams.get("limit") ?? fallback);
  const from = (page - 1) * limit;
  return { page, limit, numbers: Array.from({ length: Math.max(0, Math.min(limit, TOTAL - from)) }, (_, i) => from + i + 1) };
};

export const userName = (n: number) => `Xodim ${n}`;
export const customerName = (n: number) => `Mijoz ${n}`;
export const warehouseName = (n: number) => `Ombor ${n}`;

const user = (n: number, role = "courier") => ({
  id: String(n),
  name: userName(n),
  phone_number: `+99890${String(1_000_000 + n)}`,
  username: `xodim_${n}`,
  role,
  status: "active",
  createdAt: "2026-10-01T09:40:00.000Z",
});
const order = (n: number) => ({
  ...ORDER_96,
  id: String(n),
  parent_order_id: null,
  createdAt: "2026-12-01T09:40:00.000Z",
  customer: { id: `c${n}`, name: customerName(n), phone_number: "+998901112233" },
  district: { id: "d1", name: "Chilonzor" },
});
const warehouse = (n: number) => rawWarehouse({ id: n, name: warehouseName(n) });

export const openListState = async (page: Page, profile: Record<string, unknown> = {}) => {
  const { leaked } = await setupShellSession(page, "superadmin", "Bosh admin", {}, profile);
  const origin = new URL(test.info().project.use.baseURL!).origin;
  const listQueries: Record<"orders" | "users" | "warehouses", URLSearchParams[]> = { orders: [], users: [], warehouses: [] };
  const reply = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-headers": "*" },
      body: JSON.stringify(body),
    });
  await page.route(/\/(orders|users|warehouses)(\/\d+)?(\?.*)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin || request.method() !== "GET") return route.fallback();
    const [name, id] = url.pathname.replace(/^\//, "").split("/") as ["orders" | "users" | "warehouses", string | undefined];
    if (id) {
      const n = Number(id);
      const body = name === "orders" ? order(n) : name === "users" ? user(n) : warehouse(n);
      return reply(route, name === "warehouses" ? body : { statusCode: 200, data: body });
    }
    // KPI so'rovlari (`limit=1`) — ro'yxat emas.
    if (url.searchParams.get("limit") !== "1") listQueries[name].push(url.searchParams);
    if (name === "orders") {
      const { page: current, limit, numbers } = range(url, 25);
      return reply(route, { statusCode: 200, data: numbers.map(order), total: TOTAL, page: current, limit });
    }
    if (name === "users") {
      const { page: current, limit, numbers } = range(url, 10);
      const meta = { page: current, limit, total: TOTAL, totalPages: Math.ceil(TOTAL / limit), totalUsers: TOTAL, totalMarket: 40, totalEmployees: 90 };
      return reply(route, { statusCode: 200, data: { items: numbers.map((n) => user(n)), meta } });
    }
    const { page: current, limit, numbers } = range(url, 20);
    return reply(route, {
      data: numbers.map(warehouse),
      total: TOTAL,
      page: current,
      limit,
      counts: { all: TOTAL, active: TOTAL, paused: 0 },
      summary: { warehouses: TOTAL, on_hand: 900, positions: 12, reserved: 4, reserved_orders: 2, low_count: 0, out_count: 0 },
    });
  });
  return { listQueries, leaked };
};

/** Sahifalash paneli bilan sahifaga o'tish. */
export const goToPage = async (page: Page, number: number) => {
  const pagination = page.getByRole("navigation", { name: "Sahifalar" });
  for (let current = 1; current < number; current += 1) {
    await pagination.getByRole("button", { name: "Keyingi sahifa" }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]page=${current + 1}\\b`));
    // Manzil chizishdan oldin yangilanadi — keyingi bosish yangi sahifa chizilgach.
    await expect(pagination.locator("[aria-current=page]")).toHaveText(String(current + 1));
  }
};

/**
 * O'rnatilgan ilova oynasi (`display-mode: standalone`). Playwright va CDP bu rejimni oddiy sahifada yoqmaydi
 * (`Emulation.setEmulatedMedia` e'tiborsiz qoldiradi) — faqat shu so'rovlarning javobi soxtalanadi, qolgan media
 * so'rovlar (kenglik, mavzu) haqiqiy.
 */
export const asInstalledApp = (page: Page) =>
  page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => original(query.includes("display-mode: standalone") ? "all" : query);
  });
