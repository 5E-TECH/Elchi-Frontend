// dizayn-v2: (maket yo'q) superadmin-notifications-sent-detail-dialog
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Bell, CircleQuestionMark, ServerCrash } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  isImportantPriority,
  notificationCategoryIcon,
  toInAppLink,
  useInboxNotification,
  type InboxNotification,
} from "../../../entities/notification-inbox";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import {
  Badge,
  Button,
  ButtonIcon,
  buttonClasses,
  Dialog,
  EmptyState,
  ErrorState,
  Skeleton,
  type DialogProps,
} from "../../../shared/ui/primitives";
import { useMarkInboxRead } from "../api/useInboxMutations";

export type NotificationDetailDialogProps = {
  /** Ochiq bildirishnoma id'si; `null` — oyna yopiq. */
  notificationId: string | null;
  /**
   * Ro'yxatdagi qator (qo'ng'iroqcha, quti) — oyna darhol to'liq chiziladi, serverga so'rov ketmaydi. Berilmasa
   * (`/inbox?id=` havolasi, sahifa yangilangan, boshqa sahifadagi qator) — `GET notifications/inbox/:id`.
   */
  notification?: InboxNotification | null;
  onClose: () => void;
  /** Yopilgach fokus (sukut — ochgan element; qo'ng'iroqchada qator panel bilan yo'qoladi — tugmaning o'zi). */
  returnFocus?: DialogProps["returnFocus"];
};

/** Havola buyurtma tafsilotiga olib borsa — «Buyurtmani ochish», aks holda — «Sahifani ochish». */
const ORDER_LINK = /^\/orders\/\d+(?:[/?#]|$)/;

/**
 * BILDIRISHNOMA TAFSILOTI (ega 2026-12-21: «notificationni bossam ochilmayapti … alohida popup yoki alohida pageda
 * o'qiyolmayapman»). Qutida va qo'ng'iroqchada qator bosilsa shu oyna ochiladi: sarlavha, «Kategoriya · vaqt»,
 * muhimlik belgisi va TO'LIQ matn (server qator ko'chishlari saqlanadi, qisqartirilmaydi). Havolasi bo'lsa — asosiy
 * amal «Buyurtmani ochish» / «Sahifani ochish» (havola qo'ng'iroqcha bilan bir xil qoida bilan tekshiriladi, FE-8).
 * O'qilmagan bo'lsa ochilganda o'qilgan deb belgilanadi (best-effort). Telefonda — pastki varaqa (`Dialog` o'zi).
 *
 * Maket yo'q — eng yaqini `superadmin-notifications-sent-detail-dialog` (tafsilot oynasi `?id=`, holatlar: yuklanish,
 * topilmadi, xato).
 */
export const NotificationDetailDialog = ({
  notificationId,
  notification,
  onClose,
  returnFocus,
}: NotificationDetailDialogProps) => {
  const { t } = useTranslation("notifications");
  const markRead = useMarkInboxRead();

  // Yopilish harakati tugaguncha oxirgi xabar ko'rinib turadi.
  const [shown, setShown] = useState<{ id: string; row: InboxNotification | null } | null>(
    notificationId ? { id: notificationId, row: notification ?? null } : null,
  );
  const [lastId, setLastId] = useState(notificationId);
  if (notificationId !== lastId) {
    setLastId(notificationId);
    if (notificationId) setShown({ id: notificationId, row: notification ?? null });
  }
  const open = Boolean(notificationId);
  // Ro'yxat qatori kelgan bo'lsa (yoki keyinroq kelsa) — o'shani ko'rsatamiz; aks holda serverdan.
  const fromList = open && notification && notification.id === notificationId ? notification : shown?.row;
  const query = useInboxNotification(shown?.id ?? null, { enabled: open && !fromList });
  const data = fromList ?? query.data ?? null;

  // Ochilgan xabar — o'qilgan (bir marta; yozilmasa ham oyna ishlayveradi).
  const marked = useRef<string | null>(null);
  const { mutate: markAsRead } = markRead;
  useEffect(() => {
    if (!open || !data || data.is_read || marked.current === data.id) return;
    marked.current = data.id;
    markAsRead({ id: data.id, read: true, priority: data.priority });
  }, [data, markAsRead, open]);

  const closeButton = (
    <Button variant="secondary" onClick={onClose}>
      {t("detail.close")}
    </Button>
  );

  let title: ReactNode = t("detail.fallbackTitle");
  let description: ReactNode = null;
  let icon = Bell;
  let footer: ReactNode = closeButton;
  let body: ReactNode;

  if (data) {
    const link = toInAppLink(data.link, null);
    icon = notificationCategoryIcon(data.category);
    title = data.title || t("detail.fallbackTitle");
    description = (
      <>
        {t(`category.${data.category}`)} ·{" "}
        <time dateTime={data.created_at}>{formatDateTimeLocalized(data.created_at)}</time>
      </>
    );
    if (link) {
      // ⚠️ `onClose` (qutida — `?id=` ni `replace` bilan olib tashlash) Link o'tishidan OLDIN ishlaydi — «Orqaga»
      // qutiga `?id=` siz qaytadi (`SentDetailDialog` dagi kabi).
      footer = (
        <>
          {closeButton}
          <Link to={link} onClick={onClose} className={buttonClasses({ variant: "primary" })}>
            {t(ORDER_LINK.test(link) ? "detail.openOrder" : "detail.openLink")}
            <ButtonIcon icon={ArrowRight} px={18} />
          </Link>
        </>
      );
    }
    body = (
      <>
        {isImportantPriority(data.priority) ? (
          <div>
            <Badge tone={data.priority === "critical" ? "danger" : "warning"}>{t(`priority.${data.priority}`)}</Badge>
          </div>
        ) : null}
        {data.body ? (
          // Server matnidagi qator ko'chishlari saqlanadi; uzun so'z/havola panelni kengaytirmaydi.
          <p className="m-0 whitespace-pre-wrap text-sm leading-6 text-text [overflow-wrap:anywhere]">{data.body}</p>
        ) : (
          <p className="m-0 text-sm text-text-muted">{t("detail.noBody")}</p>
        )}
      </>
    );
  } else if (query.isError) {
    if (getErrorStatus(query.error) === 404) {
      body = (
        <EmptyState
          icon={CircleQuestionMark}
          title={t("detail.notFoundTitle")}
          description={t("detail.notFoundText")}
          className="py-6"
        />
      );
    } else {
      footer = null;
      body = (
        <ErrorState
          kind="server"
          icon={ServerCrash}
          title={t("detail.errorTitle")}
          description={t("detail.errorText")}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
          className="py-6"
        />
      );
    }
  } else {
    footer = null;
    body = (
      <div className="flex min-w-0 flex-col gap-3" data-testid="notification-detail-loading">
        <span role="status" className="sr-only">
          {t("detail.loading")}
        </span>
        <div aria-hidden="true" className="flex min-w-0 flex-col gap-3">
          <Skeleton width="60%" height={16} />
          <Skeleton />
          <Skeleton />
          <Skeleton width="40%" />
        </div>
      </div>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      icon={icon}
      size="lg"
      footer={footer}
      initialFocus="panel"
      returnFocus={returnFocus}
    >
      <div className="flex min-w-0 flex-col gap-3" data-testid="notification-detail">
        {body}
      </div>
    </Dialog>
  );
};
