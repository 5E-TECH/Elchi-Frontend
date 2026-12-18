// dizayn-v2: superadmin-products-edit-dialog-barcode, tizim-product-labels
import { useId, useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconButton, TextInput } from "../../../shared/ui/primitives";
import { qrPath } from "../model/productCode";
import { clampLabelCopies, MAX_LABEL_COPIES } from "../model/productLabelPrint";

/**
 * Stiker qismlari — mahsulot tahrirlash oynasidagi «Mahsulot kodi» bo'limi va ombor «Qoldiq» qatoridagi «Stiker chop
 * etish» oynasi bir xil ko'rinish va bir xil «Soni» maydonidan foydalanadi.
 */

/** Stiker ko'rinishi 40×30 mm, haqiqiy o'lchamda (1 mm = 5 px; qog'oz har ikki mavzuda oq). */
export const LabelPreview = ({ name, market, code }: { name: string; market: string | null; code: string }) => {
  const { t } = useTranslation("warehouses");
  const qr = useMemo(() => qrPath(code), [code]);
  const match = /^(ELC-P-?)(\d+)$/i.exec(code);
  return (
    <div
      role="img"
      aria-label={t("productCode.previewLabel", { name, code })}
      className="relative h-[152px] w-[202px] shrink-0 overflow-hidden rounded-lg border border-border-strong bg-on-nav text-nav"
    >
      <span className="absolute left-[7.5px] top-[6px] w-[185px] truncate text-[13.2px] font-bold leading-[14.5px]">
        {name}
      </span>
      {qr ? (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          shapeRendering="crispEdges"
          className="absolute left-[15px] top-[50px] size-[79px] fill-current"
        >
          <path d={qr.path} />
        </svg>
      ) : null}
      {market ? (
        <span className="absolute left-[108.75px] top-[50px] w-[84px] truncate text-[12.35px] font-medium leading-[14px]">
          {market}
        </span>
      ) : null}
      <span className="absolute left-[108.75px] top-[92.75px] w-[84px] truncate text-[12.35px] font-semibold leading-[14px]">
        {match ? match[1].toUpperCase() : ""}
      </span>
      <span className="absolute left-[108.75px] top-[106.75px] w-[84px] truncate text-[19.4px] font-bold leading-[22px] tracking-[.02em]">
        {match ? match[2] : code}
      </span>
    </div>
  );
};

/**
 * «Soni» — stikerlar soni: «−» · son · «+» (ombor kirimidagi miqdor bilan bir xil ko'rinish). Ombor e2e 2026-12-18:
 * avval faqat ± (100 stiker uchun 99 bosish) — endi son yoziladi. Yozish paytida 500 dan katta — darhol 500; bo'sh yoki
 * 0 — fokusdan chiqqanda (yoki Enter) 1. Enter formani (mahsulot oynasini) yubormaydi.
 */
export const LabelCopiesField = ({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) => {
  const { t } = useTranslation("warehouses");
  const labelId = useId();
  const [draft, setDraft] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(String(value));
  }

  const change = (next: number) => {
    const clamped = clampLabelCopies(next);
    setDraft(String(clamped));
    if (clamped !== value) onChange(clamped);
  };

  const type = (raw: string) => {
    if (raw === "") {
      setDraft("");
      return;
    }
    // 1…500 — darhol; 500 dan katta — 500 ga qisiladi; 0 — fokusdan chiqqanda 1.
    if (Number(raw) >= 1) change(Number(raw));
    else setDraft(raw);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-[13px] text-text-muted" id={labelId}>
        {t("productCode.copies")}
      </span>
      <span role="group" aria-labelledby={labelId} className="inline-flex items-center gap-1">
        <IconButton
          size="sm"
          variant="secondary"
          icon={Minus}
          label={t("productCode.copiesDecrease")}
          disabled={disabled || value <= 1}
          onClick={() => change(value - 1)}
        />
        <span className="w-16 shrink-0 max-md:w-[72px]">
          <TextInput
            mode="number"
            value={draft}
            onValueChange={type}
            onBlur={() => change(Number(draft))}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              change(Number(draft));
            }}
            aria-label={t("productCode.copiesInput", { max: MAX_LABEL_COPIES })}
            inputClassName="text-center tabular-nums"
            maxLength={3}
            autoComplete="off"
            data-scanner-ignore=""
            readOnly={disabled}
          />
        </span>
        <IconButton
          size="sm"
          variant="secondary"
          icon={Plus}
          label={t("productCode.copiesIncrease")}
          disabled={disabled || value >= MAX_LABEL_COPIES}
          onClick={() => change(value + 1)}
        />
      </span>
    </div>
  );
};
