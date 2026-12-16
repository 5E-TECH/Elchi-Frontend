import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import {
  classifyScanCode,
  lookupWarehouseCode,
  normalizeScanCode,
  type WarehouseLookup,
  type WarehouseLookupItem,
} from "../../../../entities/warehouse";
import { getBackendErrorMessage } from "../../../../shared/lib/backendError";
import { getErrorStatus } from "../../../../shared/lib/errorKind";
import { playScanFeedback } from "../../../../shared/lib/scanner/feedback";
import { closeScanner, openScanner } from "../../../../shared/lib/scanner/scannerHost";
import { useScanTarget } from "../../../../shared/lib/scanner/scanTargets";
import { SCANNER_STREAM_MIN_CHARS, useKeyboardScanner } from "../../../../shared/lib/useKeyboardScanner";
import { issueLines, itemLines, MAX_LINES, scanLinesReducer, type ScanIssueLine, type ScanLine } from "./scanLines";

export type ScanSessionOptions = {
  /** Oyna ochiq (skaner tinglaydi, kamera maqsadi faol). */
  open: boolean;
  /**
   * USB skaner vaqtincha tinglamaydi (oyna ustida boshqa oyna — masalan «Mahsulotga bog'lash»): kursor o'sha oynaning
   * maydonida bo'lsa ham skan kirim ro'yxatiga tushmasin.
   */
  keyboardPaused?: boolean;
  warehouseId: string | null;
  /** Ixtiyoriy market (`lookup?market_id=`): kod qidiruvi shu market mahsulotlari bilan. */
  marketId: string | null;
  /** Kamera oynasi matnlari (maqsad sarlavhasi, kontekst, yo'riqnoma). */
  camera: { id: string; title: string; context?: string; hint?: string };
  /** Natija ovozi va kamera qatori matnlari. */
  messages: {
    added: (name: string) => string;
    notFound: (code: string) => string;
    unlinked: (code: string) => string;
    ambiguous: (code: string) => string;
    failed: (code: string) => string;
    throttled: (code: string) => string;
    /** Backend kodni rad etdi (400 / 422); berilmasa — `failed`. */
    invalid?: (code: string) => string;
    tooMany: string;
  };
};

export type ScanLookupOptions = {
  badge?: "linked";
  /** Qayta urinish (tugma yoki 429 dan keyin o'zi) — yangi skan emas, dona qo'shilmaydi. */
  retry?: boolean;
};

/**
 * USB skaner kodi kamida shuncha belgi (Elchi kodi `ELC-P-1` — 7, EAN-8 — 8). Qisqaroq «skan» — kursor turgan maydonga
 * odam tez yozgan son yoki matn: skan deb olinmaydi, maydonda qoladi.
 */
export const MIN_KEYBOARD_SCAN_LENGTH = SCANNER_STREAM_MIN_CHARS;

/** 429 dan keyin kutish: `Retry-After` bo'lmasa — 10 s; 1 s … 2 daqiqa oralig'ida. */
const THROTTLE_DEFAULT_MS = 10_000;
const THROTTLE_MIN_MS = 1_000;
const THROTTLE_MAX_MS = 120_000;
/** Cheklov tugagach biroz kutib qayta so'raladi (server soati bilan farq). */
const RETRY_SLACK_MS = 300;

/** `Retry-After` (soniya yoki HTTP sana) → kutish, ms. Bo'lmasa yoki yaroqsiz — `THROTTLE_DEFAULT_MS`. */
export const readRetryAfterMs = (error: unknown, now = Date.now()): number => {
  const headers = (error as { response?: { headers?: Record<string, unknown> } } | null)?.response?.headers;
  const raw = headers?.["retry-after"] ?? headers?.["Retry-After"];
  let ms = Number.NaN;
  if (typeof raw === "number" || (typeof raw === "string" && raw.trim() !== "")) {
    const seconds = Number(raw);
    ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(raw)) - now;
  }
  if (!Number.isFinite(ms) || ms <= 0) ms = THROTTLE_DEFAULT_MS;
  return Math.min(THROTTLE_MAX_MS, Math.max(THROTTLE_MIN_MS, Math.ceil(ms)));
};

