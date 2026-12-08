export interface TrackingEventOldNew {
  status?: string;
  [key: string]: unknown;
}

export interface TrackingEventActor {
  id?: string | number | null;
  name?: string | null;
  username?: string | null;
  phone_number?: string | null;
  phoneNumber?: string | null;
  role?: string | null;
  status?: string | null;
}

/** Ega 2026-12-07 (BeePost kabi): tarix yozuvidagi «eski → yangi» qiymat (narx, tuman, kuryer…). */
/**
 * O'zgarishdagi id kartasi (ega 2026-12-08): gateway `market_id`, `customer_id`, `post_id`, `branch_id`… ni
 * qisqa ma'lumotga aylantiradi. Kuryer/menejerga market tomonidagi kartada telefon va login yo'q.
 */
export interface TrackingAuditRef {
  kind: "market" | "customer" | "courier" | "user" | "branch" | "post" | "district" | "region" | string;
  id: string;
  name?: string | null;
  role?: string | null;
  status?: string | null;
  phone_number?: string | null;
  extra_number?: string | null;
  username?: string | null;
  address?: string | null;
  district_name?: string | null;
  region_name?: string | null;
  code?: string | null;
  type?: string | null;
  order_quantity?: number | null;
  post_total_price?: number | null;
  courier_id?: string | null;
  courier_name?: string | null;
  courier_phone?: string | null;
  created_at?: string | null;
}

export interface TrackingAuditChange {
  field: string;
  old: unknown;
  new: unknown;
  old_ref?: TrackingAuditRef | null;
  new_ref?: TrackingAuditRef | null;
}

/** So'rov izi — faqat admin/superadmin javobida (backend `audience: full`). */
export interface TrackingAuditClient {
  ip?: string | null;
  device_name?: string | null;
  user_agent?: string | null;
  request_source?: string | null;
}

/** Faoliyat jurnalidan bog'langan iz (`GET /orders/:id/tracking` → `audit`); market/logistda yo'q. */
export interface TrackingAudit {
  actions?: string[];
  description?: string | null;
  user_name?: string | null;
  user_role?: string | null;
  changes?: TrackingAuditChange[];
  note?: string | null;
  trace_id?: string | null;
  log_ids?: string[];
  client?: TrackingAuditClient | null;
}

export interface TrackingEvent {
  id: string;
  /** `status` — holat yozuvi, `custody` — kimda turgani, `audit` — faqat jurnalda bor amal (tahrir, operator…). */
  event_type?: "status" | "custody" | "audit" | string;
  order_id: string;
  action: "created" | "status_change" | "sold" | "cancelled" | "rollback" | "paid" | "closed" | string;
  old_value: TrackingEventOldNew | null;
  new_value: TrackingEventOldNew | null;
  from_status?: string | null;
  to_status?: string | null;
  changed_by: string | number;
  changed_by_role: string;
  actor?: TrackingEventActor | null;
  user_name?: string;
  description?: string | null;
  metadata?: Record<string, unknown> | null;
  note?: string | null;
  audit?: TrackingAudit | null;
  created_at: string;
  [key: string]: unknown;
}

export interface ActivityLogResponse {
  data: TrackingEvent[];
  total?: number;
  page?: number;
  limit?: number;
}
