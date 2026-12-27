import { test, type Page, type Route } from "@playwright/test";

/**
 * rW9GHdyU — «Qabul va yaratish»: qabul qilinganlar va kunlar bo'yicha tarix uchun soxta gateway (HQ registratori).
 * `GET orders/markets/new`, `orders/intake-progress?start_day=&end_day=`, `orders/markets/:id/new`,
 * `orders/markets/:id/received`. Kontrakt — backend FRONTEND_CHANGELOG 2026-12-27; ma'lumot sintetik.
 * Yozish so'rovlari taqiqlangan (`leaked`).
 */
const appOrigin = () => new URL(test.info().project.use.baseURL ?? "http://127.0.0.1:4173").origin;

/** Qotirilgan soat — Toshkentda 2026-12-01 15:00: «Bugun» / «Kecha» yarim tunda siljimaydi. */
export const NOW = Date.parse("2026-12-01T10:00:00Z");
export const TODAY = "2026-12-01";
export const YESTERDAY = "2026-11-30";

type Theme = "light" | "dark";

const MARKETS = [
  { id: "37", name: "Sinov Market", phone_number: "+998900000037" },
  { id: "38", name: "Namuna Do'kon", phone_number: "+998900000038" },
];
const STAFF = [
  { id: "9", name: "Birinchi Xodim", role: "registrator" },
  { id: "10", name: "Ikkinchi Xodim", role: "registrator" },
];
const NAMES = ["Sinov Mijoz", "Namuna Mijoz", "Test Mijoz", "Uzunroq Ismli Sinov Mijoz"];
const STATUSES = ["received", "on the road", "sold", "cancelled", "waiting"];

const receivedOrders = (marketId: string, day: string, count: number, base: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: String(base - index),
    order_number: `EL-${100_000 + base - index}`,
    market_id: marketId,
    status: day === TODAY ? "received" : STATUSES[index % STATUSES.length],
    display_status: day === TODAY ? "received" : STATUSES[index % STATUSES.length],
    returned_to_warehouse_at: null,
    total_price: 120_000 + index * 15_000,
    product_quantity: 1,
    where_deliver: "center",
    customer: { id: `c-${index}`, name: NAMES[index % NAMES.length], phone_number: "+998900000000" },
    district: { id: "1", name: "Sinov tumani" },
    region: { id: "1", name: "Sinov viloyati" },
    received_at: new Date(Date.parse(`${day}T09:40:00Z`) - index * 4 * 60_000).toISOString(),
    received_by: STAFF[index % STAFF.length],
  }));

/** Bugun: Sinov Market — 18/18 (hammasi), Namuna Do'kon — 3 ta kutyapti, 5 ta qabul qilingan. */
const RECEIVED: Record<string, Record<string, ReturnType<typeof receivedOrders>>> = {
  [TODAY]: { "37": receivedOrders("37", TODAY, 18, 5400), "38": receivedOrders("38", TODAY, 5, 5300) },
  [YESTERDAY]: { "37": receivedOrders("37", YESTERDAY, 6, 5200), "38": receivedOrders("38", YESTERDAY, 11, 5100) },
};
const WAITING: Record<string, number> = { "37": 0, "38": 3 };

const waitingOrders = (marketId: string) =>
  Array.from({ length: WAITING[marketId] ?? 0 }, (_, index) => ({
    id: String(5500 + index),
    status: "new",
    where_deliver: "center",
    total_price: 90_000 + index * 10_000,
    paid_amount: 0,
    to_be_paid: 90_000 + index * 10_000,
    createdAt: "2026-12-01T06:00:00.000Z",
    comment: null,
    address: null,
    market_id: marketId,
    market: MARKETS.find((market) => market.id === marketId),
    customer: { id: `w-${index}`, name: NAMES[index % NAMES.length], phone_number: "+998900000001" },
    district: { name: "Sinov tumani" },
    region: { name: "Sinov viloyati" },
    items: [{ id: `i-${index}`, quantity: 1, product: { id: "p1", name: "Sinov mahsulot" } }],
  }));

const sum = (rows: Array<{ total_price: number }>) => rows.reduce((total, row) => total + row.total_price, 0);

