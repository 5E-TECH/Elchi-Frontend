// dizayn-v2: superadmin-integrations-carrier1-log, admin-integrations-carrier1-log
import { useTranslation } from "react-i18next";
import { ScrollText } from "lucide-react";
import {
  useCarrierRequests,
  type CarrierActivity,
  type CarrierRequestLogItem,
  type CarrierRequestsParams,
} from "../../../entities/integrations/carriers";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import {
  Badge,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Pagination,
  SegmentedControl,
  SkeletonTable,
  type DataTableColumn,
  type Tone,
} from "../../../shared/ui/primitives";
import { Mono } from "../sites/siteUi";
import { useLastPageFallback, usePagination } from "../../../shared/lib/usePagination";
import { useUrlState } from "../../../shared/lib/urlState";

const RESETS_PAGE = ["page"] as const;

/**
 * «SO'ROVLAR» TABI (maket `*-carrier1-log`): kompaniya bizga yuborgan har so'rov — vaqt, amal, yo'l, javob kodi va
 * sabab (`GET admin/carriers/:id/requests`, oxirgi 7 kun, shaxsiy ma'lumotsiz). Filtr: Hammasi · Xatolar
 * (`only_errors`) · Natija (`kind=status`); sahifalash — 50 tadan.
 */
export type RequestsFilter = "all" | "errors" | "status";
const REQUEST_FILTERS: readonly RequestsFilter[] = ["all", "errors", "status"];

export const REQUESTS_PAGE_SIZE = 50;

export const requestsParams = (filter: RequestsFilter, page: number): CarrierRequestsParams => ({
  page,
  limit: REQUESTS_PAGE_SIZE,
  ...(filter === "errors" ? { only_errors: true } : {}),
  ...(filter === "status" ? { kind: "status" as const } : {}),
});

/** Javob kodi toni: 2xx/3xx — muvaffaqiyat, 499 (mijoz uzdi) — ogohlantirish, qolgan ≥ 400 — xato. */
export const statusTone = (code: number): Tone => (code === 499 ? "warning" : code >= 400 ? "danger" : "success");

export const CarrierRequests = ({ accountId, activity }: { accountId: string; activity: CarrierActivity | null }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const [filter, setFilter] = useUrlState<RequestsFilter>("filter", "all", { allowed: REQUEST_FILTERS, resets: RESETS_PAGE });
  const { page, setPage } = usePagination({ key: "integrations", defaultLimit: REQUESTS_PAGE_SIZE });
  const query = useCarrierRequests(accountId, requestsParams(filter, page));
  const errors7d = activity?.total.errors_7d ?? null;

  const kindLabel = (kind: string) => t(`carriers.kind.${kind}`, { defaultValue: kind });

  const columns: DataTableColumn<CarrierRequestLogItem>[] = [
    {
      id: "time",
      header: t("carriers.req.colTime"),
      className: "whitespace-nowrap",
      cell: (row) => formatDateTimeLocalized(row.createdAt, { language }),
    },
    { id: "kind", header: t("carriers.req.colKind"), cell: (row) => kindLabel(row.kind) },
    {
      id: "path",
      header: t("carriers.req.colPath"),
      cell: (row) => (
        <Mono>
          {row.method} {row.path}
        </Mono>
      ),
    },
    {
      id: "code",
      header: t("carriers.req.colCode"),
      cell: (row) => <Badge tone={statusTone(row.status_code)}>{row.status_code}</Badge>,
    },
    {
      id: "note",
      header: t("carriers.req.colNote"),
      cell: (row) => (
        <span className="flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">
          <span className={row.status_code >= 400 ? "text-text" : "text-text-muted"}>{row.message || "—"}</span>
          {row.error_code ? <span className="text-xs text-text-muted">{row.error_code}</span> : null}
        </span>
      ),
    },
    {
      id: "ms",
      header: t("carriers.req.colDuration"),
      align: "end",
      hideBelow: "lg",
      cell: (row) => t("carriers.req.ms", { value: num(row.duration_ms) }),
    },
  ];

  const renderCard = (row: CarrierRequestLogItem) => (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
      <span className="flex flex-wrap items-center gap-2">
        <Badge tone={statusTone(row.status_code)}>{row.status_code}</Badge>
        <span className="text-sm font-semibold text-text">{kindLabel(row.kind)}</span>
        <span className="text-xs text-text-muted">{formatDateTimeLocalized(row.createdAt, { language })}</span>
      </span>
      <Mono className="self-start">
        {row.method} {row.path}
      </Mono>
      {row.message ? <span className="text-[13px] text-text-muted [overflow-wrap:anywhere]">{row.message}</span> : null}
    </div>
  );

  const data = query.data;
  useLastPageFallback({ data: data && { items: data.items, total: data.meta.total }, page, limit: REQUESTS_PAGE_SIZE, setPage });

  return (
    <Card
      padding="none"
      aria-label={t("carriers.tab.requests")}
      footer={
        data && data.meta.total > REQUESTS_PAGE_SIZE ? (
          <Pagination
            page={page}
            pageSize={REQUESTS_PAGE_SIZE}
            total={data.meta.total}
            onPageChange={setPage}
          />
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-3 px-5 py-4 max-md:px-4">
        <SegmentedControl
          ariaLabel={t("carriers.req.filterAria")}
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: "all", label: t("carriers.req.all") },
            {
              value: "errors",
              label: errors7d ? t("carriers.req.errorsCount", { value: num(errors7d) }) : t("carriers.req.errors"),
            },
            { value: "status", label: t("carriers.req.status") },
          ]}
        />
        {data ? (
          <span className="text-[13px] text-text-muted">{t("carriers.req.summary", { value: num(data.meta.total) })}</span>
        ) : null}
      </div>
      {query.isPending ? (
        <SkeletonTable
          framed={false}
          rows={5}
          columns={[t("carriers.req.colTime"), t("carriers.req.colKind"), t("carriers.req.colPath"), t("carriers.req.colCode")]}
          className="border-t border-border"
        />
      ) : query.isError && !data ? (
        <ErrorState
          className="border-t border-border"
          error={query.error}
          title={t("carriers.req.loadError")}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : data && data.items.length ? (
        <DataTable
          rows={data.items}
          columns={columns}
          getRowKey={(row) => row.id}
          label={t("carriers.tab.requests")}
          cardsLabel={t("carriers.tab.requests")}
          density="tablet-tight"
          renderCard={renderCard}
          busy={query.isFetching}
          className="border-t border-border"
        />
      ) : (
        <EmptyState
          className="border-t border-border"
          icon={ScrollText}
          title={t(filter === "all" ? "carriers.req.emptyTitle" : "carriers.req.emptyFiltered")}
          description={t("carriers.req.emptyText")}
        />
      )}
    </Card>
  );
};
