// dizayn-v2: (maket yo'q) superadmin-mails-detail-send-dialog, registrator-mails-detail-send-dialog
import { useId, useState, type FormEvent } from "react";
import { ScanLine, Send, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { PostOrder } from "../../../../entities/mails";
// To'g'ridan-to'g'ri modul: sahifa testlari `entities/mails` ni to'liq mock qiladi — sabablar ro'yxati doim haqiqiy.
import {
  POST_DISPATCH_REASON_MAX_LENGTH,
  POST_DISPATCH_REASON_MIN_LENGTH,
  POST_LEFT_BEHIND_REASONS,
  type PostLeftBehindReason,
} from "../../../../entities/mails/lib/postLeftBehind";
import { cx } from "../../../../shared/lib/cx";
import { formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { formatOrderIdRef } from "../../../../shared/lib/orderNumber";
import { Button, Dialog, Field, TextInput } from "../../../../shared/ui/primitives";
import { useOrderRowView } from "../model/useOrderRowView";

/** Oyna ma'lumoti: `null` — yopiq. */
export type DispatchCheck = {
  /** Pochtadagi buyurtmalar (N). */
  total: number;
  /** Tanlanganlar (skan, qo'lda yoki skansiz). */
  selected: number;
  /** Pochtada qoladigan (tanlanmagan) qatorlar — sahifada bor. */
  leftBehind: PostOrder[];
  /** Server aytgan, sahifada hali yo'q qoldiq id'lari (sahifa ochilgandan keyin tushgan). */
  extraLeftBehindIds: string[];
  /** Skansiz tanlanganlar («Barchasini tanlash», katakcha) — faqat superadmin. */
  unscanned: PostOrder[];
  /** Server rad etgan bo'lsa — sababi (oynaning tepasida). */
  notice?: string | null;
};

export type DispatchCheckDecision = {
  /** Qoldiq bo'lsa — sabab (aks holda `null`). */
  reason: PostLeftBehindReason | null;
  note: string | null;
  /** Skansiz tanlov bo'lsa — superadmin sababi. */
  unscannedReason: string | null;
};

/** `.el-choice-card` — `ReceiveRestDialog` dagi bilan bir xil, ixchamroq. */
const CARD =
  "flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm " +
  "transition-[background-color,border-color] duration-150 motion-reduce:transition-none " +
  "hover:bg-row-hover has-[:checked]:border-action has-[:checked]:bg-action-soft " +
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-action";
const LEGEND = "mb-2 p-0 text-xs font-semibold uppercase tracking-[.05em] text-text-muted";

const textLength = (value: string) => value.replace(/\s+/g, " ").trim().length;

type Props = {
  value: DispatchCheck | null;
  onClose: () => void;
  /** «Qaytib skanerlash» — oyna yopiladi, skaner tayyor. */
  onRescan: () => void;
  onSubmit: (decision: DispatchCheckDecision) => void;
};

/**
 * JO'NATISHDAN OLDIN TAQQOSLASH (Trello ZQ5cb1KC, TC1/TC2/TC4) — Bosh ofis pochtasida tanlanganlar pochtadagidan kam
 * bo'lsa yoki superadmin skansiz tanlagan bo'lsa «Pochtani jo'natish» shu oynani ochadi:
 *
 *  - «Pochtada N · skanerlandi K · skanerlanmadi M» va skanerlanmaganlar ro'yxati (EL raqami, mijoz, tuman, vaqt);
 *  - asosiy tugma «Qaytib skanerlash» (posilkani topib skanerlash — to'g'ri yo'l);
 *  - «M tasini qoldirib jo'natish» — faqat sabab tanlangach («Boshqa» — izoh bilan); sabab, xodim va vaqt har
 *    qoldirilgan buyurtma tarixiga yoziladi (server);
 *  - superadmin skansiz tanlagan bo'lsa — sababi majburiy («skansiz tanlandi (superadmin): sabab»).
 *
 * Hammasi skanerlangan bo'lsa (TC3) oyna ochilmaydi. Maket yo'q — eng yaqini `*-mails-detail-send-dialog`.
 */
export const DispatchCheckDialog = ({ value, onClose, onRescan, onSubmit }: Props) => {
  const { t, i18n } = useTranslation("mails");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const count = (amount: number) => formatNumberLocalized(amount, { language });
  const view = useOrderRowView();
  const group = useId();
  const [shown, setShown] = useState(value);
  const [reason, setReason] = useState<PostLeftBehindReason | null>(null);
  const [note, setNote] = useState("");
  const [unscannedReason, setUnscannedReason] = useState("");
  // Har ochilishda boshidan (render paytida, React tavsiyasi); yopilish animatsiyasida matn o'chib qolmaydi. Server
  // rad etib qayta ochilganda (`notice`) — tanlangan sabab va yozilgan matn saqlanadi.
  if (value !== null && value !== shown) {
    setShown(value);
    if (!value.notice) {
      setReason(null);
      setNote("");
      setUnscannedReason("");
    }
  }
  if (!shown) return null;

  const leftCount = shown.leftBehind.length + shown.extraLeftBehindIds.length;
  const unscannedCount = shown.unscanned.length;
  const scannedCount = Math.max(0, shown.selected - unscannedCount);
  const needsReason = leftCount > 0;
  const noteValid = textLength(note) >= POST_DISPATCH_REASON_MIN_LENGTH;
  const reasonValid = !needsReason || (reason !== null && (reason !== "other" || noteValid));
  const unscannedValid = unscannedCount === 0 || textLength(unscannedReason) >= POST_DISPATCH_REASON_MIN_LENGTH;
  const canSubmit = reasonValid && unscannedValid && shown.selected > 0;

  const submit = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!canSubmit) return;
    onSubmit({
      reason: needsReason ? reason : null,
      note: needsReason && reason === "other" ? note.replace(/\s+/g, " ").trim() : null,
      unscannedReason: unscannedCount > 0 ? unscannedReason.replace(/\s+/g, " ").trim() : null,
    });
  };

  const orderLine = (order: PostOrder) => {
    const place = view.place(order);
    return (
      <li key={order.id} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
        <span className="whitespace-nowrap font-semibold text-text">{formatOrderIdRef(order.id)}</span>
        <span className="min-w-0 truncate text-text">{view.customerName(order)}</span>
        {place ? <span className="min-w-0 truncate text-[13px] text-text-muted">{place}</span> : null}
        <span className="ml-auto whitespace-nowrap text-[13px] text-text-muted">{view.date(order)}</span>
      </li>
    );
  };

  const list = (orders: PostOrder[], extraIds: string[], testId: string) => (
    <ul
      data-testid={testId}
      className="m-0 max-h-[220px] list-none divide-y divide-border overflow-y-auto rounded-xl border border-border px-3.5 py-0"
    >
      {orders.map(orderLine)}
      {extraIds.map((id) => (
        <li key={id} className="flex min-w-0 flex-wrap items-baseline gap-x-3 py-2">
          <span className="whitespace-nowrap font-semibold text-text">{formatOrderIdRef(id)}</span>
          <span className="text-[13px] text-text-muted">{t("detailPage.dispatchCheck.newInPost")}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <Dialog
      open={value !== null}
      onClose={onClose}
      size="lg"
      icon={TriangleAlert}
      iconTone="warning"
      title={
        needsReason
          ? t("detailPage.dispatchCheck.title", { value: count(leftCount), count: leftCount })
          : t("detailPage.dispatchCheck.unscannedTitle", { value: count(unscannedCount), count: unscannedCount })
      }
      description={
        <span data-testid="dispatch-check-summary" className="font-semibold text-text">
          {t("detailPage.dispatchCheck.summary", {
            total: count(shown.total),
            scanned: count(scannedCount),
            left: count(leftCount),
          })}
          {unscannedCount > 0
            ? ` · ${t("detailPage.dispatchCheck.summaryUnscanned", { value: count(unscannedCount) })}`
            : null}
        </span>
      }
      onSubmit={submit}
      footer={
        <>
          <Button
            type="submit"
            variant="secondary"
            leftIcon={Send}
            disabled={!canSubmit}
            data-testid="dispatch-check-submit"
            className="flex-[1_1_auto]"
          >
            {needsReason
              ? t("detailPage.dispatchCheck.submit", { value: count(leftCount), count: leftCount })
              : t("detailPage.dispatchCheck.submitUnscanned")}
          </Button>
          <Button leftIcon={ScanLine} onClick={onRescan} data-testid="dispatch-check-rescan" className="flex-[1_1_auto]">
            {t("detailPage.dispatchCheck.rescan")}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {shown.notice ? (
          <p role="alert" className="m-0 rounded-xl bg-warning-soft px-3 py-2.5 text-[13px] text-text">
            {shown.notice}
          </p>
        ) : null}

        {needsReason ? (
          <section className="flex min-w-0 flex-col gap-2" aria-labelledby={`${group}-left`}>
            <h3 id={`${group}-left`} className={cx(LEGEND, "m-0")}>
              {t("detailPage.dispatchCheck.leftLegend", { value: count(leftCount) })}
            </h3>
            <p className="m-0 text-[13px] text-text-muted">{t("detailPage.dispatchCheck.leftHint")}</p>
            {list(shown.leftBehind, shown.extraLeftBehindIds, "dispatch-check-left")}

            <fieldset className="m-0 mt-2 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className={LEGEND}>{t("detailPage.dispatchCheck.reasonLegend")}</legend>
              <div className="grid min-w-0 grid-cols-2 gap-2 max-md:grid-cols-1">
                {POST_LEFT_BEHIND_REASONS.map((option) => (
                  <label key={option} className={CARD}>
                    <input
                      type="radio"
                      name={group}
                      value={option}
                      checked={reason === option}
                      onChange={() => setReason(option)}
                      className="size-[18px] shrink-0 cursor-pointer accent-action"
                    />
                    <span className="font-semibold text-text">{t(`detailPage.dispatchCheck.reasons.${option}`)}</span>
                  </label>
                ))}
              </div>
              {reason === "other" ? (
                <Field
                  label={t("detailPage.dispatchCheck.noteLabel")}
                  required
                  hint={t("detailPage.dispatchCheck.noteHint", { min: POST_DISPATCH_REASON_MIN_LENGTH })}
                  invalid={note !== "" && !noteValid}
                >
                  <TextInput
                    multiline
                    rows={2}
                    value={note}
                    maxLength={POST_DISPATCH_REASON_MAX_LENGTH}
                    onValueChange={setNote}
                    placeholder={t("detailPage.dispatchCheck.notePlaceholder")}
                  />
                </Field>
              ) : null}
            </fieldset>
          </section>
        ) : null}

        {unscannedCount > 0 ? (
          <section className="flex min-w-0 flex-col gap-2" aria-labelledby={`${group}-unscanned`}>
            <h3 id={`${group}-unscanned`} className={cx(LEGEND, "m-0")}>
              {t("detailPage.dispatchCheck.unscannedLegend", { value: count(unscannedCount) })}
            </h3>
            <p className="m-0 text-[13px] text-text-muted">{t("detailPage.dispatchCheck.unscannedHint")}</p>
            {list(shown.unscanned, [], "dispatch-check-unscanned")}
            <Field
              label={t("detailPage.dispatchCheck.unscannedReasonLabel")}
              required
              hint={t("detailPage.dispatchCheck.noteHint", { min: POST_DISPATCH_REASON_MIN_LENGTH })}
              invalid={unscannedReason !== "" && !unscannedValid}
            >
              <TextInput
                multiline
                rows={2}
                value={unscannedReason}
                maxLength={POST_DISPATCH_REASON_MAX_LENGTH}
                onValueChange={setUnscannedReason}
                placeholder={t("detailPage.dispatchCheck.unscannedReasonPlaceholder")}
              />
            </Field>
          </section>
        ) : null}
      </div>
    </Dialog>
  );
};
