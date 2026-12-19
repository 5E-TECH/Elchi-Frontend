/**
 * BO'LIM FAYLI (CHUNK) XATOSI (G6F68ti6, 6-band; sekin internet, 6-qadam).
 *
 * Ikki xil sabab, ikki xil davo:
 *  - fayl SERVERDA YO'Q (`ChunkLoadError.missing`): yangi versiya chiqqan, ochiq qolgan tab eski hash'li faylni
 *    so'rayapti. Sahifa BIR MARTA qayta yuklanadi; 30 s ichida takror bo'lsa — yo'q (cheksiz halqa bo'lmasin);
 *  - fayl YETIB KELMADI (internet sekin yoki uzilgan): avval jim qayta uriniladi (`chunkWarmup.ts`), bo'lmasa shu joyda
 *    «Bo'lim yuklanmadi» va «Qayta urinish». Sahifa qayta YUKLANMAYDI: internetsiz paytda qayta yuklash ilovani brauzerning
 *    xato sahifasiga almashtirardi va ochiq forma yo'qolardi.
 * `import()` ning o'zi rad etilsa («Failed to fetch dynamically imported module …», Safari «Importing a module script
 * failed», Firefox «error loading dynamically imported module») brauzer buni eslab qoladi — faqat foydalanuvchi
 * «Qayta urinish» ni bosganda (yoki aloqa qaytganda) sahifa qayta yuklanadi (`shared/ui/ErrorBoundary.tsx`).
 */

/** Bo'lim fayli jim qayta urinishlardan keyin ham yuklanmadi. `missing` — serverda bunday fayl yo'q (yangi versiya). */
export class ChunkLoadError extends Error {
  readonly missing: boolean;

  constructor(url: string, { missing = false, cause }: { missing?: boolean; cause?: unknown } = {}) {
    super(`${missing ? "Chunk not found" : "Chunk load failed"}: ${url}`);
    this.name = "ChunkLoadError";
    this.missing = missing;
    if (cause !== undefined) Object.defineProperty(this, "cause", { value: cause, configurable: true });
  }
}

/** Bo'lim fayli serverda yo'q — yangi versiya chiqqan. `useAppUpdateAvailable` bannerni darhol ko'rsatadi. */
export const CHUNK_MISSING_EVENT = "elchi:chunk-missing";
export const announceMissingChunk = () => window.dispatchEvent(new Event(CHUNK_MISSING_EVENT));

const CHUNK_ERROR_MESSAGE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading (?:CSS )?chunk [\w-]+ failed|Unable to preload CSS/i;

export const isChunkLoadError = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  return name === "ChunkLoadError" || (typeof message === "string" && CHUNK_ERROR_MESSAGE.test(message));
};

const RELOAD_KEY = "elchi:chunk-reload-at";
/** Shu oraliqda ikkinchi qayta yuklash yo'q — yangi versiya ham ochilmasa, odatdagi xato sahifasi. */
export const CHUNK_RELOAD_GUARD_MS = 30_000;

export const isBrowserOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export const isMissingChunkError = (error: unknown) => error instanceof ChunkLoadError && error.missing;

/**
 * Sahifani qayta yuklamasdan, shu joyda qayta urinsa bo'ladimi: fayl `import()` gacha yetib kelmagan (`chunkWarmup.ts`).
 * Aks holda (fayl yo'q yoki brauzer rad etilgan importni eslab qolgan) faqat to'liq qayta yuklash yordam beradi.
 */
export const canRetryChunkInPlace = (error: unknown) => error instanceof ChunkLoadError && !error.missing;

/**
 * Yangi versiya uchun sahifani bir marta qayta yuklaydi. `true` — qayta yuklash boshlandi; `false` — oflayn,
 * yaqinda allaqachon qayta yuklangan yoki `sessionStorage` ishlamaydi (chaqiruvchi odatdagi yo'lni tanlaydi).
 */
export const reloadForNewVersion = (now: number = Date.now()): boolean => {
  if (typeof window === "undefined" || isBrowserOffline()) return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (last && now - last < CHUNK_RELOAD_GUARD_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(now));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
};
