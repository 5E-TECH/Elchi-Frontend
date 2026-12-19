import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../../shared/config/queryKeys";
import { getNotificationPreferences, updateNotificationPreferences } from "./preferencesApi";
import {
  applyPreferenceChanges,
  type NotificationPreferences,
  type PreferenceChange,
} from "../model/preferences";

const KEY = queryKeys.notificationPreferences;
/** Saqlash holati (Sozlamalar sarlavhasidagi «Saqlanmoqda…») — `useIsMutating({ mutationKey })`. */
export const NOTIFICATION_PREFERENCES_MUTATION_KEY = [
  "notification-preferences",
  "update",
] as const;

export const notificationPreferencesQuery = {
  queryKey: KEY,
  queryFn: getNotificationPreferences,
  staleTime: 60_000,
};

export const useNotificationPreferences = (enabled = true) =>
  useQuery({ ...notificationPreferencesQuery, enabled });

/**
 * Sozlamani yangilash — kesh darhol (optimistik), xato bo'lsa avvalgi holatga qaytadi (xato xabari — umumiy
 * mutatsiya ishlovchisida). Ketma-ket bosishlar bitta navbatda (`scope`) — javoblar tartibi aralashmaydi.
 */
export const useUpdateNotificationPreferences = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: NOTIFICATION_PREFERENCES_MUTATION_KEY,
    scope: { id: "notification-preferences" },
    mutationFn: (changes: readonly PreferenceChange[]) => updateNotificationPreferences(changes),
    onMutate: async (changes) => {
      await qc.cancelQueries({ queryKey: KEY });
      const prev = qc.getQueryData<NotificationPreferences>(KEY);
      if (prev) qc.setQueryData(KEY, applyPreferenceChanges(prev, changes));
      return { prev };
    },
    onSuccess: (next) => {
      qc.setQueryData(KEY, next);
    },
    onError: (_error, _changes, ctx) => {
      if (ctx?.prev) qc.setQueryData(KEY, ctx.prev);
    },
  });
};
