import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../../shared/config/queryKeys";
import { unreadCountPollInterval } from "../../../shared/lib/realtime";
import { getInbox, getInboxCounts, getInboxNotification, getInboxUnread } from "./inboxApi";
import type { InboxListParams, InboxNotification, InboxUnread } from "../model/types";
import { getErrorStatus } from "../../../shared/lib/errorKind";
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

/**
 * Bitta bildirishnoma — tafsilot oynasi (`/inbox?id=`) qatori ro'yxatda bo'lmasa (havola, yangilangan sahifa).
 * Xato oynaning o'zida (topilmadi / «Qayta urinish») — global xabar chiqmaydi; 404 qayta so'ralmaydi.
 */
export const useInboxNotification = (id: string | null, { enabled = true }: { enabled?: boolean } = {}) =>
  useQuery<InboxNotification>({
    queryKey: queryKeys.notificationsInbox.detail(id ?? ""),
    queryFn: () => getInboxNotification(id as string),
    enabled: enabled && Boolean(id),
    staleTime: 15_000,
    retry: (failureCount, error) => getErrorStatus(error) !== 404 && failureCount < 2,
    meta: { silentError: true },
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
