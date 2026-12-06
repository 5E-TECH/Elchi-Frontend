// dizayn-v2: superadmin-integrations-carrier2-new, admin-integrations-carrier2-new
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, Languages, LayoutGrid, Link2, Plus, Send, User, Wallet } from "lucide-react";
import { useHqBranch } from "../../../entities/branch";
import { useCarrierAccounts } from "../../../entities/integrations/carriers";
import {
  useCreateDispatchCarrier,
  useDispatchCarrierLinks,
  type CreatedDispatchCarrier,
} from "../../../entities/integrations/dispatch";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import { useRegionOptions } from "../../../entities/region/api/regionOptions";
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
import { InlineAlert, SecretInput, Switch } from "../ui";
import { CardHeading } from "../sites/siteUi";
import { connectionPath } from "../connectionMeta";
import { useLeaveGuard } from "../carrier/carrierHooks";
import { courierEligibility } from "../carrier/carrierModel";
import { courierSubline } from "../carrier/carrierFormat";
import { CARRIERS_PATH } from "../carrier/carrierLinks";
import { useHqCourierCandidates } from "../carrier/useCarrierCouriers";
import {
  LDG_API_URL,
  buildCreatePayload,
  emptyCarrier2Form,
  emptyStatusRow,
  switchTemplate,
  validateCarrier2,
  type Carrier2FormState,
  type FormTemplate,
} from "./carrier2Model";
import { DispatchStatusTable } from "./DispatchStatusTable";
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
 * Maketdagi «Sinov posilkasi bilan tekshirish» chizilmadi: yaratilmagan ulanish uchun backendda sinov yo'li yo'q.
 * Maketdagi status manzili va maxfiy kalit yaratishdan OLDIN ko'rsatilgan — ular backendda yaratishda paydo bo'ladi,
 * shuning uchun kartada izoh, qiymatlar esa yaratilgandan keyin oynada.
 */

type RegionWithSoato = { id: string; name: string; sato_code?: string | null; districts?: Array<{ id: string; name: string; sato_code?: string | null }> };

const Grid = ({ children, min = 200 }: { children: ReactNode; min?: 140 | 180 | 200 | 260 }) => (
  <div
    className={cx(
      "grid gap-4",
      min === 140 && "grid-cols-[repeat(auto-fit,minmax(min(140px,100%),1fr))]",
      min === 180 && "grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))]",
      min === 200 && "grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))]",
      min === 260 && "grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))]",
    )}
  >
    {children}
  </div>
);

