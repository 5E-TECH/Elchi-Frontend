// dizayn-v2: superadmin-integrations-site-new, admin-integrations-site-new
import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Globe, Link2, RotateCcw, ScanLine, Send } from "lucide-react";
import type { Integration } from "../../../entities/integrations";
import { useMarkets } from "../../../entities/markets";
import { FULL_LIST_LIMIT } from "../../../shared/config/listLimits";
import { cx } from "../../../shared/lib/cx";
import {
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  Pressable,
  SegmentedControl,
  Select,
  TextInput,
  type DataTableColumn,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { InlineAlert, SecretInput, Switch } from "../ui";
import {
  DEFAULT_STATUS_VALUES,
  SITE_CREATED_AT_FIELD,
  SITE_EVENTS,
  SITE_FIELDS,
  SITE_METHODS,
  SITE_PRESETS,
  defaultFieldMapping,
  detectPreset,
  hasSavedSecret,
  previewEventOf,
  qrPreviewText,
  slugify,
  statusPreviewText,
  validateSiteForm,
  type SiteEvent,
  type SiteFieldKey,
  type SiteFormErrors,
  type SiteFormState,
  type SiteMethod,
  type SitePreset,
} from "./siteConfig";
import { CardHeading, CodeBlock, EventBadge } from "./siteUi";
import { DEFAULT_QR_SEARCH_ENDPOINT } from "../../new_orders/sites/model/siteOrder";

/**
 * SAYT FORMASI — yaratish (`/integrations/sites/new`) va tahrirlash (sayt sahifasi → «Sozlamalar»), maket
 * `*-integrations-site-new`. To'rt karta: «Asosiy», «Saytga ulanish», «QR bo'yicha buyurtma olish» (+ yopiq
 * «Maydon nomlari»), «Status yuborish» (shakl, maydonlar, «Status moslash» jadvali, «Saytga shunday ketadi»
 * namunasi); pastda yopishgan «Bekor qilish / Tekshirish va saqlash».
 *
 * Hamma qiymat Beepost hujjati standartlari bilan oldindan to'ldirilgan (`siteConfig.ts`) — hujjat bo'yicha
 * tayyorlangan saytda faqat yulduzchali kataklar to'ldiriladi. Sirlar (kalit, parol) serverdan qaytmaydi:
 * tahrirda bo'sh qoldirilsa o'zgarmaydi.
 */

type MarketSource = { id?: string | number; name?: string | null; username?: string | null };

const marketItems = (raw: unknown): MarketSource[] => {
  const data = (raw as { data?: MarketSource[] | { items?: MarketSource[] } } | undefined)?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  return [];
};

const MONO = "font-mono md:text-[13px]";

export type SiteFormProps = {
  mode: "create" | "edit";
  /** Tahrirda — saqlangan ulanish (forma boshlang'ich qiymati, saqlangan sirlar belgisi, joriy market). */
  integration?: Integration;
  /** Boshlang'ich holat (berilmasa — `integration` dan yoki standart). */
  initial: SiteFormState;
  pending: boolean;
  submitLabel: string;
  onSubmit: (state: SiteFormState) => void;
  onCancel: () => void;
};

export const SiteForm = ({ mode, integration, initial, pending, submitLabel, onSubmit, onCancel }: SiteFormProps) => {
  const { t } = useTranslation("integrations");
  const [state, setState] = useState<SiteFormState>(initial);
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [submitted, setSubmitted] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const fieldsPanelId = useId();

  const set = <K extends keyof SiteFormState>(key: K, value: SiteFormState[K]) => setState((s) => ({ ...s, [key]: value }));

  const errors: SiteFormErrors = useMemo(() => (submitted ? validateSiteForm(state, mode) : {}), [submitted, state, mode]);
  const err = (key: string) => (errors[key] ? t(`sites.form.err.${errors[key]}`) : undefined);

  /* ─── Market ─── */
  const { useGetMarkets } = useMarkets();
  const marketsQuery = useGetMarkets({ status: "active", limit: FULL_LIST_LIMIT });
  const marketOptions = useMemo<SelectOption[]>(() => {
    const options = marketItems(marketsQuery.data).map((m) => ({
      value: String(m.id ?? ""),
      label: String(m.name || m.username || `#${m.id}`),
    }));
    // Tahrirda joriy market nofaol bo'lsa ham ro'yxatda turadi — aks holda maydon bo'sh ko'rinardi.
    const current = integration?.market_id ? String(integration.market_id) : "";
    if (current && !options.some((o) => o.value === current)) {
      const name = integration?.market?.name?.trim();
      options.unshift({ value: current, label: name || `#${current}` });
    }
    return options;
  }, [marketsQuery.data, integration]);

  /* ─── Maydon nomlari ─── */
  const changedFields = SITE_FIELDS.filter((f) => (state.field_mapping[f.key] ?? "").trim() !== f.def).length;
  const qrStandard = changedFields === 0 && (state.qr_endpoint.trim() || DEFAULT_QR_SEARCH_ENDPOINT) === DEFAULT_QR_SEARCH_ENDPOINT;

  type FieldRow = { key: SiteFieldKey | typeof SITE_CREATED_AT_FIELD; required: boolean };
  const fieldRows: FieldRow[] = [
    ...SITE_FIELDS.map((f) => ({ key: f.key, required: Boolean(f.required) })),
    { key: SITE_CREATED_AT_FIELD, required: false },
  ];
  const setMapping = (key: SiteFieldKey, value: string) =>
    setState((s) => ({ ...s, field_mapping: { ...s.field_mapping, [key]: value } }));
  const mappingInput = (row: FieldRow) =>
    row.key === SITE_CREATED_AT_FIELD ? (
      <span className="flex flex-col gap-0.5">
        <span className="font-mono text-[13px] text-text">{SITE_CREATED_AT_FIELD}</span>
        <span className="text-xs text-text-muted">{t("sites.form.createdAtNote")}</span>
      </span>
    ) : (
      <TextInput
        value={state.field_mapping[row.key as SiteFieldKey]}
        onValueChange={(value) => setMapping(row.key as SiteFieldKey, value)}
        aria-label={t("sites.form.fieldAria", { field: t(`sites.form.field.${row.key}`) })}
        inputClassName={MONO}
        autoComplete="off"
        spellCheck={false}
      />
    );
  const requiredBadge = (row: FieldRow) =>
    row.required ? <Badge tone="danger">{t("sites.form.yes")}</Badge> : <span className="text-text-muted">—</span>;
  const fieldColumns: DataTableColumn<FieldRow>[] = [
    { id: "elchi", header: t("sites.form.colElchiField"), cell: (row) => t(`sites.form.field.${row.key}`) },
    { id: "site", header: t("sites.form.colSiteField"), className: "w-[220px]", cell: mappingInput },
    { id: "required", header: t("sites.form.colRequired"), className: "w-28", cell: requiredBadge },
  ];

  /* ─── Status yuborish ─── */
  const preset = detectPreset(state);
  const presetOptions = [
    { value: "courier" as const, label: "Courier API" },
    { value: "path" as const, label: t("sites.form.presetPath") },
    ...(preset === "custom" ? [{ value: "custom" as const, label: t("sites.form.presetCustom") }] : []),
  ];
  const applyPreset = (next: SitePreset | "custom") => {
    if (next === "custom") return;
    setState((s) => ({ ...s, ...SITE_PRESETS[next] }));
  };
  const previewEvent = previewEventOf(state.send);

  type MapRow = { event: SiteEvent };
  const mapRows: MapRow[] = SITE_EVENTS.map((event) => ({ event }));
  const valueInput = (event: SiteEvent) => (
    <Field
      label={t("sites.form.valueAria", { status: t(`sites.events.${event}`) })}
      hideLabel
      error={err(`status_${event}`)}
    >
      <TextInput
        value={state.status_values[event]}
        onValueChange={(value) => setState((s) => ({ ...s, status_values: { ...s.status_values, [event]: value } }))}
        placeholder={DEFAULT_STATUS_VALUES[event]}
        inputClassName={MONO}
        disabled={!state.send[event]}
        autoComplete="off"
        spellCheck={false}
      />
    </Field>
  );
  const sendSwitch = (event: SiteEvent) => (
    <Switch
      checked={state.send[event]}
      onChange={(next) => setState((s) => ({ ...s, send: { ...s.send, [event]: next } }))}
      aria-label={t("sites.form.sendAria", { status: t(`sites.events.${event}`) })}
      className="max-md:min-w-11 max-md:justify-center"
    />
  );
  const mapColumns: DataTableColumn<MapRow>[] = [
    { id: "status", header: t("sites.form.colOurStatus"), className: "w-40", cell: ({ event }) => <EventBadge event={event} /> },
    {
      id: "when",
      header: t("sites.form.colWhen"),
      cell: ({ event }) => <span className="text-[13px] leading-[18px] text-text-muted">{t(`sites.eventWhen.${event}`)}</span>,
    },
    { id: "value", header: t("sites.form.colSiteValue"), className: "w-[200px]", cell: ({ event }) => valueInput(event) },
    { id: "send", header: t("sites.form.colSend"), className: "w-28", cell: ({ event }) => sendSwitch(event) },
  ];
  const mapCard = ({ event }: MapRow) => (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col items-start gap-1">
          <EventBadge event={event} />
          <span className="text-[13px] leading-[18px] text-text-muted">{t(`sites.eventWhen.${event}`)}</span>
        </span>
        {sendSwitch(event)}
      </div>
      {valueInput(event)}
    </div>
  );

  /* ─── Yuborish ─── */
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const found = validateSiteForm(state, mode);
    if (Object.keys(found).length) {
      // Xato maydon «Maydon nomlari» ichida bo'lishi mumkin emas (ular majburiy emas), qolganlari ko'rinib turadi.
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>("[data-site-form] [aria-invalid='true']");
        first?.focus();
        first?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      });
      return;
    }
    if (pending) return;
    onSubmit(state);
  };

  const hasErrors = submitted && Object.keys(errors).length > 0;
  const savedKey = mode === "edit" && hasSavedSecret(integration, "api_key");
  const savedPassword = mode === "edit" && hasSavedSecret(integration, "password");

  return (
    <form data-site-form="" onSubmit={submit} noValidate className="flex flex-col gap-6 max-md:gap-4">
      {/* ═══ Asosiy ═══ */}
      <Card title={<CardHeading icon={Globe}>{t("sites.form.basics")}</CardHeading>} divided bodyClassName="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label={t("sites.form.name")} required hint={t("sites.form.nameHint")} error={err("name")}>
            <TextInput
              value={state.name}
              onValueChange={(value) =>
                setState((s) => ({ ...s, name: value, slug: mode === "create" && !slugTouched ? slugify(value) : s.slug }))
              }
              placeholder={t("sites.form.namePlaceholder")}
              autoComplete="off"
            />
          </Field>
          <Field
            label={t("sites.form.slug")}
            required={mode === "create"}
            readOnly={mode === "edit"}
            hint={mode === "edit" ? t("sites.form.slugLocked") : t("sites.form.slugHint")}
            error={err("slug")}
          >
            <TextInput
              value={state.slug}
              onValueChange={(value) => {
                setSlugTouched(true);
                set("slug", value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
              }}
              readOnly={mode === "edit"}
              inputClassName={MONO}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field label={t("sites.form.market")} required labelAs="span" hint={t("sites.form.marketHint")} error={err("market_id")}>
            <Select
              searchable
              options={marketOptions}
              value={state.market_id || null}
              onChange={(value) => set("market_id", value ?? "")}
              loading={marketsQuery.isLoading}
              placeholder={t("sites.form.marketPlaceholder")}
            />
          </Field>
          <div className="flex items-start md:pt-7">
            <Switch
              checked={state.is_active}
              onChange={(next) => set("is_active", next)}
              label={t("sites.form.active")}
              description={t("sites.form.activeHint")}
            />
          </div>
        </div>
      </Card>

      {/* ═══ Saytga ulanish ═══ */}
      <Card title={<CardHeading icon={Link2}>{t("sites.form.connection")}</CardHeading>} divided bodyClassName="flex flex-col gap-4">
        <Field label={t("sites.form.baseUrl")} required hint={t("sites.form.baseUrlHint")} error={err("base_url")}>
          <TextInput
            type="url"
            inputMode="url"
            value={state.base_url}
            onValueChange={(value) => set("base_url", value)}
            placeholder="https://api.sayt.uz"
            inputClassName={MONO}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label={t("sites.form.authType")} labelAs="span">
          <SegmentedControl
            ariaLabel={t("sites.form.authType")}
            options={[
              { value: "api_key", label: t("sites.form.authApiKey") },
              { value: "login", label: t("sites.form.authLogin") },
            ]}
            value={state.auth_type}
            onValueChange={(value) => set("auth_type", value)}
            className="self-start max-md:self-stretch"
          />
        </Field>
        {state.auth_type === "api_key" ? (
          <Field label={t("sites.form.apiKey")} hint={savedKey ? t("sites.form.apiKeySaved") : t("sites.form.apiKeyHint")}>
            <SecretInput value={state.api_key} onValueChange={(value) => set("api_key", value)} placeholder={savedKey ? "••••••••••••" : undefined} />
          </Field>
        ) : (
          <>
            <Field label={t("sites.form.authUrl")} required hint={t("sites.form.authUrlHint")} error={err("auth_url")}>
              <TextInput
                type="url"
                inputMode="url"
                value={state.auth_url}
                onValueChange={(value) => set("auth_url", value)}
                placeholder="https://api.sayt.uz/auth/token"
                inputClassName={MONO}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label={t("sites.form.username")} required error={err("username")}>
                <TextInput value={state.username} onValueChange={(value) => set("username", value)} autoComplete="off" spellCheck={false} />
              </Field>
              <Field
                label={t("sites.form.password")}
                required={mode === "create"}
                hint={savedPassword ? t("sites.form.passwordSaved") : undefined}
                error={err("password")}
              >
                <SecretInput value={state.password} onValueChange={(value) => set("password", value)} placeholder={savedPassword ? "••••••••••••" : undefined} />
              </Field>
            </div>
            <InlineAlert tone="info">{t("sites.form.loginNote")}</InlineAlert>
          </>
        )}
      </Card>

      {/* ═══ QR bo'yicha buyurtma olish ═══ */}
      <Card
        title={<CardHeading icon={ScanLine}>{t("sites.form.qr")}</CardHeading>}
        actions={qrStandard ? <Badge>{t("sites.form.standard")}</Badge> : undefined}
        divided
        bodyClassName="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Field label={t("sites.form.qrPath")} hint={t("sites.form.qrPathHint")} error={err("qr_endpoint")}>
            <TextInput
              value={state.qr_endpoint}
              onValueChange={(value) => set("qr_endpoint", value)}
              placeholder={DEFAULT_QR_SEARCH_ENDPOINT}
              inputClassName={MONO}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-text">{t("sites.form.request")}</span>
            <CodeBlock aria-label={t("sites.form.request")}>{qrPreviewText(state)}</CodeBlock>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-border">
          <Pressable
            aria-expanded={fieldsOpen}
            aria-controls={fieldsPanelId}
            onClick={() => setFieldsOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-row-hover max-md:min-h-11"
          >
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold text-text">{t("sites.form.fields")}</span>
              <span className="text-[13px] leading-[18px] text-text-muted">
                {changedFields === 0
                  ? t("sites.form.fieldsAllDefault", { count: SITE_FIELDS.length + 1 })
                  : t("sites.form.fieldsChanged", { count: SITE_FIELDS.length + 1, changed: changedFields })}
              </span>
            </span>
            <span className="inline-flex flex-none items-center gap-1 text-sm font-semibold text-action-fg">
              {fieldsOpen ? t("sites.form.fieldsHide") : t("sites.form.fieldsShow")}
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={cx("transition-transform duration-150 motion-reduce:transition-none", fieldsOpen && "rotate-180")}
              />
            </span>
          </Pressable>
          {fieldsOpen ? (
            <div id={fieldsPanelId} className="border-t border-border">
              <DataTable
                rows={fieldRows}
                columns={fieldColumns}
                getRowKey={(row) => row.key}
                label={t("sites.form.fields")}
                renderCard={(row) => (
                  <div className="flex flex-col gap-2 px-4 py-3">
                    <span className="flex items-start justify-between gap-2 text-sm text-text">
                      <span>{t(`sites.form.field.${row.key}`)}</span>
                      {row.required ? requiredBadge(row) : null}
                    </span>
                    {mappingInput(row)}
                  </div>
                )}
              />
              <div className="border-t border-border px-4 py-3">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={RotateCcw}
                  onClick={() => set("field_mapping", defaultFieldMapping())}
                  disabled={changedFields === 0}
                  className="max-md:min-h-11"
                >
                  {t("sites.form.fieldsReset")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      {/* ═══ Status yuborish ═══ */}
      <Card
        title={<CardHeading icon={Send}>{t("sites.form.sync")}</CardHeading>}
        description={t("sites.form.syncSub")}
        actions={
          <Switch
            checked={state.sync_enabled}
            onChange={(next) => set("sync_enabled", next)}
            label={state.sync_enabled ? t("sites.form.syncOn") : t("sites.form.syncOff")}
            aria-label={t("sites.form.syncToggle")}
          />
        }
        divided
        bodyClassName="flex flex-col gap-5"
      >
        {!state.sync_enabled ? (
          <InlineAlert tone="neutral">{t("sites.form.syncOffNote")}</InlineAlert>
        ) : (
          <>
            <Field
              label={t("sites.form.preset")}
              labelAs="span"
              hint={preset === "courier" ? t("sites.form.presetCourierHint") : preset === "path" ? t("sites.form.presetPathHint") : undefined}
            >
              <SegmentedControl
                ariaLabel={t("sites.form.preset")}
                options={presetOptions}
                value={preset}
                onValueChange={applyPreset}
                className="self-start max-md:self-stretch"
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1fr)]">
              <Field
                label={t("sites.form.statusPath")}
                required
                hint={t(state.include_order_id_in_body ? "sites.form.statusPathHintBody" : "sites.form.statusPathHintId")}
                error={err("update_endpoint")}
              >
                <TextInput
                  value={state.update_endpoint}
                  onValueChange={(value) => set("update_endpoint", value)}
                  placeholder={SITE_PRESETS.courier.update_endpoint}
                  inputClassName={MONO}
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
              <Field label={t("sites.form.method")} labelAs="span">
                <SegmentedControl
                  ariaLabel={t("sites.form.method")}
                  options={SITE_METHODS.map((m) => ({ value: m, label: m }))}
                  value={state.update_method}
                  onValueChange={(value: SiteMethod) => set("update_method", value)}
                  className="self-start max-md:self-stretch"
                />
              </Field>
              <Field label={t("sites.form.statusField")} required hint={t("sites.form.statusFieldHint")} error={err("status_field")}>
                <TextInput
                  value={state.status_field}
                  onValueChange={(value) => set("status_field", value)}
                  placeholder="status"
                  inputClassName={MONO}
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Switch
                checked={state.use_auth}
                onChange={(next) => set("use_auth", next)}
                label={t("sites.form.useAuth")}
                description={t("sites.form.useAuthHint")}
              />
              <div className="flex min-w-0 flex-col gap-3">
                <Switch
                  checked={state.include_order_id_in_body}
                  onChange={(next) => set("include_order_id_in_body", next)}
                  label={t("sites.form.idInBody")}
                  description={t("sites.form.idInBodyHint")}
                />
                {state.include_order_id_in_body ? (
                  <Field label={t("sites.form.idField")} required hint={t("sites.form.idFieldHint")} error={err("order_id_field")}>
                    <TextInput
                      value={state.order_id_field}
                      onValueChange={(value) => set("order_id_field", value)}
                      placeholder="order_id"
                      inputClassName={MONO}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </Field>
                ) : null}
              </div>
            </div>

            <section aria-labelledby="site-status-map" className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 id="site-status-map" className="text-sm font-semibold text-text">
                  {t("sites.form.mapping")}
                </h3>
                <p className="min-w-0 flex-[1_1_320px] text-[13px] leading-[18px] text-text-muted md:text-right">
                  {t("sites.form.mappingNote")}
                </p>
              </div>
              <div className="overflow-hidden rounded-xl border border-border">
                <DataTable
                  rows={mapRows}
                  columns={mapColumns}
                  getRowKey={(row) => row.event}
                  label={t("sites.form.mapping")}
                  renderCard={mapCard}
                />
              </div>
              <p className="text-[13px] text-text-muted">{t("sites.form.paidNote")}</p>
            </section>

            <PreviewField label={t("sites.form.preview", { status: t(`sites.events.${previewEvent}`) })} hint={t("sites.form.previewHint")}>
              <CodeBlock live>{statusPreviewText(state, previewEvent)}</CodeBlock>
            </PreviewField>
          </>
        )}
      </Card>

      {/* ═══ Pastki panel ═══ */}
      <Card as="div" padding="none" className="sticky bottom-4 z-10 shadow-xl max-md:bottom-2">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 max-md:px-4">
          <span role={hasErrors ? "alert" : undefined} className={cx("min-w-0 flex-[1_1_240px] text-[13px]", hasErrors ? "font-semibold text-danger-fg" : "text-text-muted")}>
            {hasErrors ? t("sites.form.invalidText") : mode === "create" ? t("sites.form.createFootHint") : t("sites.form.editFootHint")}
          </span>
          <div className="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
            <Button variant="secondary" onClick={onCancel} disabled={pending}>
              {t("sites.form.cancel")}
            </Button>
            <Button type="submit" loading={pending} loadingText={t("sites.form.saving")}>
              {submitLabel}
            </Button>
          </div>
        </div>
      </Card>
    </form>
  );
};

/** Namuna bloki — yorliq + kod + izoh (`Field` emas: ichida boshqaruv yo'q). */
const PreviewField = ({ label, hint, children }: { label: ReactNode; hint: ReactNode; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-1.5">
    <span className="text-[13px] font-semibold text-text">{label}</span>
    {children}
    <span className="text-[13px] leading-[18px] text-text-muted">{hint}</span>
  </div>
);

export default SiteForm;
