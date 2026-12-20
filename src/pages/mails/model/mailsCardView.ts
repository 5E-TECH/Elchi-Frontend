import { useSelector } from "react-redux";
import type { RootState } from "../../../app/config/store";
import { branchTypeOf } from "../../../app/lib/access";

/**
 * «Pochta» ro'yxatlari kartalar to'rimi yoki jadvalmi (ega qarori 2026-11-03, BeePost uslubi).
 *
 * Kartalar: kuryer (barcha tablari) va HQ bo'lmagan filial menejeri — har pochta sanasi va vaqti bilan alohida
 * karta (`components/MailCardsGrid.tsx`). HQ xodimlari (superadmin, admin, registrator, HQ menejeri) — jadval.
 * HQ va filial menejeri faqat filial turi bilan ajraladi (`branchTypeOf` → `getUserBranchType`).
 * «Qaytarish» tabi pochta emas, buyurtma so'rovlari — u bu tanlovga bog'liq emas.
 */
export const selectMailsCardView = (state: RootState): boolean => {
  const role = state.role.role;
  return role === "courier" || (role === "manager" && branchTypeOf(state) !== "HQ");
};

export const useMailsCardView = (): boolean => useSelector(selectMailsCardView);

/**
 * «Bosh ofisga jo'natilgan» bekor pochtalari kimga ko'rinadi: HQ bo'lmagan filial menejeri va registratori
 * (registrator ham filialdagi pochtani qabul qiladi — jo'natilgani qayerda turganini ko'rishi kerak; jadvalda).
 * Filial turi noma'lum registrator — ko'rsatilmaydi (Bosh ofis xodimi bo'lishi mumkin).
 */
export const selectSeesSentRefused = (state: RootState): boolean => {
  const role = state.role.role;
  const branchType = branchTypeOf(state);
  if (role === "registrator") return Boolean(branchType) && branchType !== "HQ";
  return role === "manager" && branchType !== "HQ";
};

/**
 * «Filiallarda kutmoqda» (2026-12-20) — faqat admin va superadmin: kuryer jo'natib, filial hali qabul qilmagan bekor
 * pochtalar. Bosh ofis registratori va menejeriga backend 403 beradi.
 */
export const selectSeesBranchWaitingRefused = (state: RootState): boolean =>
  state.role.role === "admin" || state.role.role === "superadmin";
