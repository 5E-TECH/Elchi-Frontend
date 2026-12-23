import type { OrderListItem } from "../order/types/order";
import { COURIER_HOLD_DEADLINE_HOURS } from "./courierHold";

/**
 * «LIMITDAN OSHGANLAR» (ega 2026-12-23) — bizning qo'limizda (kuryerda, filialda, Bosh ofisda, pochtada
 * ketayotgani ham) ruxsat etilgan muddatdan ko'p turgan HAMMA ochiq buyurtma. Avvalgi «Kuryerdagi buyurtmalar»
 * (onXzDc5n) faqat kuryer qo'lidagini ko'rsatardi.
 *
 * API: `GET /orders?overdue=24|48|72&holder=COURIER|BRANCH|HQ` (BE «Limitdan oshganlar», ro'yxat, Excel va holat
 * sonlari bir xil). Soat — buyurtma hozirgi joyiga o'tgan paytdan (`last_handover_at`, bo'sh bo'lsa yaratilgan payt).
 * Muddat (limit) — kodda yagona muddat: kuryer muddati 48 soat; filial / HQ uchun alohida muddat yo'q. Ochiq holatlar:
 * qabul qilingan, yo'lda, kutilmoqda, mijoz kutilmoqda, bekor (marketga topshirilmagan), bekor — jo'natilgan.
 *
 * Kim ko'radi (doira backend'da, tokendan): superadmin / admin — hammasi, menejer — o'z filiali, market — o'z marketi
 * (`/orders` sarlavhasidagi tugma). Logist va kuryerga backend ochiq, lekin ularda `/orders` ro'yxati yo'q (kuryer —
 * o'z «Kuryerdagi buyurtmalar» sahifasi). Registrator, operator, market operatori — 403.
 */

export const ORDER_OVERDUE_HOURS = [24, 48, 72] as const;
export type OrderOverdueHours = (typeof ORDER_OVERDUE_HOURS)[number];

/** Tugma shu bilan ochadi — kuryer muddati (backend `ORDER_OVERDUE_DEFAULT_HOURS`). */
export const ORDER_OVERDUE_DEFAULT_HOURS: OrderOverdueHours = COURIER_HOLD_DEADLINE_HOURS as OrderOverdueHours;

export const ORDER_OVERDUE_HOLDERS = ["COURIER", "BRANCH", "HQ"] as const;
export type OrderOverdueHolder = (typeof ORDER_OVERDUE_HOLDERS)[number];

/** URL / API kalitlari (API param bilan bir xil nom). */
export const ORDER_OVERDUE_URL_KEY = "overdue";
export const ORDER_OVERDUE_HOLDER_URL_KEY = "holder";

/** URL'dagi soat → `24 | 48 | 72`; boshqasi — `null` (backend noma'lumiga 400 beradi). */
export const parseOrderOverdueHours = (value: unknown): OrderOverdueHours | null => {
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  if (!/^\d{1,3}$/.test(text)) return null;
  const hours = Number(text);
  return (ORDER_OVERDUE_HOURS as readonly number[]).includes(hours) ? (hours as OrderOverdueHours) : null;
};

/** URL'dagi joy → `COURIER | BRANCH | HQ`; boshqasi yoki bo'sh — `""` (hammasi). */
export const parseOrderOverdueHolder = (value: unknown): OrderOverdueHolder | "" => {
  const text = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (ORDER_OVERDUE_HOLDERS as readonly string[]).includes(text) ? (text as OrderOverdueHolder) : "";
};

const ORDER_OVERDUE_LIST_ROLES = new Set(["superadmin", "admin", "manager", "market"]);

/** `/orders` dagi «Limitdan oshganlar» tugmasi va rejimi (backend `ORDER_OVERDUE_ROLES` ichida, ro'yxati bor rollar). */
export const canViewOrderOverdue = (role: string | null | undefined): boolean =>
  ORDER_OVERDUE_LIST_ROLES.has(String(role ?? "").trim().toLowerCase());

const HOUR_MS = 60 * 60 * 1000;

/** Qatorning hozirgi joyi va u yerda necha to'liq soat (backend bilan bir xil: `last_handover_at` ?? yaratilgan). */
export const orderOverdueHold = (
  order: Pick<OrderListItem, "holder_type" | "last_handover_at" | "createdAt">,
  now: number = Date.now(),
): { holder: OrderOverdueHolder | null; hours: number | null } => {
  const holder = parseOrderOverdueHolder(order.holder_type ?? "") || null;
  const since = order.last_handover_at || order.createdAt;
  const at = since ? new Date(since).getTime() : Number.NaN;
  const hours = Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / HOUR_MS)) : null;
  return { holder, hours };
};
