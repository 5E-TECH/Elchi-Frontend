import axios, { type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { isBrowserOffline } from "../lib/chunkError";
import { isRequestAborted, isRequestTimeout } from "../lib/errorKind";
import { API_ENDPOINTS } from "./endpoints";

/**
 * TARMOQ UZILISHLARI JURNALI (2026-12-19, sekin internet rejasi 0-qadam). Kuryer «Internet aloqasi yo'q» desa, qayerda,
 * qanchalik tez-tez va qancha vaqtga uzilgani hech qayerda ko'rinmasdi. Endi javobsiz (`ERR_NETWORK`) yoki vaqti tugagan
 * so'rov telefonda qisqa yozuv qoldiradi; aloqa qaytgach yozuvlar BITTA so'rovda ketadi (`POST /client-errors/network`,
 * gateway jurnalida bitta `client_network` qatori).
 *
 *  - yozuv bitta SO'ROVGA: jim qayta urinishlar (`readRetry.ts`, `actionRetry.ts`) alohida yozilmaydi — `attempts` va
 *    umumiy `ms` da; `result`: `failed` — foydalanuvchi xato oldi, `recovered` — qayta urinish yordam berdi,
 *    `cancelled` — kutilayotganda bekor qilindi (yangi qidiruv, sahifadan chiqish);
 *  - MAXFIYLIK: yo'l faqat shablon (`routeTemplate`) — `API_ENDPOINTS` da bor so'zlardan boshqa har qism `:id`.
 *    So'rov satri, tana, sarlavha, xato matni, id, telefon, ism, token OLINMAYDI;
 *  - hajm: navbatda ko'pi bilan `MAX_EVENTS` yozuv (eskisi tushadi, soni `dropped` da), `MAX_AGE_MS` dan eskisi
 *    yuborilmaydi; to'plamlar orasi kamida `MIN_FLUSH_INTERVAL_MS`;
 *  - foydalanuvchiga hech narsa ko'rinmaydi: yuborish jim (`silentNetworkError`), faqat kirgan foydalanuvchi, javobdan
 *    `FLUSH_DELAY_MS` keyin (endi tiklangan liniyada kuryerning o'z so'rovlari bilan talashmasin);
 *  - server rad etsa (4xx, eski backend 404) — to'plam tashlanadi; javobsiz / 5xx / 429 — navbatga qaytadi;
 *  - telefon o'zini oflayn deb bilgan davr alohida yoziladi (`watchOfflinePeriods`) — bu paytda so'rov yuborilmaydi;
 *  - ishlab chiqishda (`DEV`) o'chiq.
 */
export type OutageKind = "offline" | "network" | "timeout";
export type OutageResult = "failed" | "recovered" | "cancelled";

type StoredOutage = {
  kind: OutageKind;
  method: string;
  route: string;
  result: OutageResult;
  attempts: number;
  ms: number;
  /** `navigator.connection.effectiveType` (Chrome / Android). */
  conn?: string;
  /** Ilova yashirin edi (telefon qulfi, boshqa ilova) — foydalanuvchi bu uzilishni ko'rmagan. */
  background?: true;
  /** Qurilma vaqti — serverga `ago_s` bo'lib ketadi (telefon soati noto'g'ri bo'lishi mumkin). */
  at: number;
};
export type OutageEvent = Omit<StoredOutage, "at"> & { ago_s: number };
export type OutageBatch = { events: OutageEvent[]; dropped?: number };
type Queue = { events: StoredOutage[]; dropped: number };

export const OUTAGE_STORAGE_KEY = "elchi_network_outages";
export const MAX_EVENTS = 30;
export const MAX_AGE_MS = 3 * 24 * 60 * 60_000;
export const FLUSH_DELAY_MS = 10_000;
export const MIN_FLUSH_INTERVAL_MS = 5 * 60_000;
/** Bundan qisqa oflayn davr yozilmaydi («Internet aloqasi yo'q» xabari ham shuncha kutadi). */
export const MIN_OFFLINE_MS = 2_000;
/** Server `ms` ni bir sutkagacha qabul qiladi (kattarog'i butun to'plamni 400 qiladi). */
const MAX_OFFLINE_MS = 24 * 60 * 60_000;

const EFFECTIVE_TYPES = ["slow-2g", "2g", "3g", "4g"];
const METHODS = ["get", "head", "post", "put", "patch", "delete"];

// ─── Yo'l shabloni ────────────────────────────────────────────────────────────

let knownSegments: Set<string> | null = null;

/** `API_ENDPOINTS` dagi o'zgarmas so'zlar (`orders`, `qr-code` …); funksiya yo'llari belgi-argument bilan ochiladi. */
const collectSegments = (node: unknown, into: Set<string>) => {
  if (typeof node === "string") {
    node.split(/[?#]/)[0].split("/").filter(Boolean).forEach((segment) => into.add(segment));
  } else if (typeof node === "function") {
    try {
      collectSegments((node as (...args: string[]) => unknown)("*", "*", "*"), into);
    } catch {
      // Boshqa argument kutadigan yo'l — so'zlari ma'lum emas, `:id` bo'lib ketadi (xavfsiz tomoni).
    }
  } else if (node && typeof node === "object") {
    Object.values(node).forEach((value) => collectSegments(value, into));
  }
  return into;
};

/** So'rov yo'li → shablon: `orders/10064/tracking?x=1` → `orders/:id/tracking`. Noma'lum qism — har doim `:id`. */
export const routeTemplate = (url: string | undefined): string => {
  knownSegments ??= collectSegments(API_ENDPOINTS, new Set<string>());
  const known = knownSegments;
  const path = (url ?? "").replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/)[0];
  const segments = path.split("/").filter(Boolean).slice(0, 8);
  return segments.map((segment) => (segment !== "*" && known.has(segment) ? segment : ":id")).join("/") || ":id";
};

// ─── Navbat (localStorage) ────────────────────────────────────────────────────

const readQueue = (): Queue => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(OUTAGE_STORAGE_KEY) ?? "null") as Partial<Queue> | null;
    return {
      events: Array.isArray(parsed?.events) ? parsed.events : [],
      dropped: typeof parsed?.dropped === "number" ? parsed.dropped : 0,
    };
  } catch {
    return { events: [], dropped: 0 };
  }
};

