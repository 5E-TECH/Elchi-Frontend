// dizayn-v2: (maket yo'q) superadmin-products-edit-dialog-barcode, tizim-product-labels
import { useState } from "react";
import { Printer } from "lucide-react";
import type { WarehouseStockRow } from "../../../../entities/warehouse";
import { Button, Dialog, SegmentedControl } from "../../../../shared/ui/primitives";
import { type LabelSize } from "../../../products/model/productLabelPrint";
import { useProductLabelPrint } from "../../../products/model/useProductLabelPrint";
import { LabelCopiesField, LabelPreview } from "../../../products/ui/ProductLabelParts";
import { useWarehouseText } from "../../model/useWarehouseText";

const SIZES: readonly LabelSize[] = ["40x30", "58x40"];

export type StockLabelDialogProps = {
  /** Qoldiq qatori (`product.skuCode` bor). `null` — oyna yopiq. */
  row: WarehouseStockRow | null;
  onClose: () => void;
};

/**
 * «STIKER CHOP ETISH» — ombor «Qoldiq» qatoridan (ega qarori 2026-12-18: «Faqat qoldiq qatorida»; kirimdan keyingi
 * taklif yo'q). Mahsulot tahrirlash oynasidagi bilan bir xil: stiker ko'rinishi, «Soni» (1…500, yoziladi) va o'lcham
 * (termal 40×30 · 58×40 mm) — `printProductLabels` (Elchi kodi `ELC-P-…`, market nomi). Chop etish oynasi ochilsa —
 * bu oyna yopiladi; brauzer to'sgan bo'lsa xabar chiqadi va oyna qoladi.
 */
export const StockLabelDialog = ({ row, onClose }: StockLabelDialogProps) => {
  const { t } = useWarehouseText();
  const printLabels = useProductLabelPrint();
  const [copies, setCopies] = useState(1);
  const [size, setSize] = useState<LabelSize>("40x30");
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (row && shownFor !== row.stockId) {
    setShownFor(row.stockId);
    setCopies(1);
  }

  const code = row?.product.skuCode ?? null;
  const submit = () => {
    if (!row || !code) return;
    if (printLabels({ name: row.product.name, market: row.market.name, code }, size, copies)) onClose();
  };

  return (
    <Dialog
      open={Boolean(row && code)}
      onClose={onClose}
      size="sm"
      icon={Printer}
      title={t("detail.stock.printLabel")}
      description={
        row
          ? row.market.name
            ? t("detail.stock.labelDialog.description", { name: row.product.name, market: row.market.name })
            : row.product.name
          : undefined
      }
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      formProps={{ noValidate: true }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button type="submit" leftIcon={Printer}>
            {t("detail.stock.labelDialog.submit")}
          </Button>
        </>
      }
    >
      {row && code ? (
        <div className="flex flex-wrap items-center gap-4 rounded-xl bg-sunken p-4">
          <LabelPreview name={row.product.name} market={row.market.name} code={code} />
          <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-3">
            <LabelCopiesField value={copies} onChange={setCopies} />
            <div className="flex flex-col gap-2">
              <span className="text-[13px] text-text-muted">{t("productCode.printSize")}</span>
              <SegmentedControl
                options={SIZES.map((value) => ({ value, label: t(`productCode.sizeShort.${value}`) }))}
                value={size}
                onValueChange={setSize}
                ariaLabel={t("productCode.printSize")}
                size="sm"
              />
            </div>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
};
