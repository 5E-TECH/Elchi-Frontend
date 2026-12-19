import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  incomingOrdersKey,
  incomingSourcesKey,
  receiveTokensInChunks,
  type ReceiveByScanResult,
  type ReceivedOrderBrief,
} from "../../entities/incoming-orders";
import { isOrderReceiveClosedError } from "../../entities/order-intake";
import { getBackendErrorMessage } from "../../shared/lib/backendError";
import { getErrorStatus } from "../../shared/lib/errorKind";
import { formatNumberLocalized } from "../../shared/lib/formatMoney";
import { extractScannerToken, latinizeKeyboardLayout } from "../../shared/lib/scanToken";
import { playScanFeedback } from "../../shared/lib/scanner/feedback";
import { useScanNotFoundMemory } from "../../shared/lib/scanner/notFoundMemory";
import type { ScanSource } from "../../shared/lib/scanner/scanTargets";
import type { ScanMessageData } from "./ui/ScanMessage";

/** Sessiya ro'yxatidagi bitta skan natijasi (yangisi birinchi). */
export type ScanReceiveEntry = {
  key: string;
  tone: ScanMessageData["tone"];
  title: string;
  subtitle?: string;
};

/** Skanerlangan kod → sahifa biladigan posilka nomi va izohi (manba sahifasidagi ro'yxatdan). */
export type DescribeScan = (token: string, raw: string) => { title: string; detail?: string; bag?: string } | null;

type Options = {
  /** Skan qabul qilinmaydi (ruxsat yo'q). */
  enabled: boolean;
  /** Ro'yxatdagi posilka bo'lsa — uning nomi (javobda `received_orders` bo'lmasa ishlatiladi). */
  describe?: DescribeScan;
  /**
   * Skanerlangan kod → serverdagi AYNAN token (ro'yxatdan, rQX8TqRV): backend tokenni registrga sezgir solishtiradi,
   * KATTA harfli yoki kirill tartibida o'qilgan kod ro'yxatdagi asl token bilan yuboriladi. Topilmasa — `null`.
   */
  resolve?: (token: string, raw: string) => string | null;
  /** Qabul shu orada yopildi (409 `ORDER_RECEIVE_CLOSED`) — sahifa «Kun tartibi» holatini qayta o'qisin. */
  onReceiveClosed?: () => void;
  /** Har javobdan keyin (muvaffaqiyat yoki noma'lum natija) — ro'yxatni yangilash uchun. */
  onSettled?: () => void;
};

/** Sessiya ro'yxatida ko'pi bilan shuncha qator (eskisi tushib ketadi). */
const MAX_ENTRIES = 50;

const shortToken = (token: string) => (token.length > 14 ? `${token.slice(0, 12)}…` : token);

const briefTitle = (order: ReceivedOrderBrief) => `№${order.orderNumber ?? order.id}`;
const briefDetail = (order: ReceivedOrderBrief) =>
  [order.customerName, order.districtName].filter(Boolean).join(", ") || undefined;

/**
 * SKANERLASH = QABUL (ega 2026-12-09: «btn bilan emas»).
 *
 * Har skan darhol `POST /orders/external/receive-by-scan` ga ketadi: qop QR'i — qopdagi HAMMA kutayotgan posilka,
 * posilka QR'i — shu posilka. Server qabul qiladi va o'sha zahoti pochtaga taqsimlaydi (`receiveNewOrders`), «Kun
 * tartibi» va filial chegarasini, kunlik chegaraga bo'ysunmaydigan hamkorni o'zi hal qiladi. Ekran hech narsani
 * oldindan belgilamaydi va «Qabul qilish» tugmasi yo'q.
 *
 * SKANLAR NAVBATDA: USB skaner tez, so'rovlar ketma-ket yuboriladi (qop skanidan keyin uning a'zosi skanerlansa —
 * «allaqachon», ikki marta qabul emas). Navbatdagi yoki shu sessiyada qabul qilingan kod qayta yuborilmaydi.
 *
 * NATIJA NOMA'LUM (javob kelmadi / 5xx): server ishni tugatgan bo'lishi mumkin. Kod «qabul qilingan» deb
 * belgilanmaydi — operator qayta skanerlaydi, server esa allaqachon qabul qilinganini «allaqachon» deb qaytaradi.
 *
 * TOPILMADI (`unmatched[].code === "not_found"`): server hozirgina «tizimda yo'q» degan kod qayta skanlansa so'rov
 * ketmaydi — o'sha natija darhol. Qo'lda yuborilgan kod va shu orada ro'yxatga tushgan posilka baribir so'raladi.
 */
