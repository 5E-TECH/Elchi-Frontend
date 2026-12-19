// dizayn-v2: courier-orders-cancelled
import { memo } from "react";
import CourierOrdersTable from "./CourierOrdersTable";
import { isUnsentCancelledOrder, type Order } from "./courierOrdersModel";

type Props = {
  orders: Order[];
  /** Jadval/ro'yxat nomi (karta nomi: «Pochtaga yuborilmagan bekor qilingan buyurtmalar»). */
  label: string;
  busy?: boolean;
  /** Qidiruv matni — mos qism belgilanadi (2026-12-19). */
  searchQuery?: string;
  onRowClick?: (order: Order) => void;
  selectedIds: Set<string>;
  /** Tab bo'yicha tanlangan / jami (pastki panel bilan bir xil) — telefondagi tanlov qatorida. */
  counts?: { selected: number; total: number };
  /** Butun tab shu sahifada — «Barchasini tanlash»; aks holda belgi faqat shu sahifanikini tanlaydi. */
  onePage?: boolean;
  onSelectChange: (id: string, checked: boolean) => void;
  onSelectAll: (checked: boolean) => void;
};

/**
 * «Bekor qilingan» tab (maket `courier-orders-cancelled`): faqat pochtaga hali yuborilmagan bekor
 * buyurtmalar, har biri tanlanadi (pochtaga yuborish uchun), amallar ustuni yo'q.
 */
const CancelledOrdersTable = ({ orders, label, busy, searchQuery, onRowClick, selectedIds, counts, onePage, onSelectChange, onSelectAll }: Props) => (
  <CourierOrdersTable
    variant="cancelled"
    orders={orders.filter(isUnsentCancelledOrder)}
    label={label}
    busy={busy}
    searchQuery={searchQuery}
    onRowClick={onRowClick}
    selection={{ selectedIds, counts, onePage, onSelectChange, onSelectAll }}
  />
);

export default memo(CancelledOrdersTable);
