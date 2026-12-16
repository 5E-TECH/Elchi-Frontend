// dizayn-v2: (maket yo'q) superadmin-warehouse-detail
import { useId, type ReactNode } from "react";
import type { MovementSummary } from "../../../../entities/warehouse";
import { cx } from "../../../../shared/lib/cx";
import { useWarehouseText } from "../../model/useWarehouseText";

const VALUE_TONE = {
  plus: "text-success-fg",
  minus: "text-danger-fg",
  return: "text-warning-fg",
  neutral: "text-text",
} as const;

/**
 * «TARIX» — DAVR JAMI (FE-2, BE #935 `summary`). Filtrlangan butun to'plam bo'yicha (sahifadan qat'i nazar): kirim,
 * chiqim, omborga qaytgan, tuzatish ± (inventarizatsiya va ombordan o'chirish) va sof o'zgarish. Bitta mahsulot tanlanganda — davr boshidagi va
 * oxiridagi qoldiq ham («8 → 9 dona»). Eski backend `summary` bermasa — chizilmaydi.
 */
export const HistorySummary = ({ summary }: { summary: MovementSummary }) => {
  const text = useWarehouseText();
  const { t } = text;
  const titleId = useId();
  const signed = (value: number) => (value === 0 ? text.pcs(0) : text.signedPcs(value));
  const adjust =
    summary.adjustPlus && summary.adjustMinus
      ? `${text.signedPcs(summary.adjustPlus)} / ${text.signedPcs(-summary.adjustMinus)}`
      : summary.adjustMinus
        ? text.signedPcs(-summary.adjustMinus)
        : signed(summary.adjustPlus);
  const items: { key: string; label: string; value: ReactNode; tone: keyof typeof VALUE_TONE }[] = [
    { key: "in", label: t("history.summary.in"), value: signed(summary.in), tone: summary.in ? "plus" : "neutral" },
    { key: "out", label: t("history.summary.out"), value: signed(-summary.out), tone: summary.out ? "minus" : "neutral" },
    {
      key: "returned",
      label: t("history.summary.returned"),
      value: signed(summary.returned),
      tone: summary.returned ? "return" : "neutral",
    },
    { key: "adjust", label: t("history.summary.adjust"), value: adjust, tone: "neutral" },
    {
      key: "net",
      label: t("history.summary.net"),
      value: signed(summary.net),
      tone: summary.net > 0 ? "plus" : summary.net < 0 ? "minus" : "neutral",
    },
  ];
  const balance =
    summary.openingOnHand !== null && summary.closingOnHand !== null
      ? t("history.summary.balance", { from: text.pcs(summary.openingOnHand), to: text.pcs(summary.closingOnHand) })
      : null;
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-2 border-t border-border px-5 py-3 max-md:px-4">
      <h3 id={titleId} className="m-0 text-[13px] font-semibold text-text-muted">
        {t("history.summary.title")}
      </h3>
      <dl className="m-0 grid grid-cols-5 gap-x-4 gap-y-3 max-lg:grid-cols-3 max-md:grid-cols-2">
        {items.map((item) => (
          <div key={item.key} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-[13px] text-text-muted">{item.label}</dt>
            <dd className={cx("m-0 whitespace-nowrap text-base font-semibold tabular-nums", VALUE_TONE[item.tone])}>{item.value}</dd>
          </div>
        ))}
      </dl>
      {balance ? <p className="m-0 text-[13px] text-text">{balance}</p> : null}
    </section>
  );
};
