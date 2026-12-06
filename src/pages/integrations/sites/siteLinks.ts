/**
 * «Saytlar» bo'limi manzillari — bir joyda (ro'yxat, sayt sahifasi, monitor, yo'naltirishlar va testlar shundan).
 */

/** Integratsiyalar konsolidagi «Saytlar» tabi (`/integrations` ning sukut tabi). */
export const SITES_PATH = "/integrations/connections?scope=site";

export const SITE_NEW_PATH = "/integrations/sites/new";

export const SITES_MONITOR_PATH = "/integrations/sites/monitor";

/** Sayt sahifasining tablari (`?t=`). */
export type SiteTab = "overview" | "sync" | "settings";

export const SITE_TABS: readonly SiteTab[] = ["overview", "sync", "settings"];

/** «Status yuborish» tabi filtri (`?f=`); `never_sent` — «Yuborilmagan eski» (navbatda yozuvi yo'q yakuniy buyurtmalar). */
export type SiteSyncTabFilter = "all" | "delivered" | "failed" | "queued" | "never_sent";

/** `/integrations/sites/7`, tab va filtr bilan: `/integrations/sites/7?t=sync&f=failed`. */
export const sitePath = (id: string | number, tab?: SiteTab | null, filter?: SiteSyncTabFilter | null): string => {
  const params = new URLSearchParams();
  if (tab && tab !== "overview") params.set("t", tab);
  if (filter && filter !== "all") params.set("f", filter);
  const query = params.toString();
  return `/integrations/sites/${encodeURIComponent(String(id))}${query ? `?${query}` : ""}`;
};

/** Ochiq hujjat — `public/docs/sayt-integratsiyasi.html` (login talab qilmaydi). */
export const SITE_DOC_PATH = "/docs/sayt-integratsiyasi.html";

export const siteDocUrl = (origin: string = typeof window === "undefined" ? "" : window.location.origin): string =>
  `${origin}${SITE_DOC_PATH}`;

/**
 * Market buyurtmalari — «Buyurtmalar» ro'yxati market filtri bilan. Kalit nomi —
 * `pages/orders/list/orderFilterModel.ts` → `ORDER_FILTER_KEYS.marketId` (test solishtiradi).
 */
export const ORDERS_MARKET_PARAM = "orderMarketId";

export const marketOrdersPath = (marketId: string | number): string =>
  `/orders?${ORDERS_MARKET_PARAM}=${encodeURIComponent(String(marketId))}`;
