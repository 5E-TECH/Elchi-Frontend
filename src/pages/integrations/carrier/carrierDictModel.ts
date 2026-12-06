import {
  CARRIER_STATUS_MAP_KEY_MAX_LENGTH,
  CARRIER_STATUS_MAP_MAX_ENTRIES,
  type CarrierStatusAction,
  type CarrierStatusMap,
} from "../../../entities/integrations/carriers";

/**
 * CARRIER «STATUS LUG'ATI» TAHRIRI (maket `*-carrier1-status`). Kompaniya Courier API'da
 * (`POST /orderstatus/update { order_id, status }`) o'z qiymatini yuboradi — jadval uni Elchi amaliga moslaydi.
 *
 * Backend qoidasi (`libs/common/src/integration/carrier-status-map.ts`): kalit trim + kichik harf, 1–32 belgi,
 * takrorlanmaydi; ≤ 50 qator; saqlangan lug'at standartni TO'LIQ almashtiradi; `null` — standart lug'at. Jadval
 * saqlangan lug'at yoki (yo'q bo'lsa) standart qiymatlar bilan ochiladi va BUTUN jadval saqlanadi.
 */

export type DictRow = { id: string; key: string; action: CarrierStatusAction | "" };

export type DictError = "empty" | "tooLong" | "duplicate" | "noAction";

let seq = 0;
export const newRowId = (): string => `r${++seq}`;

export const normalizeDictKey = (key: string): string => key.trim().toLowerCase();

export const rowsFromMap = (map: CarrierStatusMap): DictRow[] =>
  Object.entries(map).map(([key, action]) => ({ id: newRowId(), key, action }));

/** Har qatorning xatosi (`id` → tur). Bo'sh jadval ham xato emas — `null` (standart) bo'lib saqlanadi. */
export const dictErrors = (rows: readonly DictRow[]): Map<string, DictError> => {
  const errors = new Map<string, DictError>();
  const seen = new Map<string, string>();
  for (const row of rows) {
    const key = normalizeDictKey(row.key);
    if (!key) errors.set(row.id, "empty");
    else if (key.length > CARRIER_STATUS_MAP_KEY_MAX_LENGTH) errors.set(row.id, "tooLong");
    else if (seen.has(key)) errors.set(row.id, "duplicate");
    else if (!row.action) errors.set(row.id, "noAction");
    if (key && !seen.has(key)) seen.set(key, row.id);
  }
  return errors;
};

export const dictTooMany = (rows: readonly DictRow[]): boolean => rows.length > CARRIER_STATUS_MAP_MAX_ENTRIES;

const sameMap = (a: CarrierStatusMap, b: CarrierStatusMap): boolean => {
  const aKeys = Object.keys(a);
  return aKeys.length === Object.keys(b).length && aKeys.every((key) => b[key] === a[key]);
};

/**
 * Saqlanadigan qiymat: kanonik kalitlar bilan butun lug'at. Standart bilan AYNAN bir xil yoki bo'sh bo'lsa — `null`
 * (standart lug'at; backend keyin standartni o'zgartirsa, akkaunt ham unga ergashadi).
 */
export const dictPayload = (rows: readonly DictRow[], defaults: CarrierStatusMap): CarrierStatusMap | null => {
  const map: CarrierStatusMap = {};
  for (const row of rows) {
    const key = normalizeDictKey(row.key);
    if (key && row.action) map[key] = row.action;
  }
  if (!Object.keys(map).length || sameMap(map, defaults)) return null;
  return map;
};

/** Jadval saqlangandagidan farq qiladimi (tartib e'tiborga olinmaydi). */
export const dictDirty = (rows: readonly DictRow[], saved: CarrierStatusMap): boolean => {
  const current: Record<string, string> = {};
  for (const row of rows) current[normalizeDictKey(row.key) || `#${row.id}`] = row.action;
  return rows.length !== Object.keys(saved).length || !sameMap(current as CarrierStatusMap, saved);
};
