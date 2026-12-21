import { api } from "../../../shared/api/instance";
import { API_ENDPOINTS } from "../../../shared/api";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
  type InboxCounts,
  type InboxListParams,
  type InboxListResult,
  type InboxNotification,
  type InboxUnread,
  type NotificationCategory,
  type NotificationPriority,
} from "../model/types";

// The gateway wraps every response as `{ statusCode, message, data }`. We unwrap
// defensively so the hooks are resilient to an occasional un-enveloped payload.
const unwrap = (payload: unknown): unknown => {
  if (payload && typeof payload === "object" && "data" in payload) {
    return (payload as { data: unknown }).data;
  }
  return payload;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const toCategory = (value: unknown): NotificationCategory =>
  NOTIFICATION_CATEGORIES.includes(value as NotificationCategory)
    ? (value as NotificationCategory)
    : "system";

const toPriority = (value: unknown): NotificationPriority =>
  NOTIFICATION_PRIORITIES.includes(value as NotificationPriority)
    ? (value as NotificationPriority)
    : "normal";

export const normalizeNotification = (value: unknown): InboxNotification => {
  const row = asRecord(value);
  return {
    id: String(row.id ?? ""),
    type: String(row.type ?? ""),
    category: toCategory(row.category),
    priority: toPriority(row.priority),
    title: String(row.title ?? ""),
    body: row.body != null ? String(row.body) : null,
    data: row.data && typeof row.data === "object" ? (row.data as Record<string, unknown>) : null,
    link: row.link != null ? String(row.link) : null,
    is_read: Boolean(row.is_read),
    read_at: row.read_at != null ? String(row.read_at) : null,
    created_at: String(row.created_at ?? row.createdAt ?? ""),
  };
};

const normalizeList = (payload: unknown, params?: InboxListParams): InboxListResult => {
  const data = asRecord(unwrap(payload));
  const items = Array.isArray(data.items) ? data.items : [];
  const meta = asRecord(data.meta);
  return {
    items: items.map(normalizeNotification),
    unread: Number(data.unread ?? 0),
    page: Number(meta.page ?? params?.page ?? 1),
    limit: Number(meta.limit ?? params?.limit ?? 20),
    total: Number(meta.total ?? items.length),
    totalPages: Number(meta.totalPages ?? 1),
  };
};

export const getInbox = async (params: InboxListParams): Promise<InboxListResult> => {
  const response = await api.get(API_ENDPOINTS.NOTIFICATIONS.INBOX, { params });
  return normalizeList(response.data, params);
};

/** Bildirishnoma o'chirilgan yoki boshqa odamniki (backend 404) — yoki javobda qator yo'q. */
export class InboxNotificationNotFoundError extends Error {
  readonly status = 404;
  constructor() {
    super("Notification not found");
    this.name = "InboxNotificationNotFoundError";
  }
}

/** 404 — o'chirilgan yoki boshqa odamniki; 400 — yaroqsiz raqam (`/inbox/abc`): ikkalasi ham «topilmadi». */
export const isInboxNotificationNotFound = (error: unknown) => {
  const status = getErrorStatus(error);
  return status === 404 || status === 400;
};

/** Bitta bildirishnoma (`GET notifications/inbox/:id`, faqat o'ziniki) — tafsilot (`/inbox/:id`). */
export const getInboxNotification = async (id: string): Promise<InboxNotification> => {
  // `id` URL'dan keladi — yo'lni buzmasin.
  const response = await api.get(API_ENDPOINTS.NOTIFICATIONS.INBOX_BY_ID(encodeURIComponent(id)));
  const row = normalizeNotification(unwrap(response.data));
  if (!row.id) throw new InboxNotificationNotFoundError();
  return row;
};

/**
 * Sanoqlar. ⚠️ Javob shakli kutilganidek bo'lmasa `null` — chiplarda raqam
 * UMUMAN ko'rsatilmaydi (hisoblanmagan qiymatni 0 deb ko'rsatish yolg'on).
 */
export const normalizeInboxCounts = (payload: unknown): InboxCounts | null => {
  const data = asRecord(unwrap(payload));
  const raw = data.categories;
  if (!raw || typeof raw !== "object") return null;
  const categories = {} as InboxCounts["categories"];
  for (const category of NOTIFICATION_CATEGORIES) {
    const row = asRecord((raw as Record<string, unknown>)[category]);
    categories[category] = { total: Number(row.total ?? 0), unread: Number(row.unread ?? 0) };
  }
  return {
    categories,
    unread: Number(data.unread ?? 0),
    important_unread: Number(data.important_unread ?? 0),
  };
};

// Fon so'rovlari (har daqiqada / fokusda): tarmoq xatosi yopilgan «Internet aloqasi yo'q» ni qayta ochmasin
// (G6F68ti6, 9-band).
const BACKGROUND = { silentNetworkError: true } as const;

export const getInboxCounts = async (): Promise<InboxCounts | null> => {
  const response = await api.get(API_ENDPOINTS.NOTIFICATIONS.INBOX_COUNTS, BACKGROUND);
  return normalizeInboxCounts(response.data);
};

export const getInboxUnread = async (): Promise<InboxUnread> => {
  const response = await api.get(API_ENDPOINTS.NOTIFICATIONS.INBOX_UNREAD_COUNT, BACKGROUND);
  const data = asRecord(unwrap(response.data));
  return {
    unread: Number(data.unread ?? 0),
    important_unread: data.important_unread == null ? null : Number(data.important_unread),
  };
};
