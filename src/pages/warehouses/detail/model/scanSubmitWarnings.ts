import { TriangleAlert } from "lucide-react";
import type { ConfirmConsequence, ConfirmOptions } from "../../../../shared/ui/primitives";
import type { WarehouseText } from "../../model/useWarehouseText";
import { largeQtyLines, unresolvedScans, type ScanLine } from "./scanLines";

/** Tasdiqda katta miqdorli qatorlardan nechtasi nomi bilan ko'rsatiladi (qolgani «yana N ta»). */
const LARGE_SHOWN = 5;

/**
 * YUBORISHDAN OLDINGI TASDIQ (ombor auditi №3, №4): ro'yxatda hal qilinmagan skanlar (topilmadi, tekshirib bo'lmadi,
 * «Biroz kuting» …) yoki shubhali katta miqdor (≥ `LARGE_LINE_QTY`, masalan kursor miqdor maydonida qolib skaner
 * kodni songa yozgan) bo'lsa — bitta tasdiq oynasi, har ogohlantirish alohida qator. Hammasi joyida — `null`
 * (tasdiqsiz yuboriladi).
 */
export const scanSubmitWarnings = (
  lines: readonly ScanLine[],
  variant: "stockIn" | "inventory",
  text: WarehouseText,
): ConfirmOptions | null => {
  const { t } = text;
  const scans = unresolvedScans(lines);
  const large = largeQtyLines(lines);
  if (scans === 0 && large.length === 0) return null;

  const consequences: ConfirmConsequence[] = [];
  if (scans > 0) {
    consequences.push({
      tone: "warning",
      text: t(`scan.confirm.${variant}.unresolved`, { count: scans, value: text.number(scans) }),
      hint: t(`scan.confirm.${variant}.unresolvedHint`),
    });
  }
  for (const line of large.slice(0, LARGE_SHOWN)) {
    consequences.push({
      tone: "warning",
      text: t("scan.confirm.large", { name: line.product.name, value: text.pcs(line.qty) }),
      hint: t("scan.confirm.largeHint"),
    });
  }
  if (large.length > LARGE_SHOWN) {
    const rest = large.length - LARGE_SHOWN;
    consequences.push({ tone: "warning", text: t("scan.confirm.largeMore", { count: rest, value: text.number(rest) }) });
  }

  return {
    title: t("scan.confirm.title"),
    icon: TriangleAlert,
    iconTone: "warning",
    description: t(`scan.confirm.${variant}.description`),
    consequences,
    confirmLabel: t(`scan.confirm.${variant}.confirm`),
    cancelLabel: t("scan.confirm.cancel"),
  };
};
