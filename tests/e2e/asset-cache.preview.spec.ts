import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, resolve, sep } from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * KESH (04YKjCOD) — PROD BUILD ustida: xeshli `assets/` fayllari ikkinchi yuklashda qayta tasdiqlatilmaydi.
 *
 * Playwright `route` bilan so'rov ushlansa brauzer keshi o'chadi, `vite preview` esa `_headers` ni qo'llamaydi —
 * shuning uchun `dist` shu yerdagi kichik serverdan Cloudflare Workers assets kabi beriladi: `dist/_headers` qoidalari
 * tartib bilan, qoida bo'lmasa sukut `public, max-age=0, must-revalidate`, ETag va 304. Avvalgi holat (qoidasiz) bilan
 * solishtiriladi: avval har asset 304 edi (jonli o'lchov: 38 tadan 37 tasi).
 *
 * Reliz tarqalayotgan daqiqa (2026-12-19): hali yo'q faylga index.html 200 + immutable keladi va brauzer uni fayl
 * o'rniga saqlaydi. Ilova fayl paydo bo'lgach o'zi tuzalishi shart (`index.html` → `heal`).
 */
const DIST = resolve(process.cwd(), "dist");
const CLOUDFLARE_DEFAULT_CACHE = "public, max-age=0, must-revalidate";
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

type Rule = { path: string; set: [string, string][]; unset: string[] };

/** `dist/_headers` — Cloudflare tartibi: qoidalar ketma-ket, `!` — oldingi qo'yganini olib tashlash. */
const parseHeaders = (): Rule[] => {
  const rules: Rule[] = [];
  for (const raw of readFileSync(join(DIST, "_headers"), "utf8").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rules.push({ path: line.trim(), set: [], unset: [] });
      continue;
    }
    const text = line.trim();
    const rule = rules[rules.length - 1];
    if (text.startsWith("!")) rule.unset.push(text.slice(1).trim().toLowerCase());
    else rule.set.push([text.slice(0, text.indexOf(":")).trim().toLowerCase(), text.slice(text.indexOf(":") + 1).trim()]);
  }
  return rules;
};

