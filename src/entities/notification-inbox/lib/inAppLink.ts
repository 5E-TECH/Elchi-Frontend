/**
 * (2026-12-19 tekshiruv FE-8) Bildirishnoma havolasi — FAQAT ilova ichidagi yo'l (`/orders/1`).
 * Qo'ng'iroqcha, quti, toast va push bir xil qoida bilan ochadi: tashqi havola (`https://…`),
 * protokolsiz (`//host`) yoki nisbiy (`orders/1`) yo'l 404 yoki begona saytga olib bormasin.
 */
export const isInAppLink = (link: string | null | undefined): link is string =>
  typeof link === "string" &&
  link.startsWith("/") &&
  !link.startsWith("//") &&
  !link.startsWith("/\\") &&
  !/\s/.test(link);

/** Xavfsiz havola yoki `fallback` (sukut — quti). */
export function toInAppLink(link: string | null | undefined): string;
export function toInAppLink<T>(link: string | null | undefined, fallback: T): string | T;
export function toInAppLink(link: string | null | undefined, fallback: unknown = "/inbox") {
  return isInAppLink(link) ? link : fallback;
}

/**
 * `?id=` qiymati — xavfsiz belgilar (`/`, `?`, bo'shliq yo'q), 64 tagacha. Backend id'si raqam; boshqasiga u 400/404
 * qaytaradi va oyna «topilmadi»/xato holatini ko'rsatadi.
 */
export const isInboxNotificationId = (value: string | null | undefined): value is string =>
  typeof value === "string" && /^[\w-]{1,64}$/.test(value);

/** Qutidagi tafsilot oynasi: `/inbox?id=<id>` — havolasiz xabar ham to'liq o'qiladi. */
export const inboxDetailLink = (id: string) => `/inbox?id=${encodeURIComponent(id)}`;
