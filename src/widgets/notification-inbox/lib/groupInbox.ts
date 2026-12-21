import type { InboxNotification } from "../../../entities/notification-inbox";
import {
  formatDateLocalized,
  RELATIVE_DAY_LABEL,
  toValidDate,
  type DateLanguage,
} from "../../../shared/lib/formatDateTime";

/** Kun guruhi: `day` — mahalliy kalendar kuni (`YYYY-MM-DD`), sarlavha uchun. */
export type InboxDayGroup = { day: string; items: InboxNotification[] };

export type InboxSections = {
  /** O'qilmaganlar — API tartibida (eng yangisi tepada). */
  unread: InboxNotification[];
  /** O'qilganlar — kunlar bo'yicha (API tartibida, kun chegarasida yangi guruh). */
  earlier: InboxDayGroup[];
  /** «Yangi» va «Avvalgilar» sarlavhalari — ikkalasi ham bor bo'lsagina (bittasi bo'lsa ajratadigan narsa yo'q). */
  showSectionTitles: boolean;
};

const pad2 = (value: number) => String(value).padStart(2, "0");

/** Mahalliy kalendar kuni (`YYYY-MM-DD`); sana yaroqsiz bo'lsa — bo'sh satr (sarlavhasiz guruh). */
export const localDayKey = (value: unknown): string => {
  const date = toValidDate(value);
  return date ? `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` : "";
};

/**
 * Quti SAHIFASINI bo'limlarga ajratadi (2026-12-21): avval o'qilmaganlar («Yangi»), keyin o'qilganlar kunlar bo'yicha
 * («Avvalgilar» → «Bugun», «Kecha», «06.10.2026»). Faqat SHU sahifa ichida: sahifalar orasida qayta tartiblanmaydi
 * (backend `created_at DESC` sahifalaydi), har guruh ichida tartib API'niki.
 */
export const groupInboxPage = (items: readonly InboxNotification[]): InboxSections => {
  const unread: InboxNotification[] = [];
  const earlier: InboxDayGroup[] = [];
  for (const item of items) {
    if (!item.is_read) {
      unread.push(item);
      continue;
    }
    const day = localDayKey(item.created_at);
    const last = earlier.at(-1);
    if (last && last.day === day) last.items.push(item);
    else earlier.push({ day, items: [item] });
  }
  return { unread, earlier, showSectionTitles: unread.length > 0 && earlier.length > 0 };
};

/** Kun sarlavhasi: «Bugun», «Kecha», eskirog'i — «06.10.2026». */
export const inboxDayLabel = (day: string, language: DateLanguage, now: Date = new Date()): string => {
  if (!day) return "";
  if (day === localDayKey(now)) return RELATIVE_DAY_LABEL[language].today;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
  if (day === localDayKey(yesterday)) return RELATIVE_DAY_LABEL[language].yesterday;
  return formatDateLocalized(`${day}T12:00:00`);
};
