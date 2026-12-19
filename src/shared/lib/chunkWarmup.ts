/**
 * BO'LIM FAYLINI JIM QAYTA URINISH BILAN YUKLASH (sekin internet, 6-qadam).
 *
 * Chromium yiqilgan modul yuklanishini sahifa yopilguncha ESLAB QOLADI (2026-12-19 da o'lchandi): internet qaytgach ham
 * o'sha `import()` darhol rad etiladi; bog'liq (umumiy) fayl yiqilgan bo'lsa `?r=1` qo'shish ham yordam bermaydi. Ya'ni
 * `import()` xatosidan KEYIN qayta urinib bo'lmaydi — faqat sahifani qayta yuklash, u esa ochiq formani o'chiradi.
 *
 * Shuning uchun bo'lim fayllari `import()` dan OLDIN oddiy `fetch` bilan olinadi: `fetch` xatosi eslab qolinmaydi, jim
 * qayta uriniladi. Hammasi kelgach `import()` ularni brauzer keshidan oladi (`/assets/*` — 1 yil, immutable), ikkinchi
 * marta yuklanmaydi. Ulanish joyi — Vite'ning dinamik import yordamchisi (`vite.config.ts` → `elchi-chunk-warmup`),
 * shuning uchun hamma `import()` (sahifalar, chop etish, kamera, tarjimalar) shu yo'ldan o'tadi. Dev va testda yo'q.
 *
 * Natija: hammasi tayyor — jim; tarmoq xatosi qolsa — `ChunkLoadError`; fayl serverda yo'q (yangi versiya chiqqan,
 * Cloudflare bunday yo'lga `index.html` qaytaradi) — `ChunkLoadError` `missing: true` bilan va ilovaga xabar
 * (`CHUNK_MISSING_EVENT` → «Ilovaning yangi versiyasi chiqdi» banneri). Sahifa bu yerda HECH QACHON qayta yuklanmaydi.
 */
import { announceMissingChunk, ChunkLoadError, isBrowserOffline } from "./chunkError";

/** Qayta urinishlar orasidagi kutish. `online` hodisasi kelsa — kutilmaydi. */
export const CHUNK_RETRY_DELAYS_MS = [1_000, 3_000, 6_000];
/** Brauzer oflayn desa shuncha urinishdan keyin to'xtaladi (~4 s): «Internet aloqasi yo'q» uzoq kutdirmasin. */
export const CHUNK_OFFLINE_RETRIES = 2;
/** Shuncha vaqt bitta bayt ham kelmasa — osilib qolgan so'rov uziladi va qayta uriniladi. Sekin, lekin kelayotgan fayl uzilmaydi. */
export const CHUNK_STALL_MS = 20_000;
/** Shundan keyin yangi urinish boshlanmaydi. */
export const CHUNK_MAX_WAIT_MS = 45_000;

export type ChunkOutage = {
  kind: "offline" | "network" | "timeout";
  result: "failed" | "recovered";
  attempts: number;
  ms: number;
};

let onOutage: ((outage: ChunkOutage) => void) | null = null;
/** Uzilish hisoboti (`shared/api/outageLog.ts`) — `main.tsx` ulaydi. */
export const setChunkOutageReporter = (reporter: typeof onOutage) => {
  onOutage = reporter;
};

type Trace = { attempts: number; kind: ChunkOutage["kind"] | null };

const ready = new Set<string>();
const inFlight = new Map<string, { trace: Trace; done: Promise<void> }>();

/** Faylni oxirigacha o'qiydi (keshga to'liq tushsin). `false` — serverda bunday fayl yo'q. */
const fetchChunk = async (url: string, bypassCache: boolean): Promise<boolean> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), CHUNK_STALL_MS);
  };
  arm();
  try {
    const response = await fetch(url, {
      credentials: "same-origin",
      signal: controller.signal,
      ...(bypassCache ? { cache: "reload" as const } : {}),
    });
    if (response.status === 404 || response.status === 410) return false;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (!/javascript|ecmascript/i.test(response.headers.get("content-type") ?? "")) return false;
    const reader = response.body?.getReader();
    if (!reader) {
      await response.arrayBuffer();
      return true;
    }
    for (;;) {
      arm();
      const { done } = await reader.read();
      if (done) return true;
    }
  } finally {
    clearTimeout(timer);
  }
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener("online", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    window.addEventListener("online", finish);
  });

