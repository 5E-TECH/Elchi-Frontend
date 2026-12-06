// dizayn-v2: superadmin-integrations-carrier2-new, admin-integrations-carrier2-new
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import {
  Badge,
  DataTable,
  Field,
  IconButton,
  Select,
  TextInput,
  type DataTableColumn,
  type SelectOption,
} from "../../../shared/ui/primitives";
import {
  FINAL_TARGETS,
  STATUS_TARGET_KEYS,
  checkStatusRows,
  type StatusRow,
  type StatusTarget,
} from "./carrier2Model";

/**
 * STATUS LUG'ATI JADVALI (maket `*-integrations-carrier2-new` → «Status lug'ati»): ularning qiymati (bir nechtasi
 * vergul bilan) · ma'nosi (ularda) · bizdagi status · yakuniymi. Shablon sukutlari to'ldirilgan, operator qatorni
 * o'zgartiradi yoki olib tashlaydi; «Qiymat qo'shish» — karta sarlavhasida (chaqiruvchi). Yaratish formasi va
 * detal sahifasining «Status lug'ati» tabi bitta jadval.
 */
export const DispatchStatusTable = ({
  rows,
  onChange,
  showErrors,
  disabled,
}: {
  rows: readonly StatusRow[];
  onChange: (rows: StatusRow[]) => void;
  /** Xatolar birinchi saqlash urinishidan keyin ko'rinadi (takror qiymat — darhol). */
  showErrors: boolean;
  disabled?: boolean;
}) => {
  const { t } = useTranslation("integrations");
  const check = useMemo(() => checkStatusRows(rows), [rows]);

  const targetOptions = useMemo<SelectOption[]>(
    () => STATUS_TARGET_KEYS.map((key) => ({ value: key, label: t(`carrier2.target.${key}`) })),
    [t],
  );

  const update = (id: string, patch: Partial<StatusRow>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch, ...(patch.target ? { raw: null } : {}) } : row)));
  const remove = (id: string) => onChange(rows.filter((row) => row.id !== id));

  const errorOf = (row: StatusRow): string | undefined => {
    const error = check.errors[row.id];
    if (!error) return undefined;
    if (error === "duplicate") return t("carrier2.status.errDuplicate");
    return showErrors ? t(error === "codes" ? "carrier2.status.errCodes" : "carrier2.status.errTarget") : undefined;
  };

  const codesInput = (row: StatusRow) => (
    <Field label={t("carrier2.status.codesAria")} hideLabel error={errorOf(row)}>
      <TextInput
        value={row.codes}
        onValueChange={(codes) => update(row.id, { codes })}
        placeholder="DELIVERED"
        inputClassName="font-mono md:text-[13px]"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
      />
    </Field>
  );

  const rawLabel = (row: StatusRow) => (row.raw?.status ? t("carrier2.status.rawTarget", { value: row.raw.status }) : undefined);

  const targetSelect = (row: StatusRow) => (
    <Select
      value={row.target}
      onChange={(value) => update(row.id, { target: (value as StatusTarget | null) ?? null })}
      options={targetOptions}
      placeholder={rawLabel(row) ?? t("carrier2.status.targetPlaceholder")}
      aria-label={t("carrier2.status.targetAria", { codes: row.codes || "—" })}
      disabled={disabled}
    />
  );

  const finalCell = (row: StatusRow) =>
    row.target && FINAL_TARGETS.has(row.target) ? (
      <Badge>{t("carrier2.status.finalYes")}</Badge>
    ) : (
      <span className="text-[13px] text-text-muted">{t("carrier2.status.finalNo")}</span>
    );

  const meaningCell = (row: StatusRow) => (
    <span className="text-[13px] leading-[18px] text-text-muted">
      {row.meaning ? t(`carrier2.meaning.${row.meaning}`) : "—"}
    </span>
  );

  const removeButton = (row: StatusRow) => (
    <IconButton
      icon={X}
      size="sm"
      label={t("carrier2.status.remove", { codes: row.codes || "—" })}
      onClick={() => remove(row.id)}
      disabled={disabled}
      className="max-md:size-11"
    />
  );

  const columns: DataTableColumn<StatusRow>[] = [
    { id: "codes", header: t("carrier2.status.colCodes"), className: "w-[200px]", cell: codesInput },
    { id: "meaning", header: t("carrier2.status.colMeaning"), cell: meaningCell },
    { id: "target", header: t("carrier2.status.colTarget"), className: "w-[240px]", cell: targetSelect },
    { id: "final", header: t("carrier2.status.colFinal"), className: "w-28", cell: finalCell },
    {
      id: "remove",
      header: <span className="sr-only">{t("carrier2.status.colActions")}</span>,
      className: "w-14",
      cell: removeButton,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col">
      <DataTable
        rows={rows}
        columns={columns}
        getRowKey={(row) => row.id}
        label={t("carrier2.status.title")}
        cardsLabel={t("carrier2.status.title")}
        renderCard={(row) => (
          <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 flex-1">{meaningCell(row)}</span>
              {removeButton(row)}
            </div>
            {codesInput(row)}
            {targetSelect(row)}
            <span className="flex items-center gap-2 text-[13px] text-text-muted">
              {t("carrier2.status.colFinal")}: {finalCell(row)}
            </span>
          </div>
        )}
      />
      {check.duplicates.length ? (
        <p role="alert" className="border-t border-border px-5 py-3 text-[13px] font-semibold text-danger-fg max-md:px-4">
          {t("carrier2.status.duplicates", { values: check.duplicates.join(", ") })}
        </p>
      ) : null}
    </div>
  );
};

export default DispatchStatusTable;
