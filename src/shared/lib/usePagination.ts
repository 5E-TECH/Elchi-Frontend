import { startTransition, useCallback, useEffect, useMemo, useOptimistic } from "react";
import { useSearchParams } from "./useSearchParams";
import { useUrlWriter } from "./urlState";

/** Qaysi ro'yxatning sahifalashi. Holat faqat URL'da (`?page=&limit=`) — Redux'da sahifalash yo'q (iR4B6hcP). */
export type PaginationScope =
  | "orders"
  | "products"
  | "users"
  | "payments"
  | "mails"
  | "batches"
  | "returns"
  | "replacementReturns"
  | "extraCosts"
  | "courierHold"
  | "cancelledHandovers"
  | "branches"
  | "warehouses"
  | "warehouseStock"
  | "warehouseHistory"
  | "warehouseOutgoing"
  | "marketOperators"
  | "marketOperatorPayments"
  | "newOrders"
  | "branchBatches"
  | "marketReturns"
  | "cashbox"
  | "notifications"
  | "sms"
  | "integrations"
  | "regions"
  | "activityLogs"
  | "userAccounts"
  | "myEarnings";

interface UsePaginationOptions {
  key: PaginationScope;
  defaultPage?: number;
  defaultLimit: number;
  pageParam?: string;
  limitParam?: string;
  /**
   * Backend qabul qiladigan `limit` qiymatlari (masalan `GET /orders` — 10, 25, 50, 100). Berilsa, URL'dagi
   * boshqa qiymat (`?limit=5000`) e'tiborsiz qoldiriladi va `defaultLimit` ishlatiladi — aks holda so'rov 400
   * bilan yiqilib, sahifa hech qachon o'tmaydigan xatoda qolardi. Berilmasa — avvalgidek har musbat butun son.
   */
  allowedLimits?: readonly number[];
}

const parsePositiveInt = (value: string | null) => {
  if (!value) return null;
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 1) {
    return null;
  }

  return Math.floor(parsed);
};

/** Karta boshi shell chetiga yopishmasin — sahifa bo'limlari oralig'i (`gap-4`). */
const ANCHOR_GAP_PX = 16;

/**
 * Sahifa almashganda (ro'yxatning «2-sahifa» si) shell kontentini tepaga qaytaradi. Shell'ning yagona skroll
 * konteyneri — `[data-shell-slot=content]` ning ota-onasi `<main>` (`widgets/layout/dashboardLayout.tsx`);
 * shell o'zi faqat yo'l (`pathname`) o'zgarganda tepaga qaytaradi, `?page=` da esa joyida qoldiradi.
 * Shell'dan tashqarida (testlar, alohida sahifa) hech narsa qilmaydi.
 *
 * `anchor` — ro'yxat sahifaning pastida turganda (Moliya: KPI / balans / forma ostidagi tarix): sahifa boshiga
 * emas, ro'yxat kartasining boshiga qaytadi, va faqat karta boshi ekrandan yuqorida qolgan bo'lsa (ko'rinib
 * turgan ro'yxat sakramaydi).
 */
export const scrollShellContentToTop = (anchor?: Element | null) => {
  if (typeof document === "undefined") return;
  const slot = document.querySelector<HTMLElement>('[data-shell-slot="content"]');
  const scroller = slot?.closest<HTMLElement>("main") ?? slot?.parentElement ?? null;
  if (!scroller || scroller.scrollTop <= 0) return;
  if (!anchor || !scroller.contains(anchor)) {
    scroller.scrollTop = 0;
    return;
  }
  const offset = anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  if (offset < 0) scroller.scrollTop = Math.max(0, scroller.scrollTop + offset - ANCHOR_GAP_PX);
};

export const usePagination = ({
  defaultPage = 1,
  defaultLimit,
  pageParam = "page",
  limitParam = "limit",
  allowedLimits,
}: UsePaginationOptions) => {
  const [searchParams] = useSearchParams();
  const writeUrl = useUrlWriter();

  const rawPage = searchParams.get(pageParam);
  const rawLimit = searchParams.get(limitParam);

  const urlPage = useMemo(
    () => parsePositiveInt(rawPage) ?? defaultPage,
    [defaultPage, rawPage],
  );
  // Router yangi manzilni past ustuvorlikda (transition) chizadi. Bosilgan sahifa shu zahoti ko'rinadi — aks holda
  // tez-tez bosilgan «Keyingi sahifa» eski raqamdan hisoblanib yo'qolardi. Manzil chizilgach o'zi bo'shaydi.
  const [page, showPage] = useOptimistic(urlPage);
  const limit = useMemo(() => {
    const parsed = parsePositiveInt(rawLimit);
    if (parsed === null) return defaultLimit;
    return allowedLimits && !allowedLimits.includes(parsed) ? defaultLimit : parsed;
  }, [allowedLimits, defaultLimit, rawLimit]);

  const setPage = useCallback(
    (nextPage: number) => {
      const target = Math.max(1, Math.floor(nextPage));
      // 1-sahifa — odatda filtr bilan birga: u manzil bilan birga almashadi (eski filtrga ortiqcha so'rov ketmasin).
      if (target !== defaultPage) startTransition(() => showPage(target));
      writeUrl((params) => {
        // Filtr bilan birga chaqirilgan `setPage(1)` toza manzilga `?page=1` qo'shmaydi.
        if (target === defaultPage && !params.has(pageParam)) return;
        params.set(pageParam, String(target));
      });
    },
    [defaultPage, pageParam, showPage, writeUrl],
  );

  const setLimit = useCallback(
    (nextLimit: number) =>
      writeUrl((params) => {
        params.set(pageParam, "1");
        params.set(limitParam, String(Math.max(1, Math.floor(nextLimit))));
      }),
    [limitParam, pageParam, writeUrl],
  );

  const resetPagination = useCallback(
    (nextLimit?: number) =>
      writeUrl((params) => {
        const targetLimit = String(Math.max(1, Math.floor(nextLimit ?? defaultLimit)));
        if (params.has(pageParam)) params.set(pageParam, "1");
        if (params.has(limitParam)) params.set(limitParam, targetLimit);
      }),
    [defaultLimit, limitParam, pageParam, writeUrl],
  );

  return {
    page,
    limit,
    setPage,
    setLimit,
    resetPagination,
  };
};

/**
 * Ro'yxat qisqarib (oxirgi qator o'chirildi, yozuvlar kamaydi) ochiq sahifa bo'sh qolsa — mavjud oxirgi sahifaga.
 * Sahifa raqami URL'da bo'lgani uchun effektda: render paytida navigatsiya qilinmaydi.
 */
export const useLastPageFallback = ({
  data,
  page,
  limit,
  setPage,
}: {
  data: { items: readonly unknown[]; total: number } | undefined;
  page: number;
  limit: number;
  setPage: (page: number) => void;
}) => {
  const lastPage =
    data && data.items.length === 0 && data.total > 0 ? Math.max(1, Math.ceil(data.total / limit)) : null;
  useEffect(() => {
    if (lastPage !== null && lastPage < page) setPage(lastPage);
  }, [lastPage, page, setPage]);
};
