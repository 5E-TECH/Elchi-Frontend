// dizayn-v2: (maket yo'q) common-inbox
// Tafsilot quti ustida: kompyuterda `Dialog xl`, telefonda to'liq ekran.
import { useEffect, useId, useRef, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, BellOff, Layers, Mail, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  isImportantPriority,
  isInboxLink,
  isInboxNotificationNotFound,
  mergedEventCount,
  notificationCategoryIcon,
  notificationOpenKind,
  toInAppLink,
  useInboxNotification,
  type InboxNotification,
} from "../../../entities/notification-inbox";
import { useDeleteInboxNotification, useMarkInboxRead } from "../../../features/notification-inbox";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  buttonClasses,
  Dialog,
  EmptyState,
  ErrorState,
  IconButton,
  Portal,
  SkeletonLines,
  useConfirm,
  useFocusTrap,
  useScrollLock,
} from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";

type NotificationDetailProps = {
  /** Ochiq bildirishnoma (`/inbox/:id`); `null` — yopilmoqda (kompyuterda oyna yopilish harakati). */
  id: string | null;
  open: boolean;
  /** Ro'yxatga qaytish (sahifa: ro'yxatdan ochilgan bo'lsa — brauzer «Orqaga», aks holda `/inbox`). */
  onClose: () => void;
  /** Kompyuterda yopilish harakati tugadi. */
  onExited?: () => void;
};

type DetailState =
  | { kind: "loading" }
  | { kind: "not-found" }
  | { kind: "error"; error: unknown; retry: () => void }
  | { kind: "ready"; row: InboxNotification };

/** O'qish holati: o'qilmagan bo'lsa — ochilishi bilan o'qilgan (bir marta; «O'qilmagan deb belgilash» qaytarsa — qayta emas). */
const useMarkReadOnOpen = (row: InboxNotification | null) => {
  const { mutate } = useMarkInboxRead();
  const handledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!row || handledRef.current === row.id) return;
    handledRef.current = row.id;
    // Best-effort: o'qilganlik yozilmasa ham xabar ko'rinib turadi (keyingi ochilishda yana urinadi).
    if (!row.is_read) mutate({ id: row.id, read: true, priority: row.priority });
  }, [mutate, row]);
};

const DetailBody = ({ state }: { state: DetailState }) => {
  const { t } = useTranslation("notifications");

  if (state.kind === "loading") {
    return (
      <div role="status" aria-label={t("detail.title")} className="flex flex-col gap-3">
        <SkeletonLines lines={4} />
      </div>
    );
  }
  if (state.kind === "not-found") {
    return <EmptyState icon={BellOff} title={t("detail.notFoundTitle")} description={t("detail.notFoundHint")} />;
  }
  if (state.kind === "error") {
    return <ErrorState error={state.error} title={t("detail.loadError")} onRetry={state.retry} />;
  }

  const { row } = state;
  const merged = mergedEventCount(row.data);
  return (
    <div className="flex flex-col gap-4">
      {row.body ? (
        // To'liq matn — kesilmaydi; serverdagi qator ko'chishlari (`\n`) saqlanadi.
        <p className="m-0 whitespace-pre-line text-[15px] leading-6 [overflow-wrap:anywhere] text-text">{row.body}</p>
      ) : null}
      {merged ? (
        <p className="m-0 flex items-center gap-2 rounded-lg bg-sunken px-3 py-2 text-[13px] text-text-muted">
          <Layers size={16} aria-hidden="true" className="shrink-0" />
          {t("detail.merged", { count: merged })}
        </p>
      ) : null}
      <p className="m-0 text-[13px] text-text-muted">
        {t("detail.received")}:{" "}
        <time dateTime={row.created_at} className="font-semibold text-text">
          {formatDateTimeLocalized(row.created_at, { relative: false })}
        </time>
      </p>
    </div>
  );
};

