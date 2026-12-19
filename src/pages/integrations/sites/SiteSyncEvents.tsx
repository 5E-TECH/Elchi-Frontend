// dizayn-v2: superadmin-integrations-site-sync, admin-integrations-site-sync
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RefreshCw, Send, Settings } from "lucide-react";
import { getIntegrationErrorMessage, type Integration } from "../../../entities/integrations";
import {
  syncEventKey,
  syncGroupOf,
  useRetrySiteSync,
  useRetrySyncMany,
  useSiteSyncEvents,
  type NeverSentBlockedReason,
  type SiteSyncGroup,
  type SyncEvent,
} from "../../../entities/integrations/siteSync";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { notify } from "../../../shared/lib/notify";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Pagination,
  SegmentedControl,
  Select,
  SkeletonTable,
  StatusBadge,
  useConfirm,
  type DataTableColumn,
  type Tone,
} from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";
import { InlineAlert } from "../ui";
import { NeverSentCard } from "./NeverSentCard";
import type { SiteSyncTabFilter } from "./siteLinks";
import { eventOf } from "./siteStatus";
import { EventBadge, Mono } from "./siteUi";
import { useLastPageFallback, usePagination } from "../../../shared/lib/usePagination";

/**
 * SAYT SAHIFASI → «Status yuborish» (maket `*-integrations-site-sync`, Beepost «Sync Monitor» bitta sayt uchun).
 *
 * Filtrlar (`?f=`) sonlari bilan: Barchasi · Yetdi · Yetmadi · Navbatda · Yuborilmagan eski. Jadval: buyurtma
 * (+ saytdagi ID), mijoz, hodisa, saytga ketgan qiymat, natija, urinish, sabab, «Qayta». Yetmaganlarni belgilab qayta
 * yuborish (`retry-many`) yoki hammasini (`retry`) — tasdiq oynasi bilan; bitta qator «Qayta» — darhol.
 *
 * «Yuborilmagan eski» (`?f=never_sent`, 2026-12-06): navbatda umuman yozuvi yo'q yakuniy buyurtmalar — qatorda saytga
 * nima ketishi va ketadimi (aks holda sababi), tanlov va «Qayta» yo'q. Son (`counts.never_sent`) bor va > 0 bo'lsa
 * ro'yxat ostida «Yuborilmagan eski buyurtmalar» kartasi (`NeverSentCard`) — navbatga qo'shish.
 */

const PAGE_SIZE = 20;

const RESULT_TONE: Record<SiteSyncGroup, Tone> = { delivered: "success", failed: "danger", queued: "warning" };

const FILTERS: readonly SiteSyncTabFilter[] = ["all", "delivered", "failed", "queued", "never_sent"];

const isNeverSent = (row: SyncEvent) => row.status === "never_sent";

export type SiteSyncEventsProps = {
  /** `is_active: false` — ulanish to'xtatilgan: eski buyurtmalarni navbatga qo'shib bo'lmaydi. */
  site: Pick<Integration, "id" | "name"> & { is_active?: boolean };
  filter: SiteSyncTabFilter;
  onFilter: (filter: SiteSyncTabFilter) => void;
  syncOn: boolean;
  onOpenSettings: () => void;
};

