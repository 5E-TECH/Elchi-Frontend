import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { rawProduct, rawWarehouse } from "../../src/test/warehouseFixtures";
import { setupShellSession } from "./support/shellSession";

/**
 * Ombor «Qoldiq» → «Stiker chop etish» (ombor e2e 2026-12-18; ega qarori «Faqat qoldiq qatorida»): ega mahsulot QR
 * stikerini chop etadigan joyni topa olmagan. Filial menejeri (mahsulot kodiga kira oladi — `canCreateProducts`)
 * qatordagi printer tugmasini bosadi → oynada «Soni»ni yozadi (1…500, 500 dan ko'pi qisiladi) va o'lchamni tanlaydi →
 * «Chop etish» — brauzer oynasida shuncha stiker (`@page` — stiker o'lchami).
 *
 * Noutbuk (koordinator o'lchovi: staging'da admin jadvali 1201 px, 1440 da ham «Holat» va «Amallar» o'ramdan tashqarida):
 * < 1536 da «Kod» va «Hisob vazni», < 1280 da «Market» va «Chegara» nom ostiga o'tadi, nom va market o'raladi —
 * 1024/1280/1366/1440 da (yon menyu ochiq ham, yig'ilgan ham) jadval o'ramga sig'adi, printer aylantirishsiz
 * ko'rinadi, sahifa yonga siljimaydi. «Amallar» ustuni yopishgan (zaxira: o'ta uzun so'zlar).
 */
const WAREHOUSE = rawWarehouse();
const row = (id: string, name: string, market: string, extra: Record<string, unknown> = {}) => ({
  stock_id: `s${id}`,
  product: rawProduct({ id, name, sku_code: `ELC-P-000${id}`, code: { value: `ELC-P-000${id}`, kind: "sku", format: "ELC" }, ...extra }),
  market: { id: "121", name: market },
  on_hand: 12,
  reserved: 2,
  available: 10,
  low_stock_threshold: null,
  threshold: 5,
  level: "ok",
  last_movement_at: null,
});
const STOCK = {
  warehouse: { id: "3", name: WAREHOUSE.name, status: "ACTIVE" },
  data: [
    row("142", "Simsiz quloqchin", "Baraka Shop"),
    row("201", "Kir yuvish mashinasi Samsung 7 kg", "Texnomart-Samarqand-Markaziy", {
      code: { value: "8806095501239", kind: "barcode", format: "EAN-13" },
      chargeable_weight_kg: 38.4,
      chargeable_basis: "volumetric",
    }),
    row("305", "Elektr choynak", "Nur Elektronika", { sku_code: null }),
  ],
  total: 3,
  page: 1,
  limit: 20,
  facets: { levels: { all: 3, ok: 3, low: 0, out: 0 }, markets: [{ id: "121", name: "Baraka Shop", positions: 3 }] },
};

type Role = "manager" | "admin";

const openStock = async (page: Page, width: number, role: Role = "manager", menuOpen = true) => {
  await page.setViewportSize({ width, height: 900 });
  await setupShellSession(page, role, role === "manager" ? "Dilshod Usmonov" : "Aziza Karimova", {}, {
    ...(role === "manager" ? { branch_id: "11", branch: { id: "11", name: "Samarqand filiali", type: "REGIONAL" } } : {}),
    settings: { interface: { sidebarOpen: menuOpen } },
  });
  // Chop etish oynasi (blob manzil) — yozib olinadi, ochilmaydi.
  await page.addInitScript(() => {
    const opened: string[] = [];
    Object.assign(window, { __printed: opened });
    window.open = ((url?: string | URL) => {
      opened.push(String(url));
      return {} as Window;
    }) as typeof window.open;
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
    if (path === "warehouses/3/movements") return reply(route, { data: [], total: 0, page: 1, limit: 5 });
    if (path === "orders") return reply(route, { data: [], total: 0, page: 1, limit: 10 });
    return route.fallback();
  });
  await page.goto("/warehouses/3");
  const table = page.getByRole("table", { name: "Ombordagi mahsulotlar" });
  await expect(table.getByText("Simsiz quloqchin")).toBeVisible({ timeout: 60_000 });
  return table;
};

