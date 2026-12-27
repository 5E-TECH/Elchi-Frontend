// dizayn-v2: (maket yo'q) superadmin-neworders-market-orders, superadmin-neworders-cancelled-markets
import { useCallback, useMemo, useRef } from "react";
import { PackageCheck } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { OrderStatusBadge } from "../../../../entities/order";
import {
  RECEIVED_ORDERS_DEFAULT_LIMIT,
  RECEIVED_ORDERS_PAGE_LIMITS,
  useReceivedOrders,
  type ReceivedOrder,
} from "../../../../entities/orders/intakeReceived";
import { formatDateTimeLocalized } from "../../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { formatPhone } from "../../../../shared/lib/formatPhone";
import { formatOrderIdRef, orderNumberFromId } from "../../../../shared/lib/orderNumber";
import { scrollShellContentToTop, useLastPageFallback, usePagination } from "../../../../shared/lib/usePagination";
import {
  Button,
  DataTable,
  EmptyState,
  Pagination,
  QueryBoundary,
  Skeleton,
  type DataTableColumn,
} from "../../../../shared/ui/primitives";
import type { IntakeRange } from "../../model/useIntakeRange";
import { IntakeDateRange } from "../../ui/IntakeDateRange";

const STRONG = <strong className="font-semibold text-text" />;
const rowKey = (order: ReceivedOrder) => order.id;
const orderHref = (order: ReceivedOrder) => `/orders/edit/${order.id}`;

type Props = { marketId: string; intakeRange: IntakeRange };

/**
 * «QABUL QILINGAN» (rW9GHdyU) — marketdan tanlangan ish kunlarida (sukut — bugun) qabul qilingan buyurtmalar: qachon,
 * kim qabul qilgan va HOZIRGI holati. Sahifalash serverda, xulosa — butun davr bo'yicha. Qator → buyurtma tafsiloti.
 * Qabul (tugma, skan) `orders` keshini yangilaydi — yangi qabul qilingan buyurtma o'zi tepada paydo bo'ladi.
 */
