// dizayn-v2: courier-orders-all
import { memo } from "react";
import CourierOrdersTable from "./CourierOrdersTable";
import type { Order } from "./courierOrdersModel";

type Props = {
  orders: Order[];
  /** Jadval/ro'yxat nomi (karta nomi: «Barcha buyurtmalar»). */
  label: string;
  busy?: boolean;
  /** Qidiruv matni — mos qism belgilanadi (2026-12-19). */
  searchQuery?: string;
  onRowClick?: (order: Order) => void;
  onDeliver?: (order: Order) => void;
  onCancel?: (order: Order) => void;
  onRestore?: (order: Order) => void;
  /** Qatorda «Qayta tiklash» ko'rsatiladimi (berilmasa — sotilgan/bekor qilingan hammasida). */
  canRestore?: (order: Order) => boolean;
};

/**
 * «Barchasi» tab (maket `courier-orders-all`): faol holatda (yo'ldagi ham — COURIER-SCAN) «Sotish» + «Bekor
 * qilish», sotilgan va
 * bekor qilinganda «Qayta tiklash» (fix3b LC-05: bekor qilinganda faqat posilka hali shu kuryerda
 * bo'lsa — `canRestore`), qolganlarida «—».
 */
const AllOrdersTable = ({
  orders,
  label,
  busy,
  searchQuery,
  onRowClick,
  onDeliver,
  onCancel,
  onRestore,
  canRestore,
}: Props) => (
  <CourierOrdersTable
    variant="all"
    orders={orders}
    label={label}
    busy={busy}
    searchQuery={searchQuery}
    onRowClick={onRowClick}
    onDeliver={onDeliver}
    onCancel={onCancel}
    onRestore={onRestore}
    canRestore={canRestore}
  />
);

export default memo(AllOrdersTable);
