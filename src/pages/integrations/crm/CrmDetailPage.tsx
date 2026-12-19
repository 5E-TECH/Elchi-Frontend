// dizayn-v2: superadmin-integrations-crm-detail, admin-integrations-crm-detail
import { useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { CircleCheck, ExternalLink, MapPin, Pencil, RefreshCw, Trash2, TriangleAlert, Webhook } from "lucide-react";
import { getIntegrationErrorMessage, useGetIntegrationById } from "../../../entities/integrations";
import {
  useCrmDealEvents,
  useCrmPipelines,
  useCrmReprocess,
  useCrmSummary,
  useCrmWebhookActions,
  type CrmDealEvent,
  type CrmDealEventFilter,
  type CrmIntegration,
  type CrmWebhookInstallResult,
} from "../../../entities/integrations/crm";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  QueryBoundary,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonTable,
  StatCard,
  StatusBadge,
  buttonClasses,
  useConfirm,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { connectionPath } from "../connectionMeta";
import { CRM_TAB_PATH, crmSetupPath } from "./crmLinks";
import { CRM_ROW_TONE, crmRowState, dealEventAction, pipelineOf, resumeStep } from "./crmModel";
import { CrmDistrictDialog } from "./CrmDistrictDialog";
import { BitrixWebhookDialog } from "./BitrixWebhookDialog";
import { usePagination } from "../../../shared/lib/usePagination";
import { useUrlState } from "../../../shared/lib/urlState";

const RESETS_PAGE = ["page"] as const;

const PAGE_SIZE = 20;
const FILTERS: readonly CrmDealEventFilter[] = ["skipped", "pending", "created", "ignored", "all"];

/**
 * CRM SAHIFASI — `/integrations/crm/:crmId` (maket `*-integrations-crm-detail`): nechta bitim keldi, nechtasi buyurtma
 * bo'ldi, qolganlari nega bo'lmadi.
 *
 * Sarlavha (voronka · bosqich · market, «Sozlamalar» — usta qadamlari) → holat ogohlantirishi (tugallanmagan /
 * webhook o'rnatilmagan) → 24 soatlik kartalar (`GET :id/crm/summary`) → bitimlar jadvali
 * (`GET :id/crm/deal-events`, sukut «Buyurtma bo'lmaganlar», filtr status bo'yicha): sabab oddiy tilda (`reason_text`),
 * bitim CRM'da ochiladi, «Moslashtirish» (tuman moslanmagan — oyna, keyin bitim qayta ishlanadi) yoki «Qayta ishlash»
 * (409 — buyurtma allaqachon bor) → CRM xabarlari (webhookni qayta o'rnatish / o'chirish).
 */
const CrmDetailPage = () => {
  const { t } = useTranslation("integrations");
  const { crmId } = useParams<{ crmId: string }>();
  const query = useGetIntegrationById(crmId, { silentError: true });
  const integration = (query.data?.data ?? null) as CrmIntegration | null;

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader back={CRM_TAB_PATH} backLabel={t("crm.wizard.backToTab")} title={<Skeleton shape="block" width={220} height={28} />} />
        <SkeletonTable rows={4} columns={["", "", ""]} />
      </div>
    );
  }
  if (!integration) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader back={CRM_TAB_PATH} backLabel={t("crm.wizard.backToTab")} title={t("conn.notFoundTitle")} />
        <Card padding="none">
          <ErrorState error={query.error} title={t("crm.wizard.loadError")} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        </Card>
      </div>
    );
  }
  if (!integration.crm_config) return <Navigate replace to={connectionPath(`integration:${integration.id}`)} />;
  return <CrmDetail integration={integration} />;
};

