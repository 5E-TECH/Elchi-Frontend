// dizayn-v2: (maket yo'q) superadmin-integrations-crm-4
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Webhook } from "lucide-react";
import { useCrmSave, type CrmWebhookInstallResult } from "../../../entities/integrations/crm";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { notify } from "../../../shared/lib/notify";
import { Button, Dialog, Field, TextInput } from "../../../shared/ui/primitives";
import { CopyValue, InlineAlert } from "../ui";
import { Mono } from "../sites/siteUi";

/**
 * BITRIX24: CHIQUVCHI WEBHOOKNI QO'LDA QO'YISH (maket `*-integrations-crm-4` izohi 3; alohida oyna maketi yo'q —
 * `CRM_GUIDE.md` §3.1). Bitrix24 buni API orqali qilishga ruxsat bermaydi: `POST :id/crm/install-webhook` maxfiy
 * manzil, hodisalar va yo'riqnomani qaytaradi. Manzil nusxalanadi; Bitrix24 ko'rsatgan «Токен приложения»
 * (`application_token`) shu oynada saqlanadi (ixtiyoriy — keyin CRM sahifasidan ham).
 */
export const BitrixWebhookDialog = ({
  result,
  integrationId,
  onClose,
}: {
  result: CrmWebhookInstallResult | null;
  integrationId: string;
  onClose: () => void;
}) => {
  const { t } = useTranslation("integrations");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { update } = useCrmSave();

  const saveToken = async () => {
    const value = token.trim();
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(value)) {
      setError(t("crm.bitrix.tokenInvalid"));
      return;
    }
    setError(null);
    try {
      await update.mutateAsync({ id: integrationId, payload: { crm_config: { provider: "bitrix24", bitrix_application_token: value } } });
      notify.success(t("crm.bitrix.tokenSaved"));
      onClose();
    } catch (err) {
      setError(getIntegrationErrorMessage(err) || t("crm.wizard.saveFailed"));
    }
  };

  return (
    <Dialog
      open={result !== null}
      onClose={onClose}
      icon={Webhook}
      title={t("crm.bitrix.title")}
      description={t("crm.bitrix.desc")}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={update.isPending}>
            {t("crm.bitrix.later")}
          </Button>
          <Button onClick={() => void saveToken()} loading={update.isPending} disabled={!token.trim()}>
            {t("crm.bitrix.saveToken")}
          </Button>
        </>
      }
    >
      {result ? (
        <div className="flex flex-col gap-4">
          <Field label={t("crm.bitrix.url")} labelAs="span">
            <CopyValue value={result.url} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-text">{t("crm.bitrix.events")}</span>
            <span className="flex flex-wrap gap-2">
              {result.events.map((event) => (
                <Mono key={event}>{event}</Mono>
              ))}
            </span>
          </div>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-[18px] text-text">
            {(result.instructions?.length ? result.instructions : [t("crm.bitrix.step1"), t("crm.bitrix.step2"), t("crm.bitrix.step3")]).map(
              (line, index) => (
                <li key={index} className="[overflow-wrap:anywhere]">
                  {line}
                </li>
              ),
            )}
          </ol>
          <InlineAlert tone="warning">{t("crm.bitrix.secretNote")}</InlineAlert>
          <Field label={t("crm.bitrix.token")} hint={t("crm.bitrix.tokenHint")} error={error ?? undefined}>
            <TextInput value={token} onValueChange={setToken} inputClassName="font-mono md:text-[13px]" autoComplete="off" spellCheck={false} />
          </Field>
        </div>
      ) : null}
    </Dialog>
  );
};

export default BitrixWebhookDialog;