const writeQueue = ({ events, dropped }: Queue) => {
  const overflow = Math.max(0, events.length - MAX_EVENTS);
  try {
    if (events.length === 0) window.localStorage.removeItem(OUTAGE_STORAGE_KEY);
    else {
      window.localStorage.setItem(
        OUTAGE_STORAGE_KEY,
        JSON.stringify({ events: events.slice(overflow), dropped: dropped + overflow }),
      );
    }
  } catch {
    // Saqlash joyi yopiq yoki to'la — o'lchov yo'qoladi, ilova ishlayveradi.
  }
};

// ─── Yuborish ─────────────────────────────────────────────────────────────────

type Transport = {
  /** To'plamni yuboradi (`api.post`, jim). */
  send: (batch: OutageBatch) => Promise<unknown>;
  /** Kirgan foydalanuvchi bormi — kirish sahifasidagi uzilishlar kirgach ketadi. */
  canSend: () => boolean;
};

let transport: Transport | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lastFlushAt: number | null = null;

export const configureOutageLog = (next: Transport) => {
  transport = next;
};

const shouldKeep = (error: unknown) => {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  return status === undefined || status === 429 || status >= 500;
};

const flush = async () => {
  flushTimer = null;
  if (!transport?.canSend()) return;
  const now = Date.now();
  const queue = readQueue();
  const fresh = queue.events.filter((event) => now - event.at < MAX_AGE_MS);
  // Navbat yuborishdan OLDIN bo'shatiladi: ikkinchi tab shu yozuvlarni takror yubormasin.
  writeQueue({ events: [], dropped: 0 });
  if (fresh.length === 0) return;
  lastFlushAt = now;
  try {
    await transport.send({
      events: fresh.map(({ at, ...event }) => ({ ...event, ago_s: Math.max(0, Math.round((now - at) / 1000)) })),
      ...(queue.dropped > 0 ? { dropped: queue.dropped } : {}),
    });
  } catch (error) {
    if (!shouldKeep(error)) return;
    const current = readQueue();
    writeQueue({ events: [...fresh, ...current.events], dropped: queue.dropped + current.dropped });
  }
};

/** Server javob berdi (aloqa bor) — navbatda yozuv bo'lsa, yuborish rejalashtiriladi. */
const scheduleFlush = () => {
  if (flushTimer || !transport?.canSend() || readQueue().events.length === 0) return;
  const wait = lastFlushAt === null ? 0 : lastFlushAt + MIN_FLUSH_INTERVAL_MS - Date.now();
  flushTimer = setTimeout(() => void flush(), Math.max(FLUSH_DELAY_MS, wait));
};

// ─── Adapterlar ───────────────────────────────────────────────────────────────

/** Yiqilgan urinishlar — ichki adapter yozadi, tashqisi o'qiydi. */
type Trace = { attempts: number; kind: OutageKind | null };
type TracedConfig = InternalAxiosRequestConfig & { _outage?: Trace };

const outageKindOf = (error: unknown): OutageKind | null => {
  if (isRequestTimeout(error)) return "timeout";
  if (!axios.isAxiosError(error) || error.response || error.code !== "ERR_NETWORK" || isRequestAborted(error)) return null;
  return isBrowserOffline() ? "offline" : "network";
};

const effectiveType = () => {
  const type = (navigator as { connection?: { effectiveType?: string } }).connection?.effectiveType;
  return type && EFFECTIVE_TYPES.includes(type) ? type : undefined;
};

const isEnabled = () => !import.meta.env.DEV && typeof window !== "undefined";

