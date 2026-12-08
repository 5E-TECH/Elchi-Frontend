import axios, { AxiosError, AxiosHeaders, CanceledError, type AxiosAdapter, type GenericAbortSignal } from "axios";
import { isBrowserOffline } from "../lib/chunkError";

/**
 * IDEMPOTENT AMALLAR — SEKIN INTERNET (2026-12-07, sekin tarmoq tahlili 2-sabab).
 *
 * `Idempotency-Key` bilan ketadigan va `retryIdempotent: true` belgilangan amal (kuryerning sotish, bekor qilish,
 * qisman sotish) javobi umuman kelmasa (`ERR_NETWORK`: mobil liniya bir necha soniya uzildi, tarmoq almashdi) —
 * adapter AYNI so'rovni (o'sha kalit, o'sha tana) jim qayta yuboradi. Server birinchi urinishni bajargan bo'lsa,
 * saqlangan natijani qaytaradi; bajarmagan bo'lsa — endi bajaradi. Interceptor va oyna BITTA natijani ko'radi.
 *
 *  - qayta urinishlar: `ACTION_NETWORK_RETRY_DELAYS_MS` (2 s, 5 s); brauzer oflayn bo'lsa avval `online` hodisasi
 *    `ACTION_ONLINE_WAIT_MS` gacha kutiladi;
 *  - qayta urinilmaydi: vaqt tugashi (65 s o'tgan — kuryer kutib qolmasin, oynada «natija noma'lum», qayta bosish
 *    xavfsiz), server javobi (4xx/5xx), bekor qilingan so'rov, boshqa kirish (`loginEpoch`), kalitsiz yoki
 *    belgilanmagan so'rov va o'qishlar (ular `readRetry.ts` da).
 */
declare module "axios" {
  interface AxiosRequestConfig {
    /**
     * Javobsiz (`ERR_NETWORK`) amal o'sha `Idempotency-Key` bilan jim qayta yuboriladi (`actionRetry.ts`). Faqat
     * backend kalitni idempotent bajaradigan amallar uchun (kalitsiz so'rovga ta'sir qilmaydi).
     */
    retryIdempotent?: boolean;
  }
}

export const ACTION_NETWORK_RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000];
/** Oflayn brauzerda qayta yuborishdan oldin `online` hodisasini kutish chegarasi. */
export const ACTION_ONLINE_WAIT_MS = 30_000;

type ActionConfig = Parameters<AxiosAdapter>[0] & { _loginEpoch?: number };

export type ActionRetryOptions = {
  /** Joriy kirish davri (`auth/loginEpoch.ts`); so'rov boshqa davrda yuborilgan bo'lsa — qayta yuborilmaydi. */
  getLoginEpoch?: () => number;
};

const isRead = (method: string | undefined) => !method || method === "get" || method === "head";

const hasIdempotencyKey = (config: ActionConfig) => {
  const value = AxiosHeaders.from(config.headers as never).get("Idempotency-Key");
  return typeof value === "string" && value.length > 0;
};

/** Javob umuman kelmadi (vaqt tugashi va bekor qilish emas) — brauzer `ERR_NETWORK`. */
const isNoResponse = (error: unknown) =>
  axios.isAxiosError(error) && !error.response && error.code === AxiosError.ERR_NETWORK;

const wait = (ms: number, signal?: GenericAbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener?.("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener?.("abort", done);
  });

/** Brauzer oflayn bo'lsa — `online` hodisasini (yoki chegarani, yoki bekor qilishni) kutadi. */
const waitForOnline = (ms: number, signal?: GenericAbortSignal) =>
  new Promise<void>((resolve) => {
    if (!isBrowserOffline() || typeof window === "undefined" || signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      signal?.removeEventListener?.("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener("online", done);
    signal?.addEventListener?.("abort", done);
  });

export const withIdempotentActionRetry = (base: AxiosAdapter, options: ActionRetryOptions = {}): AxiosAdapter =>
  async (rawConfig) => {
    const config = rawConfig as ActionConfig;
    if (config.retryIdempotent !== true || isRead(config.method) || !hasIdempotencyKey(config)) {
      return base(config);
    }

    const epochChanged = () =>
      Boolean(options.getLoginEpoch && config._loginEpoch !== undefined && config._loginEpoch !== options.getLoginEpoch());
    let retries = 0;
    for (;;) {
      try {
        return await base(config);
      } catch (error) {
        if (config.signal?.aborted || !isNoResponse(error) || epochChanged()) throw error;
        const delay = ACTION_NETWORK_RETRY_DELAYS_MS[retries++];
        if (delay === undefined) throw error;
        await waitForOnline(ACTION_ONLINE_WAIT_MS, config.signal);
        await wait(delay, config.signal);
        if (config.signal?.aborted) throw new CanceledError(undefined, config);
        if (epochChanged()) throw error;
      }
    }
  };
