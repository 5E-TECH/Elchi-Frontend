// dizayn-v2: shell
import { memo, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Bell, BellOff, CheckCheck, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useImportantUnreadCount, useInboxList, useUnreadCount } from "../../../entities/notification-inbox/api/useInbox";
import { isImportantPriority, type InboxNotification } from "../../../entities/notification-inbox/model/types";
import { NOTIFICATION_CATEGORY_ICON } from "../../../entities/notification-inbox/model/categoryIcon";
import { useMarkAllInboxRead } from "../../../features/notification-inbox/api/useInboxMutations";
import { NotificationDetailDialog } from "../../../features/notification-inbox/ui/NotificationDetailDialog";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { notify } from "../../../shared/lib/notify";
import { useFocusTrap } from "../../../shared/lib/useFocusTrap";
import { Badge, Button, IconButton, Pressable, buttonClasses } from "../../../shared/ui/primitives";
import { useDismiss } from "../model/useDismiss";
import { PHONE_QUERY, useMediaQuery } from "../model/useMediaQuery";
import { SKELETON, STAT_ICON } from "./styles";

/**
 * QO'NG'IROQCHA (maket `common-bell-dropdown`, taxta `tizim-states-navigation` → «Qo'ng'iroqcha»).
 *
 *   - tugma: `.el-iconbtn` + o'qilmaganlar soni (`.el-dotcount`, 0 da chiqmaydi, 99 dan ko'p — «99+»);
 *   - ≥ 768: tugma ostida panel (`.el-popover`, 420px): sarlavha + «Barchasini o'qilgan deb belgilash»,
 *     so'nggi 5 ta bildirishnoma, pastda «Barchasini ko'rish» → `/inbox`;
 *   - o'qilmagan MUHIM xabar bo'lsa (2026-12-20: muhimi ko'p xabar orasida yo'qolmasin) — ro'yxat tepasida
 *     «Muhim» guruhi (3 tagacha), ostida so'nggilari takrorsiz. Muhimlar soni serverdan kelmasa — guruhsiz;
 *   - so'nggi beshtani jim yoziladigan (darhol o'qilgan) buyurtma holatlari egallagan bo'lsa — o'qilmaganlari ulardan
 *     oldin turadi: tugmadagi son aytgan xabar panelda ham ko'rinsin;
 *   - < 768: pastdan chiquvchi varaqa (`.el-sheet`), o'sha tarkib, yopish tugmasi bilan.
 * Bildirishnoma bosilsa (2026-12-21, ega: «notificationni bossam ochilmayapti») — panel yopiladi va joriy sahifa ustida
 * to'liq matn oynasi ochiladi (`NotificationDetailDialog`, qutidagi bilan bir xil): xabar o'qilgan deb belgilanadi,
 * havolasi bo'lsa oynada «Buyurtmani ochish» / «Sahifani ochish». Avval havolali xabar darhol sahifaga o'tardi, havolasizi
 * esa shunchaki `/inbox` ni ochardi — matnni hech qayerda to'liq o'qib bo'lmasdi.
 */

/** `.el-dotcount`: qizil doira, oq 12px son (ikkala mavzuda AA). 99 dan ko'p bo'lsa kengayib chetga chiqadi. */
const DOT_COUNT =
  "pointer-events-none absolute h-[18px] min-w-[18px] rounded-full bg-danger px-[5px] text-center text-xs " +
  "font-bold leading-[18px] text-on-solid";

const PREVIEW_LIMIT = 5;
const IMPORTANT_LIMIT = 3;

type PanelProps = {
  variant: "popover" | "sheet";
  titleId: string;
  onClose: () => void;
  /** Qator bosildi — panel yopiladi, tafsilot oynasi ochiladi. */
  onOpen: (notification: InboxNotification) => void;
};