const MONO = "font-mono md:text-[13px]";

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

  const errors = useMemo(() => (submitted ? validateCarrier2(state) : {}), [submitted, state]);
  const err = (key: keyof typeof errors) => (errors[key] ? t(`carrier2.err.${errors[key]}`) : undefined);
  const ldg = state.template === "ldg";

  /* ─── Jo'natuvchi: viloyat va tuman (SOATO) ─── */
  const regionsQuery = useRegionOptions({ silentError: true });
  const regions = (regionsQuery.data ?? []) as RegionWithSoato[];
  const regionOptions = useMemo<SelectOption[]>(
    () =>
      regions
        .filter((r) => r.sato_code)
        .map((r) => ({ value: String(r.sato_code), label: r.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [regions],
  );
  const districtOptions = useMemo<SelectOption[]>(() => {
    const region = regions.find((r) => String(r.sato_code ?? "") === state.senderRegionSoato);
    return (region?.districts ?? [])
      .filter((d) => d.sato_code)
      .map((d) => ({ value: String(d.sato_code), label: d.name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [regions, state.senderRegionSoato]);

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
      <Card title={<CardHeading icon={Link2}>{t("carrier2.conn.title")}</CardHeading>} divided bodyClassName="flex flex-col gap-4">
        <Grid min={260}>
          <Field label={t("carrier2.conn.name")} required error={err("name")}>
            <TextInput value={state.name} onValueChange={(v) => set("name", v)} placeholder={ldg ? "FCargo (LDG)" : undefined} maxLength={120} autoComplete="off" />
          </Field>
          {ldg ? (
            <Field label={t("carrier2.conn.apiUrl")} hint={t("carrier2.conn.apiUrlTemplate")} readOnly>
              <TextInput value={LDG_API_URL} readOnly inputClassName={MONO} />
            </Field>
          ) : (
            <Field label={t("carrier2.conn.apiUrl")} required hint={t("carrier2.conn.apiUrlHint")} error={err("apiUrl")}>
              <TextInput
                type="url"
                inputMode="url"
                value={state.apiUrl}
                onValueChange={(v) => set("apiUrl", v)}
                placeholder="https://api.kompaniya.uz"
                inputClassName={MONO}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
          )}
          {ldg ? (
            <Field label={t("carrier2.conn.tenant")} required hint={t("carrier2.conn.tenantHint")} error={err("tenantDomain")}>
              <TextInput
                value={state.tenantDomain}
                onValueChange={(v) => set("tenantDomain", v)}
                placeholder="elchi"
                inputClassName={MONO}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
          ) : null}
          <Field label={t("carrier2.conn.apiKey")} required hint={t("carrier2.conn.apiKeyHint")} error={err("apiKey")}>
            <SecretInput value={state.apiKey} onValueChange={(v) => set("apiKey", v)} />
          </Field>
        </Grid>
        <div className="flex flex-col gap-3">
          <Switch
            checked={state.sandbox}
            onChange={(next) => set("sandbox", next)}
            label={t("carrier2.conn.sandbox")}
            description={t(ldg ? "carrier2.conn.sandboxHintLdg" : "carrier2.conn.sandboxHintStd")}
          />
          {state.sandbox ? (
            <Field
              label={t("carrier2.conn.sandboxUrl")}
              required={ldg}
              hint={t(ldg ? "carrier2.conn.sandboxUrlHintLdg" : "carrier2.conn.sandboxUrlHintStd")}
              error={err("sandboxUrl")}
            >
              <TextInput
                type="url"
                inputMode="url"
                value={state.sandboxUrl}
                onValueChange={(v) => set("sandboxUrl", v)}
                placeholder="https://test-api.kompaniya.uz"
                inputClassName={MONO}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
          ) : null}
        </div>
      </Card>

      {/* ═══ Jo'natuvchi · Posilka ═══ */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] gap-6 max-md:gap-4">
        <Card
          title={<CardHeading icon={User}>{t("carrier2.sender.title")}</CardHeading>}
          description={t("carrier2.sender.sub")}
          divided
          bodyClassName="flex flex-col gap-4"
        >
          <Grid>
            <Field label={t("carrier2.sender.name")} required error={err("senderName")}>
              <TextInput value={state.senderName} onValueChange={(v) => set("senderName", v)} placeholder="Elchi Pochta" maxLength={120} />
            </Field>
            <Field label={t("carrier2.sender.phone")} required error={err("senderPhone")}>
              <TextInput mode="phone" value={state.senderPhone} onValueChange={(v) => set("senderPhone", v)} />
            </Field>
            <Field label={t("carrier2.sender.region")} labelAs="span" required={ldg} error={err("senderRegion")}>
              <Select
                searchable
                value={state.senderRegionSoato || null}
                onChange={(value) => setState((s) => ({ ...s, senderRegionSoato: value ?? "", senderDistrictSoato: "" }))}
                options={regionOptions}
                loading={regionsQuery.isPending}
                placeholder={t("carrier2.sender.regionPlaceholder")}
                aria-label={t("carrier2.sender.region")}
              />
            </Field>
            <Field label={t("carrier2.sender.district")} labelAs="span" required={ldg} error={err("senderDistrict")}>
              <Select
                searchable
                value={state.senderDistrictSoato || null}
                onChange={(value) => set("senderDistrictSoato", value ?? "")}
                options={districtOptions}
                disabled={!state.senderRegionSoato}
                placeholder={t("carrier2.sender.districtPlaceholder")}
                aria-label={t("carrier2.sender.district")}
              />
            </Field>
          </Grid>
          <Field label={t("carrier2.sender.address")}>
            <TextInput value={state.senderAddress} onValueChange={(v) => set("senderAddress", v)} placeholder={t("carrier2.sender.addressPlaceholder")} maxLength={300} />
          </Field>
        </Card>
        <Card
          title={<CardHeading icon={Box}>{t("carrier2.pkg.title")}</CardHeading>}
          description={t("carrier2.pkg.sub")}
          divided
          bodyClassName="flex flex-col gap-4"
        >
          <Grid min={140}>
            <Field label={t("carrier2.pkg.weight")} error={err("weightKg")}>
              <TextInput inputMode="decimal" value={state.weightKg} onValueChange={(v) => set("weightKg", v)} suffix={t("carrier2.pkg.kg")} />
            </Field>
            <Field label={t("carrier2.pkg.length")} error={err("lengthCm")}>
              <TextInput mode="number" value={state.lengthCm} onValueChange={(v) => set("lengthCm", v)} suffix={t("carrier2.pkg.cm")} />
            </Field>
            <Field label={t("carrier2.pkg.width")} error={err("widthCm")}>
              <TextInput mode="number" value={state.widthCm} onValueChange={(v) => set("widthCm", v)} suffix={t("carrier2.pkg.cm")} />
            </Field>
            <Field label={t("carrier2.pkg.height")} error={err("heightCm")}>
              <TextInput mode="number" value={state.heightCm} onValueChange={(v) => set("heightCm", v)} suffix={t("carrier2.pkg.cm")} />
            </Field>
          </Grid>
          <Field label={t("carrier2.pkg.payer")} labelAs="span">
            <SegmentedControl
              ariaLabel={t("carrier2.pkg.payer")}
              value={state.payer}
              onValueChange={(value) => set("payer", value)}
              options={[
                { value: "receiver", label: t("carrier2.pkg.payerReceiver") },
                { value: "sender", label: t("carrier2.pkg.payerSender") },
              ]}
              className="self-start max-md:self-stretch"
            />
          </Field>
        </Card>
      </div>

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
          <span
            role={hasErrors ? "alert" : undefined}
            className={cx("min-w-0 flex-[1_1_240px] text-[13px]", hasErrors ? "font-semibold text-danger-fg" : "text-text-muted")}
          >
            {hasErrors ? t("carrier2.form.invalid") : t("carrier2.form.footHint")}
          </span>
          <div className="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
            <Button variant="secondary" onClick={() => navigate(CARRIERS_PATH)} disabled={create.isPending}>
              {t("carrier2.form.cancel")}
            </Button>
            <Button type="submit" loading={create.isPending} loadingText={t("carrier2.form.creating")}>
              {t("carrier2.form.submit")}
            </Button>
          </div>
        </div>
      </Card>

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
