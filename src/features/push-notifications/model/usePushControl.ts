import { useState } from "react";
import { useTranslation } from "react-i18next";
import { notify } from "../../../shared/lib/notify";
import { usePushSubscription, type EnableResult } from "./usePushSubscription";

/**
 * Push boshqaruvi — bitta sahifada BITTA nusxa (sarlavha tugmasi, holat bloki va tushuntirish oynasi bir
 * holatni ko'rsin): `/inbox` sarlavhadagi «Bildirishnomalarni yoqish» + tanadagi holat bloki, Sozlamalar qurilma
 * bloki (`PushPermissionButton variant="switch"`), taklif kartasi (`PushOfferCard` — tushuntirish oynasisiz).
 *
 * Oqim: «yoqish» → avval BIZNING tushuntirish oynasi → «Yoqish» bosilganda (user gesture ichida) brauzer oynasi →
 * obuna → serverga yozish → xabar. O'chirish — darhol (tasdiqsiz), xabar bilan. Har natijaning sababi yoziladi.
 */
export const usePushControl = () => {
  const { t } = useTranslation("notifications");
  const { enable, disable, ...subscription } = usePushSubscription();
  const [explainOpen, setExplainOpen] = useState(false);
  /** Oyna ochilgan paytdagi holat: ruxsat berilayotganda «brauzer so'raydi» bloki yo'qolib, oyna sakramasin. */
  const [asksBrowser, setAsksBrowser] = useState(true);
  const [busy, setBusy] = useState(false);

  /**
   * «Yoqish» / «Qayta urinish» — `Notification.requestPermission` shu bosish ichida birinchi chaqiriladi.
   * `denied` uchun xabar yo'q: sahifalarda «bloklangan» bloki o'zi chiqadi (karta esa o'zi aytadi).
   */
  const confirmEnable = async (): Promise<EnableResult | "failed"> => {
    setBusy(true);
    try {
      const result = await enable();
      if (result === "enabled") notify.success(t("push.enabled"));
      if (result === "dismissed") notify.info(t("push.dismissed"));
      if (result === "unavailable") notify.warning(t("push.unavailable"));
      return result;
    } catch {
      notify.error(t("push.enableFailed"));
      return "failed";
    } finally {
      setBusy(false);
      setExplainOpen(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      await disable();
      notify.success(t("push.disabled"));
    } catch {
      notify.error(t("push.disableFailed"));
    } finally {
      setBusy(false);
    }
  };

  return {
    ...subscription,
    busy,
    explainOpen,
    asksBrowser,
    openExplain: () => {
      setAsksBrowser(subscription.permission !== "granted");
      setExplainOpen(true);
    },
    closeExplain: () => {
      if (!busy) setExplainOpen(false);
    },
    confirmEnable,
    turnOff,
  };
};

export type PushControl = ReturnType<typeof usePushControl>;
