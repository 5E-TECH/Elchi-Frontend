// dizayn-v2: superadmin-regions-sato-codes, superadmin-regions-sato-codes-not-found, superadmin-regions-sato-codes-edit, admin-regions-sato-codes, admin-regions-sato-codes-edit, superadmin-regions-sato-codes-duplicates, superadmin-regions-sato-codes-missing, superadmin-regions-sato-codes-add-dialog, superadmin-regions-sato-codes-merge-dialog
import { useCallback, useMemo, useRef, useState } from "react";
import { CircleCheck, Info, Map as MapIcon, SearchX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cx } from "../../../../shared/lib/cx";
import { formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { useUrlSearch, useUrlState } from "../../../../shared/lib/urlState";
import { usePagination } from "../../../../shared/lib/usePagination";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Pagination,
  QueryBoundary,
  Select,
  SkeletonTable,
  Tabs,
  TextInput,
  getPanelId,
  getTabId,
  type SelectOption,
  type TabItem,
} from "../../../../shared/ui/primitives";
import { useIsPhone } from "../../../../shared/ui/primitives/date/useIsPhone";
import {
  ADMIN_SATO_TABS,
  SUPERADMIN_SATO_TABS,
  filterSatoDuplicateGroups,
  filterSatoRows,
  groupSatoDuplicates,
  paginateSatoRows,
  type SatoDistrict,
  type SatoDuplicateGroup,
  type SatoMissingRow,
  type SatoRegionOption,
  type SatoRow,
  type SatoTab,
  type SatoTabRows,
} from "../../model/satoModel";
import { useSatoCodeEditor } from "./useSatoCodeEditor";
import { SatoCodesTable } from "./SatoCodesTable";
import { SatoAddDistrictDialog } from "./SatoAddDistrictDialog";
import { SatoMergeDialog } from "./SatoMergeDialog";
import { useSatoMerge } from "./useSatoMerge";

/** Tab sonidagi belgi (`.el-tab-count`) — telefondagi bo'lim tanlagichida (maket: faol — ko'k). */
const COUNT_BADGE =
  "inline-flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums";
const COUNT_ACTIVE = "bg-action-soft text-action-fg";
const COUNT_IDLE = "bg-sunken text-text-muted";

const ID_PREFIX = "sato-status";
/** Eng kichik sahifa hajmi (`Pagination` sukut variantlari 10 · 25 · 50 · 100). */
const MIN_PAGE_SIZE = 10;

type Props = {
  variant: "superadmin" | "admin";
  /** `null` — hali yuklanmagan (yoki xato). */
  rows: SatoTabRows | null;
  /** «Takroriy nomlar» tab soni — guruhlar (yozuvlar emas). */
  duplicateGroups?: number;
  /** Viloyatlar (filtr; `satoCode` — «Tuman qo'shish» oynasidagi kod prefiksi). */
  regionOptions: readonly SatoRegionOption[];
  query: { isLoading: boolean; isError: boolean; error: unknown; isFetching: boolean; refetch: () => unknown };
  /** Kod saqlangach: preview va `/district` birga qayta yuklanadi. */
  onSaved: () => Promise<unknown>;
  /** Superadmin (SA-2): `/district` — «Tuman qo'shish» (o'xshash nom) va birlashtirish maqsadlari uchun. */
  districts?: readonly SatoDistrict[];
  /** Tuman qo'shilgach yoki birlashtirilgach: preview, `/district` va viloyatlar taxtasi qayta yuklanadi. */
  onChanged?: () => Promise<unknown>;
};

const RESETS_PAGE = ["page"] as const;

/**
 * «SATO kodlari» kartasi: holat tablari (telefonda `Select`), qidiruv + viloyat filtri, tab izohi, jadval /
 * kartalar, sahifalash (10 ta, klientda). Superadmin — Topildi · Topilmadi · Kodi bor · Takroriy nomlar ·
 * Bazada yo'q; admin — Kodsiz · Kodi bor (preview chaqirilmaydi). Bo'sh, yuklanish va xato holatlari maketdagi
 * «Boshqa holatlar» bo'yicha.
 */