const CrmDetail = ({ integration }: { integration: CrmIntegration }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const id = String(integration.id);
  const cfg = integration.crm_config!;
  const provider = cfg.provider;
  const crm = t(`crm.provider.${provider}`);
  const confirm = useConfirm();
  const summary = useCrmSummary(id, { silentError: true });
  const pipelines = useCrmPipelines(id, { silentError: true });
  const { install, uninstall } = useCrmWebhookActions(id);
  const [bitrix, setBitrix] = useState<CrmWebhookInstallResult | null>(null);
  const state = crmRowState({ is_active: integration.is_active, market_id: integration.market_id, crm_config: cfg });

  const pipeline = (pipelines.data ?? []).find((p) => p.id === pipelineOf(cfg)) ?? null;
  const stage = pipeline?.stages.find((s) => s.id === cfg.create_stage_id) ?? null;
  const description = [
    t("crm.detail.pipeline", { name: pipeline?.name ?? pipelineOf(cfg) ?? "—" }),
    t("crm.detail.stage", { name: stage?.name ?? cfg.create_stage_id ?? "—" }),
    t("crm.detail.market", { name: integration.market?.name || (integration.market_id ? `#${integration.market_id}` : "—") }),
  ].join(" · ");

  const installHook = async () => {
    try {
      const result = await install.mutateAsync();
      if (result.manual) setBitrix(result);
      else notify.success(t("crm.result.webhookInstalled", { crm }));
    } catch (error) {
      notify.error(t("crm.result.webhookFailed"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  const removeHook = async () => {
    const ok = await confirm({
      title: t("crm.hook.removeTitle"),
      description: t("crm.hook.removeText", { crm }),
      confirmLabel: t("crm.hook.removeConfirm"),
      tone: "danger",
    });
    if (!ok) return;
    try {
      const result = await uninstall.mutateAsync();
      if (result.manual) notify.info(t("crm.hook.removedManual"), { description: result.instructions?.join(" ") });
      else notify.success(t("crm.hook.removed"));
    } catch (error) {
      notify.error(t("crm.hook.removeFailed"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  const s = summary.data;
  const kpis = [
    { key: "received", value: s?.deals_received },
    { key: "created", value: s?.orders_created },
    { key: "skipped", value: s?.skipped, danger: (s?.skipped ?? 0) > 0 },
    { key: "results", value: s?.results_sent, hint: s?.results_failed ? t("crm.kpi.resultsFailed", { value: num(s.results_failed) }) : undefined },
  ];

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={CRM_TAB_PATH}
        backLabel={t("crm.wizard.backToTab")}
        // Nomda CRM bo'lsa («Mebel savdo · amoCRM») — takrorlanmaydi.
        title={integration.name.toLowerCase().includes(crm.toLowerCase()) ? integration.name : t("crm.detail.title", { name: integration.name, crm })}
        meta={<StatusBadge tone={CRM_ROW_TONE[state]} label={t(`crm.state.${state}`)} />}
        description={description}
        actions={
          <Link to={crmSetupPath(id, 1)} className={buttonClasses({ variant: "secondary" })}>
            <Pencil size={18} aria-hidden="true" />
            {t("crm.detail.settings")}
          </Link>
        }
      />

      {state === "incomplete" ? (
        <InlineAlert
          tone="warning"
          title={t("crm.detail.incompleteTitle")}
          actionPlacement="below"
          action={
            <Link to={crmSetupPath(id, resumeStep(cfg))} className={buttonClasses({ variant: "secondary", size: "sm", className: "max-md:min-h-11" })}>
              {t("crm.list.resume")}
            </Link>
          }
        >
          {t("crm.detail.incompleteText")}
        </InlineAlert>
      ) : state === "noWebhook" ? (
        <InlineAlert
          tone="warning"
          title={t("crm.detail.noWebhookTitle")}
          actionPlacement="below"
          action={
            <Button variant="secondary" size="sm" leftIcon={Webhook} loading={install.isPending} onClick={() => void installHook()} className="max-md:min-h-11">
              {t("crm.hook.install")}
            </Button>
          }
        >
          {t(provider === "amocrm" ? "crm.detail.noWebhookAmo" : "crm.detail.noWebhookBitrix", { crm })}
        </InlineAlert>
      ) : state === "off" ? (
        <InlineAlert tone="neutral">{t("crm.detail.offText")}</InlineAlert>
      ) : null}

      <section aria-label={t("crm.kpi.aria")} className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-md:gap-3">
        {kpis.map((kpi) => (
          <StatCard
            key={kpi.key}
            label={t(`crm.kpi.${kpi.key}`)}
            value={kpi.value === undefined ? "—" : num(kpi.value)}
            valueTone={kpi.danger ? "danger" : undefined}
            hint={kpi.hint}
            loading={summary.isPending}
          />
        ))}
      </section>
      {summary.isError ? (
        <InlineAlert tone="warning">{t("crm.kpi.loadError")}</InlineAlert>
      ) : null}

      <DealEvents integration={integration} />

      <Card
        title={t("crm.hook.title")}
        description={t(provider === "amocrm" ? "crm.hook.subAmo" : "crm.hook.subBitrix", { crm })}
        actions={
          <StatusBadge
            tone={cfg.webhook_installed ? "success" : "warning"}
            label={t(cfg.webhook_installed ? "crm.hook.installed" : "crm.hook.notInstalled")}
          />
        }
        divided
        bodyClassName="flex flex-col gap-3"
      >
        {cfg.webhook_installed_at ? (
          <p className="text-[13px] text-text-muted">{t("crm.hook.installedAt", { at: formatDateTimeLocalized(cfg.webhook_installed_at, { language }) })}</p>
        ) : null}
        {provider === "bitrix24" ? (
          <p className="text-[13px] text-text-muted">
            {t(cfg.has_bitrix_application_token ? "crm.hook.bitrixTokenSet" : "crm.hook.bitrixTokenMissing")}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" leftIcon={RefreshCw} loading={install.isPending} onClick={() => void installHook()} className="max-md:min-h-11">
            {t(cfg.webhook_installed ? "crm.hook.reinstall" : "crm.hook.install")}
          </Button>
          {cfg.webhook_installed ? (
            <Button variant="danger-soft" size="sm" leftIcon={Trash2} loading={uninstall.isPending} onClick={() => void removeHook()} className="max-md:min-h-11">
              {t("crm.hook.remove")}
            </Button>
          ) : null}
        </div>
      </Card>

      <BitrixWebhookDialog result={bitrix} integrationId={id} onClose={() => setBitrix(null)} />
    </div>
  );
};

/* ─────────────────────────── Bitimlar ─────────────────────────── */

const DealEvents = ({ integration }: { integration: CrmIntegration }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const id = String(integration.id);
  const cfg = integration.crm_config!;
  const [filter, setFilter] = useUrlState<CrmDealEventFilter>("status", "skipped", { allowed: FILTERS, resets: RESETS_PAGE });
  const { page, setPage } = usePagination({ key: "integrations", defaultLimit: PAGE_SIZE });
  const [mapping, setMapping] = useState<CrmDealEvent | null>(null);
  const list = useCrmDealEvents(id, { status: filter, page, limit: PAGE_SIZE }, { silentError: true });
  const reprocess = useCrmReprocess(id);
  const rows = list.data?.items ?? [];
  const total = list.data?.meta.total ?? rows.length;

  const filterOptions = useMemo(() => FILTERS.map((value) => ({ value, label: t(`crm.events.filter.${value}`) })), [t]);

  const runReprocess = async (event: CrmDealEvent) => {
    try {
      const result = await reprocess.mutateAsync(event.id);
      if (result?.status === "created") {
        notify.success(t("crm.events.created", { order: result.order_id ?? "—" }));
      } else {
        notify.warning(t("crm.events.stillSkipped"), { description: result?.reason_text ?? undefined });
      }
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (status === 409) {
        notify.info(t("crm.events.alreadyTitle"), { description: getIntegrationErrorMessage(error) || t("crm.events.alreadyText") });
      } else {
        notify.error(t("crm.events.reprocessFailed"), { description: getIntegrationErrorMessage(error) || undefined });
      }
    }
  };

  const dealCell = (event: CrmDealEvent) => (
    <span className="flex min-w-0 flex-col gap-0.5">
      {event.deal_url ? (
        <a
          href={event.deal_url}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 font-semibold text-text hover:text-action-fg hover:underline max-md:min-h-11"
        >
          {t("crm.events.deal", { id: event.deal_id, name: event.deal_name ?? "" }).trim()}
          <ExternalLink size={14} aria-hidden="true" className="flex-none" />
          <span className="sr-only">{t("crm.events.openInCrm")}</span>
        </a>
      ) : (
        <span className="font-semibold text-text">{t("crm.events.deal", { id: event.deal_id, name: event.deal_name ?? "" }).trim()}</span>
      )}
      <span className="text-xs text-text-muted">{formatDateTimeLocalized(event.updated_at, { language })}</span>
    </span>
  );

  const reasonCell = (event: CrmDealEvent) => {
    if (event.status === "created") {
      return event.order_id ? (
        <Link to={`/orders/edit/${event.order_id}`} className="text-[13px] font-semibold text-action-fg hover:underline">
          {t("crm.events.order", { order: event.order_id })}
        </Link>
      ) : (
        <span className="text-[13px] text-text-muted">{t("crm.events.orderCreated")}</span>
      );
    }
    return (
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[13px] font-semibold text-text">{event.reason_text ?? t(`crm.events.status.${event.status}`)}</span>
        {event.detail && event.detail !== event.reason_text ? (
          <span className="text-xs text-text-muted [overflow-wrap:anywhere]">{event.detail}</span>
        ) : null}
        {event.retryable ? <span className="text-xs text-text-muted">{t("crm.events.autoRetry", { attempts: event.attempts })}</span> : null}
      </span>
    );
  };

  const actionCell = (event: CrmDealEvent) => {
    const action = dealEventAction(event);
    if (action === "map") {
      return (
        <Button size="sm" leftIcon={MapPin} onClick={() => setMapping(event)} className="max-md:min-h-11">
          {t("crm.events.map")}
        </Button>
      );
    }
    if (action === "reprocess") {
      return (
        <Button
          variant="secondary"
          size="sm"
          leftIcon={RefreshCw}
          loading={reprocess.isPending && reprocess.variables === event.id}
          onClick={() => void runReprocess(event)}
          className="max-md:min-h-11"
        >
          {t("crm.events.reprocess")}
        </Button>
      );
    }
    return null;
  };

  const columns: DataTableColumn<CrmDealEvent>[] = [
    { id: "deal", header: t("crm.events.colDeal"), className: "w-[260px]", cell: dealCell },
    { id: "reason", header: t("crm.events.colReason"), cell: reasonCell },
    { id: "action", header: <span className="sr-only">{t("crm.events.colAction")}</span>, className: "w-[180px]", cell: actionCell },
  ];

  return (
    <Card
      padding="none"
      title={t("crm.events.title")}
      description={t("crm.events.sub")}
      divided
    >
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 max-md:px-4">
        <SegmentedControl
          ariaLabel={t("crm.events.filterAria")}
          value={filter}
          onValueChange={setFilter}
          options={filterOptions}
          fullWidth={false}
          className="max-md:hidden"
        />
        <div className="w-full md:hidden">
          <Select
            value={filter}
            onChange={(value) => setFilter((value ?? "skipped") as CrmDealEventFilter)}
            options={filterOptions}
            aria-label={t("crm.events.filterAria")}
          />
        </div>
      </div>
      <QueryBoundary
        query={{ data: list.data ? rows : undefined, isLoading: list.isLoading, isError: list.isError, error: list.error, refetch: list.refetch }}
        loading={<SkeletonTable framed={false} rows={3} columns={[t("crm.events.colDeal"), t("crm.events.colReason")]} />}
        empty={
          <EmptyState
            icon={filter === "skipped" ? CircleCheck : TriangleAlert}
            title={t(filter === "skipped" ? "crm.events.emptySkippedTitle" : "crm.events.emptyTitle")}
            description={t(filter === "skipped" ? "crm.events.emptySkippedText" : "crm.events.emptyText")}
          />
        }
        error={(error, retryQuery) => <ErrorState error={error} title={t("crm.events.loadError")} onRetry={retryQuery} />}
        className="border-t border-border"
      >
        {(items) => (
          <>
            <DataTable
              rows={items}
              columns={columns}
              getRowKey={(event) => event.id}
              label={t("crm.events.title")}
              cardsLabel={t("crm.events.title")}
              renderCard={(event) => (
                <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
                  {dealCell(event)}
                  {reasonCell(event)}
                  {actionCell(event)}
                </div>
              )}
            />
            {total > PAGE_SIZE ? (
              <div className="border-t border-border px-5 py-3 max-md:px-4">
                <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
              </div>
            ) : null}
          </>
        )}
      </QueryBoundary>
      <CrmDistrictDialog
        open={mapping !== null}
        integrationId={id}
        provider={cfg.provider}
        fieldRef={mapping?.meta?.field_ref ?? cfg.field_map?.district ?? null}
        onClose={() => setMapping(null)}
        onSaved={() => {
          const event = mapping;
          if (event) void runReprocess(event);
        }}
      />
    </Card>
  );
};

export default CrmDetailPage;
