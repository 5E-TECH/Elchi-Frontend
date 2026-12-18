// dizayn-v2: (maket yo'q) superadmin-neworders-create-manual-source
import { memo } from "react";
import { Warehouse } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "../../../shared/ui/primitives/Badge";
import { readFulfillmentSource } from "../model/fulfillment";

/**
 * «Ombordan · <ombor nomi>» — buyurtma viloyat ombori orqali ketadi (6kHnNH9j). Maket yo'q — eng yaqini
 * `superadmin-neworders-create-manual-source` dagi «Yangi buyurtmalar» kartasi: neytral `.el-badge` «Ombordan»;
 * ombor nomi qo'shildi (qaysi filial terib beradi). HQ buyurtmasida hech narsa. Maslahat (`title`) ombor turiga qarab:
 * viloyat ombori yoki Markaziy ombor (`warehouse.kind: HQ`).
 */
export const FulfillmentSourceTag = memo(({ order, className }: { order: unknown; className?: string }) => {
  const { t } = useTranslation("orders");
  const { fromWarehouse, warehouseName, warehouseKind } = readFulfillmentSource(order);
  if (!fromWarehouse) return null;
  const label = warehouseName ? t("fulfillment.tagNamed", { name: warehouseName }) : t("fulfillment.tag");
  // Jadvalda holat ustunini kengaytirib, mijoz/market ustunlarini siqmasin — uzun nom `…` bilan, to'liq matn `title` da.
  return (
    <Badge
      icon={Warehouse}
      data-testid="fulfillment-source-badge"
      // Ombor e2e G bloki: Markaziy ombor buyurtmasida «viloyat omboridan» emas — «Markaziy ombordan».
      title={`${label}. ${t(warehouseKind === "HQ" ? "fulfillment.tagTitleHq" : "fulfillment.tagTitle")}`}
      className={className}
    >
      <span className="max-w-44 truncate">{label}</span>
    </Badge>
  );
});
FulfillmentSourceTag.displayName = "FulfillmentSourceTag";
