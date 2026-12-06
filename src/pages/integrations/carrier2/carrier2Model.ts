import type {
  CreateDispatchCarrierPayload,
  DispatchConfig,
  DispatchIntegration,
  DispatchPayer,
  DispatchTemplate,
  InboundStatusMapping,
  UpdateDispatchCarrierPayload,
} from "../../../entities/integrations/dispatch";
import { isCompleteUzbekistanPhone } from "../../../shared/lib/phone";

/**
 * 2-XIL YETKAZUVCHI FORMASI — sof mantiq (maket `*-integrations-carrier2-new`, ega tasdiqlagan 2026-12-03).
 *
 * Shablonga qarab faqat kerakli maydonlar:
 *  - LDG (FCargo) — API manzili shablondan (`LDG_API_URL`), tenant domeni, kalit, jo'natuvchi (viloyat va tuman SOATO
 *    majburiy — LDG yorliq uchun so'raydi), posilka sukutlari, kim to'laydi, sinov rejimi (sinov serveri manzili);
 *  - Elchi standarti — kompaniya API manzili, kalit, jo'natuvchi (ism va telefon), posilka, sinov rejimi (`test: true`);
 *  - «Boshqa API» — bu formada emas: eski kengaytirilgan usta (`/integrations/new/carrier`).
 *
 * Status lug'ati — ega qarori «Jadvalda qo'lda + tayyor shablon»: shablon sukutlari jadvalda (backend
 * `defaultInboundStatusMapping` bilan AYNI), operator qatorni o'zgartiradi, qo'shadi yoki olib tashlaydi.
 */

export type FormTemplate = Exclude<DispatchTemplate, "custom">;

/** Backend `LDG_DEFAULT_API_URL` — LDG shablonida manzil yuborilmaydi (backend o'zi qo'yadi), faqat ko'rsatiladi. */
export const LDG_API_URL = "https://api.fcargo.uz/api/client/v1";

/** Bizdagi status — kiruvchi lug'at qiymati (`{ status, action }`, backend `defaultInboundStatusMapping`). */
export const STATUS_TARGETS = {
  on_the_road: { status: "on the road" },
  waiting: { status: "waiting", action: "receive" },
  sold: { status: "sold", action: "sell" },
  cancelled_sent: { status: "cancelled (sent)", action: "return_to_sender" },
  cancelled: { status: "cancelled", action: "cancel" },
} as const satisfies Record<string, { status: string; action?: string }>;

export type StatusTarget = keyof typeof STATUS_TARGETS;
export const STATUS_TARGET_KEYS = Object.keys(STATUS_TARGETS) as StatusTarget[];

/** Yakuniy — posilka kompaniyada tugaydi (sotildi yoki bekor). */
export const FINAL_TARGETS: ReadonlySet<StatusTarget> = new Set(["sold", "cancelled_sent", "cancelled"]);

/** Jadval qatori: ularning qiymati (bir nechtasi vergul bilan) → bizdagi status. `meaning` — shablon izohi kaliti. */
export type StatusRow = {
  id: string;
  codes: string;
  /** i18n kaliti (`carrier2.meaning.*`) — faqat shablon qatorlarida; operator qo'shgan qatorda `null`. */
  meaning: string | null;
  target: StatusTarget | null;
  /** Lug'atdagi noma'lum yozuv (bizning 5 ta tanlovga tushmaydi) — tahrirlanmasa o'zgarishsiz saqlanadi. */
  raw?: { status?: string; action?: string } | null;
};

type TemplateRow = { codes: string[]; meaning: string; target: StatusTarget };

