import { CARRIERS_PATH } from "../carrier/carrierLinks";

/** 2-xil yetkazuvchi yaratish formasi (maket `*-integrations-carrier2-new`). */
export const CARRIER2_NEW_PATH = "/integrations/carriers/new";

/** «Turini tanlash» — «Tashqi yetkazuvchilar» tabi, «Yetkazuvchi qo'shish» oynasi ochiq (`?new=1`). */
export const CARRIER_PICK_PATH = `${CARRIERS_PATH}&new=1`;

/** «Boshqa API» — eski kengaytirilgan usta (JSON yo'llar, imzo sozlamalari; shablonsiz `custom`). */
export const LEGACY_CARRIER_WIZARD_PATH = "/integrations/new/carrier";

/** Detal tablari (`?t=`) — maket `*-integrations-carrier2-detail`; «Sozlamalar» — «Tahrirlash» formasi. */
export const DISPATCH_TABS = ["overview", "shipments", "errors", "log", "settlement", "dictionary", "settings"] as const;
export type DispatchTab = (typeof DISPATCH_TABS)[number];
