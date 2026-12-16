// dizayn-v2: superadmin-orders-detail, manager-orders-detail, courier-orders-detail
import { normalizeOrderStatus, OrderStatusBadge, RETURNED_TO_WAREHOUSE } from "../../../entities/order";
import { StatusBadge, type Tone } from "../../../shared/ui/primitives";
import { normalizeKey } from "../model/describeTrackingEvent";
import { useTrackingStatusLabel } from "../model/useTrackingStatusLabel";

/**
 * Tarixdagi holat belgisi. Registrdagi 13 holat («Marketga topshirildi» — neytral, `PackageCheck`; «Mijoz kutilmoqda» ham —
 * SllBYhnt) — `OrderStatusBadge` (yagona registr). Registrda yo'q ichki holatlar o'z nomi bilan:
 * «Jarayonda», «Tayyor».
 */
const EXTRA_TONES: Record<string, Tone> = {
  processing: "warning",
  completed: "info",
};

export const TrackingStatusBadge = ({ status, warehouseReturn = false }: { status: string; warehouseReturn?: boolean }) => {
  const label = useTrackingStatusLabel();
  // `warehouse_returned` hodisasida `returned_to_market` — «Omborga qaytdi» (BE #936 virtual holati).
  if (warehouseReturn && normalizeOrderStatus(status) === "returned_to_market") {
    return <OrderStatusBadge status={RETURNED_TO_WAREHOUSE} />;
  }
  if (normalizeOrderStatus(status)) return <OrderStatusBadge status={status} />;
  const tone = EXTRA_TONES[normalizeKey(status)];
  if (!tone) return <OrderStatusBadge status={status} />;
  return <StatusBadge tone={tone} label={label(status)} data-order-status={normalizeKey(status)} />;
};