const NotificationRow = ({
  notification,
  sheet,
  onOpen,
}: {
  notification: InboxNotification;
  sheet: boolean;
  onOpen: (notification: InboxNotification) => void;
}) => {
  const { t } = useTranslation(["ui", "notifications"]);
  const unread = !notification.is_read;
  const Icon = NOTIFICATION_CATEGORY_ICON[notification.category] ?? Bell;
  const important = isImportantPriority(notification.priority);

  return (
    <li className="flex border-b border-border last:border-b-0">
      <Pressable
        aria-haspopup="dialog"
        onClick={() => onOpen(notification)}
        className={cx(
          // Panel `overflow-hidden`: fokus halqasi qator ichida (`!` — global `:focus-visible` qatlamsiz).
          "flex min-w-0 flex-1 items-start px-4 py-3 text-left text-text transition-[background-color] duration-150 -outline-offset-2!",
          "motion-reduce:transition-none hover:bg-row-hover",
          sheet ? "gap-2.5" : "gap-3",
        )}
      >
        <span
          aria-hidden="true"
          className={cx("size-2 shrink-0 rounded-full", unread && "bg-info", sheet ? "mt-[7px]" : "mt-3.5")}
        />
        {!sheet ? (
          <span aria-hidden="true" className={cx(STAT_ICON, "size-9")}>
            <Icon size={20} />
          </span>
        ) : null}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cx("flex min-w-0 items-center gap-x-2 gap-y-1", sheet && "flex-wrap")}>
            {unread ? <span className="sr-only">{t("ui:header.notifications.unread")} </span> : null}
            <span className={cx("min-w-0 text-sm", unread ? "font-bold" : "font-medium", !sheet && "truncate")}>
              {notification.title}
            </span>
            {important ? (
              <Badge tone={notification.priority === "critical" ? "danger" : "warning"} className="shrink-0">
                {t(`notifications:priority.${notification.priority}`)}
              </Badge>
            ) : null}
          </span>
          {notification.body ? (
            // Telefon varaqasida to'liq matn — server qator ko'chishlari (`\n`) saqlanadi; ochiladigan menyuda bir qator.
            <span className={cx("text-[13px] text-text-muted", sheet ? "whitespace-pre-line" : "truncate")}>
              {notification.body}
            </span>
          ) : null}
          <span className="text-xs text-text-subtle">
            {t(`notifications:category.${notification.category}`)} ·{" "}
            <time dateTime={notification.created_at}>{formatDateTimeLocalized(notification.created_at)}</time>
          </span>
        </span>
      </Pressable>
    </li>
  );
};

