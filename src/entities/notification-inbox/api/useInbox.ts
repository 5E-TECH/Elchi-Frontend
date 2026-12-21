import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../../shared/config/queryKeys";
import { unreadCountPollInterval } from "../../../shared/lib/realtime";
import { getInbox, getInboxCounts, getInboxNotification, getInboxUnread } from "./inboxApi";
import type { InboxListParams, InboxListResult, InboxNotification, InboxUnread } from "../model/types";
import { silentErrorMeta, type SilentErrorOption } from "../../../shared/lib/queryErrorEvents";

export const useInboxList = (
  params: InboxListParams,
  { enabled = true, ...options }: SilentErrorOption & { enabled?: boolean } = {},
) =>
  useQuery({
    queryKey: queryKeys.notificationsInbox.list(params),
    queryFn: () => getInbox(params),
    enabled,
    staleTime: 15_000,
    ...silentErrorMeta(options),
  });

/** Kategoriya chiplari sanog'i — xato bo'lsa chiplar sanoqsiz qoladi. */
export const useInboxCounts = () =>
  useQuery({
    queryKey: queryKeys.notificationsInbox.counts,
    queryFn: getInboxCounts,
    staleTime: 15_000,
    meta: { silentError: true },
  });

// Badge jonli kanaldan (`RealtimeSync`, uRkw6lk0) yangilanadi; polling — zaxira: socket ulangan bo'lsa 5 daqiqada
// bir marta, uzilgan bo'lsa 60 s da (uzilish paytida sanoq darhol qayta so'raladi).
const useUnread = <T>(select: (value: InboxUnread) => T, enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.notificationsInbox.unreadCount,
    queryFn: getInboxUnread,
    select,
    enabled,
    staleTime: 30_000,
    refetchInterval: unreadCountPollInterval,
    refetchOnWindowFocus: true,
    // Har daqiqada fonda so'raladi — xato bo'lsa bildirishnoma bilan bezovta qilinmaydi.
    meta: { silentError: true },
  });

const selectUnread = (value: InboxUnread) => value.unread;
const selectImportantUnread = (value: InboxUnread) => value.important_unread;

export const useUnreadCount = (enabled = true) => useUnread(selectUnread, enabled);

/** O'qilmagan muhimlar soni; eski backend bermasa — `null`. So'rov `useUnreadCount` bilan bitta. */
export const useImportantUnreadCount = (enabled = true) => useUnread(selectImportantUnread, enabled);

const isInboxList = (value: unknown): value is InboxListResult =>
  Boolean(value) && typeof value === "object" && Array.isArray((value as InboxListResult).items);

/**
 * Ro'yxat keshidagi qator (qo'ng'iroqcha, quti) va u yozilgan vaqt — tafsilot so'rovsiz darhol ochilsin.
 * Bir nechta ro'yxatda bo'lsa — eng yangi yozilgani.
 */
export const findCachedInboxRow = (
  queryClient: QueryClient,
  id: string,
): { row: InboxNotification; updatedAt: number } | null => {
  let found: { row: InboxNotification; updatedAt: number } | null = null;
  for (const query of queryClient.getQueryCache().findAll({ queryKey: queryKeys.notificationsInbox.all })) {
    const data: unknown = query.state.data;
    if (!isInboxList(data)) continue;
    const row = data.items.find((item) => item.id === id);
    const updatedAt = query.state.dataUpdatedAt;
    if (row && (!found || updatedAt > found.updatedAt)) found = { row, updatedAt };
  }
  return found;
};

/**
 * BITTA BILDIRISHNOMA (tafsilot `/inbox/:id`). Ro'yxat keshida bo'lsa — o'sha qator darhol (eskirgan bo'lsa fonda
 * yangilanadi), bo'lmasa (push, toast, to'g'ridan-to'g'ri havola) — `GET notifications/inbox/:id`. Topilmasa (404)
 * qayta urinilmaydi (umumiy `shouldRetryQuery`: 4xx); xatoni tafsilotning o'zi chizadi (global xabar yo'q).
 */
export const useInboxNotification = (id: string) => {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.notificationsInbox.detail(id),
    queryFn: () => getInboxNotification(id),
    enabled: Boolean(id),
    initialData: () => findCachedInboxRow(queryClient, id)?.row,
    initialDataUpdatedAt: () => findCachedInboxRow(queryClient, id)?.updatedAt,
    staleTime: 15_000,
    meta: { silentError: true },
  });
};
