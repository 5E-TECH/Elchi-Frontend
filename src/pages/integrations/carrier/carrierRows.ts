import type { CarrierAccount, CarrierActivity } from "../../../entities/integrations/carriers";
import type { ConnectionMetrics } from "../../../entities/integrations/metrics";
import type { Connection } from "../useConnections";

/**
 * «TASHQI YETKAZUVCHILAR» RO'YXATI (maket `*-integrations-carriers`) — ikki xil yetkazuvchi bitta jadvalda:
 *  - 1-xil «Ular bizga ulanadi» — Carrier API akkaunti (`admin/carriers`): kompaniya o'zi chaqiradi;
 *  - 2-xil «Biz ularga jo'natamiz» — yetkazuvchi roli integratsiyasi (`integrations`, `role = carrier`): Elchi
 *    ularning API'siga yuboradi.
 * Ikkalasi ham Elchi'da kuryer bo'lib turadi, farqi natija qanday kelishida.
 */

export type CarrierType = "pull" | "push";

export type CarrierRow =
  | { type: "pull"; key: string; name: string; account: CarrierAccount; activity: CarrierActivity | null }
  | { type: "push"; key: string; name: string; connection: Connection; metrics: ConnectionMetrics | null };

export type CarrierFilter = "all" | CarrierType;

export const carrierRows = (
  accounts: readonly CarrierAccount[],
  activity: ReadonlyMap<string, CarrierActivity>,
  connections: readonly Connection[],
  metrics: ReadonlyMap<string, ConnectionMetrics>,
): CarrierRow[] => [
  ...accounts.map(
    (account): CarrierRow => ({
      type: "pull",
      key: `carrier:${account.id}`,
      name: account.name,
      account,
      activity: activity.get(account.id) ?? null,
    }),
  ),
  ...connections.map(
    (connection): CarrierRow => ({
      type: "push",
      key: connection.uid,
      name: connection.name,
      connection,
      metrics: metrics.get(connection.uid) ?? null,
    }),
  ),
];

export const filterCarrierRows = (rows: readonly CarrierRow[], filter: CarrierFilter): CarrierRow[] =>
  filter === "all" ? [...rows] : rows.filter((row) => row.type === filter);

/** 24 soat: «posilka olish» (QR + skan) va natija (status) so'rovlari — 1-xil ro'yxat ustuni. */
export const pullCounts = (activity: CarrierActivity) => ({
  scans: activity.kinds.qr.count_24h + activity.kinds.scan.count_24h,
  results: activity.kinds.status.count_24h,
  errors: activity.total.errors_24h,
});
