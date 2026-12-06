// dizayn-v2: (maket yo'q) superadmin-integrations-crm-3
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Check, MapPin } from "lucide-react";
import {
  useCrmDistrictSuggestions,
  useCrmSave,
  type CrmDistrictItem,
  type CrmProvider,
} from "../../../entities/integrations/crm";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { useRegionOptions } from "../../../entities/region/api/regionOptions";
import { queryKeys } from "../../../shared/config/queryKeys";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  ErrorState,
  Select,
  SkeletonTable,
  StatusBadge,
  type DataTableColumn,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { districtMapPatch, initialDistrictChoices } from "./crmModel";

/**
 * TUMAN QIYMATLARINI MOSLASH (maket `*-integrations-crm-3` → «Moslashtirish (2)»; alohida oyna maketi yo'q).
 * `GET :id/crm/district-suggestions?field_ref=` — CRM ro'yxatidagi har qiymat (va oxirgi «tuman moslanmagan»
 * bitimlardagi matnlar) tavsiya bilan:
 *  - `saved` / `exact` — tanlov oldindan qo'yilgan (aniq moslikni backend baribir taniydi — qayta yozilmaydi);
 *  - `fuzzy` — FAQAT tavsiya: «Tavsiyani qabul qilish» bosilmaguncha tanlov bo'sh va SAQLANMAYDI (ega qoidasi:
 *    taxminiy moslik buyurtmada ishlatilmaydi);
 *  - topilmadi — Elchi tumanlari ro'yxatidan tanlanadi.
 * «Saqlash» — faqat o'zgarganlar `PATCH crm_config.district_value_map` ga (olib tashlangan moslik — `null`).
 */
