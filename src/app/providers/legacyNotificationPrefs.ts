import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  DEFAULT_SETTINGS,
  useUpdateSettings,
  type AppSettings,
  type AppSettingsPatch,
} from "../../entities/settings";
import { NOTIFICATION_CATEGORIES } from "../../entities/notification-inbox";
import {
  PERSONAL_CHANNEL_IDS,
  categoryChange,
  channelChange,
  notificationPreferencesQuery,
  updateNotificationPreferences,
  type PreferenceChange,
} from "../../entities/notification-preferences";

type LegacyNotifications = AppSettings["notifications"];

/**
 * Eski panel (2026-12-19 gacha) kanal va kategoriya tanlovini `auth/my-settings` ga yozardi, xabar yuborishda esa
 * hech qayerda hisobga olinmasdi — panel «server tayyor bo'lgach tanlovingiz avtomatik qo'llaniladi» deb va'da
 * qilgan. Bu — o'sha tanlovni backend sozlamasiga (`/notifications/preferences`) aylantirish:
 * o'chirilgan jonli/Telegram/SMS — umumiy kanal kaliti, o'chirilgan kategoriya — `kategoriya / all`.
 * «Ilova ichida» — ko'chirilmaydi (quti doim yoziladi).
 */
export const legacyPreferenceChanges = (legacy: LegacyNotifications): PreferenceChange[] => [
  ...PERSONAL_CHANNEL_IDS.filter((id) => legacy.channels[id] === false).map((id) =>
    channelChange(id, false),
  ),
  ...legacy.muted_categories.map((category) => categoryChange(category, false)),
];

/** Eski yozuvda sukutdan farq bormi (ko'chirish yoki tozalash kerakmi). */
export const hasLegacyNotificationChoices = (legacy: LegacyNotifications): boolean =>
  legacy.muted_categories.length > 0 || Object.values(legacy.channels).some((on) => on === false);

/** Ko'chirilgandan keyin eski yozuv sukutga qaytariladi — ikkinchi marta ishlamaydi, ikki manba qolmaydi. */
export const LEGACY_NOTIFICATIONS_RESET: AppSettingsPatch = {
  notifications: {
    channels: { ...DEFAULT_SETTINGS.notifications.channels },
    mute: Object.fromEntries(NOTIFICATION_CATEGORIES.map((category) => [category, false])),
  },
};

/**
 * Bir martalik, fonda: backendda foydalanuvchining sozlamasi hali yo'q bo'lsagina eski tanlov yoziladi (yangi panelda
 * allaqachon tanlagan bo'lsa — o'sha ustun). Xato — jim, keyingi ochilishda qayta urinadi.
 */
export const useLegacyNotificationPrefsMigration = (legacy: LegacyNotifications | undefined) => {
  const qc = useQueryClient();
  const { mutate: updateSettings } = useUpdateSettings();
  const started = useRef(false);
  const pending = legacy ? hasLegacyNotificationChoices(legacy) : false;

  useEffect(() => {
    if (!legacy || !pending || started.current) return;
    started.current = true;
    const changes = legacyPreferenceChanges(legacy);
    void (async () => {
      try {
        const current = await qc.fetchQuery(notificationPreferencesQuery);
        if (!current.items.length && changes.length) {
          qc.setQueryData(
            notificationPreferencesQuery.queryKey,
            await updateNotificationPreferences(changes),
          );
        }
        updateSettings(LEGACY_NOTIFICATIONS_RESET);
      } catch {
        // Jim: keyingi ochilishda qayta urinadi.
      }
    })();
  }, [legacy, pending, qc, updateSettings]);
};
