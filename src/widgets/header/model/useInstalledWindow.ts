import { useEffect } from "react";
import { useMediaQuery } from "./useMediaQuery";

/** O'rnatilgan ilova oynasi (PWA): brauzerning manzil qatori va «orqaga» tugmasi yo'q. `minimal-ui` da ular bor. */
export const APP_WINDOW_QUERY = "(display-mode: standalone), (display-mode: window-controls-overlay)";
/** To'liq ekran: o'rnatilgan oyna ham, oddiy brauzer ham shu rejimni qaytaradi. */
export const FULLSCREEN_QUERY = "(display-mode: fullscreen)";
/** Shu oyna (tab) to'liq ekrandan oldin o'rnatilgan ilova bo'lganmi. */
const STORAGE_KEY = "elchi:app-window";

const readFlag = () => {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * Ilova kompyuterga o'rnatilgan dastur oynasida ochilganmi (ega 2026-12-19: «Kompyuterga o'rnatilgan dasturda orqaga
 * qaytish tugmasi yo'q»). To'liq ekranda rejim ikkalasida bir xil — oynaning undan oldingi holati eslab qolinadi:
 * o'rnatilgan ilovada tugmalar yo'qolmaydi, oddiy brauzerda paydo bo'lmaydi.
 */
export const useInstalledWindow = (): boolean => {
  const isAppWindow = useMediaQuery(APP_WINDOW_QUERY);
  const isFullscreen = useMediaQuery(FULLSCREEN_QUERY);

  useEffect(() => {
    if (isFullscreen) return;
    try {
      if (isAppWindow) window.sessionStorage.setItem(STORAGE_KEY, "1");
      else window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Saqlash yopiq — to'liq ekranda tugmalar ko'rinmaydi, qolgani ishlaydi.
    }
  }, [isAppWindow, isFullscreen]);

  return isAppWindow || (isFullscreen && readFlag());
};
