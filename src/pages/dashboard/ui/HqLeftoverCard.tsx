import { ChevronRight, PackageX } from "lucide-react";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useHqLeftoverSummary } from "../../../features/hq-leftover";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { buttonClasses, Card } from "../../../shared/ui/primitives";

/**
 * «BOSH OFISDA QOLIB KETGANLAR» (Trello ZQ5cb1KC TC7): pochta jo'natilganda sabab bilan qoldirilgan va hali jo'natilmagan
 * buyurtmalar soni — superadmin, admin va Bosh ofis registratori (`enabled`). Son 0 yoki so'rov xatosi — karta yo'q
 * (bosh sahifa buzilmaydi). Ish kuni almashganda xuddi shu son bilan bitta eslatma ham keladi (backend).
 */
const HqLeftoverCard = ({ enabled }: { enabled: boolean }) => {
  const { t, i18n } = useTranslation("common");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { data } = useHqLeftoverSummary(enabled);
  if (!enabled || !data || data.count <= 0) return null;

  const format = (value: number) => formatNumberLocalized(value, { language });
  const days = data.oldestAgeDays;
  const details = [
    data.postsCount > 0 ? t("hqLeftover.dashboard.posts", { count: data.postsCount, value: format(data.postsCount) }) : null,
    days > 0 ? t("hqLeftover.dashboard.since", { count: days, value: format(days) }) : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <Card
      divided={false}
      title={t("hqLeftover.dashboard.title")}
      description={t("hqLeftover.dashboard.hint")}
      actions={
        <Link to="/mails/today" className={buttonClasses({ variant: "link", size: "sm" })}>
          {t("hqLeftover.dashboard.open")}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      }
    >
      <div className="flex min-w-0 items-center gap-3" data-testid="hq-leftover-card">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning-fg">
          <PackageX aria-hidden="true" size={22} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[22px] leading-[30px] font-bold text-text">
            {t("hqLeftover.dashboard.count", { count: data.count, value: format(data.count) })}
          </span>
          {details.length ? <span className="text-[13px] text-text-muted">{details.join(" · ")}</span> : null}
        </span>
      </div>
    </Card>
  );
};

export default memo(HqLeftoverCard);
