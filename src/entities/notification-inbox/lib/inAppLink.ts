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
