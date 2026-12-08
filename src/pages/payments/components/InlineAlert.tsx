// dizayn-v2: superadmin-payments-salaries-pay-overpay-dialog, superadmin-balance-entry-dialog-salary
import type { ReactNode } from "react";
import { CircleX, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { cx } from "../../../shared/lib/cx";
import { TONE_SOFT } from "../../../shared/ui/primitives";

export type InlineAlertTone = "info" | "warning" | "danger";

const DEFAULT_ICON: Record<InlineAlertTone, LucideIcon> = {
  info: Info,
  warning: TriangleAlert,
  danger: CircleX,
};

/**
 * OYNA ICHIDAGI OGOHLANTIRISH — maketdagi `.el-alert` (CODE-MAP 2.7; `orders/create/ui/CreateAlert` bilan bir retsept):
 * ton foni, ton rangidagi ikonka (18 px), qalin sarlavha, 13 px matn va ixtiyoriy amal (odatda
 * `<Button variant="secondary|ghost" size="sm">`). Matn neytral (`text-text`) — faqat ikonka ton rangida.
 *
 * Maketlar: `superadmin-payments-salaries-pay-overpay-dialog` («Ortiqcha to'lov» + «Summani … ga tenglash»),
 * `superadmin-balance-entry-dialog-salary` («Maosh bu oynada yozilmaydi» + «Maosh to'lash»).
 * Umumiy primitiv emas — to'lovlar sahifasi ichida.
 */
export const InlineAlert = ({
  tone,
  title,
  children,
  action,
  icon,
  role,
  id,
  className,
}: {
  tone: InlineAlertTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  /** Sukut: `danger` → `alert`, qolganlari → `status`. */
  role?: "status" | "alert";
  id?: string;
  className?: string;
}) => {
  const Icon = icon ?? DEFAULT_ICON[tone];
  return (
    <div
      id={id}
      role={role ?? (tone === "danger" ? "alert" : "status")}
      data-tone={tone}
      className={cx("flex min-w-0 items-start gap-3 rounded-xl px-4 py-3 text-sm", TONE_SOFT[tone], className)}
    >
      <Icon size={18} aria-hidden="true" className="mt-px shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-text">
        {title ? <div className="font-bold">{title}</div> : null}
        {children ? <div className="text-[13px] leading-[18px] wrap-break-word">{children}</div> : null}
        {action ? <div className="flex flex-wrap gap-2 pt-1">{action}</div> : null}
      </div>
    </div>
  );
};

export default InlineAlert;
