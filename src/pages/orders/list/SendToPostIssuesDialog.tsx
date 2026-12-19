// dizayn-v2: (maket yo'q) manager-orders-list-cancelled, courier-orders-cancelled
import { Send, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { orderNumberFromId } from "../../../entities/order/model/orderNumber";
import { sendIssueText, type SendToPostIssue } from "../../../entities/orders/sendToPost";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { Button, Dialog } from "../../../shared/ui/primitives";

export type SendToPostIssues = {
  issues: SendToPostIssue[];
  /** Jo'natilmaganlar hammasi nechta — server sabablarni kesgan bo'lsa `issues` dan ko'p (qolgani — «va yana N ta»). */
  total: number;
  /** Qolgan buyurtmalar jo'natildimi — izoh shundan. */
  someSent: boolean;
  /** Qayta urinsa bo'ladiganlar (`failed`). */
  retryIds: string[];
};

type Props = {
  /** `null` — oyna yopiq. */
  value: SendToPostIssues | null;
  busy: boolean;
  onClose: () => void;
  onRetry: (ids: string[]) => void;
};

/**
 * JO'NATILMAGAN BUYURTMALAR — raqami (EL-…) va sababi. Ilgari bitta yaroqsiz buyurtma butun ro'yxatni rad etardi va
 * qaysi biri ekani aytilmasdi (2026-12-19). Yozilmay qolganlari (`failed`) bo'lsa — «Qayta jo'natish».
 * Maket yo'q — eng yaqini oddiy oyna (`Dialog`, taxta `tizim-feedback`).
 */
export const SendToPostIssuesDialog = ({ value, busy, onClose, onRetry }: Props) => {
  const { t, i18n } = useTranslation("orders");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const issues = value?.issues ?? [];
  const retryIds = value?.retryIds ?? [];
  const count = (amount: number) => formatNumberLocalized(amount, { language });
  const total = Math.max(value?.total ?? 0, issues.length);
  const hiddenCount = total - issues.length;

  return (
    <Dialog
      open={value !== null}
      onClose={onClose}
      busy={busy}
      icon={TriangleAlert}
      iconTone="warning"
      title={t("sendToPost.issues.title", { value: count(total) })}
      description={t(value?.someSent ? "sendToPost.issues.textSome" : "sendToPost.issues.textNone")}
      initialFocus="panel"
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("sendToPost.issues.close")}
          </Button>
          {retryIds.length > 0 ? (
            <Button leftIcon={Send} loading={busy} onClick={() => onRetry(retryIds)}>
              {t("sendToPost.issues.retry", { value: count(retryIds.length) })}
            </Button>
          ) : null}
        </>
      }
    >
      <ul
        aria-label={t("sendToPost.issues.list")}
        className="m-0 flex list-none flex-col divide-y divide-border rounded-xl border border-border p-0"
      >
        {issues.map((issue) => (
          <li key={issue.orderId} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3.5 py-2.5 text-sm">
            <span className="whitespace-nowrap font-semibold text-text">№{orderNumberFromId(issue.orderId)}</span>
            <span className="min-w-0 flex-1 text-text-muted">{sendIssueText(t, issue)}</span>
          </li>
        ))}
        {hiddenCount > 0 ? (
          <li className="px-3.5 py-2.5 text-sm text-text-muted">
            {t("sendToPost.issues.more", { value: count(hiddenCount) })}
          </li>
        ) : null}
      </ul>
    </Dialog>
  );
};
