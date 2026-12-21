/**
 * Router `state` belgisi: «shu o'tishda shell skrolli joyida qolsin» (`widgets/layout/model/useShellScroll`).
 *
 * Sukut bo'yicha yo'l (`pathname`) o'zgarsa `<main>` tepaga qaytadi. Ro'yxat ustida OYNA bo'lib ochiladigan yo'l
 * (bildirishnoma tafsiloti `/inbox` → `/inbox/7`) da ro'yxat orqada turaveradi — u tepaga sakramasin, oyna yopilganda
 * odam o'sha joyda qolsin. Faqat shunday o'tishda beriladi: `<Link to=… state={KEEP_SHELL_SCROLL}>`.
 */
export const KEEP_SHELL_SCROLL = { keepShellScroll: true } as const;

export const keepsShellScroll = (state: unknown): boolean =>
  (state as { keepShellScroll?: unknown } | null)?.keepShellScroll === true;
