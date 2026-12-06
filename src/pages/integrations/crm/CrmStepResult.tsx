// dizayn-v2: superadmin-integrations-crm-4, admin-integrations-crm-4
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CRM_RESULT_ACTIONS,
  useCrmPipelines,
  useCrmSave,
  useCrmWebhookActions,
  type CrmIntegration,
  type CrmProvider,
  type CrmResultAction,
  type CrmWebhookInstallResult,
} from "../../../entities/integrations/crm";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { useMarkets } from "../../../entities/markets";
import { FULL_LIST_LIMIT } from "../../../shared/config/listLimits";
import { notify } from "../../../shared/lib/notify";
import {
  Button,
  Card,
  DataTable,
  Field,
  Select,
  StatusBadge,
  type DataTableColumn,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { InlineAlert, Switch } from "../ui";
import { NO_STAGE, initialResultStages, pipelineOf, resultStagePatch, silentResults, type ResultStageState } from "./crmModel";
import { BitrixWebhookDialog } from "./BitrixWebhookDialog";

type MarketSource = { id?: string | number; name?: string | null; username?: string | null };

const marketItems = (raw: unknown): MarketSource[] => {
  const data = (raw as { data?: MarketSource[] | { items?: MarketSource[] } } | undefined)?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  return [];
};

const RESULT_TONE: Record<CrmResultAction, "success" | "danger" | "warning" | "info"> = {
  sold: "success",
  canceled: "danger",
  rollback: "warning",
  waiting: "info",
};

/**
 * 4-QADAM «NATIJA VA MARKET» (maket `*-integrations-crm-4`): market (buyurtmalar shu nomdan), har natija (sotildi,
 * bekor — bir marta, qaytarildi, kutilmoqda; «To'landi» yuborilmaydi) uchun CRM bosqichi yoki «O'zgartirmaslik»,
 * bitimga izoh. Bosqich «o'zgartirmaslik» va izoh o'chiq bo'lsa — CRM'ga hech narsa ketmaydi (ogohlantirish).
 *
 * «Yakunlash»: `PATCH /integrations/:id` (`market_id`, `is_active: true`, `result_stage_map`, `add_note`) →
 * `POST :id/crm/install-webhook` — amoCRM'da webhook o'zi o'rnatiladi, Bitrix24'da maxfiy manzil va yo'riqnoma
 * (`BitrixWebhookDialog`). Webhook o'rnatilmasa ham ulanish yoqilgan — CRM sahifasida «Webhookni o'rnatish».
 */
export const CrmStepResult = ({
  provider,
  integration,
  onBack,
  onDone,
}: {
  provider: CrmProvider;
  integration: CrmIntegration;
  onBack: () => void;
  onDone: () => void;
}) => {
  const { t } = useTranslation("integrations");
  const id = String(integration.id);
  const cfg = integration.crm_config ?? null;
  const [marketId, setMarketId] = useState<string | null>(integration.market_id ? String(integration.market_id) : null);
  const [stages, setStages] = useState<ResultStageState>(() => initialResultStages(cfg?.result_stage_map));
  const [addNote, setAddNote] = useState(cfg?.add_note ?? true);
  const [submitted, setSubmitted] = useState(false);
  const [bitrix, setBitrix] = useState<CrmWebhookInstallResult | null>(null);
  const { update } = useCrmSave();
  const { install } = useCrmWebhookActions(id);
  const pipelinesQuery = useCrmPipelines(id, { silentError: true });
  const crm = t(`crm.provider.${provider}`);

  const { useGetMarkets } = useMarkets();
  const marketsQuery = useGetMarkets({ status: "active", limit: FULL_LIST_LIMIT });
  const marketOptions = useMemo<SelectOption[]>(() => {
    const options = marketItems(marketsQuery.data).map((m) => ({
      value: String(m.id ?? ""),
      label: String(m.name || m.username || `#${m.id}`),
    }));
    const current = integration.market_id ? String(integration.market_id) : "";
    if (current && !options.some((o) => o.value === current)) {
      options.unshift({ value: current, label: integration.market?.name?.trim() || `#${current}` });
    }
    return options;
  }, [marketsQuery.data, integration.market_id, integration.market?.name]);

  const pipeline = (pipelinesQuery.data ?? []).find((p) => p.id === pipelineOf(cfg)) ?? null;
  const stageOptions = useMemo<SelectOption[]>(
    () => [
      { value: NO_STAGE, label: t("crm.result.noStage") },
      ...[...(pipeline?.stages ?? [])].sort((a, b) => a.sort - b.sort).map((s) => ({ value: s.id, label: s.name })),
    ],
    [pipeline, t],
  );
  const silent = silentResults(stages, addNote);
  const busy = update.isPending || install.isPending;

  const finish = async () => {
    setSubmitted(true);
    if (!marketId || busy) return;
    try {
      await update.mutateAsync({
        id,
        payload: {
          market_id: marketId,
          is_active: true,
          crm_config: { provider, result_stage_map: resultStagePatch(stages), add_note: addNote },
        },
      });
    } catch (error) {
      notify.error(t("crm.wizard.saveFailed"), { description: getIntegrationErrorMessage(error) || undefined });
      return;
    }
    try {
      const result = await install.mutateAsync();
      if (result.manual) {
        setBitrix(result);
        return;
      }
      notify.success(t("crm.result.doneTitle"), { description: t("crm.result.webhookInstalled", { crm }) });
    } catch (error) {
      notify.warning(t("crm.result.webhookFailed"), { description: getIntegrationErrorMessage(error) || undefined });
    }
    onDone();
  };

  type Row = { action: CrmResultAction };
  const columns: DataTableColumn<Row>[] = [
    {
      id: "status",
      header: t("crm.result.colStatus"),
      className: "w-40",
      cell: ({ action }) => <StatusBadge tone={RESULT_TONE[action]} label={t(`crm.result.action.${action}`)} />,
    },
    {
      id: "when",
      header: t("crm.result.colWhen"),
      cell: ({ action }) => <span className="text-[13px] leading-[18px] text-text-muted">{t(`crm.result.when.${action}`)}</span>,
    },
    {
      id: "stage",
      header: t("crm.result.colStage", { crm }),
      className: "w-[260px]",
      cell: ({ action }) => (
        <Select
          value={stages[action]}
          onChange={(value) => setStages((s) => ({ ...s, [action]: value ?? NO_STAGE }))}
          options={stageOptions}
          loading={pipelinesQuery.isPending}
          aria-label={t("crm.result.stageAria", { status: t(`crm.result.action.${action}`) })}
        />
      ),
    },
  ];

  return (
    <Card
      bodyClassName="flex flex-col gap-5"
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2 max-md:[&>*]:flex-1">
          <Button variant="secondary" onClick={onBack} disabled={busy}>
            {t("crm.wizard.back")}
          </Button>
          <Button onClick={() => void finish()} loading={busy} loadingText={t("crm.wizard.saving")}>
            {t("crm.result.finish")}
          </Button>
        </div>
      }
    >
      <Field
        label={t("crm.result.market")}
        labelAs="span"
        required
        hint={t("crm.result.marketHint")}
        error={submitted && !marketId ? t("crm.result.errMarket") : undefined}
      >
        <Select
          searchable
          value={marketId}
          onChange={setMarketId}
          options={marketOptions}
          loading={marketsQuery.isLoading}
          placeholder={t("crm.result.marketPlaceholder")}
          aria-label={t("crm.result.market")}
        />
      </Field>

      <section aria-labelledby="crm-result-map" className="flex flex-col gap-2">
        <h3 id="crm-result-map" className="text-[13px] font-semibold text-text">
          {t("crm.result.mapTitle")}
        </h3>
        {pipelinesQuery.isError ? (
          <InlineAlert tone="warning">{getIntegrationErrorMessage(pipelinesQuery.error) || t("crm.pipeline.loadError")}</InlineAlert>
        ) : null}
        <div className="overflow-hidden rounded-xl border border-border">
          <DataTable
            rows={CRM_RESULT_ACTIONS.map((action) => ({ action }))}
            columns={columns}
            getRowKey={(row) => row.action}
            label={t("crm.result.mapTitle")}
            cardsLabel={t("crm.result.mapTitle")}
            renderCard={({ action }) => (
              <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
                <StatusBadge tone={RESULT_TONE[action]} label={t(`crm.result.action.${action}`)} />
                <span className="text-[13px] text-text-muted">{t(`crm.result.when.${action}`)}</span>
                {columns[2].cell({ action }, 0)}
              </div>
            )}
          />
        </div>
        <span className="text-[13px] text-text-muted">{t("crm.result.paidNote")}</span>
      </section>

      <Switch
        checked={addNote}
        onChange={setAddNote}
        label={t("crm.result.addNote")}
        description={t("crm.result.addNoteHint")}
      />
      {silent.length ? (
        <InlineAlert tone="warning" title={t("crm.result.silentTitle")}>
          {t("crm.result.silentText", {
            statuses: silent.map((action) => t(`crm.result.action.${action}`)).join(", "),
            crm,
          })}
        </InlineAlert>
      ) : null}
      <InlineAlert tone="info" title={t(provider === "amocrm" ? "crm.result.hookAmoTitle" : "crm.result.hookBitrixTitle")}>
        {t(provider === "amocrm" ? "crm.result.hookAmoText" : "crm.result.hookBitrixText")}
      </InlineAlert>

      <BitrixWebhookDialog
        result={bitrix}
        integrationId={id}
        onClose={() => {
          setBitrix(null);
          onDone();
        }}
      />
    </Card>
  );
};

export default CrmStepResult;
