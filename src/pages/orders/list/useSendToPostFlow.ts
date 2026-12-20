import { useCallback, useRef, useState } from "react";
import { Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useIsMutating, type UseMutationResult } from "@tanstack/react-query";
import {
  readSendRejectionIssues,
  SEND_TO_POST_MUTATION_KEY,
  sendIssueText,
  type SendToPostIssue,
  type SendToPostResult,
  type SendToPostTarget,
} from "../../../entities/orders/sendToPost";
import { readBackendRejection } from "../../../shared/lib/backendReason";
import { getErrorKind } from "../../../shared/lib/errorKind";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify, type NotifyOptions } from "../../../shared/lib/notify";
import { describeOrderIssues } from "../../../shared/lib/orderIssues";
import { isOutcomeUnknown } from "../../../shared/lib/unknownOutcome";
import { useIsStillHere } from "../../../shared/lib/useIsStillHere";
import { useConfirm } from "../../../shared/ui/primitives";
import type { SendToPostIssues } from "./SendToPostIssuesDialog";

/** Kim va qayerga: filial menejeri — Bosh ofisga, kuryer — o'z filialiga, Bosh ofis kuryeri — Bosh ofisga. */
export type SendToPostDestination = "hq" | "branch" | "courierHq";

/** Matn kalitlari qo'shimchasi: `place` — qayerga jo'natilishi, `owner` — buyurtmalar kimda turgani ham aytiladigani. */
export const sendToPostSuffix = (destination: SendToPostDestination) =>
  ({
    hq: { place: "Hq", owner: "Hq" },
    branch: { place: "Branch", owner: "Branch" },
    courierHq: { place: "Hq", owner: "CourierHq" },
  })[destination];

type Options = {
  destination: SendToPostDestination;
  mutation: Pick<UseMutationResult<SendToPostResult, unknown, SendToPostTarget>, "mutateAsync" | "isPending">;
  /**
   * Javob keldi (hammasi yoki bir qismi ketdi) va foydalanuvchi hali shu sahifada. Xatoda chaqirilmaydi — tanlov
   * turadi, ro'yxat yangilangach jo'natilganlari o'zi tushib qoladi.
   */
  onSent: (outcome: SendToPostOutcome) => void;
};

export type SendToPostOutcome = {
  /** Yozilmay qolganlar (`failed`) — tanlovda faqat shular qoladi. */
  keepIds: string[];
  /** Shu buyurtma endi jo'natuvchida emasmi (hozir yoki avval ketgan): so'ralgan va ketmaganlar ro'yxatida yo'q. */
  isSent: (orderId: string) => boolean;
};

/** Natija xabari bitta: «natija tekshirilmoqda» dan keyingi urinish natijasi uning o'rnini oladi. */
const SEND_TOAST_ID = "send-to-post";

/** Server rad javobida sabablarni ko'pi bilan shuncha beradi (`details.skipped`). */
const REJECTION_ISSUES_CAP = 50;

type Sending = { target: SendToPostTarget; requested: number };

/**
 * Nechta buyurtma jo'natilmadi (hech biri ketmaganda): tanlab jo'natishda — so'ralgani. «Hammasini» da so'ralgani —
 * sahifadagi son, u javobgacha eskirishi mumkin: ro'yxat to'liq kelgan bo'lsa o'zi aniqroq.
 */
const countRejected = (issues: readonly SendToPostIssue[], { target, requested }: Sending) =>
  "all" in target && issues.length < REJECTION_ISSUES_CAP ? issues.length : Math.max(issues.length, requested);

