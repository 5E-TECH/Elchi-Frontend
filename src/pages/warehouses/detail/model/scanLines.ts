import type { LookupStock, MarketRef, WarehouseLookupItem, WarehouseProduct } from "../../../../entities/warehouse";

/** Backend chegarasi (`qty`, `counted` — 100 000 dan oshmaydi; bir yuborishda ≤ 200 qator). */
export const MAX_LINE_QTY = 100_000;
export const MAX_LINES = 200;
/**
 * Shubhali katta miqdor (ombor auditi №4): shundan ko'p dona yuborishdan oldin tasdiq so'raladi — kursor «miqdor»
 * maydonida qolib skaner kodni songa yozgan yoki qo'lda ortiqcha nol terilgan bo'lishi mumkin.
 */
export const LARGE_LINE_QTY = 10_000;

/** Hal qilingan qator — mahsulot topildi. `qty` — kirimda qo'shiladigan, inventarizatsiyada sanalgan dona. */
export type ScanItemLine = {
  kind: "item";
  /** Mahsulot id (bir mahsulot — bitta qator). */
  key: string;
  product: WarehouseProduct;
  market: MarketRef;
  /** Shu ombordagi hozirgi qoldiq (`null` — omborda hali yo'q, «0 · yangi»). */
  stock: LookupStock | null;
  qty: number;
  /** «+1 · qayta skan» yoki «Kod bog'landi». */
  badge: "rescan" | "linked" | null;
};

/**
 * Hal qilinmagan skan (yuborilmaydi): `unlinked` — zavod shtrix kodi hech qaysi mahsulotga bog'lanmagan («Mahsulotga
 * bog'lash»), `notFound` — Elchi kodi / matn topilmadi, `ambiguous` — kod bir nechta marketda (marketni tanlash),
 * `failed` — so'rov bajarilmadi (qayta urinish), `throttled` — server so'rovlarni vaqtincha chekladi (429; cheklov
 * tugagach o'zi qayta tekshiriladi), `invalid` — backend kodni rad etdi (400, masalan «Elchi mahsulot kodi noto'g'ri»;
 * ombor e2e №8): qayta urinish foydasiz, backend matni `message` da ko'rsatiladi.
 *
 * `scans` — shu kod necha marta skanerlangan (ombor auditi №3): har skan — bitta jismoniy dona, shuning uchun qator
 * hal bo'lganda (qayta urinish, bog'lash, market tanlash) mahsulotga hammasi qo'shiladi, faqat +1 emas.
 */
export type ScanIssueLine = {
  kind: "unlinked" | "notFound" | "ambiguous" | "failed" | "throttled" | "invalid";
  key: string;
  code: string;
  candidates: WarehouseLookupItem[];
  scans: number;
  /** `throttled`: taxminan necha soniyadan keyin o'zi qayta tekshiriladi (skan paytida hisoblangan). */
  retryInSec: number | null;
  /** `invalid`: backend xabari (bo'lmasa — umumiy matn). */
  message?: string | null;
};

export type ScanLine = ScanItemLine | ScanIssueLine;

export type ScanLinesAction =
  | {
      type: "item";
      item: WarehouseLookupItem;
      /**
       * Qaysi skan shu bilan hal bo'ldi (bog'lash, market tanlash, qayta urinish) — o'sha muammo qatori olinadi va
       * uning skanlari (`scans`) miqdorga qo'shiladi.
       */
      resolves?: string;
      badge?: "linked";
      /**
       * Bu amal yangi skanmi (sukut `true` — +1). Qayta urinish, bog'lash va market tanlash — `false`: yangi dona emas,
       * faqat muammo qatoridagi skanlar qo'shiladi.
       */
      scan?: boolean;
    }
  | {
      type: "issue";
      kind: ScanIssueLine["kind"];
      code: string;
      candidates?: WarehouseLookupItem[];
      /** Yangi skan (sukut `true`) — `scans` +1; qayta urinish (`false`) — skanlar soni o'zgarmaydi. */
      scan?: boolean;
      retryInSec?: number | null;
      /** `invalid`: backend xabari. */
      message?: string | null;
    }
  | { type: "qty"; key: string; qty: number }
  | { type: "remove"; key: string }
  | { type: "reset" };

