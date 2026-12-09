import { CircleCheck, ListChecks, ShieldAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { SelectionRegion } from "../../../../shared/ui/SelectionRegion";
import { Button } from "../../../../shared/ui/primitives";
import type { BulkHandoverMode } from "../bulkHandover";

/**
 * «Tanlanganlar» paneli — bekor qilinganlar jadvali ustida (ega qarori 2026-12-08, BeePost naqshi): «N ta tanlandi ·
 * summa», holatga qarab izoh, «Barchasini tanlash» / «Tanlovni tozalash» va «Topshirish (N)». Superadmin market
 * QR'isiz — «QR'siz topshirish (N)» (sabab oynasi); boshqa xodim QR'siz — tugma o'chiq. Yuborilayotganda tugmada
 * «Topshirilmoqda… 20/80».
 */
type BulkHandoverBarProps = {
  mode: BulkHandoverMode;
  selectedCount: number;
  selectedSum: number;
  selectableCount: number;
  progress: { done: number; total: number } | null;
  onSelectAll: () => void;
  onClear: () => void;
  onSubmit: () => void;
};

export const BulkHandoverBar = ({
  mode,
  selectedCount,
  selectedSum,
  selectableCount,
  progress,
  onSelectAll,
  onClear,
  onSubmit,
}: BulkHandoverBarProps) => {
  const { t, i18n } = useTranslation("newOrders");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const number = (value: number) => formatNumberLocalized(value, { language });
  const busy = progress !== null;
  const blocked = mode.kind === "blocked";
  const isAdmin = mode.kind === "admin";

  const title =
    selectedCount > 0
      ? t("cancelled.bulk.selected", {
          count: selectedCount,
          value: number(selectedCount),
          sum: formatMoneyLocalized(selectedSum, { language }),
        })
      : t("cancelled.bulk.none");
  const hint = t(`cancelled.bulk.hint.${mode.kind}`);
  const submitLabel = t(isAdmin ? "cancelled.bulk.submitAdmin" : "cancelled.bulk.submit", {
    value: number(selectedCount),
  });
  const progressLabel = progress
    ? t("cancelled.bulk.progress", { done: number(progress.done), total: number(progress.total) })
    : undefined;

  return (
    <SelectionRegion
      label={t("cancelled.bulk.region")}
      inline
      idle={selectedCount === 0}
      title={title}
      hint={hint}
      action={
        <>
          {selectedCount < selectableCount ? (
            <Button variant="ghost" size="sm" leftIcon={ListChecks} disabled={busy} onClick={onSelectAll}>
              {t("cancelled.bulk.selectAll", { value: number(selectableCount) })}
            </Button>
          ) : null}
          {selectedCount > 0 ? (
            <Button variant="ghost" size="sm" leftIcon={X} disabled={busy} onClick={onClear}>
              {t("cancelled.bulk.clear")}
            </Button>
          ) : null}
          <Button
            variant={isAdmin ? "secondary" : "primary"}
            size="sm"
            leftIcon={isAdmin ? <ShieldAlert className="text-warning-fg" /> : CircleCheck}
            aria-haspopup={isAdmin ? "dialog" : undefined}
            loading={busy}
            loadingText={progressLabel}
            // Yuklanishda `disabled` EMAS (Button: fokus tugmada qoladi, `onClick` o'zi chaqirilmaydi).
            disabled={!busy && (selectedCount === 0 || blocked)}
            title={blocked ? t("cancelled.notify.qrFirst") : undefined}
            onClick={onSubmit}
            className="max-md:flex-[1_1_auto]"
          >
            {submitLabel}
          </Button>
        </>
      }
    />
  );
};
