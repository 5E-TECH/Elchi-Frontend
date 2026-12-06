// dizayn-v2: superadmin-integrations-crm-3, admin-integrations-crm-3
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Eye, MapPin } from "lucide-react";
import {
  useCrmDistrictSuggestions,
  useCrmFields,
  useCrmPreview,
  useCrmSave,
  type CrmFieldKey,
  type CrmFieldMap,
  type CrmFieldsResult,
  type CrmIntegration,
  type CrmPreviewResult,
  type CrmProvider,
} from "../../../entities/integrations/crm";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  Card,
  DataTable,
  ErrorState,
  Select,
  SkeletonTable,
  type DataTableColumn,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { CRM_FIELD_ROWS, fieldMapPatch, initialFieldMap, missingRequiredFields, unresolvedCount } from "./crmModel";
import { CrmDistrictDialog } from "./CrmDistrictDialog";

/**
 * 3-QADAM «MAYDONLAR» (maket `*-integrations-crm-3`): Elchi maydoni → CRM maydoni (ro'yxatdan; Elchi taxmin qilib
 * to'ldiradi — `suggested_field_map`), «Tuman» qiymatlarini moslash (`CrmDistrictDialog`) va «Oxirgi bitimda sinab
 * ko'rish» (`POST :id/crm/preview` — buyurtma YARATILMAYDI; xarita avval saqlanadi, chunki backend saqlangan
 * sozlama bilan xaritalaydi).
 */
export const CrmStepFields = ({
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
  const query = useCrmFields(id, { silentError: true });
  return (
    <Card padding="none">
      {query.isPending ? (
        <SkeletonTable framed={false} rows={6} columns={[t("crm.fields.colElchi"), t("crm.fields.colCrm")]} />
      ) : query.isError || !query.data ? (
        <div className="flex flex-col gap-4 p-5 max-md:p-4">
          <ErrorState
            kind="section"
            error={query.error}
            title={t("crm.fields.loadError")}
            description={getIntegrationErrorMessage(query.error) || null}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onBack}>
              {t("crm.wizard.back")}
            </Button>
          </div>
        </div>
      ) : (
        <FieldsForm key={query.dataUpdatedAt} data={query.data} provider={provider} integration={integration} onBack={onBack} onDone={onDone} />
      )}
    </Card>
  );
};

