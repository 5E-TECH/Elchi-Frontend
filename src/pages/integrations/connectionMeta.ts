import type { ConnectionHealth } from "../../entities/integrations/metrics";
import type { Tone } from "../../shared/ui/primitives";
import { partnerKindOf, type Partner } from "../../entities/partners";
import type { Connection } from "./useConnections";

/**
 * Ro'yxat (`ConnectionsPage`) va bitta ulanish sahifasi (`ConnectionPage`) uchun umumiy: bo'lim (scope), manzil,
 * holat va rol yorliqlari, panel tablari.
 */

/**
 * Konsol tablari (Integratsiyalar qayta dizayni, ega tasdiqlagan maket 2026-12-03): «Umumiy» (`hub`, sukut) ·
 * «Saytlar» (`site`) · «Tashqi yetkazuvchilar» (`carrier` — Carrier API akkauntlari va yetkazuvchi roli integratsiyalari)
 * · «Biz yetkazamiz» (`delivery` — `kind = delivery_service` hamkorlar) · «Marketplace'lar» (`marketplace` —
 * `kind = marketplace` hamkorlar) · «CRM» (`crm`). «Hamkorlar» va «Tashqi tizimlar» tablari olib tashlandi.
 */
export type Scope = "hub" | "site" | "carrier" | "delivery" | "marketplace" | "crm";

export const SCOPES: readonly Scope[] = ["hub", "site", "carrier", "delivery", "marketplace", "crm"];

/**
 * ESKI `?scope=` QIYMATLARI (2026-12-03 gacha): `partner` («Hamkorlar») → «Biz yetkazamiz»; `external` («Tashqi
 * tizimlar» — CRM, yetkazuvchi, to'lov, ko'zgu aralash) → «Umumiy» (u yerda har tur kartasi va «Boshqa ulanishlar»).
 * `marketplace`, `carrier`, `site` — o'sha nom bilan qoldi.
 */
const LEGACY_SCOPES: Record<string, Scope> = { partner: "delivery", external: "hub" };

/** `?scope=` qiymati → tab; noma'lum yoki yo'q — «Umumiy». `legacy` — eski qiymat (URL almashtiriladi). */
export const parseScope = (raw: string | null): { scope: Scope; legacy: boolean } => {
  if (raw && raw in LEGACY_SCOPES) return { scope: LEGACY_SCOPES[raw], legacy: true };
  if (raw && (SCOPES as readonly string[]).includes(raw)) return { scope: raw as Scope, legacy: raw === "hub" };
  return { scope: "hub", legacy: Boolean(raw) };
};

export const matchScope = (c: Connection, scope: Scope): boolean => scopeOfConnection(c) === scope;

/**
 * Ulanish qaysi tabda turadi — «← …» shu tabga qaytaradi. Hamkor — turiga qarab («Biz yetkazamiz» /
 * «Marketplace'lar»); integratsiya — sayt, CRM, yetkazuvchi roli (`carrier` — «Tashqi yetkazuvchilar», 2-xil); qolgani
 * (to'lov, ko'zgu, eski marketplace / jadval manbalari) — «Umumiy» dagi «Boshqa ulanishlar» (`hub`).
 */
export const scopeOfConnection = (c: Connection): Scope => {
  if (c.kind === "partner") return partnerKindOf(c.raw as Partner) === "marketplace" ? "marketplace" : "delivery";
  if (c.category === "site") return "site";
  if (c.category === "crm") return "crm";
  if (c.role === "carrier") return "carrier";
  return "hub";
};

export const CONNECTIONS_PATH = "/integrations/connections";

export const scopePath = (scope: Scope): string =>
  scope === "hub" ? CONNECTIONS_PATH : `${CONNECTIONS_PATH}?scope=${scope}`;

/** `integration:3` → `/integrations/connections/integration-3`; `tab` — panel tabi (`?t=`). */
export const connectionPath = (uid: string, tab?: string | null): string =>
  `${CONNECTIONS_PATH}/${encodeURIComponent(uid.replace(":", "-"))}${tab ? `?t=${encodeURIComponent(tab)}` : ""}`;