export const openIntakeReceived = async (page: Page, { theme = "light" }: { theme?: Theme } = {}) => {
  const origin = appOrigin();
  const cors = {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
  };
  const reply = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
  const wrap = (data: unknown) => ({ statusCode: 200, message: "ok", data });
  const requests = { received: [] as URLSearchParams[], leaked: [] as string[] };

  const rowsFor = (marketId: string, params: URLSearchParams) => {
    const from = params.get("start_day") ?? TODAY;
    const to = params.get("end_day") ?? TODAY;
    return Object.keys(RECEIVED)
      .filter((day) => day >= from && day <= to)
      .sort()
      .reverse()
      .flatMap((day) => RECEIVED[day][marketId] ?? []);
  };

  await page.context().routeWebSocket(/\/socket\.io\//, (ws) => ws.close());
  await page.context().route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    if (!/api\.elchipochta\.uz|:3004$/.test(url.host)) return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = url.pathname.replace(/^\//, "");
    if (path === "auth/my-profile") {
      return reply(
        route,
        wrap({
          id: "9",
          role: "registrator",
          name: "Birinchi Xodim",
          status: "active",
          branch: { id: "1", type: "HQ" },
          settings: { appearance: { theme, themeChosen: true } },
        }),
      );
    }
    if (request.method() !== "GET") {
      requests.leaked.push(`${request.method()} ${path}`);
      return reply(route, { message: "e2e: yozish taqiqlangan" }, 403);
    }
    if (path === "orders/markets/new") {
      return reply(
        route,
        wrap(
          MARKETS.filter((market) => WAITING[market.id] > 0).map((market) => {
            const rows = waitingOrders(market.id);
            return { market_id: market.id, orders_count: rows.length, total_price_sum: sum(rows), market };
          }),
        ),
      );
    }
    if (path === "orders/intake-progress") {
      const only = url.searchParams.get("market_id");
      const markets = MARKETS.filter((market) => !only || market.id === only).map((market) => {
        const rows = rowsFor(market.id, url.searchParams);
        const waiting = WAITING[market.id];
        return {
          market_id: market.id,
          total: rows.length + waiting,
          received: rows.length,
          waiting,
          received_amount: sum(rows),
          market,
        };
      });
      const totals = markets.reduce(
        (all, row) => ({
          total: all.total + row.total,
          received: all.received + row.received,
          waiting: all.waiting + row.waiting,
          received_amount: all.received_amount + row.received_amount,
        }),
        { total: 0, received: 0, waiting: 0, received_amount: 0 },
      );
      return reply(route, wrap({ business_day: TODAY, totals, markets }));
    }
    const received = /^orders\/markets\/(\d+)\/received$/.exec(path);
    if (received) {
      requests.received.push(url.searchParams);
      const rows = rowsFor(received[1], url.searchParams);
      const pageNumber = Number(url.searchParams.get("page") ?? 1);
      const limit = Number(url.searchParams.get("limit") ?? 50);
      return reply(route, {
        market_id: received[1],
        business_day: TODAY,
        data: rows.slice((pageNumber - 1) * limit, pageNumber * limit),
        total: rows.length,
        page: pageNumber,
        limit,
        totals: { orders: rows.length, amount: sum(rows) },
      });
    }
    const waiting = /^orders\/markets\/(\d+)\/new$/.exec(path);
    if (waiting) return reply(route, wrap(waitingOrders(waiting[1])));
    return reply(route, wrap([]));
  });
  // Brauzer soati fixture bilan bir: `new Date()` / `Date.now()` qotiriladi, taymerlar yuradi.
  await page.clock.setFixedTime(NOW);
  await page.addInitScript((value) => {
    const far = Date.now() + 86_400_000;
    window.localStorage.setItem("theme", value);
    window.sessionStorage.setItem("accessToken", "e2e.local.token");
    window.sessionStorage.setItem(
      "authSessionMetadata",
      JSON.stringify({ accessTokenExpiresAt: far, refreshTokenExpiresAt: far, refreshTokenWarnAt: far }),
    );
  }, theme);
  return requests;
};
