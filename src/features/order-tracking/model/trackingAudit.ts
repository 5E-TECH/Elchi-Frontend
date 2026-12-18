import type { TrackingAudit, TrackingAuditChange, TrackingAuditRef, TrackingEvent } from "../../../entities/order";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { deviceFromUserAgent } from "../../../shared/lib/userAgentDevice";
import { formatTrackingDateTime } from "../lib/formatTrackingDate";

/**
 * BUYURTMA TARIXIDAGI TO'LIQ IZ (ega 2026-12-07, BeePost kabi): backend har tarix yozuviga faoliyat jurnalidan
 * `audit` qo'shadi — kim, eski → yangi qiymat (narx, tuman, kuryer…), admin/superadmin uchun IP va qurilma.
 * Qisman sotuvda narx arzonroq ham, qimmatroq ham bo'lishi mumkin — bu oddiy hol, faqat aniq ko'rinsin.
 */

type T = (key: string, options?: Record<string, unknown>) => string;

/** Pul maydonlari — «820 000 so'm» ko'rinishida. */
const MONEY_FIELDS = new Set([
  "total_price",
  "to_be_paid",
  "paid_amount",
  "extra_cost",
  "extra_cost_refunded",
  "market_tariff",
  "courier_tariff",
  "product_price",
  "price",
  "amount",
]);

/** Ma'lumotnoma id'lari — nomi javobda yo'q, «#55» ko'rinishida. */
const isIdField = (field: string) => field.endsWith("_id");

const MAX_TEXT = 120;

const isEmpty = (value: unknown) =>
  value === null || value === undefined || (typeof value === "string" && value.trim() === "");

const toNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
};

export type AuditValueFormatOptions = {
  t: T;
  language?: string | null;
  /** Holat maydoni — `useTrackingStatusLabel` («Sotildi», «Kutilmoqda»). */
  statusLabel?: (status: string) => string;
  /**
   * Ombor e2e G bloki (2026-12-18): `*_id` maydonining nomi (gateway karta bermagan, lekin buyurtmada bor — masalan
   * ombor) — «#1» o'rniga «Markaziy ombor». Topilmasa — `null` (zaxira «#1»).
   */
  idName?: (field: string, id: string) => string | null;
};

/**
 * Ombor e2e G bloki: kod qiymatli maydonlar — xom «HQ» / «WAREHOUSE» emas, inson tilida. Noma'lum kod — o'zi.
 */
const CODE_VALUE_KEYS: Record<string, (code: string) => string> = {
  warehouse_kind: (code) => `tracking.warehouseKind.${code.toLowerCase()}`,
  fulfillment_source: (code) => (code.toUpperCase() === "WAREHOUSE" ? "fulfillment.filterWarehouse" : "fulfillment.filterHq"),
};

/** Bitta qiymat matni; bo'sh — `null` (UI «—» yoki eski qiymatni umuman ko'rsatmaydi). */
export const formatAuditValue = (
  field: string,
  value: unknown,
  { t, language, statusLabel, idName }: AuditValueFormatOptions,
): string | null => {
  if (isEmpty(value)) return null;
  if (typeof value === "boolean") return t(value ? "common:yes" : "common:no");
  if (MONEY_FIELDS.has(field)) {
    const amount = toNumber(value);
    if (amount !== null) return formatMoneyLocalized(amount, { language });
  }
  if (field === "status" && typeof value === "string" && statusLabel) return statusLabel(value);
  const codeKey = CODE_VALUE_KEYS[field];
  if (codeKey && typeof value === "string") return t(codeKey(value.trim()), { defaultValue: value });
  if (isIdField(field) && (typeof value === "string" || typeof value === "number")) {
    return idName?.(field, String(value)) ?? `#${value}`;
  }
  if (Array.isArray(value)) return t("tracking.audit.items", { count: value.length });
  if (typeof value === "object") {
    const json = JSON.stringify(value);
    return json.length > MAX_TEXT ? `${json.slice(0, MAX_TEXT)}…` : json;
  }
  const text = String(value as string | number).trim();
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
};

const humanizeField = (field: string) => {
  const text = field.replace(/_id$/, "").replace(/[_.]+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : field;
};

export const auditFieldLabel = (field: string, t: T) =>
  t(`tracking.audit.field.${field}`, { defaultValue: humanizeField(field) });

/** Id kartasidagi bitta qator («Telefon: +998 90 …»). `phone` — qo'ng'iroq havolasi. */
export type AuditRefRow = { key: string; label: string; value: string; phone?: boolean };

/**
 * OCHILADIGAN ID (ega 2026-12-08): «#55» o'rniga nom («Mars Market»), bosilganda — to'liq karta, ustiga olib
 * borilganda — `hint` (brauzer maslahati). Market bo'lsa market ma'lumoti, mijoz — mijoz, pochta — pochta.
 */
export type AuditRefView = {
  id: string;
  kind: string;
  /** «Market», «Mijoz», «Pochta»… */
  kindLabel: string;
  /** Ism/nom; pochtada «Pochta #512»; nom yo'q bo'lsa — «#55». */
  title: string;
  /** Ustiga olib borilganda chiqadigan qisqa matn (bir necha qator). */
  hint: string;
  rows: AuditRefRow[];
};

const cleanText = (value: unknown): string | null => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
};