/** Kategoriya · muhimlik (sarlavha ostida). */
const DetailMeta = ({ row }: { row: InboxNotification }) => {
  const { t } = useTranslation("notifications");
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>{t(`category.${row.category}`)}</span>
      {isImportantPriority(row.priority) ? (
        <Badge tone={row.priority === "critical" ? "danger" : "warning"}>{t(`priority.${row.priority}`)}</Badge>
      ) : null}
    </span>
  );
};

/**
 * BILDIRISHNOMA TAFSILOTI (`/inbox/:id`, 2026-12-21). Ega: «bildirishnomani bosib uni o'zini to'liq o'qib bo'lmayapti —
 * boshqa joyga yo'naltirvoryapti». Endi har kirish nuqtasi (quti qatori, qo'ng'iroqcha, jonli xabar, push) avval SHU
 * xabarni ochadi: to'liq matn (kesilmaydi), kategoriya, muhimlik, aniq vaqt, birlashtirilgan hodisalar soni. Havolaga
 * o'tish — asosiy tugma («Buyurtmani ochish», «Kassani ochish» …), havola yaroqli bo'lsagina.
 *
 * Kompyuterda — quti ustida oyna (`Dialog xl`, ro'yxat orqada joyida turadi); telefonda — to'liq ekran, tepada «←».
 * Ochilishi bilan o'qilgan (`useMarkInboxRead`, muhimlik bilan — sanoqlar darhol kamayadi). Ma'lumot ro'yxat keshidan
 * (darhol) yoki `GET notifications/inbox/:id` dan; topilmasa (o'chirilgan) — «Bu bildirishnoma topilmadi».
 */
const NotificationDetail = ({ id, open, onClose, onExited }: NotificationDetailProps) => {
  const { t } = useTranslation("notifications");
  const isPhone = useIsPhone();
  const query = useInboxNotification(id ?? "");
  const row = query.data ?? null;
  useMarkReadOnOpen(open ? row : null);
  // Alohida nusxa: ochilishdagi avtomatik «o'qildi» so'rovi «O'qilmagan deb belgilash» tugmasida aylanmasin.
  const markUnread = useMarkInboxRead();
  const deleteNotification = useDeleteInboxNotification();
  const confirm = useConfirm();

  // Telefonda yopilish harakati yo'q — yopilishi bilan tugadi.
  useEffect(() => {
    if (isPhone && !open) onExited?.();
  }, [isPhone, onExited, open]);

  // Qayta so'rov xato bersa ham (masalan, o'chirilgandan keyin) — qo'lda bor qator ko'rinib turadi.
  const state: DetailState = row
    ? { kind: "ready", row }
    : query.isError
      ? isInboxNotificationNotFound(query.error)
        ? { kind: "not-found" }
        : { kind: "error", error: query.error, retry: () => void query.refetch() }
      : { kind: "loading" };

  // Havola qutining o'ziga bo'lsa (`/inbox` — qo'lda yuborilgan xabarlarda ko'p) «Ochish» faqat oynani yopardi — yo'q.
  const inAppLink = row ? toInAppLink(row.link, null) : null;
  const link = inAppLink && !isInboxLink(inAppLink) ? inAppLink : null;
  const Icon = notificationCategoryIcon(row?.category);

  const handleMarkUnread = async () => {
    if (!row) return;
    try {
      await markUnread.mutateAsync({ id: row.id, read: false, priority: row.priority });
      notify.success(t("detail.markedUnread"));
      onClose();
    } catch {
      notify.error(t("actionError"));
    }
  };

  const handleDelete = async () => {
    if (!row) return;
    const ok = await confirm({
      tone: "danger",
      title: t("deleteConfirm"),
      confirmLabel: t("delete"),
      cancelLabel: t("cancel"),
      icon: Trash2,
      confirmIcon: Trash2,
      errorMessage: () => t("deleteError"),
      onConfirm: () => deleteNotification.mutateAsync(row.id),
    });
    if (!ok) return;
    notify.success(t("deleteSuccess"));
    onClose();
  };

  const primary = link ? (
    <Link to={link} className={buttonClasses({ variant: "primary", fullWidth: isPhone })}>
      {t(`detail.open.${notificationOpenKind(link)}`)}
      <ArrowRight aria-hidden="true" size={18} />
    </Link>
  ) : null;

  const deleteButton = (
    <Button variant="ghost" leftIcon={Trash2} onClick={() => void handleDelete()} className={cx(!isPhone && "mr-auto")}>
      {t("delete")}
    </Button>
  );
  // Ochilishi bilan o'qilgan bo'ladi — shu sabab «O'qilmagan deb belgilash» (keyinroq qaytib ko'rish uchun).
  const unreadButton = row?.is_read ? (
    <Button variant="secondary" leftIcon={Mail} loading={markUnread.isPending} onClick={() => void handleMarkUnread()}>
      {t("markUnread")}
    </Button>
  ) : null;

  // Telefonda asosiy amal tepada (barmoq yetadi, fokus tartibi ham shunday), kompyuterda — o'ngda.
  const footer: ReactNode =
    state.kind === "ready" ? (
      isPhone ? (
        <>
          {primary}
          {unreadButton}
          {deleteButton}
        </>
      ) : (
        <>
          {deleteButton}
          {unreadButton}
          {primary}
        </>
      )
    ) : state.kind === "not-found" ? (
      <Button variant="secondary" leftIcon={ArrowLeft} onClick={onClose}>
        {t("detail.backToList")}
      </Button>
    ) : null;

  const title = row ? row.title || t("detail.title") : t("detail.title");

  if (isPhone) {
    return open ? (
      <PhoneScreen title={title} meta={row ? <DetailMeta row={row} /> : null} footer={footer} onBack={onClose}>
        <DetailBody state={state} />
      </PhoneScreen>
    ) : null;
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      onExited={onExited}
      size="xl"
      icon={Icon}
      title={title}
      description={row ? <DetailMeta row={row} /> : undefined}
      footer={footer}
      initialFocus="panel"
    >
      <DetailBody state={state} />
    </Dialog>
  );
};

