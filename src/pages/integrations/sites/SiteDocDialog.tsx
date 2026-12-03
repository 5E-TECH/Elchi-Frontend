// dizayn-v2: superadmin-integrations-site-doc, admin-integrations-site-doc
import { useTranslation } from "react-i18next";
import { ExternalLink, FileText, Send } from "lucide-react";
import { copyToClipboard } from "../../../shared/lib/clipboard";
import { notify } from "../../../shared/lib/notify";
import { Badge, Button, Dialog, Field, buttonClasses, ButtonIcon } from "../../../shared/ui/primitives";
import { CopyValue, InlineAlert } from "../ui";
import { siteDocUrl } from "./siteLinks";

/**
 * «SAYTLAR UCHUN HUJJAT» (maket `*-integrations-site-doc`): ochiq havola (login kerak emas), Telegram uchun qisqa
 * matn va hujjat tarkibi. Hujjatning o'zi — statik sahifa `public/docs/sayt-integratsiyasi.html` (Elchi-Backend
 * `docs/public/SITE_INTEGRATION.md` mazmuni); PDF — o'sha sahifadan «Chop etish → PDF sifatida saqlash».
 */

const TOC = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const SiteDocDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const { t } = useTranslation("integrations");
  const link = siteDocUrl();

  const copyTelegram = () => {
    void copyToClipboard(t("sites.docDialog.telegramText", { link })).then((ok) => {
      if (ok) notify.success(t("sites.docDialog.telegramCopied"));
      else notify.error(t("console.copyFailed"));
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      icon={FileText}
      title={t("sites.docDialog.title")}
      description={t("sites.docDialog.sub")}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("sites.docDialog.close")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t("sites.docDialog.link")} labelAs="span" hint={t("sites.docDialog.linkHint")}>
          <CopyValue value={link} />
        </Field>
        <div className="flex flex-wrap gap-2 max-md:[&>*]:flex-1">
          <a href={link} target="_blank" rel="noreferrer" className={buttonClasses({ variant: "secondary" })}>
            <ButtonIcon icon={ExternalLink} px={18} />
            {t("sites.docDialog.open")}
          </a>
          <Button variant="secondary" leftIcon={Send} onClick={copyTelegram}>
            {t("sites.docDialog.telegram")}
          </Button>
        </div>
        <section aria-labelledby="site-doc-toc" className="flex flex-col gap-3 rounded-xl bg-sunken p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="site-doc-toc" className="text-sm font-semibold text-text">
              {t("sites.docDialog.tocTitle")}
            </h3>
            <Badge tone="success">{t("sites.docDialog.tocBadge")}</Badge>
          </div>
          <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-[13px] leading-[18px] text-text">
            {TOC.map((n) => (
              <li key={n}>
                <b className="font-semibold">{t(`sites.docDialog.toc${n}Title`)}</b> {t(`sites.docDialog.toc${n}Text`)}
              </li>
            ))}
          </ol>
        </section>
        <InlineAlert tone="success" title={t("sites.docDialog.beepostTitle")}>
          {t("sites.docDialog.beepostText")}
        </InlineAlert>
      </div>
    </Dialog>
  );
};

export default SiteDocDialog;
