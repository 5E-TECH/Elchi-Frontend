import { Clock, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  ORDER_OVERDUE_DEFAULT_HOURS,
  ORDER_OVERDUE_HOLDERS,
  ORDER_OVERDUE_HOURS,
  type OrderOverdueHolder,
  type OrderOverdueHours,
} from "../../../entities/orders/orderOverdue";
import { IconButton, Pressable } from "../../../shared/ui/primitives";

/** `.el-chip` (`aria-pressed`) — `CancelStageChips` / `CashHandoverChips` bilan bir retsept; telefonda 44 px. */
const CHIP =
  "inline-flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border border-border-strong bg-surface px-3 " +
  "text-[13px] font-medium text-text transition-[background-color,border-color,color,box-shadow] duration-150 " +
  "motion-reduce:transition-none hover:border-text-subtle aria-pressed:border-action aria-pressed:bg-action-soft " +
  "aria-pressed:font-semibold aria-pressed:text-action-fg max-md:h-11";

/** Chiplar qatori: desktopda o'raladi, telefonda gorizontal suriladi (sahifa toshmaydi). */
const CHIP_ROW =
  "flex min-w-0 max-w-full flex-wrap gap-2 max-md:flex-nowrap max-md:overflow-x-auto max-md:[scrollbar-width:none] " +
  "max-md:[&::-webkit-scrollbar]:hidden";

type OrderOverdueBarProps = {
  hours: OrderOverdueHours;
  holder: OrderOverdueHolder | "";
  onHoursChange: (hours: OrderOverdueHours) => void;
  onHolderChange: (holder: OrderOverdueHolder | "") => void;
  onClose: () => void;
};

/**
 * «LIMITDAN OSHGANLAR» REJIMI (ega 2026-12-23) — Buyurtmalar kartasining boshida: sarlavha, izoh, «Muddat» (24 · 48
 * (limit) · 72 soat) va «Qayerda» (Hammasi · Kuryerda · Filialda · Bosh ofisda) chiplari, rejimni yopish. Qolgan
 * filtrlar (holat tablari, qidiruv, sana, «Filtrlar» paneli) ro'yxat ustidan avvalgidek ishlaydi.
 * Maket yo'q — eng yaqini: `superadmin-orders-list` («Bekor qilingan» tabidagi bosqich chiplari).
 */
const OrderOverdueBar = ({ hours, holder, onHoursChange, onHolderChange, onClose }: OrderOverdueBarProps) => {
  const { t } = useTranslation("orders");
  const holders: Array<OrderOverdueHolder | ""> = ["", ...ORDER_OVERDUE_HOLDERS];
  return (
    <section
      aria-labelledby="order-overdue-title"
      data-testid="order-overdue-bar"
      className="flex flex-col gap-3 border-b border-border px-5 py-4 max-md:px-4"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-8 flex-none items-center justify-center rounded-lg bg-danger-soft text-danger-fg"
        >
          <Clock size={18} strokeWidth={2} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 id="order-overdue-title" className="text-base font-bold text-text">
            {t("overdue.title")}
          </h2>
          <p className="text-[13px] text-text-muted">
            {t("overdue.description", { limit: ORDER_OVERDUE_DEFAULT_HOURS })}
          </p>
        </div>
        <IconButton icon={X} label={t("overdue.close")} className="-my-1 flex-none" onClick={onClose} />
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex min-w-0 max-w-full items-center gap-2 max-md:w-full max-md:flex-col max-md:items-start">
          <span id="order-overdue-hours" className="text-[13px] font-semibold text-text-muted">
            {t("overdue.hoursLabel")}
          </span>
          <div role="group" aria-labelledby="order-overdue-hours" className={CHIP_ROW}>
            {ORDER_OVERDUE_HOURS.map((value) => (
              <Pressable
                key={value}
                aria-pressed={hours === value}
                data-overdue-hours={value}
                className={CHIP}
                onClick={() => onHoursChange(value)}
              >
                {value === ORDER_OVERDUE_DEFAULT_HOURS
                  ? t("overdue.hoursLimit", { value })
                  : t("overdue.hours", { value })}
              </Pressable>
            ))}
          </div>
        </div>

        <div className="flex min-w-0 max-w-full items-center gap-2 max-md:w-full max-md:flex-col max-md:items-start">
          <span id="order-overdue-holder" className="text-[13px] font-semibold text-text-muted">
            {t("overdue.holderLabel")}
          </span>
          <div role="group" aria-labelledby="order-overdue-holder" className={CHIP_ROW}>
            {holders.map((value) => (
              <Pressable
                key={value || "all"}
                aria-pressed={holder === value}
                data-overdue-holder={value || "all"}
                className={CHIP}
                onClick={() => onHolderChange(value)}
              >
                {value ? t(`overdue.holder.${value}`) : t("select.all", { ns: "ui" })}
              </Pressable>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default OrderOverdueBar;