/** Shablon sukutlari — backend `defaultInboundStatusMapping` (BeePost LDG lug'ati; Elchi standarti hujjati). */
export const TEMPLATE_STATUS_ROWS: Record<FormTemplate, readonly TemplateRow[]> = {
  ldg: [
    { codes: ["CREATED", "NEW"], meaning: "ldgCreated", target: "on_the_road" },
    { codes: ["RECEIVED"], meaning: "ldgReceived", target: "waiting" },
    { codes: ["IN_TRANSIT", "8"], meaning: "ldgInTransit", target: "waiting" },
    { codes: ["OUT_FOR_DELIVERY"], meaning: "outForDelivery", target: "waiting" },
    { codes: ["DELIVERED"], meaning: "delivered", target: "sold" },
    { codes: ["RETURNED"], meaning: "returned", target: "cancelled_sent" },
    { codes: ["CANCELLED"], meaning: "cancelled", target: "cancelled" },
  ],
  elchi_standard: [
    { codes: ["accepted"], meaning: "accepted", target: "waiting" },
    { codes: ["in_transit"], meaning: "inTransit", target: "waiting" },
    { codes: ["out_for_delivery"], meaning: "outForDelivery", target: "waiting" },
    { codes: ["delivered"], meaning: "delivered", target: "sold" },
    { codes: ["returned"], meaning: "returned", target: "cancelled_sent" },
    { codes: ["cancelled"], meaning: "cancelled", target: "cancelled" },
  ],
};

let rowSeq = 0;
export const newRowId = () => `row-${++rowSeq}`;

export const templateRows = (template: FormTemplate): StatusRow[] =>
  TEMPLATE_STATUS_ROWS[template].map((row) => ({
    id: newRowId(),
    codes: row.codes.join(", "),
    meaning: row.meaning,
    target: row.target,
  }));

export const emptyStatusRow = (): StatusRow => ({ id: newRowId(), codes: "", meaning: null, target: null });

export const splitCodes = (text: string): string[] =>
  text
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

/** Lug'at yozuvi → bizdagi status (5 tadan biri) yoki `null` (noma'lum). Avval status + amal, keyin faqat status. */
export const targetOf = (entry: { status?: unknown; action?: unknown } | null | undefined): StatusTarget | null => {
  const status = typeof entry?.status === "string" ? entry.status : "";
  const action = typeof entry?.action === "string" ? entry.action : undefined;
  const exact = STATUS_TARGET_KEYS.find((key) => {
    const target: { status: string; action?: string } = STATUS_TARGETS[key];
    return target.status === status && target.action === action;
  });
  return exact ?? STATUS_TARGET_KEYS.find((key) => STATUS_TARGETS[key].status === status) ?? null;
};

/**
 * Saqlangan lug'at → jadval qatorlari (detal sahifasidagi «Status lug'ati»). Shablon qatorlari tartibi va izohi
 * saqlanadi (faqat lug'atda bor qiymatlar); qolgan qiymatlar — har biri alohida qator, izohsiz.
 */
export const rowsFromMapping = (mapping: InboundStatusMapping | null | undefined, template: DispatchTemplate): StatusRow[] => {
  const remaining = new Map(Object.entries(mapping ?? {}));
  const byUpper = new Map([...remaining.keys()].map((code) => [code.toUpperCase(), code]));
  const rows: StatusRow[] = [];
  const defs = template === "ldg" || template === "elchi_standard" ? TEMPLATE_STATUS_ROWS[template] : [];
  for (const def of defs) {
    const groups = new Map<string, { codes: string[]; target: StatusTarget | null; raw: StatusRow["raw"] }>();
    for (const code of def.codes) {
      const actual = byUpper.get(code.toUpperCase());
      if (!actual || !remaining.has(actual)) continue;
      const entry = remaining.get(actual) ?? null;
      const target = targetOf(entry);
      const groupKey = target ?? `raw:${JSON.stringify(entry)}`;
      const group = groups.get(groupKey) ?? { codes: [], target, raw: target ? null : entry };
      group.codes.push(actual);
      groups.set(groupKey, group);
      remaining.delete(actual);
    }
    for (const group of groups.values()) {
      rows.push({ id: newRowId(), codes: group.codes.join(", "), meaning: def.meaning, target: group.target, raw: group.raw });
    }
  }
  for (const [code, entry] of remaining) {
    const target = targetOf(entry);
    rows.push({ id: newRowId(), codes: code, meaning: null, target, raw: target ? null : entry });
  }
  return rows;
};

