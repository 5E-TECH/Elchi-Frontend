import type { TFunction } from "i18next";
import { readBackendRejection } from "../../shared/lib/backendReason";
import { formatOrderIdRef } from "../../shared/lib/orderNumber";

/**
 * BOSH OFIS QOLDIG'I (Trello ZQ5cb1KC, 2-bosqich).
 *
 * TC8: Bosh ofis pochtani jo'natganda ba'zi posilka skanerlanmay HQ'da qoldirilgan (`post_left_behind`), lekin u
 * qopda filialga yetib kelgan. Filial skanerida oddiy qidiruv 403 `order_not_in_your_branch` beradi — shunda
 * `GET hq-leftovers/scan/:token` so'raladi: «Bosh ofisda skanerlanmay qolgan (Pochta №…)», viloyat to'g'ri bo'lsa
 * «Qabul qilish», boshqa bo'lsa qaysi viloyatga tegishli ekani.
 * TC7: bosh sahifadagi «Bosh ofisda qolib ketganlar» soni (`GET hq-leftovers/summary`).
 *
 * Matnlar — `common:hqLeftover.*` (skaner ham, pochta tafsiloti ham, bosh sahifa ham).
 */

/** Skanerdagi Bosh ofis qoldig'i (cheklangan javob — mijoz ma'lumotisiz). */
export interface HqLeftoverScan {
  orderId: string;
  /** «EL-100417» (backend `order_number`, bo'lmasa id'dan). */
  orderNumber: string | null;
  /** Buyurtma qolgan Bosh ofis pochtasi. */
  hqPostId: string | null;
  /** Buyurtma viloyati (pochta viloyati). */
  regionName: string | null;
  /** Buyurtma viloyati — skanerlagan filial viloyati. */
  regionMatch: boolean;
  /** Viloyat mos VA so'rovchi filial menejeri. */
  canReceive: boolean;
}

/** `POST hq-leftovers/scan/:token/receive` natijasi. */
export interface HqLeftoverReceiveResult extends HqLeftoverScan {
  /** `false` — filialga jo'natildi, lekin qabul yozilmadi (kiruvchi pochtadan qabul qilinadi). */
  received: boolean;
  receiveError: string | null;
}

export interface HqLeftoverSummary {
  count: number;
  postsCount: number;
  oldestLeftAt: string | null;
  /** Eng eskisi necha kundan beri turibdi (javob olingan paytga nisbatan; noma'lum — 0). */
  oldestAgeDays: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Qoldiq so'rovlarining rad sabablari (`data.reason`). */
export const HQ_LEFTOVER_REASONS = {
  NOT_FOUND: "hq_leftover_not_found",
  OTHER_REGION: "hq_leftover_other_region",
  MANAGER_ONLY: "hq_leftover_manager_only",
} as const;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const idText = (value: unknown): string | null => {
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  return /^\d+$/.test(text) && !/^0+$/.test(text) ? text : null;
};

const textOf = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

const countOf = (value: unknown): number => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
};

/** Javob `data` si → qoldiq; shakli noto'g'ri bo'lsa `null` (oddiy «begona QR» matni qoladi). */
export const parseHqLeftoverScan = (raw: unknown): HqLeftoverScan | null => {
  const data = asRecord(raw);
  const orderId = idText(data.order_id);
  if (!orderId) return null;
  const region = asRecord(data.region);
  const regionMatch = data.region_match === true;
  return {
    orderId,
    orderNumber: textOf(data.order_number),
    hqPostId: idText(data.hq_post_id),
    regionName: textOf(region.name),
    regionMatch,
    canReceive: regionMatch && data.can_receive === true,
  };
};

export const parseHqLeftoverReceive = (raw: unknown): HqLeftoverReceiveResult | null => {
  const scan = parseHqLeftoverScan(raw);
  if (!scan) return null;
  const data = asRecord(raw);
  return { ...scan, received: data.received === true, receiveError: textOf(data.receive_error) };
};

export const parseHqLeftoverSummary = (raw: unknown, now: number = Date.now()): HqLeftoverSummary => {
  const data = asRecord(raw);
  const oldestLeftAt = textOf(data.oldest_left_at);
  const oldestAt = oldestLeftAt ? new Date(oldestLeftAt).getTime() : Number.NaN;
  return {
    count: countOf(data.count),
    postsCount: countOf(data.posts_count),
    oldestLeftAt,
    oldestAgeDays: Number.isFinite(oldestAt) ? Math.max(0, Math.floor((now - oldestAt) / DAY_MS)) : 0,
  };
};

/**
 * Skan 403 `order_not_in_your_branch` — Bosh ofis qoldig'i bo'lishi mumkin (faqat shunda qoldiq so'raladi; boshqa
 * filialning buyurtmasi — 404, oddiy «begona QR» matni qoladi).
 */
export const isHqLeftoverCandidate = (error: unknown): boolean => {
  const rejection = readBackendRejection(error);
  return rejection.status === 403 && rejection.reason === "order_not_in_your_branch";
};

/** «№EL-100417». */
export const hqLeftoverRef = (scan: Pick<HqLeftoverScan, "orderId" | "orderNumber">): string =>
  formatOrderIdRef((scan.orderNumber ?? scan.orderId).replace(/^[#№]\s*/u, ""));

export interface HqLeftoverText {
  /** «Bosh ofisda skanerlanmay qolgan». */
  title: string;
  /** «Bu buyurtma Bosh ofisda skanerlanmay qolgan (Pochta №73)». */
  line: string;
  /** Qabul qilinmasa — nega: boshqa viloyat yoki faqat menejer. `null` — «Qabul qilish» bor. */
  blocker: string | null;
}

export const describeHqLeftover = (t: TFunction, scan: HqLeftoverScan): HqLeftoverText => {
  const line = scan.hqPostId
    ? t("common:hqLeftover.line", { postNo: scan.hqPostId })
    : t("common:hqLeftover.lineNoPost");
  let blocker: string | null = null;
  if (!scan.regionMatch) {
    blocker = scan.regionName
      ? t("common:hqLeftover.otherRegion", { region: scan.regionName })
      : t("common:hqLeftover.otherRegionUnknown");
  } else if (!scan.canReceive) {
    blocker = t("common:hqLeftover.managerOnly");
  }
  return { title: t("common:hqLeftover.title"), line, blocker };
};

/** Bitta qator: «Bu buyurtma … (Pochta №73). Tegishli viloyat: Xorazm — …». */
export const hqLeftoverLine = (text: HqLeftoverText): string =>
  text.blocker ? `${text.line}. ${text.blocker}` : text.line;

/** «Qabul qilish» rad javobi → lokal matn (noma'lum sabab — backend matni yoki zaxira). */
export const hqLeftoverReceiveErrorText = (t: TFunction, error: unknown): string => {
  const rejection = readBackendRejection(error);
  if (rejection.reason === HQ_LEFTOVER_REASONS.OTHER_REGION) {
    const region = textOf(asRecord(rejection.details.region).name);
    return region
      ? t("common:hqLeftover.otherRegion", { region })
      : t("common:hqLeftover.otherRegionUnknown");
  }
  if (rejection.reason === HQ_LEFTOVER_REASONS.MANAGER_ONLY) return t("common:hqLeftover.managerOnly");
  if (rejection.reason === HQ_LEFTOVER_REASONS.NOT_FOUND) return t("common:hqLeftover.notFound");
  return rejection.message ?? t("common:hqLeftover.receiveFailed");
};