/**
 * BEKORLARNI JO'NATISH OQIMI — menejer («Bosh ofisga») va kuryer («filialga») ro'yxatlari uchun bitta (2026-12-19).
 *
 *  - `sendIds` — tanlanganlar, `sendAll(count)` — «Hammasini jo'natish» (tasdiq oynasi, `{ all: true }`);
 *  - muvaffaqiyat: «27 ta buyurtma Bosh ofisga jo'natildi» + pochta raqami + «Ochish»;
 *  - ketmaganlar bo'lsa — raqami va sababi bilan oyna (`SendToPostIssuesDialog`);
 *  - javob kelmasa yoki gateway kutishni to'xtatsa — xato emas, «natija tekshirilmoqda» (ro'yxatni `SendToPost`
 *    yangilaydi); oldingisi tugamagan (409 `canceled_send_busy`) — «biroz kuting»;
 *  - 100+ buyurtma uzoq ketadi: javob kelguncha sahifadan chiqib ketilsa ham natija aytiladi (`mutate` callback'lari
 *    bunda chaqirilmasdi), oyna o'rniga — xabarda soni va birinchi raqamlar. Ketayotgan jo'natish ustiga ikkinchisi
 *    yuborilmaydi, sahifaga qaytib kelinsa ham (`useIsMutating`).
 */
