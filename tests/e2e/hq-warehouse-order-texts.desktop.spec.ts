import { expect, test } from "@playwright/test";
import { MANAGER, mockCancelStagesApi, ORDER_AT_HQ } from "./support/cancelStages";

/**
 * OMBOR E2E G BLOKI (staging, 2026-12-18, Markaziy ombor kaliti yoqiq) — tushunarlilik tuzatishlari. №648 kabi:
 * Markaziy ombordan ketgan buyurtma Urgut filialida bekor bo'lib, filialda turibdi (menejer ko'rinishi).
 *  - Sarlavhadagi «Ombordan · Markaziy ombor» maslahati — «Markaziy ombordan olinadi» («viloyat omboridan» emas).
 *  - «Qaytarish yo'li» — marketga topshirish emas, bosh ofis orqali Markaziy omborga qaytish.
 *  - Tarixdagi yaratish yozuvi — «Ombor: Markaziy ombor», «Ombor turi: Markaziy ombor» (xom «Warehouse: #1» emas).
 */
const ORDER_648 = {
  ...ORDER_AT_HQ,
  id: "648",
  holder_type: "BRANCH",
  holder_branch_id: "12",
  post_id: "216",
  canceled_post_id: null,
  branch: { id: "12", name: "Urgut filiali" },
  fulfillment_source: "WAREHOUSE",
  warehouse: { id: "1", name: "Markaziy ombor", branch_id: "1", kind: "HQ" },
};

const event = (id: string, at: string, fields: Record<string, unknown>) => ({
  id,
  order_id: "648",
  changed_by: "1",
  changed_by_role: "system",
  created_at: at,
  ...fields,
});

const TRACKING_648 = [
  event("t2", "2026-12-18T20:40:00+05:00", {
    action: "cancelled",
    from_status: "waiting",
    to_status: "cancelled",
    old_value: { status: "waiting" },
    new_value: { status: "cancelled" },
    changed_by: "26",
    changed_by_role: "courier",
    actor: { name: "Akmal Rahimov", role: "courier" },
  }),
  event("t1", "2026-12-18T19:55:00+05:00", {
    action: "created",
    new_value: { status: "new" },
    changed_by_role: "superadmin",
    actor: { name: "Bosh admin", role: "superadmin" },
    audit: {
      changes: [
        { field: "fulfillment_source", old: null, new: "WAREHOUSE" },
        { field: "warehouse_id", old: null, new: "1" },
        { field: "warehouse_kind", old: null, new: "HQ" },
      ],
    },
  }),
];

test.describe("Markaziy ombor buyurtmasi — matnlar (ombor e2e G bloki), 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.describe.configure({ timeout: 90_000 });

  test("menejer tafsiloti: manba maslahati, «Qaytarish yo'li» Markaziy omborga, tarixda «Ombor: Markaziy ombor»", async ({ page }) => {
    const { leaked } = await mockCancelStagesApi(page, {
      profile: MANAGER,
      details: [ORDER_648],
      tracking: { "648": TRACKING_648 },
    });
    await page.goto("/orders/edit/648");

    const header = page.locator("main header").first();
    const badge = header.getByTestId("fulfillment-source-badge");
    await expect(badge).toBeVisible({ timeout: 60_000 });
    await expect(badge).toHaveText("Ombordan · Markaziy ombor");
    await expect(badge).toHaveAttribute("title", "Ombordan · Markaziy ombor. Mahsulot Markaziy ombordan olinadi");

    const card = page.getByTestId("order-return-path");
    await expect(card).toContainText("Kuryerdan omborgacha — oxirgi qadam kutilmoqda");
    const pending = card.getByTestId("return-path-pending");
    await expect(pending).toContainText("Markaziy omborga qaytarish");
    await expect(pending).toContainText("Bosh ofisga jo'natilishi kutilmoqda — mahsulot Markaziy omborga qaytadi");
    await expect(card).not.toContainText("Marketga topshirish");
    await expect(card).not.toContainText("olib ketishi");

    // Tarix bloki yig'iq bo'lishi mumkin — ochib, ko'rinadigan matnni tekshiramiz.
    const created = page.locator("[data-tracking-audit-changes]").first();
    const expand = page.getByRole("button", { name: "Tarixni ko'rsatish" });
    if (await expand.isVisible()) await expand.click();
    await expect(created).toBeVisible();
    const lines = await created.innerText();
    expect(lines).toMatch(/Manba:\s*Ombordan/);
    expect(lines).toMatch(/Ombor:\s*Markaziy ombor/);
    expect(lines).toMatch(/Ombor turi:\s*Markaziy ombor/);
    expect(lines).not.toMatch(/Warehouse|#1|\bHQ\b/);
    expect(leaked).toEqual([]);
  });
});
