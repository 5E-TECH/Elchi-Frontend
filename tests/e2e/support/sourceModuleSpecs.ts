/**
 * Brauzer ichida ilovaning MANBA modulini (`await import("/src/...ts")`) to'g'ridan-to'g'ri import qiladigan spec'lar.
 * Bunday URL'ni faqat Vite dev server beradi. CI'da e2e build qilingan ilovada (`E2E_SERVER=build`, `vite preview`)
 * yuradi, shuning uchun bu spec'lar alohida `chromium-src` loyihasida dev server'ga (yonidagi port) boradi
 * (`playwright.config.ts`). Yangi shunday spec qo'shilsa — shu ro'yxatga; `src/test/e2eServerMode.test.ts` tekshiradi.
 */
export const SOURCE_MODULE_SPECS = /(^|\/)receipt-print\.desktop\.spec\.ts$/;
