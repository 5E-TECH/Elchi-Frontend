import * as yup from "yup";
import {
  CAMPAIGN_CHANNELS,
  createAudienceDraft,
  toScheduledAt,
  type AudienceDraft,
  type AudienceTarget,
  type CampaignPayload,
} from "../../../entities/notification-campaign";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
  type NotificationCategory,
  type NotificationPriority,
} from "../../../entities/notification-inbox";
import { isInAppLink } from "../../../entities/notification-inbox/lib/inAppLink";

/**
 * (2026-12-21) `/notifications` va `/notification` — xabar YUBORISH bo'limi (faqat superadmin/admin): qabul qiluvchi uni
 * bossa yuborish sahifasiga (yoki «Ruxsat yo'q») tushardi. O'z xabarlari — `/inbox`.
 */
export const isSendSectionLink = (link: string) => /^\/notifications?(?:[/?#]|$)/i.test(link.trim());

/** Backend DTO chegaralari (notification-service DispatchNotificationDto). */
export const DISPATCH_LIMITS = { title: 255, body: 4096, link: 512, groupKey: 255 } as const;

/**
 * «Kimga» rejimlari (KM-2): Bitta odam · Tanlangan ro'yxat · Auditoriya · Hamma. «Rol» rejimi olindi — rollar va mijozlar
 * endi «Auditoriya» konstruktorida, u doim kampaniya (`POST /notifications/campaigns`, ega KM-S1). Qolgan uchtasi —
 * sinxron `POST /notifications/dispatch`.
 */
export type RecipientMode = "single" | "list" | "audience" | "all";
export const RECIPIENT_MODES: readonly RecipientMode[] = ["single", "list", "audience", "all"];

/** Kampaniya yuborish vaqti (KM-3): «Darhol» yoki «Belgilangan vaqtda» (Toshkent kuni va soati). */
export type CampaignSendWhen = "now" | "scheduled";
export type CampaignScheduleValue = { when: CampaignSendWhen; day: string; time: string };
export const createDefaultSchedule = (): CampaignScheduleValue => ({ when: "now", day: "", time: "" });

export type DispatchFormValues = {
  mode: RecipientMode;
  recipient_id: string;
  recipient_ids: string[];
  /** «Auditoriya» konstruktori qoralamasi (kampaniya nishoni). */
  audience: AudienceDraft;
  /** Kampaniya yuborish vaqti — faqat «Auditoriya» da (sinxron yuborish doim darhol). */
  schedule: CampaignScheduleValue;
  realtime: boolean;
  telegram: boolean;
  /** SMS — pullik; faqat telefoni bor qabul qiluvchilarga (chegara serverda). */
  sms: boolean;
  /** Web push — bildirishnomani yoqqan qurilmalarga. */
  push: boolean;
  /**
   * Telegram nishoni (ixtiyoriy, TgYRqaTk): market tanlansa — o'sha marketning ulangan guruhiga;
   * tanlanmasa — har bir qabul qiluvchining SHAXSIY Telegram chatiga (ulanmaganlar `skipped`,
   * ilova ichidagi xabar baribir yetadi).
   */
  telegram_market_id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  link: string;
  group_key: string;
};

/** Qayta yuborishda dublikat bo'lmasligi uchun: bir forma — bitta kalit. */
/**
 * (2026-12-19 FE-12) Guruh kaliti — texnik, formada KO'RINMAYDI. Avval majburiy maydon edi: eski kalit
 * yozilsa yangi xabar o'rniga eskisi jimgina yangilanardi; bir soniyada ikki yuborish ham to'qnashardi.
 * Endi har forma uchun takrorlanmas (vaqt + tasodifiy qo'shimcha).
 */
export const createGroupKey = (now = new Date()) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `xabar-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}-${random}`;
};

export const createDefaultValues = (): DispatchFormValues => ({
  mode: "single",
  recipient_id: "",
  recipient_ids: [],
  audience: createAudienceDraft(),
  schedule: createDefaultSchedule(),
  realtime: true,
  telegram: false,
  sms: false,
  push: false,
  telegram_market_id: "",
  title: "",
  body: "",
  category: "system",
  priority: "normal",
  link: "",
  group_key: createGroupKey(),
});

type Translate = (key: string, options?: Record<string, unknown>) => string;

export const createDispatchSchema = (t: Translate) =>
  yup.object({
    mode: yup.string<RecipientMode>().oneOf([...RECIPIENT_MODES]).required(),
    recipient_id: yup.string().default("").when("mode", {
      is: "single",
      then: (schema) => schema.required(t("dispatch.errors.recipient")),
    }),
    recipient_ids: yup
      .array(yup.string().required())
      .default([])
      .when("mode", {
        is: "list",
        then: (schema) => schema.min(1, t("dispatch.errors.recipients")),
      }),
    // Konstruktor holati alohida tekshiriladi (`audienceGate`) — xatolar kartaning o'zida.
    audience: yup.mixed<AudienceDraft>().required(),
    // Sana/soat tekshiruvi tungi taqiq siyosatiga bog'liq — formaning o'zida (`scheduleErrors`).
    schedule: yup.mixed<CampaignScheduleValue>().required(),
    realtime: yup.boolean().required(),
    telegram: yup.boolean().required(),
    sms: yup.boolean().required(),
    push: yup.boolean().required(),
    // Market ixtiyoriy: tanlanmasa Telegram shaxsiy chatga ketadi (backend TgYRqaTk).
    telegram_market_id: yup.string().default(""),
    title: yup
      .string()
      .trim()
      .required(t("dispatch.errors.title"))
      .max(DISPATCH_LIMITS.title, t("dispatch.errors.tooLong", { max: DISPATCH_LIMITS.title })),
    body: yup
      .string()
      .default("")
      .max(DISPATCH_LIMITS.body, t("dispatch.errors.tooLong", { max: DISPATCH_LIMITS.body })),
    category: yup.string<NotificationCategory>().oneOf([...NOTIFICATION_CATEGORIES]).required(),
    priority: yup.string<NotificationPriority>().oneOf([...NOTIFICATION_PRIORITIES]).required(),
    // (FE-8) Faqat ilova ichidagi yo'l (`/orders/1`) — qo'ng'iroqcha va quti boshqasini ochmaydi.
    link: yup
      .string()
      .default("")
      .trim()
      .test("in-app-link", t("dispatch.errors.link"), (value) => !value || isInAppLink(value))
      .test("not-send-section", t("dispatch.errors.linkSendPage"), (value) => !value || !isSendSectionLink(value))
      .max(DISPATCH_LIMITS.link, t("dispatch.errors.tooLong", { max: DISPATCH_LIMITS.link })),
    // Kampaniyada guruh kaliti yo'q (backend `campaign:<id>` ni o'zi qo'yadi) — faqat sinxron yuborishda majburiy.
    group_key: yup
      .string()
      .trim()
      .when("mode", {
        is: "audience",
        then: (schema) => schema.default(""),
        otherwise: (schema) => schema.required(t("dispatch.errors.groupKey")),
      })
      .max(DISPATCH_LIMITS.groupKey, t("dispatch.errors.tooLong", { max: DISPATCH_LIMITS.groupKey })),
  });

export type DispatchPayload = {
  type: string;
  title: string;
  body?: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  link?: string;
  group_key: string;
  /** `in_app` doim bor. */
  channels: Array<"in_app" | "realtime" | "telegram" | "sms" | "push">;
  recipient_id?: string;
  recipient_ids?: string[];
  broadcast?: true;
  /** Faqat market tanlanganda; yo'q bo'lsa backend Telegram'ni shaxsiy chatga yuboradi. */
  telegram?: { market_id: string };
  /**
   * Urinish UUID'si (takror himoyasi) — `buildDispatchPayload` qo'ymaydi, forma yuborish paytida qo'shadi
   * (`model/clientRequestId.ts`).
   */
  client_request_id?: string;
};

export const buildDispatchPayload = (values: DispatchFormValues): DispatchPayload => {
  const channels: DispatchPayload["channels"] = ["in_app"];
  if (values.realtime) channels.push("realtime");
  if (values.telegram) channels.push("telegram");
  if (values.sms) channels.push("sms");
  if (values.push) channels.push("push");

  const body = values.body.trim();
  const link = values.link.trim();
  const target =
    values.mode === "single"
      ? { recipient_id: values.recipient_id }
      : values.mode === "list"
        ? { recipient_ids: values.recipient_ids }
        : { broadcast: true as const };

  return {
    // Backend `type` ni majburiy qiladi (`{domain}.{event}`) — qo'lda yuborilgan xabar.
    type: `${values.category}.manual`,
    title: values.title.trim(),
    ...(body ? { body } : {}),
    category: values.category,
    priority: values.priority,
    ...(link ? { link } : {}),
    group_key: values.group_key.trim(),
    channels,
    ...target,
    ...(values.telegram && values.telegram_market_id ? { telegram: { market_id: values.telegram_market_id } } : {}),
  };
};

/**
 * «Auditoriya» → `POST /notifications/campaigns` tanasi. Kanallar — faqat kampaniyada ruxsat etilganlari (`in_app`
 * doim, «Ochiq ekranga», Push, SMS — KM-5); Telegram yuborilmaydi (backend 400). Guruh kaliti yo'q. «Belgilangan
 * vaqtda» (KM-3) — `scheduled_at` Toshkent vaqti `+05:00` bilan; «Darhol» da `scheduled_at` umuman yo'q.
 */
export const buildCampaignPayload = (values: DispatchFormValues, target: AudienceTarget): CampaignPayload => {
  const channels: CampaignPayload["channels"] = ["in_app"];
  if (values.realtime) channels.push("realtime");
  if (values.push) channels.push("push");
  if (values.sms) channels.push("sms");
  const body = values.body.trim();
  const link = values.link.trim();
  return {
    ...target,
    type: `${values.category}.manual`,
    category: values.category,
    priority: values.priority,
    title: values.title.trim(),
    ...(body ? { body } : {}),
    ...(link ? { link } : {}),
    channels: channels.filter((channel) => (CAMPAIGN_CHANNELS as readonly string[]).includes(channel)),
    ...(values.schedule?.when === "scheduled" && values.schedule.day && values.schedule.time
      ? { scheduled_at: toScheduledAt(values.schedule.day, values.schedule.time) }
      : {}),
  };
};

/**
 * Auditoriya preview'iga qo'shimcha (KM-5): SMS tanlansa — `channels` (javobda rozilik bo'yicha `sms` bloki) va matn
 * (`title: body` — bo'laklar soni va narx shundan). SMS tanlanmasa — hech narsa (so'rov avvalgidek).
 */
export const campaignPreviewExtras = (
  values: Pick<DispatchFormValues, "sms" | "title" | "body">,
): { channels?: string[]; title?: string; body?: string } => {
  if (!values.sms) return {};
  const title = values.title?.trim() ?? "";
  const body = values.body?.trim() ?? "";
  return {
    channels: ["in_app", "sms"],
    ...(title ? { title } : {}),
    ...(body ? { body } : {}),
  };
};
