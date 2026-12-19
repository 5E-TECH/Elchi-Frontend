// dizayn-v2: superadmin-integrations-carrier2-detail, admin-integrations-carrier2-detail
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { CircleCheck, RefreshCw, Send } from "lucide-react";
import { useProviderShipments, type ProviderShipmentRow } from "../../../entities/integrations/shipments";
import { useRetryFailedShipments } from "../../../entities/integrations/dispatch";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Pagination,
  QueryBoundary,
  SkeletonTable,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { usePagination } from "../../../shared/lib/usePagination";

const PAGE_SIZE = 20;

/**
 * YUBORILMAGAN POSILKALAR («Xatolar» tabi, maket `*-integrations-carrier2-detail` → «Yuborilmadi» KPI): sababi bilan,
 * «Qayta yuborish» bittalab yoki hammasi birga — `POST /integrations/:id/shipments/retry` (yiqilgan jo'natish va bekor
 * so'rovlari qayta navbatga, urinishlar 0 dan). Ulanish o'chiq bo'lsa backend 409 beradi — xabar shu haqda.
 */
export const DispatchFailedShipments = ({ integrationId, isActive }: { integrationId: string; isActive: boolean }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const { page, setPage } = usePagination({ key: "integrations", defaultLimit: PAGE_SIZE });
  const list = useProviderShipments({ integrationId, filter: "failed", page, limit: PAGE_SIZE }, { silentError: true });
  const retry = useRetryFailedShipments(integrationId);
  const rows = list.data?.items ?? [];
  const total = list.data?.pagination.total ?? rows.length;

  const run = async (orderIds?: string[]) => {
    try {
      const result = await retry.mutateAsync(orderIds);
      const count = result.dispatch + result.cancel;
      if (count > 0) notify.success(t("carrier2.errors.retried", { count }));
      else notify.info(t("carrier2.errors.nothing"));
    } catch (error) {
      const conflict = axios.isAxiosError(error) && error.response?.status === 409;
      notify.error(t("carrier2.errors.retryFailed"), {
        description: conflict ? t("carrier2.errors.inactive") : getBackendErrorMessage(error),
      });
    }
  };

  const orderNo = (row: ProviderShipmentRow) => row.order?.order_number ?? row.order_id;
  const retryButton = (row: ProviderShipmentRow) => (
    <Button
      variant="secondary"
      size="sm"
      leftIcon={Send}
      disabled={!isActive}
      loading={retry.isPending && retry.variables?.[0] === String(row.order_id)}
      onClick={() => void run([String(row.order_id)])}
      className="max-md:min-h-11"
    >
      {t("carrier2.errors.retry")}
    </Button>
  );

  const columns: DataTableColumn<ProviderShipmentRow>[] = [
    {
      id: "order",
      header: t("colOrder"),
      className: "w-36",
      cell: (row) => (
        <Link to={`/orders/edit/${row.order_id}`} className="font-semibold text-text hover:text-action-fg hover:underline">
          #{orderNo(row)}
        </Link>
      ),
    },
    {
      id: "reason",
      header: t("carrier2.errors.colReason"),
      cell: (row) => (
        <span className="text-[13px] leading-[18px] text-danger-fg [overflow-wrap:anywhere]">{row.last_error || "—"}</span>
      ),
    },
    {
      id: "attempts",
      header: t("carrier2.errors.colAttempts"),
      className: "w-28",
      cell: (row) => formatNumberLocalized(row.send_attempts ?? 0, { language }),
    },
    {
      id: "at",
      header: t("carrier2.errors.colAt"),
      className: "w-44",
      cell: (row) => {
        const at = row.status_changed_at ?? row.createdAt;
        return at ? formatDateTimeLocalized(at, { language }) : "—";
      },
    },
    { id: "action", header: <span className="sr-only">{t("carrier2.errors.colAction")}</span>, className: "w-44", cell: retryButton },
  ];

  return (
    <Card
      padding="none"
      title={t("carrier2.errors.title")}
      description={t("carrier2.errors.sub")}
      actions={
        total > 0 ? (
          <Button
            leftIcon={RefreshCw}
            size="sm"
            disabled={!isActive}
            loading={retry.isPending && !retry.variables}
            onClick={() => void run()}
            className="max-md:min-h-11"
          >
            {t("carrier2.errors.retryAll", { count: total })}
          </Button>
        ) : undefined
      }
      divided
    >
      {!isActive ? (
        <div className="px-5 pt-4 max-md:px-4">
          <InlineAlert tone="warning">{t("carrier2.errors.inactive")}</InlineAlert>
        </div>
      ) : null}
      <QueryBoundary
        query={{ data: list.data ? rows : undefined, isLoading: list.isLoading, isError: list.isError, error: list.error, refetch: list.refetch }}
        loading={<SkeletonTable framed={false} rows={3} columns={[t("colOrder"), t("carrier2.errors.colReason")]} />}
        empty={
          <EmptyState icon={CircleCheck} title={t("carrier2.errors.emptyTitle")} description={t("carrier2.errors.emptyText")} />
        }
        error={(error, retryQuery) => <ErrorState error={error} title={t("console.shipmentsError")} onRetry={retryQuery} />}
      >
        {() => (
          <>
            <DataTable
              rows={rows}
              columns={columns}
              getRowKey={(row) => String(row.id)}
              label={t("carrier2.errors.title")}
              cardsLabel={t("carrier2.errors.title")}
              renderCard={(row) => (
                <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
                  <span className="text-sm font-semibold text-text">#{orderNo(row)}</span>
                  <span className="text-[13px] text-danger-fg [overflow-wrap:anywhere]">{row.last_error || "—"}</span>
                  {retryButton(row)}
                </div>
              )}
            />
            {total > PAGE_SIZE ? (
              <div className="border-t border-border px-5 py-3 max-md:px-4">
                <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
              </div>
            ) : null}
          </>
        )}
      </QueryBoundary>
    </Card>
  );
};

export default DispatchFailedShipments;
