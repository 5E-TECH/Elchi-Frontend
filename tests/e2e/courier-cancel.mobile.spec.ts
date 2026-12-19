import { expect, test } from "@playwright/test";
import { chooseCancelReason, mockCourierCancelApi, openCancelDialog } from "./support/courierCancel";

/** Kuryer → «Bekor qilish» — 390px: pastki varaqa, sabab majburiy. */
test.describe("Kuryer bekor qilish oynasi — 390px", () => {
  test.describe.configure({ timeout: 90_000 });

  test("⭐ pastdan chiqadi, maydonlar va tugmalar ≥ 44px, gorizontal skroll yo'q; sabab bilan yuboriladi", async ({ page }) => {
    const { cancels, leaked } = await mockCourierCancelApi(page);
    const dialog = await openCancelDialog(page);

    const viewport = page.viewportSize()!;
    // Dizayn v2 varaqasi pastdan siljib chiqadi (250 ms) — joyiga tushgach o'lchanadi.
    await expect
      .poll(async () => {
        const settling = await dialog.boundingBox();
        return settling ? Math.abs(settling.y + settling.height - viewport.height) : Infinity;
      })
      .toBeLessThanOrEqual(1);
    const box = (await dialog.boundingBox())!;
    expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
    expect(box.width).toBeGreaterThanOrEqual(viewport.width - 1);

    const problems = await dialog.evaluate((root) => {
      const out: string[] = [];
      for (const el of Array.from(root.querySelectorAll<HTMLElement>("button, select, input:not([type=file]), textarea"))) {
        const r = el.getBoundingClientRect();
        if (r.height < 44) out.push(`${el.tagName} ${Math.round(r.height)}px "${el.textContent?.trim() || el.getAttribute("aria-label") || ""}"`);
        if (r.right > window.innerWidth + 1 || r.left < -1) out.push(`chiqib ketgan: ${el.tagName}`);
        if ((el.tagName === "SELECT" || el.tagName === "INPUT" || el.tagName === "TEXTAREA") && parseFloat(getComputedStyle(el).fontSize) < 16) {
          out.push(`${el.tagName} shrift ${getComputedStyle(el).fontSize} (iOS zoom)`);
        }
      }
      if (root.scrollWidth > root.clientWidth + 1) out.push("gorizontal skroll");
      return out;
    });
    expect(problems).toEqual([]);

    const submit = dialog.getByRole("button", { name: "Bekor qilish", exact: true });
    await expect(submit).toBeDisabled();
    await chooseCancelReason(page, dialog, "Mijoz javob bermadi");
    await submit.click();
    await expect(dialog).toHaveCount(0);
    expect(cancels.map((c) => c.body.reason)).toEqual(["CUSTOMER_NO_ANSWER"]);
    expect(leaked).toEqual([]);
  });

  test("isbot majburiy bo'lsa: sabab tugma yonida, «Bekor qilish» sig'adi va o'chiq", async ({ page }) => {
    const api = await mockCourierCancelApi(page);
    api.state.orders[0] = {
      ...api.state.orders[0],
      market: { name: "Zamon Market", expense_proof_conditions: ["cancel_any"] },
    } as never;
    const dialog = await openCancelDialog(page);
    await chooseCancelReason(page, dialog, "Mijoz rad etdi");

    const submit = dialog.getByRole("button", { name: "Bekor qilish", exact: true });
    await expect(submit).toBeDisabled();
    await expect(dialog.getByText("Bekor qilishda rasm yoki video majburiy").last()).toBeVisible();
    const fits = await submit.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= window.innerWidth);
    expect(fits).toBe(true);
  });

  test("⭐ rasm va katta video: foiz ko'rinadi, to'xtatilsa qayta bosishda to'xtagan joyidan davom etadi", async ({ page }) => {
    const { uploads, cancels, leaked } = await mockCourierCancelApi(page);
    uploads.chunkDelayMs = 400;
    const dialog = await openCancelDialog(page);
    await chooseCancelReason(page, dialog, "Mijoz rad etdi");
    await dialog.locator('input[type="file"]').setInputFiles([
      { name: "eshik.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgo=", "base64") },
      { name: "topshirish.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(3.5 * 1024 * 1024) },
    ]);
    await expect(dialog.getByText("2 / 5")).toBeVisible();

    const submit = dialog.getByRole("button", { name: "Bekor qilish", exact: true });
    await submit.click();
    const bar = dialog.getByRole("progressbar", { name: "topshirish.mp4" });
    await expect.poll(async () => Number(await bar.getAttribute("aria-valuenow"))).toBeGreaterThan(25);
    await dialog.getByRole("button", { name: "topshirish.mp4 — yuklashni to'xtatish" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Yuklash to'xtatildi" })).toBeAttached();
    expect(cancels).toEqual([]);

    const before = uploads.calls.length;
    const received = uploads.received.size;
    expect(received).toBeGreaterThan(0);
    await submit.click();
    await expect(dialog).toHaveCount(0);
    const resumed = uploads.calls.slice(before);
    // Yuborilgan bo'laklar ham, yuklangan rasm ham qayta ketmaydi.
    expect(resumed[0]).toBe("status");
    expect(resumed.at(-1)).toBe("complete");
    expect(resumed.filter((call) => call.startsWith("chunk")).length).toBeLessThanOrEqual(4 - received);
    expect(cancels.map((call) => call.body.proofFileKeys)).toEqual([["proof/kichik-1.jpg", "proof/katta.mp4"]]);
    expect(leaked).toEqual([]);
  });

  test("5 ta fayl: yuklanayotgan qator foizi va «To'xtatish» bilan ekranda ko'rinadi", async ({ page }) => {
    const { uploads } = await mockCourierCancelApi(page);
    uploads.chunkDelayMs = 1_000;
    const dialog = await openCancelDialog(page);
    await chooseCancelReason(page, dialog, "Mijoz rad etdi");
    await dialog.locator('input[type="file"]').setInputFiles([
      ...[1, 2, 3, 4].map((n) => ({
        name: `rasm-${n}.png`, mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgo=", "base64"),
      })),
      { name: "topshirish.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(3.5 * 1024 * 1024) },
    ]);
    await dialog.getByRole("button", { name: "Bekor qilish", exact: true }).click();
    await expect(dialog.getByRole("progressbar", { name: "topshirish.mp4" })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("button", { name: "topshirish.mp4 — yuklashni to'xtatish" })).toBeInViewport({ ratio: 1 });
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  });

  test("bir bo'lakda aloqa uzilsa o'zi davom etadi — kuryer qayta bosmaydi", async ({ page }) => {
    const { uploads, cancels } = await mockCourierCancelApi(page);
    uploads.dropChunk = 1;
    const dialog = await openCancelDialog(page);
    await chooseCancelReason(page, dialog, "Mijoz rad etdi");
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "topshirish.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(2.5 * 1024 * 1024),
    });
    await dialog.getByRole("button", { name: "Bekor qilish", exact: true }).click();
    await expect.poll(() => uploads.calls.filter((call) => call === "chunk 1").length).toBeGreaterThan(0);
    await expect(dialog.getByRole("progressbar")).toBeVisible();
    uploads.dropChunk = null;
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });
    expect(uploads.calls.filter((call) => call === "start")).toHaveLength(1);
    expect(cancels.map((call) => call.body.proofFileKeys)).toEqual([["proof/katta.mp4"]]);
  });
});
