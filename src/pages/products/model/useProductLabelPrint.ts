import { useTranslation } from "react-i18next";
import { notify } from "../../../shared/lib/notify";
import { printProductLabels, type LabelSize, type ProductLabel } from "./productLabelPrint";

/**
 * Stiker chop etish (mahsulot tahrirlash oynasi va ombor «Qoldiq» qatori): `printProductLabels` + oyna ochilmasa
 * (brauzer qalqib chiquvchi oynani to'sgan) xabar. `true` — chop etish oynasi ochildi.
 */
export const useProductLabelPrint = () => {
  const { t } = useTranslation("warehouses");
  return (label: ProductLabel, size: LabelSize, copies: number): boolean => {
    const opened = printProductLabels(label, size, copies, t("productCode.printTitle", { code: label.code }));
    if (!opened) {
      notify.error(t("productCode.printBlocked"), { description: t("productCode.printBlockedText") });
    }
    return opened;
  };
};