export type StatusRowsCheck = {
  /** Qator xatosi: `codes` — qiymat yo'q, `target` — status tanlanmagan, `duplicate` — qiymat boshqa qatorda ham bor. */
  errors: Record<string, "codes" | "target" | "duplicate">;
  duplicates: string[];
  valid: boolean;
};

export const checkStatusRows = (rows: readonly StatusRow[]): StatusRowsCheck => {
  const errors: StatusRowsCheck["errors"] = {};
  const seen = new Map<string, string>();
  const duplicates = new Set<string>();
  for (const row of rows) {
    const codes = splitCodes(row.codes);
    if (!codes.length) errors[row.id] = "codes";
    else if (!row.target && !row.raw) errors[row.id] = "target";
    for (const code of codes) {
      // Backend qiymatni registrga qaramasdan solishtiradi (`DELIVERED` = `delivered`).
      const key = code.toUpperCase();
      const owner = seen.get(key);
      if (owner && owner !== row.id) {
        duplicates.add(code);
        errors[row.id] = errors[row.id] ?? "duplicate";
      } else seen.set(key, row.id);
    }
  }
  return { errors, duplicates: [...duplicates], valid: Object.keys(errors).length === 0 };
};

export const rowsToMapping = (rows: readonly StatusRow[]): InboundStatusMapping => {
  const out: InboundStatusMapping = {};
  for (const row of rows) {
    const value = row.target ? { ...STATUS_TARGETS[row.target] } : row.raw ? { ...row.raw } : null;
    if (!value) continue;
    for (const code of splitCodes(row.codes)) out[code] = value;
  }
  return out;
};

/* ─────────────────────────────── Forma ─────────────────────────────── */

export type CourierMode = "new" | "existing";

export type Carrier2FormState = {
  template: FormTemplate;
  name: string;
  apiUrl: string;
  tenantDomain: string;
  apiKey: string;
  sandbox: boolean;
  sandboxUrl: string;
  senderName: string;
  senderPhone: string;
  senderRegionSoato: string;
  senderDistrictSoato: string;
  senderAddress: string;
  weightKg: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  payer: DispatchPayer;
  courierMode: CourierMode;
  courierName: string;
  courierPhone: string;
  tariffHome: string;
  tariffCenter: string;
  courierId: string | null;
  statusRows: StatusRow[];
};

export const emptyCarrier2Form = (template: FormTemplate = "ldg"): Carrier2FormState => ({
  template,
  name: "",
  apiUrl: "",
  tenantDomain: "",
  apiKey: "",
  sandbox: false,
  sandboxUrl: "",
  senderName: "",
  senderPhone: "",
  senderRegionSoato: "",
  senderDistrictSoato: "",
  senderAddress: "",
  // Backend `DEFAULT_PACKAGE` (BeePost LDG sozlamasi): 1 kg, 30×20×10.
  weightKg: "1",
  lengthCm: "30",
  widthCm: "20",
  heightCm: "10",
  payer: "sender",
  courierMode: "new",
  courierName: "",
  courierPhone: "",
  tariffHome: "",
  tariffCenter: "",
  courierId: null,
  statusRows: templateRows(template),
});

/**
 * Shablon almashsa: status lug'ati yangi shablon sukutiga qaytadi (LDG qiymatlari Elchi standartida ma'nosiz),
 * kiritilgan nom, kalit, jo'natuvchi, posilka va kuryer saqlanadi.
 */
export const switchTemplate = (state: Carrier2FormState, template: FormTemplate): Carrier2FormState =>
  state.template === template ? state : { ...state, template, statusRows: templateRows(template) };

/** Kompaniya haqi chegarasi (backend `CARRIER_TARIFF_MAX`). */
const TARIFF_MAX = 100_000_000;

export const tariffValue = (raw: string): number | null => {
  if (!raw.trim()) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= TARIFF_MAX ? value : null;
};

const positive = (raw: string, max: number): number | null => {
  const value = Number(raw.replace(",", "."));
  return raw.trim() && Number.isFinite(value) && value > 0 && value <= max ? value : null;
};

