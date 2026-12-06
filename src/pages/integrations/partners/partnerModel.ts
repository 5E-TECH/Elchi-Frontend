import axios from "axios";
import {
  PARTNER_STATUS_VALUE_MAX,
  type LinkPartnerMarketDto,
  type PartnerStatusCatalogEntry,
} from "../../../entities/partners";

/**
 * HAMKOR «STATUS LUG'ATI» (maket `*-partner-status`, `*-market-status`): bizning status kodi → ularning qiymati.
 * Backend qoidasi (`libs/common/src/integration/partner-status-map.ts`): kalit — katalogdagi kod, qiymat trim, 1–64
 * belgi, qiymatlar TAKRORLANMAYDI (kiruvchi qiymatni bizning statusga aniq qaytarib bo'lmaydi); bo'sh qiymat —
 * «sozlanmagan» (bizning nom ketadi); hammasi bo'sh — `null` (lug'at o'chadi). Butun lug'at almashadi.
 */

export type PartnerDictValues = Record<string, string>;
export type PartnerDictError = "tooLong" | "duplicate";

export const partnerDictValues = (
  catalog: readonly PartnerStatusCatalogEntry[],
  saved: Record<string, string>,
): PartnerDictValues => Object.fromEntries(catalog.map((entry) => [entry.code, saved[entry.code] ?? ""]));

/** Xato: juda uzun yoki boshqa statusda ham ishlatilgan qiymat (ikkala qatorda ham belgilanadi). */
export const partnerDictErrors = (values: PartnerDictValues): Map<string, PartnerDictError> => {
  const errors = new Map<string, PartnerDictError>();
  const owners = new Map<string, string[]>();
  for (const [code, raw] of Object.entries(values)) {
    const value = raw.trim();
    if (!value) continue;
    if (value.length > PARTNER_STATUS_VALUE_MAX) errors.set(code, "tooLong");
    owners.set(value, [...(owners.get(value) ?? []), code]);
  }
  for (const codes of owners.values()) {
    if (codes.length > 1) for (const code of codes) if (!errors.has(code)) errors.set(code, "duplicate");
  }
  return errors;
};

/** Saqlanadigan lug'at — faqat to'ldirilgan qatorlar; hech biri yo'q — `null`. */
export const partnerDictPayload = (values: PartnerDictValues): Record<string, string> | null => {
  const out: Record<string, string> = {};
  for (const [code, raw] of Object.entries(values)) {
    const value = raw.trim();
    if (value) out[code] = value;
  }
  return Object.keys(out).length ? out : null;
};

export const partnerDictDirty = (values: PartnerDictValues, saved: Record<string, string>): boolean =>
  Object.entries(values).some(([code, value]) => value.trim() !== (saved[code] ?? "").trim());

/** «Yuboriladi» ustuni: ularning qiymati bo'lsa — u, aks holda bizning kod. */
export const sentValue = (code: string, value: string): string => value.trim() || code;

/* ─────────────── Sotuvchini marketga bog'lash ─────────────── */

export type MarketLinkMode = "create" | "link";

export type MarketLinkForm = {
  mode: MarketLinkMode;
  sellerId: string;
  marketId: string;
  name: string;
  phone: string;
  tariffHome: string;
  tariffCenter: string;
};

const amount = (raw: string): number | undefined => {
  if (!raw.trim()) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
};

/** Forma → `POST admin/partners/:id/markets` tanasi (rejimga xos maydonlar faqat o'z rejimida). */
export const buildLinkPayload = (form: MarketLinkForm): LinkPartnerMarketDto => {
  const external_seller_id = form.sellerId.trim();
  if (form.mode === "link") return { mode: "link", external_seller_id, elchi_market_id: form.marketId };
  const home = amount(form.tariffHome);
  const center = amount(form.tariffCenter);
  return {
    mode: "create",
    external_seller_id,
    name: form.name.trim(),
    phone: form.phone,
    ...(home !== undefined ? { tariff_home: home } : {}),
    ...(center !== undefined ? { tariff_center: center } : {}),
  };
};

/** 409 `code` (backend `PARTNER_MARKET_ERROR_CODES`) — o'z matni bilan; boshqasi `null`. */
export type MarketLinkConflict = "sellerTaken" | "marketTaken" | "sellerDetached";

export const marketLinkConflict = (error: unknown): MarketLinkConflict | null => {
  if (!axios.isAxiosError(error) || error.response?.status !== 409) return null;
  const data = error.response.data as { code?: unknown; data?: { code?: unknown } } | undefined;
  const code = data?.code ?? data?.data?.code;
  if (code === "PARTNER_SELLER_TAKEN") return "sellerTaken";
  if (code === "PARTNER_MARKET_TAKEN") return "marketTaken";
  if (code === "PARTNER_SELLER_DETACHED") return "sellerDetached";
  return null;
};