const record = (config: TracedConfig, trace: Trace, result: OutageResult, startedAt: number) => {
  const method = (config.method ?? "get").toLowerCase();
  if (!trace.kind || !METHODS.includes(method)) return;
  enqueue({
    kind: trace.kind,
    method,
    route: routeTemplate(config.url),
    result,
    attempts: trace.attempts,
    ms: Date.now() - startedAt,
  });
};

type OutageFacts = Pick<StoredOutage, "kind" | "method" | "route" | "result" | "attempts" | "ms">;

const enqueue = (facts: OutageFacts) => {
  const conn = effectiveType();
  const queue = readQueue();
  const now = Date.now();
  queue.events.push({
    ...facts,
    attempts: Math.min(facts.attempts, 50),
    ms: Math.max(0, Math.round(facts.ms)),
    ...(conn ? { conn } : {}),
    ...(document.visibilityState === "hidden" ? { background: true as const } : {}),
    at: now,
  });
  writeQueue(queue);
};

/** Ilova bo'limining fayli (chunk) yetib kelmadi yoki qayta urinishda keldi — fayl nomi yozilmaydi (`assets`). */
export const recordChunkOutage = (outage: Pick<StoredOutage, "kind" | "result" | "attempts" | "ms">) => {
  if (isEnabled()) enqueue({ ...outage, method: "get", route: "assets" });
};

/**
 * TELEFON OFLAYN BO'LGAN DAVR (`device`). Brauzer oflaynligida React Query yangi o'qish so'rovini yubormaydi
 * (`networkMode: "online"`) — yiqilgan so'rov yo'q, yuqoridagi yozuvlarga bunday uzilish tushmaydi. Shuning uchun davrning
 * o'zi yoziladi: `ms` — ilova EKRANDA turgan vaqt (qulflangan telefon tunda soatlab «uzilgan» bo'lib ko'rinmasin).
 * {@link MIN_OFFLINE_MS} dan qisqasi (Wi-Fi ↔ mobil almashishi) yozilmaydi. Yo'lda yiqilgan so'rov alohida yozuvda ham bo'ladi.
 */
export const watchOfflinePeriods = () => {
  if (typeof window === "undefined") return () => undefined;
  let offline = false;
  let seenMs = 0;
  let visibleSince: number | null = null;

  const pause = () => {
    if (visibleSince !== null) seenMs += Date.now() - visibleSince;
    visibleSince = null;
  };
  const resume = () => {
    if (offline && visibleSince === null && document.visibilityState !== "hidden") visibleSince = Date.now();
  };
  const onOffline = () => {
    offline = true;
    resume();
  };
  const onOnline = () => {
    if (!offline) return;
    pause();
    const ms = seenMs;
    offline = false;
    seenMs = 0;
    if (isEnabled() && ms >= MIN_OFFLINE_MS) {
      enqueue({ kind: "offline", method: "get", route: "device", result: "recovered", attempts: 1, ms: Math.min(ms, MAX_OFFLINE_MS) });
    }
  };
  const onVisibility = () => (document.visibilityState === "hidden" ? pause() : resume());

  if (isBrowserOffline()) onOffline();
  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.removeEventListener("offline", onOffline);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisibility);
  };
};

/** ICHKI qavat (eng asl adapter ustida): har haqiqiy urinishni sanaydi va yiqilgan urinish turini eslab qoladi. */
export const withOutageTrace = (base: AxiosAdapter): AxiosAdapter =>
  async (config) => {
    const trace = (config as TracedConfig)._outage;
    if (!trace) return base(config);
    trace.attempts += 1;
    try {
      return await base(config);
    } catch (error) {
      trace.kind = outageKindOf(error) ?? trace.kind;
      throw error;
    }
  };

/** TASHQI qavat (qayta urinish adapterlari ustida): so'rov tugagach uzilish bo'lgan bo'lsa — bitta yozuv. */
export const withOutageLog = (base: AxiosAdapter): AxiosAdapter =>
  async (rawConfig) => {
    if (!isEnabled() || rawConfig.url === API_ENDPOINTS.CLIENT_NETWORK) return base(rawConfig);
    const config = rawConfig as TracedConfig;
    const trace: Trace = { attempts: 0, kind: null };
    config._outage = trace;
    const startedAt = Date.now();
    try {
      const response = await base(config);
      if (trace.kind) record(config, trace, "recovered", startedAt);
      scheduleFlush();
      return response;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response) {
        // Uzilishdan keyingi javob 4xx/5xx bo'lsa ham aloqa tiklangan.
        if (trace.kind) record(config, trace, "recovered", startedAt);
        scheduleFlush();
      } else if (trace.kind) {
        record(config, trace, axios.isCancel(error) || config.signal?.aborted ? "cancelled" : "failed", startedAt);
      }
      throw error;
    } finally {
      // 401 dan keyin interceptor AYNI sozlamani qayta yuboradi — sanoq yangidan boshlansin.
      delete config._outage;
    }
  };

/** Testlar uchun: yuborish holatini tozalaydi. */
export const resetOutageLogForTests = () => {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  lastFlushAt = null;
  transport = null;
};
