type RouteImporter = () => Promise<unknown>;

const routeImporters: Record<string, RouteImporter> = {
  "/": () => import("../../pages/dashboard/DashboardPage"),
  "/branch-dashboard": () => import("../../pages/branch-dashboard"),
  "/dispatch": () => import("../../pages/dispatch"),
  "/orders": () => import("../../pages/orders"),
  "/new-orders": () => import("../../pages/new_orders"),
  "/mails": () => import("../../pages/mails"),
  "/batches": () => import("../../pages/batches"),
  "/returns": () => import("../../pages/returns"),
  "/replacement-returns": () => import("../../pages/replacement-returns"),
  "/extra-costs": () => import("../../pages/extra-costs"),
  "/courier-hold": () => import("../../pages/courier-hold/CourierHoldEntry"),
  "/products": () => import("../../pages/products/list"),
  "/warehouses": () => import("../../pages/warehouses"),
  "/all-users": () => import("../../pages/users/list/UserListPage"),
  "/payments": () => import("../../pages/payments"),
  "/cash-box": () => import("../../pages/payments/components/MyCashboxPage"),
  "/my-earnings": () => import("../../pages/my-earnings"),
  "/financial-balance": () => import("../../pages/financial-balance"),
  "/ai-assistant": () => import("../../pages/ai-assistant"),
  "/investments": () => import("../../pages/investor/InvestmentsPage"),
  "/profits": () => import("../../pages/investor/ProfitsPage"),
  "/regions": () => import("../../pages/region/index"),
  // «Xabar yuborish» bandi `/notifications/send` ga yo'naltiradi (2026-12-19).
  "/notifications": () => import("../../pages/notification-send"),
  "/branches": () => import("../../pages/branches"),
  // ─── Qo'shimcha route'lar ────────────────────────────────────────────────
  "/scan": () => import("../../pages/scan"),
  "/settings": () => import("../../pages/settings/ui/SettingsPage"),
  "/profile": () => import("../../pages/profile/ui/ProfilePage"),
};

const routePreloadCache = new Map<string, Promise<unknown>>();

export const preloadRoute = (path: string): Promise<unknown> | undefined => {
  const importer = routeImporters[path];
  if (!importer) return;

  if (!routePreloadCache.has(path)) {
    // Network xatolarida unhandled rejection oldini olish
    const promise = importer().catch(() => {
      // Preload muvaffaqiyatsiz bo'lsa — keshdan o'chirib, keyingi urinishga ruxsat berish
      routePreloadCache.delete(path);
    });
    routePreloadCache.set(path, promise);
  }

  return routePreloadCache.get(path);
};

export const preloadRoutes = (paths: string[]): void => {
  paths.forEach((path) => {
    void preloadRoute(path);
  });
};
