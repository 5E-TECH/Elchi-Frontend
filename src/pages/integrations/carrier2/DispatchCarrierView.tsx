// dizayn-v2: superadmin-integrations-carrier2-detail, admin-integrations-carrier2-detail
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CircleCheck, CircleX, Info, KeyRound, Plus, Power, RefreshCw, RotateCcw, Send, Truck, User, Wallet } from "lucide-react";
import { useReconcileNow } from "../../../entities/integrations";
import {
  useDispatchIntegration,
  useRotateWebhookSecret,
  useUpdateDispatchCarrier,
  type DispatchIntegration,
  type DispatchReadinessItem,
  type UpdateDispatchCarrierPayload,
} from "../../../entities/integrations/dispatch";
import { metricsByUid, useIntegrationMetrics } from "../../../entities/integrations/metrics";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { cx } from "../../../shared/lib/cx";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  Card,
  Dialog,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
  buttonClasses,
  getPanelId,
  getTabId,
  useConfirm,
} from "../../../shared/ui/primitives";
import { CopyValue, InlineAlert, Switch } from "../ui";
import { CardHeading } from "../sites/siteUi";
import ConnectionShipments from "../panels/ConnectionShipments";
import ConnectionLog from "../panels/ConnectionLog";
import ConnectionSettlement from "../panels/ConnectionSettlement";
import { CARRIERS_PATH } from "../carrier/carrierLinks";
import type { Connection } from "../useConnections";
import { DISPATCH_TABS, type DispatchTab } from "./carrier2Links";
import { DispatchFailedShipments } from "./DispatchFailedShipments";
import { DispatchStatusTable } from "./DispatchStatusTable";
import { WebhookSecretDialog, type WebhookSecretReveal } from "./WebhookSecretDialog";
import { checkStatusRows, emptyStatusRow, rowsFromMapping, rowsToMapping, templateRows, type StatusRow } from "./carrier2Model";

/**
 * 2-XIL YETKAZUVCHI SAHIFASI (maket `*-integrations-carrier2-detail`) — `/integrations/connections/integration-N`
 * shablonli ulanish (LDG / Elchi standarti) uchun. Ma'lumot — `GET /integrations/:id` (`readiness`,
 * `inbound_webhook_url`, `has_webhook_secret`, `linked_courier`, `dispatch_summary`; sirlar qaytmaydi).
 *
 * KPI (24 soat yuborildi · ularda · 7 kunda yetkazildi · yuborilmadi) → tablar (`?t=`): Umumiy (tayyorlik,
 * boshqaruv, status manzili va maxfiy kalit, kuryer) · Jo'natmalar · Xatolar (qayta yuborish) · Status xabarlari ·
 * Hisob-kitob · Status lug'ati. Jo'natmalar / xabarlar / hisob-kitob — mavjud ulanish panellari.
 *
 * Maketdagi «Oqim» chizig'i (biriktirildi → yuborildi → qabul qildi → yetkazildi) va «Tahrirlash» chizilmadi:
 * oqim sanoqlari backendda yo'q, shablon sozlamasini tahrirlash formasi keyingi bosqich.
 */
