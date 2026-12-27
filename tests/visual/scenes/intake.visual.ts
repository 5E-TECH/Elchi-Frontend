import { defineScene, expect, fixture } from "../support/test";

/**
 * «Qabul va yaratish» sahnalari: market yangi buyurtmalari (menejer, HYBRID — tanlov paneli; market o'zi — faqat
 * chop etish) va bekor qilinganlarni marketga topshirish (superadmin — «Market QR kerak», USB skaner tayyor).
 * Ma'lumot sintetik (`tests/visual/fixtures/<sahna>/`), raqamlar maketdan; vaqtlar muzlatilgan soatdan oldin.
 *
 * Market id raqam: `/new-orders/:marketId` sahifasi `Number(marketId)` bilan so'raydi (spec'dagi `m7` — o'rinbosar).
 */

/** wTu14ux7 / rW9GHdyU — kunlik hisob: tablardagi sonlar va «N / M qabul qilindi». */
const intakeProgress = (marketId: string, waiting: number, received: number) => ({
  statusCode: 200,
  message: "ok",
  data: {
    business_day: "2026-10-15",
    totals: { total: waiting + received, received, waiting, received_amount: 0 },
    markets: [{ market_id: marketId, total: waiting + received, received, waiting, received_amount: 0, market: null }],
  },
});

defineScene({
  id: "market-new-orders",
  route: "/new-orders/7",
  role: "manager",
  branchType: "HYBRID",
  maket: ["manager-new-orders-market-detail"],
  api: {
    "GET orders/markets/7/new": fixture("market-new-orders/orders.json"),
    "GET orders/intake-progress": intakeProgress("7", 6, 4),
  },
  // Sukut — hammasi tanlangan (ega 2026-12-20): maketdagidek bittasi (№EL-110320) tanlovdan chiqariladi →
  // «5 ta buyurtma tanlandi».
  act: async (page) => {
    const row = page.getByRole("checkbox", { name: "№EL-110320 ni tanlash" });
    await expect(row).toBeChecked();
    await row.uncheck();
    await expect(row).not.toBeChecked();
    await expect(page.getByRole("button", { name: /Qabul qilish — 5 ta/ }).first()).toBeVisible();
  },
});

// Ega 2026-12-18: market o'z ro'yxatida chekni o'zi chop etadi (qabul yo'q) — ikkita buyurtma tanlangan,
// «Chop etish 2», izoh «… qabul qilishni pochta xodimi bajaradi»; «Qabul qilish» tugmasi va skaner yo'q.
defineScene({
  id: "market-own-new-orders",
  route: "/new-orders/5",
  role: "market",
  maket: ["market-new-orders-list"],
  api: {
    "GET orders/markets/5/new": fixture("market-new-orders/orders.json"),
    "GET orders/intake-progress": intakeProgress("5", 6, 4),
  },
  act: async (page) => {
    for (const id of ["10331", "10327"]) {
      const box = page.getByRole("checkbox", { name: `№EL-${Number(id) + 100_000} ni tanlash` }).first();
      await box.check();
      await expect(box).toBeChecked();
    }
    await expect(page.getByRole("button", { name: "Chop etish 2" }).first()).toBeEnabled();
    await expect(page.getByRole("button", { name: /Qabul qilish/ })).toHaveCount(0);
  },
});

// rW9GHdyU: bugun hammasi qabul qilingan market — «Qabul qilingan» o'zi ochiladi (maket yo'q, eng yaqini —
// «Bekor qilinganlar» dagi «Kutilmoqda | Topshirilgan»): kim, qachon qabul qilgan va hozirgi holat.
defineScene({
  id: "market-received-orders",
  route: "/new-orders/7",
  role: "manager",
  branchType: "HYBRID",
  maket: ["superadmin-neworders-cancelled-markets"],
  api: {
    "GET orders/markets/7/new": { statusCode: 200, message: "ok", data: [] },
    "GET orders/intake-progress": intakeProgress("7", 0, 4),
    "GET orders/markets/7/received": fixture("market-received-orders/received.json"),
  },
  act: async (page) => {
    await expect(page.getByRole("radio", { name: /Qabul qilingan/ })).toBeChecked();
    await expect(page.getByTestId("market-orders-received-summary")).toContainText("4 ta buyurtma");
  },
});

defineScene({
  id: "cancelled-handover",
  route: "/new-orders/cancelled/31",
  role: "superadmin",
  maket: ["superadmin-neworders-cancelled-handover"],
  api: {
    "GET orders/markets/31/cancelled": fixture("cancelled-handover/orders.json"),
    "GET orders/markets/cancelled": fixture("cancelled-handover/markets.json"),
  },
  // Market QR hali skanerlanmagan: USB skaner kutmoqda, «QR buzilgan» yopiq. Skan = topshirish (2026-11-15) —
  // «Marketga jo'natish» tugmasi yo'q, QR'dan keyin har skanerlangan buyurtma o'sha zahoti topshiriladi.
  act: async (page) => {
    await expect(page.getByText("Market QR kerak")).toBeVisible();
    await expect(page.getByRole("button", { name: /Marketga jo'natish/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "QR buzilgan" }).first()).toBeDisabled();
  },
});
