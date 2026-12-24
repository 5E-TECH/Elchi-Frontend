import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./app/ui/App";
import { registerBeforeLogout } from "./auth/authService";
import { primeDeviceName } from "./auth/deviceName";
import { unsubscribePushOnLogout } from "./features/push-notifications/lib/pushClient";
import { registerServiceWorker } from "./features/push-notifications/lib/swRegistration";
import { captureInstallPrompt } from "./features/pwa-install/lib/installPrompt";
import { preloadLoginPage } from "./app/lib/loginPagePreload";
import { i18nReady, startsOnLogin } from "./i18n";
import { recordChunkOutage } from "./shared/api/outageLog";
import { reloadForNewVersion } from "./shared/lib/chunkError";
import { setChunkOutageReporter } from "./shared/lib/chunkWarmup";
import { installBrowserTranslateGuard } from "./shared/lib/browserTranslateGuard";

// Zaxira bloklari (index.html, js9ndYwA): ilova kodi ishga tushdi — «Brauzeringiz eskirgan» ham, «Ilovani yuklab
// bo'lmadi» ham kerak emas. Chizishni (tarjimalar) KUTMASDAN olib tashlanadi; blok yo'qolgach index.html dagi yuklanish
// xatosi kuzatuvchisi ham hech narsa qilmaydi (keyingi xatolar — ErrorBoundary, `shared/lib/chunkError.ts`).
const bootFallback = document.getElementById("boot-fallback");
for (const id of ["legacy-fallback", "boot-fallback"]) document.getElementById(id)?.remove();

// Chrome tarjimasi matn tugunlarini almashtiradi — React yangilanishida `NotFoundError` va «Kutilmagan xato» bo'lmasin
// (kuryer/market buyurtma sahifasi, 2026-12-16). Birinchi chizishdan OLDIN.
installBrowserTranslateGuard();

// «Ilovani o'rnatish» (KI-2): `beforeinstallprompt` sahifa yuklanishi bilan bir marta keladi — tarjimalar va birinchi
// chizishni KUTMASDAN ushlanadi (aks holda hodisa o'tib ketadi va «O'rnatish» tugmasi chiqmaydi).
captureInstallPrompt();

// Bo'lim fayli yuklanmasa sahifa bu yerdan qayta YUKLANMAYDI (sekin internet, 6-qadam): menyuga tegish bilan fonda
// yuklanayotgan fayl uzilsa ham ochiq forma yo'qolardi. Jim qayta urinish — `shared/lib/chunkWarmup.ts`, yangi versiya
// va «Qayta urinish» — `shared/ui/ErrorBoundary.tsx`. Uzilishlar tarmoq jurnaliga yoziladi.
setChunkOutageReporter(recordChunkOutage);

// «Sessiyalar» (Elchi Pochta #3): aniq qurilma nomi (Client Hints — model, OT va brauzer versiyasi) fonda bir marta
// hisoblanib saqlanadi; kirish va refresh so'rovlari uni kutmaydi (`auth/deviceName.ts`).
void primeDeviceName();

// Tanlangan til (ru/en) fayllari yuklangach chiziladi — bir lahza o'zbekcha
// matn ko'rinib qolmasin.
const render = () =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
// To'g'ridan-to'g'ri `/login`: kirish sahifasi moduli ham tarjimalar bilan parallel — birinchi chizishda forma
// (`app/lib/loginPage.tsx`). Yuklanmasa — oddiy `lazy` yo'li.
const firstScreen = startsOnLogin() ? preloadLoginPage().catch(() => undefined) : undefined;
// Tarjimalar kelmadi (hali hech narsa chizilmagan, yo'qoladigan forma yo'q): sahifa bir marta qayta yuklanadi, bo'lmasa —
// index.html dagi «Ilovani yuklab bo'lmadi» bloki (tarjimasiz kalitlar ko'rinmasin); aloqa qaytsa o'zi qayta yuklanadi.
const showBootFailure = (error: unknown) => {
  console.error("Ilova yuklanmadi:", error);
  if (reloadForNewVersion()) return;
  if (!bootFallback) {
    render();
    return;
  }
  document.body.prepend(bootFallback);
  document.documentElement.classList.add("elchi-boot-failed");
  window.addEventListener("online", () => window.location.reload());
};
void Promise.all([i18nReady, firstScreen]).then(render, showBootFailure);

// Web Push uchun Service Worker (QgqO0CdZ). Faqat PROD: dev'da HMR bilan
// urushmasin. Sahifa to'liq yuklangach — birinchi chizishni sekinlashtirmasin.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    // Yiqilsa — sabab saqlanadi, push darhol «Bu brauzerda mavjud emas» bo'ladi (`lib/swRegistration.ts`).
    void registerServiceWorker();
  });
}

// Logout'da push obunasi token bekor qilinishidan OLDIN serverdan o'chadi.
registerBeforeLogout(unsubscribePushOnLogout);

// TEST muhit (staging, test-admin.elchipochta.uz): «TEST muhit» belgisi va «[TEST]» sarlavha. Shart build vaqtida
// hisoblanadi (`.env.production` → `VITE_APP_ENV=production`) — production bundle'da bu blok ham, chunk ham yo'q.
if (import.meta.env.VITE_APP_ENV === "staging") {
  void import("./widgets/staging-banner").then(({ mountStagingBanner }) => mountStagingBanner());
}