const matches = (pattern: string, pathname: string) =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`).test(pathname);

const headersFor = (rules: Rule[], pathname: string) => {
  const headers = new Map<string, string>([["cache-control", CLOUDFLARE_DEFAULT_CACHE]]);
  for (const rule of rules.filter((item) => matches(item.path, pathname))) {
    rule.unset.forEach((name) => headers.delete(name));
    rule.set.forEach(([name, value]) => headers.set(name, value));
  }
  return Object.fromEntries(headers);
};

type Served = { path: string; status: number };

/** `dist` — mavjud fayl yoki SPA (`index.html`); `If-None-Match` mos kelsa — 304. `log` — server bergan javoblar; `gone` — hali yo'q fayllar; `stubborn` —
 * keshi yangilanmaydigan brauzer: fayl faqat `cache: "reload"` so'roviga (saqlanmasdan) beriladi, sahifaga — doim HTML. */
const serveDist = (rules: Rule[], gone = new Set<string>(), stubborn = false) =>
  new Promise<{ server: Server; origin: string; log: Served[] }>((done) => {
    const log: Served[] = [];
    const server = createServer((request, response) => {
      const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://127.0.0.1").pathname);
      let file = join(DIST, pathname);
      const refetch = stubborn && request.headers["cache-control"] === "no-cache";
      if ((gone.has(pathname) && !refetch) || !file.startsWith(DIST + sep) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
      const body = readFileSync(file);
      const etag = `"${createHash("sha1").update(body).digest("hex")}"`;
      const headers = { "content-type": TYPES[extname(file)] ?? "application/octet-stream", etag, ...headersFor(rules, pathname) };
      if (refetch && gone.has(pathname)) Object.assign(headers, { "cache-control": "no-store" });
      const status = request.headers["if-none-match"] === etag ? 304 : 200;
      log.push({ path: pathname, status });
      response.writeHead(status, headers).end(status === 304 ? undefined : body);
    });
    server.listen(0, "127.0.0.1", () =>
      done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, log }),
    );
  });

/** /login ni ikki marta ochadi (ikkinchisi — qayta ochish); ikkinchi yuklashda server bergan javoblar. */
const secondVisit = async (page: Page, { origin, log }: { origin: string; log: Served[] }) => {
  await page.goto(`${origin}/login`);
  await expect(page.getByRole("button", { name: "Kirish" })).toBeVisible({ timeout: 60_000 });
  expect(log.filter((item) => item.path.startsWith("/assets/")).length).toBeGreaterThan(5);
  const firstVisit = log.length;
  await page.goto(`${origin}/login`);
  await expect(page.getByRole("button", { name: "Kirish" })).toBeVisible({ timeout: 60_000 });
  // Kechroq yuklanadigan bo'laklar (tarjimalar, ikonkalar) ham kelib bo'lsin.
  await page.waitForLoadState("networkidle");
  return log.slice(firstVisit);
};

const notModified = (responses: Served[]) => responses.filter((item) => item.status === 304);

test.describe("Kesh: xeshli assets — 1 yil, immutable (04YKjCOD)", () => {
  test("⭐ build: dist/_headers bor, /assets/* — immutable, index.html — har safar tekshiriladi", () => {
    const rules = parseHeaders();
    expect(headersFor(rules, "/assets/index-Ca3mceTy.js")["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(headersFor(rules, "/assets/index-Bq3x.css")["cache-control"]).toBe("public, max-age=31536000, immutable");
    for (const path of ["/", "/index.html", "/login", "/orders", "/manifest.webmanifest"]) {
      expect(headersFor(rules, path)["cache-control"], path).toBe(CLOUDFLARE_DEFAULT_CACHE);
    }
    expect(headersFor(rules, "/sw.js")["cache-control"]).toBe("no-cache");
  });

  test("⭐ ikkinchi yuklashda 304 javoblari ≤ 2 (assets — keshdan); qoidasiz har asset 304 edi", async ({ browser }) => {
    const withRule = await serveDist(parseHeaders());
    const withoutRule = await serveDist(parseHeaders().filter((rule) => rule.path !== "/assets/*"));
    try {
      const before = await browser.newContext();
      const legacy = notModified(await secondVisit(await before.newPage(), withoutRule));
      await before.close();
      // Avvalgi holat: sarlavhasiz har asset qayta tasdiqlatiladi.
      expect(legacy.filter((item) => item.path.startsWith("/assets/")).length).toBeGreaterThan(5);

      const after = await browser.newContext();
      const current = notModified(await secondVisit(await after.newPage(), withRule));
      await after.close();
      expect(current.length, JSON.stringify(current)).toBeLessThanOrEqual(2);
      expect(current.filter((item) => item.path.startsWith("/assets/"))).toEqual([]);
    } finally {
      withRule.server.close();
      withoutRule.server.close();
    }
  });
});

test.describe("Fayl o'rniga keshlangan HTML — ilova o'zi tuzaladi", () => {
  const bootFiles = () =>
    Array.from(readFileSync(join(DIST, "index.html"), "utf8").matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g), (m) => m[1]);

  for (const [name, pick] of [
    ["asosiy JS", (file: string) => /\/index-[^/]+\.js$/.test(file)],
    ["statik import va CSS", (file: string) => /\/vendor-react-[^/]+\.js$|\.css$/.test(file)],
  ] as const) {
    test(`⭐ ${name}: fayl paydo bo'lgach keyingi ochishda ilova ochiladi (kesh tozalanmaydi)`, async ({ browser }) => {
      const files = bootFiles().filter(pick);
      expect(files.length).toBeGreaterThan(0);
      const gone = new Set(files);
      const site = await serveDist(parseHeaders(), gone);
      const context = await browser.newContext();
      try {
        const page = await context.newPage();
        await page.goto(`${site.origin}/login`);
        await expect(page.locator("#boot-fallback")).toBeVisible({ timeout: 10_000 });
        // Fayl hali yo'q — cheksiz qayta yuklanmaydi.
        await page.waitForTimeout(1_500);
        expect(site.log.filter((item) => item.path === "/login")).toHaveLength(1);

        gone.clear();
        await page.goto(`${site.origin}/login`);
        await expect(page.getByRole("button", { name: "Kirish" })).toBeVisible({ timeout: 30_000 });
        await expect(page.locator("#boot-fallback")).toHaveCount(0);
        const styled = await page.evaluate(() => Array.from(document.styleSheets).some((sheet) => sheet.href?.includes("/assets/")));
        expect(styled).toBe(true);
        // Bitta tuzatish yuklanishi: ochish + bir marta qayta yuklash.
        expect(site.log.filter((item) => item.path === "/login")).toHaveLength(3);
      } finally {
        await context.close();
        site.server.close();
      }
    });
  }

  test("⭐ brauzer keshni yangilamasa — bitta qayta yuklash, halqa yo'q, «Ilovani yuklab bo'lmadi» qoladi", async ({ browser }) => {
    const site = await serveDist(parseHeaders(), new Set(bootFiles().filter((file) => /\/index-[^/]+\.js$/.test(file))), true);
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto(`${site.origin}/login`);
      await page.waitForTimeout(4_000);
      expect(site.log.filter((item) => item.path === "/login")).toHaveLength(2);
      await expect(page.locator("#boot-fallback")).toBeVisible();
    } finally {
      await context.close();
      site.server.close();
    }
  });
});
