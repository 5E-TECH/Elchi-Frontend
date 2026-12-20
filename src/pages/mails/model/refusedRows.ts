import type { TFunction } from "i18next";
import type { MailItem } from "../../../entities/mails";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import type { Tone } from "../../../shared/ui/primitives";
import { isClosedMail, toMailListRow, type MailListRow } from "./mailsLists";
import { formatOrderIdRef } from "../../../shared/lib/orderNumber";

/**
 * Bekor pochta qatorini kim ko'ryapti: kuryer — o'zi jo'natganlari, `incoming` — menga qabulga kelganlari (filial,
 * Bosh ofis), `outgoing` — filialim Bosh ofisga jo'natganlari, `branches` — admin: filiallar hali qabul qilmaganlari.
 */
export type RefusedAudience = "courier" | "incoming" | "outgoing" | "branches";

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
const returnedKey = (mail: MailItem, audience: RefusedAudience, toHq: boolean): string =>
  audience === "courier"
    ? toHq
      ? "refused.marks.returnedToYouHq"
      : "refused.marks.returnedToYou"
    : isReturnedByHq(mail, audience)
      ? "refused.marks.returnedByHq"
      : "refused.marks.returnedToCourier";

/** Belgida ko'pi bilan shuncha raqam sanaladi, qolgani — «+N». */
const UNRECEIVED_SHOWN = 5;

/** Shu pochtada qabul qilinmay jo'natuvchiga qaytgan buyurtmalar raqami (ega 2026-12-20). */
const unreceivedIds = (mail: MailItem): string[] => [
  ...new Set((mail.unreceived_orders ?? []).map((item) => String(item?.order_id ?? "").trim()).filter(Boolean)),
];

/** «2 tasi qabul qilinmadi: №EL-100101, №EL-100102» — kuryer qaysilari ekanini pochtani ochmasdan ko'radi. */
const unreceivedMark = (ids: readonly string[], t: TFunction, language: string) => ({
  tone: "warning" as const,
  label: t("mailsShell:refused.marks.unreceived", {
    value: formatNumberLocalized(ids.length, { language }),
    orders:
      ids
        .slice(0, UNRECEIVED_SHOWN)
        .map(formatOrderIdRef)
        .join(", ") + (ids.length > UNRECEIVED_SHOWN ? ` +${ids.length - UNRECEIVED_SHOWN}` : ""),
  }),
});

const statusOf = (
  mail: MailItem,
  audience: RefusedAudience,
  toHq: boolean,
  t: TFunction,
): { tone: Tone; label: string } => {
  const closed = isClosedMail(mail);
  // Yopilgan, lekin hech biri olinmagan — «qabul qildi» emas: qabul qilinmay qolgan yoki hammasi «Filialga
  // qaytarish» bilan boshqa pochtada qaytgan (yopilganda son — faqat qabul qilinganlar).
  if (closed && Number(mail.order_quantity ?? 0) === 0) {
    const key = unreceivedIds(mail).length > 0 ? "noneReceived" : "allReturned";
    return { tone: "warning", label: t(`mailsShell:refused.status.${key}`) };
  }
  if (audience === "outgoing" || audience === "branches") {
    return closed
      ? { tone: "success", label: t("mailsShell:refused.status.hqReceived") }
      : { tone: "warning", label: t("mailsShell:refused.status.hqWaiting") };
  }
  return closed
    ? { tone: "success", label: t(`mailsShell:refused.status.${toHq ? "hqReceived" : "branchReceived"}`) }
    : { tone: "danger", label: t("mails:statusRejected") };
};

/**
 * Bekor pochta → ro'yxat qatori: holat, «N kundan beri kutmoqda», qaytganlik izohi, kimdan va qayerga.
 * `toHq` — ko'rayotgan kuryer Bosh ofisniki (bekorlarini filial emas, Bosh ofis qabul qiladi).
 */
export const toRefusedRow = (
  mail: MailItem,
  {
    audience,
    toHq = false,
    t,
    language,
    now,
  }: { audience: RefusedAudience; toHq?: boolean; t: TFunction; language: string; now?: number },
): MailListRow => {
  const closed = isClosedMail(mail);
  const days = closed ? null : getWaitingDays(mail.createdAt, now);
  const unreceived = unreceivedIds(mail);
  const marks = [
    ...(unreceived.length > 0 ? [unreceivedMark(unreceived, t, language)] : []),
    ...(!closed && mail.returned_from_post_id
      ? [{ tone: "warning" as const, label: t(`mailsShell:${returnedKey(mail, audience, toHq)}`) }]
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
  // Admin uchun muhimi — pochta QAYSI filialda kutayotgani (jo'natuvchining filiali emas: Bosh ofis qaytargani ham bor).
  const branch = audience === "branches" ? mail.destination_branch : mail.sender?.branch;
  const sender = { branch: branch?.name?.trim() || null, name: mail.sender?.name?.trim() || null };
  return {
    ...toMailListRow(mail, {
      status: statusOf(mail, audience, toHq, t),
      regionFallback: (id) => t("mails:regionFallback", { id }),
    }),
    marks,
    sender: sender.branch || sender.name ? sender : null,
    destination: audience === "courier" ? mail.destination_branch?.name?.trim() || null : null,
    closed,
    returnedByHq: audience === "incoming" && isReturnedByHq(mail, audience),
  };
};
