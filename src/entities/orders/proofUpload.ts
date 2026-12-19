import { useSyncExternalStore } from "react";
import axios from "axios";
import { api, LONG_REQUEST_TIMEOUT_MS } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api/endpoints";
import { compressProofImage } from "../../shared/lib/compressProofImage";
import { ProofUploadCancelledError, ProofUploadInterruptedError } from "../../shared/lib/proofUploadErrors";

/**
 * ISBOT FAYLINI YUKLASH (ega, 2026-12-20: «BeePost'dagidek» — video 80 MB gacha, 5 tagacha fayl).
 *
 * Katta fayl bo'laklab ketadi (bo'lak hajmini server aytadi, 1 MB): internet uzilsa faqat bitta bo'lak qayta
 * yuboriladi. Urinishlar tugasa ham yuborilgani yo'qolmaydi — kuryer tugmani qayta bossa shu fayl to'xtagan joyidan
 * davom etadi. Kichik fayl (siqilgan surat) — avvalgidek bitta so'rovda.
 *
 * Yuklanish foizi va «To'xtatish» fayl obyekti bo'yicha shu yerda turadi: yuklash mutatsiya ichida (`useOrders`),
 * ko'rsatkich esa oynadagi maydonda — ular orasida prop o'tkazilmaydi.
 */
const SMALL_FILE_BYTES = 1024 * 1024;
/** Bo'lak o'tmasa kutish; hammasi tugasa — «internet uzildi», davom ettirish qayta bosish bilan. */
export const CHUNK_RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 20_000, 30_000] as const;

type Session = { id: string; chunkSize: number; total: number; file: File };

const uploadedKeys = new WeakMap<File, Promise<string>>();
const sessions = new WeakMap<File, Session>();
const controllers = new WeakMap<File, AbortController>();
const progress = new WeakMap<File, number>();
const listeners = new Set<() => void>();

