// dizayn-v2: superadmin-integrations-carrier2-new, admin-integrations-carrier2-new
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Link2, User } from "lucide-react";
import { useRegionOptions } from "../../../entities/region/api/regionOptions";
import { cx } from "../../../shared/lib/cx";
import { Card, Field, SegmentedControl, Select, TextInput, type SelectOption } from "../../../shared/ui/primitives";
import { SecretInput, Switch } from "../ui";
import { CardHeading } from "../sites/siteUi";
import { LDG_API_URL, type Carrier2Errors, type Carrier2FormState } from "./carrier2Model";

/**
 * 2-XIL YETKAZUVCHI FORMASINING UMUMIY KARTALARI (maket `*-integrations-carrier2-new`): «Ulanish», «Jo'natuvchi»,
 * «Posilka (sukut)». Yaratish formasi (`Carrier2NewPage`) va ulanish sahifasining «Sozlamalar» tabi
 * (`Carrier2SettingsForm`, tahrir rejimi) bir xil kartalardan foydalanadi.
 *
 * Tahrir rejimida (`mode="edit"`) API kalit majburiy emas: bo'sh qolsa kalit O'ZGARMAYDI (PATCH'ga umuman
 * yuborilmaydi — `api_key: ''` kalitni o'chirardi).
 */

type RegionWithSoato = {
  id: string;
  name: string;
  sato_code?: string | null;
  districts?: Array<{ id: string; name: string; sato_code?: string | null }>;
};

export const Grid = ({ children, min = 200 }: { children: ReactNode; min?: 140 | 180 | 200 | 260 }) => (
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

export const MONO = "font-mono md:text-[13px]";

export type Carrier2SectionProps = {
  state: Carrier2FormState;
  setState: (update: (state: Carrier2FormState) => Carrier2FormState) => void;
  errors: Carrier2Errors;
  mode?: "create" | "edit";
  /** Tahrirda: kalit saqlanganmi (`has_api_key`) — maydon izohi uchun. */
  hasSavedKey?: boolean;
};

const useErr = (errors: Carrier2Errors) => {
  const { t } = useTranslation("integrations");
  return (key: keyof Carrier2Errors) => (errors[key] ? t(`carrier2.err.${errors[key]}`) : undefined);
};

/** «Ulanish»: nom, API manzili (LDG — shablondan), tenant (LDG), API kalit, sinov rejimi va sinov serveri manzili. */
export const ConnectionSection = ({ state, setState, errors, mode = "create", hasSavedKey = false }: Carrier2SectionProps) => {
  const { t } = useTranslation("integrations");
  const err = useErr(errors);
  const ldg = state.template === "ldg";
  const set = <K extends keyof Carrier2FormState>(key: K, value: Carrier2FormState[K]) =>
    setState((s) => ({ ...s, [key]: value }));
  const edit = mode === "edit";

  return (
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
        <Field
          label={t("carrier2.conn.apiKey")}
          required={!edit}
          hint={edit ? t(hasSavedKey ? "carrier2.edit.keyKeep" : "carrier2.edit.keyMissing") : t("carrier2.conn.apiKeyHint")}
          error={err("apiKey")}
        >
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
  );
};

/** «Jo'natuvchi» (yorliqda yoziladi; LDG — viloyat va tuman SOATO majburiy) va «Posilka (sukut)» — yonma-yon. */
export const SenderPackageSection = ({ state, setState, errors }: Carrier2SectionProps) => {
  const { t } = useTranslation("integrations");
  const err = useErr(errors);
  const ldg = state.template === "ldg";
  const set = <K extends keyof Carrier2FormState>(key: K, value: Carrier2FormState[K]) =>
    setState((s) => ({ ...s, [key]: value }));

  const regionsQuery = useRegionOptions({ silentError: true });
  const regions = useMemo(() => (regionsQuery.data ?? []) as RegionWithSoato[], [regionsQuery.data]);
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

  return (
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
  );
};
