import type { TFunction } from "i18next";
import { formatOrderIdRef } from "./orderNumber";

/**
 * QISMAN NATIJA (2026-12-19): ko'p buyurtmali amalda bittasi yozilmasa qolganlari bajarilaveradi, backend bajarilmaganini
 * `failed: [{ order_id, reason, message }]` da beradi (bekorni jo'natish va qabul qilish, kuryerga biriktirish, filialga
 * jo'natish). `reason` — mashina kodi (matni `common:orderIssues.<reason>`), `message` — serverning zaxira matni: ba'zi
 * amallarda kod yo'q, faqat matn bor.
 */
export type OrderIssue = { orderId: string; reason: string | null; message: string | null };

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const toText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";

/** `[{ order_id, reason, message }]` — raqamsiz qatorlar tashlab yuboriladi, takrori bitta. Ro'yxat emas — `[]`. */
export const readOrderIssues = (value: unknown): OrderIssue[] => {
  if (!Array.isArray(value)) return [];
  const issues = new Map<string, OrderIssue>();
  for (const item of value) {
    const row = asRecord(item);
    const orderId = toText(row.order_id);
    if (!orderId || issues.has(orderId)) continue;
    issues.set(orderId, { orderId, reason: toText(row.reason) || null, message: toText(row.message) || null });
  }
  return [...issues.values()];
};

/** Amal javobidagi (`{ data: { failed } }` yoki `{ failed }`) bajarilmagan buyurtmalar; eski backend — `[]`. */
export const readFailedOrders = (payload: unknown): OrderIssue[] => {
  const root = asRecord(payload);
  return readOrderIssues(asRecord(root.data ?? root).failed);
};

const SHARED_REASONS: ReadonlySet<string> = new Set([
  "changed",
  "not_in_post",
  "update_failed",
  // Bekor pochta qabuli (ega 2026-12-20): hamkasbi «kelmagan» deb qaytargan; qaytaradigan jo'natuvchi topilmadi.
  "returned_to_sender",
  "sender_unknown",
]);

/** Bitta buyurtma sababi: tarjima → server matni → «sababi aniqlanmadi». */
export const orderIssueText = (t: TFunction, issue: OrderIssue): string =>
  issue.reason && SHARED_REASONS.has(issue.reason)
    ? t(`common:orderIssues.${issue.reason}`)
    : (issue.message ?? t("common:orderIssues.unknown"));

/** Xabarda ko'pi bilan shuncha buyurtma sababi bilan sanaladi, qolgani — «+N». */
const ISSUES_SHOWN = 5;

type DescribeOptions = {
  /** Sabab matni boshqa joydan (masalan jo'natish sabablari); sukut — {@link orderIssueText}. */
  textOf?: (issue: OrderIssue) => string;
  /** Hammasi nechta — `issues` kesilgan bo'lsa (server rad javobida ko'pi bilan 50 ta beradi). */
  total?: number;
};

/** «№EL-100588 — shu orada o'zgardi; №EL-100589 — yozilmay qoldi; +3» (`t` — `common` yuklangan tarjimachi). */
export const describeOrderIssues = (
  t: TFunction,
  issues: readonly OrderIssue[],
  { textOf = (issue) => orderIssueText(t, issue), total = issues.length }: DescribeOptions = {},
): string => {
  const rest = Math.max(total, issues.length) - Math.min(issues.length, ISSUES_SHOWN);
  return [
    ...issues.slice(0, ISSUES_SHOWN).map((issue) => `${formatOrderIdRef(issue.orderId)} — ${textOf(issue)}`),
    ...(rest > 0 ? [`+${rest}`] : []),
  ].join("; ");
};
