// dizayn-v2: (maket yo'q) tizim-feedback
import { memo, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import tokenStorage from "../../../auth/tokenStorage";
import { useUpdateSettings } from "../../../entities/settings";
import { changeAppLanguage, normalizeLanguage } from "../../../i18n";
import { isPageTranslated, subscribePageTranslation } from "../../../shared/lib/browserTranslation";
import { cx } from "../../../shared/lib/cx";
import { useShellBannerSlot } from "../../../shared/lib/shellBannerSlot";
import { Button } from "../../../shared/ui/primitives/Button";
import { dismissOffer, isOfferDismissed, pickOfferLanguage } from "../lib/offerLanguage";

/**
 * ────────────────────────────────────────────────────────────────────────────
 *  «BRAUZER TARJIMASI» BANNERI — ega qarori 2026-12-16 («Ha, taklif qilsin»). Maket yo'q — «Yangi versiya»
 *  banneri bilan bir xil tuzilish (taxta `tizim-feedback` 04: ikonka, qalin sarlavha + izoh, o'ngda tugmalar).
 * ────────────────────────────────────────────────────────────────────────────
 *
 *  Chrome sahifani tarjima qilsa (`<html class="translated-ltr">`) va brauzer tili ilova biladigan boshqa til bo'lsa
 *  (`pickOfferLanguage`) — o'sha tilda: «Sahifa brauzer tomonidan tarjima qilingan…» + «Rus tilida ochish» /
 *  «Hozir emas». Tarjima matn tugunlarini almashtirib sahifani yiqitardi va matnni eskirtiradi
 *  (`shared/lib/browserTranslateGuard.ts`) — ilovaning o'z tili to'g'ri yo'l.
 *
 *  - Matn TAKLIF QILINAYOTGAN tilda va `translate="no"` — tarjimani tushunmaydigan foydalanuvchi ham o'qiydi,
 *    Chrome uni qayta tarjima qilmaydi.
 *  - «Ochish»: til darhol qo'llanadi va (kirgan bo'lsa) serverdagi sozlamaga yoziladi — aks holda `SettingsSync`
 *    eski tilni qaytarardi (profil menyusidagi «Til» bilan bir xil qoida); keyin sahifa qayta yuklanadi —
 *    `<html lang>` yangi tilda, Chrome tarjimani qo'llamaydi.
 *  - «Hozir emas» — shu qurilmada 7 kun so'ralmaydi.
 *
 *  Ilovada bir marta (`app/lib/provider.tsx`).
 */

const usePageTranslated = () => useSyncExternalStore(subscribePageTranslation, isPageTranslated, () => false);

/** Taklif tilining tarjimalari (ru/en — alohida chunk) yuklangach o'sha tildagi `t`. */
const useOfferT = (language: string | null): TFunction | null => {
  const { i18n } = useTranslation();
  const [loaded, setLoaded] = useState<string | null>(null);

  useEffect(() => {
    if (!language) return undefined;
    let alive = true;
    i18n.loadLanguages(language).then(
      () => {
        if (alive) setLoaded(language);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [i18n, language]);

  return language && loaded === language ? i18n.getFixedT(language, "common") : null;
};

const browserLanguages = () =>
  typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];

const BrowserTranslateOffer = () => {
  const { i18n } = useTranslation();
  const translated = usePageTranslated();
  const currentLanguage = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
  const target = useMemo(() => pickOfferLanguage(browserLanguages(), currentLanguage), [currentLanguage]);
  const [dismissed, setDismissed] = useState(() => isOfferDismissed(Date.now()));
  const [switching, setSwitching] = useState(false);
  const active = translated && target !== null && !dismissed;
  const t = useOfferT(active ? target : null);
  const shellSlot = useShellBannerSlot();
  const updateSettings = useUpdateSettings();

  if (!active || !t || !target) return null;

  const openInTarget = async () => {
    setSwitching(true);
    await changeAppLanguage(target);
    if (tokenStorage.getAccessToken()) {
      await updateSettings.mutateAsync({ appearance: { language: target } }).catch(() => undefined);
    }
    window.location.reload();
  };

  const dismiss = () => {
    dismissOffer(Date.now());
    setDismissed(true);
  };

  const banner = (
    <div
      data-translate-offer=""
      role="status"
      lang={target}
      translate="no"
      className={cx("notranslate bg-surface", !shellSlot && "sticky top-0 z-[35]")}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-info-soft px-8 py-2.5 text-sm text-info-fg max-lg:px-4">
        <Languages aria-hidden="true" focusable="false" size={20} className="shrink-0" />
        <p className="m-0 min-w-0 flex-[1_1_260px] text-text">
          <span className="font-semibold">{t("translateOffer.title")}</span>{" "}
          <span className="text-text-muted">{t("translateOffer.text")}</span>
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" disabled={switching} onClick={dismiss}>
            {t("translateOffer.dismiss")}
          </Button>
          <Button variant="primary" size="sm" loading={switching} onClick={() => void openInTarget()}>
            {t("translateOffer.switch")}
          </Button>
        </div>
      </div>
    </div>
  );

  return shellSlot ? createPortal(banner, shellSlot) : banner;
};

export default memo(BrowserTranslateOffer);
