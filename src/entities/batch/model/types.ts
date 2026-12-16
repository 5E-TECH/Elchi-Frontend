export type BatchStatus = "new" | "on_the_way" | "received" | "cancelled";
export type BatchDirection = "forward" | "return";

export interface BatchBranch {
  id: string;
  name: string;
  code?: string;
  region?: string;
}

export interface BatchOrder {
  id: string;
  qr_code_token?: string | null;
  where_deliver?: "center" | "home" | "address";
  receiver: string;
  phone: string;
  address: string;
  price: number;
  status: string;
  /**
   * «Omborga qaytdi» (BE #936, ega 2026-12-16): backend ko'rinish holati va qaytgan vaqt — o'zgarishsiz uzatiladi,
   * yorliqni `orderDisplayStatus` (entities/order) hal qiladi. Javobda bo'lmasa `undefined`.
   */
  display_status?: string;
  returned_to_warehouse_at?: string;
  /**
   * Ixtiyoriy (qo'shimcha) maydonlar — `GET transfer-batches/:id` dagi `items[].order` (enriched buyurtma):
   * buyurtma yaratilgan vaqt (bo'lmasa — paketga qo'shilgan vaqt), tuman va viloyat nomlari.
   * Javobda bo'lmasa `undefined`.
   */
  created_at?: string;
  district?: string;
  region?: string;
  /** Ixtiyoriy: enriched buyurtmaning market nomi (`items[].order.market.name`); javobda bo'lmasa `undefined`. */
  market?: string;
}

export interface BatchHistoryItem {
  id: string;
  actor: string;
  action: string;
  created_at: string;
  /** Backend matni (`action_label`: «Yaratildi», «Jo'natildi» …) — noma'lum `action` uchun zaxira (3HKvAyhm). */
  label?: string;
}

export interface Batch {
  id: string;
  token: string;
  from_branch: BatchBranch;
  to_branch: BatchBranch;
  direction: BatchDirection;
  orders_count: number;
  total_price: number;
  status: BatchStatus;
  driver?: string;
  driver_phone?: string;
  vehicle_plate?: string;
  request_key?: string;
  created_at: string;
  /**
   * Paketning barcha viloyatlari (nomlari, javobdagi `regions[]`). Filial paketi 2026-11-14 dan umumiy — bitta
   * yo'nalishga bitta paket, ichida bir necha viloyat; `to_branch.region` faqat bitta viloyatli paketda.
   * Javobda bo'lmasa `undefined`.
   */
  regions?: string[];
}

export interface BatchDetail extends Batch {
  orders: BatchOrder[];
  history: BatchHistoryItem[];
}

export interface BatchListParams {
  status?: BatchStatus | "";
  statusRaw?: "PENDING" | "SENT" | "RECEIVED" | "CANCELLED" | "";
  direction?: BatchDirection | "";
  directionRaw?: "FORWARD" | "RETURN" | "";
  sourceBranchId?: string;
  destinationBranchId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface BatchListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BatchListResponse {
  data: Batch[];
  total: number;
  meta: BatchListMeta;
}