export const SatoCodesPanel = ({
  variant,
  rows,
  duplicateGroups = 0,
  regionOptions,
  query,
  onSaved,
  districts,
  onChanged,
}: Props) => {
  const { t, i18n } = useTranslation("region");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const number = (value: number) => formatNumberLocalized(value, { language });
  const isPhone = useIsPhone();
  const tabs: readonly SatoTab[] = variant === "superadmin" ? SUPERADMIN_SATO_TABS : ADMIN_SATO_TABS;

  // Ro'yxat holati URL'da (`tab` — sahifaning o'z tablari, shuning uchun bu yerda `list`).
  const [tab, setTab] = useUrlState<SatoTab>("list", tabs[0], { allowed: tabs, resets: RESETS_PAGE });
  const { text: search, setText: setSearch, commit: commitSearch } = useUrlSearch({ resets: RESETS_PAGE });
  const [regionParam, setRegionParam] = useUrlState("region", "", { resets: RESETS_PAGE });
  const regionId = regionParam || null;
  const { page, limit: pageSize, setPage, setLimit: setPageSize } = usePagination({ key: "regions", defaultLimit: 10 });
  const searchRef = useRef<HTMLInputElement>(null);

  const editor = useSatoCodeEditor({ onSaved, fallbackFocus: useCallback(() => searchRef.current, []) });

  const tabLabel = (value: SatoTab) => t(`v2.sato.tabs.${value}`);
  const countOf = (value: SatoTab): number | undefined => {
    if (!rows) return undefined;
    if (value === "duplicates") return duplicateGroups;
    return rows[value]?.length ?? 0;
  };

  const tabRows = useMemo<SatoRow[]>(() => rows?.[tab] ?? [], [rows, tab]);
  const filtered = useMemo(() => filterSatoRows(tabRows, { search, regionId }), [tabRows, search, regionId]);
  // «Takroriy nomlar» (SA-2): guruh bo'yicha — birorta yozuvi mos kelgan guruh butunligicha, sahifalash guruhlar bilan.
  const grouped = tab === "duplicates" && Boolean(districts);
  const [addRow, setAddRow] = useState<SatoMissingRow | null>(null);
  const refreshAll = useCallback(() => (onChanged ? onChanged() : onSaved()), [onChanged, onSaved]);
  const merge = useSatoMerge(refreshAll);
  const { mergedIds } = merge;

  const groups = useMemo<SatoDuplicateGroup[]>(
    () =>
      grouped
        ? filterSatoDuplicateGroups(groupSatoDuplicates(tabRows), { search, regionId }).filter(
            // Birlashtirilgan (o'chgan) yozuvli guruh — yangi ro'yxat kelguncha ko'rsatilmaydi.
            (group) => !group.rows.some((row) => mergedIds.has(row.id)),
          )
        : [],
    [grouped, tabRows, search, regionId, mergedIds],
  );
  const paged = paginateSatoRows(filtered, page, pageSize);
  const pagedGroups = paginateSatoRows(groups, page, pageSize);
  const hasFilters = search.trim().length > 0 || regionId != null;
  const tabOf = useCallback(
    (id: string): SatoTab | null =>
      (tabs.find((value) => rows?.[value]?.some((row) => row.kind === "district" && row.id === id)) ?? null),
    [rows, tabs],
  );

  /** Qator tahriri yopiladi; sahifani 1 ga filtrning o'zi qaytaradi (`RESETS_PAGE`). */
  const resetView = () => {
    if (editor.editingId) editor.cancel();
  };
  const selectTab = (value: SatoTab) => {
    if (value === tab) return;
    setTab(value);
    resetView();
  };
  const clearFilters = () => {
    commitSearch("");
    setRegionParam("");
    resetView();
  };

  const countBadge = (value: SatoTab, selected: boolean) => {
    const count = countOf(value);
    if (count === undefined) return null;
    return <span className={cx(COUNT_BADGE, selected ? COUNT_ACTIVE : COUNT_IDLE)}>{number(count)}</span>;
  };
  const tabItems: TabItem<SatoTab>[] = tabs.map((value) => ({ value, label: tabLabel(value), count: countOf(value) }));
  const tabOptions: SelectOption<SatoTab>[] = tabs.map((value) => ({ value, label: tabLabel(value) }));
  const regionSelectOptions: SelectOption[] = [
    { value: "", label: t("v2.sato.filters.allRegions") },
    ...regionOptions.map((option) => ({ value: option.value, label: option.label })),
  ];

  const unit = grouped ? "names" : tab === "missing" ? "records" : "districts";
  const records = grouped ? groups.reduce((sum, group) => sum + group.rows.length, 0) : filtered.length;
  const total = grouped ? groups.length : filtered.length;
  const summary =
    tab === "duplicates" && (grouped || !hasFilters)
      ? t("v2.sato.footer.duplicates", {
          names: number(grouped ? groups.length : duplicateGroups),
          count: records,
          value: number(records),
        })
      : t(`v2.sato.footer.${unit}`, { count: total, value: number(total) });
  const footer =
    rows && total > 0 ? (
      // Hajm tanlagichi yo'qolmasin: kattaroq hajm tanlangach ham (12 qator, 20 talik) qaytarib bo'lsin.
      total > MIN_PAGE_SIZE ? (
        <Pagination
          page={grouped ? pagedGroups.page : paged.page}
          pageSize={pageSize}
          total={total}
          onPageChange={(next) => {
            setPage(next);
            if (editor.editingId) editor.cancel();
          }}
          onPageSizeChange={(next) => {
            setPageSize(next);
            resetView();
          }}
          summary={(range) => t(`v2.sato.footer.${unit}Range`, { ...range, count: total })}
        />
      ) : (
        <span className="text-[13px] text-text-muted tabular-nums">{summary}</span>
      )
    ) : undefined;

  const loadErrorTitle = t(variant === "superadmin" ? "v2.sato.states.previewError" : "v2.sato.states.districtsError");

  const emptyTab = (
    <EmptyState
      icon={tab === "noCode" || tab === "found" ? CircleCheck : MapIcon}
      title={t(`v2.sato.empty.${tab}.title`)}
      description={t(`v2.sato.empty.${tab}.description`)}
    />
  );
  const emptyFiltered = (
    <EmptyState
      icon={SearchX}
      title={t("v2.sato.empty.filtered.title")}
      description={t("v2.sato.empty.filtered.description")}
      action={
        <Button variant="secondary" onClick={clearFilters}>
          {t("v2.sato.filters.clear")}
        </Button>
      }
    />
  );

  return (
    <Card as="section" padding="none" aria-label={t(`v2.sato.sectionAria.${tab}`)} footer={footer}>
      {isPhone ? (
        <div className="border-b border-border px-4 py-3">
          <Select<SatoTab>
            aria-label={t("v2.sato.statusSelectAria", { tab: tabLabel(tab) })}
            options={tabOptions}
            value={tab}
            onChange={(value) => {
              if (value) selectTab(value);
            }}
            valueAddon={countBadge(tab, true)}
            renderOption={(option, state) => (
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="min-w-0 truncate">{option.label}</span>
                {countBadge(option.value, state.selected)}
              </span>
            )}
            className="font-semibold"
          />
        </div>
      ) : (
        <Tabs<SatoTab>
          items={tabItems}
          value={tab}
          onValueChange={selectTab}
          ariaLabel={t("v2.sato.statusTabsAria")}
          idPrefix={ID_PREFIX}
          controlsPanel
          listClassName="px-3"
        />
      )}

      {/* Muharrir xatosi (409 «Bu kod band», 400, 500) ekran o'quvchiga e'lon qilinadi — doim mavjud jonli hudud. */}
      <div role="alert" aria-atomic="true" data-testid="sato-editor-live" className="sr-only">
        {editor.announcement}
      </div>

      <div
        role={isPhone ? undefined : "tabpanel"}
        id={isPhone ? undefined : getPanelId(ID_PREFIX, tab)}
        aria-labelledby={isPhone ? undefined : getTabId(ID_PREFIX, tab)}
        className="flex min-w-0 flex-col"
      >
        <div className="flex flex-col gap-3 px-5 py-4 max-md:px-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t("v2.sato.filters.searchAria")} hideLabel className="min-w-0 flex-[1_1_260px] md:max-w-[520px]">
              <TextInput
                ref={searchRef}
                mode="search"
                value={search}
                onValueChange={(value) => {
                  setSearch(value);
                  resetView();
                }}
                placeholder={t("v2.sato.filters.searchPlaceholder")}
                autoComplete="off"
              />
            </Field>
            <Field
              label={t("v2.sato.filters.region")}
              hideLabel
              labelAs="span"
              className="min-w-0 flex-[0_1_220px] max-md:flex-[1_1_100%]"
            >
              <Select
                options={regionSelectOptions}
                value={regionId ?? ""}
                onChange={(value) => {
                  setRegionParam(value || "");
                  resetView();
                }}
                inlineLabel={t("v2.sato.filters.region")}
                searchable={regionSelectOptions.length > 8}
              />
            </Field>
          </div>
          <p className="m-0 flex items-start gap-2 text-[13px] leading-[18px] text-text-muted">
            <Info size={16} aria-hidden="true" className="mt-px shrink-0" />
            <span className="min-w-0">{t(`v2.sato.info.${tab}`)}</span>
          </p>
        </div>

        <QueryBoundary
          query={{
            data: rows ? (grouped ? pagedGroups.items.flatMap((group) => group.rows) : paged.items) : undefined,
            isLoading: query.isLoading,
            isError: query.isError,
            error: query.error,
            isFetching: query.isFetching,
            refetch: query.refetch,
          }}
          keepPreviousData={false}
          loadingLabel={t(variant === "superadmin" ? "v2.sato.states.previewLoading" : "v2.sato.states.districtsLoading")}
          loading={<SkeletonTable framed={false} rows={6} />}
          empty={hasFilters && tabRows.length > 0 ? emptyFiltered : emptyTab}
          error={(error, retry) => (
            <ErrorState
              error={error}
              title={loadErrorTitle}
              description={t("v2.sato.states.loadErrorText")}
              onRetry={retry}
              retrying={query.isFetching}
            />
          )}
          className="border-t border-border"
        >
          {(items, { isRefetching }) => (
            <SatoCodesTable
              tab={tab}
              rows={items}
              editor={editor}
              busy={isRefetching}
              label={t(`v2.sato.sectionAria.${tab}`)}
              groups={grouped ? pagedGroups.items : undefined}
              onAdd={districts && tab === "missing" ? setAddRow : undefined}
              onMerge={grouped ? merge.openGroup : undefined}
            />
          )}
        </QueryBoundary>
      </div>
      {districts ? (
        <>
          <SatoAddDistrictDialog
            row={addRow}
            districts={districts}
            regionOptions={regionOptions}
            tabOf={tabOf}
            onClose={() => setAddRow(null)}
            onAdded={refreshAll}
            fallbackFocus={searchRef}
          />
          <SatoMergeDialog merge={merge} districts={districts} fallbackFocus={searchRef} />
        </>
      ) : null}
    </Card>
  );
};
