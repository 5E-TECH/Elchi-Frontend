// dizayn-v2: (maket yo'q) superadmin-neworders-cancelled-markets
import { useTranslation } from "react-i18next";
import { cx } from "../../../shared/lib/cx";
import { DateRange, type DatePresetKey } from "../../../shared/ui/primitives";
import type { IntakeRange } from "../model/useIntakeRange";

/** «Barchasi» yo'q: sana doim bor (sukut — bugun), ko'pi bilan bir yil. */
const PRESETS: readonly DatePresetKey[] = ["today", "yesterday", "week", "month"];

/** Qabul kuni (rW9GHdyU): sukut — bugungi ish kuni; bitta kun yoki oraliq. Telefonda butun enni oladi. */
export const IntakeDateRange = ({ intakeRange, className }: { intakeRange: IntakeRange; className?: string }) => {
  const { t } = useTranslation("newOrders");
  return (
    <DateRange
      value={intakeRange.range}
      onChange={intakeRange.setRange}
      presets={PRESETS}
      min={intakeRange.min}
      max={intakeRange.max}
      clearable={false}
      aria-label={t("marketOrders.dateLabel")}
      className={cx("w-full max-w-[260px] max-md:max-w-none", className)}
      triggerClassName="whitespace-nowrap"
    />
  );
};
