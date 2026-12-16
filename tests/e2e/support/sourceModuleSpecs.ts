/**
 * Ilovaning MANBA moduli URL'iga (`/src/...`) tayanadigan spec'lar: brauzerda `await import("/src/...ts")` qiladi yoki
 * modul so'rovini `page.route(/\/src\/main\.tsx/)` bilan to'xtatadi / almashtiradi (paket yuklanmasligi, sahifa
 * moduli yiqilishi). Bunday URL'lar faqat Vite dev server'da bor (build'da — `/assets/<xesh>.js`). CI'da e2e build qilingan ilovada (`E2E_SERVER=build`, `vite preview`)
 * yuradi, shuning uchun bu spec'lar alohida `chromium-src` loyihasida dev server'ga (yonidagi port) boradi
 * (`playwright.config.ts`). Yangi shunday spec qo'shilsa — shu ro'yxatga; `src/test/e2eServerMode.test.ts` tekshiradi.
 * Bu spec'lar va ular ishlatadigan yordamchilar ilova manzilini `http://127.0.0.1:4173` deb qotirmasin — loyihaning
 * `baseURL` idan olsin (`test.info().project.use.baseURL`), aks holda CI'da (4174) sahifa ochilmaydi.
 */
export const SOURCE_MODULE_SPECS = /(^|\/)(receipt-print|legacy-fallback|runtime-error)\.desktop\.spec\.ts$/;
