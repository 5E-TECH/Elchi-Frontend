/**
 * BILDIRISHNOMA TAFSILOTI (`/inbox/:id`, 2026-12-21, ega: «bildirishnomani bosib uni o'zini to'liq o'qib bo'lmayapti —
 * boshqa joyga yo'naltirvoryapti»). Qo'ng'iroqcha, quti qatori, jonli xabar, push xabari va tizim bildirishnomasi
 * (`public/sw.js`) — hammasi avval SHU xabarni ochadi; havolaga o'tish — tafsilotdagi tugma bilan.
 */
import { KEEP_SHELL_SCROLL } from "../../../shared/lib/shellScrollState";

export const INBOX_PATH = "/inbox";

/** `/inbox/7` (+ quti filtrlari: `?category=order&page=2` — orqaga qaytganda ro'yxat o'sha holatda). */
export const inboxDetailPath = (id: string, search = "") => `${INBOX_PATH}/${encodeURIComponent(id)}${search}`;

/**
 * Quti RO'YXATIDAN ochildi (router `state`): ro'yxat orqada joyida qoladi (skroll sakramaydi), yopilganda — brauzer
 * «Orqaga» si (filtr, sahifa, skroll o'sha holatda). Boshqa joydan (qo'ng'iroqcha boshqa sahifada, xabar, push,
 * to'g'ridan-to'g'ri havola) ochilsa belgi yo'q — yopilganda `/inbox` (`replace`).
 */
export const INBOX_LIST_ORIGIN = { ...KEEP_SHELL_SCROLL, fromInboxList: true } as const;

export const isFromInboxList = (state: unknown): boolean =>
  (state as { fromInboxList?: unknown } | null)?.fromInboxList === true;

/** Quti sahifasi yoki undagi tafsilot (`/inbox`, `/inbox/7`). */
export const isInboxPath = (pathname: string) => pathname === INBOX_PATH || pathname.startsWith(`${INBOX_PATH}/`);

/**
 * Tafsilotga o'tish manzili (qo'ng'iroqcha, jonli xabar va push toastidagi «Ochish», tizim bildirishnomasi bosilishi):
 * odam quti RO'YXATIDA turgan bo'lsa — joriy filtrlar va «ro'yxatdan ochildi» belgisi (orqadagi ro'yxat filtri va
 * skrolli o'zgarmaydi, yopilganda «Orqaga»); boshqa sahifada — faqat `/inbox/:id`.
 */
export const inboxDetailTarget = (
  id: string,
  current: { pathname: string; search: string },
): { to: string; state: typeof INBOX_LIST_ORIGIN | undefined } =>
  current.pathname === INBOX_PATH
    ? { to: inboxDetailPath(id, current.search), state: INBOX_LIST_ORIGIN }
    : { to: inboxDetailPath(id), state: undefined };

/** Havola qutining o'ziga (`/inbox`, `/inbox?…`, `/inbox/7`) — tafsilotda «Ochish» tugmasi ma'nosiz (oyna yopiladi xolos). */
export const isInboxLink = (link: string) => isInboxPath(link.split(/[?#]/, 1)[0]);

/** Tafsilotdagi asosiy tugma matni — havola qayerga olib borsa (`notifications:detail.open.<kind>`). */
export type NotificationOpenKind =
  | "order"
  | "cashbox"
  | "extraCosts"
  | "mail"
  | "courierHold"
  | "cancelled"
  | "default";

const OPEN_KINDS: ReadonlyArray<readonly [RegExp, NotificationOpenKind]> = [
  // `/orders/edit/7` va eski `/orders/7` (routes.tsx yo'naltiradi). Ro'yxat (`/orders?…`) — umumiy «Ochish».
  [/^\/orders\/(?:edit\/)?\d+(?:[/?#]|$)/, "order"],
  [/^\/(?:cash-box|payments)(?:[/?#]|$)/, "cashbox"],
  [/^\/extra-costs(?:[/?#]|$)/, "extraCosts"],
  [/^\/mails(?:[/?#]|$)/, "mail"],
  [/^\/courier-hold(?:[/?#]|$)/, "courierHold"],
  [/^\/new-orders\/cancelled(?:[/?#]|$)/, "cancelled"],
];

/** Havola turi (`isInAppLink` dan o'tgan yo'l uchun); noma'lumi — `default` («Ochish»). */
export const notificationOpenKind = (link: string): NotificationOpenKind =>
  OPEN_KINDS.find(([pattern]) => pattern.test(link))?.[1] ?? "default";

/**
 * Guruhlangan qator (`group_key`): har yangi hodisa matnni yangilaydi va `data.count` ni oshiradi (soatlik chegara
 * ham boshqa hodisalarni shu qatorga qo'shadi). 2 va undan ko'p bo'lsa — son, aks holda `null`.
 */
export const mergedEventCount = (data: Record<string, unknown> | null | undefined): number | null => {
  const raw = data?.count;
  const count = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : Number.NaN;
  return Number.isInteger(count) && count > 1 ? count : null;
};