const FieldsForm = ({
  data,
  provider,
  integration,
  onBack,
  onDone,
}: {
  data: CrmFieldsResult;
  provider: CrmProvider;
  integration: CrmIntegration;
  onBack: () => void;
  onDone: () => void;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const id = String(integration.id);
  const [map, setMap] = useState<CrmFieldMap>(() => initialFieldMap(integration.crm_config?.field_map, data.suggested_field_map));
  const [submitted, setSubmitted] = useState(false);
  const [districtOpen, setDistrictOpen] = useState(false);
  const [preview, setPreview] = useState<CrmPreviewResult | null>(null);
  const { update } = useCrmSave();
  const previewMutation = useCrmPreview(id);
  const missing = missingRequiredFields(map);

  const options = useMemo<SelectOption[]>(
    () =>
      data.fields.map((field) => ({
        value: field.ref,
        label: field.name,
        group: t(`crm.fields.entity.${field.entity}`),
        description: field.enums?.length ? t("crm.fields.listField", { count: field.enums.length }) : undefined,
        searchText: field.ref,
      })),
    [data.fields, t],
  );

  const districtRef = map.district ?? null;
  const districts = useCrmDistrictSuggestions(id, districtRef, { silentError: true });
  const districtItems = [...(districts.data?.items ?? []), ...(districts.data?.unresolved_values ?? [])];
  const toMap = unresolvedCount(districtItems);

  const saveMap = () => update.mutateAsync({ id, payload: { crm_config: { provider, field_map: fieldMapPatch(map) } } });

  const runPreview = async () => {
    try {
      await saveMap();
      setPreview(await previewMutation.mutateAsync(undefined));
    } catch (error) {
      notify.error(t("crm.preview.failed"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  const submit = async () => {
    setSubmitted(true);
    if (missing.length) return;
    try {
      await saveMap();
      onDone();
    } catch (error) {
      notify.error(t("crm.wizard.saveFailed"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  type Row = { key: CrmFieldKey; required: boolean };
  const picker = (row: Row) => (
    <Select
      searchable
      clearable
      value={map[row.key] ?? null}
      onChange={(value) => setMap((m) => ({ ...m, [row.key]: value ?? undefined }))}
      options={options}
      placeholder={t("crm.fields.placeholder")}
      aria-label={t("crm.fields.pickAria", { field: t(`crm.fields.key.${row.key}`) })}
    />
  );
  const label = (row: Row) => (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-text">{t(`crm.fields.key.${row.key}`)}</span>
      {row.required ? <Badge tone={submitted && !map[row.key] ? "danger" : "neutral"} size="sm">{t("crm.fields.required")}</Badge> : null}
    </span>
  );
  const columns: DataTableColumn<Row>[] = [
    { id: "elchi", header: t("crm.fields.colElchi"), cell: label },
    { id: "crm", header: t("crm.fields.colCrm", { crm: t(`crm.provider.${provider}`) }), className: "w-[340px]", cell: picker },
  ];

  const op = preview?.order_preview ?? null;
  const money = (value: number | null) => (value === null ? "—" : formatMoneyLocalized(value, { language: i18n.language }));

  return (
    <>
      <div className="flex flex-col gap-4 p-5 max-md:p-4">
        <p className="text-[13px] leading-[18px] text-text-muted">{t("crm.fields.intro", { crm: t(`crm.provider.${provider}`) })}</p>
        <div className="overflow-hidden rounded-xl border border-border">
          <DataTable
            rows={[...CRM_FIELD_ROWS]}
            columns={columns}
            getRowKey={(row) => row.key}
            label={t("crm.fields.title")}
            cardsLabel={t("crm.fields.title")}
            renderCard={(row) => (
              <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
                {label(row)}
                {picker(row)}
              </div>
            )}
          />
        </div>
        {submitted && missing.length ? (
          <p role="alert" className="text-[13px] font-semibold text-danger-fg">
            {t("crm.fields.missing", { fields: missing.map((key) => t(`crm.fields.key.${key}`)).join(", ") })}
          </p>
        ) : null}

        {districtRef ? (
          districts.isError ? (
            <InlineAlert tone="warning">{getIntegrationErrorMessage(districts.error) || t("crm.district.loadError")}</InlineAlert>
          ) : districts.data ? (
            <InlineAlert
              tone={toMap ? "warning" : "success"}
              title={t(toMap ? "crm.fields.districtTitle" : "crm.fields.districtOkTitle")}
              actionPlacement="below"
              action={
                <Button variant="secondary" size="sm" leftIcon={MapPin} onClick={() => setDistrictOpen(true)} className="max-md:min-h-11">
                  {toMap ? t("crm.fields.districtFix", { count: toMap }) : t("crm.fields.districtOpen")}
                </Button>
              }
            >
              {districts.data.is_list
                ? t("crm.fields.districtListText", {
                    // Backend `matched` taxminiy tavsiyani ham sanaydi — bu yerda faqat haqiqiy moslik (saqlangan / aniq).
                    total: districtItems.length,
                    matched: districtItems.length - toMap,
                    left: toMap,
                    crm: t(`crm.provider.${provider}`),
                  })
                : t("crm.fields.districtTextField")}
            </InlineAlert>
          ) : null
        ) : null}

        <div className="flex flex-col gap-3">
          <div>
            <Button variant="secondary" leftIcon={Eye} loading={previewMutation.isPending || (update.isPending && !submitted)} onClick={() => void runPreview()}>
              {t("crm.preview.run")}
            </Button>
          </div>
          {preview ? (
            <section aria-label={t("crm.preview.title")} className="flex flex-col gap-3 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-text">
                  {preview.deal
                    ? t("crm.preview.deal", { id: preview.deal.id, name: preview.deal.name ?? "—" })
                    : t("crm.preview.noDeal")}
                </h3>
                {preview.deal?.url ? (
                  <a href={preview.deal.url} target="_blank" rel="noreferrer noopener" className="text-[13px] font-semibold text-action-fg hover:underline">
                    {t("crm.preview.openDeal")}
                  </a>
                ) : null}
              </div>
              {op ? (
                <dl className="grid grid-cols-[minmax(112px,36%)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-text-muted">{t("crm.fields.key.customer_name")}</dt>
                  <dd className="min-w-0 text-text">{op.customer_name || "—"}</dd>
                  <dt className="text-text-muted">{t("crm.fields.key.phone")}</dt>
                  <dd className="text-text">{op.phone ? formatPhone(op.phone) : "—"}</dd>
                  <dt className="text-text-muted">{t("crm.fields.key.address")}</dt>
                  <dd className="min-w-0 text-text [overflow-wrap:anywhere]">{op.address || "—"}</dd>
                  <dt className="text-text-muted">{t("crm.fields.key.district")}</dt>
                  <dd className="min-w-0 text-text">
                    {op.district_name || (op.district_value ? t("crm.preview.districtUnresolved", { value: op.district_value }) : "—")}
                  </dd>
                  <dt className="text-text-muted">{t("crm.fields.key.total_price")}</dt>
                  <dd className="text-text">{money(op.total_price)}</dd>
                  <dt className="text-text-muted">{t("crm.fields.key.items")}</dt>
                  <dd className="min-w-0 text-text">{op.items.length ? op.items.map((item) => `${item.name} × ${item.quantity}`).join(", ") : "—"}</dd>
                </dl>
              ) : null}
              {preview.reason_text ? (
                <InlineAlert tone="warning" title={t("crm.preview.notCreated")}>
                  {[preview.reason_text, preview.detail].filter(Boolean).join(" — ")}
                </InlineAlert>
              ) : preview.deal ? (
                <InlineAlert tone="success">{t("crm.preview.ok")}</InlineAlert>
              ) : null}
              <p className="text-xs text-text-muted">{t("crm.preview.note")}</p>
            </section>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-4 max-md:px-4 max-md:[&>*]:flex-1">
        <Button variant="secondary" onClick={onBack} disabled={update.isPending}>
          {t("crm.wizard.back")}
        </Button>
        <Button onClick={() => void submit()} loading={update.isPending && submitted}>
          {t("crm.wizard.next")}
        </Button>
      </div>
      <CrmDistrictDialog
        open={districtOpen}
        integrationId={id}
        provider={provider}
        fieldRef={districtRef}
        onClose={() => setDistrictOpen(false)}
      />
    </>
  );
};

export default CrmStepFields;
