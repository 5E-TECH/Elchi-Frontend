import { expect, test, type Page } from "@playwright/test";
import { mockOrderDetailApi, openOrderDetail, ORDER_96 } from "./support/orderDetail";

/**
 * SOTISH / BEKOR QILISH tugmalari — hududiy menejer, detal sahifa.
 * Backend (sellOrder / cancelOrder / partlySellOrder) faqat status === WAITING buyurtmani qabul qiladi:
 * post_id bor, yoki (H06, BE #939) pochtasiz, lekin filial qo'lida (holder BRANCH, kuryerda emas).
 * Tugma ham faqat shunda chiqadi.
 */
const REGIONAL_MANAGER = {
  id: "501",
  role: "manager",
  name: "Hududiy menejer",
  status: "active",
  branch_id: "12",
  branch: { id: "12", name: "Urganch filiali", type: "REGIONAL" },
  // Sotish/bekor ruxsati (5c9faf0 dan beri tafsilot ham shu bayroqni talab qiladi) — bu yerda
  // tugmalar faqat status va post_id ga qarab yashirilishi tekshiriladi, bayroq doim yoqiq.
  can_sell_cancel: true,
};

// Filialda turgan buyurtma (kuryer qo'lida emas) — LC-04 qoidasi aralashmasin.
const baseOrder = { ...ORDER_96, holder_type: "BRANCH", holder_branch_id: "12", holder_courier_id: null, courier_id: null };

const actionButtons = (page: Page) =>
  page.locator("button").filter({ hasText: /^(Sotish|Bekor qilish)$/ });

test.describe("Sotish/Bekor qilish — hududiy menejer", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.describe.configure({ timeout: 90_000 });

  for (const status of ["new", "received", "on the road"]) {
    test(`${status} (post_id bor) — tugmalar YO'Q`, async ({ page }) => {
      const { leaked } = await mockOrderDetailApi(page, { ...baseOrder, status }, { profile: REGIONAL_MANAGER });
      await openOrderDetail(page);
      await expect(actionButtons(page)).toHaveCount(0);
      expect(leaked).toEqual([]);
    });
  }

  test("⭐ H06: waiting, post_id=null, filial qo'lida (BRANCH) — tugmalar BOR", async ({ page }) => {
    const { leaked } = await mockOrderDetailApi(
      page,
      { ...baseOrder, status: "waiting", post_id: null },
      { profile: REGIONAL_MANAGER },
    );
    await openOrderDetail(page);
    await expect(actionButtons(page)).toHaveText(["Bekor qilish", "Sotish"]);
    expect(leaked).toEqual([]);
  });

  test("waiting, post_id=null, kuryer qo'lida — tugmalar YO'Q (backend 400 «Buyurtma hech qaysi pochtada emas»)", async ({ page }) => {
    const { leaked } = await mockOrderDetailApi(
      page,
      { ...baseOrder, status: "waiting", post_id: null, holder_type: "COURIER", holder_branch_id: null, holder_courier_id: "93", courier_id: "93" },
      { profile: REGIONAL_MANAGER },
    );
    await openOrderDetail(page);
    await expect(actionButtons(page)).toHaveCount(0);
    expect(leaked).toEqual([]);
  });

  test("waiting, post_id=null, holder filial emas (HQ) — tugmalar YO'Q", async ({ page }) => {
    const { leaked } = await mockOrderDetailApi(
      page,
      { ...baseOrder, status: "waiting", post_id: null, holder_type: "HQ", holder_branch_id: "1" },
      { profile: REGIONAL_MANAGER },
    );
    await openOrderDetail(page);
    await expect(actionButtons(page)).toHaveCount(0);
    expect(leaked).toEqual([]);
  });

  test("⭐ waiting + post_id — tugmalar bor, Sotish muvaffaqiyatli o'tadi", async ({ page }) => {
    const order: Record<string, unknown> = { ...baseOrder, status: "waiting", post_id: "90" };
    const { leaked, writes } = await mockOrderDetailApi(page, order, {
      profile: REGIONAL_MANAGER,
      onWrite: (method, path) => {
        if (method !== "POST" || path !== `orders/sell/${order.id}`) return undefined;
        // Backend sotilgan buyurtmani qaytaradi — keyingi GET ham yangi holatni ko'radi.
        order.status = "sold";
        return { statusCode: 200, message: "ok", data: { ...order } };
      },
    });
    await openOrderDetail(page);

    // Maket `manager-orders-detail`: «Bekor qilish» (danger-soft), keyin asosiy «Sotish».
    await expect(actionButtons(page)).toHaveText(["Bekor qilish", "Sotish"]);
    await actionButtons(page).filter({ hasText: "Sotish" }).click();

    const submit = page.locator("button").filter({ hasText: /^Sotish$/ }).last();
    await expect(submit).toBeEnabled();
    const sellRequest = page.waitForRequest(
      (request) => request.method() === "POST" && request.url().endsWith(`/orders/sell/${order.id}`),
    );
    await submit.click();
    await sellRequest;

    // Oyna yopildi, holat "Sotilgan", tugmalar yo'qoldi.
    await expect(actionButtons(page)).toHaveCount(0);
    await expect(page.getByText("Sotilgan").first()).toBeVisible();
    expect(writes).toEqual([`POST orders/sell/${order.id}`]);
    expect(leaked).toEqual([]);
  });
});
