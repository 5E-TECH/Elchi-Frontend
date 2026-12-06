import type {
  CrmConfigView,
  CrmDealEvent,
  CrmDistrictItem,
  CrmField,
  CrmFieldKey,
  CrmFieldMap,
  CrmProvider,
  CrmResultAction,
} from "../../../entities/integrations/crm";
import type { CrmStep } from "./crmLinks";

/**
 * CRM ULASH USTASI — sof mantiq (maketlar `*-integrations-crm-1..4`, `*-integrations-crm-detail`; backend
 * `docs/public/CRM_GUIDE.md`).
 *
 * MUHIM OQIM: `:id/crm/*` yo'llari yozuvni talab qiladi — 1-qadamdan (kalit tekshirildi) keyin yozuv `is_active:false`
 * bilan yaratiladi, keyingi qadamlar PATCH, oxirida `is_active:true` + webhook. Usta yarim yo'lda yopilsa yozuv
 * ro'yxatda «Sozlash tugallanmagan» bo'lib turadi va shu qadamdan davom ettiriladi (`resumeStep`).
 */

/** 3-qadam jadvali: Elchi maydonlari (maketdagi oltitasi tepada, qolgani — ixtiyoriy). */
export const CRM_FIELD_ROWS: ReadonlyArray<{ key: CrmFieldKey; required: boolean }> = [
  { key: "customer_name", required: false },
  { key: "phone", required: true },
  { key: "address", required: true },
  { key: "district", required: true },
  { key: "total_price", required: true },
  { key: "items", required: false },
  { key: "extra_phone", required: false },
  { key: "region", required: false },
  { key: "comment", required: false },
];

export const REQUIRED_FIELDS: readonly CrmFieldKey[] = CRM_FIELD_ROWS.filter((row) => row.required).map((row) => row.key);

/** Saqlangan xarita ustun; bo'sh joylar — backend tavsiyasi (`suggested_field_map`). */
export const initialFieldMap = (saved: CrmFieldMap | undefined, suggested: CrmFieldMap | undefined): CrmFieldMap => {
  const out: CrmFieldMap = { ...(suggested ?? {}) };
  for (const [key, value] of Object.entries(saved ?? {})) if (value) out[key as CrmFieldKey] = value;
  return out;
};

export const missingRequiredFields = (map: CrmFieldMap): CrmFieldKey[] =>
  REQUIRED_FIELDS.filter((key) => !map[key]);

/** PATCH uchun: tanlanmagan maydon — `null` (backend xaritadan o'chiradi). */
export const fieldMapPatch = (map: CrmFieldMap): Partial<Record<CrmFieldKey, string | null>> => {
  const out: Partial<Record<CrmFieldKey, string | null>> = {};
  for (const { key } of CRM_FIELD_ROWS) out[key] = map[key] || null;
  return out;
};

/** CRM maydonlari guruhi (ro'yxatdagi sarlavha). */
export const fieldGroupKey = (field: CrmField) => field.entity;

/** Bitrix24'da voronka — `category_id` (yo'nalish), amoCRM'da — `pipeline_id`. */
export const pipelineOf = (cfg: Pick<CrmConfigView, "provider" | "pipeline_id" | "category_id"> | null | undefined) =>
  cfg ? (cfg.provider === "bitrix24" ? cfg.category_id : cfg.pipeline_id) : null;

export const pipelinePatch = (provider: CrmProvider, pipelineId: string, stageId: string) =>
  provider === "bitrix24"
    ? { category_id: pipelineId, create_stage_id: stageId }
    : { pipeline_id: pipelineId, create_stage_id: stageId };

/** Davom ettiriladigan qadam: voronka yo'q → 2, majburiy maydon yo'q → 3, aks holda → 4. */
export const resumeStep = (cfg: CrmConfigView | null | undefined): CrmStep => {
  if (!cfg) return 1;
  if (!pipelineOf(cfg) && cfg.provider === "amocrm") return 2;
  if (!cfg.create_stage_id) return 2;
  if (missingRequiredFields(cfg.field_map ?? {}).length) return 3;
  return 4;
};

/**
 * Ro'yxat qatori va CRM sahifasining holati:
 *  - `incomplete` — usta tugallanmagan (yozuv o'chiq, voronka / maydon / market yetishmaydi) → «Davom ettirish»;
 *  - `off` — sozlangan, lekin o'chirilgan;
 *  - `noWebhook` — ishlaydi, lekin CRM xabar yubormaydi (webhook o'rnatilmagan);
 *  - `ready` — tayyor.
 */
export type CrmRowState = "ready" | "noWebhook" | "incomplete" | "off";

