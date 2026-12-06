import type { CrmProvider } from "../../../entities/integrations/crm";

/** «CRM» tabi (Integratsiyalar konsoli). */
export const CRM_TAB_PATH = "/integrations/connections?scope=crm";

/** «Boshqa CRM» — eski umumiy usta (JSON yo'llar, HMAC imzo; dasturchi uchun). */
export const LEGACY_CRM_WIZARD_PATH = "/integrations/new/crm";

export const CRM_PROVIDERS: readonly CrmProvider[] = ["amocrm", "bitrix24"];

export const isCrmProvider = (value: unknown): value is CrmProvider =>
  value === "amocrm" || value === "bitrix24";

/** Yangi CRM ulash ustasi (1-qadam, yozuvsiz). */
export const crmNewPath = (provider: CrmProvider) => `/integrations/crm/new?provider=${provider}`;

export type CrmStep = 1 | 2 | 3 | 4;

/** Usta qadami (yozuv bor — 1–4; davom ettirish va sozlamalarni qayta ochish). */
export const crmSetupPath = (id: string | number, step: CrmStep = 1) =>
  `/integrations/crm/${encodeURIComponent(String(id))}/setup?step=${step}`;

/** CRM sahifasi (maket `*-integrations-crm-detail`). */
export const crmPath = (id: string | number) => `/integrations/crm/${encodeURIComponent(String(id))}`;

/** amoCRM / Bitrix24 ulagichi bormi (`crm_config.provider`). Eski «Boshqa CRM» yozuvlari — ulanish sahifasida. */
export const isCrmConnector = (raw: unknown): boolean => {
  const cfg = (raw as { crm_config?: { provider?: unknown } | null } | null)?.crm_config;
  return isCrmProvider(cfg?.provider);
};
