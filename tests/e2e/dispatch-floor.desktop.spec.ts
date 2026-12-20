import { expect, test } from "@playwright/test";
import {
  BULK_CANCEL_COMMENT,
  BULK_SOLD_COMMENT,
  FOREIGN_TOKEN,
  hidScan,
  markResult,
  mockCourierBulkApi,
  mockDispatchApi,
  openCourierBulk,
  openDispatch,
} from "./support/floor";
import { toast } from "./support/toast";

/** G3 «Biriktirish» va «Tezkor amal» (dizayn v2) — 1440px: skan → tanlash → kuryer oynasi; belgilash → tasdiq → so'rovlar. */
test.describe("Biriktirish va Tezkor amal — 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.describe.configure({ timeout: 90_000 });

  test("⭐ /dispatch: USB skan qo'shadi va tanlaydi, takror — ogohlantirish; kuryer oynasi → POST faqat tanlanganlar", async ({ page }) => {
    const api = await mockDispatchApi(page);
    await openDispatch(page);
    await expect.poll(() => api.courierQueries[0]).toEqual({ page: "1", limit: "10000", status: "active" });

    for (const token of ["tok-10285", "tok-10316", "tok-10342"]) {
      await hidScan(page, token);
      await expect(page.getByRole("checkbox", { name: `№EL-${Number(token.slice(4)) + 100_000} ni tanlash` })).toBeChecked();
    }
    await expect(page.getByText("3 ta buyurtma tanlandi")).toBeVisible();

    await hidScan(page, "tok-10285");
    // Sahifadagi ogohlantirish (skan natijasi global ovoz/xabar qatlamida ham chiqadi — shuning uchun kontent ichida).
    await expect(
      page.locator("[data-shell-slot=content]").getByText("Bu buyurtma allaqachon ro'yxatga qo'shilgan"),
    ).toBeVisible();
    expect(api.lookups).toEqual(["tok-10285", "tok-10316", "tok-10342"]);

    await page.getByRole("checkbox", { name: "№EL-110342 ni tanlash" }).uncheck();
    await page.getByRole("button", { name: "Kuryerga biriktirish — 2 ta" }).click();

    const dialog = page.getByRole("dialog", { name: "Kuryerni tanlang" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("2 ta buyurtma shu kuryerga biriktiriladi");
    const submit = dialog.getByRole("button", { name: "Biriktirish — 2 ta" });
    await expect(submit).toBeDisabled();
    await dialog.getByRole("radio", { name: /Jasur Karimov/ }).click();
    await expect(submit).toBeEnabled();
    const request = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/orders/assign-to-courier"));
    await submit.click();
    await request;

    await expect(dialog).toHaveCount(0);
    await expect(toast(page, "2 ta buyurtma Jasur Karimovga biriktirildi")).toBeVisible();
    expect(api.assigns).toEqual([{ courier_id: "264", order_ids: ["10285", "10316"] }]);
    // Biriktirilganlar ro'yxatdan chiqadi, tanlanmagani qoladi.
    await expect(page.getByRole("checkbox", { name: "№EL-110285 ni tanlash" })).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: "№EL-110342 ni tanlash" })).not.toBeChecked();
    expect(api.leaked).toEqual([]);
  });

  test("/dispatch: begona QR (403 order_not_in_your_branch) — «Bu buyurtma sizning filialingizda emas», ro'yxatga qo'shilmaydi", async ({
    page,
  }) => {
    const api = await mockDispatchApi(page);
    await openDispatch(page);

    await hidScan(page, FOREIGN_TOKEN);
    await expect(
      page.locator("[data-shell-slot=content]").getByText("Bu buyurtma sizning filialingizda emas"),
    ).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /ni tanlash/ })).toHaveCount(0);
    expect(api.lookups).toEqual([FOREIGN_TOKEN]);

    // Keyingi to'g'ri skan odatdagidek qo'shiladi (rad etilgan skandan keyin sahifa darvozani 600 ms yopadi).
    await page.waitForTimeout(300);
    await hidScan(page, "tok-10285");
    await expect(page.getByRole("checkbox", { name: "№EL-110285 ni tanlash" })).toBeChecked();
    expect(api.leaked).toEqual([]);
  });

  test("⭐ /courier-bulk: Bekor / Ertaga belgilari → «Kunni yakunlash» tasdig'i → faqat sotish va bekor so'rovlari", async ({ page }) => {
    const api = await mockCourierBulkApi(page);
    await openCourierBulk(page);
    expect(api.listQueries[0]).toMatchObject({ status: "waiting", page: "1", limit: "100", scope: "actionable" });

    await markResult(page, "Feruza Mirzayeva", "Sotildi");
    await markResult(page, "Ali Valiyev", "Bekor");
    await markResult(page, "Dilnoza Rahimova", "Ertaga");

    const finalize = page.getByRole("button", { name: "Kunni yakunlash", exact: true });
    await finalize.click();
    let confirm = page.getByRole("alertdialog", { name: "Kunni yakunlashni tasdiqlang" });
    await expect(confirm).toContainText("3 ta buyurtma: quyidagilar bajariladi");
    await confirm.getByRole("button", { name: "Orqaga" }).click();
    await expect(confirm).toHaveCount(0);
    expect([...api.sells, ...api.cancels]).toEqual([]);

    await finalize.click();
    confirm = page.getByRole("alertdialog", { name: "Kunni yakunlashni tasdiqlang" });
    await confirm.getByRole("button", { name: "Tasdiqlash" }).click();

    await expect(toast(page, "Kun yakunlandi")).toBeVisible();
    expect(api.sells).toEqual([{ id: "10401", body: { comment: BULK_SOLD_COMMENT } }]);
    expect(api.cancels).toEqual([{ id: "10402", body: { comment: BULK_CANCEL_COMMENT } }]);
    // «Ertaga» — so'rovsiz, ro'yxatda qoladi.
    await expect(page.getByRole("radiogroup", { name: "Dilnoza Rahimova: natija" })).toBeVisible();
    expect(api.leaked).toEqual([]);
  });

  test("⭐ /courier-bulk: sukut «Sotildi» (BeePost) — belgilanmaganlar katak bilan tasdiqlanib bulk bilan sotiladi", async ({ page }) => {
    const api = await mockCourierBulkApi(page);
    await openCourierBulk(page);

    // Hamma qatorda sukut «Sotildi» (ega 2026-11-21: kunni yakunlash BeePost'dagidek).
    for (const name of ["Feruza Mirzayeva", "Ali Valiyev", "Dilnoza Rahimova"]) {
      await expect(
        page.getByRole("radiogroup", { name: `${name}: natija` }).getByRole("radio", { name: "Sotildi" }),
      ).toHaveAttribute("aria-checked", "true");
    }
    await markResult(page, "Ali Valiyev", "Bekor");

    await page.getByRole("button", { name: "Kunni yakunlash", exact: true }).click();
    const confirm = page.getByRole("alertdialog", { name: "Kunni yakunlashni tasdiqlang" });
    await expect(confirm).toContainText("2 ta sotilgan deb belgilanadi");
    await expect(confirm).toContainText("2 tasi belgilanmagan (skanerlanmagan)");
    const submit = confirm.getByRole("button", { name: "Tasdiqlash" });
    await expect(submit).toBeDisabled();
    await confirm.getByRole("checkbox", { name: "Belgilanmagan 2 ta buyurtma SOTILISHINI tushunaman" }).check();
    await submit.click();

    await expect(toast(page, "Kun yakunlandi")).toBeVisible();
    // Ikki so'rov: avval bekor, keyin sotish — bitta yakunlash kaliti bilan.
    expect(api.bulkCalls.map(({ action, orderIds }) => ({ action, orderIds }))).toEqual([
      { action: "cancel", orderIds: ["10402"] },
      { action: "sell", orderIds: ["10401", "10403"] },
    ]);
    expect(api.bulkCalls[0].key).toMatch(/^courier-bulk:/);
    expect(api.bulkCalls[1].key).toBe(api.bulkCalls[0].key);
    expect(api.requests.every((request) => request.source === "courier-bulk")).toBe(true);
    expect(api.leaked).toEqual([]);
  });

  test("⭐ /courier-bulk: xato berganlar oynasi — backend sababi bilan, bajarilganlar soni; xato bergan belgi qoladi", async ({ page }) => {
    const api = await mockCourierBulkApi(page, { failWith: { "10402": "Buyurtma holati bekor qilishga mos emas" } });
    await openCourierBulk(page);

    await markResult(page, "Feruza Mirzayeva", "Sotildi");
    await markResult(page, "Ali Valiyev", "Bekor");
    await markResult(page, "Dilnoza Rahimova", "Ertaga");
    await page.getByRole("button", { name: "Kunni yakunlash", exact: true }).click();
    await page
      .getByRole("alertdialog", { name: "Kunni yakunlashni tasdiqlang" })
      .getByRole("button", { name: "Tasdiqlash" })
      .click();

    const dialog = page.getByRole("dialog", { name: "Yakunlashda xatolik" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("1 ta buyurtma yakunlanmadi");
    await expect(dialog).toContainText("1 ta buyurtma muvaffaqiyatli yakunlandi");
    await expect(dialog).toContainText("1 ta buyurtma ertaga qoldirildi.");
    const rows = dialog.getByRole("list", { name: "Yakunlanmagan buyurtmalar" }).getByRole("listitem");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("№EL-110402 · Ali Valiyev");
    await expect(rows.first()).toContainText("Buyurtma holati bekor qilishga mos emas");
    expect(api.requests.every((request) => request.source === "courier-bulk")).toBe(true);

    await dialog.getByRole("button", { name: "Tushunarli" }).click();
    await expect(dialog).toHaveCount(0);
    // Xato bergan buyurtma «Bekor» belgisi bilan ro'yxatda qoladi (qayta urinishda «sotildi» bo'lib ketmaydi).
    await expect(
      page.getByRole("radiogroup", { name: "Ali Valiyev: natija" }).getByRole("radio", { name: "Bekor" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(api.leaked).toEqual([]);
  });
});
