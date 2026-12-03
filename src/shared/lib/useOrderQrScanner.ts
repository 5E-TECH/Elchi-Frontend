import { useCallback, useMemo } from "react";
import { normalizeScannerCandidates } from "./scanToken";
import { useScanTarget, type ScanSource, type ScanTarget } from "./scanner/scanTargets";
import { useKeyboardScanner } from "./useKeyboardScanner";

type OrderQrScannerItem = {
  id: string | number;
  qr_code_token?: string | null;
};

/**
 * KESILGAN KOD (prod o'lchovi 2026-12-03): skanerlangan qiymat ro'yxatdagi AYNAN BITTA buyurtma tokenining bo'lagi —
 * skaner kodning boshi yoki oxirini yo'qotgan. Kamida `minLength` belgi; to'liq token (aniq moslik) bu yerga kelmaydi.
 * Ikki va undan ko'p tokenga to'g'ri kelsa — aniq emas, `null`. Faqat xabar uchun (qabul qilinmaydi): xato moslik
 * zararsiz — «Topilmadi» o'rniga «to'liq o'qilmadi» chiqadi.
 */
export const findPartialTokenMatch = <TOrder extends OrderQrScannerItem>(
  candidates: readonly string[],
  tokens: ReadonlyArray<readonly [token: string, order: TOrder]>,
  minLength: number,
): TOrder | null => {
  for (const candidate of candidates) {
    if (candidate.length < minLength) continue;
    let found: TOrder | null = null;
    let ambiguous = false;
    for (const [token, order] of tokens) {
      if (token === candidate || !token.includes(candidate)) continue;
      if (found && found !== order) {
        ambiguous = true;
        break;
      }
      found = order;
    }
    if (found && !ambiguous) return found;
  }
  return null;
};

type UseOrderQrScannerOptions<TOrder extends OrderQrScannerItem> = {
  orders: TOrder[];
  enabled?: boolean;
  /**
   * Vaqtincha to'xtatish (server amali bajarilmoqda): USB skaner tinglanmaydi, kamera skani e'tiborsiz
   * qoladi, lekin kamera maqsadi OLINMAYDI — ochiq kamera yopilmaydi (`enabled=false` dan farqi shu).
   */
  paused?: boolean;
  minLength?: number;
  captureEditableTargets?: boolean;
  /**
   * USB skaner ro'yxat bo'sh bo'lsa ham tinglaydi (kod `onMissing` ga — serverdan tekshiriladi). Sukut `false`:
   * bo'sh ro'yxatda USB tinglanmaydi (avvalgidek). Qabul ekrani (`new_orderDetail`) — `true`: hammasi qabul
   * qilingandan keyin yoki yangi yaratilgan buyurtma skanerlansa jim yo'qolmasin (skan auditi 2026-11-23).
   */
  keyboardWhenEmpty?: boolean;
  /**
   * `paused` paytida kelgan skan (skan auditi #33/#42). Berilmasa — avvalgidek: USB tinglanmaydi, kamera skani jim
   * tashlanadi. Berilsa — USB ham tinglanadi va skan shu yerga keladi: sahifa «kuting / qayta skanerlang» deb aytadi
   * (ilgari operator javobsiz qolib, kod kadrda turganda takror deb bostirilardi).
   */
  onPausedScan?: (rawValue: string, source: ScanSource) => void;
  onMatch: (order: TOrder, rawValue: string, source: ScanSource) => void;
  onMissing: (rawValue: string, source: ScanSource) => void;
  /**
   * Kesilgan kod (`findPartialTokenMatch`): kod ro'yxatdagi bitta buyurtma tokenining bo'lagi — sahifa «to'liq
   * o'qilmadi — qayta skanerlang» deydi (serverga so'rov yo'q, «Topilmadi» ga kirmaydi). Berilmasa — `onMissing`.
   */
  onPartial?: (order: TOrder, rawValue: string, source: ScanSource) => void;
  /**
   * Kamera (kontekstli markaziy tugma, Trello v1eLN2tV): berilsa hook o'zi skan maqsadini ro'yxatdan
   * o'tkazadi (`useScanTarget`). Kamera o'qigan kod USB bilan AYNAN bir xil moslashdan o'tadi
   * (topildi → `onMatch`, aks holda `onMissing`). Maqsad faqat `enabled=false` bo'lsa yo'q (markaziy tugma
   * universal `/scan` ni ochadi). Ro'yxat bo'shligi (yuklanmoqda, hammasi qabul qilindi, bo'sh market) maqsadni
   * OLMAYDI: kamera ochiq qoladi («Qoldi 0», «Tugatish» ko'rinadi), skan esa `onMissing` ga tushadi.
   */
  camera?: Omit<ScanTarget, "onScan">;
};