export const useSendToPostFlow = ({ destination, mutation, onSent }: Options) => {
  const { t, i18n } = useTranslation("orders");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const navigate = useNavigate();
  const confirm = useConfirm();
  const isStillHere = useIsStillHere();
  const [issues, setIssues] = useState<SendToPostIssues | null>(null);
  const { mutateAsync } = mutation;
  const isPending = useIsMutating({ mutationKey: SEND_TO_POST_MUTATION_KEY }) > 0 || mutation.isPending;
  const inFlightRef = useRef(false);
  const suffix = sendToPostSuffix(destination);
  const count = useCallback((amount: number) => formatNumberLocalized(amount, { language }), [language]);

  /** Ketmaganlar: shu sahifada — oyna, chiqib ketilgan bo'lsa — xabar (soni, birinchi raqamlar va sababi). */
  const showIssues = useCallback(
    (value: SendToPostIssues, toast: { sentText?: string | null; options?: NotifyOptions } = {}) => {
      if (isStillHere()) {
        setIssues(value);
        return;
      }
      const { issues: rows, total } = value;
      notify.warning(t("sendToPost.issues.title", { value: count(total) }), {
        ...toast.options,
        id: SEND_TOAST_ID,
        description: [toast.sentText, describeOrderIssues(t, rows, { total, textOf: (issue) => sendIssueText(t, issue) })]
          .filter(Boolean)
          .join(" "),
        duration: 15_000,
      });
    },
    [count, isStillHere, t],
  );

  const handleSuccess = useCallback(
    (result: SendToPostResult, sending: Sending) => {
      const { target } = sending;
      const { postId, sentCount, alreadySentCount, skipped, failed } = result;
      const notSent = [...failed, ...skipped];
      const notSentIds = new Set(notSent.map((issue) => issue.orderId));
      const asked = "all" in target ? null : new Set(target);
      const here = isStillHere();
      if (here) {
        onSent({
          keepIds: failed.map((issue) => issue.orderId),
          isSent: (orderId) => (asked === null || asked.has(orderId)) && !notSentIds.has(orderId),
        });
      }

      const description =
        [
          postId ? t("sendToPost.postNumber", { id: postId }) : null,
          sentCount !== 0 && alreadySentCount > 0
            ? t("sendToPost.alreadyCount", { value: count(alreadySentCount) })
            : null,
        ]
          .filter(Boolean)
          .join(" · ") || undefined;
      const options = {
        id: SEND_TOAST_ID,
        description,
        ...(postId
          ? {
              action: {
                label: t("sendToPost.open"),
                onClick: () =>
                  navigate(`/mails/${postId}`, {
                    state: {
                      fromTab: "refused",
                      type: "refused",
                      ...(destination === "hq" ? { direction: "outgoing" } : {}),
                    },
                  }),
              },
            }
          : {}),
      };

      const sentText =
        sentCount === null
          ? t(`sendToPost.sentPlain${suffix.place}`)
          : sentCount > 0
            ? t(`sendToPost.sent${suffix.place}`, { value: count(sentCount) })
            : null;
      const someSent = sentText !== null || alreadySentCount > 0;

      // Chiqib ketilgan va ketmagani bor — bitta xabar (`showIssues`): muvaffaqiyat xabari uning o'rnini olmasin.
      if (here || notSent.length === 0) {
        if (sentText) notify.success(sentText, options);
        else if (alreadySentCount > 0) notify.info(t("sendToPost.alreadyOnly"), options);
        else if (notSent.length === 0) notify.info(t("sendToPost.nothing"), { id: SEND_TOAST_ID });
      }
      if (notSent.length === 0) {
        setIssues(null);
        return;
      }
      showIssues(
        {
          issues: notSent,
          total: someSent ? notSent.length : countRejected(notSent, sending),
          someSent,
          retryIds: failed.map((issue) => issue.orderId),
        },
        { sentText: sentText && `${sentText}.`, options },
      );
    },
    [count, destination, isStillHere, navigate, onSent, showIssues, suffix, t],
  );

  const handleError = useCallback(
    (error: unknown, sending: Sending) => {
      if (isOutcomeUnknown(error)) {
        setIssues(null);
        notify.warning(
          t(getErrorKind(error) === "offline" ? "sendToPost.offlineTitle" : "sendToPost.lateTitle"),
          { id: SEND_TOAST_ID, description: t("sendToPost.lateText"), duration: 12_000 },
        );
        return;
      }
      const rejection = readBackendRejection(error);
      if (rejection.reason === "canceled_send_busy") {
        notify.info(t("sendToPost.busyTitle"), { id: SEND_TOAST_ID, description: t("sendToPost.busyText") });
        return;
      }
      const rejected = readSendRejectionIssues(error);
      if (rejected.length > 0) {
        showIssues({ issues: rejected, total: countRejected(rejected, sending), someSent: false, retryIds: [] });
        return;
      }
      // Bitta sababli rad (`not_in_branch` …) — lokal matn, noma'lumi — backend matni.
      const reasonKey = rejection.reason ? `sendToPost.reasons.${rejection.reason}` : "";
      notify.error(t("sendToPost.errorTitle"), {
        id: SEND_TOAST_ID,
        description:
          reasonKey && i18n.exists(`orders:${reasonKey}`)
            ? t(reasonKey)
            : (rejection.message ?? t("sendToPost.errorText")),
      });
    },
    [i18n, showIssues, t],
  );

  const send = useCallback(
    (sending: Sending) => {
      if (inFlightRef.current || isPending) return;
      inFlightRef.current = true;
      void mutateAsync(sending.target)
        .then(
          (result) => handleSuccess(result, sending),
          (error: unknown) => handleError(error, sending),
        )
        .finally(() => {
          inFlightRef.current = false;
        });
    },
    [handleError, handleSuccess, isPending, mutateAsync],
  );
  const sendIds = useCallback(
    (ids: readonly string[]) => {
      if (ids.length > 0) send({ target: ids, requested: ids.length });
    },
    [send],
  );

  /** `filtered` — ro'yxat filtr / qidiruv bilan ko'rsatilmoqda: «hammasi» unga qaramaydi, oynada aytiladi. */
  const sendAll = useCallback(
    async (total: number, filtered = false) => {
      if (inFlightRef.current || isPending) return;
      const value = count(total);
      const confirmed = await confirm({
        tone: "primary",
        icon: Send,
        title: t(`sendToPost.confirm.title${suffix.place}`, { value }),
        description: t(`sendToPost.confirm.text${suffix.owner}`),
        ...(filtered ? { consequences: [{ text: t("sendToPost.confirm.filterNote"), tone: "info" as const }] } : {}),
        confirmLabel: t("sendToPost.confirm.submit"),
        confirmIcon: Send,
        cancelLabel: t("sendToPost.confirm.back"),
      });
      if (confirmed) send({ target: { all: true }, requested: total });
    },
    [confirm, count, isPending, send, suffix, t],
  );

  return {
    isPending,
    sendIds,
    sendAll,
    issuesDialog: {
      value: issues,
      busy: isPending,
      onClose: () => setIssues(null),
      onRetry: sendIds as (ids: string[]) => void,
    },
  };
};
