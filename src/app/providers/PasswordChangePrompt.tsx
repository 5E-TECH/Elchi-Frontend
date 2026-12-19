import { memo } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../config/store";
import { usePasswordChangePrompt } from "../../auth/passwordChange";
import { lazy } from "../../shared/lib/lazy";
import LazyOverlay from "../../shared/ui/LazyOverlay";

// Oyna (va uning `userApi` bog'liqligi) faqat bayroq yoqilganda yuklanadi — kirish sahifasi va oddiy yuklanish og'irlashmaydi.
/** Oyna kodi yuklanmasa (sekin internet) — sahifaga tegmay, shu oraliqda yana uriniladi: bu oynani foydalanuvchi o'zi ochmaydi. */
const RETRY_EVERY_MS = 15_000;

const PasswordChangePromptDialog = lazy(() => import("./PasswordChangePromptDialog"));

/**
 * NDmZMzCP «Yangi parol o'rnating»: login / refresh javobida `must_change_password: true` (yoki darvoza yoqilganda
 * `403 PASSWORD_CHANGE_REQUIRED`) — kirgan foydalanuvchiga parol almashtirish oynasi. Zaif eski parol bayrog'ida
 * bloklamaydi: «Keyinroq» bilan yopiladi (shu tab sessiyasida qayta chiqmaydi), ilovaning qolgan qismi ishlayveradi.
 * aidsxJ2H: parolni admin / tizim bergan bo'lsa (`pwd_forced`, 403) — bloklovchi, faqat «Chiqish».
 */
const PasswordChangePrompt = () => {
  const open = usePasswordChangePrompt();
  const isAuthenticated = useSelector((state: RootState) => state.user.isAuthenticated);
  if (!open || !isAuthenticated) return null;
  return (
    <LazyOverlay retryEveryMs={RETRY_EVERY_MS}>
      <PasswordChangePromptDialog />
    </LazyOverlay>
  );
};

export default memo(PasswordChangePrompt);
