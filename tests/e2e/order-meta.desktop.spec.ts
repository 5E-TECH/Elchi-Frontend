import { expect, test } from "@playwright/test";
import { mockOrderDetailApi, openOrderDetail } from "./support/orderDetail";

/**
 * BUYURTMA MA'LUMOTLARI (OrderMeta) — 1440px.
 * Tartib (ega 2026-12-16, UX tahlili 1-bosqich): O'NG ustunda Mijoz + Manzil → To'lov → Meta; qisman sotuv banneri;
 * kuryer tel: havolasi.
 */
test.describe("Buyurtma ma'lumotlari — 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.describe.configure({ timeout: 90_000 });

  test("o'ng ustunda Mijoz va To'lovdan pastda; kuryer + tel; banner; gorizontal skroll yo'q", async ({ page }) => {
    const { leaked } = await mockOrderDetailApi(page);
    await openOrderDetail(page);

    const meta = page.getByTestId("order-meta");
    const customer = page.getByRole("heading", { name: "Mijoz", exact: true });
    const products = page.getByRole("heading", { name: "Mahsulotlar", exact: true });
    const payment = page.getByRole("heading", { name: "To'lov", exact: true });
    const [metaBox, customerBox, productsBox, paymentBox] = await Promise.all([
      meta.boundingBox(),
      customer.boundingBox(),
      products.boundingBox(),
      payment.boundingBox(),
    ]);
    // O'ng ustun: mahsulotlardan o'ngda; mijoz va to'lov birinchi ekranda, meta ulardan pastda.
    expect(metaBox!.x).toBeGreaterThan(productsBox!.x + 100);
    expect(metaBox!.y).toBeGreaterThan(customerBox!.y);
    expect(metaBox!.y).toBeGreaterThan(paymentBox!.y);
    expect(paymentBox!.y).toBeLessThan(900);
    await expect(page.getByTestId("meta-id")).toHaveCount(0);
    await expect(page.getByTestId("meta-delivery")).toHaveCount(0);

    await expect(page.getByTestId("meta-courier")).toContainText("Xorazm Courier");
    await expect(page.getByTestId("meta-courier").locator("a")).toHaveAttribute("href", "tel:+998970000090");
    await expect(page.getByTestId("meta-holder")).toContainText("Kuryerda: Xorazm Courier");
    await expect(page.getByTestId("order-parent-banner")).toContainText("№EL-100095");

    const overflow = await page
      .locator("main:has([data-shell-slot=content])")
      .evaluate((main) => main.scrollWidth - main.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(leaked).toEqual([]);
  });
});