export const auditRefView = (
  ref: TrackingAuditRef | null | undefined,
  { t, language }: Pick<AuditValueFormatOptions, "t" | "language">,
): AuditRefView | null => {
  const id = cleanText(ref?.id);
  if (!ref || !id) return null;
  const kind = String(ref.kind ?? "");
  const rows: AuditRefRow[] = [];
  const push = (key: string, value: unknown, phone = false) => {
    const text = cleanText(value);
    if (text) rows.push({ key, label: t(`tracking.audit.ref.field.${key}`), value: text, phone });
  };
  const statusText = (status: unknown) => {
    const key = cleanText(status);
    return key ? t(`tracking.audit.ref.status.${key}`, { defaultValue: key }) : null;
  };
  const location = [cleanText(ref.district_name), cleanText(ref.region_name)].filter(Boolean).join(", ");

  if (kind === "post") {
    push("status", statusText(ref.status));
    const count = toNumber(ref.order_quantity);
    if (count !== null) push("orders", t("tracking.audit.items", { count }));
    const total = toNumber(ref.post_total_price);
    if (total !== null) push("total", formatMoneyLocalized(total, { language }));
    push("courier", ref.courier_name);
    push("courierPhone", ref.courier_phone, true);
    push("region", ref.region_name);
    if (cleanText(ref.created_at)) push("createdAt", formatTrackingDateTime(String(ref.created_at), { language }));
  } else if (kind === "branch") {
    push("code", ref.code);
    push("phone", ref.phone_number, true);
    push("address", ref.address);
    push("location", location);
    push("status", statusText(ref.status));
  } else if (kind === "district") {
    push("region", ref.region_name);
  } else if (kind !== "region") {
    // market, mijoz, kuryer, xodim
    if (kind === "courier" || kind === "user") {
      const role = cleanText(ref.role);
      if (role) push("role", t(`tracking.roleValue.${role.toLowerCase()}`, { defaultValue: role }));
    }
    push("phone", ref.phone_number, true);
    push("extraPhone", ref.extra_number, true);
    push("username", ref.username);
    push("address", ref.address);
    push("location", location);
    push("status", statusText(ref.status));
  }

  const name = cleanText(ref.name);
  const title = kind === "post" ? t("tracking.audit.ref.postTitle", { id }) : (name ?? `#${id}`);
  const kindLabel = t(`tracking.audit.ref.kind.${kind}`, { defaultValue: kind });
  const hint = [
    `${kindLabel}: ${title}`,
    ...rows.map((row) => `${row.label}: ${row.phone ? formatPhone(row.value) : row.value}`),
  ].join("\n");
  return { id, kind, kindLabel, title, hint, rows };
};

export type AuditChangeView = {
  field: string;
  label: string;
  /** Eski qiymat — bo'lmasa (sotuvda birinchi marta yozilgan «To'lanishi kerak») ustidan chizilmaydi. */
  oldText: string | null;
  newText: string;
  /** Id kartasi (gateway topgan bo'lsa) — matn o'rniga ochiladigan nom. */
  oldRef: AuditRefView | null;
  newRef: AuditRefView | null;
};

/** Ko'rsatiladigan o'zgarishlar: yangi qiymati ham, eskisi ham bo'sh qatorlar tashlanadi. */
export const auditChangeViews = (
  changes: TrackingAuditChange[] | null | undefined,
  options: AuditValueFormatOptions,
): AuditChangeView[] =>
  (changes ?? []).flatMap((change) => {
    if (!change?.field) return [];
    const oldRef = isEmpty(change.old) ? null : auditRefView(change.old_ref, options);
    const newRef = isEmpty(change.new) ? null : auditRefView(change.new_ref, options);
    const oldText = oldRef?.title ?? formatAuditValue(change.field, change.old, options);
    const newText = newRef?.title ?? formatAuditValue(change.field, change.new, options);
    if (oldText === null && newText === null) return [];
    if (oldText !== null && oldText === newText && (oldRef?.id ?? null) === (newRef?.id ?? null)) return [];
    return [
      {
        field: change.field,
        label: auditFieldLabel(change.field, options.t),
        oldText,
        newText: newText ?? "—",
        oldRef,
        newRef,
      },
    ];
  });

export type AuditClientView = { device: string | null; ip: string | null; title?: string };

/** «Windows · Chrome · IP 188.113.215.57» — faqat backend `client` bergan bo'lsa (admin/superadmin). */
export const auditClientView = (audit: TrackingAudit | null | undefined): AuditClientView | null => {
  const client = audit?.client;
  if (!client) return null;
  const userAgent = String(client.user_agent ?? "").trim();
  const device = String(client.device_name ?? "").trim() || (userAgent ? (deviceFromUserAgent(userAgent) ?? "") : "");
  const ip = String(client.ip ?? "").trim();
  if (!device && !ip) return null;
  return { device: device || null, ip: ip || null, title: userAgent || undefined };
};

/** Faqat jurnalda bor amal (tahrir, operator, qo'shimcha xarajat…) — holat yozuvi emas. */
export const isAuditOnlyEvent = (event: TrackingEvent) => event.event_type === "audit";

/** Faqat-jurnal amallari uchun jumla kaliti (`tracking.audit.sentence.*`). Noma'lum amal — `null` (backend matni). */
export const AUDIT_SENTENCE_KEYS: Record<string, string> = {
  updated: "updated",
  created: "created",
  deleted: "deleted",
  status_change: "statusChange",
  unassign: "unassign",
  "order.sell": "sold",
  "order.partly_sell": "partlySold",
  "order.cancel": "cancelled",
  "order.rollback": "rollback",
  "order.operator_assigned": "operatorAssigned",
  "order.extra_cost_approved": "extraCostApproved",
  "order.extra_cost_auto_approved": "extraCostAutoApproved",
  "order.initiate_return": "returnRequested",
};