const setProgress = (file: File, percent: number | null) => {
  if (percent === null) progress.delete(file);
  else progress.set(file, percent);
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** 0–100; `null` — yuklash boshlanmagan. 100 — fayl serverda. */
export const useProofUploadProgress = (file: File): number | null =>
  useSyncExternalStore(subscribe, () => progress.get(file) ?? null);

export const cancelProofUpload = (file: File) => controllers.get(file)?.abort();

const statusOf = (error: unknown) => (axios.isAxiosError(error) ? error.response?.status : undefined);

/** Javob kelmadi, server band yoki vaqtincha xato — o'sha bo'lakni qayta yuborish foydali. */
const isRetryable = (error: unknown) => {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === undefined || status === 408 || status === 429 || status >= 500;
};

/** Kutish; aloqa qaytsa (`online`) darhol davom etadi. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener("online", done);
    signal.addEventListener("abort", done);
  });

const withRetry = async <T>(signal: AbortSignal, request: () => Promise<T>): Promise<T> => {
  for (let attempt = 0; ; attempt += 1) {
    if (signal.aborted) throw new ProofUploadCancelledError();
    try {
      return await request();
    } catch (error) {
      if (signal.aborted) throw new ProofUploadCancelledError();
      if (!isRetryable(error)) throw error;
      if (attempt >= CHUNK_RETRY_DELAYS_MS.length) throw new ProofUploadInterruptedError();
      await pause(CHUNK_RETRY_DELAYS_MS[attempt], signal);
    }
  }
};

/** Xabarni oynaning o'zi chiqaradi (`actionError.ts`) — global «Internet aloqasi yo'q» har urinishda ochilmaydi. */
const quiet = (signal: AbortSignal) => ({ signal, timeout: LONG_REQUEST_TIMEOUT_MS, silentNetworkError: true });

const readKey = (payload: { data?: { key?: unknown }; key?: unknown } | undefined): string => {
  const key = payload?.data?.key ?? payload?.key;
  if (!key) throw new Error("Proof file upload did not return a key");
  return String(key);
};

const uploadWhole = async (proof: File, file: File, signal: AbortSignal) => {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", "proof");
  const response = await withRetry(signal, () =>
    api.post(API_ENDPOINTS.FILES.UPLOAD, formData, {
      ...quiet(signal),
      onUploadProgress: ({ loaded, total }) =>
        setProgress(proof, Math.min(99, Math.round((loaded / (total || file.size)) * 100))),
    }),
  );
  return readKey(response.data);
};

const startSession = async (file: File, signal: AbortSignal): Promise<Session> => {
  const { data } = await withRetry(signal, () =>
    api.post(
      API_ENDPOINTS.FILES.UPLOADS,
      { file_name: file.name || "isbot", mime_type: file.type, size: file.size },
      quiet(signal),
    ),
  );
  return {
    id: String(data.data.upload_id),
    chunkSize: Number(data.data.chunk_size),
    total: Number(data.data.total_chunks),
    file,
  };
};

const uploadChunks = async (proof: File, session: Session, received: ReadonlySet<number>, signal: AbortSignal) => {
  const { id, chunkSize, total, file } = session;
  const chunkOf = (index: number) => file.slice(index * chunkSize, (index + 1) * chunkSize);
  const indexes = Array.from({ length: total }, (_, index) => index);
  let sent = indexes.filter((index) => received.has(index)).reduce((sum, index) => sum + chunkOf(index).size, 0);
  const show = (extra = 0) => setProgress(proof, Math.min(99, Math.round(((sent + extra) / file.size) * 100)));
  show();
  for (const index of indexes) {
    if (received.has(index)) continue;
    const chunk = chunkOf(index);
    await withRetry(signal, () => {
      const formData = new FormData();
      formData.append("chunk", chunk);
      return api.post(API_ENDPOINTS.FILES.UPLOAD_CHUNK(id, index), formData, {
        ...quiet(signal),
        onUploadProgress: ({ loaded }) => show(Math.min(loaded, chunk.size)),
      });
    });
    sent += chunk.size;
    show();
  }
};

/** Avvalgi urinishdan qolgan seans bo'lsa — faqat yetmagan bo'laklar. Seans eskirgan (404) bo'lsa — boshidan. */
const uploadInChunks = async (proof: File, file: File, signal: AbortSignal): Promise<string> => {
  let session = sessions.get(proof);
  let resume = Boolean(session);
  for (let round = 0; ; round += 1) {
    try {
      if (!session) {
        session = await startSession(file, signal);
        sessions.set(proof, session);
      }
      const { id } = session;
      let received = new Set<number>();
      if (resume) {
        const { data } = await withRetry(signal, () => api.get(API_ENDPOINTS.FILES.UPLOAD_BY_ID(id), quiet(signal)));
        if (data.data.key) return String(data.data.key);
        received = new Set<number>(data.data.received);
      }
      await uploadChunks(proof, session, received, signal);
      const done = await withRetry(signal, () => api.post(API_ENDPOINTS.FILES.UPLOAD_COMPLETE(id), {}, quiet(signal)));
      return readKey(done.data);
    } catch (error) {
      const status = statusOf(error);
      if (round >= 2 || (status !== 404 && status !== 409)) throw error;
      // 404 — seans yo'q, yangisi; 409 — bo'lak yetishmaydi, qaysiligini server aytadi.
      resume = status === 409;
      if (status === 404) {
        session = undefined;
        sessions.delete(proof);
      }
    }
  }
};

/** Uzoq yuklashda telefon ekrani o'chib, brauzer to'xtab qolmasin (qo'llamaydigan brauzerda — hech narsa). */
const keepScreenOn = async () => {
  try {
    return await navigator.wakeLock?.request("screen");
  } catch {
    return undefined;
  }
};

const upload = async (proof: File): Promise<string> => {
  const controller = new AbortController();
  controllers.set(proof, controller);
  setProgress(proof, 0);
  try {
    const file = sessions.get(proof)?.file ?? (await compressProofImage(proof));
    if (file.size <= SMALL_FILE_BYTES) return await uploadWhole(proof, file, controller.signal);
    const lock = await keepScreenOn();
    try {
      return await uploadInChunks(proof, file, controller.signal);
    } finally {
      void lock?.release().catch(() => undefined);
    }
  } finally {
    controllers.delete(proof);
  }
};

/**
 * Bitta fayl — bitta yuklash: amal javobsiz qolib qayta yuborilsa (yoki kuryer qayta bossa) isbot qayta
 * yuklanmaydi va tana o'zgarmaydi — backend o'sha `Idempotency-Key` bilan saqlangan natijani qaytaradi (boshqa
 * fayl kaliti bilan tana boshqacha bo'lib 422 bo'lardi). Yuklash yiqilsa — keyingi urinish davom ettiradi.
 */
export const uploadProofOnce = (proof: File): Promise<string> => {
  const cached = uploadedKeys.get(proof);
  if (cached) return cached;
  const pending = upload(proof);
  uploadedKeys.set(proof, pending);
  pending.then(
    () => setProgress(proof, 100),
    () => {
      uploadedKeys.delete(proof);
      setProgress(proof, null);
    },
  );
  return pending;
};
