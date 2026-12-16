import { defineConfig, devices } from "@playwright/test";
import { SOURCE_MODULE_SPECS } from "./tests/e2e/support/sourceModuleSpecs";

/** Brauzer kanali (masalan `PLAYWRIGHT_CHANNEL=chrome`) — o'rnatilgan Chromium bo'lmasa. */
const channel = process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {};

/**
 * Prod API hosti e2e brauzerida DNS'da topilmaydi: `route.fulfill` bilan soxtalangan so'rovlar tarmoqqa chiqmaydi,
 * ushlanmagan narsa (masalan jonli kanal WebSocket'i — `context.route` uni ushlamaydi) esa prod'ga YETMAYDI.
 */
const blockProdApi = { args: ["--host-resolver-rules=MAP api.elchipochta.uz ~NOTFOUND"] };

/**
 * E2E serveri. Sukut — dev server (`npm run dev`): lokalda darhol ishga tushadi, kod o'zgarishi shu zahoti ko'rinadi.
 * `E2E_SERVER=build` (CI) — ilova bir marta yig'iladi va `vite preview` bilan beriladi: dev server har sahifada yuzlab
 * modulni alohida so'rov bilan uzatadi va transform qiladi (2 yadroli runner'da e2e vaqtining katta qismi).
 * Build dev rejimida (`NODE_ENV=development`, `--mode development`): `import.meta.env.DEV`, `.env.development`
 * (API — api.elchipochta.uz, mock'lar shu hostni ushlaydi) dev serverdagidek; faqat kod paketlangan.
 * Manba modulini brauzerda import qiladigan spec'lar (`SOURCE_MODULE_SPECS`) build rejimida ham dev server'da (4174).
 */
const buildServer = process.env.E2E_SERVER === "build";
const APP_URL = "http://127.0.0.1:4173";
const SOURCE_URL = buildServer ? "http://127.0.0.1:4174" : APP_URL;

const devServer = (url: string) => ({
  command: `npm run dev -- --host 127.0.0.1 --port ${new URL(url).port}`,
  url,
  reuseExistingServer: true,
  timeout: 120_000,
});

const buildPreviewServer = {
  command:
    "NODE_ENV=development npx vite build --mode development --outDir dist-e2e --emptyOutDir --logLevel warn" +
    ` && npx vite preview --outDir dist-e2e --host 127.0.0.1 --port ${new URL(APP_URL).port} --strictPort`,
  url: APP_URL,
  // Band port'dagi dev server'ni build deb adashmaslik uchun — doim o'zi ko'taradi.
  reuseExistingServer: false,
  timeout: 300_000,
};

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  fullyParallel: true,
  // CI (GitHub Actions, 2 yadro): 2 ishchi; tasodifiy tarmoq/taymer tebranishi uchun bitta qayta urinish
  // (`trace: on-first-retry` shu qayta urinishda iz yozadi). Lokalda qayta urinish yo'q — yiqilish darhol ko'rinadi.
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: APP_URL,
    trace: "on-first-retry",
    launchOptions: blockProdApi,
  },
  webServer: buildServer ? [buildPreviewServer, devServer(SOURCE_URL)] : devServer(APP_URL),
  projects: [
    {
      name: "chromium",
      // `*.preview.spec.ts` — PROD build ustida, alohida konfiguratsiya (playwright.preview.config.ts).
      testIgnore: [/\.(mobile|preview)\.spec\.ts$/, SOURCE_MODULE_SPECS],
      use: { ...devices["Desktop Chrome"], ...channel },
    },
    {
      // Brauzerda `/src/...ts` ni import qiladigan spec'lar — doim dev server'da (`SOURCE_MODULE_SPECS`).
      name: "chromium-src",
      testMatch: SOURCE_MODULE_SPECS,
      use: { ...devices["Desktop Chrome"], ...channel, baseURL: SOURCE_URL },
    },
    {
      // Operatorlar telefonda ishlaydi — 390px (iPhone 12 kengligi), Chromium'da.
      name: "mobile-390",
      testMatch: /\.mobile\.spec\.ts$/,
      use: {
        ...devices["Desktop Chrome"],
        ...channel,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    // Safari (WebKit, iPhone 12) — faqat `PLAYWRIGHT_WEBKIT=1` bilan: CI faqat Chromium o'rnatadi.
    // Bosish maydoni (aA5njZNo), `100dvh` balandligi (HcUjGTxT), kamera xatosi (kkDkrAIz) va bosh ekran manifesti
    // (QgqO0CdZ) testlari ikkala dvigatelda o'tishi kerak.
    ...(process.env.PLAYWRIGHT_WEBKIT
      ? [
          {
            name: "webkit-iphone",
            testMatch: /(tap-targets|viewport-height|scanner-camera-errors|ios-homescreen)\.mobile\.spec\.ts$/,
            // `--host-resolver-rules` — Chromium bayrog'i; WebKit'da soxtalanmagan so'rov `route.abort` bilan to'xtaydi.
            use: { ...devices["iPhone 12"], launchOptions: {} },
          },
        ]
      : []),
  ],
});
