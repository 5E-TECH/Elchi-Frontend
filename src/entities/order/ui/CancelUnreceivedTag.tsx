// dizayn-v2: (maket yo'q) courier-orders-cancelled, manager-orders-list-cancelled
import { memo } from "react";
import { PackageX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { Badge } from "../../../shared/ui/primitives/Badge";
import { readCancelUnreceived } from "../model/cancelUnreceived";

/**
 * «Qabul qilinmadi» — bekor pochtada qabul qiluvchi olmagan, jo'natuvchiga qaytgan buyurtma (`readCancelUnreceived`).
 * Belgi ostida qachon, qaysi pochtada va kim olmagani — kuryer buni bosmasdan, ro'yxatning o'zida ko'rishi kerak
 * (ega 2026-12-20). `ReturnRequestedTag` naqshida; boshqa buyurtmada hech narsa.
 */
export const CancelUnreceivedTag = memo(({ order }: { order: unknown }) => {
  const { t, i18n } = useTranslation("orders");
  const mark = readCancelUnreceived(order);
  if (!mark) return null;

  const language = i18n.resolvedLanguage ?? i18n.language;
  const details = [
    mark.byHq ? t("cancelUnreceived.hq") : mark.byBranchName,
    mark.postId ? t("cancelUnreceived.post", { id: mark.postId }) : null,
    mark.at ? formatDateTimeLocalized(mark.at, { language }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <span
      className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5"
      data-testid="cancel-unreceived"
    >
      <Badge tone="warning" icon={PackageX}>
        {t("cancelUnreceived.label")}
      </Badge>
      {details ? <span className="min-w-0 text-xs text-text-muted">{details}</span> : null}
    </span>
  );
});
CancelUnreceivedTag.displayName = "CancelUnreceivedTag";
