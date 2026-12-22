// dizayn-v2: superadmin-orders-detail, admin-orders-detail, manager-orders-detail, registrator-orders-detail, market-orders-detail, courier-orders-detail, tizim-errors
import { ArrowLeft, PackageCheck, SearchX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { formatTrackingDateTime } from "../../../../features/order-tracking";
import { getErrorStatus } from "../../../../shared/lib/errorKind";
import { buttonClasses, EmptyState, ErrorState } from "../../../../shared/ui/primitives";
import { orderNumberFromId } from "../../../../shared/lib/orderNumber";
import { readOrderLeftViewer, type OrderLeftViewer } from "./orderLeftViewer";

type DetailNotFoundProps = {
  /** URL'dagi raqam — izohda («№99999999 raqamli buyurtma yo'q …»). */
  orderId: string;
  /** «Buyurtmalarga qaytish» manzili (sukut `/orders`; `/new-orders/:marketId/edit` — market ro'yxati). */
  backTo?: string;
  /** Qaytish tugmasi matni (sukut «Buyurtmalarga qaytish»; logist — «Bosh sahifaga qaytish», unda `/orders` yo'q). */
  backLabel?: string;
};

/**
 * BUYURTMA TOPILMADI (D-13) — `tizim-errors` naqshi: sarlavha «Buyurtma topilmadi», izoh raqam bilan,
 * yagona amal «Buyurtmalarga qaytish» («Qayta urinish» emas — qayta so'rash natijani o'zgartirmaydi).
 * Backendning inglizcha matni («Order #… topilmadi») ko'rsatilmaydi.
 */
export const DetailNotFound = ({ orderId, backTo = "/orders", backLabel }: DetailNotFoundProps) => {
  const { t } = useTranslation("orders");
  return (
    <EmptyState
      size="page"
      icon={SearchX}
      title={t("orderDetail.notFoundTitle")}
      description={t("orderDetail.notFoundDescription", { id: orderNumberFromId(orderId) })}
      action={
        <Link to={backTo} className={buttonClasses({ variant: "secondary" })}>
          <ArrowLeft aria-hidden="true" size={16} strokeWidth={2} />
          {backLabel ?? t("orderDetail.backToOrders")}
        </Link>
      }
    />
  );
};

const leftViewerTitleKey = (info: OrderLeftViewer): string => {
  if (info.toType === "HQ") return "hq";
  if (info.toType === "MARKET") return "market";
  if (info.toType === "COURIER") return info.courierName ? "courier" : "courierUnknown";
  return info.branchName ? "branch" : "branchUnknown";
};

/**
 * Buyurtma endi ko'ruvchida emas: kuryer Bosh ofisga topshirgan, filialdan ketgan, marketga qaytgan.
 * «Ruxsat yo'q» o'rniga — qayerga, qachon, kim; yagona amal — qaytish (qayta so'rash natijani o'zgartirmaydi).
 */
export const DetailLeftViewer = ({
  orderId,
  info,
  backTo = "/orders",
  backLabel,
}: DetailNotFoundProps & { info: OrderLeftViewer }) => {
  const { t, i18n } = useTranslation("orders");
  const when = info.at ? formatTrackingDateTime(info.at, { language: i18n.language }) : null;
  const facts = [
    when ? t("orderDetail.leftViewer.when", { when }) : null,
    info.byName ? t("orderDetail.leftViewer.by", { name: info.byName }) : null,
    info.currentHolderType === "MARKET" && info.toType !== "MARKET" ? t("orderDetail.leftViewer.nowMarket") : null,
  ].filter((fact): fact is string => Boolean(fact));
  return (
    <EmptyState
      size="page"
      icon={PackageCheck}
      overline={`№${orderNumberFromId(orderId)}`}
      title={t(`orderDetail.leftViewer.title.${leftViewerTitleKey(info)}`, {
        branch: info.branchName ?? "",
        courier: info.courierName ?? "",
      })}
      description={
        <>
          {facts.length > 0 ? <span className="block">{facts.join(" · ")}</span> : null}
          <span className="block">{t("orderDetail.leftViewer.description")}</span>
        </>
      }
      action={
        <Link to={backTo} className={buttonClasses({ variant: "secondary" })}>
          <ArrowLeft aria-hidden="true" size={16} strokeWidth={2} />
          {backLabel ?? t("orderDetail.backToOrders")}
        </Link>
      }
    />
  );
};

type DetailErrorStateProps = DetailNotFoundProps & {
  error: unknown;
  onRetry?: () => void;
};

/**
 * Tafsilot so'rovi xatosi: 404 — `DetailNotFound`; 403 «endi sizda emas» — `DetailLeftViewer`; boshqasi —
 * umumiy `ErrorState` («Qayta urinish» bilan).
 *
 *   <QueryBoundary … error={(error, retry) => <DetailErrorState orderId={orderId} error={error} onRetry={retry} />}>
 */
export const DetailErrorState = ({ orderId, backTo, backLabel, error, onRetry }: DetailErrorStateProps) => {
  if (getErrorStatus(error) === 404) {
    return <DetailNotFound orderId={orderId} backTo={backTo} backLabel={backLabel} />;
  }
  const leftViewer = readOrderLeftViewer(error);
  if (leftViewer) {
    return <DetailLeftViewer orderId={orderId} info={leftViewer} backTo={backTo} backLabel={backLabel} />;
  }
  return <ErrorState error={error} size="page" onRetry={onRetry} />;
};
