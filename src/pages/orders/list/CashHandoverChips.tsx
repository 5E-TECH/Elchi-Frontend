import { useTranslation } from "react-i18next";
import type { CashHandoverFilter } from "../../../entities/order/types/order";
import { CASH_HANDOVER_FILTERS } from "../../../entities/orders/handover";
import { Pressable } from "../../../shared/ui/primitives";

/** `.el-chip` (`aria-pressed`) — `CancelStageChips` bilan bir retsept; telefonda 44 px. */
const CHIP =
  "inline-flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border border-border-strong bg-surface px-3 " +
  "text-[13px] font-medium text-text transition-[background-color,border-color,color,box-shadow] duration-150 " +
  "motion-reduce:transition-none hover:border-text-subtle aria-pressed:border-action aria-pressed:bg-action-soft " +
  "aria-pressed:font-semibold aria-pressed:text-action-fg max-md:h-11";

type CashHandoverChipsProps = {
  value: CashHandoverFilter | "";
  onChange: (value: CashHandoverFilter | "") => void;
  className?: string;
};

/**
 * «PUL HOLATI» CHIPLARI (ega 2026-12-18) — kuryer ro'yxatining «Barchasi» tabida: «Barchasi · Topshirilmagan ·
 * Qisman topshirilgan · Topshirilgan» → `GET /orders/courier/orders?cash_handover=` (BE #980; ta'rif qatordagi «Pul
 * holati» belgisi rangi bilan aynan). Telefonda ham ko'rinadi (kuryer asosan telefonda) — qator gorizontal suriladi.
 * Maket yo'q: eng yaqini «Bekor qilingan» tabidagi bosqich chiplari.
 */
const CashHandoverChips = ({ value, onChange, className }: CashHandoverChipsProps) => {
  const { t } = useTranslation("orders");
  const items: Array<CashHandoverFilter | ""> = ["", ...CASH_HANDOVER_FILTERS];
  return (
    <div
      role="group"
      aria-label={t("cashHandover.title")}
      data-testid="cash-handover-chips"
      className={
        "flex min-w-0 max-w-full flex-wrap gap-2 max-md:flex-nowrap max-md:overflow-x-auto max-md:[scrollbar-width:none] " +
        `max-md:[&::-webkit-scrollbar]:hidden${className ? ` ${className}` : ""}`
      }
    >
      {items.map((item) => (
        <Pressable
          key={item || "all"}
          aria-pressed={value === item}
          data-cash={item || "all"}
          className={CHIP}
          onClick={() => onChange(item)}
        >
          {item ? t(`cashHandover.filterOption.${item}`) : t("select.all", { ns: "ui" })}
        </Pressable>
      ))}
    </div>
  );
};

export default CashHandoverChips;