const NotificationsPanel = ({ variant, titleId, onClose, onOpen }: PanelProps) => {
  const { t } = useTranslation(["ui", "notifications"]);
  const sheet = variant === "sheet";
  const latest = useInboxList({ page: 1, limit: PREVIEW_LIMIT });
  const { data, isError, isFetching, refetch } = latest;
  const importantUnread = useImportantUnreadCount().data ?? 0;
  // Muhimlari kelmasa panel jim o'zining eski ko'rinishida qoladi (xabar so'nggilar orasida va qutida bor).
  const importantQuery = useInboxList(
    { page: 1, limit: IMPORTANT_LIMIT, important: true, is_read: false },
    { enabled: importantUnread > 0, silentError: true },
  );
  const markAll = useMarkAllInboxRead();
  const important = importantUnread > 0 ? (importantQuery.data?.items ?? []).filter((item) => !item.is_read) : [];
  const items = data?.items ?? [];
  const unread = data?.unread ?? items.filter((item) => !item.is_read).length;
  // Muhimlari yuqorida sanalgan — bu yerda faqat oddiy o'qilmaganlar solishtiriladi.
  const unreadShown = items.filter(
    (item) => !item.is_read && !(importantUnread > 0 && isImportantPriority(item.priority)),
  ).length;
  const unreadHidden = unread - importantUnread > unreadShown && items.some((item) => item.is_read);
  const unreadQuery = useInboxList(
    { page: 1, limit: PREVIEW_LIMIT, is_read: false },
    { enabled: unreadHidden, silentError: true },
  );
  // Guruh yoki qatorlar kechikib tepadan qo'shilsa ro'yxat siljib, odam boshqasini bosib qo'yardi — hammasi birga chiqadi.
  const isLoading =
    latest.isLoading || [importantQuery, unreadQuery].some((query) => query.isLoading && query.failureCount === 0);
  const shownAbove = new Set(important.map((item) => item.id));
  const recent = [...(unreadHidden ? (unreadQuery.data?.items ?? []).filter((item) => !item.is_read) : []), ...items]
    .filter((item, index, all) => !shownAbove.has(item.id) && all.findIndex((other) => other.id === item.id) === index)
    .slice(0, PREVIEW_LIMIT);

  // Xato panelning o'zida (`role="alert"`) — antd statik `message` emas (3-bosqichda `notify()` keladi).
  // (2026-12-19 FE-18) Muvaffaqiyat /inbox dagi kabi toast bilan — qo'ng'iroqchada jim qolardi.
  const onMarkAll = () =>
    markAll.mutate(undefined, {
      onSuccess: () => notify.success(t("notifications:markAllReadSuccess")),
    });
  const markAllError = markAll.isError ? (
    <p role="alert" className="m-0 shrink-0 border-b border-border px-4 py-2 text-[13px] text-danger-fg">
      {t("notifications:markAllReadError")}
    </p>
  ) : null;

  let list;
  if (isLoading) {
    list = (
      <div aria-hidden="true" className="flex flex-col">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-start gap-3 border-b border-border px-4 py-3 last:border-b-0">
            {!sheet ? <span className={cx(SKELETON, "size-9 shrink-0 rounded-[10px]")} /> : null}
            <span className="flex flex-1 flex-col gap-2 pt-1">
              <span className={cx(SKELETON, "h-3 w-[70%]")} />
              <span className={cx(SKELETON, "h-3 w-[45%]")} />
            </span>
          </div>
        ))}
      </div>
    );
  } else if (isError) {
    // (FE-18) Xato holatida «Qayta urinish» — avval faqat matn edi, panelni yopib ochish kerak edi.
    list = (
      <div role="status" className="flex flex-col items-center gap-2 px-4 py-6 text-center">
        <span className="text-[13px] text-text-muted">{t("ui:header.notifications.error")}</span>
        <Button variant="secondary" size="sm" loading={isFetching} onClick={() => void refetch()}>
          {t("ui:header.notifications.retry")}
        </Button>
      </div>
    );
  } else if (items.length === 0 && important.length === 0) {
    list = (
      <div role="status" className="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
        <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-full bg-sunken text-text-muted">
          <BellOff size={20} />
        </span>
        <span className="text-sm font-semibold text-text">{t("ui:header.notifications.empty")}</span>
        <span className="text-[13px] text-text-muted">{t("ui:header.notifications.emptyHint")}</span>
      </div>
    );
  } else {
    const rows = (notifications: InboxNotification[]) =>
      notifications.map((notification) => (
        <NotificationRow key={notification.id} notification={notification} sheet={sheet} onOpen={onOpen} />
      ));
    // Ro'yxat — panelning yagona aylanuvchi qismi (sarlavha va «Barchasini ko'rish» doim ko'rinadi).
    const scroll = "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain";
    if (important.length === 0) {
      list = (
        <ul aria-label={t("ui:header.notifications.list")} className={cx("m-0 list-none p-0", scroll)}>
          {rows(recent)}
        </ul>
      );
    } else {
      const groups = [
        { key: "important", title: t("ui:header.notifications.important", { count: importantUnread }), items: important },
        { key: "latest", title: t("ui:header.notifications.list"), items: recent },
      ].filter((group) => group.items.length > 0);
      list = (
        <div className={scroll}>
          {groups.map((group) => (
            <section key={group.key} className="border-b border-border last:border-b-0">
              <h3 id={`${titleId}-${group.key}`} className="m-0 px-4 pb-0.5 pt-3 text-xs font-semibold text-text-muted">
                {group.title}
              </h3>
              <ul aria-labelledby={`${titleId}-${group.key}`} className="m-0 flex list-none flex-col p-0">
                {rows(group.items)}
              </ul>
            </section>
          ))}
        </div>
      );
    }
  }

  const markAllButton = (
    <Button
      variant="link"
      size={sheet ? "md" : "sm"}
      leftIcon={CheckCheck}
      disabled={unread === 0 || isLoading}
      loading={markAll.isPending}
      onClick={onMarkAll}
      className={sheet ? "-ml-1" : "-ml-1 h-8"}
    >
      {t("notifications:markAllRead")}
    </Button>
  );

  const viewAll = (
    <Link
      to="/inbox"
      onClick={onClose}
      className={
        sheet
          ? buttonClasses({ variant: "secondary", fullWidth: true })
          : // `.el-btn-ghost.el-btn-block` + `color: var(--action-fg)` — ghost'ning `text-muted` i bilan to'qnashmasin.
            "inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] text-sm font-semibold text-action-fg " +
            "no-underline transition-[background-color] duration-150 motion-reduce:transition-none hover:bg-sunken"
      }
    >
      {t("ui:header.notifications.viewAll")}
      <ArrowRight aria-hidden="true" size={18} />
    </Link>
  );

  if (sheet) {
    return (
      <>
        <div aria-hidden="true" className="mx-auto mt-1 h-1 w-10 shrink-0 rounded-full bg-border-strong" />
        <div className="flex shrink-0 items-center justify-between gap-3 pb-0 pl-4 pr-2 pt-1">
          <h2 id={titleId} className="m-0 text-base font-bold text-text">
            {t("ui:header.notifications.title")}
          </h2>
          <IconButton label={t("ui:header.notifications.close")} icon={X} size="lg" onClick={onClose} />
        </div>
        <div className="shrink-0 border-b border-border px-4 pb-2">{markAllButton}</div>
        {markAllError}
        {list}
        <div className="shrink-0 border-t border-border px-4 pt-3">{viewAll}</div>
      </>
    );
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border py-3 pl-4 pr-3">
        <h2 id={titleId} className="m-0 text-base font-bold text-text">
          {t("ui:header.notifications.title")}
        </h2>
        {markAllButton}
      </div>
      {markAllError}
      {list}
      <div className="shrink-0 border-t border-border p-2">{viewAll}</div>
    </>
  );
};

