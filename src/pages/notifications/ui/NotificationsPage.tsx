// dizayn-v2: superadmin-notifications-telegram-groups, superadmin-notifications-row-menu, superadmin-notifications-row-menu-inactive, superadmin-notifications-connected, superadmin-notifications-empty, superadmin-notifications-loading, superadmin-notifications-error, superadmin-notifications-create-dialog, superadmin-notifications-delete-dialog
import { memo, useCallback, useMemo, useState } from "react";
import { Bell, BellOff, ListX, Plus, Store, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  NotificationGroupTypeBadge,
  NotificationInactiveNote,
  NotificationStatusBadge,
  useNotificationMarkets,
  useNotifications,
  type Notification,
} from "../../../entities/notification";
import { NotificationFormModal } from "../../../features/notification-create";
import { useDeleteNotificationConfirm } from "../../../features/notification-delete";
import { useToggleNotificationConfirm } from "../../../features/notification-toggle";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { useUrlState } from "../../../shared/lib/urlState";
import { useLastPageFallback, usePagination } from "../../../shared/lib/usePagination";
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  QueryBoundary,
  Select,
  Skeleton,
  type DataTableColumn,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { MessagingTabs } from "../../../widgets/messaging-tabs";
import { NotificationRowMenu, type NotificationRowMenuItem } from "./NotificationRowMenu";

const PAGE_SIZES = [10, 20, 50] as const;

/** `.el-stat-icon` 36 px — market belgisi. */
const STAT_ICON =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-sunken text-text-muted";

/** Skelet qatorlari — market nomi eni (maket `superadmin-notifications-loading`). */
const SKELETON_NAME_WIDTHS = ["62%", "48%", "70%", "56%", "64%", "52%"] as const;
const SKELETON_ROWS = SKELETON_NAME_WIDTHS.map((_, index) => index);

const SKELETON_ICON = <Skeleton tone="border" shape="block" width={36} height={36} />;

/**
 * Yuklanish skeleti — haqiqiy jadval bilan bir xil ustunlar (maket `superadmin-notifications-loading`):
 * belgi 36 px + 2 qator · guruh ID · tur (< 1024 yashirin) · holat · sana (< 1024 yashirin) · kebab 64 px;
 * telefonda karta — belgi + 3 qator. Ma'lumot kelganda ustunlar sakramaydi (planshetda ham 3 ustun + kebab).
 */
const NotificationsSkeleton = memo(() => {
  const { t } = useTranslation("notificationGroups");
  const columns = useMemo<DataTableColumn<number>[]>(
    () => [
      {
        id: "market",
        header: t("columns.market"),
        cell: (index) => (
          <div className="flex min-w-0 items-center gap-3">
            {SKELETON_ICON}
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton tone="border" width={SKELETON_NAME_WIDTHS[index]} />
              <Skeleton tone="border" width={36} height={10} />
            </span>
          </div>
        ),
      },
      {
        id: "group",
        header: t("columns.groupId"),
        cellClassName: "whitespace-nowrap",
        cell: () => <Skeleton tone="border" width={120} className="max-w-full" />,
      },
      {
        id: "type",
        header: t("columns.type"),
        hideBelow: "lg",
        cell: () => <Skeleton tone="border" width={104} height={22} />,
      },
      {
        id: "status",
        header: t("columns.status"),
        className: "min-w-[120px] max-w-[260px]",
        cell: () => <Skeleton tone="border" width={64} height={22} />,
      },
      {
        id: "date",
        header: t("columns.date"),
        hideBelow: "lg",
        cell: (index) => <Skeleton tone="border" width={index === 4 ? 96 : 112} />,
      },
      {
        id: "actions",
        header: <span className="sr-only">{t("columns.actions")}</span>,
        className: "w-16",
        cell: () => (
          <Skeleton tone="border" shape="block" width={32} height={32} className="ml-auto" />
        ),
      },
    ],
    [t],
  );
  const renderCard = useCallback(
    (index: number) => (
      <div className="flex min-w-0 items-start gap-3 px-4 py-3">
        {SKELETON_ICON}
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton tone="border" width={SKELETON_NAME_WIDTHS[index]} height={14} />
          <Skeleton tone="border" width="46%" />
          <span className="flex gap-2">
            <Skeleton tone="border" width={104} height={22} />
            <Skeleton tone="border" width={56} height={22} />
          </span>
        </span>
      </div>
    ),
    [],
  );
  return (
    <div aria-hidden="true" data-skeleton-preset="notifications-table">
      <DataTable
        rows={SKELETON_ROWS}
        columns={columns}
        getRowKey={(index) => String(index)}
        density="tablet-tight"
        renderCard={renderCard}
      />
    </div>
  );
});
NotificationsSkeleton.displayName = "NotificationsSkeleton";