export const issueKey = (code: string) => `code:${code.toUpperCase()}`;

const clampQty = (qty: number) => Math.min(MAX_LINE_QTY, Math.max(0, Math.trunc(Number.isFinite(qty) ? qty : 0)));

/**
 * Skanlar ro'yxati (kirim va inventarizatsiya). Oxirgi skan — yuqorida (maket «Oxirgi skan — yuqorida»). Bir
 * mahsulotni qayta skanerlash yangi qator emas — miqdor +1 va «+1 · qayta skan» belgisi.
 */
export const scanLinesReducer = (lines: ScanLine[], action: ScanLinesAction): ScanLine[] => {
  switch (action.type) {
    case "item": {
      const key = action.item.product.id;
      const resolvedKey = action.resolves ? issueKey(action.resolves) : null;
      const resolved = resolvedKey
        ? lines.find((line): line is ScanIssueLine => line.kind !== "item" && line.key === resolvedKey)
        : undefined;
      // Muammo qatoridagi skanlar + shu skan (yangi bo'lsa). Kamida 1 — tanlov / bog'lash ham bitta donani qo'shadi.
      const added = Math.max(1, (resolved?.scans ?? 0) + (action.scan === false ? 0 : 1));
      const rest = lines.filter((line) => line.key !== key && line.key !== resolvedKey);
      const existing = lines.find((line): line is ScanItemLine => line.kind === "item" && line.key === key);
      const next: ScanItemLine = existing
        ? {
            ...existing,
            stock: action.item.stock,
            qty: clampQty(existing.qty + added),
            badge: action.badge ?? "rescan",
          }
        : {
            kind: "item",
            key,
            product: action.item.product,
            market: action.item.market,
            stock: action.item.stock,
            qty: clampQty(added),
            badge: action.badge ?? null,
          };
      return [next, ...rest];
    }
    case "issue": {
      const key = issueKey(action.code);
      const previous = lines.find((line): line is ScanIssueLine => line.kind !== "item" && line.key === key);
      const scans = Math.max(1, (previous?.scans ?? 0) + (action.scan === false ? 0 : 1));
      return [
        {
          kind: action.kind,
          key,
          code: action.code,
          candidates: action.candidates ?? [],
          scans,
          retryInSec: action.kind === "throttled" ? (action.retryInSec ?? null) : null,
          ...(action.message ? { message: action.message } : {}),
        },
        ...lines.filter((line) => line.key !== key),
      ];
    }
    case "qty":
      return lines.map((line) =>
        line.kind === "item" && line.key === action.key ? { ...line, qty: clampQty(action.qty), badge: null } : line,
      );
    case "remove":
      return lines.filter((line) => line.key !== action.key);
    case "reset":
      return [];
    default:
      return lines;
  }
};

export const itemLines = (lines: readonly ScanLine[]): ScanItemLine[] =>
  lines.filter((line): line is ScanItemLine => line.kind === "item");

export const issueLines = (lines: readonly ScanLine[]): ScanIssueLine[] =>
  lines.filter((line): line is ScanIssueLine => line.kind !== "item");

export const totalQty = (lines: readonly ScanLine[]) => itemLines(lines).reduce((sum, line) => sum + line.qty, 0);

/** Hal qilinmagan skanlar soni (har kodning hamma skanlari) — yuborishdan oldingi tasdiq uchun. */
export const unresolvedScans = (lines: readonly ScanLine[]) => issueLines(lines).reduce((sum, line) => sum + line.scans, 0);

/** Shubhali katta miqdorli qatorlar (`LARGE_LINE_QTY` dan). */
export const largeQtyLines = (lines: readonly ScanLine[]) => itemLines(lines).filter((line) => line.qty >= LARGE_LINE_QTY);

/**
 * Yuboriladigan tarkibning barmoq izi (`Idempotency-Key` shunga bog'lanadi): qatorlar mahsulot id bo'yicha
 * tartiblanadi — skan tartibi o'zgarsa ham tarkib bir xil.
 */
export const linesFingerprint = (lines: readonly ScanLine[], extra: Record<string, unknown> = {}) =>
  JSON.stringify([
    itemLines(lines)
      .map((line) => [line.key, line.qty] as const)
      .sort(([a], [b]) => a.localeCompare(b)),
    extra,
  ]);
