export {
  PREFERENCE_GLOBAL_SCOPE,
  PREFERENCE_ALL,
  PERSONAL_CHANNEL_IDS,
  normalizePreferences,
  isChannelOn,
  isCategoryOn,
  channelChange,
  categoryChange,
  applyPreferenceChanges,
  type PersonalChannelId,
  type PreferenceItem,
  type PreferenceChange,
  type NotificationPreferences,
} from "./model/preferences";
export { getNotificationPreferences, updateNotificationPreferences } from "./api/preferencesApi";
export {
  NOTIFICATION_PREFERENCES_MUTATION_KEY,
  notificationPreferencesQuery,
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "./api/usePreferences";
