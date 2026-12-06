// dizayn-v2: superadmin-integrations-site-sync, admin-integrations-site-sync
import { useTranslation } from "react-i18next";
import { Clock, ListPlus } from "lucide-react";
import { getIntegrationErrorMessage } from "../../../entities/integrations";
import {
  neverSentConflictOf,
  useEnqueueNeverSent,
  type NeverSentBlockedReason,
  type NeverSentEnqueueResult,
} from "../../../entities/integrations/siteSync";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import { Button, Card, useConfirm } from "../../../shared/ui/primitives";
import { CardHeading } from "./siteUi";

/**
 * «YUBORILMAGAN ESKI BUYURTMALAR» (maket `*-integrations-site-sync`, mk 4; Beepost «Eski buyurtmalar») — «Status
 * yuborish» tabining pastida. Shu saytdan olingan, sotilgan yoki bekor qilingan, lekin saytga HECH QACHON yuborilmagan
 * buyurtmalar (odatda status yuborish keyinroq yoqilganda). «N tasini navbatga qo'shish» — tasdiq bilan
 * `POST …/sync/never-sent/enqueue` (bir martada ≤ 1000, qolgani `remaining`); «Ro'yxatni ko'rish» — `?f=never_sent`.
 *
 * Ulanish to'silgan bo'lsa (o'chiq, status yuborish o'chiq, status yo'li yo'q) tugma o'chiq va sababi yoziladi; 409
 * sababi (`inactive | disabled | no_endpoint | busy`) xabarda o'zbekcha matn bilan.
 */

/** Backend bir chaqiruvda ko'pi bilan shuncha buyurtmani navbatga qo'yadi (`NEVER_SENT_ENQUEUE_MAX`). */
export const NEVER_SENT_BATCH = 1000;

export type NeverSentCardProps = {
  siteId: string | number;
  siteName: string;
  /** `counts.never_sent` — `null` (noma'lum) bo'lsa karta chizilmaydi (chaqiruvchi tekshiradi). */
  count: number;
  /** Ulanish to'silgan bo'lsa sababi (`null` — yuboriladi). */
  blocked: NeverSentBlockedReason | null;
  /** «Ro'yxatni ko'rish» — `never_sent` filtri; allaqachon shu filtrda bo'lsa `undefined` (tugma yo'q). */
  onShowList?: () => void;
};

export const NeverSentCard = ({ siteId, siteName, count, blocked, onShowList }: NeverSentCardProps) => {
  const { t, i18n } = useTranslation("integrations");
  const num = (value: number) => formatNumberLocalized(value, { language: i18n.language });
  const confirm = useConfirm();
  const enqueue = useEnqueueNeverSent();
  const batch = Math.min(count, NEVER_SENT_BATCH);

  const report = (result: NeverSentEnqueueResult) => {
    const notes = [
      result.skipped.action_off > 0 ? t("sites.neverSent.skippedOff", { count: num(result.skipped.action_off) }) : null,
      result.skipped.no_stage > 0 ? t("sites.neverSent.skippedStage", { count: num(result.skipped.no_stage) }) : null,
      result.skipped.already_queued > 0 ? t("sites.neverSent.skippedQueued", { count: num(result.skipped.already_queued) }) : null,
      result.remaining > 0 ? t("sites.neverSent.remaining", { count: num(result.remaining) }) : null,
    ].filter(Boolean);
    const description = notes.length ? notes.join(" ") : undefined;
    if (result.queued > 0) notify.success(t("sites.neverSent.queued", { count: num(result.queued) }), { description });
    else notify.info(t("sites.neverSent.nothingQueued"), { description });
  };

  const run = async () => {
    if (blocked || enqueue.isPending) return;
    const ok = await confirm({
      title: t("sites.neverSent.confirmTitle"),
      description: t("sites.neverSent.confirmText", { count: num(batch), site: siteName }),
      note: count > NEVER_SENT_BATCH ? t("sites.neverSent.confirmBatch", { count: num(NEVER_SENT_BATCH) }) : undefined,
      confirmLabel: t("sites.neverSent.confirm"),
      confirmIcon: ListPlus,
    });
    if (!ok) return;
    try {
      report(await enqueue.mutateAsync({ id: siteId }));
    } catch (error) {
      const reason = neverSentConflictOf(error);
      notify.error(t("sites.neverSent.failed"), {
        description: reason ? t(`sites.neverSent.reason.${reason}`) : getIntegrationErrorMessage(error) || undefined,
      });
    }
  };

  return (
    <Card
      title={<CardHeading icon={Clock}>{t("sites.neverSent.title")}</CardHeading>}
      divided
      bodyClassName="flex flex-col gap-4"
      aria-label={t("sites.neverSent.title")}
    >
      <p className="text-[13px] leading-[18px] text-text">{t("sites.neverSent.text", { count: num(count) })}</p>
      {blocked ? (
        <p role="note" className="text-[13px] font-semibold leading-[18px] text-warning-fg">
          {t(`sites.neverSent.reason.${blocked}`)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 max-md:[&>*]:flex-1">
        <Button
          size="sm"
          leftIcon={ListPlus}
          disabled={Boolean(blocked)}
          loading={enqueue.isPending}
          onClick={() => void run()}
          className="max-md:min-h-11"
        >
          {t("sites.neverSent.enqueue", { count: num(batch) })}
        </Button>
        {onShowList ? (
          <Button variant="ghost" size="sm" onClick={onShowList} className="max-md:min-h-11">
            {t("sites.neverSent.showList")}
          </Button>
        ) : null}
      </div>
    </Card>
  );
};

export default NeverSentCard;
