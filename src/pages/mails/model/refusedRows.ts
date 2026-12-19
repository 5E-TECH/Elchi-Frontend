import type { TFunction } from "i18next";
import type { MailItem } from "../../../entities/mails";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import type { Tone } from "../../../shared/ui/primitives";
import { isClosedMail, toMailListRow, type MailListRow } from "./mailsLists";

/**
 * Bekor pochta qatorini kim ko'ryapti: kuryer — o'zi jo'natganlari, `incoming` — menga qabulga kelganlari (filial,
 * Bosh ofis), `outgoing` — filialim Bosh ofisga jo'natganlari.
 */
export type RefusedAudience = "courier" | "incoming" | "outgoing";

const DAY_MS = 86_400_000;

/** Pochta necha kundan beri turibdi (to'liq sutka); bir kundan kam yoki sana noto'g'ri — `null`. */
export const getWaitingDays = (createdAt: string, now = Date.now()): number | null => {
  const days = Math.floor((now - new Date(createdAt).getTime()) / DAY_MS);
  return Number.isFinite(days) && days >= 1 ? days : null;
};

/** 1 kun — oddiy, 2–3 kun — ogohlantirish, 4 kundan — qizil. */
export const waitingTone = (days: number): Tone => (days >= 4 ? "danger" : days >= 2 ? "warning" : "neutral");

/** Menga kelgan va jo'natuvchisi kuryer emas, qaytgan — Bosh ofis filialga qaytargan pochta. */
export const isReturnedByHq = (
  mail: Pick<MailItem, "returned_from_post_id" | "sender">,
  audience: RefusedAudience,
): boolean => audience !== "courier" && Boolean(mail.returned_from_post_id) && mail.sender?.role !== "courier";

/** Qabul qiluvchi olmagan, jo'natuvchiga qaytgan buyurtmalar pochtasi — kimga ko'rinsa, o'shaga mos izoh. */
const returnedKey = (mail: MailItem, audience: RefusedAudience): string =>
  audience === "courier"
    ? "refused.marks.returnedToYou"
    : isReturnedByHq(mail, audience)
      ? "refused.marks.returnedByHq"
      : "refused.marks.returnedToCourier";

const statusOf = (
  mail: MailItem,
  audience: RefusedAudience,
  t: TFunction,
): { tone: Tone; label: string } => {
  const closed = isClosedMail(mail);
  if (audience === "outgoing") {
    return closed
      ? { tone: "success", label: t("mailsShell:refused.status.hqReceived") }
      : { tone: "warning", label: t("mailsShell:refused.status.hqWaiting") };
  }
  return closed
    ? { tone: "success", label: t("mailsShell:refused.status.branchReceived") }
    : { tone: "danger", label: t("mails:statusRejected") };
};

/** Bekor pochta → ro'yxat qatori: holat, «N kundan beri kutmoqda», qaytganlik izohi, kimdan va qayerga. */
export const toRefusedRow = (
  mail: MailItem,
  { audience, t, language, now }: { audience: RefusedAudience; t: TFunction; language: string; now?: number },
): MailListRow => {
  const closed = isClosedMail(mail);
  const days = closed ? null : getWaitingDays(mail.createdAt, now);
  const marks = [
    ...(!closed && mail.returned_from_post_id
      ? [{ tone: "warning" as const, label: t(`mailsShell:${returnedKey(mail, audience)}`) }]
      : []),
    ...(days === null
      ? []
      : [
          {
            tone: waitingTone(days),
            label: t("mailsShell:refused.marks.waiting", { count: days, value: formatNumberLocalized(days, { language }) }),
          },
        ]),
  ];
  const sender = { branch: mail.sender?.branch?.name?.trim() || null, name: mail.sender?.name?.trim() || null };
  return {
    ...toMailListRow(mail, {
      status: statusOf(mail, audience, t),
      regionFallback: (id) => t("mails:regionFallback", { id }),
    }),
    marks,
    sender: sender.branch || sender.name ? sender : null,
    destination: audience === "courier" ? mail.destination_branch?.name?.trim() || null : null,
    closed,
    returnedByHq: audience === "incoming" && isReturnedByHq(mail, audience),
  };
};
