// dizayn-v2: superadmin-integrations-crm-2, admin-integrations-crm-2
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCrmPipelines, useCrmSave, type CrmIntegration, type CrmProvider } from "../../../entities/integrations/crm";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { notify } from "../../../shared/lib/notify";
import { Button, Card, ErrorState, Field, Select, SkeletonLines, type SelectOption } from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { pipelineOf, pipelinePatch } from "./crmModel";

/**
 * 2-QADAM «VORONKA» (maket `*-integrations-crm-2`): voronka (Bitrix24'da — yo'nalish) va «qaysi bosqichda buyurtma
 * yaratilsin» — ikkalasi CRM'dan ro'yxat (`GET :id/crm/pipelines`), bosqichlar CRM'dagi tartibda. «Davom etish» —
 * `PATCH crm_config { pipeline_id | category_id, create_stage_id }`.
 */
export const CrmStepPipeline = ({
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
  const query = useCrmPipelines(id, { silentError: true });
  const pipelines = useMemo(() => query.data ?? [], [query.data]);
  const [pipelineId, setPipelineId] = useState<string | null>(pipelineOf(cfg));
  const [stageId, setStageId] = useState<string | null>(cfg?.create_stage_id ?? null);
  const [submitted, setSubmitted] = useState(false);
  const { update } = useCrmSave();

  // Saqlangan voronka yo'q va bittagina bo'lsa — o'zi tanlanadi.
  const effectivePipeline = pipelineId ?? (pipelines.length === 1 ? pipelines[0].id : null);
  const pipeline = pipelines.find((p) => p.id === effectivePipeline) ?? null;
  const pipelineOptions = useMemo<SelectOption[]>(() => pipelines.map((p) => ({ value: p.id, label: p.name })), [pipelines]);
  const stageOptions = useMemo<SelectOption[]>(
    () => [...(pipeline?.stages ?? [])].sort((a, b) => a.sort - b.sort).map((s) => ({ value: s.id, label: s.name })),
    [pipeline],
  );
  const stageValid = Boolean(stageId && stageOptions.some((o) => o.value === stageId));

  const submit = async () => {
    setSubmitted(true);
    if (!effectivePipeline || !stageId || !stageValid) return;
    try {
      await update.mutateAsync({ id, payload: { crm_config: { provider, ...pipelinePatch(provider, effectivePipeline, stageId) } } });
      onDone();
    } catch (error) {
      notify.error(t("crm.wizard.saveFailed"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  const bitrix = provider === "bitrix24";

  return (
    <Card
      bodyClassName="flex flex-col gap-4"
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2 max-md:[&>*]:flex-1">
          <Button variant="secondary" onClick={onBack} disabled={update.isPending}>
            {t("crm.wizard.back")}
          </Button>
          <Button onClick={() => void submit()} loading={update.isPending} disabled={query.isPending || query.isError}>
            {t("crm.wizard.next")}
          </Button>
        </div>
      }
    >
      {query.isPending ? (
        <SkeletonLines lines={4} />
      ) : query.isError ? (
        <ErrorState
          kind="section"
          error={query.error}
          title={t("crm.pipeline.loadError")}
          description={getIntegrationErrorMessage(query.error) || null}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : pipelines.length === 0 ? (
        <InlineAlert tone="warning" title={t("crm.pipeline.emptyTitle")}>
          {t("crm.pipeline.emptyText")}
        </InlineAlert>
      ) : (
        <>
          <Field
            label={t(bitrix ? "crm.pipeline.categoryLabel" : "crm.pipeline.label")}
            labelAs="span"
            required
            hint={t("crm.pipeline.hint", { crm: t(`crm.provider.${provider}`) })}
            error={submitted && !effectivePipeline ? t("crm.pipeline.errPipeline") : undefined}
          >
            <Select
              value={effectivePipeline}
              onChange={(value) => {
                setPipelineId(value);
                setStageId(null);
              }}
              options={pipelineOptions}
              placeholder={t("crm.pipeline.placeholder")}
              aria-label={t(bitrix ? "crm.pipeline.categoryLabel" : "crm.pipeline.label")}
            />
          </Field>
          <Field
            label={t("crm.pipeline.stageLabel")}
            labelAs="span"
            required
            hint={t("crm.pipeline.stageHint")}
            error={submitted && !stageValid ? t("crm.pipeline.errStage") : undefined}
          >
            <Select
              value={stageValid ? stageId : null}
              onChange={setStageId}
              options={stageOptions}
              disabled={!pipeline}
              placeholder={t("crm.pipeline.stagePlaceholder")}
              aria-label={t("crm.pipeline.stageLabel")}
            />
          </Field>
          <InlineAlert tone="info" title={t("crm.pipeline.onceTitle")}>
            {t("crm.pipeline.onceText")}
          </InlineAlert>
        </>
      )}
    </Card>
  );
};

export default CrmStepPipeline;