export const crmRowState = (input: {
  is_active: boolean;
  market_id: string | null | undefined;
  crm_config: CrmConfigView | null | undefined;
}): CrmRowState => {
  const cfg = input.crm_config;
  const configured = Boolean(cfg?.ready && input.market_id && !missingRequiredFields(cfg.field_map ?? {}).length);
  if (!configured) return "incomplete";
  if (!input.is_active) return "off";
  return cfg?.webhook_installed ? "ready" : "noWebhook";
};

export const CRM_ROW_TONE: Record<CrmRowState, "success" | "warning" | "neutral" | "danger"> = {
  ready: "success",
  noWebhook: "warning",
  incomplete: "warning",
  off: "neutral",
};

/* ─────────────────────────── Natija bosqichlari ─────────────────────────── */

/** «O'zgartirmaslik» — Select'da bo'sh qiymat; PATCH'da `null`. */
export const NO_STAGE = "";

export type ResultStageState = Record<CrmResultAction, string>;

export const initialResultStages = (saved: CrmConfigView["result_stage_map"] | undefined): ResultStageState => ({
  sold: saved?.sold ?? NO_STAGE,
  canceled: saved?.canceled ?? NO_STAGE,
  rollback: saved?.rollback ?? NO_STAGE,
  waiting: saved?.waiting ?? NO_STAGE,
});

export const resultStagePatch = (state: ResultStageState): Record<CrmResultAction, string | null> => ({
  sold: state.sold || null,
  canceled: state.canceled || null,
  rollback: state.rollback || null,
  waiting: state.waiting || null,
});

/**
 * Hech narsa yuborilmaydigan natijalar: bosqich «o'zgartirmaslik» VA izoh o'chiq (backend `no_stage` — CRM'ga hech
 * narsa ketmaydi). UI shuni ogohlantiradi.
 */
export const silentResults = (state: ResultStageState, addNote: boolean): CrmResultAction[] =>
  addNote ? [] : (Object.keys(state) as CrmResultAction[]).filter((key) => !state[key]);

/* ─────────────────────────── Tuman mosligi ─────────────────────────── */

/**
 * Tuman qatori qarori:
 *  - `saved` / `exact` — tanlov oldindan qo'yilgan (aniq moslik backendda baribir ishlaydi — qayta saqlanmaydi);
 *  - `fuzzy` — FAQAT tavsiya: operator «Tavsiyani qabul qilish» bosmaguncha tanlov bo'sh va saqlanmaydi;
 *  - `null` — topilmadi, operator ro'yxatdan tanlaydi.
 */
export type DistrictChoice = { value: string; districtId: string | null };

export const initialDistrictChoices = (items: readonly CrmDistrictItem[]): Record<string, string | null> => {
  const out: Record<string, string | null> = {};
  for (const item of items) {
    out[item.value] = item.match === "saved" || item.match === "exact" ? item.district_id : null;
  }
  return out;
};

/**
 * `district_value_map` PATCH'i — faqat o'zgarganlar: yangi tanlangan yoki almashtirilgan tuman (id), olib tashlangan
 * saqlangan moslik (`null`). Aniq moslik tegilmagan bo'lsa yozilmaydi; tasdiqlanmagan taxminiy tavsiya — hech qachon.
 */
export const districtMapPatch = (
  items: readonly CrmDistrictItem[],
  choices: Record<string, string | null>,
): Record<string, string | null> => {
  const patch: Record<string, string | null> = {};
  for (const item of items) {
    if (!(item.value in choices)) continue;
    const chosen = choices[item.value];
    const savedId = item.match === "saved" ? item.district_id : null;
    const autoId = item.match === "exact" ? item.district_id : null;
    if (chosen === savedId) continue;
    if (!savedId && chosen === autoId) continue;
    if (!chosen) {
      if (savedId) patch[item.value] = null;
      continue;
    }
    patch[item.value] = chosen;
  }
  return patch;
};

/** Hali moslanmagan qiymatlar soni («Moslashtirish (2)»): tanlovsiz qatorlar. */
export const unresolvedCount = (items: readonly CrmDistrictItem[]) =>
  items.filter((item) => item.match !== "saved" && item.match !== "exact").length;

/* ─────────────────────────── Bitim hodisalari ─────────────────────────── */

/** Bitim qatoridagi amal: tuman moslash, qayta ishlash yoki yo'q (yaratilgan / e'tiborsiz). */
export type DealEventAction = "map" | "reprocess" | null;

export const dealEventAction = (event: Pick<CrmDealEvent, "status" | "reason">): DealEventAction => {
  if (event.status === "created" || event.status === "ignored") return null;
  // Tuman bo'sh (`district_missing`) — moslab bo'lmaydi: CRM'da to'ldiriladi, keyin «Qayta ishlash».
  if (event.reason === "district_unresolved") return "map";
  return "reprocess";
};
