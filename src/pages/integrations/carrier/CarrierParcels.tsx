// dizayn-v2: (maket yo'q) superadmin-integrations-deliver-detail
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Package } from "lucide-react";
import { OrderStatusBadge } from "../../../entities/order";
import {
  CARRIER_PARCEL_STATUSES,
  useCarrierParcels,
  type CarrierParcel,
  type CarrierParcelStatus,
  type CarrierParcelsSummary,
} from "../../../entities/integrations/carriers";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import {
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Pagination,
  SegmentedControl,
  Select,
  SkeletonTable,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";
import { useLastPageFallback, usePagination } from "../../../shared/lib/usePagination";
import { useUrlState } from "../../../shared/lib/urlState";

const RESETS_PAGE = ["page"] as const;

/**
 * 1-XIL YETKAZUVCHI → «POSILKALAR» TABI (maket `*-carrier1-detail` — tab soni bilan; tabning o'z maketi yo'q, eng
 * yaqini `*-integrations-deliver-detail` posilkalar jadvali): kompaniya kuryeri qo'lida HOZIR turgan posilkalar —
 * `GET admin/carriers/:id/parcels` (yo'lda, kutilmoqda, mijoz kutilmoqda va bekor qilingan, hali qaytarilmagan).
 *
 * Filtr — holat (sonlarsiz: backend filtrsiz `summary` beradi, holat bo'yicha sanoq yo'q); jadval — posilka, mijoz,
 * hudud, summa, holat, kuryerga berilgan payt; 20 tadan sahifa. Telefonda filtr — tanlash ro'yxati, qatorlar — karta.
 */

const PAGE_SIZE = 20;

type ParcelFilter = "all" | CarrierParcelStatus;
const FILTERS: readonly ParcelFilter[] = ["all", ...CARRIER_PARCEL_STATUSES];

/** Filtr yorlig'i — buyurtma holatlari lug'atidan (`status` nomlar fazosi). */
const STATUS_KEY: Record<CarrierParcelStatus, string> = {
  on_the_road: "order.on_the_road",
  waiting: "order.waiting",
  waiting_customer: "order.waiting_customer",
  cancelled: "order.cancelled",
};

export const CarrierParcels = ({ accountId, summary }: { accountId: string; summary: CarrierParcelsSummary | null }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const money = (value: number) => formatMoneyLocalized(value, { language });
  const isPhone = useIsPhone();
  const [filter, changeFilter] = useUrlState<ParcelFilter>("status", "all", { allowed: FILTERS, resets: RESETS_PAGE });
  const { page, setPage } = usePagination({ key: "integrations", defaultLimit: PAGE_SIZE });
  const query = useCarrierParcels(accountId, { page, limit: PAGE_SIZE, status: filter === "all" ? undefined : filter });
  const data = query.data;
  useLastPageFallback({ data, page, limit: PAGE_SIZE, setPage });
  const items = data?.items ?? [];
  const totals = data?.summary ?? summary;

  const filterLabel = (value: ParcelFilter) =>
    value === "all" ? t("carriers.parcels.filterAll") : t(STATUS_KEY[value], { ns: "status" });

  const label = (row: CarrierParcel) => `№${row.order_number ?? row.id}`;

  const orderCell = (row: CarrierParcel) => (
    <span className="flex min-w-0 flex-col gap-0.5">
      <Link
        to={`/orders/edit/${encodeURIComponent(row.id)}`}
        className="font-semibold text-text hover:text-action-fg hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
      >
        {label(row)}
      </Link>
      {row.market ? <span className="text-xs text-text-muted [overflow-wrap:anywhere]">{row.market.name}</span> : null}
    </span>
  );
  const customerCell = (row: CarrierParcel) =>
    row.customer?.name || row.customer?.phone_number ? (
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-semibold text-text">{row.customer?.name ?? "—"}</span>
        {row.customer?.phone_number ? (
          <span className="whitespace-nowrap text-xs text-text-muted">{formatPhone(row.customer.phone_number)}</span>
        ) : null}
      </span>
    ) : (
      <span className="text-text-muted">—</span>
    );
  const placeText = (row: CarrierParcel) => [row.region?.name, row.district?.name].filter(Boolean).join(" · ");
  const placeCell = (row: CarrierParcel) =>
    placeText(row) ? <span className="text-text [overflow-wrap:anywhere]">{placeText(row)}</span> : <span className="text-text-muted">—</span>;
  const priceCell = (row: CarrierParcel) => (
    <span className="flex flex-col items-end gap-0.5 max-md:items-start">
      <span className="whitespace-nowrap font-semibold text-text">{money(row.total_price)}</span>
      {row.cod_amount < row.total_price ? (
        <span className="whitespace-nowrap text-xs text-text-muted">{t("carriers.parcels.cod", { value: money(row.cod_amount) })}</span>
      ) : null}
    </span>
  );
  const handoverCell = (row: CarrierParcel) =>
    row.last_handover_at ? (
      <span className="whitespace-nowrap text-[13px] text-text">{formatDateTimeLocalized(row.last_handover_at, { language })}</span>
    ) : (
      <span className="text-text-muted">—</span>
    );

  const columns: DataTableColumn<CarrierParcel>[] = [
    { id: "order", header: t("carriers.parcels.col.order"), cell: orderCell },
    { id: "customer", header: t("carriers.parcels.col.customer"), cell: customerCell },
    { id: "place", header: t("carriers.parcels.col.place"), hideBelow: "lg", cell: placeCell },
    { id: "price", header: t("carriers.parcels.col.price"), align: "end", cell: priceCell },
    { id: "status", header: t("carriers.parcels.col.status"), cell: (row) => <OrderStatusBadge status={row.status} /> },
    { id: "handover", header: t("carriers.parcels.col.handover"), cell: handoverCell },
  ];

  const renderCard = (row: CarrierParcel) => (
    <div className="flex min-w-0 flex-col gap-1.5 px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        {orderCell(row)}
        <OrderStatusBadge status={row.status} />
      </div>
      {row.customer?.name ? (
        <span className="text-[13px] text-text">
          {row.customer.name}
          {row.customer.phone_number ? <span className="text-text-muted"> · {formatPhone(row.customer.phone_number)}</span> : null}
        </span>
      ) : null}
      {placeText(row) ? <span className="text-[13px] text-text-muted">{placeText(row)}</span> : null}
      <span className="flex flex-wrap items-center justify-between gap-2">
        {priceCell(row)}
        {row.last_handover_at ? (
          <span className="text-xs text-text-muted">
            {t("carriers.parcels.handoverAt", { at: formatDateTimeLocalized(row.last_handover_at, { language }) })}
          </span>
        ) : null}
      </span>
    </div>
  );

  return (
    <Card
      padding="none"
      aria-label={t("carriers.parcels.title")}
      footer={
        data && data.total > PAGE_SIZE ? (
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={data.total}
            onPageChange={setPage}
            summary={(range) => t("carriers.parcels.summary", range)}
          />
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 px-5 py-4 max-md:px-4">
        {isPhone ? (
          <Select
            aria-label={t("carriers.parcels.filterAria")}
            options={FILTERS.map((value) => ({ value, label: filterLabel(value) }))}
            value={filter}
            onChange={(value) => changeFilter(value ?? "all")}
          />
        ) : (
          <SegmentedControl
            ariaLabel={t("carriers.parcels.filterAria")}
            options={FILTERS.map((value) => ({ value, label: filterLabel(value) }))}
            value={filter}
            onValueChange={changeFilter}
            className="self-start"
          />
        )}
        {totals ? (
          <p className="text-[13px] leading-[18px] text-text-muted">
            {t("carriers.parcels.totals", { active: num(totals.active), amount: money(totals.active_amount) })}
            {totals.cancelled_held > 0 ? ` · ${t("carriers.parcels.cancelledHeld", { count: num(totals.cancelled_held) })}` : null}
          </p>
        ) : null}
      </div>
      {query.isPending ? (
        <SkeletonTable
          framed={false}
          rows={5}
          columns={[t("carriers.parcels.col.order"), t("carriers.parcels.col.customer"), t("carriers.parcels.col.price"), t("carriers.parcels.col.status")]}
          className="border-t border-border"
        />
      ) : query.isError && !data ? (
        <ErrorState
          className="border-t border-border"
          error={query.error}
          title={t("carriers.parcels.loadError")}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : items.length === 0 ? (
        <EmptyState
          className="border-t border-border"
          icon={Package}
          title={t(filter === "all" ? "carriers.parcels.emptyTitle" : "carriers.parcels.emptyFilterTitle")}
          description={t(filter === "all" ? "carriers.parcels.emptyText" : "carriers.parcels.emptyFilterText")}
        />
      ) : (
        <DataTable
          rows={items}
          columns={columns}
          getRowKey={(row) => row.id}
          label={t("carriers.parcels.title")}
          cardsLabel={t("carriers.parcels.title")}
          density="tablet-tight"
          busy={query.isFetching}
          renderCard={renderCard}
          className="border-t border-border"
        />
      )}
    </Card>
  );
};

export default CarrierParcels;