const isHttpUrl = (raw: string) => {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

export type Carrier2Field =
  | "name"
  | "apiUrl"
  | "tenantDomain"
  | "apiKey"
  | "sandboxUrl"
  | "senderName"
  | "senderPhone"
  | "senderRegion"
  | "senderDistrict"
  | "weightKg"
  | "lengthCm"
  | "widthCm"
  | "heightCm"
  | "courierPhone"
  | "tariffHome"
  | "tariffCenter"
  | "courierId"
  | "statusRows";

/** Xato — i18n kaliti (`carrier2.err.*`). */
export type Carrier2Errors = Partial<Record<Carrier2Field, string>>;

/**
 * `mode = "edit"` («Sozlamalar» tabi): API kalit majburiy emas (bo'sh — o'zgarmaydi), kuryer va status lug'ati bu
 * formada yo'q (kuryer o'zgarmaydi, lug'at — o'z tabida).
 */
export const validateCarrier2 = (state: Carrier2FormState, mode: "create" | "edit" = "create"): Carrier2Errors => {
  const errors: Carrier2Errors = {};
  const ldg = state.template === "ldg";
  const edit = mode === "edit";
  if (!state.name.trim()) errors.name = "required";
  if (!ldg) {
    if (!state.apiUrl.trim()) errors.apiUrl = "required";
    else if (!isHttpUrl(state.apiUrl)) errors.apiUrl = "url";
  }
  if (ldg && !state.tenantDomain.trim()) errors.tenantDomain = "required";
  if (!edit && !state.apiKey.trim()) errors.apiKey = "required";
  if (state.sandbox) {
    // LDG: sinov serveri manzilisiz sinov rejimi hech narsani o'zgartirmaydi (backend `baseUrlFor`).
    if (ldg && !state.sandboxUrl.trim()) errors.sandboxUrl = "required";
    else if (state.sandboxUrl.trim() && !isHttpUrl(state.sandboxUrl)) errors.sandboxUrl = "url";
  }
  if (!state.senderName.trim()) errors.senderName = "required";
  if (!state.senderPhone.trim() || !isCompleteUzbekistanPhone(state.senderPhone)) errors.senderPhone = "phone";
  if (ldg && !/^\d{4}$/.test(state.senderRegionSoato)) errors.senderRegion = "required";
  if (ldg && !/^\d{7}$/.test(state.senderDistrictSoato)) errors.senderDistrict = "required";
  if (positive(state.weightKg, 1000) === null) errors.weightKg = "positive";
  if (positive(state.lengthCm, 1000) === null) errors.lengthCm = "positive";
  if (positive(state.widthCm, 1000) === null) errors.widthCm = "positive";
  if (positive(state.heightCm, 1000) === null) errors.heightCm = "positive";
  if (edit) return errors;
  if (state.courierMode === "new") {
    if (!isCompleteUzbekistanPhone(state.courierPhone)) errors.courierPhone = "phone";
    if (tariffValue(state.tariffHome) === null) errors.tariffHome = state.tariffHome.trim() ? "tariff" : "required";
    if (tariffValue(state.tariffCenter) === null) errors.tariffCenter = state.tariffCenter.trim() ? "tariff" : "required";
  } else if (!state.courierId) {
    errors.courierId = "courier";
  }
  if (!state.statusRows.length) errors.statusRows = "rowsEmpty";
  else if (!checkStatusRows(state.statusRows).valid) errors.statusRows = "rows";
  return errors;
};

export const buildDispatchConfig = (state: Carrier2FormState): DispatchConfig => {
  const ldg = state.template === "ldg";
  const sandboxUrl = state.sandboxUrl.trim();
  return {
    template: state.template,
    ...(ldg ? { tenant_domain: state.tenantDomain.trim() } : {}),
    sandbox: state.sandbox,
    ...(state.sandbox && sandboxUrl ? { sandbox_api_url: sandboxUrl } : {}),
    sender: {
      name: state.senderName.trim(),
      phone: state.senderPhone,
      ...(state.senderRegionSoato ? { region_soato: state.senderRegionSoato } : {}),
      ...(state.senderDistrictSoato ? { district_soato: state.senderDistrictSoato } : {}),
      ...(state.senderAddress.trim() ? { address: state.senderAddress.trim() } : {}),
    },
    package_defaults: {
      weight_kg: positive(state.weightKg, 1000) ?? 1,
      length_cm: positive(state.lengthCm, 1000) ?? 30,
      width_cm: positive(state.widthCm, 1000) ?? 20,
      height_cm: positive(state.heightCm, 1000) ?? 10,
      seats: 1,
    },
    payer_type: state.payer,
    auto_dispatch: true,
    auto_retry: true,
  };
};

export const buildCreatePayload = (state: Carrier2FormState): CreateDispatchCarrierPayload => {
  const name = state.name.trim();
  return {
    name,
    role: "carrier",
    category: "cargo",
    type: "api",
    // LDG — manzil shablondan (backend `LDG_DEFAULT_API_URL`); Elchi standarti — kompaniya API manzili.
    ...(state.template === "ldg" ? {} : { base_url: state.apiUrl.trim() }),
    api_key: state.apiKey.trim(),
    dispatch_config: buildDispatchConfig(state),
    inbound_status_mapping: rowsToMapping(state.statusRows),
    ...(state.courierMode === "new"
      ? {
          courier: {
            ...(state.courierName.trim() ? { name: state.courierName.trim() } : {}),
            phone: state.courierPhone,
            tariff_home: tariffValue(state.tariffHome) ?? 0,
            tariff_center: tariffValue(state.tariffCenter) ?? 0,
          },
        }
      : { courier_user_id: state.courierId ?? undefined }),
  };
};

/* ─────────────────────────── Sinov posilkasi ─────────────────────────── */

/**
 * Sinov posilkasiga tayyorlik (backend `testDispatchParcel`): faqat sinov rejimida va sinov serveri manzili bilan —
 * asosiy API'ga sinov posilkasi ketmaydi. Tayyor bo'lmasa tugma o'chiq va izoh (`carrier2.test.off.*`).
 */
export type DispatchTestBlock = "sandboxOff" | "sandboxUrl";

export const dispatchTestBlock = (state: Pick<Carrier2FormState, "sandbox" | "sandboxUrl">): DispatchTestBlock | null =>
  !state.sandbox ? "sandboxOff" : !state.sandboxUrl.trim() ? "sandboxUrl" : null;

/** Sinov uchun kerakli maydonlar — «Sinov posilkasi» bosilganda faqat shularning xatosi ko'rsatiladi. */
export const TEST_FIELDS: readonly Carrier2Field[] = ["name", "apiUrl", "tenantDomain", "apiKey", "sandboxUrl", "senderName", "senderPhone", "senderRegion", "senderDistrict"];

export const testErrors = (state: Carrier2FormState): Carrier2Errors => {
  const all = validateCarrier2(state);
  return Object.fromEntries(Object.entries(all).filter(([key]) => (TEST_FIELDS as readonly string[]).includes(key)));
};

/**
 * Yaratish formasidan sinov (`POST integrations/dispatch/test`) — yaratish tanasi, lekin kuryer va status lug'atisiz
 * (sinov ularni o'qimaydi, chala kuryer maydoni DTO tekshiruvida 400 berardi). Hech narsa saqlanmaydi.
 */
export const buildTestDraftPayload = (state: Carrier2FormState): CreateDispatchCarrierPayload => {
  const full = buildCreatePayload(state);
  return {
    name: full.name,
    role: full.role,
    category: full.category,
    type: full.type,
    ...(full.base_url !== undefined ? { base_url: full.base_url } : {}),
    api_key: full.api_key,
    dispatch_config: full.dispatch_config,
  };
};

/* ─────────────────────────── Tahrirlash («Sozlamalar») ─────────────────────────── */

const textOf = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
const numText = (value: unknown, fallback: number): string => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? String(n) : String(fallback);
};

