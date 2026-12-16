// dizayn-v2: (maket yo'q) superadmin-warehouse-detail
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { History, Info, SearchX, Tag } from "lucide-react";
import { Trans } from "react-i18next";
import { Link } from "react-router-dom";
import {
  useWarehouseMovements,
  useWarehouseStock,
  type MovementType,
  type WarehouseMovement,
} from "../../../../entities/warehouse";
import {
  Button,
  DataTable,
  DateRange,
  EmptyState,
  ErrorState,
  Field,
  Pagination,
  QueryBoundary,
  Select,
  SkeletonTable,
  StatusBadge,
  TextInput,
  type DataTableColumn,
  type SelectOption,
  type Tone,
} from "../../../../shared/ui/primitives";
import { cx } from "../../../../shared/lib/cx";
import { PANEL_FOOT } from "../../model/classes";
import { HistorySummary } from "./HistorySummary";
import { MOVEMENT_ICON, useWarehouseText } from "../../model/useWarehouseText";
import { useDebouncedValue } from "../model/useDebouncedValue";
import {
  EMPTY_HISTORY_FILTERS,
  HISTORY_KINDS,
  hasHistoryFilters,
  historyRequestParams,
  normalizeOrderQuery,
  type HistoryFilters,
  type HistoryKind,
} from "../model/historyFilters";

const PAGE_SIZES = [20, 50, 100] as const;
const ORDER_DEBOUNCE_MS = 500;

/** Tur belgisi toni: kirim va qaytish — qoldiq oshdi; chiqim — info; band — neytral. */
const KIND_TONE: Record<MovementType, Tone> = {
  IN: "success",
  RETURN: "warning",
  OUT: "info",
  ADJUST: "neutral",
  RESERVE: "neutral",
  RELEASE: "neutral",
  MOVE_IN: "neutral",
  MOVE_OUT: "neutral",
};

/** Qoldiqqa ta'sir qilmaydigan (band) yozuvlar — miqdor ishorasiz va kulrang. */
const RESERVATION_TYPES: ReadonlySet<MovementType> = new Set(["RESERVE", "RELEASE"]);

const orderHref = (orderId: string) => `/orders/edit/${encodeURIComponent(orderId)}`;
const ORDER_LINK = "font-semibold text-action-fg underline-offset-2 hover:underline";

export type HistoryPanelProps = {
  warehouseId: string;
  filters: HistoryFilters;
  onFiltersChange: (next: HistoryFilters) => void;
};

/**
 * «TARIX» TABI (ega 2026-12-16; avvalgi «Harakatlar» jurnali). FE-2: tepada davr jami (`HistorySummary`, BE #935
 * `summary`), qatorda backend sabab kodi (qisman sotuv qoldig'i, ombordan o'chirish). Maket yo'q — eng yaqini `superadmin-warehouse-detail`
 * «Oxirgi harakatlar». Bir ko'rishda: har qator — sana · harakat (Kirim / Chiqim — buyurtma #N / Qaytdi — bekor buyurtma
 * #N / Inventarizatsiya; buyurtma raqami bosiladi) · mahsulot va market · ±miqdor (rangli) · keyingi qoldiq · kim qildi.
 * Filtrlar: sana, tur, mahsulot, buyurtma (URL'da). Band yozuvlari (qoldiqni o'zgartirmaydi) sukut bo'yicha yashirin —
 * «Turi: Band harakatlari» bilan ochiladi.
 */
/**
 * Ombor e2e B12 (2026-12-16): o'chirish yozuvining BE izohi «Ombordan o'chirildi: <sabab>» — sarlavha bilan bir xil
 * boshlanadi. Qatorda faqat sabab qoladi («Ombordan o'chirildi: 2 → 0 · Yaroqsiz»), takror «Ombordan o'chirildi» yo'q.
 */