/** Telefon varaqasi: `body` ga portal, fon `overlay`, fokus ichida, Esc va fon yopadi. */
const NotificationsSheet = ({
  panelId,
  titleId,
  onClose,
  onOpen,
}: {
  panelId: string;
  titleId: string;
  onClose: () => void;
  onOpen: (notification: InboxNotification) => void;
}) => {
  const sheetRef = useFocusTrap<HTMLDivElement>(true, { onEscape: onClose, inertAppRoot: true });
  return createPortal(
    <div className="fixed inset-0 z-[9990]">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 size-full cursor-default bg-overlay"
      />
      <div
        ref={sheetRef}
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          "fixed inset-x-0 bottom-0 flex max-h-[calc(100dvh-48px)] flex-col rounded-t-[20px] border border-border",
          "bg-raised pb-[calc(16px+env(safe-area-inset-bottom))] pt-2 shadow-xl outline-none",
        )}
      >
        <NotificationsPanel variant="sheet" titleId={titleId} onClose={onClose} onOpen={onOpen} />
      </div>
    </div>,
    document.body,
  );
};

/** `enabled` — sanoq faqat rol aniqlangach so'raladi (eski header xulqi). */
const NotificationsMenu = ({ enabled = true }: { enabled?: boolean }) => {
  const { t } = useTranslation("ui");
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  // Ochilgan bildirishnoma (tafsilot oynasi) — panel yopilgach ham shu komponentda turadi.
  const [detail, setDetail] = useState<InboxNotification | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  const { data: unread = 0 } = useUnreadCount(enabled);

  const close = useCallback(() => setOpen(false), []);
  const openDetail = useCallback((notification: InboxNotification) => {
    setOpen(false);
    setDetail(notification);
  }, []);
  const closeDetail = useCallback(() => setDetail(null), []);

  // Desktop/planshet paneli: tashqariga bosish va Esc (Esc — fokus tugmaga qaytadi). Telefonda — varaqa o'zi.
  useDismiss(open && !isPhone, [rootRef], (reason) => {
    setOpen(false);
    if (reason === "escape") triggerRef.current?.focus();
  });

  // Panel ochilganda fokus panelga o'tadi (keyingi Tab — birinchi amal).
  useEffect(() => {
    if (open && !isPhone) panelRef.current?.focus({ preventScroll: true });
  }, [open, isPhone]);

  const label =
    unread > 99
      ? t("header.notifications.labelMany")
      : unread > 0
        ? t("header.notifications.labelUnread", { count: unread })
        : t("header.notifications.label");

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        // Tab bilan paneldan chiqilsa — yopiladi (telefon varaqasi `body` da, unga tegishli emas).
        const next = event.relatedTarget;
        if (open && !isPhone && next instanceof Node && !rootRef.current?.contains(next)) setOpen(false);
      }}
    >
      <IconButton
        ref={triggerRef}
        label={label}
        icon={Bell}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        // Ochiq holat (taxta: «tanlangan») — `aria-expanded` varianti asosiy rangdan keyin keladi.
        className="aria-expanded:bg-sunken aria-expanded:text-text"
      />
      {unread > 0 ? (
        <span aria-hidden="true" className={cx(DOT_COUNT, unread > 99 ? "-right-3 -top-0.5" : "right-1.5 top-1.5")}>
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}

      {open && !isPhone ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cx(
            // Past oynada (telefon yotiq, 390px) panel ekrandan chiqmasin: balandlik chegaralangan, ro'yxat aylanadi.
            "absolute -right-2 top-[calc(100%+8px)] z-10 flex max-h-[calc(100dvh-80px)] w-[min(420px,calc(100vw-32px))] flex-col overflow-hidden",
            "rounded-[14px] border border-border bg-raised shadow-xl outline-none",
          )}
        >
          <NotificationsPanel variant="popover" titleId={titleId} onClose={close} onOpen={openDetail} />
        </div>
      ) : null}
      {open && isPhone ? (
        <NotificationsSheet panelId={panelId} titleId={titleId} onClose={close} onOpen={openDetail} />
      ) : null}
      {/* Qator panel bilan birga yo'qoladi — oyna yopilgach fokus qo'ng'iroqchaga qaytadi. */}
      <NotificationDetailDialog
        notificationId={detail?.id ?? null}
        notification={detail}
        onClose={closeDetail}
        returnFocus={triggerRef}
      />
    </div>
  );
};

export default memo(NotificationsMenu);
