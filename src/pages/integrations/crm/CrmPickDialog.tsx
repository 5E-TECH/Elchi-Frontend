// dizayn-v2: superadmin-integrations-crm-pick, admin-integrations-crm-pick
import { useTranslation } from "react-i18next";
import { SquareKanban } from "lucide-react";
import type { CrmProvider } from "../../../entities/integrations/crm";
import { cx } from "../../../shared/lib/cx";
import { Button, Dialog, Pressable } from "../../../shared/ui/primitives";

/**
 * «CRM ULASH» — CRM tanlash (maket `*-integrations-crm-pick`): amoCRM (Kommo ham) · Bitrix24 — 4 qadamli usta;
 * «Boshqa CRM» — dasturchi uchun eski umumiy usta (JSON yo'llar, imzo).
 */
export type CrmPick = CrmProvider | "other";

export const CrmPickDialog = ({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (pick: CrmPick) => void;
}) => {
  const { t } = useTranslation("integrations");
  const choices: CrmPick[] = ["amocrm", "bitrix24", "other"];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("crm.pick.title")}
      description={t("crm.pick.desc")}
      icon={SquareKanban}
      size="xl"
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("crm.pick.cancel")}
        </Button>
      }
    >
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(210px,100%),1fr))] gap-3">
        {choices.map((choice) => (
          <li key={choice} className="flex">
            <Pressable
              onClick={() => onPick(choice)}
              aria-labelledby={`crm-pick-${choice}-title`}
              aria-describedby={`crm-pick-${choice}-text`}
              className={cx(
                "flex w-full flex-col items-start gap-2 rounded-[14px] border border-border bg-surface p-4 text-left transition-colors",
                "hover:border-action hover:bg-action-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
              )}
            >
              <span id={`crm-pick-${choice}-title`} className="text-[15px] font-bold text-text">
                {t(`crm.pick.${choice}.title`)}
              </span>
              <span id={`crm-pick-${choice}-text`} className="text-[13px] leading-[18px] text-text-muted">
                {t(`crm.pick.${choice}.text`)}
              </span>
            </Pressable>
          </li>
        ))}
      </ul>
    </Dialog>
  );
};

export default CrmPickDialog;
