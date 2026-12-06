// dizayn-v2: superadmin-integrations-crm, admin-integrations-crm, superadmin-integrations-crm-pick, admin-integrations-crm-pick
import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronRight, Plus, SquareKanban } from "lucide-react";
import { connectionHealth, metricsByUid, useIntegrationMetrics } from "../../../entities/integrations/metrics";
import { crmSummaryQuery, type CrmIntegration, type CrmSummary } from "../../../entities/integrations/crm";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import {
  Button,
  Card,
  DataTable,
  Skeleton,
  SkeletonTable,
  StatusBadge,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { HEALTH_KEY, HEALTH_TONE, connectionPath } from "../connectionMeta";
import { FlowBox } from "../ui";
import { isConfigured, type Connection } from "../useConnections";
import { CrmPickDialog } from "./CrmPickDialog";
import { LEGACY_CRM_WIZARD_PATH, crmNewPath, crmPath, crmSetupPath, isCrmConnector } from "./crmLinks";
import { CRM_ROW_TONE, crmRowState, resumeStep } from "./crmModel";

/**
 * «CRM» TABI (maket `*-integrations-crm`): CRM integratsiyalari (`category = 'crm'`) ro'yxati, bo'lmasa maketdagi bo'sh
 * holat — nima bo'lishi bitta jumla va sxema bilan. «CRM ulash» — CRM tanlash oynasi (`*-integrations-crm-pick`):
 * amoCRM / Bitrix24 → 4 qadamli usta (`/integrations/crm/new`), «Boshqa CRM» → eski umumiy usta.
 *
 * amoCRM / Bitrix24 qatorida holat (tayyor · sozlash tugallanmagan · webhook o'rnatilmagan · o'chirilgan) va 24 soatlik
 * qisqa raqamlar (`GET :id/crm/summary`: bitim keldi · buyurtma · o'tkazildi); tugallanmagan qator ustaning o'sha
 * qadamini ochadi. Eski «Boshqa CRM» yozuvlari — avvalgidek ulanish sahifasi va umumiy holat.
 */
export const CrmTab = ({
  tabs,
  connections,
  loading,
  pickOpen,
  onPickOpenChange,
}: {
  tabs: ReactNode;
  connections: readonly Connection[];
  loading: boolean;
  /** Tanlash oynasi (sarlavhadagi «CRM ulash» va `?new=1` ham shu holatni ochadi). */
  pickOpen: boolean;
  onPickOpenChange: (open: boolean) => void;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const navigate = useNavigate();
  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const metrics = useMemo(() => metricsByUid(metricsQuery.data), [metricsQuery.data]);

  const connectors = connections.filter((c) => c.kind === "integration" && isCrmConnector(c.raw));
  const summaries = useQueries({
    queries: connectors.map((c) => ({ ...crmSummaryQuery(c.id), meta: { silentError: true } })),
  });
  const summaryOf = (c: Connection): { data?: CrmSummary; pending: boolean } => {
    const index = connectors.findIndex((x) => x.uid === c.uid);
    const q = index >= 0 ? summaries[index] : undefined;
    return { data: q?.data, pending: Boolean(q?.isPending) };
  };

  const rawOf = (c: Connection) => c.raw as CrmIntegration;
  const stateOf = (c: Connection) =>
    crmRowState({ is_active: c.is_active, market_id: rawOf(c).market_id, crm_config: rawOf(c).crm_config });
  const resumable = (c: Connection) => isCrmConnector(c.raw) && stateOf(c) === "incomplete";

  const hrefOf = (c: Connection) => {
    if (!isCrmConnector(c.raw)) return connectionPath(c.uid);
    return resumable(c) ? crmSetupPath(c.id, resumeStep(rawOf(c).crm_config)) : crmPath(c.id);
  };

  const status = (c: Connection) => {
    if (isCrmConnector(c.raw)) {
      const state = stateOf(c);
      return <StatusBadge tone={CRM_ROW_TONE[state]} label={t(`crm.state.${state}`)} />;
    }
    const value = connectionHealth({ isActive: c.is_active, configured: isConfigured(c), metrics: metrics.get(c.uid) });
    return <StatusBadge tone={HEALTH_TONE[value]} label={t(HEALTH_KEY[value])} />;
  };

  const subtitle = (c: Connection) => {
    const cfg = rawOf(c).crm_config;
    if (!cfg) return c.subtitle;
    return [t(`crm.provider.${cfg.provider}`), cfg.base_url?.replace(/^https?:\/\//, "") ?? ""].filter(Boolean).join(" · ");
  };

  /** «27 bitim · 24 buyurtma · 3 o'tkazildi» (o'tkazilgan bor — qizil); eski CRM — oxirgi hodisa vaqti. */
  const last24 = (c: Connection): ReactNode => {
    if (isCrmConnector(c.raw)) {
      const { data, pending } = summaryOf(c);
      if (!data) return pending ? <Skeleton className="h-4 w-28" /> : <span className="text-text-muted">—</span>;
      return (
        <span className="whitespace-nowrap">
          {t("crm.list.deals", { value: num(data.deals_received) })}
          {" · "}
          {t("crm.list.orders", { value: num(data.orders_created) })}
          {data.skipped > 0 ? (
            <>
              {" · "}
              <b className="font-semibold text-danger-fg">{t("crm.list.skipped", { value: num(data.skipped) })}</b>
            </>
          ) : null}
        </span>
      );
    }
    const last = metrics.get(c.uid)?.last_event_at;
    return last ? formatDateTimeLocalized(last, { language }) : <span className="text-text-muted">—</span>;
  };

  const columns: DataTableColumn<Connection>[] = [
    {
      id: "name",
      header: t("crm.colName"),
      cell: (c) => (
        <span className="flex min-w-0 flex-col gap-0.5">
          <Link to={hrefOf(c)} className="font-semibold text-text hover:text-action-fg hover:underline">
            {c.name}
          </Link>
          <span className="max-w-[320px] truncate text-xs text-text-muted">{subtitle(c)}</span>
        </span>
      ),
    },
    { id: "last", header: t("crm.list.col24h"), cell: last24 },
    { id: "status", header: t("colStatus"), cell: status },
    {
      id: "open",
      header: <span className="sr-only">{t("console.colActions")}</span>,
      className: "w-16",
      cell: (c) => (
        <Link
          to={hrefOf(c)}
          aria-label={t(resumable(c) ? "crm.list.resumeAria" : "console.openConnection", { name: c.name })}
          className="inline-flex size-9 items-center justify-center rounded-[10px] text-text-muted hover:bg-sunken hover:text-text"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const flow = <FlowBox title={t("crm.flowTitle")} steps={[t("crm.flow1"), t("crm.flow2"), t("crm.flow3"), t("crm.flow4")]} />;

  return (
    <>
      <Card padding="none" aria-label={t("scope.crm")}>
        {tabs}
        {loading ? (
          <SkeletonTable framed={false} rows={2} columns={[t("crm.colName"), t("colStatus")]} className="border-t border-border" />
        ) : connections.length ? (
          <>
            <div className="px-5 py-4 max-md:px-4">{flow}</div>
            <DataTable
              rows={connections}
              columns={columns}
              getRowKey={(c) => c.uid}
              label={t("scope.crm")}
              cardsLabel={t("scope.crm")}
              density="tablet-tight"
              onRowClick={(c) => navigate(hrefOf(c))}
              renderCard={(c) => (
                <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
                  <span className="font-semibold text-text">{c.name}</span>
                  <span className="text-[13px] text-text-muted">{subtitle(c)}</span>
                  <span className="text-[13px] text-text-muted">{last24(c)}</span>
                  <span className="flex flex-wrap gap-1.5">{status(c)}</span>
                </div>
              )}
              className="border-t border-border"
            />
          </>
        ) : (
          <div className="flex flex-col items-center gap-3 border-t border-border px-5 py-10 text-center max-md:px-4">
            <span aria-hidden="true" className="inline-flex size-12 items-center justify-center rounded-[14px] bg-sunken text-text-muted">
              <SquareKanban size={24} />
            </span>
            <h2 className="text-base font-semibold text-text">{t("crm.emptyTitle")}</h2>
            <p className="max-w-[56ch] text-[13px] leading-[18px] text-text-muted">{t("crm.emptyText")}</p>
            <div className="my-2 w-full max-w-[720px] text-left">{flow}</div>
            <Button variant="secondary" leftIcon={Plus} onClick={() => onPickOpenChange(true)} aria-haspopup="dialog">
              {t("crm.add")}
            </Button>
          </div>
        )}
      </Card>
      <CrmPickDialog
        open={pickOpen}
        onClose={() => onPickOpenChange(false)}
        onPick={(pick) => {
          onPickOpenChange(false);
          navigate(pick === "other" ? LEGACY_CRM_WIZARD_PATH : crmNewPath(pick));
        }}
      />
    </>
  );
};
