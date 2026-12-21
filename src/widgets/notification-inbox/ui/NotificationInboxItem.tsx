// dizayn-v2: common-inbox, superadmin-notifications-inbox, courier-inbox-list
import { memo } from "react";
import { Bell, Check, Mail, MailOpen, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  INBOX_LIST_ORIGIN,
  inboxDetailPath,
  isImportantPriority,
  NOTIFICATION_CATEGORY_ICON,
  type InboxNotification,
} from "../../../entities/notification-inbox";
import { useDeleteInboxNotification, useMarkInboxRead } from "../../../features/notification-inbox";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { notify } from "../../../shared/lib/notify";
import { Badge, IconButton, useConfirm } from "../../../shared/ui/primitives";
import { NotificationItemMenu } from "./NotificationItemMenu";

type NotificationInboxItemProps = {
  notification: InboxNotification;
  /**
   * Oldindan ko'rish (xabar yuborish ekrani): hali yuborilmagan xabar —
   * o'qildi/o'chirish tugmalari yo'q, bosilganda hech qayerga o'tmaydi,
   * sana o'rnida "hozir". Shu sabab soxta `id` hech qayerga ketmaydi.
   */
  preview?: boolean;
  /** Quti filtrlari (`?category=order&page=2`) — tafsilot yo'liga qo'shiladi, orqaga qaytganda ro'yxat o'sha holatda. */
  listSearch?: string;
};

/** `.el-stat-icon` 36 px — neytral. Oldindan ko'rishda `sunken` ustida — `surface` fon (maket `notifications-send`). */
const STAT_ICON =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] text-text-muted";

/**
 * BILDIRISHNOMA QATORI — maket `common-inbox` (`.el-list-item`): o'qilmagan nuqta (`info`), kategoriya ikonkasi
 * (telefonda yo'q), sarlavha (o'qilmagan — qalin) + muhimlik badge'i («Shoshilinch» danger = critical, «Muhim»
 * warning = high), matn, «<Kategoriya> · <vaqt>»; o'ngda «O'qilgan deb belgilash» (faqat o'qilmaganda, desktop)
 * va «…» menyusi («O'qilgan/O'qilmagan deb belgilash», «O'chirish» — tasdiq bilan).
 *
 * Xulq (2026-12-21, ega: «bosib o'zini to'liq o'qib bo'lmayapti»): qator bosilsa — SHU xabar ochiladi
 * (`/inbox/:id`, to'liq matn; o'qilgan bo'ladi, havolaga o'tish — tafsilotdagi tugma). Ro'yxatda matn 2 qator.
 * O'chirish `useConfirm` (xato oynaning o'zida); `preview` — amallarsiz va bosilmaydigan karta (`/notifications/send`).
 */
const NotificationInboxItem = ({ notification, preview = false, listSearch = "" }: NotificationInboxItemProps) => {
  const { t } = useTranslation("notifications");
  const markRead = useMarkInboxRead();
  const deleteNotification = useDeleteInboxNotification();
  const confirm = useConfirm();

  const isUnread = !notification.is_read;
  const Icon = NOTIFICATION_CATEGORY_ICON[notification.category] ?? Bell;
  const important = isImportantPriority(notification.priority);

  const handleToggleRead = async () => {
    try {
      await markRead.mutateAsync({ id: notification.id, read: isUnread });
    } catch {
      notify.error(t("actionError"));
    }
  };

  const handleDelete = async () => {
    // Xato oynaning o'zida ko'rinadi (qayta urinish yoki bekor qilish mumkin).
    const ok = await confirm({
      tone: "danger",
      title: t("deleteConfirm"),
      confirmLabel: t("delete"),
      cancelLabel: t("cancel"),
      icon: Trash2,
      confirmIcon: Trash2,
      errorMessage: () => t("deleteError"),
      onConfirm: () => deleteNotification.mutateAsync(notification.id),
    });
    if (ok) notify.success(t("deleteSuccess"));
  };

  const content = (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {isUnread ? <span className="sr-only">{t("inbox.unreadPrefix")}</span> : null}
        <span className={cx("min-w-0 text-sm text-text", isUnread ? "font-bold" : "font-medium")}>
          {notification.title}
        </span>
        {important ? (
          <Badge tone={notification.priority === "critical" ? "danger" : "warning"}>
            {t(`priority.${notification.priority}`)}
          </Badge>
        ) : null}
      </span>
      {notification.body ? (
        // Server matnidagi qator ko'chishlari (`\n`) saqlanadi; ro'yxatda 2 qator — to'liq matn tafsilotda (`/inbox/:id`).
        <span className="line-clamp-2 whitespace-pre-line text-[13px] text-text-muted">{notification.body}</span>
      ) : null}
      <span className="text-xs text-text-subtle">
        {t(`category.${notification.category}`)} ·{" "}
        {preview ? (
          t("dispatch.previewNow")
        ) : (
          <time dateTime={notification.created_at}>
            {formatDateTimeLocalized(notification.created_at)}
          </time>
        )}
      </span>
    </>
  );

  if (preview) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-sunken py-4 pl-3 pr-4">
        <span
          aria-hidden="true"
          className={cx("mt-3.5 size-2 shrink-0 rounded-full", isUnread && "bg-info")}
        />
        <span aria-hidden="true" className={cx(STAT_ICON, "bg-surface")}>
          <Icon size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">{content}</div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3 py-4 pl-3 pr-5 max-md:gap-2.5 max-md:pl-4 max-md:pr-3">
      <span
        aria-hidden="true"
        className={cx("mt-3.5 size-2 shrink-0 rounded-full max-md:mt-[7px]", isUnread && "bg-info")}
      />
      <span aria-hidden="true" className={cx(STAT_ICON, "bg-sunken max-md:hidden")}>
        <Icon size={20} />
      </span>
      {/* Butun qator — tafsilot (haqiqiy havola: yangi tabda ham ochsa bo'ladi). Ro'yxat orqada joyida qoladi. */}
      <Link
        to={inboxDetailPath(notification.id, listSearch)}
        state={INBOX_LIST_ORIGIN}
        className="flex min-w-0 flex-1 flex-col gap-1 rounded-md text-left text-text no-underline"
      >
        {content}
      </Link>
      <div className="flex flex-none items-center gap-1">
        {isUnread ? (
          <IconButton
            size="sm"
            icon={Check}
            label={t("markRead")}
            loading={markRead.isPending}
            onClick={() => void handleToggleRead()}
            className="max-md:hidden"
          />
        ) : null}
        <NotificationItemMenu
          label={t("inbox.actions")}
          actions={[
            {
              id: "toggle-read",
              label: isUnread ? t("markRead") : t("markUnread"),
              icon: isUnread ? MailOpen : Mail,
              onSelect: () => void handleToggleRead(),
            },
            {
              id: "delete",
              label: t("delete"),
              icon: Trash2,
              danger: true,
              onSelect: () => void handleDelete(),
            },
          ]}
        />
      </div>
    </div>
  );
};

export default memo(NotificationInboxItem);
