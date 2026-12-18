import { expect, type Page } from "@playwright/test";

/**
 * Ilova qobig'i (`h-dvh overflow-hidden`) joyida: fokus olgan yashirin (`sr-only`) radio/input brauzerni qobiqning
 * o'zini surishga majbur qilmagan. 2026-12-18: «Qaysi ovozda» (Sozlamalar → Skaner) va «Foydalanuvchi qo'shish» →
 * «Qo'lda kiritish» tanlansa, butun ilova ekrandan chiqib, sahifa bo'sh qolardi (`<main>` da `relative` yo'q edi).
 * Skroll faqat `<main>` da bo'lishi kerak — qobiqning `scrollTop`/`scrollLeft` doim 0.
 */
export const expectShellInPlace = async (page: Page) => {
  await expect(page.locator('[data-shell-slot="topbar"]')).toBeInViewport();
  expect(
    await page.evaluate(() => {
      const shell = document.querySelector('[data-shell-slot="column"]')?.parentElement;
      return shell ? { top: shell.scrollTop, left: shell.scrollLeft } : null;
    }),
  ).toEqual({ top: 0, left: 0 });
};
