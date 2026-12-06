// dizayn-v2: superadmin-integrations-carrier2-new, admin-integrations-carrier2-new
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Languages, LayoutGrid, Plus, RefreshCw, Send, Wallet } from "lucide-react";
import { useHqBranch } from "../../../entities/branch";
import { useCarrierAccounts } from "../../../entities/integrations/carriers";
import {
  useCreateDispatchCarrier,
  useDispatchCarrierLinks,
  useDispatchTest,
  type CreatedDispatchCarrier,
} from "../../../entities/integrations/dispatch";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { cx } from "../../../shared/lib/cx";
import { formatPhone } from "../../../shared/lib/formatPhone";
import {
  Badge,
  Button,
  Card,
  Field,
  PageHeader,
  Pressable,
  SegmentedControl,
  Select,
  TextInput,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { CardHeading } from "../sites/siteUi";
import { connectionPath } from "../connectionMeta";
import { useLeaveGuard } from "../carrier/carrierHooks";
import { courierEligibility } from "../carrier/carrierModel";
import { courierSubline } from "../carrier/carrierFormat";
import { CARRIERS_PATH } from "../carrier/carrierLinks";
import { useHqCourierCandidates } from "../carrier/useCarrierCouriers";
import {
  buildCreatePayload,
  buildTestDraftPayload,
  dispatchTestBlock,
  emptyCarrier2Form,
  emptyStatusRow,
  switchTemplate,
  testErrors,
  validateCarrier2,
  type Carrier2FormState,
  type FormTemplate,
} from "./carrier2Model";
import { ConnectionSection, Grid, SenderPackageSection } from "./Carrier2FormSections";
import { DispatchStatusTable } from "./DispatchStatusTable";
import { DispatchTestDialog, type DispatchTestState } from "./DispatchTestDialog";
import { WebhookSecretDialog, type WebhookSecretReveal } from "./WebhookSecretDialog";
import { CARRIER_PICK_PATH, LEGACY_CARRIER_WIZARD_PATH } from "./carrier2Links";

/**
 * 2-XIL YETKAZUVCHI YARATISH — `/integrations/carriers/new` (maket `*-integrations-carrier2-new`): «Yetkazuvchi
 * qo'shish» → «Biz ularga jo'natamiz».
 *
 * Kartalar: Ulash usuli (LDG · Elchi standarti · Boshqa API — eski kengaytirilgan usta) → Ulanish → Jo'natuvchi ·
 * Posilka → Ularning haqi va kuryer · Status manzili → Status lug'ati → pastki panel. Shablon tanlansa faqat kerakli
 * maydonlar qoladi (LDG: tenant, SOATO; Elchi standarti: kompaniya API manzili). «Yaratish» → `POST /integrations`
 * (kuryer shu so'rovda yaratiladi yoki mavjud HQ kuryeri bog'lanadi) → webhook maxfiy kaliti BIR MARTA ko'rsatiladi →
 * ulanish sahifasi.
 *
 * «Sinov posilkasi bilan tekshirish» (mk 6) — `POST integrations/dispatch/test` formaning o'zi bilan (hech narsa
 * saqlanmaydi, kuryer va lug'atsiz): faqat sinov rejimi yoqilib, sinov serveri manzili kiritilganda (aks holda tugma
 * o'chiq va izoh); natija — `DispatchTestDialog` (kuzatuv raqami, rad etish sababi yoki backend'ning 400 matni).
 * Maketdagi status manzili va maxfiy kalit yaratishdan OLDIN ko'rsatilgan — ular backendda yaratishda paydo bo'ladi,
 * shuning uchun kartada izoh, qiymatlar esa yaratilgandan keyin oynada.
 */

const Carrier2NewPage = () => {
  const { t } = useTranslation("integrations");
  const navigate = useNavigate();
  const create = useCreateDispatchCarrier();
  const [state, setState] = useState<Carrier2FormState>(() => emptyCarrier2Form("ldg"));
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [reveal, setReveal] = useState<WebhookSecretReveal | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const inFlight = useRef(false);
  useLeaveGuard(create.isPending);

  const set = <K extends keyof Carrier2FormState>(key: K, value: Carrier2FormState[K]) =>
    setState((s) => ({ ...s, [key]: value }));

  /** «Sinov posilkasi» bosildi — faqat sinovga kerakli maydonlar xatosi ko'rsatiladi (to'liq tekshiruv — «Yaratish»). */
  const [testTried, setTestTried] = useState(false);
  const [testState, setTestState] = useState<DispatchTestState | null>(null);
  const dispatchTest = useDispatchTest();

  const errors = useMemo(
    () => (submitted ? validateCarrier2(state) : testTried ? testErrors(state) : {}),
    [submitted, testTried, state],
  );
  const err = (key: keyof typeof errors) => (errors[key] ? t(`carrier2.err.${errors[key]}`) : undefined);
  const ldg = state.template === "ldg";
  const testBlock = dispatchTestBlock(state);

  const runTest = () => {
    if (testBlock || dispatchTest.isPending) return;
    setTestTried(true);
    if (Object.keys(testErrors(state)).length) return;
    setTestState({ kind: "pending" });
    dispatchTest.mutate(
      { draft: buildTestDraftPayload(state) },
      {
        onSuccess: (result) => setTestState({ kind: "done", result }),
        onError: (error) => setTestState({ kind: "error", message: getIntegrationErrorMessage(error) }),
        // API kalit mutatsiya holatida qolmasin.
        onSettled: () => dispatchTest.reset(),
      },
    );
  };

  /* ─── Kuryer: yangi yoki mavjud HQ kuryeri ─── */
  const hq = useHqBranch(true);
  const hqLabel = hq?.name || t("carrier.hqFallback");
  const [courierSearch, setCourierSearch] = useState("");
  const candidates = useHqCourierCandidates(hq?.id ?? null, hqLabel, courierSearch, state.courierMode === "existing");
  const accountsQuery = useCarrierAccounts({ silentError: true, enabled: state.courierMode === "existing" });
  const links = useDispatchCarrierLinks(state.courierMode === "existing");
  const courierOptions = useMemo<SelectOption[]>(
    () =>
      candidates.couriers.map((courier) => {
        const eligibility = courierEligibility(courier, accountsQuery.data ?? [], hq?.id ?? null);
        const boundTo = links.data?.get(courier.id);
        return {
          value: courier.id,
          label: [courier.name, courier.phone ? formatPhone(courier.phone) : ""].filter(Boolean).join(" · ") || courier.id,
          disabled: !eligibility.ok || Boolean(boundTo),
          description: boundTo
            ? t("carrier2.courier.boundIntegration", { name: boundTo.name })
            : !eligibility.ok
              ? t(eligibility.reason === "bound" ? "carrier2.courier.boundAccount" : eligibility.reason === "notHq" ? "carrier.create.reasonNotHq" : "carrier.create.reasonInactive", {
                  name: eligibility.reason === "bound" ? eligibility.account.name : "",
                })
              : courierSubline(courier),
        };
      }),
    [accountsQuery.data, candidates.couriers, hq?.id, links.data, t],
  );
  const autoCourierName = state.name.trim() ? t("carriers.create.autoCourierName", { name: state.name.trim() }) : "";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    setServerError(null);
    if (Object.keys(validateCarrier2(state)).length || inFlight.current) return;
    inFlight.current = true;
    create.mutate(buildCreatePayload(state), {
      onSuccess: (created: CreatedDispatchCarrier) => {
        const id = created?.id ? String(created.id) : null;
        setCreatedId(id);
        setReveal({
          variant: "created",
          name: created?.name || state.name.trim(),
          secret: created?.webhook_secret ?? null,
          url: created?.inbound_webhook_url ?? null,
        });
        // Sekret mutatsiya holatida qolmasin — endi u faqat oynada.
        create.reset();
      },
      onError: (error) => setServerError(getIntegrationErrorMessage(error) || t("carrier2.form.createFailed")),
      onSettled: () => {
        inFlight.current = false;
      },
    });
  };

  const hasErrors = submitted && Object.keys(errors).length > 0;

  const templateChoices: Array<{ value: FormTemplate | "custom"; tag?: ReactNode }> = [
    { value: "ldg", tag: <Badge tone="success">{t("carrier2.template.ready")}</Badge> },
    { value: "elchi_standard" },
    { value: "custom" },
  ];

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={CARRIER_PICK_PATH}
        backLabel={t("carrier2.form.back")}
        title={t("carrier2.form.title")}
        description={t("carrier2.form.desc")}
      />

      {serverError ? (
        <InlineAlert tone="danger" title={t("carrier2.form.createFailed")}>
          {serverError}
        </InlineAlert>
      ) : null}

      {/* ═══ Ulash usuli ═══ */}
      <Card title={<CardHeading icon={LayoutGrid}>{t("carrier2.template.title")}</CardHeading>} divided>
        <div role="group" aria-label={t("carrier2.template.title")} className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3">
          {templateChoices.map(({ value, tag }) => {
            const selected = value === state.template;
            return (
              <Pressable
                key={value}
                aria-pressed={value === "custom" ? undefined : selected}
                onClick={() => (value === "custom" ? navigate(LEGACY_CARRIER_WIZARD_PATH) : setState((s) => switchTemplate(s, value)))}
                className={cx(
                  "flex min-h-11 flex-col items-start gap-2 rounded-[14px] border p-4 text-left transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                  selected ? "border-action bg-action-soft" : "border-border bg-surface hover:border-action hover:bg-action-soft",
                )}
              >
                <span className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-text">
                  {t(`carrier2.template.${value}.title`)}
                  {tag}
                </span>
                <span className="text-[13px] leading-[18px] text-text-muted">{t(`carrier2.template.${value}.text`)}</span>
              </Pressable>
            );
          })}
        </div>
      </Card>

      {/* ═══ Ulanish ═══ */}
      <ConnectionSection state={state} setState={setState} errors={errors} />

      {/* ═══ Jo'natuvchi · Posilka ═══ */}
      <SenderPackageSection state={state} setState={setState} errors={errors} />

      {/* ═══ Ularning haqi va kuryer · Status manzili ═══ */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] gap-6 max-md:gap-4">
        <Card title={<CardHeading icon={Wallet}>{t("carrier2.courier.title")}</CardHeading>} divided bodyClassName="flex flex-col gap-4">
          <Field label={t("carrier2.courier.mode")} labelAs="span">
            <SegmentedControl
              ariaLabel={t("carrier2.courier.mode")}
              value={state.courierMode}
              onValueChange={(value) => set("courierMode", value)}
              options={[
                { value: "new", label: t("carriers.create.modeNew") },
                { value: "existing", label: t("carriers.create.modeExisting") },
              ]}
            />
          </Field>
          {state.courierMode === "new" ? (
            <>
              <Grid min={180}>
                <Field label={t("carriers.create.courierName")} hint={t("carriers.create.courierNameHint")}>
                  <TextInput value={state.courierName} onValueChange={(v) => set("courierName", v)} placeholder={autoCourierName || undefined} maxLength={100} autoComplete="off" />
                </Field>
                <Field label={t("carriers.create.phone")} required error={err("courierPhone")}>
                  <TextInput mode="phone" value={state.courierPhone} onValueChange={(v) => set("courierPhone", v)} />
                </Field>
              </Grid>
              <Grid min={180}>
                <Field label={t("carrier2.courier.tariffHome")} required error={err("tariffHome")}>
                  <TextInput mode="money" value={state.tariffHome} onValueChange={(v) => set("tariffHome", v)} />
                </Field>
                <Field label={t("carrier2.courier.tariffCenter")} required error={err("tariffCenter")}>
                  <TextInput mode="money" value={state.tariffCenter} onValueChange={(v) => set("tariffCenter", v)} />
                </Field>
              </Grid>
              <InlineAlert tone="info">
                {t("carrier2.courier.autoNote", { courier: state.courierName.trim() || autoCourierName || t("carrier2.courier.autoFallback"), hq: hqLabel })}
              </InlineAlert>
            </>
          ) : (
            <Field label={t("carrier2.courier.pick")} labelAs="span" required error={err("courierId")} hint={t("carrier2.courier.pickHint", { hq: hqLabel })}>
              <Select
                searchable
                filter={false}
                value={state.courierId}
                onChange={(value) => set("courierId", value)}
                onSearchChange={setCourierSearch}
                options={courierOptions}
                loading={candidates.isLoading}
                disabled={!hq?.id}
                placeholder={t("carrier.create.courierPlaceholder")}
                noOptionsText={candidates.isError ? t("carrier.create.courierLoadError") : undefined}
              />
            </Field>
          )}
        </Card>
        <Card
          title={<CardHeading icon={Send}>{t("carrier2.hook.title")}</CardHeading>}
          actions={<Badge tone="info">{t("carrier2.hook.ours")}</Badge>}
          divided
          bodyClassName="flex flex-col gap-3"
        >
          <p className="text-[13px] leading-[18px] text-text">{t("carrier2.hook.text")}</p>
          <p className="text-[13px] leading-[18px] text-text-muted">{t(ldg ? "carrier2.hook.whereLdg" : "carrier2.hook.whereStd")}</p>
        </Card>
      </div>

      {/* ═══ Status lug'ati ═══ */}
      <Card
        padding="none"
        title={<CardHeading icon={Languages}>{t("carrier2.status.title")}</CardHeading>}
        description={t(ldg ? "carrier2.status.subLdg" : "carrier2.status.subStd")}
        actions={
          <Button variant="secondary" size="sm" leftIcon={Plus} onClick={() => set("statusRows", [...state.statusRows, emptyStatusRow()])} className="max-md:min-h-11">
            {t("carrier2.status.add")}
          </Button>
        }
        divided
      >
        <DispatchStatusTable rows={state.statusRows} onChange={(rows) => set("statusRows", rows)} showErrors={submitted} />
        {err("statusRows") ? (
          <p role="alert" className="border-t border-border px-5 py-3 text-[13px] font-semibold text-danger-fg max-md:px-4">
            {err("statusRows")}
          </p>
        ) : null}
      </Card>

      {/* ═══ Pastki panel ═══ */}
      <Card as="div" padding="none" className="sticky bottom-4 z-10 shadow-xl max-md:bottom-[calc(var(--shell-bottomnav-h)+8px)]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 max-md:px-4">
          <span className="flex min-w-0 flex-[1_1_240px] flex-col gap-0.5">
            <span
              role={hasErrors ? "alert" : undefined}
              className={cx("text-[13px]", hasErrors ? "font-semibold text-danger-fg" : "text-text-muted")}
            >
              {hasErrors ? t("carrier2.form.invalid") : t("carrier2.form.footHint")}
            </span>
            {testBlock ? (
              <span id="carrier2-test-hint" className="text-xs text-text-muted">
                {t(`carrier2.test.off.${testBlock}`)}
              </span>
            ) : null}
          </span>
          <div className="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
            <Button variant="secondary" onClick={() => navigate(CARRIERS_PATH)} disabled={create.isPending}>
              {t("carrier2.form.cancel")}
            </Button>
            <Button
              variant="secondary"
              leftIcon={RefreshCw}
              onClick={runTest}
              disabled={Boolean(testBlock) || create.isPending}
              loading={dispatchTest.isPending}
              aria-describedby={testBlock ? "carrier2-test-hint" : undefined}
            >
              {t("carrier2.test.run")}
            </Button>
            <Button type="submit" loading={create.isPending} loadingText={t("carrier2.form.creating")}>
              {t("carrier2.form.submit")}
            </Button>
          </div>
        </div>
      </Card>

      <DispatchTestDialog
        state={testState}
        name={state.name.trim() || t(`carrier2.templateLabel.${state.template}`)}
        onClose={() => setTestState(null)}
        onRetry={runTest}
      />

      <WebhookSecretDialog
        reveal={reveal}
        onClose={() => {
          setReveal(null);
          navigate(createdId ? connectionPath(`integration:${createdId}`) : CARRIERS_PATH, { replace: true });
        }}
      />
    </form>
  );
};

export default Carrier2NewPage;
