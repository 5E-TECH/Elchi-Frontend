import { PUBLIC_API_URL } from "../../../shared/const";

/**
 * Carrier API'ning ommaviy manzili — API hostining o'zi (prod `api.elchipochta.uz`, test `test-api.elchipochta.uz`).
 * `/carrier/*` va Swagger (`/carrier-docs`) shu host ildizida (`docs/public/CARRIER_API.md` «Baza manzili»).
 * Kabinet API'ga bir domen orqali (`VITE_BASE_URL=/api/`) murojaat qilsa ham tashqi yetkazuvchiga kabinet domeni
 * emas, API hosti ko'rsatiladi (`PUBLIC_API_URL`, `.env.staging` → `VITE_PUBLIC_API_URL`). Maketdagi
 * `https://api.elchipochta.uz` — prod qiymati.
 */
export const carrierPublicBaseUrl = (): string => PUBLIC_API_URL;

export const carrierDocsUrl = (): string => `${carrierPublicBaseUrl()}/carrier-docs`;

/** «Tashqi yetkazuvchilar» tabi (Integratsiyalar konsoli). */
export const CARRIERS_PATH = "/integrations/connections?scope=carrier";

/** Akkaunt sahifasining tablari (`?t=`): Umumiy · Status lug'ati · So'rovlar · Posilkalar · Sozlamalar. */
export const CARRIER_TABS = ["overview", "dictionary", "requests", "parcels", "settings"] as const;
export type CarrierTab = (typeof CARRIER_TABS)[number];

/** `/integrations/carriers/3`, tab bilan: `/integrations/carriers/3?t=requests`. */
export const carrierAccountPath = (id: string | number, tab?: CarrierTab | null): string =>
  `/integrations/carriers/${encodeURIComponent(String(id))}${tab && tab !== "overview" ? `?t=${tab}` : ""}`;

/**
 * ESKI HAVOLA (2026-12-03 gacha akkaunt konsol tabining pastida edi): `?scope=carrier&c=carrier:9` → akkaunt sahifasi.
 * Boshqa shakl — `null`.
 */
export const legacyCarrierPath = (params: URLSearchParams): string | null => {
  const match = /^carrier:(\d+)$/.exec(params.get("c") ?? "");
  return match ? carrierAccountPath(match[1]) : null;
};
