// dizayn-v2: (maket yo'q) market-dashboard-extra-cost-approvals
import { useState } from "react";
import { CircleCheck, CircleX, Clock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useOrders, type ExtraCostApproval } from "../../../../entities/orders";
import { extraCostOrderNumber } from "../../../../entities/orders/extraCostApprovalView";
import { isExtraCostAlreadyDecidedError } from "../../../../entities/orders/extraCostDecision";
import { useFormatExtraCostItems } from "../../../../entities/orders/extraCostRequest";
import { readExtraCostRequesterComment } from "../../../../entities/orders/extraCostReason";
import { getActionErrorMessage } from "../../../../shared/lib/actionError";
import { cx } from "../../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../../shared/lib/formatDateTime";
import { formatMoneyLocalized } from "../../../../shared/lib/formatMoney";
import { notify } from "../../../../shared/lib/notify";
import { Button, useConfirm } from "../../../../shared/ui/primitives";
import {
  extraCostConfirmDescriptionKey,
  extraCostConsequenceKey,
} from "../../../dashboard/model/extraCostDecisionText";
import {
  ExtraCostRejectDialog,
  type ExtraCostRejectPayload,
} from "../../../dashboard/ui/ExtraCostRejectDialog";
import { DetailAlert } from "./DetailAlert";

const ACTION_LABEL_KEYS: Record<ExtraCostApproval["action"], string> = {
  sell: "market.extra_cost_sell",
  partly_sell: "market.extra_cost_partly_sell",
  cancel: "market.extra_cost_cancel",
};

type Props = {
  /** Hal qilinmagan so'rov (`readPendingExtraCostDecision`). */
  approval: ExtraCostApproval;
  /** Qaror qabul qilindi yoki so'rov boshqa joyda hal qilingan — sahifa ma'lumotini yangilash uchun. */
  onDecided?: () => void;
  /** `lg` + to'liq enli (skaner yon kartasi) yoki `sm` qatorda (tafsilot ogohlantirishi). */
  size?: "sm" | "lg";
  className?: string;
};

/**
 * «Tasdiqlash / Rad etish» — superadmin / admin uchun (Rizo e2e, 2026-12-11; `extraCostDecisionModel`).
 * Oqim market dashboardidagi bilan AYNAN bir xil (`ExtraCostApprovals`): tasdiq — `useConfirm` (summa, mahsulotlar,
 * oqibat), rad etish — sabab yopiq ro'yxatdan (`ExtraCostRejectDialog`). Boshqa joyda hal qilingan so'rov —
 * «allaqachon hal qilingan» (xato emas), sahifa yangilanadi.
 *
 * Maket yo'q — eng yaqini `market-dashboard-extra-cost-approvals` (tugmalar: «Tasdiqlash» success, «Rad etish»
 * danger-soft).
 */
