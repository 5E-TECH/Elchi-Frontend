// dizayn-v2: (maket yo'q) superadmin-scan-result
import { TimerReset } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ExtraCostApproval } from "../../../entities/orders";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { extraCostConsequenceKey } from "../../dashboard/model/extraCostDecisionText";
import { ExtraCostDecisionButtons } from "../../new_orders/components/detail/ExtraCostDecision";
import { ScanActionCard } from "./ScanActionCard";

const ACTION_LABEL_KEYS: Record<ExtraCostApproval["action"], string> = {
  sell: "market.extra_cost_sell",
  partly_sell: "market.extra_cost_partly_sell",
  cancel: "market.extra_cost_cancel",
};

/**
 * Skaner natijasi (superadmin / admin): buyurtmaning hal qilinmagan qo'shimcha xarajat so'rovi — «Market tasdig'i
 * kutilmoqda», so'ralgan amal va summa, oqibat va «Tasdiqlash / Rad etish» (Rizo e2e, 2026-12-11: market loginisiz
 * hamkor posilkasi kuryerda 24 soat turib qolardi). Qaror oqimi — buyurtma tafsilotidagi bilan bir xil
 * (`ExtraCostDecisionButtons`). Sahifa kartani `lazy()` bilan yuklaydi — boshqa rollarga bu kod tushmaydi.
 *
 * Maket yo'q — eng yaqini `superadmin-scan-result` yon kartasi (`ScanActionCard`) va
 * `market-dashboard-extra-cost-approvals` qatori.
 */
const ScanExtraCostDecisionCard = ({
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
    <div data-testid="scan-extra-cost-decision">
      <ScanActionCard
        title={t("orders:extraCostApprovalPendingTitle")}
        text={`${t(ACTION_LABEL_KEYS[approval.action] ?? ACTION_LABEL_KEYS.sell)} · ${amount}`}
        hints={autoAt ? [{ icon: TimerReset, text: autoAt }] : []}
      >
        <p className="text-[13px] font-semibold text-text">
          {t(extraCostConsequenceKey(approval), { amount })}
        </p>
        <ExtraCostDecisionButtons approval={approval} onDecided={onDecided} size="lg" />
      </ScanActionCard>
    </div>
  );
};

export default ScanExtraCostDecisionCard;
