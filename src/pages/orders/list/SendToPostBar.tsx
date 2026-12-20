// dizayn-v2: manager-orders-list-cancelled, courier-orders-cancelled
import { Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { Button } from "../../../shared/ui/primitives";
import { sendToPostSuffix, type SendToPostDestination } from "./useSendToPostFlow";

type Props = {
  destination: SendToPostDestination;
  /** Jo'natilmagan hamma bekorlar soni (`{ all: true }` jo'natadigani); noma'lum — `null`, «Hammasini …» chiqmaydi. */
  total: number | null;
  selectedCount: number;
  pending: boolean;
  /** Telefon: pastki menyu ustidagi yopishqoq panel; aks holda — ro'yxat ustidagi qator. */
  phone: boolean;
  onSendAll: () => void;
  onSendSelected: () => void;
  onClear: () => void;
};

/**
 * BEKORLARNI JO'NATISH PANELI — menejer (Bosh ofisga) va kuryer (filialga) uchun bitta (ega 2026-12-19: «hammasini bir
 * martada jo'natish»). «Hammasini …» tanlovsiz ham turadi; tanlangani bo'lsa — asosiy amal tanlanganlarniki, yonida
 * «Hammasini …» va «Tanlovni bekor qilish». Hamma jo'natilmaganlar tanlangan bo'lsa ikki tugma bir ish qiladi — bittasi.
 */
export const SendToPostBar = ({
  destination,
  total,
  selectedCount,
  pending,
  phone,
  onSendAll,
  onSendSelected,
  onClear,
}: Props) => {
  const { t, i18n } = useTranslation("orders");
  const count = (value: number) => formatNumberLocalized(value, { language: i18n.resolvedLanguage ?? i18n.language });
  const suffix = sendToPostSuffix(destination);
  const hasSelection = selectedCount > 0;
  const showAll = total !== null && total > 0 && (!hasSelection || selectedCount < total);
  if (!hasSelection && !showAll) return null;

  const label = t(hasSelection ? "ordersList.selectionLabel" : "sendToPost.barLabel");
  const allText = t(`sendToPost.allTo${suffix.place}`, { value: count(total ?? 0) });
  const clearButton = hasSelection ? (
    <Button variant="ghost" size={phone ? "md" : "sm"} disabled={pending} onClick={onClear}>
      {t("ordersList.clearSelection")}
    </Button>
  ) : null;
  const selectedText = t("ordersList.selectedCount", { count: selectedCount });

  if (phone) {
    return (
      <>
        <div aria-hidden="true" className={hasSelection ? "h-32 shrink-0" : "h-[72px] shrink-0"} />
        <div
          role="region"
          aria-label={label}
          className="fixed inset-x-0 bottom-[var(--shell-bottomnav-h)] z-30 flex flex-col gap-2 border-t border-border bg-surface px-4 py-3"
        >
          {hasSelection ? (
            <>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="min-w-0 text-sm font-semibold text-text">{selectedText}</span>
                {clearButton}
              </div>
              <div className="flex gap-2">
                {showAll ? (
                  <Button
                    variant="secondary"
                    size="lg"
                    compact
                    disabled={pending}
                    aria-label={allText}
                    onClick={onSendAll}
                    className="flex-1"
                  >
                    {t("sendToPost.allShort", { value: count(total) })}
                  </Button>
                ) : null}
                {/* Ikki tugma yonma-yon — 360 px da 3 xonali sonlar sig'ishi uchun ikonkasiz. */}
                <Button
                  size="lg"
                  compact
                  leftIcon={showAll ? undefined : Send}
                  loading={pending}
                  aria-label={t("sendToPost.selected", { value: count(selectedCount) })}
                  onClick={onSendSelected}
                  className="flex-1"
                >
                  {t("sendToPost.selectedShort", { value: count(selectedCount) })}
                </Button>
              </div>
            </>
          ) : (
            // 360 px da to'liq matn 3 xonali son bilan sig'maydi — qayerga ekani tasdiq oynasida va `aria-label` da.
            <Button size="lg" fullWidth compact leftIcon={Send} loading={pending} aria-label={allText} onClick={onSendAll}>
              {t("sendToPost.allPhone", { value: count(total ?? 0) })}
            </Button>
          )}
        </div>
      </>
    );
  }

  return (
    <div
      role="region"
      aria-label={label}
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-5 py-3 ${hasSelection ? "bg-action-soft" : "bg-surface"}`}
    >
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-0.5">
        <span className={`text-sm font-semibold ${hasSelection ? "text-action-fg" : "text-text"}`}>
          {hasSelection ? selectedText : t(`sendToPost.allHint${suffix.owner}`, { value: count(total ?? 0) })}
        </span>
        {destination === "hq" ? (
          <span className="text-xs text-text-muted">{t("ordersList.selectionHint")}</span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {clearButton}
        {showAll ? (
          <Button
            variant={hasSelection ? "secondary" : "primary"}
            size="sm"
            leftIcon={Send}
            disabled={hasSelection && pending}
            loading={!hasSelection && pending}
            onClick={onSendAll}
          >
            {allText}
          </Button>
        ) : null}
        {hasSelection ? (
          <Button size="sm" leftIcon={Send} loading={pending} onClick={onSendSelected}>
            {t("sendToPost.selected", { value: count(selectedCount) })}
          </Button>
        ) : null}
      </div>
    </div>
  );
};
