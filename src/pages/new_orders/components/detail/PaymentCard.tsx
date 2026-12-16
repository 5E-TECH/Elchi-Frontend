// dizayn-v2: superadmin-orders-detail, admin-orders-detail, manager-orders-detail, registrator-orders-detail, market-orders-detail
import { useTranslation } from "react-i18next";
import { cx } from "../../../../shared/lib/cx";
import { formatMoneyLocalized } from "../../../../shared/lib/formatMoney";
import { Card } from "../../../../shared/ui/primitives";
import { normalizeOrderStatus } from "../../../../entities/order";
import { ExtraCostRequestRow } from "./ExtraCostRequestRow";
import type { OrderDetail } from "./orderDetailModel";

/**
 * «To'lov»: birinchi qator (16 · 700), marketga to'lanadi (600), to'langan (muted 600) — qatorlar orasida chiziq.
 * Qo'shimcha xarajat so'rovi bo'lsa (SPEC v2) — oxirida «Qo'shimcha xarajat» qatori (summa, holat, tovarlar).
 *
 * Ega 2026-12-16 (UX tahlili, 1-bosqich): yorliqlar kim kimga to'lashini aytadi. Birinchi qator holatga qarab —
 * «Mijozdan olinadi» (yo'lda), «Mijozdan olingan» (sotilgan / to'langan), «Buyurtma summasi» (bekor / qaytgan); avval
 * hamma holatda «Jami» edi. Ikkinchi va uchinchi qator — xodimga «Marketga to'lanadi / to'langan», marketga
 * «Sizga to'lanadi / to'langan» (avval «To'lanishi kerak» — 0 so'm «mijozdan hech narsa olinmaydi» deb o'qilardi).
 *
 * `hideMarketMoney` (D5NxxpJW — menejer, filial, registrator): faqat birinchi qator. Marketga to'lanadigan summa =
 * jami − market tarifi, ya'ni market tarifini ochadi; backend ham bu maydonlarni yubormaydi.
 */
export type PaymentAudience = "staff" | "market";

const DELIVERED_STATUSES = new Set(["sold", "paid", "partly_paid"]);
const NOT_COLLECTED_STATUSES = new Set(["cancelled", "cancelled (sent)", "returned_to_market", "closed"]);

/** Birinchi qator yorlig'i (`newOrders` kaliti) — buyurtma holatiga qarab. */
export const paymentTotalLabelKey = (status: unknown) => {
  const normalized = normalizeOrderStatus(status) ?? "";
  if (DELIVERED_STATUSES.has(normalized)) return "paymentRow.collected";
  if (NOT_COLLECTED_STATUSES.has(normalized)) return "paymentRow.amount";
  return "collectFromCustomer";
};

export const PaymentCard = ({
  order,
  hideMarketMoney = false,
  audience = "staff",
  className,
}: {
  order: OrderDetail;
  hideMarketMoney?: boolean;
  /** `market` — market va uning operatori: «Sizga to'lanadi / to'langan». */
  audience?: PaymentAudience;
  className?: string;
}) => {
  const { t, i18n } = useTranslation("newOrders");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const rows = [
    {
      key: "total",
      label: t(paymentTotalLabelKey(order.status)),
      value: order.total_price,
      valueClass: "text-base font-bold text-text",
    },
    ...(hideMarketMoney
      ? []
      : [
          {
            key: "toBePaid",
            label: t(audience === "market" ? "paymentRow.toYou" : "paymentRow.toMarket"),
            value: order.to_be_paid,
            valueClass: "font-semibold text-text",
          },
          {
            key: "paid",
            label: t(audience === "market" ? "paymentRow.paidToYou" : "paymentRow.paidToMarket"),
            value: order.paid_amount,
            valueClass: "font-semibold text-text-muted",
          },
        ]),
  ];

  return (
    <Card title={t("payment")} padding="none" className={className}>
      <dl className="m-0 px-5 py-1 text-sm">
        {rows.map((row, index) => (
          <div
            key={row.key}
            data-payment={row.key}
            className={cx("flex items-baseline justify-between gap-3 py-3", index > 0 && "border-t border-border")}
          >
            <dt className="text-text-muted">{row.label}</dt>
            <dd className={cx("m-0 whitespace-nowrap tabular-nums", row.valueClass)}>
              {formatMoneyLocalized(row.value, { language })}
            </dd>
          </div>
        ))}
        <ExtraCostRequestRow order={order} className="border-t border-border" />
      </dl>
    </Card>
  );
};