/** Saqlangan ulanish → forma (API kalit hech qachon qaytmaydi — maydon bo'sh, bo'sh qolsa o'zgarmaydi). */
export const formFromDispatchIntegration = (row: DispatchIntegration): Carrier2FormState => {
  const template: FormTemplate = (row.dispatch_template ?? row.dispatch_config?.template) === "elchi_standard" ? "elchi_standard" : "ldg";
  const cfg = row.dispatch_config ?? {};
  const sender = cfg.sender ?? {};
  const pkg = cfg.package_defaults ?? {};
  return {
    ...emptyCarrier2Form(template),
    name: textOf(row.name),
    apiUrl: template === "ldg" ? "" : textOf(row.base_url ?? row.api_url),
    tenantDomain: textOf(cfg.tenant_domain),
    apiKey: "",
    sandbox: cfg.sandbox === true,
    sandboxUrl: textOf(cfg.sandbox_api_url),
    senderName: textOf(sender.name),
    senderPhone: textOf(sender.phone),
    senderRegionSoato: textOf(sender.region_soato),
    senderDistrictSoato: textOf(sender.district_soato),
    senderAddress: textOf(sender.address),
    weightKg: numText(pkg.weight_kg, 1),
    lengthCm: numText(pkg.length_cm, 30),
    widthCm: numText(pkg.width_cm, 20),
    heightCm: numText(pkg.height_cm, 10),
    payer: cfg.payer_type === "receiver" ? "receiver" : "sender",
    statusRows: [],
  };
};