export const ExtraCostDecisionButtons = ({
  approval,
  onDecided,
  size = "sm",
  className,
}: Props) => {
  const { t, i18n } = useTranslation(["dashboard", "common"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const confirm = useConfirm();
  const formatItems = useFormatExtraCostItems();
  const { approveExtraCostApproval, rejectExtraCostApproval } = useOrders();
  // Yopilish harakati davomida mazmun qolsin — `open: false` bilan saqlanadi.
  const [rejectOpen, setRejectOpen] = useState<boolean | null>(null);
  const orderNumber = extraCostOrderNumber(approval);
  const block = size === "lg";

  /** `true` — so'rov boshqa joyda hal qilingan (sahifa yangilandi), oyna yopilsin. */
  const handleDecisionError = (error: unknown) => {
    if (isExtraCostAlreadyDecidedError(error)) {
      onDecided?.();
      notify.info(t("market.extra_cost_already_decided"), {
        description: t("market.extra_cost_already_decided_hint"),
      });
      return true;
    }
    const description = getActionErrorMessage(error, t("market.extra_cost_action_error"));
    if (description) notify.error(t("common:error"), { description });
    return false;
  };

  const handleApprove = async () => {
    const items = formatItems(approval.items, approval.action, 5);
    const comment = readExtraCostRequesterComment(approval.requester_comment);
    const rows = [
      ...(comment ? [{ label: t("market.extra_cost_requester_comment"), value: comment, stacked: true }] : []),
      ...(items ? [{ label: t("market.extra_cost_items"), value: items, stacked: true }] : []),
    ];
    const ok = await confirm({
      tone: "success",
      title: t("market.extra_cost_confirm_title"),
      description: t(extraCostConfirmDescriptionKey(approval), { id: orderNumber }),
      amount: { value: approval.amount, label: t("market.extra_cost_requested_amount") },
      ...(rows.length ? { rows } : {}),
      consequences: [
        {
          text: t(extraCostConsequenceKey(approval), {
            amount: formatMoneyLocalized(approval.amount, { language }),
          }),
          tone: "warning",
        },
      ],
      confirmLabel: t("market.extra_cost_approve"),
      confirmIcon: CircleCheck,
    });
    if (!ok) return;
    approveExtraCostApproval.mutate(
      { id: approval.id },
      {
        onSuccess: () => {
          notify.success(t("market.extra_cost_approved"), { description: `№${orderNumber}` });
          onDecided?.();
        },
        onError: handleDecisionError,
      },
    );
  };

  const handleReject = (payload: ExtraCostRejectPayload) => {
    rejectExtraCostApproval.mutate(
      { id: approval.id, ...payload },
      {
        onSuccess: () => {
          setRejectOpen(false);
          notify.success(t("market.extra_cost_rejected"), { description: `№${orderNumber}` });
          onDecided?.();
        },
        onError: (error) => {
          if (handleDecisionError(error)) setRejectOpen(false);
        },
      },
    );
  };

  const approving = approveExtraCostApproval.isPending;
  const rejecting = rejectExtraCostApproval.isPending;
  const busy = approving || rejecting;

  return (
    <>
      <div
        className={cx(
          block ? "flex flex-col gap-3" : "flex flex-wrap gap-2 max-md:grid max-md:grid-cols-2",
          className,
        )}
      >
        <Button
          variant="success"
          size={size}
          fullWidth={block}
          leftIcon={CircleCheck}
          loading={approving}
          loadingText={t("market.extra_cost_approving")}
          disabled={busy && !approving}
          className={block ? undefined : "max-md:h-11"}
          onClick={() => void handleApprove()}
        >
          {t("market.extra_cost_approve")}
        </Button>
        <Button
          variant="danger-soft"
          size={size}
          fullWidth={block}
          leftIcon={CircleX}
          loading={rejecting}
          loadingText={t("market.extra_cost_rejecting")}
          disabled={busy && !rejecting}
          className={block ? undefined : "max-md:h-11"}
          aria-haspopup="dialog"
          onClick={() => setRejectOpen(true)}
        >
          {t("market.extra_cost_reject")}
        </Button>
      </div>
      {rejectOpen !== null ? (
        <ExtraCostRejectDialog
          key={approval.id}
          approval={approval}
          actionLabel={t(ACTION_LABEL_KEYS[approval.action] ?? ACTION_LABEL_KEYS.sell)}
          open={rejectOpen}
          pending={rejecting}
          onClose={() => setRejectOpen(false)}
          onExited={() => setRejectOpen((current) => (current ? current : null))}
          onSubmit={handleReject}
        />
      ) : null}
    </>
  );
};

/**
 * Kechiktirilgan so'rov (buyurtma allaqachon sotilgan / bekor qilingan — «Market tasdig'i kutilmoqda» ogohlantirishi
 * chiqmaydi) uchun superadmin / admin ogohlantirishi: oqibat («Buyurtma allaqachon sotilgan. Tasdiqlansa — 20 000
 * so'm xarajat yoziladi»), avtomatik tasdiq muddati va o'ngda «Tasdiqlash / Rad etish». Eski (`replay`) so'rovda
 * tugmalar mavjud «Market tasdig'i kutilmoqda» ogohlantirishining o'ziga qo'yiladi (`DetailAlerts`).
 */
export const ExtraCostDecisionAlert = ({
  approval,
  onDecided,
}: {
  approval: ExtraCostApproval;
  onDecided?: () => void;
}) => {
  const { t, i18n } = useTranslation(["dashboard", "orders"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const amount = formatMoneyLocalized(approval.amount, { language });
  const autoAt = approval.auto_approve_at
    ? t("market.extra_cost_auto_at", {
        time: formatDateTimeLocalized(approval.auto_approve_at, { language }),
      })
    : null;
  return (
    <DetailAlert
      tone="warning"
      icon={Clock}
      role="status"
      title={t("orders:orderDetail.approvalTitle")}
      aside={<ExtraCostDecisionButtons approval={approval} onDecided={onDecided} />}
      data-testid="extra-cost-admin-decision"
    >
      {t(extraCostConsequenceKey(approval), { amount })}
      {autoAt ? <span className="block text-text-muted">{autoAt}</span> : null}
    </DetailAlert>
  );
};
