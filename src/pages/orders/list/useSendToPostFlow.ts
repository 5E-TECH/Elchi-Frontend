import { useCallback, useState } from "react";
import { Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { UseMutationResult } from "@tanstack/react-query";
import {
  readSendRejectionIssues,
  type SendToPostIssue,
  type SendToPostResult,
  type SendToPostTarget,
} from "../../../entities/orders/sendToPost";
import { readBackendRejection } from "../../../shared/lib/backendReason";
import { getErrorKind } from "../../../shared/lib/errorKind";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import { isOutcomeUnknown } from "../../../shared/lib/unknownOutcome";
import { useConfirm } from "../../../shared/ui/primitives";
import type { SendToPostIssues } from "./SendToPostIssuesDialog";

/** Qayerga: filial menejeri — Bosh ofisga, kuryer — o'z filialiga. */
export type SendToPostDestination = "hq" | "branch";

type Options = {
  destination: SendToPostDestination;
  mutation: Pick<UseMutationResult<SendToPostResult, unknown, SendToPostTarget>, "mutate" | "isPending">;
  /**
   * Javob keldi (hammasi yoki bir qismi ketdi). Xatoda chaqirilmaydi — tanlov turadi, ro'yxat yangilangach
   * jo'natilganlari o'zi tushib qoladi.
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

/**
 * BEKORLARNI JO'NATISH OQIMI — menejer («Bosh ofisga») va kuryer («filialga») ro'yxatlari uchun bitta (2026-12-19).
 *
 *  - `sendIds` — tanlanganlar, `sendAll(count)` — «Hammasini jo'natish» (tasdiq oynasi, `{ all: true }`);
 *  - muvaffaqiyat: «27 ta buyurtma Bosh ofisga jo'natildi» + pochta raqami + «Ochish»;
 *  - ketmaganlar bo'lsa — raqami va sababi bilan oyna (`SendToPostIssuesDialog`);
 *  - javob kelmasa yoki gateway kutishni to'xtatsa — xato emas, «natija tekshirilmoqda» (ro'yxatni `SendToPost`
 *    yangilaydi); oldingisi tugamagan (409 `canceled_send_busy`) — «biroz kuting».
 */
export const useSendToPostFlow = ({ destination, mutation, onSent }: Options) => {
  const { t, i18n } = useTranslation("orders");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [issues, setIssues] = useState<SendToPostIssues | null>(null);
  const { mutate, isPending } = mutation;
  const suffix = destination === "hq" ? "Hq" : "Branch";

  const showIssues = useCallback((all: SendToPostIssue[], failed: SendToPostIssue[], someSent: boolean) => {
    setIssues({ issues: all, someSent, retryIds: failed.map((issue) => issue.orderId) });
  }, []);

  const handleSuccess = useCallback(
    (result: SendToPostResult, target: SendToPostTarget) => {
      const count = (amount: number) => formatNumberLocalized(amount, { language });
      const { postId, sentCount, alreadySentCount, skipped, failed } = result;
      const notSent = [...failed, ...skipped];
      const notSentIds = new Set(notSent.map((issue) => issue.orderId));
      const asked = "all" in target ? null : new Set(target);
      onSent({
        keepIds: failed.map((issue) => issue.orderId),
        isSent: (orderId) => (asked === null || asked.has(orderId)) && !notSentIds.has(orderId),
      });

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

      if (sentCount === null) notify.success(t(`sendToPost.sentPlain${suffix}`), options);
      else if (sentCount > 0) notify.success(t(`sendToPost.sent${suffix}`, { value: count(sentCount) }), options);
      else if (alreadySentCount > 0) notify.info(t("sendToPost.alreadyOnly"), options);
      else if (notSent.length === 0) notify.info(t("sendToPost.nothing"), { id: SEND_TOAST_ID });

      if (notSent.length > 0) showIssues(notSent, failed, (sentCount ?? 1) > 0 || alreadySentCount > 0);
      else setIssues(null);
    },
    [destination, language, navigate, onSent, showIssues, suffix, t],
  );

  const handleError = useCallback(
    (error: unknown) => {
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
        showIssues(rejected, [], false);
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
    (target: SendToPostTarget) => {
      if (isPending || (!("all" in target) && target.length === 0)) return;
      mutate(target, { onSuccess: (result) => handleSuccess(result, target), onError: handleError });
    },
    [handleError, handleSuccess, isPending, mutate],
  );

  /** `filtered` — ro'yxat filtr / qidiruv bilan ko'rsatilmoqda: «hammasi» unga qaramaydi, oynada aytiladi. */
  const sendAll = useCallback(
    async (total: number, filtered = false) => {
      if (isPending) return;
      const value = formatNumberLocalized(total, { language });
      const confirmed = await confirm({
        tone: "primary",
        icon: Send,
        title: t(`sendToPost.confirm.title${suffix}`, { value }),
        description: t(`sendToPost.confirm.text${suffix}`),
        ...(filtered ? { consequences: [{ text: t("sendToPost.confirm.filterNote"), tone: "info" as const }] } : {}),
        confirmLabel: t("sendToPost.confirm.submit"),
        confirmIcon: Send,
        cancelLabel: t("sendToPost.confirm.back"),
      });
      if (confirmed) send({ all: true });
    },
    [confirm, isPending, language, send, suffix, t],
  );

  return {
    isPending,
    sendIds: send as (ids: readonly string[]) => void,
    sendAll,
    issuesDialog: {
      value: issues,
      busy: isPending,
      onClose: () => setIssues(null),
      onRetry: (ids: string[]) => send(ids),
    },
  };
};