export const CrmDistrictDialog = ({
  open,
  integrationId,
  provider,
  fieldRef,
  onClose,
  onSaved,
}: {
  open: boolean;
  integrationId: string;
  provider: CrmProvider;
  fieldRef: string | null;
  onClose: () => void;
  /** Saqlangandan keyin (masalan bitimni qayta ishlash). */
  onSaved?: () => void;
}) => {
  const { t } = useTranslation("integrations");
  const query = useCrmDistrictSuggestions(integrationId, fieldRef, { silentError: true, enabled: open });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon={MapPin}
      title={t("crm.district.title")}
      description={query.data?.field_name ? t("crm.district.descField", { field: query.data.field_name }) : t("crm.district.desc")}
      size="xl"
    >
      {query.isPending ? (
        <SkeletonTable framed={false} rows={4} columns={[t("crm.district.colValue"), t("crm.district.colDistrict")]} />
      ) : query.isError ? (
        <ErrorState
          kind="section"
          error={query.error}
          title={t("crm.district.loadError")}
          description={getIntegrationErrorMessage(query.error) || null}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : (
        <DistrictForm
          key={query.dataUpdatedAt}
          items={[...(query.data?.items ?? []), ...(query.data?.unresolved_values ?? [])]}
          integrationId={integrationId}
          provider={provider}
          fieldRef={fieldRef ?? ""}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
};

const DistrictForm = ({
  items,
  integrationId,
  provider,
  fieldRef,
  onClose,
  onSaved,
}: {
  items: CrmDistrictItem[];
  integrationId: string;
  provider: CrmProvider;
  fieldRef: string;
  onClose: () => void;
  onSaved?: () => void;
}) => {
  const { t } = useTranslation("integrations");
  const client = useQueryClient();
  const { update } = useCrmSave();
  const [choices, setChoices] = useState<Record<string, string | null>>(() => initialDistrictChoices(items));
  const regionsQuery = useRegionOptions({ silentError: true });
  const districtOptions = useMemo<SelectOption[]>(
    () =>
      (regionsQuery.data ?? []).flatMap((region) =>
        (region.districts ?? []).map((district) => ({
          value: String(district.id),
          label: district.name,
          group: region.name,
          searchText: region.name,
        })),
      ),
    [regionsQuery.data],
  );
  const patch = useMemo(() => districtMapPatch(items, choices), [items, choices]);
  const changes = Object.keys(patch).length;

  const save = async () => {
    if (!changes) {
      onClose();
      return;
    }
    try {
      await update.mutateAsync({ id: integrationId, payload: { crm_config: { provider, district_value_map: patch } } });
      void client.invalidateQueries({ queryKey: queryKeys.integrationCrm.districts(integrationId, fieldRef) });
      notify.success(t("crm.district.saved", { count: changes }));
      onSaved?.();
      onClose();
    } catch (error) {
      notify.error(t("crm.wizard.saveFailed"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  const matchBadge = (item: CrmDistrictItem) => {
    const chosen = choices[item.value];
    if (item.match === "saved") return <StatusBadge tone="success" label={t("crm.district.matchSaved")} />;
    if (item.match === "exact") return <StatusBadge tone="success" label={t("crm.district.matchExact")} />;
    if (chosen) return <StatusBadge tone="info" label={t("crm.district.matchChosen")} />;
    if (item.match === "fuzzy") return <StatusBadge tone="warning" label={t("crm.district.matchFuzzy")} />;
    return <StatusBadge tone="danger" label={t("crm.district.matchNone")} />;
  };

  const suggestion = (item: CrmDistrictItem) =>
    item.match === "fuzzy" && item.district_id && choices[item.value] !== item.district_id ? (
      <span className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
        {t("crm.district.suggestion", { name: item.district_name ?? "—", region: item.region_name ?? "—" })}
        <Button
          variant="secondary"
          size="sm"
          leftIcon={Check}
          onClick={() => setChoices((c) => ({ ...c, [item.value]: item.district_id }))}
          className="max-md:min-h-11"
        >
          {t("crm.district.accept")}
        </Button>
      </span>
    ) : null;

  /** Backend tavsiya qilgan tuman ro'yxatda (hali) yo'q bo'lsa ham maydonda nomi ko'rinsin. */
  const optionsFor = (item: CrmDistrictItem): SelectOption[] =>
    item.district_id && !districtOptions.some((option) => option.value === item.district_id)
      ? [{ value: item.district_id, label: item.district_name ?? `#${item.district_id}`, group: item.region_name ?? undefined }, ...districtOptions]
      : districtOptions;

  const picker = (item: CrmDistrictItem) => (
    <Select
      searchable
      clearable
      value={choices[item.value] ?? null}
      onChange={(value) => setChoices((c) => ({ ...c, [item.value]: value }))}
      options={optionsFor(item)}
      loading={regionsQuery.isPending}
      placeholder={t("crm.district.placeholder")}
      aria-label={t("crm.district.pickAria", { value: item.value })}
    />
  );

  const columns: DataTableColumn<CrmDistrictItem>[] = [
    {
      id: "value",
      header: t("crm.district.colValue"),
      cell: (item) => (
        <span className="flex flex-col gap-1">
          <span className="font-semibold text-text [overflow-wrap:anywhere]">{item.value}</span>
          {item.enum_id ? null : <Badge size="sm">{t("crm.district.fromDeals")}</Badge>}
        </span>
      ),
    },
    {
      id: "district",
      header: t("crm.district.colDistrict"),
      className: "w-[320px]",
      cell: (item) => (
        <span className="flex flex-col gap-1.5">
          {picker(item)}
          {suggestion(item)}
        </span>
      ),
    },
    { id: "match", header: t("crm.district.colMatch"), className: "w-44", cell: matchBadge },
  ];

  return (
    <div className="flex flex-col gap-4">
      <InlineAlert tone="info">{t("crm.district.note")}</InlineAlert>
      {items.length === 0 ? (
        <InlineAlert tone="neutral">{t("crm.district.empty")}</InlineAlert>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <DataTable
            rows={items}
            columns={columns}
            getRowKey={(item) => `${item.enum_id ?? "v"}:${item.value}`}
            label={t("crm.district.title")}
            cardsLabel={t("crm.district.title")}
            renderCard={(item) => (
              <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-text [overflow-wrap:anywhere]">{item.value}</span>
                  {matchBadge(item)}
                </span>
                {picker(item)}
                {suggestion(item)}
              </div>
            )}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 max-md:[&>*]:flex-1">
        <span className="mr-auto text-[13px] text-text-muted max-md:basis-full">
          {t("crm.district.changes", { count: changes })}
        </span>
        <Button variant="secondary" onClick={onClose} disabled={update.isPending}>
          {t("crm.district.cancel")}
        </Button>
        <Button onClick={() => void save()} loading={update.isPending}>
          {t("crm.district.save")}
        </Button>
      </div>
    </div>
  );
};

export default CrmDistrictDialog;