type StatusFilter = "all" | "active" | "inactive";
const STATUS_FILTERS: readonly StatusFilter[] = ["all", "active", "inactive"];
const RESETS_PAGE = ["page"] as const;

/**
 * TELEGRAM GURUHLARI — marketlarning Telegram guruhlari (`/notifications/telegram-groups`, superadmin va admin — ega
 * NG-S2), dizayn v2. 2026-12-19 (FE-1): avval `/notifications` da «Bildirishnoma sozlamalari» nomi bilan turardi va
 * qo'ng'iroqchadagi shaxsiy bildirishnomalar bilan adashtirilardi — endi «Xabar yuborish» bo'limining «Telegram
 * guruhlari» tabi (`MessagingTabs`), tugma «Guruh ulash» (avval «Bildirishnoma qo'shish»).
 * Maketlar: `{superadmin,admin}-notifications-telegram-groups`, `-row-menu`, `-row-menu-inactive`, `-empty`,
 * `-loading`, `-error`, `-create-dialog`, `-deactivate-dialog`, `-activate-dialog`, `-delete-dialog`.
 *
 * Sarlavha + «Guruh ulash»; karta «Ulangan guruhlar» (son) — jadval (Market #id · Telegram guruh ID ·
 * Xabar turi · Holat · Sana · kebab 64 px), telefonda kartalar; pastda sahifalash. Planshetda (< 1024) «Xabar turi»
 * va «Sana» ustunlari yashirin: tur — market nomi ostida, sana — guruh ID ostida (maket `.el-show-tablet`).
 * So'rov: `GET /notifications?page&limit`. Ustun saralash strelkalari chizilmaydi — API'da sort yo'q (spec G8).
 *
 * Qator menyusi (`NotificationRowMenu`, NG-S4: «Tahrirlash» — qo'lda guruh ID — olib tashlandi): faol guruhda
 * «Nofaol qilish», nofaolida «Faollashtirish», so'ng «O'chirish» — har biri tasdiq oynasi orqali
 * (`features/notification-toggle`, `features/notification-delete`).
 *
 * «Holat» ustuni: Faol / Nofaol + nofaollik sababi (`inactive_reason`, G085w5Qr — NG-C; maketdagidek): bot guruhga
 * yetolmaydi — `danger` belgi va «Bot guruhdan chiqarilgan — qayta qo'shing va faollashtiring» / «Guruh topilmadi — …»,
 * qo'lda — neytral «Qo'lda nofaol qilingan», sabab noma'lum — neytral umumiy izoh (D1); `inactive_at` bo'lsa ostida
 * «Nofaol bo'lgan: {sana}». Market nomi `GET /markets` dan (`GET /notifications` qatorida faqat `market_id` — nom
 * topilmasa sarlavhada `#id`, ostida takrorlanmaydi); qo'shish — bir martalik havola oynasi (6jXw0DDr).
 */
