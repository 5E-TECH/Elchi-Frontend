// Mirrors the api-gateway audit feed (GET /activity-logs), which merges each
// service's activity-log rows and enriches them with resolved actor/entity
// objects. See Elchi-Backend audit-gateway.controller + audit-enrichment.service.

/**
 * `/activity-logs` xizmat oyoqlari (gateway `audit-gateway.controller.ts`, `service` filtri). `ai` — ai-service, yorlig'i
 * neytral «AI» (BE-5 §11): AI maslahatchi `ai.advisor.alert.resolve|dismiss`, `ai.advisor.settings.update` va kunlik
 * chegara `ai.cap.raise`; band bo'lsa (3 s) javobda `meta.failed_services: ["ai"]`, qolgan jurnal kutmaydi.
 */
export const ACTIVITY_SERVICES = [
  "identity",
  "order",
  "finance",
  "branch",
  "integration",
  "logistics",
  "catalog",
  "investor",
  "notification",
  "ai",
] as const;
export type ActivityService = (typeof ACTIVITY_SERVICES)[number];

/** Resolved actor (the user who performed the action). */
export interface ActivityActor {
  id: string | null;
  name: string | null;
  username?: string | null;
  phone_number?: string | null;
  role: string | null;
  status?: string | null;
  /** Ism identity'dan topildimi (y8CxCtcK). */
  resolved?: boolean | null;
}

/**
 * Amal fe'lining reyestr yozuvi (y8CxCtcK): `GET /activity-logs/actions` → `registry[]`, har qatorda
 * `action_meta`. Reyestrda yo'q eski fe'l: backend yorlig'i humanize, `tone: "slate"`, `known: false`.
 */
export interface ActivityActionMeta {
  action: string;
  /** O'zbekcha yorliq («Qo'lda chiqim»). */
  label: string;
  /** Kategoriya kaliti (`order`, `finance`, `auth` …). */
  category: string | null;
  /** Kategoriya nomi («Moliya»). */
  categoryLabel: string | null;
  /** Backend ikona nomi (`plus`, `minus` …) — maketda ikona yo'q, UI ishlatmaydi. */
  icon: string | null;
  /** BeePost toni (`green`, `rose`, `slate` …) — UI `actionBadgeTone` bilan badge toniga o'giradi. */
  tone: string | null;
  known: boolean;
}

export interface ActivityActionCategory {
  key: string;
  label: string;
}

/** `GET /activity-logs/actions`: fe'llar (eski kontrakt), reyestr va kategoriyalar (tartib — filtr guruhlari). */
export interface ActivityActionsCatalog {
  actions: string[];
  registry: ActivityActionMeta[];
  categories: ActivityActionCategory[];
}

export interface ActivityLog {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  user_id: string | null;
  user_name: string | null;
  user_role: string | null;
  service: string | null;
  trace_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  // Enrichment (added by the gateway):
  actor: ActivityActor | null;
  /** Fe'l yorlig'i va toni (y8CxCtcK); eski backendda yo'q — `null`. */
  action_meta: ActivityActionMeta | null;
  /** `snapshot` · `resolved` · `unresolved` (id bor, ism topilmadi) · `system` (aktyorsiz). */
  actor_status: string | null;
  /** Resolved primary subject; shape varies by entity_type (loose summary). */
  entity: Record<string, unknown> | null;
  references: Record<string, unknown> | null;
}

export interface ActivityLogParams {
  page?: number;
  limit?: number;
  service?: string;
  entity_type?: string;
  entity_id?: string;
  action?: string;
  user_id?: string;
  user_role?: string;
  trace_id?: string;
  /** ISO date/datetime lower bound. */
  from?: string;
  /** ISO date/datetime upper bound. */
  to?: string;
  /** Free-text across type/id/action/actor name. */
  search?: string;
  /**
   * Ega 2026-12-07: buyurtma ID («7175», «EL-107175») yoki telefon — shu buyurtma(lar)ga bog'liq barcha servis
   * yozuvlari (kassa oyoqlari, pochta, sinxron). Javobda `meta.related`.
   */
  order_ref?: string;
}

export interface ActivityLogListResult {
  items: ActivityLog[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  /** `order_ref` bilan so'ralganda: nimaga qarab va nechta buyurtma topildi (ega 2026-12-07). */
  related?: ActivityLogRelated | null;
}

export interface ActivityLogRelated {
  kind: "order" | "phone" | "none";
  order_ids: string[];
  order_count: number;
  truncated: boolean;
}
