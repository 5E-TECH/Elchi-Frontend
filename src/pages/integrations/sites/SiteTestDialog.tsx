// dizayn-v2: superadmin-integrations-site-test, admin-integrations-site-test
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Circle, CircleCheck, CircleX, Copy, RefreshCw, Search, Send } from "lucide-react";
import {
  getIntegrationErrorMessage,
  useUpdateIntegration,
  type Integration,
} from "../../../entities/integrations";
import { healthcheckErrorText } from "../../../entities/integrations/healthReason";
import { useIntegrationHealthcheck, type HealthcheckResult } from "../../../entities/integrations/healthcheck";
import { searchSiteOrderByQr } from "../../../entities/integrations/siteIntake";
import { useSiteStatusTest, type StatusTestResult } from "../../../entities/integrations/siteSync";
import { copyToClipboard } from "../../../shared/lib/clipboard";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { notify } from "../../../shared/lib/notify";
import { Button, Dialog, Field, Spinner, StatusBadge, TextInput, type Tone } from "../../../shared/ui/primitives";
import { qrSearchEndpoint, readSiteMapping } from "../../new_orders/sites/model/siteOrder";
import { findSiteDistrict } from "../../new_orders/sites/model/siteEdit";
import { useSiteDistricts } from "../../new_orders/sites/model/useSiteDistricts";
import { InlineAlert } from "../ui";
import {
  DEFAULT_STATUS_VALUES,
  SITE_EVENTS,
  formFromIntegration,
  inlineJson,
  isSyncEnabled,
  readSyncConfig,
  statusPreviewText,
  statusValueOf,
} from "./siteConfig";
import { siteDocUrl } from "./siteLinks";
import { CodeBlock } from "./siteUi";
import {
  itemsLine,
  qrStepState,
  readQrCheck,
  testOutcome,
  type QrCheck,
  type StepState,
} from "./siteTest";

/**
 * «ULANISHNI TEKSHIRISH» (maket `*-integrations-site-test`) — saytga 3 ta haqiqiy so'rov:
 *   1. Kirish — ochilishi bilan avtomatik (`healthcheck`);
 *   2. QR — operator haqiqiy posilkadagi QR'ni kiritadi, Elchi javobni qanday o'qigani ko'rsatiladi (majburiy maydon
 *      topilmasa — qizil, qaysi maydon nomi ekani bilan);
 *   3. Status — topilgan buyurtmaga «Kutilmoqda» yuboriladi (xavfsiz: buyurtmani yopmaydi).
 *
 * `mode="create"` — saqlangandan keyin: pastda «Formaga qaytish» va «Saqlash» / «Saqlash (status yuborish o'chiq)»
 * (3-qadam yiqilsa status yuborish o'chiriladi — navbatda xato yig'ilmasin). `mode="check"` — sayt sahifasidan.
 */

export type SiteTestDialogProps = {
  open: boolean;
  site: Integration;
  mode: "create" | "check";
  onClose: () => void;
  /** `create`: «Saqlash» bosildi (kerak bo'lsa status yuborish o'chirilgach). */
  onDone?: () => void;
  /** `create`: «Formaga qaytish». */
  onBack?: () => void;
};

const STEP_BADGE: Record<StepState, { tone: Tone; key: string } | null> = {
  idle: null,
  running: { tone: "info", key: "running" },
  ok: { tone: "success", key: "ok" },
  fail: { tone: "danger", key: "fail" },
  skip: { tone: "neutral", key: "skip" },
};

const StepIcon = ({ state }: { state: StepState }) => {
  if (state === "running") return <Spinner size="md" className="mt-0.5" />;
  if (state === "ok") return <CircleCheck size={22} aria-hidden="true" className="text-success-fg" />;
  if (state === "fail") return <CircleX size={22} aria-hidden="true" className="text-danger-fg" />;
  return <Circle size={22} aria-hidden="true" className="text-text-subtle" />;
};

const StepRow = ({
  state,
  title,
  hint,
  children,
  last,
  testId,
}: {
  state: StepState;
  title: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  last?: boolean;
  testId: string;
}) => {
  const { t } = useTranslation("integrations");
  const badge = STEP_BADGE[state];
  return (
    <li
      data-testid={testId}
      data-state={state}
      className={`grid grid-cols-[24px_minmax(0,1fr)_auto] gap-3 py-3 ${last ? "" : "border-b border-border"}`}
    >
      <span className="pt-px">
        <StepIcon state={state} />
      </span>
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-text">{title}</span>
          {hint ? <span className="text-[13px] leading-[18px] text-text-muted">{hint}</span> : null}
        </div>
        {children}
      </div>
      <span>{badge ? <StatusBadge tone={badge.tone} label={t(`sites.test.badge.${badge.key}`)} /> : null}</span>
    </li>
  );
};