/**
 * Telefon: to'liq ekran (o'qish ko'rinishi) — tepada «← Bildirishnomalarga qaytish» va sarlavha, o'rtada aylanadigan
 * matn, pastda amallar (barmoq yetadigan joyda). `Dialog` telefonda pastki varaqa (92%) bo'lardi — uzun matnni
 * o'qish uchun butun ekran kerak (ega). Infratuzilma `Dialog` niki: `Portal` (overlay qatlami), fokus qamog'i + `inert`,
 * fon skrolli qulfi, Esc — orqaga.
 */
const PhoneScreen = ({
  title,
  meta,
  footer,
  onBack,
  children,
}: {
  title: ReactNode;
  meta: ReactNode;
  footer: ReactNode;
  onBack: () => void;
  children: ReactNode;
}) => {
  const { t } = useTranslation("notifications");
  const titleId = useId();
  const trapRef = useFocusTrap<HTMLDivElement>(true, { onEscape: onBack, inert: true, initialFocus: "panel" });
  useScrollLock(true);

  return (
    <Portal layer="overlay">
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="fixed inset-0 flex flex-col bg-raised text-text outline-none"
      >
        <div className="flex shrink-0 items-center gap-1 border-b border-border px-1 pt-[env(safe-area-inset-top)]">
          <IconButton icon={ArrowLeft} label={t("detail.back")} onClick={onBack} />
          <span className="min-w-0 flex-1 truncate text-base font-semibold text-text">{t("detail.title")}</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-5">
          <div className="flex flex-col gap-1.5">
            <h2 id={titleId} className="m-0 text-lg font-bold [overflow-wrap:anywhere] text-text">
              {title}
            </h2>
            {meta ? <div className="text-[13px] text-text-muted">{meta}</div> : null}
          </div>
          {children}
        </div>
        {footer ? (
          <div className="flex shrink-0 flex-col gap-2 border-t border-border px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] [&>*]:w-full">
            {footer}
          </div>
        ) : null}
      </div>
    </Portal>
  );
};

export default NotificationDetail;
