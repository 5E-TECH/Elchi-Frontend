import { api } from "../../../shared/api/instance";
import { API_ENDPOINTS } from "../../../shared/api";
import {
  normalizePreferences,
  type NotificationPreferences,
  type PreferenceChange,
} from "../model/preferences";

export const getNotificationPreferences = async (): Promise<NotificationPreferences> => {
  const response = await api.get(API_ENDPOINTS.NOTIFICATIONS.PREFERENCES);
  return normalizePreferences(response.data);
};

/** Javob — yangilangan to'liq ro'yxat (backend `get` ni qaytaradi). */
export const updateNotificationPreferences = async (
  items: readonly PreferenceChange[],
): Promise<NotificationPreferences> => {
  const response = await api.patch(API_ENDPOINTS.NOTIFICATIONS.PREFERENCES, { items });
  return normalizePreferences(response.data);
};
