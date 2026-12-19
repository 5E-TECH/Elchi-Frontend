import { useState } from "react";
import { getErrorStatus } from "../errorKind";

/**
 * TOPILMAGAN KODNI QISQA ESLAB QOLISH (prod o'lchovi 2026-12-03: QR qidiruvlarining 43% i 404).
 *
 * Operator «Topilmadi» bergan kodni odatda darhol qayta skanerlaydi — ilgari har qayta skan yana serverga borardi va
 * javob ~0,2–2 s kutilardi. Endi server ANIQ «yo'q» degan (404) kod shu sahifada `SCAN_NOT_FOUND_TTL_MS` davomida
 * eslab qolinadi: qayta skan o'sha natijani (matn va ovoz) so'rovsiz, darhol beradi.
 *
 *   - faqat 404: tarmoq uzilishi, vaqt tugashi, 5xx, 429, 403 — natija noma'lum yoki vaqtinchalik, eslab qolinmaydi
 *     (qayta skan — qayta urinish, skan auditi #30/#53/#56);
 *   - muddat birinchi 404 dan sanaladi va qayta skan bilan UZAYMAYDI: buyurtma keyin yaratilishi mumkin;
 *   - qo'lda kiritib yuborilgan kod (`source === "manual"`) — har doim serverga (foydalanuvchi ataylab tekshiryapti);
 *   - xotira sahifaniki (`useScanNotFoundMemory`): sahifa qayta ochilsa, boshqa xodim kirsa — toza.
 *
 * Kalit — chaqiruvchi serverga yuboradigan AYNAN kod (registri bilan): provayder kodlari registrga sezgir.
 */
export const SCAN_NOT_FOUND_TTL_MS = 60_000;

/** Xotirada ko'pi bilan shuncha kod (eng eskisi tushadi). */
const MAX_CODES = 200;

type KnownMiss = { error: unknown };

export type ScanNotFoundMemory = {
  /** Shu kod hozirgina 404 bergan — o'sha xato bilan; aks holda `null`. */
  recall: (code: string) => KnownMiss | null;
  /** Aniq «topilmadi»: 404 xatosi yoki (xatosiz) javobda buyurtma yo'qligi. 404 bo'lmagan xato e'tiborsiz. */
  remember: (code: string, error?: unknown) => void;
  forget: (code: string) => void;
};

export const createScanNotFoundMemory = (ttlMs = SCAN_NOT_FOUND_TTL_MS): ScanNotFoundMemory => {
  const misses = new Map<string, KnownMiss & { until: number }>();

  return {
    recall: (code) => {
      const miss = misses.get(code);
      if (!miss) return null;
      if (Date.now() >= miss.until) {
        misses.delete(code);
        return null;
      }
      return { error: miss.error };
    },
    remember: (code, error) => {
      if (!code || (error !== undefined && getErrorStatus(error) !== 404)) return;
      // Qayta qo'yish — Map tartibida oxiriga (eng eskisi birinchi tushadi).
      misses.delete(code);
      misses.set(code, { error, until: Date.now() + ttlMs });
      if (misses.size > MAX_CODES) misses.delete(misses.keys().next().value as string);
    },
    forget: (code) => {
      misses.delete(code);
    },
  };
};

/** Sahifa (hook) umriga bog'langan xotira — havolasi barqaror. */
export const useScanNotFoundMemory = (): ScanNotFoundMemory => useState(() => createScanNotFoundMemory())[0];
