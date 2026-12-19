import { SCANNER_KEY_GAP_MS, SCANNER_STREAM_MIN_CHARS } from "../useKeyboardScanner";
import type { ScanSource } from "./scanTargets";

/** Matnning shuncha qismi skaner tezligida yozilgan bo'lsa — skan (bir-ikki sekin belgi skanni buzmaydi). */
const FAST_SHARE = 0.7;

/**
 * SKAN MAYDONIGA KIM YOZDI — USB skanermi yoki odammi?
 *
 * Fokusdagi maydonga USB skaner ham odam ham harf-harf yozadi va Enter bosadi; farqi — tezlik (`SCANNER_KEY_GAP_MS`).
 * Kerak: qo'lda kiritilgan kod har doim serverga boradi (`notFoundMemory`), skanerniki — «hozirgina topilmadi» bo'lsa
 * bormaydi. Nusxa qo'yish va bosishsiz yozadigan skaner — `manual` (shubhada server so'raladi).
 */
export const createFieldScanMeter = () => {
  let last = Number.NEGATIVE_INFINITY;
  let fast = 0;

  return {
    /** Har `keydown` (`event.key`, `event.timeStamp`). */
    key: (key: string, at: number) => {
      if (key.length !== 1) return;
      if (at - last <= SCANNER_KEY_GAP_MS) fast += 1;
      last = at;
    },
    /** Yuborishda — manba; o'lchov yangidan boshlanadi. */
    take: (length: number): Extract<ScanSource, "keyboard" | "manual"> => {
      // Birinchi belgidan oldin oraliq yo'q — u ham hisobga qo'shiladi.
      const streamed = fast + 1;
      last = Number.NEGATIVE_INFINITY;
      fast = 0;
      return streamed >= SCANNER_STREAM_MIN_CHARS && streamed >= length * FAST_SHARE ? "keyboard" : "manual";
    },
  };
};
