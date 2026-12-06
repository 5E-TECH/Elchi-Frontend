// dizayn-v2: superadmin-integrations-crm-1, admin-integrations-crm-1
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useCrmConnectTest,
  useCrmSave,
  type CrmConnectTestResult,
  type CrmIntegration,
  type CrmProvider,
} from "../../../entities/integrations/crm";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { Button, Card, Field, TextInput } from "../../../shared/ui/primitives";
import { InlineAlert, SecretInput } from "../ui";

/**
 * 1-QADAM «KIRISH» (maket `*-integrations-crm-1`): ulanish nomi, amoCRM — manzil va uzoq muddatli kalit, Bitrix24 —
 * kiruvchi webhook havolasi. «Davom etish» — avval `POST integrations/crm/connect-test` (yozuvsiz; CRM rad etsa ham
 * 200 `ok:false` + o'zbekcha sabab — shu yerda ko'rinadi), muvaffaqiyatli bo'lsa yozuv `is_active:false` bilan
 * yaratiladi (tahrirda — PATCH) va 2-qadam ochiladi.
 *
 * Tahrirda kalit / havola serverdan qaytmaydi: bo'sh qoldirilsa saqlangani ishlatiladi (`integration_id`).
 */
export const CrmStepConnect = ({
  provider,
  integration,
  onBack,
  onDone,
}: {
  provider: CrmProvider;
  integration: CrmIntegration | null;
  onBack: () => void;
  onDone: (id: string) => void;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const cfg = integration?.crm_config ?? null;
  const editing = Boolean(integration);
  const [name, setName] = useState(integration?.name ?? "");
  const [baseUrl, setBaseUrl] = useState(provider === "amocrm" ? (cfg?.base_url ?? "").replace(/^https?:\/\//, "") : "");
  const [secret, setSecret] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<CrmConnectTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const test = useCrmConnectTest();
  const { create, update } = useCrmSave();
  const busy = test.isPending || create.isPending || update.isPending;
  const amo = provider === "amocrm";
  const savedSecret = editing && (amo ? cfg?.has_token : cfg?.has_webhook_url);

  const nameError = submitted && !name.trim() ? t("crm.connect.errName") : undefined;
  const urlError = submitted && amo && !baseUrl.trim() ? t("crm.connect.errUrl") : undefined;
  const secretError =
    submitted && !secret.trim() && !savedSecret ? t(amo ? "crm.connect.errToken" : "crm.connect.errWebhook") : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!name.trim() || (amo && !baseUrl.trim()) || (!secret.trim() && !savedSecret) || busy) return;
    const credentials = amo
      ? { base_url: baseUrl.trim(), ...(secret.trim() ? { token: secret.trim() } : {}) }
      : secret.trim()
        ? { webhook_url: secret.trim() }
        : {};
    let checked: CrmConnectTestResult;
    try {
      checked = await test.mutateAsync({
        provider,
        ...credentials,
        ...(editing && integration ? { integration_id: String(integration.id) } : {}),
      });
    } catch (err) {
      setResult(null);
      setError(getIntegrationErrorMessage(err) || t("crm.connect.testFailed"));
      return;
    }
    setResult(checked);
    if (!checked.ok) return;
    try {
      if (editing && integration) {
        await update.mutateAsync({
          id: String(integration.id),
          payload: { name: name.trim(), crm_config: { provider, ...credentials } },
        });
        onDone(String(integration.id));
      } else {
        const created = await create.mutateAsync({
          name: name.trim(),
          is_active: false,
          crm_config: { provider, ...credentials },
        });
        if (created?.id === undefined || created?.id === null) throw new Error(t("crm.connect.saveFailed"));
        onDone(String(created.id));
      }
    } catch (err) {
      setError(getIntegrationErrorMessage(err) || (err instanceof Error && err.message) || t("crm.connect.saveFailed"));
    }
  };

  const pipelinesCount = result?.pipelines.length ?? 0;

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Card
        bodyClassName="flex flex-col gap-4"
        footer={
          <div className="flex w-full flex-wrap justify-end gap-2 max-md:[&>*]:flex-1">
            <Button variant="secondary" onClick={onBack} disabled={busy}>
              {t("crm.wizard.back")}
            </Button>
            <Button type="submit" loading={busy} loadingText={t(test.isPending ? "crm.connect.testing" : "crm.wizard.saving")}>
              {t("crm.wizard.next")}
            </Button>
          </div>
        }
      >
        <Field label={t("crm.connect.name")} required error={nameError}>
          <TextInput
            value={name}
            onValueChange={setName}
            placeholder={t(amo ? "crm.connect.namePlaceholderAmo" : "crm.connect.namePlaceholderBitrix")}
            maxLength={120}
            autoComplete="off"
          />
        </Field>
        {amo ? (
          <Field label={t("crm.connect.amoUrl")} required hint={t("crm.connect.amoUrlHint")} error={urlError}>
            <TextInput
              value={baseUrl}
              onValueChange={setBaseUrl}
              placeholder="mebelsavdo.amocrm.ru"
              inputClassName="font-mono md:text-[13px]"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
        ) : null}
        <Field
          label={t(amo ? "crm.connect.amoToken" : "crm.connect.bitrixWebhook")}
          required={!savedSecret}
          hint={savedSecret ? t("crm.connect.secretSaved") : t(amo ? "crm.connect.amoTokenHint" : "crm.connect.bitrixWebhookHint")}
          error={secretError}
        >
          <SecretInput
            value={secret}
            onValueChange={setSecret}
            placeholder={savedSecret ? "••••••••••••" : amo ? undefined : "https://firma.bitrix24.uz/rest/1/abc123/"}
          />
        </Field>
        {error ? (
          <InlineAlert tone="danger" title={t("crm.connect.failTitle")}>
            {error}
          </InlineAlert>
        ) : result && !result.ok ? (
          <InlineAlert tone="danger" title={t("crm.connect.failTitle")}>
            {result.error || t("crm.connect.testFailed")}
          </InlineAlert>
        ) : result?.ok ? (
          <InlineAlert tone="success" title={t("crm.connect.okTitle")}>
            {t("crm.connect.okText", {
              account: result.account_name || result.base_url || "—",
              count: pipelinesCount,
              value: formatNumberLocalized(pipelinesCount, { language: i18n.language }),
            })}
          </InlineAlert>
        ) : (
          <InlineAlert tone="info">{t(amo ? "crm.connect.noteAmo" : "crm.connect.noteBitrix")}</InlineAlert>
        )}
      </Card>
    </form>
  );
};

export default CrmStepConnect;