export const useScanReceive = ({ enabled, describe, resolve, onReceiveClosed, onSettled }: Options) => {
  const { t, i18n } = useTranslation("common");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const client = useQueryClient();
  const [message, setMessage] = useState<ScanMessageData | null>(null);
  const [entries, setEntries] = useState<ScanReceiveEntry[]>([]);
  const [receivedCount, setReceivedCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const queueRef = useRef<Array<{ token: string; raw: string }>>([]);
  const queuedRef = useRef<Set<string>>(new Set());
  const doneRef = useRef<Set<string>>(new Set());
  const scanNotFound = useScanNotFoundMemory();
  const runningRef = useRef(false);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Har renderdagi eng yangi qayta chaqiruvlar (navbat ishlayotganda eskisi qolib ketmasin).
  const latest = useRef({ describe, resolve, onReceiveClosed, onSettled });
  useEffect(() => {
    latest.current = { describe, resolve, onReceiveClosed, onSettled };
  });

  const value = useCallback((n: number) => formatNumberLocalized(n, { language }), [language]);
  /** Xabardagi nom: ro'yxatdagi posilka bo'lsa «№10263», bo'lmasa token boshi. */
  const labelOf = useCallback((token: string, raw: string) => latest.current.describe?.(token, raw)?.title ?? shortToken(token), []);

  const report = useCallback((entry: Omit<ScanReceiveEntry, "key">, detail?: string) => {
    if (!mountedRef.current) return;
    seqRef.current += 1;
    const key = `scan-${seqRef.current}`;
    setMessage({ tone: entry.tone, text: entry.title, detail: detail ?? entry.subtitle });
    setEntries((prev) => [{ ...entry, key }, ...prev].slice(0, MAX_ENTRIES));
  }, []);

  const applyResult = useCallback(
    (token: string, raw: string, result: ReceiveByScanResult) => {
      const isBag = (result.batchTokens ?? []).includes(token);
      const batch = (result.batches ?? []).find((item) => item.token === token) ?? (isBag ? result.batches?.[0] : undefined);
      const orders = result.receivedOrders ?? [];

      if (result.received > 0) {
        doneRef.current.add(token);
        setReceivedCount((prev) => prev + result.received);
        if (isBag) {
          const size = batch ? (batch.size ?? batch.receivedCount + batch.pendingCount) : null;
          const missing = batch && size !== null ? Math.max(0, size - batch.receivedCount) : 0;
          const title =
            batch && missing > 0
              ? t("incoming.scanReceivedBagPartial", {
                  bag: batch.ref ?? latest.current.describe?.(token, raw)?.bag ?? shortToken(token),
                  arrived: value(batch.receivedCount),
                  size: value(size ?? 0),
                  missing: value(missing),
                })
              : t("incoming.scanReceivedBag", { value: value(result.received) });
          // Chala qop — ogohlantirish ohangi (S5), lekin ibora «Qabul qilindi»: posilkalar baribir qabul qilindi.
          void playScanFeedback(missing > 0 ? "error" : "success", title, undefined, { voice: "received" });
          report({ tone: missing > 0 ? "warn" : "success", title });
          return;
        }
        const known = orders[0] ? { title: briefTitle(orders[0]), detail: briefDetail(orders[0]) } : latest.current.describe?.(token, raw);
        const title =
          result.received === 1
            ? t("incoming.scanReceivedOne", { order: known?.title ?? shortToken(token) })
            : t("incoming.scanReceivedMany", { value: value(result.received) });
        void playScanFeedback("success", title, undefined, { voice: "received" });
        report({ tone: "success", title, subtitle: known?.detail });
        return;
      }

      if ((result.alreadyReceived ?? []).length > 0) {
        doneRef.current.add(token);
        const known = latest.current.describe?.(token, raw);
        const title = `${known?.title ?? shortToken(token)} — ${t("incoming.scanAlready")}`;
        void playScanFeedback("duplicate", title, undefined, { voice: "duplicate" });
        report({ tone: "warn", title });
        return;
      }

      const unknown = result.unmatched.length > 0 && result.unmatched.every((item) => item.code === "not_found");
      if (unknown) scanNotFound.remember(token);
      const reason = unknown
        ? t("incoming.scanNotInSystem")
        : result.unmatched.map((item) => item.reason).filter(Boolean).join("; ");
      const title = `${labelOf(token, raw)} — ${t("incoming.scanNotReceived")}`;
      void playScanFeedback("missing", title, undefined, { voice: "notFound" });
      report({ tone: "error", title, subtitle: reason || undefined });
    },
    [labelOf, report, scanNotFound, t, value],
  );

  const run = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    if (mountedRef.current) setBusy(true);
    try {
      while (queueRef.current.length) {
        const { token, raw } = queueRef.current.shift()!;
        try {
          let result = await receiveTokensInChunks([token]);
          let sent = token;
          // Ro'yxatda yo'q (hamkor posilkasi skanergacha yashirin) va KATTA harf bilan o'qilgan kod: Elchi tokenlari
          // kichik harfli — server topmasa kichik harf bilan bir marta qayta so'raladi (rQX8TqRV).
          const lower = token.toLowerCase();
          if (lower !== token && result.received === 0 && !(result.alreadyReceived ?? []).length) {
            const retry = await receiveTokensInChunks([lower]);
            if (retry.received > 0 || (retry.alreadyReceived ?? []).length) {
              result = retry;
              sent = lower;
            }
          }
          if (sent !== token) doneRef.current.add(token);
          applyResult(sent, raw, result);
          if (result.received > 0) {
            // Qabul qilinganlar buyurtmalarga aylanadi — kiruvchi ro'yxat, manbalar, `/orders` va sonlar.
            void client.invalidateQueries({ queryKey: [incomingOrdersKey] });
            void client.invalidateQueries({ queryKey: [incomingSourcesKey] });
            void client.invalidateQueries({ queryKey: ["orders"] });
            void client.invalidateQueries({ queryKey: ["dashboard"] });
          }
          latest.current.onSettled?.();
        } catch (error) {
          if (isOrderReceiveClosedError(error)) latest.current.onReceiveClosed?.();
          const status = getErrorStatus(error);
          if (!status || status >= 500) {
            const title = `${labelOf(token, raw)} — ${t("incoming.scanUnknown")}`;
            void playScanFeedback("error", title, undefined, { voice: "error" });
            report({ tone: "warn", title, subtitle: getBackendErrorMessage(error) ?? undefined });
            latest.current.onSettled?.();
          } else {
            const reason = getBackendErrorMessage(error) ?? t("incomingReceiveError");
            const title = `${labelOf(token, raw)} — ${t("incoming.scanNotReceived")}`;
            void playScanFeedback("error", title, undefined, { voice: "error" });
            report({ tone: "error", title, subtitle: reason });
          }
        } finally {
          queuedRef.current.delete(token);
        }
      }
    } finally {
      runningRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }, [applyResult, client, labelOf, report, t]);

  const handleScan = useCallback(
    (raw: string, source: ScanSource) => {
      if (!enabled) return;
      const latin = latinizeKeyboardLayout(raw);
      const scanned = extractScannerToken(latin) ?? latin.trim();
      if (!scanned) return;
      const token = latest.current.resolve?.(scanned, raw) ?? scanned;
      if (doneRef.current.has(token)) {
        const known = latest.current.describe?.(token, raw);
        const title = `${known?.title ?? shortToken(token)} — ${t("incoming.scanAlready")}`;
        void playScanFeedback("duplicate", title, undefined, { voice: "duplicate" });
        setMessage({ tone: "warn", text: title });
        return;
      }
      if (queuedRef.current.has(token)) {
        void playScanFeedback("duplicate", t("incoming.scanQueued"), undefined, { voice: "wait" });
        return;
      }
      if (source !== "manual" && !latest.current.describe?.(token, raw) && scanNotFound.recall(token)) {
        const title = `${shortToken(token)} — ${t("incoming.scanNotReceived")}`;
        void playScanFeedback("missing", title, undefined, { voice: "notFound" });
        setMessage({ tone: "error", text: title, detail: t("incoming.scanNotInSystem") });
        return;
      }
      scanNotFound.forget(token);
      queuedRef.current.add(token);
      queueRef.current.push({ token, raw });
      void run();
    },
    [enabled, run, scanNotFound, t],
  );

  return { handleScan, message, entries, receivedCount, busy };
};
