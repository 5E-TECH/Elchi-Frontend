// dizayn-v2: superadmin-activity-logs-list, admin-activity-logs-list
import { memo, useMemo, useState } from "react";
import { ListFilter } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ACTIVITY_SERVICES, type ActivityActionsCatalog } from "../../../entities/activity-log";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { Button, DateRange, Dialog, Field, Select, TextInput, type SelectOption } from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";
import {
  ACTIVITY_FILTER_PARAMS,
  buildActionOptions,
  countSheetFilters,
  hasActivityFilters,
  type ActivityLogFilterValues,
  type SheetValues,
} from "../model/activityFilters";
import { useUrlSearch } from "../../../shared/lib/urlState";
import type { ActivityLabels } from "../model/useActivityLabels";

/**
 * Faoliyat jurnali filtrlari — dizayn v2 (maket `superadmin-activity-logs-list`, admin ham shu).
 * Desktop/planshet: setka (qidiruv · «Xizmat:» · «Amal:» · Obyekt turi · Foydalanuvchi ID · sana +
 * «Filtrlarni tozalash»), o'zgarish darhol qo'llanadi. Telefon (< 768, `useIsPhone` — DOM'da bitta nusxa):
 * qidiruv, sana va «Filtrlar» — qolgan to'rttasi pastki varaqada (qoralama; «Natijalarni ko'rsatish» bir marta
 * qo'llaydi; ×/fon — bekor; eng yaqin namuna `superadmin-orders-filters-mobile`, jurnal varaqasining maketi yo'q).
 *
 * «Amal» (y8CxCtcK): `GET /activity-logs/actions` → `categories` tartibida guruhlar, ichida
 * `registry[].label`, qiymati — fe'l. Reyestrsiz (eski backend) — fe'llar humanize, guruhsiz. Guruh va fe'l
 * yorliqlari ru/en da tarjima qilinadi (`labels.category`, `labels.action` — backend reyestri faqat o'zbekcha).
 */

const RESETS_PAGE = ["page"] as const;

/** «Filtrlar 2» soni (`.el-tab-count` + `action-soft`). */
const COUNT_PILL =
  "inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-action-soft px-1.5 text-xs font-semibold text-action-fg";

type Props = {
  values: ActivityLogFilterValues;
  onChange: (patch: Partial<ActivityLogFilterValues>) => void;
  onClear: () => void;
  catalog: ActivityActionsCatalog | undefined;
  catalogLoading: boolean;
  labels: ActivityLabels;
};

