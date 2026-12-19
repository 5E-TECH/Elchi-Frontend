import { useCallback, useContext } from "react";
import {
  UNSAFE_NavigationContext as NavigationContext,
  useLocation,
  // eslint-disable-next-line no-restricted-imports -- router'ning o'zi faqat shu o'ramda (pastdagi izoh).
  useSearchParams as useRouterSearchParams,
  type Location,
  type SetURLSearchParams,
} from "react-router-dom";

/**
 * KECHIKKAN URL YOZUVI O'TISHNI BEKOR QILMASIN (sekin internet, 2026-12-19).
 *
 * Menyu bosilgach manzil darhol almashadi, lekin yangi bo'lim fayli kelguncha ekranda (va ishlab) eski sahifa turadi.
 * Shu payt u `setSearchParams` chaqirsa — kechiktirilgan qidiruv yoki javobdan keyingi «oxirgi sahifaga qaytish» —
 * router `?…` ni eski sahifa yo'liga qo'shib yozadi: foydalanuvchining o'tishi bekor bo'lib, u eski sahifada qoladi.
 *
 * Qoida: foydalanuvchi boshqa yo'lga o'tib bo'lgan bo'lsa, chiqib ketilayotgan sahifa manzilga yozmaydi. Bir sahifa
 * ichida (yo'l o'sha) hammasi avvalgidek. `useSearchParams` doim shu yerdan olinadi (ESLint), `react-router-dom` dan emas.
 */

/**
 * «Bu sahifadan chiqib ketilganmi?» — chaqirilgan paytda javob beradi. `?…` ni `navigate` bilan o'zi yozadigan sahifa
 * kechikkan yozuvdan oldin so'raydi. Solishtiriladi: sahifa chizilgan yo'l va router'ning joriy (chizilmagan ham) yo'li.
 */
export const useIsLeavingPage = (): (() => boolean) => {
  const { navigator } = useContext(NavigationContext);
  const { pathname } = useLocation();
  return useCallback(() => {
    // `BrowserRouter` / `MemoryRouter` da navigator — tarix obyekti, undagi `location` doim joriy manzil.
    const live = (navigator as { location?: Location }).location;
    return live !== undefined && live.pathname !== pathname;
  }, [navigator, pathname]);
};

/** `react-router-dom` dagi `useSearchParams` bilan bir xil; chiqib ketilayotgan sahifaning yozuvi e'tiborsiz. */
export const useSearchParams = (): [URLSearchParams, SetURLSearchParams] => {
  const [searchParams, setRouterSearchParams] = useRouterSearchParams();
  const isLeavingPage = useIsLeavingPage();
  const setSearchParams = useCallback<SetURLSearchParams>(
    (next, options) => {
      if (isLeavingPage()) return;
      setRouterSearchParams(next, options);
    },
    [isLeavingPage, setRouterSearchParams],
  );
  return [searchParams, setSearchParams];
};