export const useOrderQrScanner = <TOrder extends OrderQrScannerItem>({
  orders,
  enabled = true,
  paused = false,
  minLength = 6,
  captureEditableTargets = true,
  keyboardWhenEmpty = false,
  onPausedScan,
  onMatch,
  onMissing,
  onPartial,
  camera,
}: UseOrderQrScannerOptions<TOrder>) => {
  const { orderScanIndex, orderTokens } = useMemo(() => {
    const index = new Map<string, TOrder>();
    const tokens: Array<readonly [string, TOrder]> = [];

    orders.forEach((order) => {
      index.set(String(order.id).toLowerCase(), order);

      const token = order.qr_code_token?.trim();
      if (token) {
        index.set(token.toLowerCase(), order);
        tokens.push([token.toLowerCase(), order]);
      }
    });

    return { orderScanIndex: index, orderTokens: tokens };
  }, [orders]);

  const matchScan = useCallback((rawValue: string, source: ScanSource) => {
    if (paused) {
      if (!onPausedScan) return false;
      onPausedScan(rawValue, source);
      return true;
    }
    const candidates = normalizeScannerCandidates(rawValue, window.location.origin);
    const matchedOrder = candidates
      .map((candidate) => orderScanIndex.get(candidate))
      .find(Boolean);

    if (matchedOrder) {
      onMatch(matchedOrder, rawValue, source);
      return true;
    }

    // USB: qisqa qiymat — maydonga odam yozgan matn, jim. Kamera / qo'lda kiritish esa ataylab berilgan kod —
    // jim qolmaydi, «topilmadi» bo'ladi (aks holda kamera hech qanday javob bermasdi).
    if (source === "keyboard" && rawValue.trim().length < minLength && !rawValue.includes("/scan/")) {
      return false;
    }

    const partialOrder = onPartial ? findPartialTokenMatch(candidates, orderTokens, minLength) : null;
    if (partialOrder && onPartial) {
      onPartial(partialOrder, rawValue, source);
      return true;
    }

    onMissing(rawValue, source);
    return true;
  }, [minLength, onMatch, onMissing, onPartial, onPausedScan, orderScanIndex, orderTokens, paused]);

  const handleKeyboardScan = useCallback((rawValue: string) => matchScan(rawValue, "keyboard"), [matchScan]);

  useKeyboardScanner({
    enabled: enabled && (!paused || Boolean(onPausedScan)) && (keyboardWhenEmpty || orders.length > 0),
    captureEditableTargets,
    // Kursor qidiruv maydonida bo'lsa skan matni maydonga ham yozilardi — ro'yxat «hech narsa topilmadi» bo'lib
    // qolardi va keyingi skan unga qo'shilardi. Skan amalga oshgach maydon skandan oldingi holatiga qaytadi.
    restoreEditableOnScan: true,
    onScan: handleKeyboardScan,
  });

  useScanTarget(
    camera && enabled
      ? {
          ...camera,
          onScan: (rawValue, source) => {
            matchScan(rawValue, source);
          },
        }
      : null,
  );
};
