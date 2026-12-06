import type { CarrierAccount, CarrierActivity } from "../../../entities/integrations/carriers";
import type { ConnectionMetrics } from "../../../entities/integrations/metrics";
import type { Partner } from "../../../entities/partners";
import { scopeOfConnection, type Scope } from "../connectionMeta";
import type { Connection } from "../useConnections";

/**
 * «UMUMIY» TABI (maket `*-integrations-hub`) — «Diqqat talab qiladi» ro'yxati va tur kartalaridagi sonlar. Sof
 * funksiyalar: so'rovlar sahifada, bu yerda faqat yig'ish (test shu yerni tekshiradi).
 *
 * Muammo manbalari (har biri backenddagi haqiqiy son):
 *  - sayt — 24 soatda saytga yetmagan statuslar (`GET integrations/metrics` → `failed`);
 *  - Carrier API akkaunti — `no_result_alert` (24 soatda QR/skan bor, natija yo'q; `GET admin/carriers/:id/activity`);
 *  - hamkor — butunlay yetmagan webhooklar (`GET admin/partners` → `webhooks.failed`).
 */

export type AttentionItem =
  | { kind: "site"; key: string; id: string; name: string; failed: number }
  | { kind: "carrier"; key: string; id: string; name: string; scans: number }
  | { kind: "partner"; key: string; uid: string; name: string; failed: number; scope: Scope };

export type HubInput = {
  connections: readonly Connection[];
  metrics: ReadonlyMap<string, ConnectionMetrics>;
  carriers: readonly CarrierAccount[];
  /** Akkaunt id → faollik (yuklanmagan yoki yiqilgan — yo'q). */
  activity: ReadonlyMap<string, CarrierActivity>;
};

/** QR bo'yicha olish + skan — «posilka olish» (24 soat). */
export const scansOf = (activity: CarrierActivity): number =>
  activity.kinds.qr.count_24h + activity.kinds.scan.count_24h;

export const hubAttention = ({ connections, metrics, carriers, activity }: HubInput): AttentionItem[] => {
  const sites: AttentionItem[] = connections
    .filter((c) => scopeOfConnection(c) === "site")
    .map((c) => ({ c, failed: metrics.get(c.uid)?.failed ?? 0 }))
    .filter(({ failed }) => failed > 0)
    .sort((a, b) => b.failed - a.failed)
    .map(({ c, failed }) => ({ kind: "site", key: c.uid, id: c.id, name: c.name, failed }));

  const carrierItems: AttentionItem[] = carriers
    .map((account) => ({ account, data: activity.get(account.id) }))
    .filter(({ account, data }) => account.is_active && data?.no_result_alert)
    .map(({ account, data }) => ({
      kind: "carrier",
      key: `carrier:${account.id}`,
      id: account.id,
      name: account.name,
      scans: data ? scansOf(data) : 0,
    }));

  const partners: AttentionItem[] = connections
    .filter((c) => c.kind === "partner")
    .map((c) => ({ c, failed: Number((c.raw as Partner).webhooks?.failed ?? 0) || 0 }))
    .filter(({ failed }) => failed > 0)
    .sort((a, b) => b.failed - a.failed)
    .map(({ c, failed }) => ({
      kind: "partner",
      key: c.uid,
      uid: c.uid,
      name: c.name,
      failed,
      scope: scopeOfConnection(c),
    }));

  return [...sites, ...carrierItems, ...partners];
};

/** Tur kartasi: nechta ulanish va nechtasida muammo. */
export type HubTypeStat = { total: number; problems: number };

export type HubStats = Record<Exclude<Scope, "hub">, HubTypeStat>;

/**
 * Sonlar — tablar bilan bir xil manbadan: saytlar, hamkorlar (turiga qarab), CRM — `useConnections`; tashqi
 * yetkazuvchilar — Carrier API akkauntlari + yetkazuvchi roli integratsiyalari.
 */
export const hubStats = (input: HubInput, attention: readonly AttentionItem[]): HubStats => {
  const count = (scope: Scope) => input.connections.filter((c) => scopeOfConnection(c) === scope).length;
  const problems = (scope: Scope) =>
    attention.filter((item) =>
      item.kind === "site" ? scope === "site" : item.kind === "carrier" ? scope === "carrier" : item.scope === scope,
    ).length;
  return {
    site: { total: count("site"), problems: problems("site") },
    carrier: { total: input.carriers.length + count("carrier"), problems: problems("carrier") },
    delivery: { total: count("delivery"), problems: problems("delivery") },
    marketplace: { total: count("marketplace"), problems: problems("marketplace") },
    crm: { total: count("crm"), problems: problems("crm") },
  };
};

/** «Boshqa ulanishlar» — hech bir tabga tushmaydigan eski yozuvlar (to'lov, ko'zgu, eski manbalar). */
export const otherConnections = (connections: readonly Connection[]): Connection[] =>
  connections.filter((c) => scopeOfConnection(c) === "hub");
