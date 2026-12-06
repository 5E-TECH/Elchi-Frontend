// dizayn-v2: superadmin-integrations-crm, admin-integrations-crm
import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronRight, Plus, SquareKanban } from "lucide-react";
import { connectionHealth, metricsByUid, useIntegrationMetrics } from "../../../entities/integrations/metrics";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import {
  Card,
  DataTable,
  SkeletonTable,
  StatusBadge,
  buttonClasses,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { HEALTH_KEY, HEALTH_TONE, connectionPath } from "../connectionMeta";
import { FlowBox } from "../ui";
import { isConfigured, type Connection } from "../useConnections";

/** CRM ulash — hozircha mavjud usta (CRM bosqichida tanlash oynasi bilan almashadi). */
export const CRM_NEW_PATH = "/integrations/new/crm";

/**
 * «CRM» TABI (maket `*-integrations-crm`): ulangan CRM integratsiyalari (`category = 'crm'`) ro'yxati, bo'lmasa maketdagi
 * bo'sh holat — nima bo'lishi bitta jumla va sxema bilan. «CRM ulash» — hozircha mavjud usta; CRM tanlash oynasi va
 * 4 qadamli ulash keyingi bosqichda.
 */
export const CrmTab = ({
  tabs,
  connections,
  loading,
}: {
  tabs: ReactNode;
  connections: readonly Connection[];
  loading: boolean;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const navigate = useNavigate();
  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const metrics = useMemo(() => metricsByUid(metricsQuery.data), [metricsQuery.data]);

  const health = (c: Connection) => {
    const value = connectionHealth({ isActive: c.is_active, configured: isConfigured(c), metrics: metrics.get(c.uid) });
    return <StatusBadge tone={HEALTH_TONE[value]} label={t(HEALTH_KEY[value])} />;
  };

  const columns: DataTableColumn<Connection>[] = [
    {
      id: "name",
      header: t("crm.colName"),
      cell: (c) => (
        <span className="flex min-w-0 flex-col gap-0.5">
          <Link to={connectionPath(c.uid)} className="font-semibold text-text hover:text-action-fg hover:underline">
            {c.name}
          </Link>
          <span className="max-w-[320px] truncate text-xs text-text-muted">{c.subtitle}</span>
        </span>
      ),
    },
    {
      id: "last",
      header: t("console.colLastEvent"),
      cell: (c) => {
        const last = metrics.get(c.uid)?.last_event_at;
        return last ? formatDateTimeLocalized(last, { language }) : <span className="text-text-muted">—</span>;
      },
    },
    { id: "status", header: t("colStatus"), cell: health },
    {
      id: "open",
      header: <span className="sr-only">{t("console.colActions")}</span>,
      className: "w-16",
      cell: (c) => (
        <Link
          to={connectionPath(c.uid)}
          aria-label={t("console.openConnection", { name: c.name })}
          className="inline-flex size-9 items-center justify-center rounded-[10px] text-text-muted hover:bg-sunken hover:text-text"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const flow = (
    <FlowBox
      title={t("crm.flowTitle")}
      steps={[t("crm.flow1"), t("crm.flow2"), t("crm.flow3"), t("crm.flow4")]}
    />
  );

  return (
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
            onRowClick={(c) => navigate(connectionPath(c.uid))}
            renderCard={(c) => (
              <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
                <span className="font-semibold text-text">{c.name}</span>
                <span className="flex flex-wrap gap-1.5">{health(c)}</span>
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
          <Link to={CRM_NEW_PATH} className={buttonClasses({ variant: "secondary" })}>
            <Plus size={18} aria-hidden="true" />
            {t("crm.add")}
          </Link>
        </div>
      )}
    </Card>
  );
};
