// dizayn-v2: superadmin-integrations-carrier1-status, admin-integrations-carrier1-status
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, RotateCcw, X } from "lucide-react";
import {
  CARRIER_STATUS_ACTIONS,
  CARRIER_STATUS_MAP_KEY_MAX_LENGTH,
  CARRIER_STATUS_MAP_MAX_ENTRIES,
  useCarrierAccountActions,
  type CarrierAccount,
  type CarrierAccountDetail,
  type CarrierStatusAction,
} from "../../../entities/integrations/carriers";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import { Badge, Button, Card, IconButton, Select, TextInput } from "../../../shared/ui/primitives";
import { FlowBox, InlineAlert } from "../ui";
import { Mono } from "../sites/siteUi";
import {
  dictDirty,
  dictErrors,
  dictPayload,
  dictTooMany,
  newRowId,
  rowsFromMap,
  type DictError,
  type DictRow,
} from "./carrierDictModel";

/**
 * «STATUS LUG'ATI» TABI (maket `*-carrier1-status`): ularning qiymati → bizdagi status. Jadval saqlangan lug'at yoki
 * (yo'q bo'lsa) standart qiymatlar bilan ochiladi, «Qiymat qo'shish» — yangi qator, «Saqlash» — BUTUN lug'at
 * (`PATCH admin/carriers/:id { status_map }`; standart bilan bir xil yoki bo'sh — `null`). «Qaytarildi» qatori
 * akkauntda rollback ruxsati o'chiq bo'lsa ishlamaydi — qatorda ogohlantirish belgisi («Sozlamalar» tabidagi kalit).
 *
 * Maketdagi «Qabul qilinadigan yo'llar» va «Status maydoni nomi» bloklari chizilmadi: backendda yo'l bitta
 * (`POST /orderstatus/update`) va maydon nomi sozlanmaydi — oqim chizig'ida aniq yo'l yozilgan.
 */
