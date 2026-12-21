// dizayn-v2: (maket yo'q) tizim-feedback
import { memo } from "react";
import { BellRing } from "lucide-react";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { RootState } from "../../../app/config/store";
import { isInboxPath } from "../../../entities/notification-inbox/lib/inboxDetail";
import { notify } from "../../../shared/lib/notify";
import { Button } from "../../../shared/ui/primitives/Button";
import { usePushChoice, writePushChoice } from "../lib/deviceChoice";
import { isPushSupported } from "../lib/pushClient";
import { usePushControl } from "../model/usePushControl";

/** Bu sahifalarda push'ning o'z tugmasi bor — ikkinchi «Yoqish» chiqmaydi (quti tafsiloti `/inbox/:id` ham). */
const OWN_PUSH_CONTROLS = new Set(["/settings"]);

/**
 * «BILDIRISHNOMALARNI YOQING» TAKLIFI (2026-12-20) — qobiqning `banner` slotida, barcha rollar, bitta joy. Maket yo'q:
 * tuzilishi «Yangi versiya» banneri bilan bir xil (taxta `tizim-feedback` 04).
 *
 * Kimga: shu qurilmada hali tanlov qilmagan odamga — brauzer so'ramagan ham, ruxsat berib obunasiz qolgan ham
 * («ruxsat berilgan, lekin xabar kelmayapti»). «Yoqish» — bitta bosish: brauzer oynasi shu bosishda ochiladi, ruxsat
 * allaqachon bo'lsa umuman chiqmaydi. «Kerak emas» — shu qurilmada qaytib chiqmaydi (yoqish `/inbox` va
 * Sozlamalarda qoladi).
 *
 * Server push'i yoqilgani aniq bo'lmasa (`enabled: false`, so'rov yiqildi) — karta yo'q. Slotda boshqa banner
 * (sessiya tugashi, yangi versiya) tursa — karta yashirin (`only:block`): bir vaqtda bitta banner.
 */
const PushOffer = ({ userId }: { userId: string }) => {
  const { t } = useTranslation("notifications");
  const push = usePushControl();

  if (!push.available || (push.status !== "disabled" && !push.busy)) return null;

  const turnOn = async () => {
    if ((await push.confirmEnable()) === "denied") notify.warning(t("push.blocked"));
  };

  return (
    <div data-push-offer="" role="status" className="hidden bg-surface only:block">
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-info-soft px-8 py-2.5 text-sm text-info-fg max-lg:px-4">
        <BellRing aria-hidden="true" focusable="false" size={20} className="shrink-0" />
        <p className="m-0 min-w-0 flex-[1_1_260px] text-text">
          <span className="font-semibold">{t("push.offerTitle")}</span>{" "}
          <span className="text-text-muted">
            {t(push.permission === "granted" ? "push.offerTextGranted" : "push.offerText")}
          </span>
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={push.busy}
            onClick={() => writePushChoice(userId, "off")}
          >
            {t("push.offerDismiss")}
          </Button>
          <Button variant="primary" size="sm" loading={push.busy} onClick={() => void turnOn()}>
            {t("push.explainConfirm")}
          </Button>
        </div>
      </div>
    </div>
  );
};

/** Arzon shartlar so'rovlardan oldin: taklif kerak bo'lmagan odam uchun serverga hech narsa yuborilmaydi. */
const PushOfferCard = () => {
  const { pathname } = useLocation();
  const userId = useSelector((state: RootState) => state.role.id);
  const choice = usePushChoice(userId);

  if (!isPushSupported() || !userId || choice === "off" || OWN_PUSH_CONTROLS.has(pathname) || isInboxPath(pathname)) return null;
  return <PushOffer userId={userId} />;
};

export default memo(PushOfferCard);
