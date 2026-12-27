// dizayn-v2: (maket yo'q) superadmin-neworders-cancelled-markets
import { useTranslation } from "react-i18next";
import { cx } from "../../../../shared/lib/cx";
import { formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { SegmentedControl } from "../../../../shared/ui/primitives";
import { MARKET_ORDERS_TABS, type MarketOrdersTab } from "../../model/useIntakeRange";

type Props = {
  value: MarketOrdersTab;
  onValueChange: (tab: MarketOrdersTab) => void;
  /** `undefined` — son noma'lum (yuklanmoqda yoki xato): yozilmaydi, yolg'on «0» chiqmaydi. */
  counts: Record<MarketOrdersTab, number | undefined>;
};

/** Market sahifasi bo'limlari «Kutyapti | Qabul qilingan» — «Bekor qilinganlar» dagi katta segment ko'rinishida.
 * Telefonda matn va son kichikroq: 375px da «Qabul qilingan» uch xonali son bilan ham kesilmaydi. */
export const MarketOrdersTabs = ({ value, onValueChange, counts }: Props) => {
  const { t, i18n } = useTranslation("newOrders");
  const language = i18n.resolvedLanguage ?? i18n.language;
  return (
    <div className="px-5 pt-4 max-md:px-3">
      <SegmentedControl<MarketOrdersTab>
        ariaLabel={t("marketOrders.tabs.label")}
        size="lg"
        fullWidth
        value={value}
        onValueChange={onValueChange}
        options={MARKET_ORDERS_TABS.map((tab) => {
          const count = counts[tab];
          return {
            value: tab,
            label: (
              <span className="inline-flex min-w-0 max-w-full items-center gap-2.5 max-md:gap-1 max-md:text-sm">
                <span className="truncate">{t(`marketOrders.tabs.${tab}`)}</span>
                {count === undefined ? null : (
                  <span
                    className={cx(
                      "inline-flex h-6 min-w-7 shrink-0 items-center justify-center rounded-full px-2 text-[13px] font-bold tabular-nums max-md:h-5 max-md:min-w-5 max-md:px-1 max-md:text-xs",
                      tab === value ? "bg-action-soft text-action-fg" : "bg-border text-text-muted",
                    )}
                  >
                    {formatNumberLocalized(count, { language })}
                  </span>
                )}
              </span>
            ),
          };
        })}
      />
    </div>
  );
};