const outageKind = (error: unknown): ChunkOutage["kind"] => {
  if (isBrowserOffline()) return "offline";
  return (error as { name?: unknown } | null)?.name === "AbortError" ? "timeout" : "network";
};

const loadWithRetry = async (url: string, trace: Trace): Promise<void> => {
  const startedAt = Date.now();
  for (let retry = 0; ; retry += 1) {
    trace.attempts += 1;
    try {
      // HTML keldi: avval kesh chetlab qayta tekshiriladi — reliz paytida keshga tushib qolgan javob bo'lishi mumkin.
      if ((await fetchChunk(url, false)) || (await fetchChunk(url, true))) return;
      throw new ChunkLoadError(url, { missing: true });
    } catch (error) {
      if (error instanceof ChunkLoadError) throw error;
      trace.kind = outageKind(error);
      const limit = isBrowserOffline() ? CHUNK_OFFLINE_RETRIES : CHUNK_RETRY_DELAYS_MS.length;
      if (retry >= limit || Date.now() - startedAt >= CHUNK_MAX_WAIT_MS) throw new ChunkLoadError(url, { cause: error });
      await wait(CHUNK_RETRY_DELAYS_MS[retry]);
    }
  }
};

/** Sahifaning o'zi allaqachon yuklagan fayl (index.html dagi entry va `modulepreload` lar) — ikkinchi marta so'ralmaydi. */
const isInDocument = (url: string) =>
  document.querySelector(`link[rel="modulepreload"][href="${url}"], script[type="module"][src="${url}"]`) !== null;

const startChunk = (url: string) => {
  const running = inFlight.get(url);
  if (running) return running;
  const trace: Trace = { attempts: 0, kind: null };
  const done = loadWithRetry(url, trace).then(
    () => {
      ready.add(url);
      inFlight.delete(url);
    },
    (error: unknown) => {
      inFlight.delete(url);
      throw error;
    },
  );
  const entry = { trace, done };
  inFlight.set(url, entry);
  return entry;
};

/** Berilgan fayllar brauzer keshiga tushguncha kutadi (parallel, jim qayta urinish bilan). */
export const warmChunks = async (urls: readonly string[]): Promise<void> => {
  const needed = urls.filter((url) => url.endsWith(".js") && !ready.has(url) && !isInDocument(url));
  if (needed.length === 0) return;
  const startedAt = Date.now();
  const entries = needed.map(startChunk);
  const report = (result: ChunkOutage["result"]) => {
    const broken = entries.filter(({ trace }) => trace.kind !== null);
    const kind = broken[0]?.trace.kind;
    if (!kind) return;
    onOutage?.({
      kind,
      result,
      attempts: Math.max(...broken.map(({ trace }) => trace.attempts)),
      ms: Date.now() - startedAt,
    });
  };
  try {
    await Promise.all(entries.map(({ done }) => done));
  } catch (error) {
    if (error instanceof ChunkLoadError && error.missing) announceMissingChunk();
    else report("failed");
    throw error;
  }
  report("recovered");
};

/**
 * Vite bog'liqliksiz bo'lim uchun fayllar ro'yxatini bermaydi (`[]`) — nomi import funksiyasining matnidan olinadi
 * (`()=>import("./uz-orders-X1y2.js")`). Topilmasa — bo'sh ro'yxat: import avvalgidek to'g'ridan-to'g'ri ketadi.
 */
export const ownChunkUrls = (loader: () => unknown, moduleUrl: string): string[] => {
  const name = /import\(\s*["'`]\.\/([^"'`$]+\.js)["'`]\s*\)/.exec(Function.prototype.toString.call(loader))?.[1];
  return name ? [new URL(`./${name}`, moduleUrl).pathname] : [];
};

export const resetChunkWarmupForTests = () => {
  ready.clear();
  inFlight.clear();
  onOutage = null;
};
