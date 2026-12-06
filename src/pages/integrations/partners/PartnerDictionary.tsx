// dizayn-v2: superadmin-integrations-partner-status, superadmin-integrations-market-status, admin-integrations-partner-status, admin-integrations-market-status
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  PARTNER_STATUS_VALUE_MAX,
  usePartner,
  usePartnerActions,
  type PartnerDetail,
} from "../../../entities/partners";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { notify } from "../../../shared/lib/notify";
import { Badge, Button, Card, ErrorState, SkeletonTable, TextInput } from "../../../shared/ui/primitives";
import { useStatusLabel } from "../statusLabel";
import { FlowBox, InlineAlert } from "../ui";
import { Mono } from "../sites/siteUi";
import {
  partnerDictDirty,
  partnerDictErrors,
  partnerDictPayload,
  partnerDictValues,
  sentValue,
  type PartnerDictValues,
} from "./partnerModel";

/**
 * «STATUS LUG'ATI» TABI (maketlar `*-partner-status`, `*-market-status`): bizning statusimiz · ma'nosi · ularning
 * qiymati · «Yuboriladi» (hamkorga aynan nima ketadi). Qatorlar — backend katalogi (`GET admin/partners/:id` →
 * `status_map_catalog`: chiquvchi webhookda haqiqatan yuboriladigan statuslar). Bitta jadval ikki tomonga ishlaydi:
 * chiquvchi xabarda `partner_status` bo'lib ularning qiymati ketadi, kiruvchi qiymat bizning statusga qaytariladi.
 * Bo'sh — bizning nom ketadi. Saqlash — butun lug'at (`PATCH { status_map }`), takroriy qiymat — saqlanmaydi.
 */
export const PartnerDictionary = ({ partnerId }: { partnerId: string }) => {
  const { t } = useTranslation("integrations");
  const query = usePartner(partnerId, { silentError: true });
  if (query.isPending) return <SkeletonTable rows={6} columns={["", "", "", ""]} />;
  if (!query.data) {
    return (
      <Card padding="none">
        <ErrorState
          error={query.error}
          title={t("partners.dict.loadError")}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </Card>
    );
  }
  return <DictionaryForm key={query.dataUpdatedAt} partner={query.data} />;
};

const DictionaryForm = ({ partner }: { partner: PartnerDetail }) => {
  const { t } = useTranslation("integrations");
  const statusLabel = useStatusLabel();
  const { updatePartner } = usePartnerActions();
  const [values, setValues] = useState<PartnerDictValues>(() =>
    partnerDictValues(partner.status_map_catalog, partner.status_map),
  );
  const errors = useMemo(() => partnerDictErrors(values), [values]);
  const dirty = partnerDictDirty(values, partner.status_map);
  const empty = Object.keys(partner.status_map).length === 0;

  const save = () => {
    if (errors.size || updatePartner.isPending) return;
    updatePartner.mutate(
      { id: partner.id, dto: { status_map: partnerDictPayload(values) } },
      {
        onSuccess: () => notify.success(t("partners.dict.saved")),
        onError: (error) =>
          notify.error(t("partners.dict.saveError"), { description: getBackendErrorMessage(error) || undefined }),
      },
    );
  };

  const errorText = (code: string) => {
    const error = errors.get(code);
    if (error === "tooLong") return t("partners.dict.errTooLong", { max: PARTNER_STATUS_VALUE_MAX });
    if (error === "duplicate") return t("partners.dict.errDuplicate");
    return undefined;
  };

  return (
    <Card padding="none" aria-label={t("partners.tab.dictionary")}>
      <div className="flex flex-col gap-4 p-5 max-md:p-4">
        <FlowBox
          title={t("partners.dict.flowTitle")}
          steps={[t("partners.dict.flow1"), t("partners.dict.flow2")]}
        />
        <div className="overflow-hidden rounded-xl border border-border">
          <div
            aria-hidden="true"
            className="grid grid-cols-[minmax(0,200px)_minmax(0,1fr)_190px_150px] gap-3 border-b border-border bg-sunken px-4 py-2.5 text-xs font-semibold uppercase tracking-[.04em] text-text-muted max-md:hidden"
          >
            <span>{t("partners.dict.colOurs")}</span>
            <span>{t("partners.dict.colMeaning")}</span>
            <span>{t("partners.dict.colTheirs")}</span>
            <span>{t("partners.dict.colSent")}</span>
          </div>
          <ul aria-label={t("partners.tab.dictionary")} className="flex flex-col">
            {partner.status_map_catalog.map((entry) => {
              const value = values[entry.code] ?? "";
              const error = errorText(entry.code);
              const label = statusLabel(entry.code);
              return (
                <li
                  key={entry.code}
                  className="grid grid-cols-[minmax(0,200px)_minmax(0,1fr)_190px_150px] items-start gap-3 border-t border-border px-4 py-3 first:border-t-0 max-md:grid-cols-1 max-md:gap-2"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-semibold text-text">{label}</span>
                    <Mono className="self-start">{entry.code}</Mono>
                  </span>
                  <span className="pt-0.5 text-[13px] leading-[18px] text-text-muted">
                    {t(`smMeaning_${entry.key}`, { defaultValue: entry.meaning_uz })}
                  </span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <TextInput
                      value={value}
                      onValueChange={(next) => setValues((prev) => ({ ...prev, [entry.code]: next }))}
                      aria-label={t("partners.dict.theirsAria", { status: label })}
                      aria-invalid={error ? true : undefined}
                      placeholder={t("partners.dict.notSet")}
                      maxLength={PARTNER_STATUS_VALUE_MAX + 8}
                      spellCheck={false}
                      autoComplete="off"
                      className="font-mono"
                    />
                    {error ? <span className="text-xs text-danger-fg">{error}</span> : null}
                  </span>
                  <span className="flex min-w-0 items-center gap-2 pt-1.5 max-md:pt-0">
                    <span className="text-xs text-text-muted md:hidden">{t("partners.dict.colSent")}:</span>
                    <Badge tone={value.trim() ? "info" : "neutral"} className="max-w-full truncate">
                      {sentValue(entry.code, value)}
                    </Badge>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        {empty ? (
          <InlineAlert tone="info" title={t("partners.dict.emptyTitle", { name: partner.name })}>
            {t("partners.dict.emptyText")}
          </InlineAlert>
        ) : null}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3.5 max-md:px-4 max-md:[&>*]:flex-1">
        <Button
          variant="secondary"
          onClick={() => setValues(partnerDictValues(partner.status_map_catalog, partner.status_map))}
          disabled={!dirty || updatePartner.isPending}
        >
          {t("partners.dict.cancel")}
        </Button>
        <Button onClick={save} loading={updatePartner.isPending} disabled={!dirty || errors.size > 0}>
          {t("partners.dict.save")}
        </Button>
      </div>
    </Card>
  );
};
