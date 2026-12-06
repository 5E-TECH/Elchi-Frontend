// dizayn-v2: superadmin-integrations-carrier-docs, admin-integrations-carrier-docs
import { useTranslation } from "react-i18next";
import { ExternalLink, FileText, Send, Truck } from "lucide-react";
import { copyToClipboard } from "../../../shared/lib/clipboard";
import { notify } from "../../../shared/lib/notify";
import { Badge, Button, Dialog, buttonClasses } from "../../../shared/ui/primitives";
import { CopyValue } from "../ui";
import { carrierDocsUrl } from "./carrierLinks";
import { courierApiTelegramText } from "./carrierTexts";

/**
 * «YETKAZUVCHILAR UCHUN HUJJATLAR» (maket `*-integrations-carrier-docs`): kompaniya qaysi xil bo'lsa, o'shani
 * yuboring. 1-xil — mavjud Carrier API qo'llanmasi (ochiq havola + «Telegram matni»); 2-xil — «Jo'natish API»
 * standarti hali e'lon qilinmagan (backend tayyorlanmoqda): karta izoh bilan, havolasiz. PDF tugmalari chizilmadi —
 * PDF hujjat yo'q (sahifani brauzerda «PDF sifatida saqlash» mumkin).
 */
export const CarrierDocsDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const { t } = useTranslation("integrations");
  const docs = carrierDocsUrl();
  const copyTelegram = () => {
    void copyToClipboard(courierApiTelegramText(t)).then((ok) => {
      if (ok) notify.success(t("carriers.docs.telegramCopied"));
      else notify.error(t("console.copyFailed"));
    });
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("carriers.docs.title")}
      description={t("carriers.docs.desc")}
      icon={FileText}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("carrier.close")}
        </Button>
      }
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-3">
        <section aria-labelledby="carrier-docs-pull" className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-border p-4">
          <div className="flex flex-wrap items-start gap-2.5">
            <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[10px] bg-sunken text-text-muted">
              <Truck size={18} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h3 id="carrier-docs-pull" className="text-sm font-semibold text-text">
                Carrier API
              </h3>
              <span className="text-[13px] text-text-muted">{t("carriers.docs.pullSub")}</span>
            </span>
            <Badge tone="success">{t("carriers.docs.pullBadge")}</Badge>
          </div>
          <p className="text-[13px] leading-[18px] text-text">{t("carriers.docs.pullText")}</p>
          <CopyValue value={docs} />
          <div className="flex flex-wrap gap-2">
            <a
              href={docs}
              target="_blank"
              rel="noreferrer noopener"
              className={buttonClasses({ variant: "secondary", size: "sm", className: "max-md:min-h-11" })}
            >
              <ExternalLink size={16} aria-hidden="true" />
              {t("carriers.docs.open")}
            </a>
            <Button variant="secondary" size="sm" leftIcon={Send} onClick={copyTelegram} className="max-md:min-h-11">
              {t("carriers.docs.telegram")}
            </Button>
          </div>
        </section>
        <section aria-labelledby="carrier-docs-push" className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-border p-4">
          <div className="flex flex-wrap items-start gap-2.5">
            <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[10px] bg-sunken text-text-muted">
              <Send size={18} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h3 id="carrier-docs-push" className="text-sm font-semibold text-text">
                {t("carriers.docs.pushTitle")}
              </h3>
              <span className="text-[13px] text-text-muted">{t("carriers.docs.pushSub")}</span>
            </span>
            <Badge tone="info">{t("carriers.docs.pushBadge")}</Badge>
          </div>
          <p className="text-[13px] leading-[18px] text-text">{t("carriers.docs.pushText")}</p>
          <p className="text-xs text-text-muted">{t("carriers.docs.pushSoon")}</p>
        </section>
      </div>
    </Dialog>
  );
};