/** Manzildagi `integration-3` → `integration:3`; noma'lum shakl — `null`. */
export const uidFromParam = (param: string | undefined): string | null => {
  const match = /^(partner|integration)-(.+)$/.exec(param ?? "");
  return match ? `${match[1]}:${match[2]}` : null;
};

/**
 * ESKI HAVOLA (2026-11-25 gacha tafsilot ro'yxat sahifasida edi): `?c=integration:3&t=log` → yangi manzil. Carrier
 * akkaunti (`c=carrier:9`) o'z konsolida qoladi — `null`.
 */
export const legacyConnectionPath = (params: URLSearchParams): string | null => {
  const uid = params.get("c") ?? "";
  return /^(partner|integration):.+$/.test(uid) ? connectionPath(uid, params.get("t")) : null;
};

export const HEALTH_TONE: Record<ConnectionHealth, Tone> = { ok: "success", attention: "warning", off: "neutral" };
export const HEALTH_KEY: Record<ConnectionHealth, string> = {
  ok: "healthOk",
  attention: "healthAttention",
  off: "healthOff",
};

/** Rol — birlik shaklida (maket: «Buyurtma manbasi», «Yetkazuvchi»). */
export const ROLE_ONE_KEY: Record<Connection["role"], string> = {
  carrier: "console.roleOneCarrier",
  source: "console.roleOneSource",
  payment: "console.roleOnePayment",
  mirror: "console.roleOneMirror",
};

/**
 * HAMKOR SAHIFASI TABLARI (maket `*-integrations-deliver-detail`, `*-market-detail`): Posilkalar · Marketlari
 * (marketplace'da «Sotuvchilar», birinchi) · Status lug'ati · Xabarlar · Hisob-kitob · Kirish va xavfsizlik.
 */
export const PARTNER_TABS = ["shipments", "markets", "dictionary", "log", "balance", "security"] as const;
export type PartnerTab = (typeof PARTNER_TABS)[number];

/** Eski panel tablari (`?t=`) — hamkor sahifasidagi yangi tabga. */
const PARTNER_LEGACY_TAB: Record<string, PartnerTab> = {
  overview: "shipments",
  settings: "security",
  control: "security",
  settlement: "balance",
};

export const partnerTabOf = (raw: string | null, marketplace: boolean): PartnerTab => {
  if (raw && (PARTNER_TABS as readonly string[]).includes(raw)) return raw as PartnerTab;
  if (raw && raw in PARTNER_LEGACY_TAB) return PARTNER_LEGACY_TAB[raw];
  return marketplace ? "markets" : "shipments";
};

/** Panel tablari — tartib maketdagidek. */
export const PANEL_TABS = [
  { key: "overview", labelKey: "tabOverview" },
  { key: "settings", labelKey: "tabSettings" },
  { key: "shipments", labelKey: "tabShipments" },
  { key: "log", labelKey: "tabEvents" },
  { key: "settlement", labelKey: "tabSettlement" },
  { key: "control", labelKey: "tabControl" },
  { key: "security", labelKey: "tabSecurity" },
] as const;

export type PanelKey = (typeof PANEL_TABS)[number]["key"];

/**
 * Shu ulanishda ma'nosi yo'q tablar. Buyurtma manbasiga (sayt) biz posilka topshirmaymiz va u bilan COD
 * hisob-kitobi yo'q — «Posilkalar» va «Hisob-kitob» doim bo'sh turardi.
 */
export const hiddenTabsOf = (c: Connection): ReadonlySet<PanelKey> => {
  const hidden = new Set<PanelKey>();
  if (c.role === "payment" || c.role === "mirror" || (c.role === "source" && c.kind === "integration")) {
    hidden.add("shipments");
    hidden.add("settlement");
  }
  return hidden;
};

/** Yakunlangan hodisalar ulushi (Σ yetkazildi / (Σ yetkazildi + Σ yetmadi)), yakunlangan yo'q — `null`. */
export const successOf = (delivered: number, failed: number): number | null =>
  delivered + failed > 0 ? (delivered / (delivered + failed)) * 100 : null;
