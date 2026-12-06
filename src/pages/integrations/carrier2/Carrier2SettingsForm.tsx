// dizayn-v2: superadmin-integrations-carrier2-new, admin-integrations-carrier2-new
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { useUpdateDispatchCarrier, type DispatchIntegration } from "../../../entities/integrations/dispatch";
import { cx } from "../../../shared/lib/cx";
import { notify } from "../../../shared/lib/notify";
import { Button, Card } from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { ConnectionSection, SenderPackageSection } from "./Carrier2FormSections";
import {
  buildUpdatePayload,
  formFromDispatchIntegration,
  isSettingsDirty,
  validateCarrier2,
  type Carrier2FormState,
} from "./carrier2Model";

/**
 * 2-XIL YETKAZUVCHI → «SOZLAMALAR» TABI («Tahrirlash», maket `*-carrier2-detail` — tab va tugma; forma — yaratish
 * formasi `*-carrier2-new` tahrir rejimida): «Ulanish», «Jo'natuvchi», «Posilka (sukut)».
 *
 * `PATCH /integrations/:id` — `dispatch_config` backendda QISMLAB birlashtiriladi (avtomatik jo'natish va qayta urinish
 * — «Umumiy» tabidagi «Boshqaruv»da, bu yerdan yuborilmaydi). API kalit maydoni bo'sh — kalit O'ZGARMAYDI (maydon
 * yuborilmaydi; `api_key: ''` kalitni o'chirardi). Ulash usuli (shablon) va bog'langan kuryer o'zgarmaydi; status
 * lug'ati — o'z tabida; webhook maxfiy kaliti bu yerda ko'rsatilmaydi («Umumiy» → «Maxfiy kalitni yangilash»).
 * Saqlangach ulanish qayta o'qiladi va forma yangi qiymatlardan boshlanadi (chaqiruvchi `key`).
 */
export const Carrier2SettingsForm = ({ row }: { row: DispatchIntegration }) => {
  const { t } = useTranslation("integrations");
  const initial = useMemo(() => formFromDispatchIntegration(row), [row]);
  const [state, setState] = useState<Carrier2FormState>(initial);
  const [submitted, setSubmitted] = useState(false);
  const update = useUpdateDispatchCarrier(String(row.id));
  const errors = submitted ? validateCarrier2(state, "edit") : {};
  const hasErrors = Object.keys(errors).length > 0;
  const dirty = isSettingsDirty(state, initial);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!dirty || update.isPending || Object.keys(validateCarrier2(state, "edit")).length) return;
    try {
      await update.mutateAsync(buildUpdatePayload(state));
      notify.success(t("carrier2.edit.saved"));
      // Yangi kalit formada qolmasin (ulanish qayta o'qilguncha ham).
      setState((s) => ({ ...s, apiKey: "" }));
    } catch (error) {
      notify.error(t("carrier2.edit.saveFailed"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  const reset = () => {
    setState(initial);
    setSubmitted(false);
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-6 max-md:gap-4" aria-label={t("carrier2.edit.aria", { name: row.name })}>
      <InlineAlert tone="info">{t("carrier2.edit.note", { template: t(`carrier2.templateLabel.${state.template}`) })}</InlineAlert>

      <ConnectionSection state={state} setState={setState} errors={errors} mode="edit" hasSavedKey={row.has_api_key === true} />
      <SenderPackageSection state={state} setState={setState} errors={errors} mode="edit" />

      <Card as="div" padding="none" className="sticky bottom-4 z-10 shadow-xl max-md:bottom-[calc(var(--shell-bottomnav-h)+8px)]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 max-md:px-4">
          <span
            role={hasErrors ? "alert" : undefined}
            className={cx("min-w-0 flex-[1_1_240px] text-[13px]", hasErrors ? "font-semibold text-danger-fg" : "text-text-muted")}
          >
            {hasErrors ? t("carrier2.form.invalid") : t(dirty ? "carrier2.edit.dirty" : "carrier2.edit.clean")}
          </span>
          <div className="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
            <Button variant="secondary" onClick={reset} disabled={!dirty || update.isPending}>
              {t("carrier2.form.cancel")}
            </Button>
            <Button type="submit" disabled={!dirty} loading={update.isPending} loadingText={t("carrier2.edit.saving")}>
              {t("carrier2.edit.save")}
            </Button>
          </div>
        </div>
      </Card>
    </form>
  );
};

export default Carrier2SettingsForm;
