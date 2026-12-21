import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../shared/api/instance";
import { API_ENDPOINTS } from "../../../shared/api";
import { queryKeys } from "../../../shared/config/queryKeys";
import type {
  InboxCounts,
  InboxListResult,
  InboxNotification,
  InboxUnread,
  NotificationCategory,
  NotificationPriority,
} from "../../../entities/notification-inbox";
// Aniq fayldan (barrel emas): shu fayl boshlang'ich bo'lakda (`PushSync`, `RealtimeSync`).
import { isImportantPriority } from "../../../entities/notification-inbox/model/types";

// A single invalidation point: list + detail + unread-count all share the
// `notifications-inbox` key prefix, so one invalidate refreshes every view.
const useInvalidateInbox = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.notificationsInbox.all });
};

const isInboxList = (value: unknown): value is InboxListResult =>
  Boolean(value) && typeof value === "object" && Array.isArray((value as InboxListResult).items);

/** Tafsilot keshi (`notificationsInbox.detail(id)`) — bitta qator. */
const isInboxRow = (value: unknown): value is InboxNotification =>
  Boolean(value) &&
  typeof value === "object" &&
  typeof (value as InboxNotification).id === "string" &&
  typeof (value as InboxNotification).is_read === "boolean";

/** Sanoqlar: `unread-count` (qo'ng'iroqcha, menyu) va `counts` (quti chiplari) — ikkalasida ham `unread` bor. */
const isInboxUnread = (value: unknown): value is InboxUnread & Partial<Pick<InboxCounts, "categories">> =>
  Boolean(value) && typeof value === "object" && typeof (value as InboxUnread).unread === "number";

const shift = (value: number, delta: number) => Math.max(0, value + delta);

type MarkReadVariables = {
  id: string;
  read: boolean;
  /** Toastdan ochilganda qator keshda bo'lmasligi mumkin — muhimlar soni ham darhol kamaysin. */
  priority?: NotificationPriority;
};

export const useMarkInboxRead = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, read }: MarkReadVariables) =>
      api.patch(API_ENDPOINTS.NOTIFICATIONS.INBOX_READ(id), { read }),
    // Optimistically flip the row's read-state (and the unread counters) so the
    // UI reacts instantly; roll back on error, reconcile with the server on settle.
    onMutate: async ({ id, read, priority }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notificationsInbox.all });
      const previous = queryClient.getQueriesData({ queryKey: queryKeys.notificationsInbox.all });

      // Ro'yxatlar va tafsilot (push yoki toastdan ochilganda qator faqat tafsilot keshida bo'ladi).
      const cached = previous
        .flatMap(([, data]) => (isInboxList(data) ? data.items : isInboxRow(data) ? [data] : []))
        .filter((row) => row.id === id);
      // Allaqachon shu holatda (masalan toast ochildi, xabar esa qutida o'qilgan) — sanoqlar o'zgarmaydi.
      if (cached.length > 0 && cached.every((row) => row.is_read === read)) return { previous };

      const delta = read ? -1 : 1;
      const category = cached[0]?.category;
      const important = isImportantPriority(cached[0]?.priority ?? priority);
      queryClient.setQueriesData({ queryKey: queryKeys.notificationsInbox.all }, (old: unknown) => {
        if (isInboxList(old)) {
          return {
            ...old,
            items: old.items.map((row: InboxNotification) =>
              row.id === id ? { ...row, is_read: read, read_at: read ? row.read_at : null } : row,
            ),
            unread: shift(old.unread, delta),
          };
        }
        if (isInboxRow(old)) {
          return old.id === id ? { ...old, is_read: read, read_at: read ? old.read_at : null } : old;
        }
        if (!isInboxUnread(old)) return old;
        const next = { ...old, unread: shift(old.unread, delta) };
        if (important && next.important_unread !== null) {
          next.important_unread = shift(next.important_unread, delta);
        }
        if (category && next.categories) {
          const row = next.categories[category];
          next.categories = { ...next.categories, [category]: { ...row, unread: shift(row.unread, delta) } };
        }
        return next;
      });

      return { previous };
    },
    onError: (_error, _variables, context) => {
      context?.previous?.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.notificationsInbox.all }),
  });
};

/**
 * «Barchasini o'qilgan». (2026-12-19 tekshiruv FE-19) Kategoriya berilsa — faqat shu kategoriya
 * (`PATCH …/read-all?category=`); qutida kategoriya tabi tanlangan bo'lsa boshqa bo'limlar o'qilmagan qoladi.
 * Qo'ng'iroqcha — kategoriyasiz (hammasi).
 */
export const useMarkAllInboxRead = () => {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (category?: NotificationCategory) =>
      category
        ? api.patch(API_ENDPOINTS.NOTIFICATIONS.INBOX_READ_ALL, undefined, { params: { category } })
        : api.patch(API_ENDPOINTS.NOTIFICATIONS.INBOX_READ_ALL),
    onSuccess: invalidate,
  });
};

export const useDeleteInboxNotification = () => {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (id: string) => api.delete(API_ENDPOINTS.NOTIFICATIONS.INBOX_BY_ID(id)),
    onSuccess: invalidate,
  });
};
