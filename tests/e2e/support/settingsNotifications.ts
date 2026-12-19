import { expect, type Page, type Route } from "@playwright/test";

/**
 * Sozlamalar → Bildirishnomalar (F89H1avs) e2e — soxta backend, sozlama serverda "saqlanadi".
 * 2026-12-19: kanal/kategoriya/reklama — `notifications/preferences` (GET/PATCH, `{ items }`), sokin soatlar va
 * boshqa sozlamalar — `auth/my-settings`.
 */
type PrefItem = { scope: string; channel: string; enabled: boolean };
type PrefChange = { scope: string; channel: string; enabled: boolean | null };
const ORIGIN = "http://127.0.0.1:4173";
const cors = {
  "access-control-allow-origin": ORIGIN,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
};
const reply = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: "application/json",
    headers: cors,
    body: JSON.stringify(body),
  });
const wrap = (data: unknown) => ({ statusCode: 200, message: "ok", data });

export const mockSettingsApi = async (
  page: Page,
  {
    initialSettings = {},
    theme = "dark",
    initialPrefs = [],
  }: {
    initialSettings?: Record<string, unknown>;
    theme?: "dark" | "light";
    initialPrefs?: PrefItem[];
  } = {},
) => {
  // Mavzu serverdagi `appearance.theme` dan sinxronlanadi (SettingsSync) — localStorage yetarli emas.
  // Dizayn v2: server mavzusi faqat foydalanuvchi uni O'ZI tanlagan bo'lsa (`themeChosen`) qo'llanadi.
  const state = {
    settings: {
      ...initialSettings,
      appearance: {
        theme,
        themeChosen: true,
        ...(initialSettings.appearance as object | undefined),
      },
    } as Record<string, unknown>,
  };
  const patches: Record<string, unknown>[] = [];
  const prefs = { items: [...initialPrefs] };
  const prefPatches: PrefChange[][] = [];
  const leaked: string[] = [];
  await page.context().route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === ORIGIN) return route.continue();
    if (!/api\.elchipochta\.uz|:3004$/.test(url.host)) return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = url.pathname.replace(/^\//, "");
    if (path === "auth/my-profile") {
      return reply(
        route,
        wrap({
          id: "1",
          role: "superadmin",
          name: "Bosh admin",
          status: "active",
          settings: state.settings,
        }),
      );
    }
    if (path === "auth/my-settings" && request.method() === "PATCH") {
      const body = request.postDataJSON() as { settings: Record<string, unknown> };
      state.settings = body.settings;
      patches.push(body.settings);
      return reply(route, wrap({ settings: state.settings }));
    }
    if (path === "notifications/preferences") {
      if (request.method() === "PATCH") {
        const { items } = request.postDataJSON() as { items: PrefChange[] };
        prefPatches.push(items);
        for (const change of items) {
          prefs.items = prefs.items.filter(
            (item) => !(item.scope === change.scope && item.channel === change.channel),
          );
          if (change.enabled !== null) prefs.items.push({ ...change, enabled: change.enabled });
        }
      }
      return reply(
        route,
        wrap({
          items: prefs.items,
          channels: ["all", "in_app", "realtime", "push", "sms", "email", "telegram"],
        }),
      );
    }
    if (request.method() !== "GET") {
      leaked.push(`${request.method()} ${path}`);
      return reply(route, { message: "e2e: yozish taqiqlangan" }, 403);
    }
    return reply(route, wrap([]));
  });
  await page.addInitScript((theme) => {
    const far = Date.now() + 86_400_000;
    window.sessionStorage.setItem("accessToken", "e2e.local.token");
    window.sessionStorage.setItem(
      "authSessionMetadata",
      JSON.stringify({
        accessTokenExpiresAt: far,
        refreshTokenExpiresAt: far,
        refreshTokenWarnAt: far,
      }),
    );
    window.localStorage.setItem("theme", theme);
  }, theme);
  return { state, patches, prefs, prefPatches, leaked };
};

/**
 * Dizayn v2: bo'limlar — `role="tab"` (desktopda chapdagi vertikal ro'yxat, < 1024 da gorizontal `Tabs`; ikkinchisi
 * CSS bilan yashirin, shuning uchun rol bo'yicha faqat ko'rinadigani topiladi).
 */
export const settingsTab = (page: Page, name: RegExp) =>
  page.getByRole("main").getByRole("tab", { name });

export const openNotificationsTab = async (page: Page) => {
  await page.goto("/settings");
  await settingsTab(page, /Bildirishnomalar/).click({ timeout: 60_000 });
  // Sozlama backenddan kelgach kalitlar bosiladigan bo'ladi.
  await expect(page.getByTestId("notifications-channels")).toBeVisible();
  await expect(page.getByRole("switch", { name: "SMS", exact: true })).toBeEnabled();
};
