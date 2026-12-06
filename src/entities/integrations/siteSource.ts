import type { Integration } from "./index";

/**
 * «SAYT» TOIFASI — QR skanerlab buyurtma olinadigan tashqi sayt (Integratsiyalar → «Saytlar» tabi).
 *
 * Backend 2026-12-03 (`category = 'site'`, migratsiya 262): eski saytlar (yangi ustadan `source/marketplace`, eskilari
 * migratsiya 033 sukuti bilan `carrier/cargo`) bitta toifaga o'tkazildi. Shuning uchun endi taxmin qilinmaydi —
 * ilgari «marketi bor har qanday ulanish» (CRM ham) skan ro'yxatiga tushib qolardi.
 */
export const isSiteIntegration = (integration: Pick<Integration, "category">): boolean => integration.category === "site";

/**
 * SKANLASH MUMKIN BO'LGAN SAYT («Qabul va yaratish → Tashqi saytlar»): sayt toifasi, faol va marketga bog'langan —
 * backend buyurtmani `market_id` siz yaratmaydi (400).
 */
export const isExternalSite = (integration: Integration): boolean =>
  isSiteIntegration(integration) && Boolean(integration.is_active) && Boolean(integration.market_id);

/** Sayt skani sahifasi (`pages/new_orders/sites/scan.tsx`). */
export const siteScanPath = (integrationId: string | number): string => `/new-orders/sites/${integrationId}`;

/** Saytdan olingan buyurtmalar (backend 2026-11-25). `null` — noma'lum, 0 EMAS. */
export type ImportedOrders = { total: number; today: number; last_at: string | null };

export const importedOrdersOf = (integration: Pick<Integration, "imported_orders">): ImportedOrders | null =>
  integration.imported_orders ?? null;
