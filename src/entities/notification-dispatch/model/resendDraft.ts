import type { SentDetail } from "./types";

/**
 * (2026-12-19 FE-11) «Qayta yuborish» — yuborilmagan xabar formaga TO'LDIRILIB ochiladi (avval bo'sh forma
 * ochilardi). Router `state` orqali (URL'ga matn yoki qabul qiluvchi yozilmaydi). Guruh kaliti — YANGI
 * (forma o'zi yaratadi): eski kalit bilan yuborilsa yangi xabar o'rniga eskisi yangilanardi.
 */
export type ResendDraft = {
  title: string;
  body: string;
  link: string;
  category: string | null;
  priority: string | null;
  channels: { realtime: boolean; telegram: boolean; sms: boolean; push: boolean };
  /** Bitta odamga yuborilgan bo'lsa — o'sha odam; aks holda qabul qiluvchilarni qayta tanlash kerak. */
  recipient: { id: string; name: string; role: string | null } | null;
};

export const RESEND_STATE_KEY = "resendDraft";

export const toResendDraft = (detail: SentDetail): ResendDraft => {
  const has = (channel: string) => detail.channels.includes(channel);
  const recipient = detail.audience?.recipient;
  return {
    title: detail.title ?? "",
    body: detail.body ?? "",
    link: detail.link ?? "",
    category: detail.category,
    priority: detail.priority,
    channels: { realtime: has("realtime"), telegram: has("telegram"), sms: has("sms"), push: has("push") },
    recipient:
      detail.audience?.recipient_ids === 1 && recipient
        ? { id: recipient.id, name: recipient.name ?? `#${recipient.id}`, role: recipient.role }
        : null,
  };
};

export const readResendDraft = (state: unknown): ResendDraft | null => {
  if (!state || typeof state !== "object") return null;
  const draft = (state as Record<string, unknown>)[RESEND_STATE_KEY];
  if (!draft || typeof draft !== "object") return null;
  const value = draft as Partial<ResendDraft>;
  return typeof value.title === "string" && value.channels ? (value as ResendDraft) : null;
};
