import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type {
  CanceledPostActionResult,
  CanceledPostPayload,
  ReceivePostPayload,
  ReceivePostResponse,
} from "../../../../entities/mails";
import { readBackendRejection } from "../../../../shared/lib/backendReason";
import { coverageRejectionText } from "../../../../shared/lib/coverageReasons";
import { getErrorKind } from "../../../../shared/lib/errorKind";
import { formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { notify } from "../../../../shared/lib/notify";
import { describeOrderIssues } from "../../../../shared/lib/orderIssues";
import { isOutcomeUnknown } from "../../../../shared/lib/unknownOutcome";
import { useIsStillHere } from "../../../../shared/lib/useIsStillHere";
import { BRANCH_CANCELLED_ORDERS_PATH } from "../../lib/navigation";
import { extractNotReceivedOrderIds } from "../lib/receiveResult";

/**
 * Nima qabul qilinyapti: `post` — yangi pochta (kuryer, filial menejeri), `refusedBranch` — kuryerning bekor pochtasi
 * filialda, `refusedHq` — filialning bekor pochtasi Bosh ofisda.
 */
export type ReceiveMode = "post" | "refusedBranch" | "refusedHq";

/**
 * Belgilanmaganlar bilan nima qilinadi. Yangi pochta: `later` — pochtada qoladi, `missing` — «kelmagan»; bekor pochta:
 * `stay` — shu pochtada turadi, `courier` — kuryerga qaytadi.
 */
export type RestChoice = "later" | "missing" | "stay" | "courier";

/** Tanlov oynasi: qabul qilinadiganlar va sahifada ko'rinib turgan belgilanmaganlar. */
export type ReceiveRest = { kind: "post" | "refused"; receivedIds: string[]; restIds: string[] };

type Mutation<Payload, Result> = { mutateAsync: (input: { postId: string; payload: Payload }) => Promise<Result> };

type Options = {
  postId: string | undefined;
  mode: ReceiveMode;
  /** Sahifadagi (qidiruv bilan yashiringanlari ham) qabul qilinadigan buyurtmalar. */
  orderIds: readonly string[];
  selectedIds: ReadonlySet<string>;
  /** Belgilanmaganni kuryerga qaytarish mumkinmi (Bosh ofis qaytargan pochtada kuryer yo'q). */
  canReturnToCourier: boolean;
  /** Qabuldan keyin «Bosh ofisga jo'natish» taklif qilinadimi (REGIONAL / HYBRID menejeri). */
  offerHqSend: boolean;
  receivePost: Mutation<ReceivePostPayload, ReceivePostResponse>;
  receiveCanceledPost: Mutation<CanceledPostPayload, CanceledPostActionResult>;
  /** Shu buyurtmalar endi qabul ro'yxatida emas — darhol yashiriladi, tanlov tozalanadi, sahifa yangilanadi. */
  onHandled: (ids: string[]) => void;
  /** Bekor pochta yopildi — kelingan ro'yxatga. */
  onClosed: () => void;
  /** Rad javobidan keyin sahifani yangilash (o'tkazmani boshqa filial menejeri qabul qiladi). */
  onRejected: () => void;
};

/** Natija xabari bitta: «natija tekshirilmoqda» dan keyingi urinish natijasi uning o'rnini oladi. */
const RECEIVE_TOAST_ID = "mail-receive";
const BUSY_REASONS = new Set(["post_receive_busy", "canceled_post_busy"]);
const MAX_LISTED_IDS = 10;

const listIds = (ids: readonly string[]) =>
  ids
    .slice(0, MAX_LISTED_IDS)
    .map((id) => `№${id}`)
    .join(", ") + (ids.length > MAX_LISTED_IDS ? ` +${ids.length - MAX_LISTED_IDS}` : "");

/**
 * POCHTANI QABUL QILISH OQIMI (2026-12-19).
 *
 *  - hammasi belgilangan — darhol; belgilanmagani bor — oyna soni bilan aniq tanlov so'raydi (`ReceiveRestDialog`).
 *    Ilgari belgilanmaganlar JIMGINA «kelmagan» (yoki kuryerga qaytgan) bo'lib ketardi;
 *  - so'rovda doim aniq ro'yxat: `not_arrived_order_ids` / `return_order_ids` (bo'sh bo'lsa ham) — eski «qolgani hammasi»
 *    qoidasi ishlamaydi, sahifa ochilgandan keyin qo'shilgan buyurtma ham tegilmaydi. Bosh ofisda qolgani doim
 *    pochtada qoladi — maydon yuborilmaydi;
 *  - natija — serverdagi sonlar bilan; qayta bosish (avval qabul qilingan) xato emas;
 *  - tanlangani hamkasbi shu orada qaytarib yuborgan bo'lsa — qabul qilingan deb sanalmaydi;
 *  - javob kechiksa — xato emas, «natija tekshirilmoqda» (ro'yxatni `entities/mails` yangilaydi);
 *  - javob kelguncha boshqa sahifaga o'tilgan bo'lsa — faqat xabar, sahifa almashtirilmaydi (`useIsStillHere`).
 */
export const useReceiveFlow = ({
  postId,
  mode,
  orderIds,
  selectedIds,
  canReturnToCourier,
  offerHqSend,
  receivePost,
  receiveCanceledPost,
  onHandled,
  onClosed,
  onRejected,
}: Options) => {
  const { t, i18n } = useTranslation("mails");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const navigate = useNavigate();
  const isStillHere = useIsStillHere();
  const [rest, setRest] = useState<ReceiveRest | null>(null);
  const count = useCallback((value: number) => formatNumberLocalized(value, { language }), [language]);

  const reportError = useCallback(
    (error: unknown) => {
      if (isOutcomeUnknown(error)) {
        notify.warning(
          t(getErrorKind(error) === "offline" ? "detailPage.receiveResult.offlineTitle" : "detailPage.receiveResult.lateTitle"),
          { id: RECEIVE_TOAST_ID, description: t("detailPage.receiveResult.lateText"), duration: 12_000 },
        );
        return;
      }
      const rejection = readBackendRejection(error);
      if (rejection.reason && BUSY_REASONS.has(rejection.reason)) {
        notify.info(t("detailPage.receiveResult.busyTitle"), {
          id: RECEIVE_TOAST_ID,
          description: t("detailPage.receiveResult.busyText"),
        });
        return;
      }
      // anKpzwxk (#621): o'tkazmani faqat manzil filial menejeri qabul qiladi — lokal matn (backend matniga
      // tarmoqlanmaymiz), sahifa yangilanadi. `details.branch_id` o'qilmaydi.
      if (rejection.reason === "post_receive_manager_only") {
        const text = coverageRejectionText(t, rejection, { context: "receive", fallbackTitle: t("common:error") });
        notify.error(text.title, { id: RECEIVE_TOAST_ID, description: text.description });
        if (isStillHere()) onRejected();
        return;
      }
      notify.error(t("common:error"), {
        id: RECEIVE_TOAST_ID,
        description: rejection.message ?? t(mode === "post" ? "receiveError" : "receiveRefusedError"),
      });
    },
    [isStillHere, mode, onRejected, t],
  );

  const submitPost = useCallback(
    async (receivedIds: string[], notArrivedIds: string[], leftCount: number) => {
      if (!postId) return;
      const response = await receivePost.mutateAsync({
        postId,
        payload: { order_ids: receivedIds, not_arrived_order_ids: notArrivedIds },
      });
      /**
       * fix3b LC-11: backend tanlangan, lekin WAITING ga o'tmagan buyurtmalarni `not_received_order_ids` da qaytaradi.
       * Ular «qabul qilindi» deb yashirilmaydi — ro'yxatda qoladi va ogohlantirishda sanab o'tiladi.
       */
      const failedIds = extractNotReceivedOrderIds(response);
      const failed = new Set(failedIds);
      const acceptedIds = receivedIds.filter((id) => !failed.has(id));
      if (response?.already_received === true) {
        notify.success(t("detailPage.receiveResult.already"), { id: RECEIVE_TOAST_ID });
      } else if (acceptedIds.length > 0) {
        notify.success(t("detailPage.receiveResult.title", { value: count(acceptedIds.length) }), {
          id: RECEIVE_TOAST_ID,
          description:
            notArrivedIds.length > 0
              ? t("detailPage.receiveResult.missing", { value: count(notArrivedIds.length) })
              : leftCount > 0
                ? t("detailPage.receiveResult.later", { value: count(leftCount) })
                : failedIds.length === 0
                  ? t("detailPage.receiveResult.all")
                  : undefined,
        });
      }
      if (failedIds.length > 0) {
        notify.warning(t("detailPage.receiveResult.failedTitle", { value: count(failedIds.length) }), {
          description: t("receiveNotReceivedDescription", { ids: listIds(failedIds) }),
          duration: 10_000,
        });
      }
      if (isStillHere()) onHandled([...acceptedIds, ...notArrivedIds]);
    },
    [count, isStillHere, onHandled, postId, receivePost, t],
  );

  const submitRefused = useCallback(
    async (receivedIds: string[], returnIds: string[]) => {
      if (!postId) return;
      const isHq = mode === "refusedHq";
      const result = await receiveCanceledPost.mutateAsync({
        postId,
        payload: isHq ? { order_ids: receivedIds } : { order_ids: receivedIds, return_order_ids: returnIds },
      });
      const failed = new Set(result.failed.map((issue) => issue.orderId));
      // Qabulga belgilangan, lekin hamkasbi shu orada qaytargan (kuryerga / filialga) — pochtada yo'q, qabul ham emas.
      const returned = new Set(result.returnedOrderIds);
      const goneIds = receivedIds.filter((id) => returned.has(id) && !failed.has(id));
      const acceptedIds = receivedIds.filter((id) => !failed.has(id) && !returned.has(id));
      const alreadyCount = result.alreadyReceivedOrderIds.length;
      // Eski backend (yangi maydonlar umuman yo'q) `order_ids` ni ham bermasligi mumkin — tanlangani sanaladi.
      const acceptedCount = result.orderIds.length + alreadyCount || (result.hasDetails ? 0 : acceptedIds.length);
      const handled = new Set([...acceptedIds, ...goneIds, ...returnIds.filter((id) => !failed.has(id))]);
      const remaining = result.remainingOrderIds?.length ?? orderIds.filter((id) => !handled.has(id)).length;
      const returnedCount = returnIds.filter((id) => returned.has(id)).length;
      // `post_closed` yo'q (eski backend): filialda belgilanmaganlar hammasi kuryerga ketgan — pochta yopilgan.
      const closed = result.postClosed ?? (!isHq && remaining === 0);

      const joinText = (parts: (string | null)[]) => parts.filter(Boolean).join(" ") || undefined;
      const goneText = goneIds.length > 0 ? t("detailPage.receiveResult.gone", { value: count(goneIds.length) }) : null;
      const restText = joinText([
        returnedCount > 0 ? t("detailPage.receiveResult.courier", { value: count(returnedCount) }) : null,
        !closed && remaining > 0 ? t("detailPage.receiveResult.stay", { value: count(remaining) }) : null,
      ]);
      const offer = offerHqSend
        ? {
            duration: 15_000,
            action: {
              label: t("detailPage.receiveResult.sendToHq"),
              onClick: () => navigate(BRANCH_CANCELLED_ORDERS_PATH),
            },
          }
        : {};

      if (failed.size > 0) {
        // Bittasi bo'lsa ham bajarilmagan — muvaffaqiyat xabari chiqmaydi (2026-12-20): qolgani avval qabul qilingan bo'lib,
        // hozir hech narsa yozilmagan ham bo'lishi mumkin. Qabul qilinmagani va kuryerga qaytmagani aralash bo'lsa —
        // umumiy sarlavha.
        const onlyReceipt = receivedIds.filter((id) => failed.has(id)).length === failed.size;
        const receivedNow = result.orderIds.length;
        notify.warning(
          t(`detailPage.receiveResult.${onlyReceipt ? "failedTitle" : "failedMixedTitle"}`, { value: count(failed.size) }),
          {
            id: RECEIVE_TOAST_ID,
            description: joinText([
              t("detailPage.receiveResult.failedText", { orders: describeOrderIssues(t, result.failed) }),
              receivedNow > 0 ? `${t("detailPage.receiveResult.title", { value: count(receivedNow) })}.` : null,
              goneText,
            ]),
            duration: 12_000,
            ...(receivedNow > 0 ? offer : {}),
          },
        );
      } else if (acceptedCount === 0) {
        notify.info(t("detailPage.receiveResult.goneAll"), { id: RECEIVE_TOAST_ID, description: restText });
      } else if (alreadyCount > 0 && result.orderIds.length === 0) {
        notify.success(t("detailPage.receiveResult.already"), {
          id: RECEIVE_TOAST_ID,
          description: goneText ?? undefined,
          ...offer,
        });
      } else if (isHq) {
        notify.success(t("common:success"), {
          id: RECEIVE_TOAST_ID,
          description: joinText([
            result.postClosed === true
              ? t("receiveRefusedClosed", { value: count(acceptedCount) })
              : result.postClosed === false
                ? t("receiveRefusedPartial", { value: count(acceptedCount), remaining: count(remaining) })
                : // Eski backend (`post_closed` / `post_status` yo'q) — avvalgi matn.
                  t("receiveRefusedSuccess"),
            goneText,
          ]),
        });
      } else {
        notify.success(t("detailPage.receiveResult.title", { value: count(acceptedCount) }), {
          id: RECEIVE_TOAST_ID,
          description: joinText([
            goneText,
            restText ?? null,
            offerHqSend ? t("detailPage.receiveResult.sendToHqText") : null,
          ]),
          ...offer,
        });
      }
      if (!isStillHere()) return;
      onHandled([...handled]);
      if (closed) onClosed();
    },
    [count, isStillHere, mode, navigate, offerHqSend, onClosed, onHandled, orderIds, postId, receiveCanceledPost, t],
  );

  const start = useCallback(() => {
    if (!postId || selectedIds.size === 0) return;
    const receivedIds = Array.from(selectedIds);
    const restIds = orderIds.filter((id) => !selectedIds.has(id));
    if (mode === "post") {
      if (restIds.length > 0) setRest({ kind: "post", receivedIds, restIds });
      else void submitPost(receivedIds, [], 0).catch(reportError);
      return;
    }
    if (mode === "refusedBranch" && canReturnToCourier && restIds.length > 0) {
      setRest({ kind: "refused", receivedIds, restIds });
      return;
    }
    void submitRefused(receivedIds, []).catch(reportError);
  }, [canReturnToCourier, mode, orderIds, postId, reportError, selectedIds, submitPost, submitRefused]);

  /** Oynadagi tanlov tasdiqlandi. Natija ham, xato ham sahifada ko'rsatiladi — oyna har holda yopiladi. */
  const submitRest = useCallback(
    async (choice: RestChoice) => {
      if (!rest) return;
      const { receivedIds, restIds } = rest;
      try {
        if (rest.kind === "refused") await submitRefused(receivedIds, choice === "courier" ? restIds : []);
        else await submitPost(receivedIds, choice === "missing" ? restIds : [], choice === "missing" ? 0 : restIds.length);
      } catch (error) {
        reportError(error);
      } finally {
        setRest(null);
      }
    },
    [reportError, rest, submitPost, submitRefused],
  );

  return { start, rest, closeRest: useCallback(() => setRest(null), []), submitRest };
};
