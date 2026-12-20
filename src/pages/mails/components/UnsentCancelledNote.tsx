// dizayn-v2: (maket yo'q) courier-mails-refused, manager-mails-refused
import { memo } from "react";
import { Send, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import type { RootState } from "../../../app/config/store";
import { canSendCancelledToHq, isHqCourier } from "../../../app/lib/access";
import { useUnsentCancelledCount } from "../../../entities/order/api/unsentCancelledCount";
import { useOrders } from "../../../entities/orders";
import { cx } from "../../../shared/lib/cx";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { buttonClasses, TONE_SOFT } from "../../../shared/ui/primitives";
import { BRANCH_CANCELLED_ORDERS_PATH, COURIER_CANCELLED_ORDERS_PATH } from "../lib/navigation";

/**
 * «27 TA BEKOR BUYURTMA HALI JO'NATILMAGAN» (ega 2026-12-19). «Rad etilgan» bo'limida faqat jo'natilganlari turadi —
 * jo'natilmagan bekorlar «Buyurtmalar»da qolib, odam ularni yo'qolgan deb o'ylardi. Kuryer — filialga (Bosh ofis
 * kuryeri — Bosh ofisga), REGIONAL / HYBRID filial menejeri — Bosh ofisga jo'natadi; boshqa rollarda va hech narsa qolmaganda chizilmaydi. Son —
 * «Hammasini jo'natish» dagining o'zi (`useUnsentCancelledCount`); kuryerda uni olib bo'lmasa — «Bekor qilingan» tabi soni.
 */
export const UnsentCancelledNote = memo(({ className }: { className?: string }) => {
  const { t, i18n } = useTranslation("mailsShell");
  const isCourier = useSelector((state: RootState) => state.role.role === "courier");
  const toHq = useSelector(isHqCourier);
  const isSender = useSelector(canSendCancelledToHq);
  const unsentCount = useUnsentCancelledCount({ enabled: isCourier || isSender });
  const { useGetCourierOrderCounts } = useOrders();
  const { data: courierCounts } = useGetCourierOrderCounts({ enabled: isCourier && unsentCount === null });
  const count = unsentCount ?? (unsentCount === null ? courierCounts?.cancelled : undefined) ?? 0;
  if (count <= 0) return null;

  const value = formatNumberLocalized(count, { language: i18n.resolvedLanguage ?? i18n.language });
  return (
    <div
      role="note"
      className={cx(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3",
        TONE_SOFT.warning,
        className,
      )}
    >
      <div className="flex min-w-0 flex-[1_1_260px] items-start gap-3">
        <TriangleAlert aria-hidden="true" size={18} strokeWidth={2} className="mt-px shrink-0" />
        <p className="min-w-0 text-sm text-text">
          {t(`refused.unsent.${toHq ? "courierToHq" : isCourier ? "toBranch" : "toHq"}`, { value })}
        </p>
      </div>
      <Link
        to={isCourier ? COURIER_CANCELLED_ORDERS_PATH : BRANCH_CANCELLED_ORDERS_PATH}
        className={buttonClasses({ variant: "secondary", size: "sm", className: "max-md:w-full" })}
      >
        <Send aria-hidden="true" size={16} strokeWidth={2} />
        {t("refused.unsent.action")}
      </Link>
    </div>
  );
});