export const SiteSyncEvents = ({ site, filter, onFilter, syncOn, onOpenSettings }: SiteSyncEventsProps) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const confirm = useConfirm();
  const isPhone = useIsPhone();

  const { page, setPage } = usePagination({ key: "integrations", defaultLimit: PAGE_SIZE });
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const query = useSiteSyncEvents(
    site.id,
    { status: filter === "all" ? undefined : filter, page, limit: PAGE_SIZE },
    { silentError: true },
  );
  const retryMany = useRetrySyncMany();
  const retry = useRetrySiteSync();

  const data = query.data;
  useLastPageFallback({ data: data && { items: data.items, total: data.meta.total }, page, limit: PAGE_SIZE, setPage });
  const counts = data?.counts;
  const items = data?.items ?? [];
  const neverSentView = filter === "never_sent";
  const neverSentCount = counts?.never_sent ?? null;
  /** Ulanish to'silgan: javobdagi sabab (faqat `never_sent` filtrida keladi) yoki o'zimiz biladigan holat. */
  const blocked: NeverSentBlockedReason | null =
    data?.blocked_reason ?? (site.is_active === false ? "inactive" : !syncOn ? "disabled" : null);
  const isFailed = (row: SyncEvent) => syncGroupOf(row.status) === "failed";
  const selectedIds = items.filter((row) => isFailed(row) && selected.has(row.id)).map((row) => row.id);

  const changeFilter = (next: SiteSyncTabFilter) => {
    // Sahifa filtr bilan birga URL'dan tozalanadi (`SitePage` `setTab`).
    setSelected(new Set());
    onFilter(next);
  };
  const changePage = (next: number) => {
    setPage(next);
    setSelected(new Set());
  };

  const orderLabel = (row: SyncEvent) => {
    const number = row.order?.order_number ?? row.order_id;
    return number ? `№${number}` : "—";
  };

  const report = (requeued: number, skipped: number) => {
    notify.success(t("sites.syncTab.retried", { count: num(requeued) }), {
      description: skipped > 0 ? t("sites.syncTab.retriedSkipped", { count: num(skipped) }) : undefined,
    });
  };

  const retrySelected = async () => {
    if (!selectedIds.length) return;
    const ok = await confirm({
      title: t("sites.syncTab.retryConfirmTitle"),
      description: t("sites.syncTab.retryConfirmText", { count: num(selectedIds.length) }),
      confirmLabel: t("sites.syncTab.retryConfirm"),
      confirmIcon: RefreshCw,
    });
    if (!ok) return;
    try {
      const result = await retryMany.mutateAsync({ id: site.id, queueIds: selectedIds });
      report(result.requeued, result.skipped);
      setSelected(new Set());
    } catch (error) {
      notify.error(t("sites.syncTab.retryError"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  const retryAll = async () => {
    const failed = counts?.failed ?? 0;
    if (!failed) return;
    const ok = await confirm({
      title: t("sites.syncTab.retryConfirmTitle"),
      description: t("sites.syncTab.retryConfirmAll", { count: num(failed) }),
      confirmLabel: t("sites.syncTab.retryConfirm"),
      confirmIcon: RefreshCw,
    });
    if (!ok) return;
    try {
      await retry.mutateAsync({ id: site.id });
      report(failed, 0);
      setSelected(new Set());
    } catch (error) {
      notify.error(t("sites.syncTab.retryError"), { description: getIntegrationErrorMessage(error) || undefined });
    }
  };

  const retryOne = (row: SyncEvent) => {
    retry.mutate(
      { id: site.id, queueId: row.id },
      {
        onSuccess: () => notify.success(t("sites.syncTab.retriedOne")),
        onError: (error) =>
          notify.error(t("sites.syncTab.retryError"), { description: getIntegrationErrorMessage(error) || undefined }),
      },
    );
  };
  const retryingOne = (row: SyncEvent) => retry.isPending && retry.variables?.queueId === row.id;

  /* ─── Kataklar ─── */
  const orderCell = (row: SyncEvent) => (
    <span className="flex min-w-0 flex-col gap-0.5">
      {row.order_id ? (
        <Link
          to={`/orders/edit/${encodeURIComponent(row.order_id)}`}
          className="font-semibold text-text hover:text-action-fg hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
        >
          {orderLabel(row)}
        </Link>
      ) : (
        <span className="font-semibold text-text">{orderLabel(row)}</span>
      )}
      {row.external_order_id ? (
        <span className="whitespace-nowrap text-xs text-text-muted">{t("sites.syncTab.onSite", { id: row.external_order_id })}</span>
      ) : null}
    </span>
  );
  const customerCell = (row: SyncEvent) =>
    row.order?.customer_name || row.order?.customer_phone ? (
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-semibold text-text">{row.order?.customer_name ?? "—"}</span>
        {row.order?.customer_phone ? (
          <span className="whitespace-nowrap text-xs text-text-muted">{formatPhone(row.order.customer_phone)}</span>
        ) : null}
      </span>
    ) : (
      <span className="text-text-muted">—</span>
    );
  const eventCell = (row: SyncEvent) => {
    const event = eventOf(row.action);
    return event ? <EventBadge event={event} /> : <span className="text-text-muted">{row.action || "—"}</span>;
  };
  const resultCell = (row: SyncEvent) => {
    if (isNeverSent(row)) return <StatusBadge tone="neutral" label={t("sites.syncTab.result.never_sent")} />;
    const group = syncGroupOf(row.status);
    return group ? <StatusBadge tone={RESULT_TONE[group]} label={t(`sites.syncTab.result.${group}`)} /> : <span className="text-text-muted">{row.status}</span>;
  };
  const reasonCell = (row: SyncEvent) => {
    if (isNeverSent(row)) {
      return row.would_send === false && row.skip_reason ? (
        <span className="text-[13px] leading-[18px] text-warning-fg">{t(`sites.syncTab.skip.${row.skip_reason}`)}</span>
      ) : (
        <span className="text-[13px] text-text-muted">{t("sites.syncTab.wouldSend")}</span>
      );
    }
    const group = syncGroupOf(row.status);
    if (group === "failed") {
      return <span className="text-[13px] leading-[18px] text-danger-fg [overflow-wrap:anywhere]">{row.last_error ?? "—"}</span>;
    }
    if (group === "delivered" && row.synced_at) {
      return <span className="text-[13px] text-text-muted">{t("sites.syncTab.deliveredAt", { at: formatDateTimeLocalized(row.synced_at, { language }) })}</span>;
    }
    if (group === "queued" && row.next_retry_at) {
      return <span className="text-[13px] text-text-muted">{t("sites.syncTab.nextRetry", { at: formatDateTimeLocalized(row.next_retry_at, { language }) })}</span>;
    }
    return <span className="text-text-muted">—</span>;
  };
  const retryButton = (row: SyncEvent) =>
    isFailed(row) ? (
      <Button
        variant="secondary"
        size="sm"
        onClick={() => retryOne(row)}
        loading={retryingOne(row)}
        aria-label={t("sites.syncTab.retryOneAria", { order: orderLabel(row) })}
        className="max-md:min-h-11"
      >
        {t("sites.syncTab.retryOne")}
      </Button>
    ) : null;

  const attemptsText = (row: SyncEvent) => t("sites.syncTab.attempts", { n: num(row.attempts), m: num(row.max_attempts) });

  const columns: DataTableColumn<SyncEvent>[] = [
    { id: "order", header: t("sites.syncTab.col.order"), cell: orderCell },
    { id: "customer", header: t("sites.syncTab.col.customer"), cell: customerCell },
    { id: "event", header: t("sites.syncTab.col.status"), cell: eventCell },
    { id: "sent", header: t("sites.syncTab.col.sent"), cell: (row) => (row.external_status ? <Mono>{row.external_status}</Mono> : <span className="text-text-muted">—</span>) },
    { id: "result", header: t("sites.syncTab.col.result"), cell: resultCell },
    {
      id: "attempts",
      header: t("sites.syncTab.col.attempts"),
      hideBelow: "lg",
      align: "end",
      cell: (row) => (isNeverSent(row) ? <span className="text-text-muted">—</span> : attemptsText(row)),
    },
    { id: "reason", header: t("sites.syncTab.col.reason"), className: "min-w-[180px]", cell: reasonCell },
    { id: "action", header: <span className="sr-only">{t("sites.syncTab.col.action")}</span>, className: "w-24", cell: retryButton },
  ];

  const renderCard = (row: SyncEvent) => (
    // Chap 48 px — jadvalning tanlash katagi (har qatorda; qayta yuborib bo'lmaydiganida o'chiq). «Yuborilmagan eski»da
    // tanlov yo'q.
    <div className={cx("flex min-w-0 flex-col gap-1.5 py-3 pr-4", neverSentView ? "pl-4" : "pl-12")}>
      <div className="flex items-start justify-between gap-2">
        {orderCell(row)}
        {retryButton(row)}
      </div>
      {row.order?.customer_name ? (
        <span className="text-[13px] text-text">
          {row.order.customer_name}
          {row.order.customer_phone ? <span className="text-text-muted"> · {formatPhone(row.order.customer_phone)}</span> : null}
        </span>
      ) : null}
      <span className="flex flex-wrap items-center gap-1.5">
        {eventCell(row)}
        {resultCell(row)}
        {row.external_status ? <Mono>{row.external_status}</Mono> : null}
        {isNeverSent(row) ? null : <span className="text-xs text-text-muted">{attemptsText(row)}</span>}
      </span>
      {reasonCell(row)}
    </div>
  );

  const countOf = (value: SiteSyncTabFilter): number | null =>
    counts ? (value === "all" ? counts.all : counts[value]) : null;
  const filterLabel = (value: SiteSyncTabFilter) => {
    const count = countOf(value);
    return count === null ? t(`sites.syncTab.filter.${value}`) : `${t(`sites.syncTab.filter.${value}`)} · ${num(count)}`;
  };

  const emptyKey =
    filter === "all"
      ? "emptyAll"
      : filter === "failed"
        ? "emptyFailed"
        : filter === "delivered"
          ? "emptyDelivered"
          : filter === "never_sent"
            ? "emptyNeverSent"
            : "emptyQueued";
  const failedTotal = counts?.failed ?? 0;
  const busyRetry = retryMany.isPending || (retry.isPending && !retry.variables?.queueId);

  return (
    <div className="flex flex-col gap-4">
      {!syncOn ? (
        <InlineAlert
          tone="neutral"
          action={
            <Button variant="secondary" size="sm" leftIcon={Settings} onClick={onOpenSettings} className="max-md:min-h-11">
              {t("sites.syncTab.openSettings")}
            </Button>
          }
        >
          {t("sites.syncTab.syncOffAlert")}
        </InlineAlert>
      ) : null}
      <Card
        padding="none"
        aria-label={t("sites.syncTab.listAria")}
        footer={
          data && data.meta.total > PAGE_SIZE ? (
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={data.meta.total}
              onPageChange={changePage}
              summary={(range) => t("sites.syncTab.summary", range)}
            />
          ) : undefined
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 max-md:px-4">
          {/* Telefonda 4 ta variant sonlari bilan sig'maydi — tanlash ro'yxati (`/ops` tablari naqshi). */}
          {isPhone ? (
            <div className="w-full">
              <Select
                aria-label={t("sites.syncTab.filterAria")}
                options={FILTERS.map((value) => ({ value, label: filterLabel(value) }))}
                value={filter}
                onChange={(value) => changeFilter(value ?? "all")}
              />
            </div>
          ) : (
            <SegmentedControl
              ariaLabel={t("sites.syncTab.filterAria")}
              options={FILTERS.map((value) => {
                const count = countOf(value);
                return {
                  value,
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      {t(`sites.syncTab.filter.${value}`)}
                      {count !== null ? (
                        <span className={cx("tabular-nums", value === "failed" && count > 0 ? "text-danger-fg" : "text-text-muted")}>
                          {num(count)}
                        </span>
                      ) : null}
                    </span>
                  ),
                };
              })}
              value={filter}
              onValueChange={changeFilter}
            />
          )}
          <div className="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={RefreshCw}
              disabled={!selectedIds.length || busyRetry}
              loading={retryMany.isPending}
              onClick={() => void retrySelected()}
              className="max-md:min-h-11"
            >
              {t("sites.syncTab.retrySelected", { count: num(selectedIds.length) })}
            </Button>
            <Button
              size="sm"
              leftIcon={Send}
              disabled={!failedTotal || busyRetry}
              loading={retry.isPending && !retry.variables?.queueId}
              onClick={() => void retryAll()}
              className="max-md:min-h-11"
            >
              {t("sites.syncTab.retryAll")}
            </Button>
          </div>
        </div>
        {query.isPending ? (
          <SkeletonTable
            framed={false}
            rows={5}
            columns={[t("sites.syncTab.col.order"), t("sites.syncTab.col.customer"), t("sites.syncTab.col.status"), t("sites.syncTab.col.reason")]}
            className="border-t border-border"
          />
        ) : query.isError ? (
          <ErrorState
            className="border-t border-border"
            error={query.error}
            title={t("sites.syncTab.loadError")}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        ) : items.length === 0 ? (
          <EmptyState
            className="border-t border-border"
            icon={Send}
            title={t(`sites.syncTab.${emptyKey}`)}
            description={t(`sites.syncTab.${emptyKey}Text`)}
          />
        ) : (
          <DataTable
            rows={items}
            columns={columns}
            getRowKey={syncEventKey}
            label={t("sites.syncTab.listAria")}
            cardsLabel={t("sites.syncTab.listAria")}
            density="tablet-tight"
            busy={query.isFetching}
            className="border-t border-border"
            renderCard={renderCard}
            selection={neverSentView ? undefined : {
              isSelected: (row) => selected.has(row.id),
              isSelectable: isFailed,
              onToggle: (row, checked) =>
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (checked) next.add(row.id);
                  else next.delete(row.id);
                  return next;
                }),
              onToggleAll: (checked) =>
                setSelected(checked ? new Set(items.filter(isFailed).map((row) => row.id)) : new Set()),
              headerLabel: t("sites.syncTab.selectAll"),
              rowLabel: (row) => t("sites.syncTab.selectRow", { order: orderLabel(row) }),
              disabledRowLabel: (row) => t("sites.syncTab.notSelectable", { order: orderLabel(row) }),
            }}
          />
        )}
      </Card>
      {neverSentCount !== null && neverSentCount > 0 ? (
        <NeverSentCard
          siteId={site.id}
          siteName={site.name}
          count={neverSentCount}
          blocked={blocked}
          onShowList={neverSentView ? undefined : () => changeFilter("never_sent")}
        />
      ) : null}
    </div>
  );
};

export default SiteSyncEvents;