/**
 * KIRIM / INVENTARIZATSIYA SKAN SESSIYASI — bitta yo'l: USB skaner (klaviatura kabi, `useKeyboardScanner`), «Mahsulot»
 * maydoni (Enter) va kamera (markaziy skaner oynasi `layer: "dialog"` maqsadi, `formats: "barcodes"` — Trello
 * CO66kcoB: `ELC-P-…` QR stikerlari VA zavod shtrix kodlari — EAN-13, EAN-8, UPC-A, Code128; EAN/UPC nazorat raqami
 * xato bo'lsa kamera kodni qabul qilmaydi). Har kod `GET /warehouses/:id/lookup` ga boradi: bitta mahsulot — qator
 * (+1), bir nechta marketda — tanlov, topilmadi — zavod kodi bo'lsa «Mahsulotga bog'lash», aks holda «topilmadi».
 *
 * Ombor auditi 2026-12-12:
 *  - №3 (tez skanerlash): topilgan kod → mahsulot sessiya keshida — bir mahsulotni qayta-qayta skanerlash serverga
 *    bormaydi (gateway limiti 60 so'rov / daqiqa edi); javobi kutilayotgan kod qayta skanerlansa — o'sha so'rov kutiladi.
 *    429 — alohida «Biroz kuting» qatori (`throttled`), cheklov vaqtida yangi so'rov yuborilmaydi, `Retry-After` dan
 *    keyin o'zi qayta tekshiriladi. Har muammo qatori kod skanlari sonini saqlaydi — hal bo'lganda hammasi qo'shiladi.
 *  - №4 (kursor «miqdor» maydonida): USB skaner kursor qayerda bo'lsa ham ushlanadi (`captureEditableTargets`), maydon
 *    skandan oldingi qiymatiga qaytariladi (`restoreEditableOnScan`) — kod miqdorga yozilib 100 000 dona bo'lmaydi.
 *    «Mahsulot» maydoni (`ScanProductField`) o'z Enter'i bilan ishlaydi — `data-scanner-ignore`.
 */