export const DispatchCarrierView = ({ connection }: { connection: Connection }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useDispatchIntegration(connection.id, { silentError: true });
  const row: DispatchIntegration = (query.data?.data ?? connection.raw) as DispatchIntegration;
  const [helpOpen, setHelpOpen] = useState(false);
  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const metrics = useMemo(() => metricsByUid(metricsQuery.data).get(connection.uid), [metricsQuery.data, connection.uid]);

  const rawTab = searchParams.get("t") as DispatchTab | null;
  const tab: DispatchTab = rawTab && (DISPATCH_TABS as readonly string[]).includes(rawTab) ? rawTab : "overview";
  const setTab = useCallback(
    (next: string) =>
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === "overview") params.delete("t");
          else params.set("t", next);
          return params;
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  const template = row.dispatch_template ?? row.dispatch_config?.template ?? "custom";
  const summary = row.dispatch_summary ?? null;
  const courierName = row.linked_courier?.name ?? null;
  const description = [
    t("carriers.type.push"),
    t(`carrier2.templateLabel.${template === "ldg" ? "ldg" : "elchi_standard"}`),
    courierName ? t("carrier2.detail.courierOf", { name: courierName }) : t("carrier2.detail.noCourier"),
  ].join(" · ");
  const failed = summary?.failed ?? 0;

  const kpis: Array<{ key: string; value: number | null; danger?: boolean }> = [
    { key: "sent24h", value: summary?.sent_24h ?? null },
    { key: "open", value: summary?.open ?? null },
    { key: "delivered7d", value: summary?.delivered_7d ?? null },
    { key: "failed", value: summary?.failed ?? null, danger: failed > 0 },
  ];

  const idPrefix = `dispatch-${connection.id}`;
  const panel = (): ReactNode => {
    switch (tab) {
      case "shipments":
        return (
          <Card padding="none" className="overflow-hidden">
            <ConnectionShipments connection={connection} />
          </Card>
        );
      case "errors":
        return <DispatchFailedShipments integrationId={connection.id} isActive={row.is_active} />;
      case "log":
        return (
          <Card padding="none" className="overflow-hidden">
            <ConnectionLog connection={connection} metrics={metrics} />
          </Card>
        );
      case "settlement":
        return (
          <Card padding="none" className="overflow-hidden">
            <ConnectionSettlement connection={connection} />
          </Card>
        );
      case "dictionary":
        return <DispatchDictionary key={query.dataUpdatedAt} row={row} />;
      default:
        return <DispatchOverview row={row} onOpenErrors={() => setTab("errors")} />;
    }
  };

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={CARRIERS_PATH}
        backLabel={t("carrier.tab")}
        title={row.name}
        meta={
          <StatusBadge tone={row.is_active ? "success" : "neutral"} label={t(row.is_active ? "carrier2.detail.active" : "carrier2.detail.inactive")} />
        }
        description={description}
        actions={
          <Button variant="secondary" leftIcon={Info} onClick={() => setHelpOpen(true)} aria-haspopup="dialog">
            {t("carrier2.detail.howTo")}
          </Button>
        }
      />

      <section aria-label={t("carrier2.kpi.aria")} className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-md:gap-3">
        {kpis.map((kpi) => (
          <StatCard
            key={kpi.key}
            label={t(`carrier2.kpi.${kpi.key}`)}
            value={kpi.value === null ? "—" : num(kpi.value)}
            valueTone={kpi.danger ? "danger" : undefined}
            loading={query.isPending && !summary}
            onClick={kpi.key === "failed" && failed > 0 ? () => setTab("errors") : undefined}
          />
        ))}
      </section>

      <Tabs
        items={DISPATCH_TABS.map((value) => ({
          value,
          label:
            value === "errors" && failed > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                {t("carrier2.tab.errors")}
                <Badge tone="danger" size="sm">
                  {num(failed)}
                </Badge>
              </span>
            ) : (
              t(`carrier2.tab.${value}`)
            ),
        }))}
        value={tab}
        onValueChange={setTab}
        ariaLabel={t("carrier2.detail.tabsAria", { name: row.name })}
        idPrefix={idPrefix}
        controlsPanel
        background="bg"
      />
      <div role="tabpanel" id={getPanelId(idPrefix, tab)} aria-labelledby={getTabId(idPrefix, tab)} className="min-w-0">
        {panel()}
      </div>

      <AssignHelpDialog open={helpOpen} name={row.name} onClose={() => setHelpOpen(false)} />
    </div>
  );
};

/* ─────────────────────────── Umumiy ─────────────────────────── */

const ReadinessRow = ({ item, action }: { item: DispatchReadinessItem; action?: ReactNode }) => {
  const { t } = useTranslation("integrations");
  const Icon = item.ok ? CircleCheck : CircleX;
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <span className={cx("inline-flex items-center gap-2 text-[13px] font-semibold", item.ok ? "text-success-fg" : "text-danger-fg")}>
        <Icon size={16} aria-hidden="true" className="flex-none" />
        {t(`carrier2.ready.${item.key}`, { defaultValue: item.key })}
        <span className="sr-only">{t(item.ok ? "carrier2.ready.ok" : "carrier2.ready.missing")}</span>
      </span>
      {!item.ok ? (
        <span className="flex flex-wrap items-center gap-2 pl-6 text-[13px] leading-[18px] text-text-muted">
          {t(`carrier2.ready.fix.${item.key}`, { defaultValue: t("carrier2.ready.fix.default") })}
          {action}
        </span>
      ) : null}
    </li>
  );
};

