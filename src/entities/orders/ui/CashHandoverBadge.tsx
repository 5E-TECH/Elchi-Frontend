import { Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { Badge } from "../../../shared/ui/primitives";
import { cashHandoverBadge, readOrderCashHandover } from "../handover";

/**
 * «Pul holati» belgisi (BE `handover`, ega 2026-12-07): kuryer — o'z puli («Pul sizda», «Filialga topshirilgan» …),
 * menejer / superadmin — buyurtma puli qayerda («Pul kuryerda», «HQ'ga topshirilgan» …). `handover` yo'q / noma'lum —
 * hech narsa chizilmaydi (sotilmagan buyurtma, market roli, eski backend).
 */
export const CashHandoverBadge = ({
  order,
  role,
  size = "sm",
  className,
}: {
  order: unknown;
  role: string | null | undefined;
  size?: "sm" | "md";
  className?: string;
}) => {
  const { t, i18n } = useTranslation("orders");
  const view = cashHandoverBadge(readOrderCashHandover(order), role);
  if (!view) return null;
  const language = i18n.resolvedLanguage ?? i18n.language;
  const money = (value: number) => formatMoneyLocalized(value, { language });
  return (
    <Badge
      tone={view.tone}
      size={size}
      icon={Wallet}
      className={className}
      data-cash-handover={view.key}
      title={t("cashHandover.title")}
    >
      {t(view.key, {
        handed: money(view.values.handed),
        amount: money(view.values.amount),
        open: money(view.values.open),
      })}
    </Badge>
  );
};