export const CarrierDictionary = ({
  account,
  detail,
}: {
  account: CarrierAccount;
  detail: CarrierAccountDetail;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const num = (value: number) => formatNumberLocalized(value, { language: i18n.language });
  const { updateStatusMap } = useCarrierAccountActions();
  const usesDefaults = detail.status_map === null;
  const saved = useMemo(() => detail.status_map ?? detail.status_map_defaults, [detail]);
  const [rows, setRows] = useState<DictRow[]>(() => rowsFromMap(saved));
  const [touched, setTouched] = useState(false);

  const errors = useMemo(() => dictErrors(rows), [rows]);
  const tooMany = dictTooMany(rows);
  const dirty = useMemo(() => dictDirty(rows, saved), [rows, saved]);
  const rollbackOff = account.rollback_enabled !== true;

  const update = (id: string, patch: Partial<DictRow>) =>
    setRows((list) => list.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const errorText = (error: DictError | undefined) =>
    error === "empty"
      ? t("carriers.dict.errEmpty")
      : error === "tooLong"
        ? t("carriers.dict.errTooLong", { max: CARRIER_STATUS_MAP_KEY_MAX_LENGTH })
        : error === "duplicate"
          ? t("carriers.dict.errDuplicate")
          : error === "noAction"
            ? t("carriers.dict.errNoAction")
            : undefined;

  const save = () => {
    setTouched(true);
    if (errors.size || tooMany || updateStatusMap.isPending) return;
    updateStatusMap.mutate(
      { id: account.id, status_map: dictPayload(rows, detail.status_map_defaults) },
      {
        onSuccess: () => {
          setTouched(false);
          notify.success(t("carriers.dict.saved"));
        },
        onError: (error) =>
          notify.error(t("carriers.dict.saveError"), { description: getBackendErrorMessage(error) || undefined }),
      },
    );
  };

  const options = CARRIER_STATUS_ACTIONS.map((action) => ({ value: action, label: t(`carriers.action.${action}`) }));

  return (
    <Card padding="none" aria-label={t("carriers.tab.dictionary")}>
      <div className="flex flex-col gap-4 p-5 max-md:p-4">
        <FlowBox
          title={t("carriers.dict.flowTitle")}
          steps={[
            <Mono key="path">POST /orderstatus/update</Mono>,
            <span key="body">
              {t("carriers.dict.flowBody")} <Mono>{'{ "order_id": 58301, "status": 12 }'}</Mono>
            </span>,
            t("carriers.dict.flowResult"),
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          {usesDefaults ? <Badge tone="info">{t("carriers.dict.defaultsBadge")}</Badge> : null}
          <span className="text-[13px] text-text-muted">
            {t(usesDefaults ? "carriers.dict.defaultsText" : "carriers.dict.customText")}
          </span>
        </div>

        <div className="overflow-hidden rounded-xl border border-border">
          <div
            aria-hidden="true"
            className="grid grid-cols-[200px_240px_minmax(0,1fr)_44px] gap-3 border-b border-border bg-sunken px-4 py-2.5 text-xs font-semibold uppercase tracking-[.04em] text-text-muted max-md:hidden"
          >
            <span>{t("carriers.dict.colTheirs")}</span>
            <span>{t("carriers.dict.colOurs")}</span>
            <span>{t("carriers.dict.colEffect")}</span>
            <span />
          </div>
          <ul aria-label={t("carriers.tab.dictionary")} className="flex flex-col">
            {rows.map((row, index) => {
              const error = touched || row.key ? errors.get(row.id) : undefined;
              const shownError = error === "empty" && !touched ? undefined : error;
              const position = num(index + 1);
              return (
                <li
                  key={row.id}
                  className="grid grid-cols-[200px_240px_minmax(0,1fr)_44px] items-start gap-3 border-t border-border px-4 py-3 first:border-t-0 max-md:grid-cols-[minmax(0,1fr)_44px] max-md:gap-2"
                >
                  <div className="flex min-w-0 flex-col gap-1 max-md:col-start-1">
                    <TextInput
                      value={row.key}
                      onValueChange={(key) => update(row.id, { key })}
                      aria-label={t("carriers.dict.theirsAria", { n: position })}
                      aria-invalid={shownError ? true : undefined}
                      placeholder={t("carriers.dict.theirsPlaceholder")}
                      maxLength={64}
                      spellCheck={false}
                      autoComplete="off"
                      className="font-mono"
                    />
                    {shownError ? <span className="text-xs text-danger-fg">{errorText(shownError)}</span> : null}
                  </div>
                  <div className="min-w-0 max-md:col-start-1">
                    <Select
                      value={row.action || null}
                      onChange={(value) => update(row.id, { action: (value ?? "") as CarrierStatusAction | "" })}
                      options={options}
                      placeholder={t("carriers.dict.oursPlaceholder")}
                      aria-label={t("carriers.dict.oursAria", { n: position })}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col items-start gap-1.5 pt-2 text-[13px] leading-[18px] text-text-muted max-md:col-start-1 max-md:pt-0">
                    <span>{row.action ? t(`carriers.effect.${row.action}`) : "—"}</span>
                    {row.action === "rollback" && rollbackOff ? (
                      <Badge tone="warning">{t("carriers.dict.rollbackOff")}</Badge>
                    ) : null}
                  </div>
                  <IconButton
                    icon={X}
                    size="sm"
                    label={t("carriers.dict.remove", { key: row.key.trim() || position })}
                    onClick={() => setRows((list) => list.filter((item) => item.id !== row.id))}
                    className="max-md:col-start-2 max-md:row-start-1 max-md:size-11"
                  />
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={Plus}
              onClick={() => setRows((list) => [...list, { id: newRowId(), key: "", action: "" }])}
              disabled={rows.length >= CARRIER_STATUS_MAP_MAX_ENTRIES}
              className="max-md:min-h-11"
            >
              {t("carriers.dict.add")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={RotateCcw}
              onClick={() => setRows(rowsFromMap(detail.status_map_defaults))}
              className="max-md:min-h-11"
            >
              {t("carriers.dict.resetDefaults")}
            </Button>
            <span className="text-xs text-text-muted">
              {t("carriers.dict.limit", { value: num(rows.length), max: num(CARRIER_STATUS_MAP_MAX_ENTRIES) })}
            </span>
          </div>
        </div>
        {rollbackOff && rows.some((row) => row.action === "rollback") ? (
          <InlineAlert tone="warning" title={t("carriers.dict.rollbackOffTitle")}>
            {t("carriers.dict.rollbackOffText")}
          </InlineAlert>
        ) : null}
        <InlineAlert tone="info" title={t("carriers.dict.unknownTitle")}>
          {t("carriers.dict.unknownText")}
        </InlineAlert>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3.5 max-md:px-4 max-md:[&>*]:flex-1">
        <Button
          variant="secondary"
          onClick={() => {
            setRows(rowsFromMap(saved));
            setTouched(false);
          }}
          disabled={!dirty || updateStatusMap.isPending}
        >
          {t("carriers.dict.cancel")}
        </Button>
        <Button onClick={save} loading={updateStatusMap.isPending} disabled={!dirty || (touched && (errors.size > 0 || tooMany))}>
          {t("carriers.dict.save")}
        </Button>
      </div>
    </Card>
  );
};