export const SiteTestDialog = ({ open, site, mode, onClose, onDone, onBack }: SiteTestDialogProps) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;

  /* ─── 1. Kirish ─── */
  const { mutateAsync: checkAuth } = useIntegrationHealthcheck();
  const [auth, setAuth] = useState<{ state: StepState; result: HealthcheckResult | null }>({ state: "idle", result: null });
  const runAuth = useCallback(() => {
    setAuth({ state: "running", result: null });
    checkAuth(String(site.id))
      .then((result) => setAuth({ state: result.ok ? "ok" : "fail", result }))
      .catch(() =>
        setAuth({
          state: "fail",
          result: { ok: false, status: null, response_time_ms: null, url: null, reason: null, message: null },
        }),
      );
  }, [checkAuth, site.id]);
  /** Oyna ochilishi bilan bir marta (har ochilishda iste'molchi yangi `key` beradi). */
  const started = useRef(false);
  useEffect(() => {
    if (!open || started.current) return;
    started.current = true;
    runAuth();
  }, [open, runAuth]);

  /* ─── 2. QR ─── */
  const mapping = useMemo(() => readSiteMapping(site.field_mapping), [site.field_mapping]);
  const districtsQuery = useSiteDistricts();
  const [qr, setQr] = useState("");
  const [qrRunning, setQrRunning] = useState(false);
  const [qrCheck, setQrCheck] = useState<QrCheck | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const qrState: StepState = qrRunning ? "running" : qrError ? "fail" : qrStepState(qrCheck);

  /* ─── 3. Status ─── */
  const syncConfig = readSyncConfig(site.status_sync_config);
  const hasStatusPath = Boolean(String(syncConfig.update.endpoint ?? "").trim());
  const syncEnabled = isSyncEnabled(site);
  const statusTest = useSiteStatusTest();
  const [orderId, setOrderId] = useState("");
  const [statusResult, setStatusResult] = useState<StatusTestResult | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const statusState: StepState = !hasStatusPath
    ? "skip"
    : statusTest.isPending
      ? "running"
      : statusError
        ? "fail"
        : statusResult
          ? statusResult.ok
            ? "ok"
            : "fail"
          : "idle";

  const searchQr = (event?: FormEvent) => {
    event?.preventDefault();
    const code = qr.trim();
    if (!code || qrRunning) return;
    setQrRunning(true);
    setQrError(null);
    setQrCheck(null);
    searchSiteOrderByQr({ slug: site.slug, qr: code, endpoint: qrSearchEndpoint(site) })
      .then((payload) => {
        const check = readQrCheck(payload, mapping, code);
        setQrCheck(check);
        if (check.state === "found" && check.preview.externalId) setOrderId(check.preview.externalId);
      })
      .catch((error) => {
        const reason = getIntegrationErrorMessage(error);
        setQrError(reason ? t("sites.test.qrError", { reason }) : t("sites.test.qrErrorGeneric"));
      })
      .finally(() => setQrRunning(false));
  };

  const waitingValue = statusValueOf(site.status_mapping, "waiting") || DEFAULT_STATUS_VALUES.waiting;
  const sendStatus = () => {
    const id = orderId.trim();
    if (!id || statusTest.isPending) return;
    setStatusError(null);
    setStatusResult(null);
    statusTest
      .mutateAsync({ id: site.id, externalOrderId: id, action: "waiting" })
      .then(setStatusResult)
      .catch((error) => setStatusError(getIntegrationErrorMessage(error) || t("sites.test.statusFail")));
  };

  /* ─── Natija ─── */
  const outcome = testOutcome({ syncEnabled, statusStep: statusState });
  const update = useUpdateIntegration();
  const disableSync = async () => {
    try {
      await update.mutateAsync({ id: site.id, payload: { status_sync_config: { enabled: false } } });
      return true;
    } catch (error) {
      notify.error(t("sites.test.disableError"), { description: getIntegrationErrorMessage(error) || undefined });
      return false;
    }
  };

  const onSave = async () => {
    if (outcome === "save-sync-off") {
      if (!(await disableSync())) return;
      notify.success(t("sites.form.created"), { description: t("sites.test.savedSyncOff") });
    } else {
      notify.success(t("sites.form.created"));
    }
    onDone?.();
  };

  const onDisableInCheck = async () => {
    if (!(await disableSync())) return;
    notify.success(t("sites.test.syncDisabled"));
    onClose();
  };

  const copyStatusDoc = () => {
    const form = formFromIntegration(site);
    const values = SITE_EVENTS.map((event) => `${t(`sites.events.${event}`)} — ${form.status_values[event]}`).join(", ");
    const text = t("sites.test.docSnippet", {
      name: site.name,
      request: statusPreviewText(form, "sold"),
      values,
      link: siteDocUrl(),
    });
    void copyToClipboard(text).then((ok) => {
      if (ok) notify.success(t("console.copied"));
      else notify.error(t("console.copyFailed"));
    });
  };

  /* ─── Ko'rinish ─── */
  const authHint =
    auth.state === "running"
      ? t("sites.test.authRunning")
      : auth.state === "ok"
        ? auth.result?.response_time_ms != null
          ? t("sites.test.authOk", { ms: formatNumberLocalized(auth.result.response_time_ms, { language }) })
          : t("sites.test.authOkNoMs")
        : auth.state === "fail" && auth.result
          ? healthcheckErrorText(auth.result, t)
          : undefined;

  const preview = qrCheck?.state === "found" ? qrCheck.preview : null;
  const missing = new Set(qrCheck?.state === "found" ? qrCheck.missing : []);
  const districtName = (() => {
    if (!preview?.districtCode) return null;
    const found = findSiteDistrict(districtsQuery.data ?? [], preview.districtCode);
    return found ? `${found.name} (${preview.districtCode})` : preview.districtCode;
  })();
  const missingText = (key: keyof typeof mapping) => (
    <span className="font-semibold text-danger-fg">{t("sites.test.missingField", { field: mapping[key] })}</span>
  );
  const kvRow = (label: string, value: ReactNode, key?: keyof typeof mapping) => (
    <div key={label} className="contents">
      <dt className={key && missing.has(key) ? "text-danger-fg" : "text-text-muted"}>{label}</dt>
      <dd className="m-0 min-w-0 font-semibold text-text [overflow-wrap:anywhere]">
        {key && missing.has(key) ? missingText(key) : value || "—"}
      </dd>
    </div>
  );

  const busy = update.isPending;

  const footer =
    mode === "create" ? (
      <>
        <Button variant="secondary" onClick={onBack} disabled={busy}>
          {t("sites.test.backToForm")}
        </Button>
        <Button onClick={() => void onSave()} loading={busy} loadingText={t("sites.form.saving")}>
          {outcome === "save-sync-off" ? t("sites.test.saveSyncOff") : t("sites.test.save")}
        </Button>
      </>
    ) : (
      <>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          {t("sites.test.close")}
        </Button>
        {outcome === "save-sync-off" ? (
          <Button variant="danger-soft" onClick={() => void onDisableInCheck()} loading={busy} loadingText={t("sites.form.saving")}>
            {t("sites.test.disableSync")}
          </Button>
        ) : null}
      </>
    );

  return (
    <Dialog
      open={open}
      onClose={() => (mode === "create" ? onBack?.() : onClose())}
      busy={busy}
      size="xl"
      icon={RefreshCw}
      title={t("sites.test.title", { name: site.name })}
      description={t("sites.test.sub")}
      footer={footer}
      initialFocus="panel"
    >
      <div className="flex flex-col gap-4">
        <ol className="m-0 flex list-none flex-col p-0">
          {/* 1. Kirish */}
          <StepRow testId="site-test-auth" state={auth.state} title={t("sites.test.step1")} hint={authHint}>
            {auth.state === "fail" ? (
              <div>
                <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={runAuth} className="max-md:min-h-11">
                  {t("retry")}
                </Button>
              </div>
            ) : null}
          </StepRow>

          {/* 2. QR */}
          <StepRow testId="site-test-qr" state={qrState} title={t("sites.test.step2")} hint={t("sites.test.qrHint")}>
            <form onSubmit={searchQr} className="flex flex-wrap items-end gap-2" noValidate>
              <Field label={t("sites.test.qrLabel")} hideLabel className="min-w-0 flex-[1_1_200px]">
                <TextInput
                  value={qr}
                  onValueChange={setQr}
                  placeholder={t("sites.test.qrPlaceholder")}
                  inputClassName="font-mono md:text-[13px]"
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
              <Button type="submit" variant="secondary" leftIcon={Search} loading={qrRunning} disabled={!qr.trim()}>
                {t("sites.test.qrSearch")}
              </Button>
            </form>
            {qrError ? <p className="text-[13px] font-semibold text-danger-fg">{qrError}</p> : null}
            {qrCheck?.state === "notFound" ? (
              <p className="text-[13px] font-semibold text-danger-fg">{t("sites.test.qrNotFound")}</p>
            ) : null}
            {preview ? (
              <>
                <dl className="m-0 grid grid-cols-[minmax(96px,35%)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
                  {kvRow(t("sites.test.kv.id"), preview.externalId, "id_field")}
                  {kvRow(t("sites.test.kv.customer"), preview.name)}
                  {kvRow(t("sites.test.kv.phone"), preview.phone ? formatPhone(preview.phone) : null, "phone_field")}
                  {kvRow(t("sites.test.kv.district"), districtName, "district_code_field")}
                  {kvRow(
                    t("sites.test.kv.amount"),
                    preview.amount === null ? null : formatMoneyLocalized(preview.amount, { language }),
                    "total_price_field",
                  )}
                  {kvRow(t("sites.test.kv.items"), preview.items.length ? itemsLine(preview.items) : null)}
                </dl>
                {missing.size > 0 ? <p className="text-[13px] text-text-muted">{t("sites.test.missingNote")}</p> : null}
                {qrCheck?.state === "found" && qrCheck.count > 1 ? (
                  <p className="text-[13px] text-text-muted">{t("sites.test.qrMany", { count: qrCheck.count })}</p>
                ) : null}
              </>
            ) : null}
          </StepRow>

          {/* 3. Status */}
          <StepRow
            testId="site-test-status"
            state={statusState}
            last
            title={t("sites.test.step3")}
            hint={hasStatusPath ? t("sites.test.statusHint", { value: waitingValue }) : t("sites.test.statusSkipped")}
          >
            {hasStatusPath ? (
              <>
                <div className="flex flex-wrap items-end gap-2">
                  <Field
                    label={t("sites.test.orderId")}
                    hint={orderId ? undefined : t("sites.test.statusNeedOrder")}
                    className="min-w-0 flex-[1_1_200px]"
                  >
                    <TextInput
                      value={orderId}
                      onValueChange={setOrderId}
                      inputClassName="font-mono md:text-[13px]"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </Field>
                  <Button
                    variant="secondary"
                    leftIcon={Send}
                    onClick={sendStatus}
                    loading={statusTest.isPending}
                    disabled={!orderId.trim()}
                    className="md:mb-[22px]"
                  >
                    {t("sites.test.statusTry")}
                  </Button>
                </div>
                {statusResult?.request ? (
                  <CodeBlock aria-label={t("sites.test.requestAria")}>
                    {`${statusResult.request.method} ${statusResult.request.endpoint}${
                      statusResult.request.body && typeof statusResult.request.body === "object"
                        ? `\n${inlineJson(statusResult.request.body as Record<string, unknown>)}`
                        : ""
                    }`}
                  </CodeBlock>
                ) : null}
                {statusResult ? (
                  statusResult.ok ? (
                    <p className="text-[13px] font-semibold text-success-fg">{t("sites.test.statusOk")}</p>
                  ) : (
                    <p className="text-[13px] font-semibold text-danger-fg [overflow-wrap:anywhere]">
                      {statusResult.error ? `${t("sites.test.statusFail")}: ${statusResult.error}` : t("sites.test.statusFail")}
                    </p>
                  )
                ) : null}
                {statusError ? <p className="text-[13px] font-semibold text-danger-fg [overflow-wrap:anywhere]">{statusError}</p> : null}
              </>
            ) : null}
          </StepRow>
        </ol>

        {statusState === "fail" && syncEnabled ? (
          <InlineAlert
            tone="warning"
            title={t("sites.test.failTitle")}
            actionPlacement="below"
            action={
              <Button variant="secondary" size="sm" leftIcon={Copy} onClick={copyStatusDoc} className="max-md:min-h-11">
                {t("sites.test.copyDoc")}
              </Button>
            }
          >
            {mode === "create" ? t("sites.test.failText") : t("sites.test.failTextCheck")}
          </InlineAlert>
        ) : null}
      </div>
    </Dialog>
  );
};

export default SiteTestDialog;