export const useScanSession = ({
  open,
  keyboardPaused = false,
  warehouseId,
  marketId,
  camera,
  messages,
}: ScanSessionOptions) => {
  const [lines, dispatch] = useReducer(scanLinesReducer, [] as ScanLine[]);
  const [pending, setPending] = useState<string | null>(null);
  const linesRef = useRef(lines);
  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);
  const cameraRequestedRef = useRef(false);
  // Oyna yopilib qolgandan keyin kelgan javob ro'yxatni qayta to'ldirmasin.
  const sessionRef = useRef(0);
  /** Topilgan kod → mahsulot (`ombor|market|KOD`): sessiya ichida qayta skan serverga bormaydi. */
  const cacheRef = useRef(new Map<string, WarehouseLookupItem>());
  /** Javobi kutilayotgan so'rovlar — bir kod uchun bitta. */
  const inflightRef = useRef(new Map<string, Promise<WarehouseLookup>>());
  const activeRef = useRef(0);
  /** 429: shu paytgacha yangi so'rov yuborilmaydi (`Date.now()` ms). */
  const cooldownUntilRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lookupRef = useRef<(raw: string, options?: ScanLookupOptions) => Promise<void>>(async () => undefined);

  const cacheKeyOf = useCallback(
    (code: string) => `${warehouseId}|${marketId ?? ""}|${code.toUpperCase()}`,
    [marketId, warehouseId],
  );

  const addItem = useCallback(
    (item: WarehouseLookupItem, options: { resolves?: string; badge?: "linked"; scan?: boolean } = {}) => {
      const isNew = !itemLines(linesRef.current).some((line) => line.key === item.product.id);
      if (isNew && itemLines(linesRef.current).length >= MAX_LINES) {
        void playScanFeedback("error", messages.tooMany, undefined, { voice: "wait" });
        return;
      }
      dispatch({ type: "item", item, ...options });
      // «Qo'shildi»: kirimda ham, inventarizatsiyada ham skan faqat ro'yxatga +1 qo'shadi (tasdiq — alohida tugma).
      void playScanFeedback("success", messages.added(item.product.name), undefined, { voice: "added" });
    },
    [messages],
  );

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
  }, []);

  /** Cheklov tugagach «Biroz kuting» qatorlari bittadan qayta tekshiriladi (yangi skan emas). */
  const scheduleThrottledRetry = useCallback(() => {
    clearRetryTimer();
    const session = sessionRef.current;
    const delay = Math.max(0, cooldownUntilRef.current - Date.now()) + RETRY_SLACK_MS;
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      void (async () => {
        const codes = issueLines(linesRef.current)
          .filter((line) => line.kind === "throttled")
          .map((line) => line.code);
        for (const code of codes) {
          if (session !== sessionRef.current) return;
          await lookupRef.current(code, { retry: true });
        }
      })();
    }, delay);
  }, [clearRetryTimer]);

  const markThrottled = useCallback(
    (code: string, scan: boolean) => {
      const retryInSec = Math.max(1, Math.ceil((cooldownUntilRef.current - Date.now()) / 1000));
      dispatch({ type: "issue", kind: "throttled", code, scan, retryInSec });
      // Skan yo'qolmagan, faqat kutmoqda — xato emas: «topilmadi» kabi ogohlantirish ohangi + «Biroz kuting».
      void playScanFeedback("missing", messages.throttled(code), undefined, { voice: "wait" });
    },
    [messages],
  );

  const lookup = useCallback(
    async (raw: string, options: ScanLookupOptions = {}) => {
      const code = normalizeScanCode(raw);
      if (!code || !warehouseId) return;
      const session = sessionRef.current;
      // Qayta urinish va bog'lashdan keyingi qidiruv — yangi dona emas: muammo qatorining skanlari qo'shiladi.
      const scan = !options.retry && options.badge !== "linked";
      const cacheKey = cacheKeyOf(code);

      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        addItem(cached, { resolves: code, badge: options.badge, scan });
        return;
      }
      if (Date.now() < cooldownUntilRef.current) {
        markThrottled(code, scan);
        if (retryTimerRef.current === null) scheduleThrottledRetry();
        return;
      }

      let request = inflightRef.current.get(cacheKey);
      if (!request) {
        const created = lookupWarehouseCode(warehouseId, code, marketId ?? undefined);
        request = created;
        inflightRef.current.set(cacheKey, created);
        const forget = () => {
          if (inflightRef.current.get(cacheKey) === created) inflightRef.current.delete(cacheKey);
        };
        created.then(forget, forget);
      }

      activeRef.current += 1;
      setPending(code);
      try {
        const result = await request;
        if (session !== sessionRef.current) return;
        if (result.items.length === 1) {
          cacheRef.current.set(cacheKey, result.items[0]);
          addItem(result.items[0], { resolves: code, badge: options.badge, scan });
        } else if (result.items.length > 1) {
          dispatch({ type: "issue", kind: "ambiguous", code, candidates: result.items, scan });
          // Topildi, lekin bir nechta marketda — «Bu ro'yxatda yo'q» noto'g'ri bo'lardi: faqat ohang + ekrandagi tanlov.
          void playScanFeedback("missing", messages.ambiguous(code), undefined, { voice: false });
        } else if (classifyScanCode(code) === "barcode") {
          dispatch({ type: "issue", kind: "unlinked", code, scan });
          void playScanFeedback("missing", messages.unlinked(code), undefined, { voice: "notFound" });
        } else {
          dispatch({ type: "issue", kind: "notFound", code, scan });
          void playScanFeedback("missing", messages.notFound(code), undefined, { voice: "notFound" });
        }
      } catch (error) {
        if (session !== sessionRef.current) return;
        const status = getErrorStatus(error);
        if (status === 429) {
          cooldownUntilRef.current = Math.max(cooldownUntilRef.current, Date.now() + readRetryAfterMs(error));
          markThrottled(code, scan);
          scheduleThrottledRetry();
        } else if (status === 400 || status === 422) {
          // Ombor e2e №8: backend kodni rad etdi (400 «Elchi mahsulot kodi noto'g'ri») — qayta urinish foydasiz, sabab
          // backend matni bilan; tarmoq / server xatosi — avvalgidek «tekshirib bo'lmadi» va «Qayta urinish».
          dispatch({ type: "issue", kind: "invalid", code, scan, message: getBackendErrorMessage(error) ?? null });
          void playScanFeedback("error", (messages.invalid ?? messages.failed)(code));
        } else {
          dispatch({ type: "issue", kind: "failed", code, scan });
          void playScanFeedback("error", messages.failed(code));
        }
      } finally {
        activeRef.current = Math.max(0, activeRef.current - 1);
        if (session === sessionRef.current && activeRef.current === 0) setPending(null);
      }
    },
    [addItem, cacheKeyOf, markThrottled, marketId, messages, scheduleThrottledRetry, warehouseId],
  );
  useLayoutEffect(() => {
    lookupRef.current = lookup;
  }, [lookup]);

  // USB skaner — kursor qayerda bo'lsa ham (miqdor, market qidiruvi): skan matni maydondan olib tashlanadi.
  useKeyboardScanner({
    enabled: open && !keyboardPaused && Boolean(warehouseId),
    captureEditableTargets: true,
    restoreEditableOnScan: true,
    onScan: (value) => {
      if (normalizeScanCode(value).length < MIN_KEYBOARD_SCAN_LENGTH) return false;
      void lookup(value);
      return true;
    },
  });

  // Kamera: oyna maqsadi (sahifanikidan ustun). Kamera ochilgan bo'lsa — oyna yopilganda yopiladi.
  useScanTarget(
    open && warehouseId
      ? {
          id: camera.id,
          layer: "dialog",
          formats: "barcodes",
          title: camera.title,
          context: camera.context,
          hint: camera.hint,
          progress: { done: itemLines(lines).length },
          onScan: (raw) => void lookup(raw),
        }
      : null,
  );
  useEffect(() => {
    if (open || !cameraRequestedRef.current) return;
    cameraRequestedRef.current = false;
    closeScanner();
  }, [open]);
  useEffect(
    () => () => {
      if (cameraRequestedRef.current) closeScanner();
      if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current);
    },
    [],
  );

  const openCamera = useCallback(() => {
    cameraRequestedRef.current = openScanner() === "overlay";
  }, []);

  /**
   * Market tanlandi (bir nechta marketda topilgan kod) — qatordagi skanlar shu mahsulotga qo'shiladi. Ombor e2e
   * 2026-12-16: tanlov oyna ochiq turguncha eslab qolinadi (sessiya keshi) — shu kodning keyingi skanlari so'rovsiz va
   * qayta so'ramasdan shu mahsulotga qo'shiladi. Oyna yopilsa (`reset`) — unutiladi.
   */
  const pickCandidate = useCallback(
    (line: ScanIssueLine, item: WarehouseLookupItem) => {
      cacheRef.current.set(cacheKeyOf(line.code), item);
      addItem(item, { resolves: line.code, scan: false });
    },
    [addItem, cacheKeyOf],
  );

  /** «Qayta urinish» — yangi skan emas. */
  const retry = useCallback((line: ScanIssueLine) => lookup(line.code, { retry: true }), [lookup]);

  const reset = useCallback(() => {
    sessionRef.current += 1;
    clearRetryTimer();
    cacheRef.current.clear();
    setPending(null);
    dispatch({ type: "reset" });
  }, [clearRetryTimer]);

  return { lines, dispatch, lookup, addItem, pickCandidate, retry, pending, openCamera, reset };
};

export type ScanSession = ReturnType<typeof useScanSession>;
