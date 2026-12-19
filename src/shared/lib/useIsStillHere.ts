import { useCallback, useEffect, useRef } from "react";
import { useIsLeavingPage } from "./useSearchParams";

/**
 * «FOYDALANUVCHI HALI SHU SAHIFADAMI?» (2026-12-20) — uzoq amal (pochta qabuli, jo'natish — 2 daqiqagacha) javobi kelganda
 * so'raladi. Yo'q bo'lsa natija faqat xabar bilan aytiladi: oyna ochilmaydi va odam eski sahifa ro'yxatiga qaytarib
 * tortilmaydi. Uch holat: sahifa yopilgan; menyu bosilgan, lekin yangi bo'lim fayli hali yuklanmoqda; shu sahifaning
 * o'zi boshqa manzilda (`/mails/7` → `/mails/8`).
 *
 * Funksiya amal BOSHLANGANDA olingan bo'lishi kerak (yopilma) — manzil o'shanga solishtiriladi.
 */
export const useIsStillHere = (): (() => boolean) => {
  const mountedRef = useRef(false);
  const isLeavingPage = useIsLeavingPage();
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  return useCallback(() => mountedRef.current && !isLeavingPage(), [isLeavingPage]);
};