const NotificationsPage = () => {
  const { t, i18n } = useTranslation("notificationGroups");
  const { t: tHub } = useTranslation("notifications");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { page, limit, setPage, setLimit } = usePagination({ key: "notifications", defaultLimit: 10 });
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  // (2026-12-19 FE-13) Market va holat filtri — API `market_id`, `is_active` ni qo'llaydi. Bot chiqarilgan
  // (nofaol) guruhlarni topish uchun ro'yxatni varaqlash shart emas.
  const [marketFilter, setMarketFilter] = useUrlState("market", "", { resets: RESETS_PAGE });
  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>("status", "all", { allowed: STATUS_FILTERS, resets: RESETS_PAGE });
  const confirmDelete = useDeleteNotificationConfirm();
  const confirmToggle = useToggleNotificationConfirm();
  const { getName, options: marketOptions } = useNotificationMarkets(true, { inactiveNames: true });

  const filtered = Boolean(marketFilter) || statusFilter !== "all";
  const query = useNotifications(
    {
      page,
      limit,
      ...(marketFilter ? { market_id: marketFilter } : {}),
      ...(statusFilter === "all" ? {} : { is_active: statusFilter === "active" }),
    },
    { silentError: true },
  );
  const { data, isLoading, isError, error, refetch } = query;
  const total = data?.total;

  // Oxirgi sahifadagi yagona guruh o'chirilsa sahifa bo'shab qoladi («Hali guruh ulanmagan» chiqmasin) — mavjud
  // oxirgi sahifaga qaytiladi.
  useLastPageFallback({ data: data && { items: data.data, total: data.total }, page, limit, setPage });

  const groupName = useCallback((row: Notification) => t(`groupName.${row.group_type}`), [t]);
  const marketName = useCallback(
    (row: Notification) => row.market_name ?? getName(row.market_id) ?? `#${row.market_id}`,
    [getName],
  );
  /** Nom topilmasa sarlavhada `#id` turadi — ostida takrorlanmaydi. */
  const hasName = useCallback(
    (row: Notification) => Boolean(row.market_name ?? getName(row.market_id)),
    [getName],
  );
  const dateTime = useCallback(
    (value: string | null) => formatDateTimeLocalized(value, { language }),
    [language],
  );

  const typeBadge = useCallback(
    (row: Notification) => <NotificationGroupTypeBadge type={row.group_type} />,
    [],
  );

  /** «Nofaol» belgisi — ton sababga qarab (bot guruhga yetolmaydi — `danger`, qo'lda / noma'lum — `neutral`). */
  const statusBadge = useCallback(
    (row: Notification) => (
      <NotificationStatusBadge active={row.is_active} reason={row.inactive_reason} />
    ),
    [],
  );

  /** Qator menyusi sarlavhasidagi holat (maket `*-row-menu-inactive`): belgi, ostida sabab izohi. */
  const statusLine = useCallback(
    (row: Notification) => (
      <span className="flex flex-col items-start gap-1">
        {statusBadge(row)}
        <NotificationInactiveNote row={row} />
      </span>
    ),
    [statusBadge],
  );

  const rowMenu = useCallback(
    (row: Notification) => {
      const market = marketName(row);
      const items: NotificationRowMenuItem[] = [
        row.is_active
          ? {
              key: "deactivate",
              label: t("rowMenu.deactivate"),
              icon: BellOff,
              onSelect: () => void confirmToggle(row, market),
            }
          : {
              key: "activate",
              label: t("rowMenu.activate"),
              icon: Bell,
              onSelect: () => void confirmToggle(row, market),
            },
        {
          key: "delete",
          label: t("rowMenu.delete"),
          icon: Trash2,
          danger: true,
          onSelect: () => void confirmDelete(row, market),
        },
      ];
      return (
        <NotificationRowMenu
          label={t("rowMenu.label", { market, group: groupName(row) })}
          title={market}
          titleAddon={hasName(row) ? `#${row.market_id}` : null}
          meta={`${t(`type.${row.group_type}`)} · ${row.group_id}`}
          status={row.is_active ? null : statusLine(row)}
          items={items}
        />
      );
    },
    [confirmDelete, confirmToggle, groupName, hasName, marketName, statusLine, t],
  );

  const marketCell = useCallback(
    (row: Notification) => (
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className={STAT_ICON}>
          <Store size={18} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold text-text">{marketName(row)}</span>
          {hasName(row) ? (
            <span className="text-[13px] text-text-muted tabular-nums">#{row.market_id}</span>
          ) : null}
          {/* Planshetda «Xabar turi» ustuni yashirin — tur market nomi ostida (maket `.el-show-tablet`). */}
          <span className="mt-1 hidden max-lg:block">{typeBadge(row)}</span>
        </span>
      </div>
    ),
    [hasName, marketName, typeBadge],
  );

  const columns = useMemo<DataTableColumn<Notification>[]>(
    () => [
      { id: "market", header: t("columns.market"), cell: marketCell },
      {
        id: "group",
        header: t("columns.groupId"),
        cellClassName: "whitespace-nowrap tabular-nums",
        cell: (row) => (
          <>
            {row.group_id}
            {/* Planshetda «Sana» ustuni yashirin — sana guruh ID ostida (maket `.el-show-tablet`). */}
            <span className="hidden text-[13px] text-text-muted max-lg:block">
              {dateTime(row.created_at)}
            </span>
          </>
        ),
      },
      { id: "type", header: t("columns.type"), hideBelow: "lg", cell: typeBadge },
      {
        id: "status",
        header: t("columns.status"),
        className: "min-w-[120px] max-w-[260px]",
        cell: statusLine,
      },
      {
        id: "date",
        header: t("columns.date"),
        hideBelow: "lg",
        cellClassName: "whitespace-nowrap tabular-nums",
        cell: (row) => dateTime(row.created_at),
      },
      {
        id: "actions",
        header: <span className="sr-only">{t("columns.actions")}</span>,
        className: "w-16",
        cellClassName: "text-right",
        cell: rowMenu,
      },
    ],
    [dateTime, marketCell, rowMenu, statusLine, t, typeBadge],
  );

  // Telefon kartasi (maket `.el-list-item`): belgi, «Market #id», guruh ID, turi + holat + sana, nofaolda sabab izohi;
  // o'ngda kebab (44 px) — pastki varaqa.
  const renderCard = useCallback(
    (row: Notification) => (
      <div className="flex min-w-0 items-start gap-3 py-3 pr-2 pl-4">
        <span aria-hidden="true" className={STAT_ICON}>
          <Store size={18} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="font-semibold text-text">{marketName(row)}</span>
            {hasName(row) ? (
              <span className="text-[13px] text-text-muted tabular-nums">#{row.market_id}</span>
            ) : null}
          </span>
          <span className="text-sm text-text tabular-nums [overflow-wrap:anywhere]">
            {row.group_id}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {typeBadge(row)}
            {statusBadge(row)}
            <span className="text-xs text-text-muted tabular-nums">{dateTime(row.created_at)}</span>
          </span>
          <NotificationInactiveNote row={row} />
        </div>
        <span className="-my-1 shrink-0">{rowMenu(row)}</span>
      </div>
    ),
    [dateTime, hasName, marketName, rowMenu, statusBadge, typeBadge],
  );

  const statusOptions = useMemo<SelectOption<StatusFilter>[]>(
    () => [
      { value: "all", label: t("filters.statusAll") },
      { value: "active", label: t("filters.statusActive") },
      { value: "inactive", label: t("filters.statusInactive") },
    ],
    [t],
  );
  const clearFilters = () => {
    setMarketFilter("");
    setStatusFilter("all");
  };

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader
        title={tHub("hub.title")}
        description={t("description")}
        actions={
          <Button leftIcon={Plus} aria-haspopup="dialog" onClick={() => setIsCreateOpen(true)}>
            {t("add")}
          </Button>
        }
      >
        <MessagingTabs value="telegram" />
      </PageHeader>

      <Card
        padding="none"
        title={t("list.title")}
        titleAddon={
          total !== undefined ? <Badge>{formatNumberLocalized(total, { language })}</Badge> : null
        }
        actions={
          <span className="text-right text-[13px] text-text-muted max-lg:max-w-[300px] max-md:hidden">
            {t("list.hint")}
          </span>
        }
        footer={
          data && data.total > 0 ? (
            <Pagination
              page={data.page || page}
              pageSize={data.limit || limit}
              total={data.total}
              onPageChange={setPage}
              onPageSizeChange={setLimit}
              pageSizeOptions={PAGE_SIZES}
              summary={(range) => t("list.pagination", { ...range, count: data.total })}
            />
          ) : undefined
        }
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3 max-md:px-4">
          <Select
            searchable
            clearable
            options={marketOptions}
            value={marketFilter || null}
            onChange={(value) => setMarketFilter(value ?? "")}
            placeholder={t("filters.marketAll")}
            aria-label={t("filters.market")}
            className="w-[260px] max-md:w-full"
          />
          <Select<StatusFilter>
            options={statusOptions}
            value={statusFilter}
            onChange={(value) => setStatusFilter(value ?? "all")}
            inlineLabel={t("filters.status")}
            aria-label={t("filters.status")}
            className="w-[200px] max-md:w-full"
          />
        </div>
        <QueryBoundary
          query={{ data: data?.data, isLoading, isError, error, refetch }}
          loadingLabel={t("list.loading")}
          loading={<NotificationsSkeleton />}
          empty={
            filtered ? (
              <EmptyState
                icon={ListX}
                title={t("filters.emptyTitle")}
                description={t("filters.emptyDescription")}
                action={
                  <Button variant="secondary" leftIcon={ListX} onClick={clearFilters}>
                    {t("filters.clear")}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={BellOff}
                title={t("list.emptyTitle")}
                description={t("list.emptyDescription")}
                action={
                  <Button
                    variant="secondary"
                    leftIcon={Plus}
                    aria-haspopup="dialog"
                    onClick={() => setIsCreateOpen(true)}
                  >
                    {t("add")}
                  </Button>
                }
              />
            )
          }
          error={(queryError, retry) => (
            <ErrorState error={queryError} title={t("list.loadError")} onRetry={retry} />
          )}
        >
          {(rows, { isRefetching }) => (
            <DataTable
              rows={rows}
              columns={columns}
              getRowKey={(row) => row.id}
              label={t("list.label")}
              cardsLabel={t("list.cardsLabel")}
              density="tablet-tight"
              renderCard={renderCard}
              busy={isRefetching}
            />
          )}
        </QueryBoundary>
      </Card>

      <NotificationFormModal open={isCreateOpen} onClose={() => setIsCreateOpen(false)} />
    </div>
  );
};

export default memo(NotificationsPage);