/** Tahrirda solishtiriladigan maydonlar (kuryer va lug'at bu formada yo'q). */
const EDIT_KEYS = [
  "name", "apiUrl", "tenantDomain", "apiKey", "sandbox", "sandboxUrl", "senderName", "senderPhone", "senderRegionSoato",
  "senderDistrictSoato", "senderAddress", "weightKg", "lengthCm", "widthCm", "heightCm", "payer",
] as const satisfies ReadonlyArray<keyof Carrier2FormState>;

export const isSettingsDirty = (state: Carrier2FormState, initial: Carrier2FormState): boolean =>
  EDIT_KEYS.some((key) => (key === "apiKey" ? state.apiKey.trim() !== "" : state[key] !== initial[key]));

/**
 * «Sozlamalar» → `PATCH /integrations/:id`. Backend `dispatch_config` ni QISMLAB birlashtiradi: shablon, avtomatik
 * jo'natish / qayta urinish (Boshqaruv kartasi) bu yerdan yuborilmaydi. Sinov rejimi yoqiq va manzil bo'sh — `null`
 * (tozalanadi); o'chiq bo'lsa manzilga tegilmaydi (qayta yoqilganda qoladi). Manzil bo'sh — `''` (tozalanadi).
 * ⚠️ API kalit faqat yangisi kiritilganda yuboriladi: `api_key: ''` kalitni O'CHIRARDI.
 */
export const buildUpdatePayload = (state: Carrier2FormState): UpdateDispatchCarrierPayload => {
  const ldg = state.template === "ldg";
  const sandboxUrl = state.sandboxUrl.trim();
  const apiKey = state.apiKey.trim();
  return {
    name: state.name.trim(),
    ...(ldg ? {} : { base_url: state.apiUrl.trim() }),
    ...(apiKey ? { api_key: apiKey } : {}),
    dispatch_config: {
      ...(ldg ? { tenant_domain: state.tenantDomain.trim() } : {}),
      sandbox: state.sandbox,
      ...(state.sandbox ? { sandbox_api_url: sandboxUrl || null } : {}),
      sender: {
        name: state.senderName.trim(),
        phone: state.senderPhone,
        ...(state.senderRegionSoato ? { region_soato: state.senderRegionSoato } : {}),
        ...(state.senderDistrictSoato ? { district_soato: state.senderDistrictSoato } : {}),
        address: state.senderAddress.trim(),
      },
      package_defaults: {
        weight_kg: positive(state.weightKg, 1000) ?? 1,
        length_cm: positive(state.lengthCm, 1000) ?? 30,
        width_cm: positive(state.widthCm, 1000) ?? 20,
        height_cm: positive(state.heightCm, 1000) ?? 10,
      },
      payer_type: state.payer,
    },
  };
};