const removeReasonOf = (note: string | null | undefined) =>
  (note ?? "").replace(/^\s*Ombordan o['ʻ’]chirildi\s*:?\s*/iu, "").trim() || null;

export const HistoryPanel = ({ warehouseId, filters, onFiltersChange }: HistoryPanelProps) => {
  const text = useWarehouseText();
  const { t } = text;
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(PAGE_SIZES[0]);
  const filtersKey = JSON.stringify(filters);
  const [pageFor, setPageFor] = useState(filtersKey);
  if (pageFor !== filtersKey) {
    // Filtr o'zgardi — birinchi sahifa.
    setPageFor(filtersKey);
    setPage(1);
  }
  const query = useWarehouseMovements(warehouseId, historyRequestParams(filters, page, limit));
  const { data, isFetching, isPlaceholderData } = query;

  const apply = (patch: Partial<HistoryFilters>) => onFiltersChange({ ...filters, ...patch });

  // Buyurtma raqami — har harfga emas: Enter yoki yozish to'xtagach (StockPanel qidiruvidagi kabi taymer).
  const [orderText, setOrderText] = useState(filters.order);
  const [orderFor, setOrderFor] = useState(filters.order);
  if (orderFor !== filters.order) {
    setOrderFor(filters.order);
    setOrderText(filters.order);
  }
  const orderTimer = useRef<number | undefined>(undefined);
  const commitOrder = (value: string) => {
    window.clearTimeout(orderTimer.current);
    const next = normalizeOrderQuery(value);
    if (next !== filters.order) apply({ order: next });
  };
  // Taymer ENG SO'NGGI `commitOrder` ni chaqiradi — 500 ms ichida tanlangan boshqa filtr yo'qolmasin.
  const commitOrderRef = useRef(commitOrder);
  useEffect(() => {
    commitOrderRef.current = commitOrder;
  });
  useEffect(() => () => window.clearTimeout(orderTimer.current), []);

  // Mahsulot tanlovi — shu ombor qoldig'idan qidiruv (nom, ELC-P, shtrix kod).
  const [productSearch, setProductSearch] = useState("");
  const debouncedProductSearch = useDebouncedValue(productSearch, 300);
  const [productOpen, setProductOpen] = useState(false);
  const productsQuery = useWarehouseStock(productOpen || debouncedProductSearch ? warehouseId : undefined, {
    search: debouncedProductSearch || undefined,
    limit: 20,
  });
  const productOptions = useMemo<SelectOption[]>(() => {
    const seen = new Set<string>();
    const options: SelectOption[] = [];
    for (const row of productsQuery.data?.items ?? []) {
      if (seen.has(row.product.id)) continue;
      seen.add(row.product.id);
      options.push({
        value: row.product.id,
        label: row.product.name,
        icon: Tag,
        description: [row.market.name, row.product.code.value].filter(Boolean).join(" · ") || undefined,
      });
    }
    if (filters.productId && !seen.has(filters.productId)) {
      options.unshift({ value: filters.productId, label: filters.productName || `#${filters.productId}`, icon: Tag });
    }
    return options;
  }, [filters.productId, filters.productName, productsQuery.data]);

  const kindOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: t("history.kind.all"), description: t("history.kind.allHint") },
      ...HISTORY_KINDS.map((kind) => ({
        value: kind,
        label: t(`history.kind.${kind}`),
        ...(kind === "reserve" ? { description: t("history.kind.reserveHint") } : {}),
      })),
    ],
    [t],
  );

  const kindLabel = (movement: WarehouseMovement) => {
    if (movement.reason?.code === "remove") return t("history.type.remove");
    if (movement.type === "ADJUST") return t(movement.refType === "inventory" ? "history.type.inventory" : "history.type.ADJUST");
    return t(`history.type.${movement.type}`);
  };

  const orderLink = (orderId: string) => (
    <Link to={orderHref(orderId)} className={ORDER_LINK} />
  );

  /** «Buyurtma #10241 ga chiqdi», «Bekor buyurtma #10236 dan qaytdi», «Sanoq: 8 → 6 · Oylik»… */
  const reason = (movement: WarehouseMovement): ReactNode => {
    const note = movement.note ? <span className="text-text-muted"> · {movement.note}</span> : null;
    const counts = { before: text.number(movement.onHandAfter - movement.qty), after: text.number(movement.onHandAfter) };
    // BE #935 sabab kodi: qisman sotuv qoldig'i (bola + ota havolasi), ombordan o'chirish; FE bilmaydigan kod — tayyor yorliq.
    if (movement.reason?.code === "partial_return" && movement.orderId) {
      return (
        <Trans
          t={t}
          i18nKey={movement.parentOrderId ? "history.reason.partialReturn" : "history.reason.partialReturnNoParent"}
          values={{ order: movement.orderId, parent: movement.parentOrderId }}
          components={{
            order: orderLink(movement.orderId),
            parent: movement.parentOrderId ? orderLink(movement.parentOrderId) : <span />,
          }}
        />
      );
    }
    if (movement.reason?.code === "remove") {
      const removeNote = removeReasonOf(movement.note);
      return (
        <>
          {t("history.reason.remove", counts)}
          {removeNote ? <span className="text-text-muted"> · {removeNote}</span> : null}
        </>
      );
    }
    if (movement.reason && !movement.reason.code && movement.reason.label) {
      return (
        <>
          {movement.reason.label}
          {note}
        </>
      );
    }
    switch (movement.type) {
      case "OUT":
      case "RETURN":
      case "RESERVE":
      case "RELEASE":
        if (!movement.orderId) return t(`history.reasonNoOrder.${movement.type}`);
        return (
          <Trans
            t={t}
            i18nKey={`history.reason.${movement.type}`}
            values={{ order: movement.orderId }}
            components={{ order: orderLink(movement.orderId) }}
          />
        );
      case "ADJUST":
        return (
          <>
            {t("history.reason.ADJUST", counts)}
            {note}
          </>
        );
      case "IN":
        return movement.note ?? t("history.reasonNoOrder.IN");
      default:
        return (
          <>
            {t(`movement.title.${movement.type}`)}
            {note}
          </>
        );
    }
  };

  const amount = (movement: WarehouseMovement) => {
    const value = text.movementAmount(movement).text;
    const tone = RESERVATION_TYPES.has(movement.type) || movement.qty === 0 ? "text-text-muted" : movement.qty > 0 ? "text-success-fg" : "text-danger-fg";
    return <span className={cx("whitespace-nowrap font-semibold tabular-nums", tone)}>{value}</span>;
  };

  const badge = (movement: WarehouseMovement) => (
    <StatusBadge tone={KIND_TONE[movement.type]} icon={MOVEMENT_ICON[movement.type]} label={kindLabel(movement)} />
  );

  const product = (movement: WarehouseMovement) => (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="font-semibold text-text">{movement.product.name}</span>
      {movement.market.name ? <span className="text-[13px] text-text-muted">{movement.market.name}</span> : null}
    </span>
  );

  // Ombor e2e 2026-12-16: 1024 px da jadval ~46 px yonga siljirdi («Kim» yarim yashirin). Sana («15.12.2026, 15:05»)
  // va «Keyingi qoldiq» sarlavhasi `xl` dan tor ekranda ikki qatorga tushadi; `xl` (1280 px) dan boshlab bir qatorda.
  const columns: DataTableColumn<WarehouseMovement>[] = [
    {
      id: "date",
      header: t("history.columns.date"),
      cell: (movement) => <span className="text-text-muted xl:whitespace-nowrap">{text.dateTime(movement.createdAt)}</span>,
    },
    {
      id: "action",
      header: t("history.columns.action"),
      cell: (movement) => (
        <span className="flex min-w-0 flex-col items-start gap-1">
          {badge(movement)}
          <span className="text-[13px] text-text">{reason(movement)}</span>
        </span>
      ),
    },
    { id: "product", header: t("history.columns.product"), cell: product },
    { id: "qty", header: t("history.columns.qty"), align: "end", cell: amount },
    {
      id: "after",
      // `th` — `whitespace-nowrap`; ichki span tor ekranda ikki so'zli sarlavhaga o'ralishga ruxsat beradi.
      header: <span className="whitespace-normal xl:whitespace-nowrap">{t("history.columns.after")}</span>,
      align: "end",
      cell: (movement) => <span className="whitespace-nowrap tabular-nums text-text">{text.pcs(movement.onHandAfter)}</span>,
    },
    {
      id: "actor",
      header: t("history.columns.actor"),
      hideBelow: "lg",
      cell: (movement) => <span className="text-[13px] text-text-muted">{text.actorText(movement.actor) ?? "—"}</span>,
    },
  ];

  const renderCard = (movement: WarehouseMovement) => (
    <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
      <div className="flex min-w-0 items-start justify-between gap-3">
        {badge(movement)}
        {amount(movement)}
      </div>
      <span className="text-[13px] text-text">{reason(movement)}</span>
      {product(movement)}
      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-text-muted">
        <span>{[text.dateTime(movement.createdAt), text.actorText(movement.actor)].filter(Boolean).join(" · ")}</span>
        <span className="text-text">{t("history.afterShort", { value: text.pcs(movement.onHandAfter) })}</span>
      </span>
    </div>
  );

  const filtersActive = hasHistoryFilters(filters);
  const total = data?.total ?? 0;
  // Davr jami — band yozuvlari tanlanganda ma'nosiz (hammasi 0), bo'sh ro'yxatda ham chizilmaydi.
  const summary = data?.summary && filters.kind !== "reserve" && total > 0 ? data.summary : null;
  return (
    <>
      <div role="group" aria-label={t("history.filtersLabel")} className="flex flex-col gap-3 px-5 py-4 max-md:px-4">
        <div className="flex flex-wrap items-center gap-3">
          <Field label={t("history.date")} hideLabel labelAs="span" className="min-w-0 flex-[1_1_260px] max-md:basis-full">
            <DateRange
              value={{ from: filters.from, to: filters.to }}
              onChange={({ from, to }) => apply({ from, to })}
              inlineLabel={t("history.date")}
              placeholder={t("history.datePlaceholder")}
              clearable
              aria-label={t("history.date")}
            />
          </Field>
          <Field label={t("history.kindFilter")} hideLabel labelAs="span" className="min-w-0 flex-[1_1_220px] max-md:basis-full">
            <Select
              options={kindOptions}
              value={filters.kind || null}
              onChange={(next) => apply({ kind: (next ?? "") as HistoryKind | "" })}
              placeholder={t("history.kind.all")}
              inlineLabel={t("history.kindFilter")}
            />
          </Field>
          <Field label={t("history.product")} hideLabel labelAs="span" className="min-w-0 flex-[2_1_260px] max-md:basis-full">
            <Select
              options={productOptions}
              value={filters.productId || null}
              onChange={(next, option) => apply({ productId: next ?? "", productName: next ? (option?.label ?? "") : "" })}
              searchable
              filter={false}
              onSearchChange={setProductSearch}
              onOpenChange={setProductOpen}
              clearable
              icon={Tag}
              inlineLabel={t("history.product")}
              placeholder={t("history.productPlaceholder")}
              loading={productsQuery.isFetching}
              noOptionsText={t("history.productEmpty")}
            />
          </Field>
          <TextInput
            mode="search"
            inputMode="numeric"
            value={orderText}
            onValueChange={(value) => {
              setOrderText(value);
              window.clearTimeout(orderTimer.current);
              orderTimer.current = window.setTimeout(() => commitOrderRef.current(value), ORDER_DEBOUNCE_MS);
            }}
            onSearch={commitOrder}
            onClear={() => commitOrder("")}
            placeholder={t("history.orderPlaceholder")}
            aria-label={t("history.order")}
            className="min-w-0 flex-[1_1_180px] max-md:basis-full"
          />
          {filtersActive ? (
            <Button variant="ghost" size="sm" onClick={() => onFiltersChange(EMPTY_HISTORY_FILTERS)}>
              {t("list.clearFilters")}
            </Button>
          ) : null}
        </div>
        {filters.kind === "" ? (
          <p className="m-0 inline-flex items-start gap-1.5 text-[13px] text-text-muted">
            <Info size={16} aria-hidden="true" className="mt-px shrink-0" />
            {t("history.reservationsHidden")}
          </p>
        ) : null}
      </div>
      {summary ? <HistorySummary summary={summary} /> : null}
      <QueryBoundary
        query={{ ...query, data: data?.items }}
        loadingLabel={t("detail.movements.loading")}
        loading={
          <SkeletonTable
            framed={false}
            columns={[t("history.columns.date"), t("history.columns.action"), t("history.columns.qty")]}
            rows={5}
          />
        }
        empty={
          filtersActive ? (
            <EmptyState
              icon={SearchX}
              title={t("history.notFoundTitle")}
              action={
                <Button variant="secondary" onClick={() => onFiltersChange(EMPTY_HISTORY_FILTERS)}>
                  {t("list.clearFilters")}
                </Button>
              }
            />
          ) : (
            <EmptyState icon={History} title={t("detail.movements.emptyTitle")} description={t("history.emptyDescription")} />
          )
        }
        error={(error, retry) => <ErrorState error={error} title={t("detail.movements.loadFailed")} onRetry={retry} />}
      >
        {(items) => (
          <DataTable
            rows={items}
            columns={columns}
            getRowKey={(movement) => movement.id}
            label={t("history.tableLabel")}
            cardsLabel={t("history.tableLabel")}
            renderCard={renderCard}
            busy={isFetching && isPlaceholderData}
            density="tablet-tight"
            className="border-t border-border"
          />
        )}
      </QueryBoundary>
      {data && total > 0 ? (
        <div className={PANEL_FOOT}>
          {total > limit ? (
            <Pagination
              page={data.page || page}
              pageSize={limit}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setLimit(next);
                setPage(1);
              }}
              pageSizeOptions={PAGE_SIZES}
              disabled={isFetching}
              summary={(range) => t("detail.movements.pagination", range)}
            />
          ) : (
            <span className="text-[13px] text-text-muted">{t("history.count", { count: total, value: text.number(total) })}</span>
          )}
        </div>
      ) : null}
    </>
  );
};
