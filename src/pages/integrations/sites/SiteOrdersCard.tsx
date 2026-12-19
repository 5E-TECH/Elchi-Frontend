// dizayn-v2: superadmin-integrations-site-detail, admin-integrations-site-detail
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, ChevronRight, CircleCheck, CircleX, Clock } from "lucide-react";
import { OrderStatusBadge } from "../../../entities/order";
import { syncGroupOf, useSiteOrders, type SiteOrder } from "../../../entities/integrations/siteSync";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Pagination,
  SkeletonTable,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { CardHeading } from "./siteUi";
import { usePagination } from "../../../shared/lib/usePagination";
import { useUrlFlag } from "../../../shared/lib/urlState";

const RESETS_PAGE = ["page"] as const;

/**
 * «OXIRGI OLINGAN BUYURTMALAR» (maket `*-integrations-site-detail`) — `GET integrations/:id/orders` (eng yangisi
 * birinchi). Ustunlar: Buyurtma (+ saytdagi raqami) · Mijoz · Summa · Bizdagi status · Saytga (oxirgi status hodisasi:
 * yetdi — qiymat va vaqt, yetmadi — urinishlar, navbatda; hali yuborilmagan — «—»).
 *
 * Sukut — oxirgi 5 ta; «Hammasi» shu kartada sahifalab ko'rsatadi (20 tadan). Sanoqlar («Bugun olingan / Jami
 * olingan») — KPI'da, `imported_orders` dan.
 */

const PREVIEW = 5;
const PAGE_SIZE = 20;

export const SiteOrdersCard = ({ siteId }: { siteId: string | number }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const [expanded, setExpanded] = useUrlFlag("orders", { resets: RESETS_PAGE });
  const { page, setPage } = usePagination({ key: "integrations", defaultLimit: PAGE_SIZE });
  const limit = expanded ? PAGE_SIZE : PREVIEW;
  const query = useSiteOrders(siteId, { page: expanded ? page : 1, limit }, { silentError: true });
  const data = query.data;
  const items = data?.items ?? [];
  const total = data?.meta.total ?? 0;

  const orderLabel = (row: SiteOrder) => `№${row.order_number ?? row.order_id}`;

  const orderCell = (row: SiteOrder) => (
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

  const customerCell = (row: SiteOrder) =>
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

  const priceCell = (row: SiteOrder) =>
    row.total_price === null ? (
      <span className="text-text-muted">—</span>
    ) : (
      <span className="whitespace-nowrap font-semibold text-text">{formatMoneyLocalized(row.total_price, { language })}</span>
    );

  /** Saytga: yetdi — yashil «completed · 14:40», yetmadi — qizil «yetmadi · 4 / 4», navbatda — kulrang. */
  const siteCell = (row: SiteOrder) => {
    const sync = row.sync;
    const group = sync ? syncGroupOf(sync.status) : null;
    if (!sync || !group) return <span className="text-text-muted">—</span>;
    const value = sync.external_status ?? sync.action;
    if (group === "delivered") {
      return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold text-success-fg">
          <CircleCheck size={16} aria-hidden="true" className="flex-none" />
          {sync.synced_at ? `${value} · ${formatDateTimeLocalized(sync.synced_at, { language })}` : value}
        </span>
      );
    }
    if (group === "failed") {
      return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold text-danger-fg">
          <CircleX size={16} aria-hidden="true" className="flex-none" />
          {t("sites.orders.failed", { n: num(sync.attempts), m: num(sync.max_attempts) })}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-text-muted">
        <Clock size={16} aria-hidden="true" className="flex-none" />
        {t("sites.orders.queued", { value })}
      </span>
    );
  };

  const columns: DataTableColumn<SiteOrder>[] = [
    { id: "order", header: t("sites.orders.col.order"), cell: orderCell },
    { id: "customer", header: t("sites.orders.col.customer"), cell: customerCell },
    { id: "price", header: t("sites.orders.col.price"), align: "end", cell: priceCell },
    { id: "status", header: t("sites.orders.col.status"), cell: (row) => (row.status ? <OrderStatusBadge status={row.status} /> : "—") },
    { id: "site", header: t("sites.orders.col.site"), cell: siteCell },
  ];

  const renderCard = (row: SiteOrder) => (
    <div className="flex min-w-0 flex-col gap-1.5 px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        {orderCell(row)}
        {priceCell(row)}
      </div>
      {row.order?.customer_name ? (
        <span className="text-[13px] text-text">
          {row.order.customer_name}
          {row.order.customer_phone ? <span className="text-text-muted"> · {formatPhone(row.order.customer_phone)}</span> : null}
        </span>
      ) : null}
      <span className="flex flex-wrap items-center gap-2">
        {row.status ? <OrderStatusBadge status={row.status} /> : null}
        {siteCell(row)}
      </span>
    </div>
  );

  const showAll = !expanded && total > PREVIEW;

  return (
    <Card
      padding="none"
      title={<CardHeading icon={Box}>{t("sites.orders.title")}</CardHeading>}
      actions={
        showAll ? (
          <Button
            variant="ghost"
            size="sm"
            rightIcon={ChevronRight}
            onClick={() => setExpanded(true)}
            className="max-md:min-h-11"
          >
            {t("sites.orders.all")}
          </Button>
        ) : undefined
      }
      divided
      footer={
        expanded && total > PAGE_SIZE ? (
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={setPage}
            summary={(range) => t("sites.orders.summary", range)}
            disabled={query.isFetching}
          />
        ) : undefined
      }
      className="overflow-hidden"
    >
      {query.isPending ? (
        <SkeletonTable
          framed={false}
          rows={3}
          columns={[t("sites.orders.col.order"), t("sites.orders.col.customer"), t("sites.orders.col.price"), t("sites.orders.col.site")]}
        />
      ) : query.isError && !data ? (
        <ErrorState
          error={query.error}
          title={t("sites.orders.loadError")}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : items.length === 0 ? (
        <EmptyState icon={Box} title={t("sites.orders.emptyTitle")} description={t("sites.orders.emptyText")} />
      ) : (
        <DataTable
          rows={items}
          columns={columns}
          getRowKey={(row) => row.order_id}
          label={t("sites.orders.title")}
          cardsLabel={t("sites.orders.title")}
          density="tablet-tight"
          busy={query.isFetching}
          renderCard={renderCard}
        />
      )}
    </Card>
  );
};

export default SiteOrdersCard;