const ActivityLogFilters = ({ values, onChange, onClear, catalog, catalogLoading, labels }: Props) => {
  const { t } = useTranslation(["activityLogs", "ui"]);
  const isPhone = useIsPhone();
  const allLabel = t("filters.all");

  const serviceOptions = useMemo<SelectOption[]>(
    () => [{ value: "", label: allLabel }, ...ACTIVITY_SERVICES.map((name) => ({ value: name, label: labels.service(name) }))],
    [allLabel, labels],
  );
  const actionOptions = useMemo(
    () => buildActionOptions(catalog, allLabel, { action: labels.action, category: labels.category }),
    [allLabel, catalog, labels],
  );

  // ─── Matn maydonlari: yozish kechikish bilan, Enter / × — darhol ───────
  const search = useUrlSearch({ param: ACTIVITY_FILTER_PARAMS.search, resets: RESETS_PAGE });
  const orderRef = useUrlSearch({ param: ACTIVITY_FILTER_PARAMS.orderRef, resets: RESETS_PAGE });
  const entityType = useUrlSearch({ param: ACTIVITY_FILTER_PARAMS.entityType, resets: RESETS_PAGE });
  const userId = useUrlSearch({ param: ACTIVITY_FILTER_PARAMS.userId, resets: RESETS_PAGE });

  // ─── Telefon varaqasi (qoralama) ───────────────────────────────────────
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<SheetValues>(values);
  const sheetCount = countSheetFilters(values);
  const openSheet = () => {
    setDraft({ service: values.service, action: values.action, entityType: values.entityType, userId: values.userId });
    setSheetOpen(true);
  };
  const applySheet = () => {
    onChange(draft);
    setSheetOpen(false);
  };

  const serviceSelect = (value: string, onValue: (next: string) => void, inline: boolean) => (
    <Select
      options={serviceOptions}
      value={value}
      onChange={(next) => onValue(next ?? "")}
      inlineLabel={inline ? t("filters.service") : undefined}
      aria-label={inline ? t("filters.service") : undefined}
      listLabel={t("filters.service")}
    />
  );
  const actionSelect = (value: string, onValue: (next: string) => void, inline: boolean) => (
    <Select
      options={actionOptions}
      value={value}
      onChange={(next) => onValue(next ?? "")}
      inlineLabel={inline ? t("filters.action") : undefined}
      aria-label={inline ? t("filters.action") : undefined}
      listLabel={t("filters.action")}
      loading={catalogLoading}
    />
  );

  return (
    <>
      <div
        role="search"
        aria-label={t("filters.label")}
        className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-3 px-5 py-4 max-md:px-4"
      >
        <TextInput
          mode="search"
          value={search.text}
          placeholder={t("filters.search")}
          aria-label={t("filters.search")}
          onValueChange={search.setText}
          onSearch={search.commit}
          onClear={() => search.commit("")}
        />
        <TextInput
          mode="search"
          value={orderRef.text}
          placeholder={t("filters.orderRef")}
          aria-label={t("filters.orderRef")}
          data-activity-order-ref=""
          onValueChange={orderRef.setText}
          onSearch={orderRef.commit}
          onClear={() => orderRef.commit("")}
        />
        {isPhone ? null : (
          <>
            <div className="min-w-0">{serviceSelect(values.service, (service) => onChange({ service }), true)}</div>
            <div className="min-w-0">{actionSelect(values.action, (action) => onChange({ action }), true)}</div>
            <TextInput
              value={entityType.text}
              placeholder={t("filters.entityType")}
              aria-label={t("filters.entityTypeLabel")}
              clearable
              onValueChange={entityType.setText}
              onClear={() => entityType.commit("")}
            />
            <TextInput
              mode="number"
              value={userId.text}
              placeholder={t("filters.userId")}
              aria-label={t("filters.userId")}
              clearable
              onValueChange={userId.setText}
              onClear={() => userId.commit("")}
            />
          </>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <DateRange
            className="min-w-0 flex-[1_1_auto]"
            value={{ from: values.dateFrom, to: values.dateTo }}
            onChange={({ from, to }) => onChange({ dateFrom: from, dateTo: to })}
            aria-label={t("filters.dateRange")}
          />
          {isPhone ? (
            <Button
              variant="secondary"
              leftIcon={ListFilter}
              className="flex-[1_0_auto]"
              aria-haspopup="dialog"
              aria-expanded={sheetOpen}
              onClick={openSheet}
            >
              {t("filters.button", { ns: "ui" })}
              {sheetCount > 0 ? (
                <span className={COUNT_PILL}>{formatNumberLocalized(sheetCount, { language: labels.language })}</span>
              ) : null}
            </Button>
          ) : hasActivityFilters(values) ? (
            <Button variant="link" size="sm" className="flex-none" onClick={onClear}>
              {t("filters.clear")}
            </Button>
          ) : null}
        </div>
      </div>

      <Dialog
        open={isPhone && sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t("filters.sheetTitle", { ns: "ui" })}
        description={t("filters.sheetSelected", { ns: "ui", count: countSheetFilters(draft) })}
        closeLabel={t("filters.sheetClose", { ns: "ui" })}
        footerDivider
        footer={
          <>
            <Button
              variant="secondary"
              size="lg"
              className="max-md:flex-none!"
              onClick={() => setDraft({ service: "", action: "", entityType: "", userId: "" })}
            >
              {t("filters.reset", { ns: "ui" })}
            </Button>
            <Button size="lg" onClick={applySheet}>
              {t("filters.apply", { ns: "ui" })}
            </Button>
          </>
        }
      >
        <Field label={t("filters.service")} labelAs="span">
          {serviceSelect(draft.service, (service) => setDraft((current) => ({ ...current, service })), false)}
        </Field>
        <Field label={t("filters.action")} labelAs="span">
          {actionSelect(draft.action, (action) => setDraft((current) => ({ ...current, action })), false)}
        </Field>
        <Field label={t("filters.entityTypeLabel")}>
          <TextInput
            value={draft.entityType}
            placeholder={t("filters.entityType")}
            clearable
            onValueChange={(entityType) => setDraft((current) => ({ ...current, entityType }))}
          />
        </Field>
        <Field label={t("filters.userId")}>
          <TextInput
            mode="number"
            value={draft.userId}
            clearable
            onValueChange={(userId) => setDraft((current) => ({ ...current, userId }))}
          />
        </Field>
      </Dialog>
    </>
  );
};

export default memo(ActivityLogFilters);
