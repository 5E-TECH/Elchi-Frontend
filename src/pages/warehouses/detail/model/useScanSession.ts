import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  classifyScanCode,
  lookupWarehouseCode,
  normalizeScanCode,
  type WarehouseLookupItem,
} from "../../../../entities/warehouse";
import { getBackendErrorMessage } from "../../../../shared/lib/backendError";
import { getErrorStatus } from "../../../../shared/lib/errorKind";
import { playScanFeedback } from "../../../../shared/lib/scanner/feedback";
import { closeScanner, openScanner } from "../../../../shared/lib/scanner/scannerHost";
import { useScanTarget } from "../../../../shared/lib/scanner/scanTargets";
import { SCANNER_STREAM_MIN_CHARS, useKeyboardScanner } from "../../../../shared/lib/useKeyboardScanner";
import { isScanQtyInput, itemLines, MAX_LINES, scanLinesReducer, type ScanLine } from "./scanLines";

export type ScanSessionOptions = {
  /** Oyna ochiq (skaner tinglaydi, kamera maqsadi faol). */
  open: boolean;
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
    /** Backend kodni rad etdi (400 / 422); berilmasa — `failed`. */
    invalid?: (code: string) => string;
    tooMany: string;
  };
};

/**
 * KIRIM / INVENTARIZATSIYA SKAN SESSIYASI — bitta yo'l: USB skaner (klaviatura kabi, `useKeyboardScanner` — fokus
 * maydonda bo'lmasa), «Mahsulot» maydoni (Enter) va kamera (markaziy skaner oynasi `layer: "dialog"` maqsadi,
 * `formats: "barcodes"` — Trello CO66kcoB: `ELC-P-…` QR stikerlari VA zavod shtrix kodlari — EAN-13, EAN-8, UPC-A,
 * Code128; EAN/UPC nazorat raqami xato bo'lsa kamera kodni qabul qilmaydi). Har kod
 * `GET /warehouses/:id/lookup` ga boradi: bitta mahsulot — qator (+1), bir nechta marketda — tanlov, topilmadi —
 * zavod kodi bo'lsa «Mahsulotga bog'lash», aks holda «topilmadi».
 */
export const useScanSession = ({ open, warehouseId, marketId, camera, messages }: ScanSessionOptions) => {
  const [lines, dispatch] = useReducer(scanLinesReducer, [] as ScanLine[]);
  const [pending, setPending] = useState<string | null>(null);
  const linesRef = useRef(lines);
  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);
  const cameraRequestedRef = useRef(false);
  // Oyna yopilib qolgandan keyin kelgan javob ro'yxatni qayta to'ldirmasin.
  const sessionRef = useRef(0);

  const addItem = useCallback(
    (item: WarehouseLookupItem, options: { resolves?: string; badge?: "linked" } = {}) => {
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

  const lookup = useCallback(
    async (raw: string, options: { badge?: "linked" } = {}) => {
      const code = normalizeScanCode(raw);
      if (!code || !warehouseId) return;
      const session = sessionRef.current;
      setPending(code);
      try {
        const result = await lookupWarehouseCode(warehouseId, code, marketId ?? undefined);
        if (session !== sessionRef.current) return;
        if (result.items.length === 1) {
          addItem(result.items[0], { resolves: code, badge: options.badge });
        } else if (result.items.length > 1) {
          dispatch({ type: "issue", kind: "ambiguous", code, candidates: result.items });
          // Topildi, lekin bir nechta marketda — «Bu ro'yxatda yo'q» noto'g'ri bo'lardi: faqat ohang + ekrandagi tanlov.
          void playScanFeedback("missing", messages.ambiguous(code), undefined, { voice: false });
        } else if (classifyScanCode(code) === "barcode") {
          dispatch({ type: "issue", kind: "unlinked", code });
          void playScanFeedback("missing", messages.unlinked(code), undefined, { voice: "notFound" });
        } else {
          dispatch({ type: "issue", kind: "notFound", code });
          void playScanFeedback("missing", messages.notFound(code), undefined, { voice: "notFound" });
        }
      } catch (error) {
        if (session !== sessionRef.current) return;
        // Ombor e2e №8: backend kodni rad etdi (400 «Elchi mahsulot kodi noto'g'ri») — qayta urinish foydasiz, sabab
        // backend matni bilan; tarmoq / server xatosi — avvalgidek «tekshirib bo'lmadi» va «Qayta urinish».
        const status = getErrorStatus(error);
        if (status === 400 || status === 422) {
          dispatch({ type: "issue", kind: "invalid", code, message: getBackendErrorMessage(error) ?? null });
          void playScanFeedback("error", (messages.invalid ?? messages.failed)(code));
          return;
        }
        dispatch({ type: "issue", kind: "failed", code });
        void playScanFeedback("error", messages.failed(code));
      } finally {
        if (session === sessionRef.current) setPending(null);
      }
    },
    [addItem, marketId, messages, warehouseId],
  );

  // USB skaner: fokus matn maydonida bo'lmasa (maydonda — maydonning o'z Enter'i ishlaydi).
  useKeyboardScanner({
    enabled: open && Boolean(warehouseId),
    onScan: (value) => {
      void lookup(value);
      return true;
    },
  });

  // B06 (ombor e2e): fokus miqdor maydonida bo'lsa ham skan kod sifatida qidiriladi — maydon qiymati skandan oldingi
  // holiga tiklanadi (aks holda kod miqdorga yozilib, 100 000 bo'lib qolardi). Faqat skaner tezligidagi kamida
  // `SCANNER_STREAM_MIN_CHARS` belgilik oqim: odam yozgan son va Enter'iga tegilmaydi.
  useKeyboardScanner({
    enabled: open && Boolean(warehouseId),
    captureEditableTargets: true,
    restoreEditableOnScan: true,
    onScan: (value) => {
      if (!isScanQtyInput(document.activeElement) || value.length < SCANNER_STREAM_MIN_CHARS) return false;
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
    },
    [],
  );

  const openCamera = useCallback(() => {
    cameraRequestedRef.current = openScanner() === "overlay";
  }, []);

  const reset = useCallback(() => {
    sessionRef.current += 1;
    setPending(null);
    dispatch({ type: "reset" });
  }, []);

  return { lines, dispatch, lookup, addItem, pending, openCamera, reset };
};

export type ScanSession = ReturnType<typeof useScanSession>;
