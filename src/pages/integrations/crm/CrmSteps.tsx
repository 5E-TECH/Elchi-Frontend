// dizayn-v2: superadmin-integrations-crm-1, superadmin-integrations-crm-2, superadmin-integrations-crm-3, superadmin-integrations-crm-4
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cx } from "../../../shared/lib/cx";
import type { CrmStep } from "./crmLinks";

const STEPS: readonly CrmStep[] = [1, 2, 3, 4];

/**
 * USTA QADAMLARI (maket `*-integrations-crm-1..4` → `steps`): 28 px doira — bajarilgan `success-soft` + `Check`,
 * joriy `action`, keyingisi `sunken`; nomi yonida. Telefonda qatorlar o'raladi. Joriy qadamda `aria-current="step"`.
 */
export const CrmSteps = ({ current }: { current: CrmStep }) => {
  const { t } = useTranslation("integrations");
  return (
    <nav aria-label={t("crm.wizard.stepsAria")}>
      <ol className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0">
        {STEPS.map((step) => {
          const done = step < current;
          const on = step === current;
          return (
            <li
              key={step}
              aria-current={on ? "step" : undefined}
              className={cx("flex items-center gap-2 text-[13px] font-semibold", on || done ? "text-text" : "text-text-muted")}
            >
              <span
                className={cx(
                  "inline-flex size-7 flex-none items-center justify-center rounded-full font-bold",
                  done ? "bg-success-soft text-success-fg" : on ? "bg-action text-on-solid" : "bg-sunken text-text-muted",
                )}
              >
                {done ? <Check size={16} aria-hidden="true" /> : step}
              </span>
              <span>
                <span className="sr-only">{t(done ? "crm.wizard.stepDone" : "crm.wizard.stepNumber", { step })} </span>
                {t(`crm.wizard.step${step}`)}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default CrmSteps;