export const ReceivedOrders = ({ marketId, intakeRange }: Props) => {
  const { t, i18n } = useTranslation("newOrders");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const navigate = useNavigate();
  const { page, limit, setPage, setLimit } = usePagination({
    key: "newOrders",
    defaultLimit: RECEIVED_ORDERS_DEFAULT_LIMIT,
    allowedLimits: RECEIVED_ORDERS_PAGE_LIMITS,
  });
  const query = useReceivedOrders(marketId, { ...intakeRange.params, page, limit });
  const { data, isPlaceholderData } = query;
  useLastPageFallback({ data: isPlaceholderData ? undefined : data, page, limit, setPage });

  const money = useCallback((value: number) => formatMoneyLocalized(value, { language }), [language]);
  const receiverName = useCallback(
    ({ received_by: receiver }: ReceivedOrder) =>
      receiver
        ? (receiver.name ?? t("marketOrders.received.byUnknown", { id: receiver.id }))
        : t("marketOrders.received.bySystem"),
    [t],
  );
  const receivedTime = useCallback(
    (order: ReceivedOrder) => formatDateTimeLocalized(order.received_at, { language }),
    [language],
  );

  const columns = useMemo<DataTableColumn<ReceivedOrder>[]>(
    () => [
      {
        id: "order",
        header: t("marketOrders.received.columns.order"),
        cell: (order) => (
          <Link
            to={orderHref(order)}
            className="whitespace-nowrap font-semibold text-text hover:text-action-fg hover:underline"
          >
            {formatOrderIdRef(order.id)}
          </Link>
        ),
      },
      {
        id: "customer",
        header: t("marketOrders.received.columns.customer"),
        cell: (order) => (
          <>
            <div className="font-semibold text-text">{order.customer_name ?? "—"}</div>
            <div className="whitespace-nowrap text-[13px] text-text-muted">
              {formatPhone(order.customer_phone) || "—"}
            </div>
          </>
        ),
      },
      {
        id: "location",
        header: t("marketOrders.received.columns.location"),
        hideBelow: "lg",
        cell: (order) => (
          <>
            <div>{order.district ?? "—"}</div>
            {order.region ? <div className="text-[13px] text-text-muted">{order.region}</div> : null}
          </>
        ),
      },
      {
        id: "received",
        header: t("marketOrders.received.columns.received"),
        cell: (order) => (
          <>
            <div className="whitespace-nowrap">{receivedTime(order)}</div>
            <div className="text-[13px] text-text-muted">{receiverName(order)}</div>
          </>
        ),
      },
      {
        id: "status",
        header: t("marketOrders.received.columns.status"),
        cell: (order) => <OrderStatusBadge status={order.status} />,
      },
      {
        id: "amount",
        header: t("marketOrders.received.columns.amount"),
        align: "end",
        cell: (order) => (
          <span className="whitespace-nowrap font-semibold text-text">{money(order.total_price)}</span>
        ),
      },
    ],
    [money, receivedTime, receiverName, t],
  );

  const renderCard = useCallback(
    (order: ReceivedOrder) => (
      <Link
        to={orderHref(order)}
        aria-label={t("marketOrders.received.openOrder", { id: orderNumberFromId(order.id) })}
        className="flex min-w-0 flex-col gap-1 px-4 py-3 text-sm text-text"
      >
        <span className="flex min-w-0 justify-between gap-2">
          <span className="min-w-0 font-semibold">{order.customer_name ?? "—"}</span>
          <span className="whitespace-nowrap font-semibold">{money(order.total_price)}</span>
        </span>
        <span className="text-[13px] text-text-muted">
          {formatOrderIdRef(order.id)}
          {order.district ? ` · ${order.district}` : null}
        </span>
        <span className="text-[13px] text-text-muted">
          {t("marketOrders.received.cardReceived", { time: receivedTime(order), name: receiverName(order) })}
        </span>
        <OrderStatusBadge status={order.status} className="self-start" />
      </Link>
    ),
    [money, receivedTime, receiverName, t],
  );

  // Sahifa / o'lcham almashganda ro'yxat boshiga (telefonda pastda qolib ketmasin).
  const listRef = useRef<HTMLDivElement>(null);
  const changePage = (next: number) => {
    setPage(next);
    scrollShellContentToTop(listRef.current);
  };
  const changeLimit = (next: number) => {
    setLimit(next);
    scrollShellContentToTop(listRef.current);
  };

  // Xulosa — tanlangan davr jami; sana almashib yangi javob kelguncha eski son yangi sana yonida turmaydi.
  const summary =
    query.isLoading || isPlaceholderData ? (
      <Skeleton width={220} height={14} />
    ) : data && data.total > 0 ? (
      <p className="text-[13px] leading-[18px] text-text-muted" data-testid="market-orders-received-summary">
        <span className="whitespace-nowrap">
          <Trans
            t={t}
            i18nKey="marketOrders.received.summaryOrders"
            count={data.totals.orders}
            values={{ value: formatNumberLocalized(data.totals.orders, { language }) }}
            components={{ strong: STRONG }}
          />
        </span>
        {" · "}
        <span className="whitespace-nowrap">
          <Trans
            t={t}
            i18nKey="marketOrders.received.summaryTotal"
            values={{ amount: money(data.totals.amount) }}
            components={{ strong: STRONG }}
          />
        </span>
      </p>
    ) : null;

  const empty = (
    <EmptyState
      icon={PackageCheck}
      title={t(intakeRange.isToday ? "marketOrders.received.emptyTodayTitle" : "marketOrders.received.emptyTitle")}
      description={t(
        intakeRange.isToday
          ? "marketOrders.received.emptyTodayDescription"
          : "marketOrders.received.emptyDescription",
      )}
      action={
        intakeRange.isToday ? undefined : (
          <Button variant="secondary" size="sm" onClick={intakeRange.reset}>
            {t("marketOrders.received.backToToday")}
          </Button>
        )
      }
    />
  );

  return (
    <>
      <div
        ref={listRef}
        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 max-md:px-4"
      >
        <IntakeDateRange intakeRange={intakeRange} />
        {summary}
      </div>
      <QueryBoundary
        query={query}
        isEmpty={(result) => result.total === 0}
        skeleton="table"
        loadingLabel={t("marketOrders.received.loading")}
        empty={empty}
        className="border-t border-border"
      >
        {(result, { isRefetching }) => (
          <>
            <DataTable
              rows={result.items}
              columns={columns}
              getRowKey={rowKey}
              label={t("marketOrders.received.tableLabel")}
              density="tablet-tight"
              onRowClick={(order) => navigate(orderHref(order))}
              renderCard={renderCard}
              busy={isRefetching || isPlaceholderData}
            />
            {result.total > RECEIVED_ORDERS_PAGE_LIMITS[0] ? (
              <div className="border-t border-border px-5 py-3 max-md:px-4">
                <Pagination
                  page={page}
                  pageSize={limit}
                  total={result.total}
                  onPageChange={changePage}
                  onPageSizeChange={changeLimit}
                  pageSizeOptions={RECEIVED_ORDERS_PAGE_LIMITS}
                  summary={(range) => t("marketOrders.received.pagination", range)}
                />
              </div>
            ) : null}
          </>
        )}
      </QueryBoundary>
    </>
  );
};
