// eslint-disable-next-line no-restricted-imports -- `React.lazy` faqat shu o'ramda (pastdagi izoh).
import { createElement, lazy as reactLazy, useState, type ComponentProps, type ComponentType } from "react";

/**
 * `React.lazy` o'rnida (sekin internet, 6-qadam): `const Page = lazy(() => import("./Page"))` — chaqiruv bir xil.
 *
 * React rad etilgan importni abadiy eslab qoladi: «Qayta urinish» bosilsa ham o'sha eski xato qaytadi. Bu o'ram xato
 * chegarasi xatoni ko'rsatgandan keyin (`allowLazyRetry`) komponent qayta o'rnatilganda importni YANGIDAN boshlaydi.
 *
 * Nega darhol emas: React xatodan keyin daraxtni bir marta o'zi qayta chizib ko'radi. Shu chizishda import yangidan
 * boshlansa, xato hech qachon chegaraga yetmasdi — foydalanuvchi cheksiz yuklanishni ko'rardi.
 */
let retryEpoch = 0;

/** Yiqilgan bo'limlar keyingi o'rnatilishda qaytadan yuklansin. Xato chegarasi xatoni ushlab bo'lgach chaqiradi. */
export const allowLazyRetry = () => {
  retryEpoch += 1;
};

// Tip imzosi `React.lazy` nikidek: `any` — istalgan props'li komponent.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const lazy = <T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
): ComponentType<ComponentProps<T>> => {
  let failedEpoch: number | null = null;
  const create = () =>
    reactLazy(() =>
      load().catch((error: unknown) => {
        failedEpoch = retryEpoch;
        throw error;
      }),
    );
  let current = create();
  const pick = () => {
    if (failedEpoch !== null && failedEpoch !== retryEpoch) {
      failedEpoch = null;
      current = create();
    }
    return current;
  };

  const LazySection = (props: ComponentProps<T>) => {
    // Tanlov o'rnatilganda bir marta: ochiq turgan bo'lim almashib, ichidagi kiritilgan ma'lumot yo'qolmasin.
    const [Section] = useState(pick);
    return createElement(Section, props);
  };
  return LazySection;
};
