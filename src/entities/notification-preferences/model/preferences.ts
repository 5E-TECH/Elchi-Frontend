/**
 * O'z bildirishnoma sozlamalari — backend `notification_preferences` (dispatch shu yozuvlarni o'qiydi).
 *
 * - `scope` — kategoriya (`order`, `marketing`, …), aniq tur (`order.sold`) yoki `"*"` — umumiy kanal kaliti.
 * - `channel` — `all` (shu scope'dagi hamma kanal) yoki aniq kanal.
 * - Yozuv yo'q — sukut: xizmat xabarlari keladi; «Reklama» — faqat ilova ichida (quti + jonli).
 * - `"*"` — qattiq filtr (masalan SMS o'chiq bo'lsa hech qaysi kategoriyada SMS kelmaydi). Quti (`in_app`) bu yerda
 *   yo'q: barcha xabar qutida saqlanadi.
 * - Muhim (critical) xabarlar sozlamaga qaramay yetkaziladi.
 */
export const PREFERENCE_GLOBAL_SCOPE = "*";
export const PREFERENCE_ALL = "all";

/** Sozlamalar sahifasidagi umumiy kanal kalitlari (push — qurilma kaliti, alohida). */
export const PERSONAL_CHANNEL_IDS = ["realtime", "telegram", "sms"] as const;
export type PersonalChannelId = (typeof PERSONAL_CHANNEL_IDS)[number];

export interface PreferenceItem {
  scope: string;
  channel: string;
  enabled: boolean;
}

/** PATCH bandi: `enabled: null` — yozuvni olib tashlash (sukutga qaytish). */
export interface PreferenceChange {
  scope: string;
  channel: string;
  enabled: boolean | null;
}

export interface NotificationPreferences {
  items: PreferenceItem[];
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** `{ statusCode, message, data }` yoki xom javob → yozuvlar (noto'g'ri qatorlar tashlanadi). */
export const normalizePreferences = (payload: unknown): NotificationPreferences => {
  const root = asRecord(payload);
  const data = "data" in root ? asRecord(root.data) : root;
  const raw = Array.isArray(data.items) ? data.items : [];
  const items: PreferenceItem[] = [];
  for (const entry of raw) {
    const row = asRecord(entry);
    if (
      typeof row.scope !== "string" ||
      typeof row.channel !== "string" ||
      typeof row.enabled !== "boolean"
    )
      continue;
    items.push({ scope: row.scope, channel: row.channel, enabled: row.enabled });
  }
  return { items };
};

const find = (items: readonly PreferenceItem[], scope: string, channel: string) =>
  items.find((item) => item.scope === scope && item.channel === channel)?.enabled;

/** Umumiy kanal kaliti yoqiqmi (yozuv yo'q — yoqiq). */
export const isChannelOn = (prefs: NotificationPreferences, channel: PersonalChannelId): boolean =>
  find(prefs.items, PREFERENCE_GLOBAL_SCOPE, channel) !== false;

/** Kategoriya olinadimi (`kategoriya / all`; yozuv yo'q — sukut, «Reklama» ham ilova ichida keladi). */
export const isCategoryOn = (prefs: NotificationPreferences, category: string): boolean =>
  find(prefs.items, category, PREFERENCE_ALL) !== false;

/** Kalit → PATCH bandi: o'chirish — `false`; yoqish — yozuvni olib tashlash (sukut). */
export const channelChange = (channel: PersonalChannelId, on: boolean): PreferenceChange => ({
  scope: PREFERENCE_GLOBAL_SCOPE,
  channel,
  enabled: on ? null : false,
});

export const categoryChange = (category: string, on: boolean): PreferenceChange => ({
  scope: category,
  channel: PREFERENCE_ALL,
  enabled: on ? null : false,
});

/** Optimistik kesh: o'zgarishlarni joriy yozuvlarga qo'llaydi (`null` — yozuv olib tashlanadi). */
export const applyPreferenceChanges = (
  prefs: NotificationPreferences,
  changes: readonly PreferenceChange[],
): NotificationPreferences => {
  let items = [...prefs.items];
  for (const change of changes) {
    items = items.filter(
      (item) => !(item.scope === change.scope && item.channel === change.channel),
    );
    if (change.enabled !== null)
      items.push({ scope: change.scope, channel: change.channel, enabled: change.enabled });
  }
  return { items };
};