/** Oxirgi chop etish hujjati: stikerlar soni va `@page` o'lchami. */
const printedDocument = (page: Page) =>
  page.evaluate(async () => {
    const url = (window as unknown as { __printed: string[] }).__printed.at(-1);
    if (!url) return null;
    const html = await fetch(url).then((response) => response.text());
    return {
      labels: html.match(/class="label"/g)?.length ?? 0,
      page: /@page \{ size: ([\d.]+mm [\d.]+mm)/.exec(html)?.[1] ?? null,
      hasCode: html.includes("000142"),
    };
  });

/**
 * Jadval o'ramiga sig'adi, sahifa yonga siljimaydi, tugma(lar) to'liq ko'rinadi va ustida boshqa element yo'q
 * (sahifa jadvalgacha aylantiriladi — jadval o'rami emas).
 */
const expectReachable = async (page: Page, table: Locator, buttons: string[], where: string) => {
  await table.evaluate((element) => element.parentElement?.scrollIntoView({ block: "start" }));
  const size = await table.evaluate((element) => ({
    table: element.scrollWidth,
    wrap: (element.parentElement as HTMLElement).clientWidth,
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(size.table, `${where}: jadval o'ramga sig'adi`).toBeLessThanOrEqual(size.wrap);
  expect(size.page, `${where}: sahifa yonga siljimaydi`).toBeLessThanOrEqual(0);
  for (const name of buttons) {
    const button = table.getByRole("button", { name });
    await expect(button, `${where}: «${name}»`).toBeInViewport({ ratio: 1 });
    const onTop = await button.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return Boolean(hit && element.contains(hit));
    });
    expect(onTop, `${where}: «${name}» ustida boshqa element yo'q`).toBe(true);
  }
};

const PRINT = "«Kir yuvish mashinasi Samsung 7 kg» stikerini chop etish";
const REMOVE = "«Kir yuvish mashinasi Samsung 7 kg» ni ombordan o'chirish";

test.describe("Ombor «Qoldiq» — «Stiker chop etish» (desktop)", () => {
  test.describe.configure({ timeout: 120_000 });

  for (const role of ["manager", "admin"] as const) {
    test(`${role}: 1024/1280/1366/1440, yon menyu ochiq va yig'ilgan — jadval sig'adi, «Amallar» aylantirishsiz`, async ({ page }) => {
      for (const menuOpen of [true, false]) {
        const table = await openStock(page, 1024, role, menuOpen);
        await expect(page.getByRole("button", { name: menuOpen ? "Yashirish" : "Menyuni kengaytirish" })).toHaveAttribute("aria-expanded", String(menuOpen));
        for (const width of [1024, 1280, 1366, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          await expectReachable(page, table, role === "admin" ? [PRINT, REMOVE] : [PRINT], `${width} px, menyu ${menuOpen ? "ochiq" : "yig'ilgan"}`);
        }
      }
      // < 1280: «Market» va «Chegara» nom ostida; < 1536: «Kod» va «Hisob vazni» ham (ikki nusxa — biri `display: none`).
      const stock = page.getByRole("table", { name: "Ombordagi mahsulotlar" });
      const headers = ["Kod", "Market", "Chegara", "Hisob vazni"];
      await page.setViewportSize({ width: 1024, height: 900 });
      for (const header of headers) await expect(stock.getByRole("columnheader", { name: header, exact: true })).toBeHidden();
      const row = stock.getByRole("row").filter({ hasText: "Kir yuvish mashinasi Samsung 7 kg" });
      const visibleText = (text: string) => row.getByText(text, { exact: true }).filter({ visible: true });
      await expect(visibleText("Texnomart-Samarqand-Markaziy")).toBeVisible();
      await expect(visibleText("Hisob vazni: 38,4 kg · hajm bo'yicha")).toBeVisible();
      await expect(visibleText("8806095501239")).toBeVisible();
      if (role === "admin") await expect(row.getByRole("button", { name: /kam qoldiq chegarasini o'zgartirish \(5\)/ })).toBeVisible();
      else await expect(row.getByText(/chegara 5/).filter({ visible: true })).toBeVisible();
      await page.setViewportSize({ width: 1536, height: 900 });
      for (const header of headers) await expect(stock.getByRole("columnheader", { name: header, exact: true })).toBeVisible();
      await expect(visibleText("Hisob vazni: 38,4 kg · hajm bo'yicha")).toHaveCount(0);
    });
  }

  test("1024 px, yon menyu ochiq: «Soni» 999 → 500, 120 yoziladi, 58×40 → 120 ta stiker", async ({ page }) => {
    const table = await openStock(page, 1024);
    await expect(page.getByRole("navigation").first()).toBeVisible();
    // Elchi kodi yo'q mahsulotda tugma yo'q.
    await expect(table.getByRole("button", { name: "«Elektr choynak» stikerini chop etish" })).toHaveCount(0);

    const printer = table.getByRole("button", { name: "«Simsiz quloqchin» stikerini chop etish" });
    await expectReachable(page, table, ["«Simsiz quloqchin» stikerini chop etish"], "1024 px");
    await printer.click();
    const dialog = page.getByRole("dialog", { name: "Stiker chop etish" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Simsiz quloqchin · Baraka Shop")).toBeVisible();

    const copies = dialog.getByRole("textbox", { name: "Stikerlar soni (1–500)" });
    await copies.fill("999");
    await expect(copies).toHaveValue("500");
    await copies.fill("120");
    await dialog.getByRole("radio", { name: "58×40 mm" }).click();
    await dialog.getByRole("button", { name: "Chop etish" }).click();

    await expect(dialog).toBeHidden();
    expect(await printedDocument(page)).toEqual({ labels: 120, page: "58mm 40mm", hasCode: true });
  });

  test("1440 px: ± bilan 3 ta, sukut o'lcham 40×30", async ({ page }) => {
    const table = await openStock(page, 1440);
    await table.getByRole("button", { name: "«Simsiz quloqchin» stikerini chop etish" }).click();
    const dialog = page.getByRole("dialog", { name: "Stiker chop etish" });
    await dialog.getByRole("button", { name: "Stikerlar sonini oshirish" }).click();
    await dialog.getByRole("button", { name: "Stikerlar sonini oshirish" }).click();
    await expect(dialog.getByRole("textbox", { name: "Stikerlar soni (1–500)" })).toHaveValue("3");
    await dialog.getByRole("button", { name: "Chop etish" }).click();
    await expect(dialog).toBeHidden();
    expect(await printedDocument(page)).toEqual({ labels: 3, page: "40mm 30mm", hasCode: true });
  });
});
