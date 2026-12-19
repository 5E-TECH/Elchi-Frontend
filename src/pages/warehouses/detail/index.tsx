// dizayn-v2: superadmin-warehouse-detail, admin-warehouse-detail, manager-warehouse-detail, superadmin-warehouse-stock-in-dialog, admin-warehouse-stock-in-dialog
import { memo, useId, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  Building2,
  Calendar,
  CirclePause,
  CirclePlay,
  ClipboardList,
  Download,
  PackagePlus,
  User,
  Warehouse as WarehouseIcon,
} from "lucide-react";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import type { RootState } from "../../../app/config/store";
import {
  canCreateProducts,
  canManageWarehouses,
  canViewAllWarehouses,
  warehouseStockWritable,
} from "../../../app/lib/access";
import {
  exportWarehouseStock,
  HqWarehouseBadge,
  useSetWarehousePaused,
  useWarehouse,
  WarehouseStatusBadge,
  type Warehouse,
  type WarehouseStockRow,
} from "../../../entities/warehouse";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { getExportErrorMessage } from "../../../shared/lib/exportFile";
import { notify } from "../../../shared/lib/notify";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  getPanelId,
  getTabId,
  PageHeader,
  SkeletonLines,
  Tabs,
  useConfirm,
} from "../../../shared/ui/primitives";
import { WAREHOUSES_PATH } from "../model/paths";
import { useWarehouseText } from "../model/useWarehouseText";
import { NoteAlert } from "../ui/NoteAlert";
import { OutgoingOrdersCard } from "./ui/OutgoingOrdersCard";
import { InventoryDialog } from "./ui/InventoryDialog";
import {
  EMPTY_HISTORY_FILTERS,
  readHistoryFilters,
  writeHistoryFilters,
  type HistoryFilters,
} from "./model/historyFilters";
import { HistoryPanel } from "./ui/HistoryPanel";
import { RecentMovementsCard } from "./ui/RecentMovementsCard";
import { StockInDialog } from "./ui/StockInDialog";
import { StockPanel, type StockFilters } from "./ui/StockPanel";
import { RemoveStockDialog } from "./ui/RemoveStockDialog";
import { EditWarehouseDialog } from "./ui/EditWarehouseDialog";
import { StockLabelDialog } from "./ui/StockLabelDialog";
import { ThresholdDialog } from "./ui/ThresholdDialog";
import { WarehouseActionsMenu } from "./ui/WarehouseActionsMenu";
import { WarehouseKpis } from "./ui/WarehouseKpis";

type DetailTab = "stock" | "movements";
const TAB_PREFIX = "warehouse-detail";

/** Sarlavha ostidagi qator elementi (maket `.el-sub`: ikonka `.el-subtle` + matn). */
const MetaItem = ({ icon: Icon, children }: { icon: typeof Building2; children: string }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap max-md:whitespace-normal">
    <Icon size={16} aria-hidden="true" className="shrink-0 text-text-subtle" />
    {children}
  </span>
);

/**
 * OMBOR TAFSILOTI — `/warehouses/:id` (yXC91RRx; guard `canViewWarehouses`).
 *
 * Superadmin, admin (maket `superadmin-warehouse-detail` = admin): «← Omborlar», nom + holat, «filial · Mas'ul: … ·
 * Ochilgan: …»; amallar «Excelga yuklash» (telefonda yashirin), «Mahsulot qo'shish» (kirim oynasi), ⋯
 * (Inventarizatsiya, To'xtatish / Qayta yoqish — tasdiq bilan); KPI; «Qoldiq | Harakatlar» tablari; «Oxirgi
 * harakatlar».
 * To'xtatilgan omborda «Mahsulot qo'shish» o'chiq, sababi sarlavha ostida («To'xtatilgan omborga kirim qilinmaydi —
 * avval qayta yoqing»; XtcEyQjb — backend ham 409 `WAREHOUSE_PAUSED`).
 * Registrator (XtcEyQjb): admin ko'rinishi amallarsiz — «← Omborlar», «Excelga yuklash» (o'qish), «Faqat ko'rish»
 * izohi; kirim, inventarizatsiya, chegara va to'xtatish yo'q (maket yo'q — eng yaqini `superadmin-warehouse-detail`).
 * O'Z filiali omborida (ega 2026-12-16, `warehouseStockWritable`) — «Mahsulot qo'shish» va «Inventarizatsiya»
 * tugmasi (⋯ menyusiz; skaner shu oynalarda); chegara, qoldiqdan o'chirish va to'xtatish — baribir faqat admin.
 * Filial menejeri (maket `manager-warehouse-detail`): faqat ko'rish — «Qoldiqni admin boshqaradi» izohi, amallarsiz,
 * «Mas'ul: … (siz)», «Ombordan ketadigan buyurtmalar» kartasi (`OutgoingOrdersCard`, 6kHnNH9j).
 * Markaziy ombor (Pa1KaXmj; maket yo'q — eng yaqini `superadmin-warehouse-detail`): holat yonida «Markaziy» belgisi,
 * sarlavha ostida «Markaziy ombor · HQ» va «Mas'ul: belgilanmagan»; vaqtinchalik izoh «Markaziy ombor qoldig'i
 * buyurtmalarga keyingi bosqichda ulanadi» (FE-2 da olinadi). Kirim, inventarizatsiya va to'xtatish — o'zgarishsiz.
 */
const WarehouseDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const text = useWarehouseText();
  const { t } = text;
  const canManage = useSelector(canManageWarehouses);
  // Mahsulot stikeri — mahsulot kodiga kira oladiganlar (`canCreateProducts`: superadmin, admin, registrator, menejer).
  // Omborni ko'radiganlarning hammasi shu ro'yxatda (`canViewWarehouses`), ya'ni amalda — omborni ko'rgan har kim.
  const canPrintLabels = useSelector(canCreateProducts);
  // Registrator — hamma omborlar ro'yxati bor (orqaga havola), lekin yozish yo'q.
  const canViewAll = useSelector(canViewAllWarehouses);
  const pausedHintId = useId();
  const currentUserId = useSelector((state: RootState) => state.user.user?.id ?? state.role.id ?? null);
  const confirm = useConfirm();
  const togglePause = useSetWarehousePaused();
  const query = useWarehouse(id);
  const warehouse = query.data ?? undefined;
  // Kirim va inventarizatsiya: admin — hamma omborda, registrator — o'z filiali omborida.
  const canWriteStock = useSelector(warehouseStockWritable(warehouse));

  // «Tarix» tabi — URL `tab=movements` (eski havolalar ishlayveradi); uning filtrlari ham URL'da (`historyFilters.ts`).
  const tab: DetailTab = searchParams.get("tab") === "movements" ? "movements" : "stock";
  const historyFilters = readHistoryFilters(searchParams);
  const setHistoryFilters = (filters: HistoryFilters) =>
    setSearchParams(
      (previous) => {
        const params = writeHistoryFilters(previous, filters);
        params.set("tab", "movements");
        return params;
      },
      { replace: true },
    );
  const setTab = (next: DetailTab) =>
    setSearchParams(
      (previous) => {
        if (next !== "stock") {
          const params = new URLSearchParams(previous);
          params.set("tab", next);
          return params;
        }
        // Qoldiqqa qaytganda tarix filtrlari URL'da qolib ketmasin.
        const params = writeHistoryFilters(previous, EMPTY_HISTORY_FILTERS);
        params.delete("tab");
        return params;
      },
      { replace: true },
    );
  const tabsCardRef = useRef<HTMLDivElement>(null);

  const [stockInOpen, setStockInOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [thresholdRow, setThresholdRow] = useState<WarehouseStockRow | null>(null);
  const [labelRow, setLabelRow] = useState<WarehouseStockRow | null>(null);
  const [removeRow, setRemoveRow] = useState<WarehouseStockRow | null>(null);
  const [exporting, setExporting] = useState(false);
  const stockFilters = useRef<StockFilters>({ search: "", marketId: "", level: "" });

  const notFound = query.isError && getErrorStatus(query.error) === 404;

  if (!id || notFound || (query.isSuccess && !warehouse)) {
    return (
      <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
        {canViewAll ? <PageHeader back={WAREHOUSES_PATH} backLabel={t("list.title")} title={t("detail.notFoundTitle")} /> : null}
        <EmptyState
          framed
          size="page"
          icon={WarehouseIcon}
          title={t("detail.notFoundTitle")}
          description={t("detail.notFoundDescription")}
        />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
        {canViewAll ? <PageHeader back={WAREHOUSES_PATH} backLabel={t("list.title")} title={t("list.title")} /> : null}
        <ErrorState error={query.error} title={t("detail.loadFailed")} onRetry={() => void query.refetch()} size="page" />
      </div>
    );
  }

  const paused = warehouse?.status === "PAUSED";
  const isOwnManager = Boolean(warehouse?.manager && currentUserId && String(warehouse.manager.id) === String(currentUserId));

  const runExport = async (target: Warehouse) => {
    if (exporting) return;
    setExporting(true);
    try {
      const filters = stockFilters.current;
      await exportWarehouseStock(
        target.id,
        {
          ...(filters.search ? { search: filters.search } : {}),
          ...(filters.marketId ? { market_id: filters.marketId } : {}),
          ...(filters.level ? { level: filters.level } : {}),
        },
        t("detail.exportFileName", { id: target.id }),
      );
    } catch (error) {
      notify.error(t("detail.exportFailed"), { description: (await getExportErrorMessage(error)) ?? text.writeError(error) });
    } finally {
      setExporting(false);
    }
  };

  const askTogglePause = async (target: Warehouse) => {
    const pausing = target.status !== "PAUSED";
    const ok = await confirm({
      title: t(pausing ? "pause.title" : "resume.title"),
      description: t(pausing ? "pause.text" : "resume.text"),
      details: target.name,
      confirmLabel: t(pausing ? "pause.confirm" : "resume.confirm"),
      confirmIcon: pausing ? CirclePause : CirclePlay,
      icon: pausing ? CirclePause : CirclePlay,
      onConfirm: () => togglePause.mutateAsync({ id: target.id, paused: pausing }),
    });
    if (ok) notify.success(t(pausing ? "pause.success" : "resume.success"), { description: target.name });
  };

  const managerName = warehouse?.manager?.name ?? null;
  const description = warehouse ? (
    <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1">
      <MetaItem icon={Building2}>
        {warehouse.isHq
          ? t("detail.hqMeta")
          : canViewAll
            ? (warehouse.branch?.name ?? "")
            : [warehouse.branch?.name, warehouse.region?.name].filter(Boolean).join(" · ")}
      </MetaItem>
      {managerName ? (
        <MetaItem icon={User}>
          {isOwnManager && !canViewAll
            ? t("detail.managerYou", { name: managerName })
            : t("detail.managerOf", { name: managerName })}
        </MetaItem>
      ) : warehouse.isHq ? (
        <MetaItem icon={User}>{t("detail.managerNone")}</MetaItem>
      ) : null}
      {warehouse.createdAt ? <MetaItem icon={Calendar}>{t("detail.openedAt", { date: text.date(warehouse.createdAt) })}</MetaItem> : null}
    </span>
  ) : undefined;

  const exportButton = warehouse ? (
    <Button
      variant="secondary"
      leftIcon={Download}
      loading={exporting}
      loadingText={t("detail.exporting")}
      onClick={() => void runExport(warehouse)}
      className="max-md:hidden"
    >
      {t("detail.export")}
    </Button>
  ) : null;
  const actions =
    canWriteStock && warehouse ? (
      <>
        {exportButton}
        {/* XtcEyQjb: to'xtatilgan omborga kirim yo'q — tugma o'chiq, sababi sarlavha ostidagi izohda. */}
        <Button
          leftIcon={PackagePlus}
          aria-haspopup="dialog"
          disabled={paused}
          aria-describedby={paused ? pausedHintId : undefined}
          onClick={() => setStockInOpen(true)}
        >
          {t("stockIn.open")}
        </Button>
        {canManage ? (
          <WarehouseActionsMenu
            paused={paused}
            onEdit={() => setEditOpen(true)}
            onInventory={() => setInventoryOpen(true)}
            onTogglePause={() => void askTogglePause(warehouse)}
          />
        ) : (
          // Registrator: to'xtatish / qayta yoqish yo'q — ⋯ menyuda yolg'iz band qolmasin, to'g'ridan-to'g'ri tugma.
          <Button variant="secondary" leftIcon={ClipboardList} aria-haspopup="dialog" onClick={() => setInventoryOpen(true)}>
            {t("detail.menu.inventory")}
          </Button>
        )}
      </>
    ) : canViewAll && warehouse ? (
      exportButton
    ) : undefined;

  // Holat + (Markaziy omborda) «Markaziy» belgisi — h1 yonida.
  const headerMeta = warehouse ? (
    <span className="inline-flex flex-wrap items-center gap-2">
      <WarehouseStatusBadge status={warehouse.status} />
      {warehouse.isHq ? <HqWarehouseBadge size="md" /> : null}
    </span>
  ) : undefined;

  const showAllMovements = () => {
    setTab("movements");
    window.requestAnimationFrame(() => tabsCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      {canViewAll ? (
        <PageHeader
          back={WAREHOUSES_PATH}
          backLabel={t("list.title")}
          title={warehouse?.name ?? t("list.title")}
          meta={headerMeta}
          description={description}
          actions={actions}
        />
      ) : (
        <PageHeader
          title={warehouse?.name ?? t("manager.title")}
          meta={headerMeta}
          description={description}
        />
      )}

      {canWriteStock && paused ? (
        <NoteAlert id={pausedHintId} icon={CirclePause}>
          {t(canManage ? "stockIn.pausedHint" : "stockIn.pausedHintAdmin")}
        </NoteAlert>
      ) : null}
      {canViewAll && !canWriteStock ? (
        <NoteAlert title={t("registrator.noteTitle")}>{t("registrator.noteText")}</NoteAlert>
      ) : null}
      {!canViewAll ? <NoteAlert title={t("manager.noteTitle")}>{t("manager.noteText")}</NoteAlert> : null}
      {/*
        Pa1KaXmj 1-bosqich: Markaziy ombor hali buyurtma manbasi emas. Ombor e2e G bloki (2026-12-18): kalit
        (`WAREHOUSE_HQ_TIER_ENABLED`) yoqiq bo'lsa (`hq_tier_enabled: true`) — buyurtmalar band/chiqim/qaytish qiladi,
        eslatma chalg'itadi va chiqmaydi. Backend maydonni bermasa (eski) — avvalgidek ko'rinadi.
      */}
      {canViewAll && warehouse?.isHq && warehouse.hqTierEnabled !== true ? <NoteAlert>{t("detail.hqNote")}</NoteAlert> : null}

      <WarehouseKpis warehouse={warehouse} managerView={!canViewAll} />

      {!canViewAll && warehouse ? <OutgoingOrdersCard /> : null}

      {!id || !warehouse ? (
        <Card padding="none">
          <SkeletonLines lines={6} className="p-5" />
        </Card>
      ) : (
        <>
          <Card padding="none" aria-label={t("detail.tabsLabel")} ref={tabsCardRef}>
            <Tabs
              items={[
                { value: "stock", label: t("detail.tabs.stock"), count: warehouse.summary.positions },
                // Son yo'q: `movements_count` band yozuvlarini ham sanaydi, «Tarix» esa ularni sukut bo'yicha yashiradi.
                { value: "movements", label: t("detail.tabs.movements") },
              ]}
              value={tab}
              onValueChange={setTab}
              ariaLabel={t("detail.tabsLabel")}
              idPrefix={TAB_PREFIX}
              controlsPanel
              className="px-3"
            />
            <div role="tabpanel" id={getPanelId(TAB_PREFIX, tab)} aria-labelledby={getTabId(TAB_PREFIX, tab)} className="min-w-0">
              {tab === "stock" ? (
                <StockPanel
                  warehouseId={warehouse.id}
                  canManage={canManage}
                  canAddStock={canWriteStock}
                  addStockDisabled={paused}
                  onHandTotal={warehouse.summary.onHand}
                  onEditThreshold={setThresholdRow}
                  onRemove={setRemoveRow}
                  onPrintLabel={canPrintLabels ? setLabelRow : undefined}
                  onAddStock={() => setStockInOpen(true)}
                  historyHref={(row) => {
                    const params = writeHistoryFilters(searchParams, {
                      ...EMPTY_HISTORY_FILTERS,
                      productId: row.product.id,
                      productName: row.product.name,
                    });
                    params.set("tab", "movements");
                    return `?${params.toString()}`;
                  }}
                  onHistoryOpen={() =>
                    window.requestAnimationFrame(() => tabsCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
                  }
                  onFiltersChange={(filters) => {
                    stockFilters.current = filters;
                  }}
                />
              ) : (
                <HistoryPanel warehouseId={warehouse.id} filters={historyFilters} onFiltersChange={setHistoryFilters} />
              )}
            </div>
          </Card>
          {tab === "stock" ? <RecentMovementsCard warehouseId={warehouse.id} onShowAll={showAllMovements} /> : null}
        </>
      )}

      {canPrintLabels ? <StockLabelDialog row={labelRow} onClose={() => setLabelRow(null)} /> : null}
      {canWriteStock ? (
        <>
          <StockInDialog open={stockInOpen} warehouse={warehouse ?? null} onClose={() => setStockInOpen(false)} />
          <InventoryDialog open={inventoryOpen} warehouse={warehouse ?? null} onClose={() => setInventoryOpen(false)} />
        </>
      ) : null}
      {canManage ? (
        <>
          <EditWarehouseDialog open={editOpen} warehouse={warehouse ?? null} onClose={() => setEditOpen(false)} />
          {warehouse ? (
            <ThresholdDialog
              warehouseId={warehouse.id}
              defaultThreshold={warehouse.lowStockDefault}
              row={thresholdRow}
              onClose={() => setThresholdRow(null)}
            />
          ) : null}
          {warehouse ? (
            <RemoveStockDialog warehouseId={warehouse.id} row={removeRow} onClose={() => setRemoveRow(null)} />
          ) : null}
        </>
      ) : null}
    </div>
  );
};

export default memo(WarehouseDetailPage);
