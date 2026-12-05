import type { Integration } from "../../../entities/integrations";
import type { ConnectionMetrics } from "../../../entities/integrations/metrics";
import type { Tone } from "../../../shared/ui/primitives";
import type { SiteEvent } from "./siteConfig";
import { isSyncEnabled } from "./siteConfig";

/**
 * Sayt holati — ro'yxat, sayt sahifasi va monitor AYNI qoidadan o'qiydi (aks holda bir ekranda «Hammasi yetdi»,
 * boshqasida «Tekshirilmagan» chiqardi).
 */

/** «Status yuborish · 24 soat» ustuni. */
export type SiteSyncKind = "failed" | "ok" | "off" | "untested";

export type SiteSyncSummary = {
  kind: SiteSyncKind;
  delivered: number;
  failed: number;
  queued: number;
  events: number;
};

/**
 *  - `off`      — status yuborish o'chiq (yoki status yo'li sozlanmagan);
 *  - `failed`   — 24 soatda yetmagan status bor;
 *  - `untested` — yoqilgan, lekin sayt hali birorta status olmagan (sinovdan o'tmagan bo'lishi mumkin);
 *  - `ok`       — hammasi yetdi.
 */
export const siteSyncSummary = (
  integration: Pick<Integration, "status_sync_config" | "total_synced_orders" | "last_sync_at">,
  metrics?: Pick<ConnectionMetrics, "delivered" | "failed" | "queued" | "events"> | null,
): SiteSyncSummary => {
  const delivered = Number(metrics?.delivered) || 0;
  const failed = Number(metrics?.failed) || 0;
  const queued = Number(metrics?.queued) || 0;
  const events = Number(metrics?.events) || 0;
  const counts = { delivered, failed, queued, events };
  if (!isSyncEnabled(integration)) return { kind: "off", ...counts };
  if (failed > 0) return { kind: "failed", ...counts };
  const everSent =
    events > 0 || queued > 0 || (Number(integration.total_synced_orders) || 0) > 0 || Boolean(integration.last_sync_at);
  return { kind: everSent ? "ok" : "untested", ...counts };
};

export const SYNC_KIND_TONE: Record<SiteSyncKind, Tone> = {
  failed: "danger",
  ok: "success",
  off: "neutral",
  untested: "warning",
};

/** «Holat» ustuni: faol · nofaol · tayyor emas (market yoki manzil yo'q — skan ro'yxatiga tushmaydi). */
export type SiteReadiness = "active" | "inactive" | "notReady";

export const siteReadiness = (integration: Pick<Integration, "is_active" | "market_id" | "base_url" | "api_url">): SiteReadiness => {
  if (!integration.is_active) return "inactive";
  if (!integration.market_id || !(integration.base_url || integration.api_url)) return "notReady";
  return "active";
};

export const READINESS_TONE: Record<SiteReadiness, Tone> = {
  active: "success",
  inactive: "neutral",
  notReady: "neutral",
};

/** Saytga yuboriladigan hodisa — ton (`docs/DESIGN_SYSTEM.md` §8: sotildi — muvaffaqiyat, bekor — xavf …). */
export const EVENT_TONE: Record<SiteEvent, Tone> = {
  sold: "success",
  canceled: "danger",
  rollback: "warning",
  waiting: "info",
};

/** Backend `action` → hodisa (noma'lum — `null`, xom matn ko'rsatiladi). */
export const eventOf = (action: string | null | undefined): SiteEvent | null => {
  const value = String(action ?? "").toLowerCase();
  if (value === "sold" || value === "canceled" || value === "rollback" || value === "waiting") return value;
  if (value === "cancelled") return "canceled";
  return null;
};