const DispatchOverview = ({ row, onOpenErrors }: { row: DispatchIntegration; onOpenErrors: () => void }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const confirm = useConfirm();
  const update = useUpdateDispatchCarrier(String(row.id));
  const rotate = useRotateWebhookSecret(String(row.id));
  const reconcileNow = useReconcileNow();
  const [pending, setPending] = useState<string | null>(null);
  const [reveal, setReveal] = useState<WebhookSecretReveal | null>(null);

  const patch = async (key: string, payload: UpdateDispatchCarrierPayload, next: boolean) => {
    setPending(key);
    try {
      await update.mutateAsync(payload);
      notify.success(t(next ? "carrier2.control.enabled" : "carrier2.control.disabled"));
    } catch (error) {
      notify.error(t("carrier2.control.failed"), { description: getBackendErrorMessage(error) });
    } finally {
      setPending(null);
    }
  };

  const setAutoDispatch = async (next: boolean) => {
    if (!next) {
      const ok = await confirm({
        title: t("carrier2.control.autoOffTitle"),
        description: t("carrier2.control.autoOffText", { name: row.name }),
        confirmLabel: t("carrier2.control.autoOffConfirm"),
        tone: "danger",
      });
      if (!ok) return;
    }
    await patch("auto_dispatch", { dispatch_config: { auto_dispatch: next } }, next);
  };

  const setActive = async (next: boolean) => {
    if (!next) {
      const ok = await confirm({
        title: t("carrier2.control.stopTitle"),
        description: t("carrier2.control.stopText", { name: row.name }),
        confirmLabel: t("carrier2.control.stopConfirm"),
        tone: "danger",
      });
      if (!ok) return;
    }
    await patch("active", { is_active: next }, next);
  };

  const rotateSecret = async () => {
    const ok = await confirm({
      title: t("carrier2.hook.rotateTitle"),
      description: t("carrier2.hook.rotateText", { name: row.name }),
      confirmLabel: t("carrier2.hook.rotateConfirm"),
      tone: "danger",
      icon: KeyRound,
    });
    if (!ok) return;
    try {
      const result = await rotate.mutateAsync();
      setReveal({
        variant: "rotated",
        name: row.name,
        secret: result.webhook_secret,
        url: result.inbound_webhook_url ?? row.inbound_webhook_url ?? null,
        previousValidHours: result.previous_secret_valid_hours,
      });
      rotate.reset();
    } catch (error) {
      notify.error(t("carrier2.hook.rotateFailed"), { description: getBackendErrorMessage(error) });
    }
  };

  const runReconcile = async () => {
    try {
      const result = await reconcileNow.mutateAsync(String(row.id));
      notify.success(t("carrier2.control.reconciled", { checked: result.checked, applied: result.applied }));
    } catch (error) {
      notify.error(t("carrier2.control.reconcileFailed"), { description: getBackendErrorMessage(error) });
    }
  };

  const readiness = row.readiness ?? [];
  const readinessAction = (item: DispatchReadinessItem): ReactNode => {
    if (item.ok) return undefined;
    if (item.key === "webhook_secret") {
      return (
        <Button variant="secondary" size="sm" leftIcon={KeyRound} onClick={() => void rotateSecret()} className="max-md:min-h-11">
          {t("carrier2.hook.rotate")}
        </Button>
      );
    }
    if (item.key === "active") {
      return (
        <Button variant="secondary" size="sm" leftIcon={Power} loading={pending === "active"} onClick={() => void setActive(true)} className="max-md:min-h-11">
          {t("carrier2.control.turnOn")}
        </Button>
      );
    }
    return undefined;
  };
  const cfg = row.dispatch_config ?? {};
  const courier = row.linked_courier ?? null;
  const money = (value: number | null | undefined) => (value == null ? "—" : formatMoneyLocalized(value, { language }));

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(380px,100%),1fr))] gap-6 max-md:gap-4">
      <Card title={<CardHeading icon={CircleCheck}>{t("carrier2.ready.title")}</CardHeading>} divided>
        {readiness.length ? (
          <ul className="flex flex-col gap-2.5">
            {readiness.map((item) => (
              <ReadinessRow key={item.key} item={item} action={readinessAction(item)} />
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-text-muted">{t("carrier2.ready.unknown")}</p>
        )}
        {(row.dispatch_summary?.failed ?? 0) > 0 ? (
          <InlineAlert
            tone="danger"
            className="mt-4"
            actionPlacement="below"
            action={
              <Button variant="secondary" size="sm" onClick={onOpenErrors} className="max-md:min-h-11">
                {t("carrier2.ready.openErrors")}
              </Button>
            }
          >
            {t("carrier2.ready.failedNote", { count: row.dispatch_summary?.failed ?? 0 })}
          </InlineAlert>
        ) : null}
      </Card>

      <Card title={<CardHeading icon={Power}>{t("carrier2.control.title")}</CardHeading>} divided bodyClassName="flex flex-col gap-4">
        <Switch
          checked={row.is_active}
          disabled={pending === "active"}
          onChange={(next) => void setActive(next)}
          label={t("carrier2.control.active")}
          description={t("carrier2.control.activeHint")}
        />
        <Switch
          checked={cfg.auto_dispatch !== false}
          disabled={pending === "auto_dispatch"}
          onChange={(next) => void setAutoDispatch(next)}
          label={t("carrier2.control.autoDispatch")}
          description={t("carrier2.control.autoDispatchHint")}
        />
        <Switch
          checked={cfg.auto_retry !== false}
          disabled={pending === "auto_retry"}
          onChange={(next) => void patch("auto_retry", { dispatch_config: { auto_retry: next } }, next)}
          label={t("carrier2.control.autoRetry")}
          description={t("carrier2.control.autoRetryHint")}
        />
        {typeof row.webhook_enabled === "boolean" ? (
          <Switch
            checked={row.webhook_enabled}
            disabled={pending === "webhook"}
            onChange={(next) => void patch("webhook", { webhook_enabled: next }, next)}
            label={t("carrier2.control.webhook")}
            description={t("carrier2.control.webhookHint")}
          />
        ) : null}
        {typeof row.reconcile_enabled === "boolean" ? (
          <Switch
            checked={row.reconcile_enabled}
            disabled={pending === "reconcile"}
            onChange={(next) => void patch("reconcile", { reconcile_enabled: next }, next)}
            label={t("carrier2.control.reconcile")}
            description={t("carrier2.control.reconcileHint")}
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={RefreshCw}
            loading={reconcileNow.isPending}
            disabled={!row.is_active}
            onClick={() => void runReconcile()}
            className="max-md:min-h-11"
          >
            {t("carrier2.control.reconcileNow")}
          </Button>
        </div>
      </Card>

      <Card
        title={<CardHeading icon={Send}>{t("carrier2.hook.title")}</CardHeading>}
        actions={<Badge tone="info">{t("carrier2.hook.ours")}</Badge>}
        divided
        bodyClassName="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-text">{t("carrier2.secret.urlLabel")}</span>
          {row.inbound_webhook_url ? (
            <CopyValue value={row.inbound_webhook_url} />
          ) : (
            <span className="text-[13px] text-text-muted">{t("carrier2.secret.urlMissing")}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[13px] font-semibold text-text">{t("carrier2.secret.secretLabel")}</span>
            <span className={cx("text-[13px]", row.has_webhook_secret ? "text-text-muted" : "font-semibold text-danger-fg")}>
              {t(row.has_webhook_secret ? "carrier2.hook.secretSet" : "carrier2.hook.secretMissing")}
            </span>
          </span>
          <Button variant="secondary" size="sm" leftIcon={RotateCcw} loading={rotate.isPending} onClick={() => void rotateSecret()} className="max-md:min-h-11">
            {t("carrier2.hook.rotate")}
          </Button>
        </div>
        <p className="text-[13px] leading-[18px] text-text-muted">{t(cfg.template === "ldg" ? "carrier2.hook.whereLdg" : "carrier2.hook.whereStd")}</p>
      </Card>

      <Card title={<CardHeading icon={User}>{t("carrier2.detail.courierTitle")}</CardHeading>} divided bodyClassName="flex flex-col gap-4">
        {courier ? (
          <>
            <dl className="grid grid-cols-[minmax(112px,40%)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-text-muted">{t("carrier2.detail.courier")}</dt>
              <dd className="min-w-0 font-semibold text-text [overflow-wrap:anywhere]">{courier.name || `#${courier.id}`}</dd>
              <dt className="text-text-muted">{t("carrier2.courier.tariffHome")}</dt>
              <dd className="font-semibold text-text">{money(courier.tariff_home)}</dd>
              <dt className="text-text-muted">{t("carrier2.courier.tariffCenter")}</dt>
              <dd className="font-semibold text-text">{money(courier.tariff_center)}</dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Link to={`/payments/cash-detail/${courier.id}?type=courier`} className={buttonClasses({ variant: "secondary", size: "sm", className: "max-md:min-h-11" })}>
                <Wallet size={16} aria-hidden="true" />
                {t("carrier.detail.cashLink")}
              </Link>
            </div>
          </>
        ) : (
          <InlineAlert tone="warning">{t("carrier2.ready.fix.courier_linked")}</InlineAlert>
        )}
      </Card>

      <WebhookSecretDialog reveal={reveal} onClose={() => setReveal(null)} />
    </div>
  );
};

/* ─────────────────────────── Status lug'ati ─────────────────────────── */

const DispatchDictionary = ({ row }: { row: DispatchIntegration }) => {
  const { t } = useTranslation("integrations");
  const template = row.dispatch_template ?? row.dispatch_config?.template ?? "custom";
  const initial = useMemo(() => rowsFromMapping(row.inbound_status_mapping, template), [row.inbound_status_mapping, template]);
  const [rows, setRows] = useState<StatusRow[]>(initial);
  const [submitted, setSubmitted] = useState(false);
  const update = useUpdateDispatchCarrier(String(row.id));
  const dirty = JSON.stringify(rowsToMapping(rows)) !== JSON.stringify(rowsToMapping(initial));

  const save = async () => {
    setSubmitted(true);
    if (!rows.length || !checkStatusRows(rows).valid) return;
    try {
      await update.mutateAsync({ inbound_status_mapping: rowsToMapping(rows) });
      notify.success(t("carrier2.status.saved"));
    } catch (error) {
      notify.error(t("carrier2.status.saveFailed"), { description: getBackendErrorMessage(error) });
    }
  };

  return (
    <Card
      padding="none"
      title={t("carrier2.status.title")}
      description={t(template === "ldg" ? "carrier2.status.subLdg" : "carrier2.status.subStd")}
      actions={
        <>
          {template === "ldg" || template === "elchi_standard" ? (
            <Button variant="secondary" size="sm" leftIcon={RotateCcw} onClick={() => setRows(templateRows(template))} className="max-md:min-h-11">
              {t("carrier2.status.reset")}
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" leftIcon={Plus} onClick={() => setRows((r) => [...r, emptyStatusRow()])} className="max-md:min-h-11">
            {t("carrier2.status.add")}
          </Button>
        </>
      }
      divided
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2 max-md:[&>*]:flex-1">
          <Button variant="secondary" disabled={!dirty || update.isPending} onClick={() => setRows(initial)}>
            {t("carrier2.form.cancel")}
          </Button>
          <Button disabled={!dirty} loading={update.isPending} onClick={() => void save()}>
            {t("carrier2.status.save")}
          </Button>
        </div>
      }
    >
      <DispatchStatusTable rows={rows} onChange={setRows} showErrors={submitted} disabled={update.isPending} />
      {submitted && !rows.length ? (
        <p role="alert" className="border-t border-border px-5 py-3 text-[13px] font-semibold text-danger-fg max-md:px-4">
          {t("carrier2.err.rowsEmpty")}
        </p>
      ) : null}
    </Card>
  );
};

/* ─────────────────────────── «Posilka qanday beriladi?» ─────────────────────────── */

/** Maket `*-integrations-carrier2-assign` tushuntirishi: jo'natish oddiy kuryerga biriktirishdan farq qilmaydi. */
const AssignHelpDialog = ({ open, name, onClose }: { open: boolean; name: string; onClose: () => void }) => {
  const { t } = useTranslation("integrations");
  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon={Truck}
      title={t("carrier2.help.title")}
      description={t("carrier2.help.desc", { name })}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("carrier2.help.close")}
          </Button>
          <Link to="/dispatch" className={buttonClasses({ variant: "primary" })} onClick={onClose}>
            {t("carrier2.help.open")}
          </Link>
        </>
      }
    >
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-[13px] leading-[18px] text-text">
        <li>{t("carrier2.help.step1")}</li>
        <li>{t("carrier2.help.step2", { name })}</li>
        <li>{t("carrier2.help.step3")}</li>
      </ol>
    </Dialog>
  );
};

export default DispatchCarrierView;
