// dizayn-v2: superadmin-integrations-carrier-pick, admin-integrations-carrier-pick
import { useTranslation } from "react-i18next";
import { Info, Truck } from "lucide-react";
import { Button, Dialog, Pressable } from "../../../shared/ui/primitives";
import { EntityFlow } from "../ui";
import type { CarrierType } from "./carrierRows";

/**
 * «YETKAZUVCHI QO'SHISH» — turini tanlash (maket `*-integrations-carrier-pick`): bitta savol, kim kimga ulanadi.
 * Ikki katta karta, har birida sxema, misol va kim nima qilishi. «Ular bizga ulanadi» — Carrier API akkaunti
 * yaratish oynasi; «Biz ularga jo'natamiz» — hozircha mavjud yetkazuvchi ustasi (`/integrations/new/carrier`):
 * to'liq oqim (shablon, jo'natuvchi, status lug'ati) backend tayyor bo'lgach keladi — kartada shu haqda izoh.
 */
export const CarrierPickDialog = ({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (type: CarrierType) => void;
}) => {
  const { t } = useTranslation("integrations");
  const choices = [
    {
      type: "pull" as const,
      flow: { from: { text: t("carriers.pick.theirSystem") }, to: { text: "Elchi", ours: true } },
      points: [t("carriers.pick.pullPoint1"), t("carriers.pick.pullPoint2"), t("carriers.pick.pullPoint3")],
    },
    {
      type: "push" as const,
      flow: { from: { text: "Elchi", ours: true }, to: { text: t("carriers.pick.theirApi") } },
      points: [t("carriers.pick.pushPoint1"), t("carriers.pick.pushPoint2"), t("carriers.pick.pushPoint3")],
    },
  ];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("carriers.pick.title")}
      description={t("carriers.pick.desc")}
      icon={Truck}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("carriers.pick.cancel")}
        </Button>
      }
    >
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3">
        {choices.map((choice) => (
          <li key={choice.type} className="flex">
            <Pressable
              onClick={() => onPick(choice.type)}
              aria-labelledby={`carrier-pick-${choice.type}-title`}
              aria-describedby={`carrier-pick-${choice.type}-text`}
              className="flex w-full flex-col items-start gap-2.5 rounded-[14px] border border-border bg-surface p-4 text-left transition-colors hover:border-action hover:bg-action-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            >
              <EntityFlow
                from={choice.flow.from}
                to={choice.flow.to}
                label={t(`carriers.pick.${choice.type}FlowAria`)}
              />
              <span id={`carrier-pick-${choice.type}-title`} className="text-[15px] font-bold text-text">
                {t(`carriers.type.${choice.type}`)}
              </span>
              <span id={`carrier-pick-${choice.type}-text`} className="text-[13px] leading-[18px] text-text-muted">
                {t(`carriers.pick.${choice.type}Text`)}
              </span>
              <span className="flex flex-col gap-1 text-[13px] text-text">
                {choice.points.map((point) => (
                  <span key={point} className="flex items-start gap-2">
                    <span aria-hidden="true" className="mt-[7px] size-1 flex-none rounded-full bg-text-muted" />
                    <span>{point}</span>
                  </span>
                ))}
              </span>
              {choice.type === "push" ? (
                <span className="flex items-start gap-1.5 text-xs text-text-muted">
                  <Info size={14} aria-hidden="true" className="mt-px flex-none" />
                  <span>{t("carriers.pick.pushSoon")}</span>
                </span>
              ) : null}
            </Pressable>
          </li>
        ))}
      </ul>
    </Dialog>
  );
};
