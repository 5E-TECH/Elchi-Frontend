// dizayn-v2: superadmin-neworders-branch-batch-detail, admin-neworders-branch-batch-detail
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Inbox, ListChecks, RotateCcw, ScanLine } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import {
  useBatchDetail,
  useBatchRemainingDetail,
  useReceiveTransferBatchOrders,
  type BatchDetail,
  type BatchOrder,
} from "../../../entities/batch";
import { useSelector } from "react-redux";
import { canViewBranches } from "../../../app/lib/access";
import { useBranchDetail } from "../../../entities/branch";
import { OrderStatusBadge } from "../../../entities/order";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { notify } from "../../../shared/lib/notify";
import { useOrderQrScanner } from "../../../shared/lib/useOrderQrScanner";
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  QueryBoundary,
  Skeleton,
  useConfirm,
  type DataTableColumn,
  type DataTableSelection,
} from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";
import { formatBatchDisplayId } from "../../batches/lib/batchFormat";
import { getDeliveryLabelKey } from "../../orders/list/courier/list/orderActionModel";
import { playScanFeedback } from "../../../shared/lib/scanner/feedback";
import { orderByRecent, scanNotify, useRecentScans } from "../../../shared/lib/scanner/scanSession";
import type { ScanTargetListItem } from "../../../shared/lib/scanner/scanTargets";
import { SelectionRegion } from "../../../shared/ui/SelectionRegion";
import {
  BATCH_STATUS_TONE,
  readBatchOrderDate,
  readBatchOrderStatus,
  readBatchRegion,
  readBranchId,
  readBranchName,
  sumBatchOrdersTotal,
  toDeliveryKind,
} from "./branchBatchesModel";
import { formatOrderIdRef, orderNumberFromId } from "../../../shared/lib/orderNumber";

const known = (value: string | null | undefined) => (value && value.trim() && value !== "—" ? value : null);

const MAX_LISTED_ORDERS = 10;

/** Tasdiq oynasidagi qaytadigan buyurtmalar: «№EL-110172, №EL-110171 +3». */
const listOrderRefs = (ids: readonly string[]) =>
  ids.slice(0, MAX_LISTED_ORDERS).map(formatOrderIdRef).join(", ") +
  (ids.length > MAX_LISTED_ORDERS ? ` +${ids.length - MAX_LISTED_ORDERS}` : "");

/** Buyurtma tafsiloti (maketdagi `@orders-detail`). */
const orderHref = (order: BatchOrder) => `/orders/edit/${order.id}`;

/**
 * FILIAL PAKETI TAFSILOTI — `/new-orders/branches/:branchId/batches/:batchId` (superadmin/admin; qobiq `bare`).
 *
 * Sarlavha: «← {filial}» · «Paket B-140» + holat badge'i · «{viloyat} buyurtmalari · N ta · summa», yagona asosiy
 * amal «Qabul qilish — N ta buyurtma» (tanlanganlar). Hammasi tanlangan bo'lsa — darhol (v1 va maketdagidek).
 * QISMAN QABUL (staging 2026-12-24, B-1 → B-40): backend paketni yopadi va tanlanmaganlarni jo'natuvchi filialga
 * yangi paketga qaytaradi — bu ataylab (`receiveBranchTransferBatchOrders`), lekin ilgari ogohlantirishsiz edi.
 * Endi tasdiq oynasi: «N ta buyurtma qabul qilinmadi va jo'natuvchiga qaytadi» + raqamlar, «Bekor qilish» bilan.
 * Karta: «Yo'nalish {manba} → {manzil}» + skaner maslahati («USB skaner tayyor»), tanlov paneli, jadval
 * (telefonda kartalar). USB skaner (klaviatura) buyurtma QR'ini o'qisa — buyurtma ro'yxatda tanlanadi.
 * KAMERA (Trello v1eLN2tV 2-bosqich; maket `superadmin-neworders-branch-batch-detail-camera`): sahifada kamera
 * tugmasi yo'q (ega qarori — maketdagi «Kamera bilan skanerlash» o'rniga markaziy «Skaner» / «Skanerlash»
 * tugmasi shu sahifaning maqsadini ochadi). Kamera skani USB bilan aynan bir yo'l — buyurtma faqat tanlanadi;
 * hammasi tanlansa «Hammasi tanlandi», «Tugatish» dan keyin sahifadagi «Qabul qilish».
 *
 * Ma'lumot: `GET transfer-batches/:id`, bo'lmasa `…/remaining` (v1 dagidek). Qabul:
 * `POST transfer-batches/:id/receive-orders { orderIds }` — qabul qilinganlar ro'yxatdan yashiriladi.
 */
const BranchBatchDetailPage = () => {
  const isPhone = useIsPhone();
  const { branchId = "", batchId = "" } = useParams<{ branchId: string; batchId: string }>();
  const { t, i18n } = useTranslation(["newOrders", "orders", "common"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const receiveBatchOrders = useReceiveTransferBatchOrders();
  const detailQuery = useBatchDetail(batchId);
  const remainingQuery = useBatchRemainingDetail(batchId);
  // Filial kartasi (`GET branches/:id`) — faqat superadmin/admin; registrator (9rzmWFVm) nomlarni paketdan oladi.
  const canReadBranch = useSelector(canViewBranches);
  const sourceBranchQuery = useBranchDetail(canReadBranch ? branchId : undefined);
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [receivedOrderIds, setReceivedOrderIds] = useState<Set<string>>(new Set());
  const { recent: recentScanIds, touch: touchRecentScan } = useRecentScans();

  const data = useMemo<BatchDetail | undefined>(
    () => detailQuery.data ?? remainingQuery.data,
    [detailQuery.data, remainingQuery.data],
  );

  const isLoading = detailQuery.isLoading || remainingQuery.isLoading;
  const isError = detailQuery.isError && remainingQuery.isError;

  // Manzil filial nomi tafsilotda yo'q (faqat `destination_branch_id`) — `GET branches/:id` dan.
  const destinationName = readBranchName(data?.to_branch);
  const destinationQuery = useBranchDetail(
    destinationName || !canReadBranch ? undefined : readBranchId(data?.to_branch),
  );

  const orders = useMemo(
    () => (data?.orders ?? []).filter((order) => !receivedOrderIds.has(order.id)),
    [data?.orders, receivedOrderIds],
  );
  const isAllSelected = orders.length > 0 && orders.every((order) => selectedOrderIds.has(order.id));

  const sourceName =
    readBranchName(sourceBranchQuery.data) ??
    readBranchName(data?.from_branch) ??
    t("branchBatches.batches.branchFallback", { id: branchId });
  const targetName = destinationName ?? readBranchName(destinationQuery.data);

  // «Barchasini tanlash» / «Barchasini bekor qilish» — paketdagi barcha (qabul qilinmagan) buyurtmalar, v1 dagidek.
  const toggleAll = useCallback(() => {
    setSelectedOrderIds((prev) =>
      orders.length > 0 && orders.every((order) => prev.has(order.id))
        ? new Set()
        : new Set(orders.map((order) => order.id)),
    );
  }, [orders]);

  const markOrdersReceived = useCallback((ids: string[]) => {
    setReceivedOrderIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  }, []);

  const refetchBatchData = useCallback(async () => {
    await Promise.all([detailQuery.refetch(), remainingQuery.refetch()]);
  }, [detailQuery, remainingQuery]);

  const confirm = useConfirm();

  /**
   * Skan auditi #16: qisman qabulda backend paketni YOPADI va tanlanmaganlarni jo'natuvchi filialga «yangi»
   * holatda qaytaradi. Ilgari ular ekranda qolib, keyingi skan va «Qabul qilish» «Bu paket allaqachon qabul
   * qilingan» xatosini berardi — endi darhol olib tashlanadi va nima bo'lgani aytiladi.
   * Skan auditi #17: qayta so'rash — mutatsiya hook'ining `[BATCH_KEY]` yangilanishi (ikkinchi refetch
   * birinchisini bekor qilib, og'ir so'rovlarni ikki baravar qilardi).
   */
  const reportReceived = (ids: string[], returned: string[]) => {
    markOrdersReceived([...ids, ...returned]);
    notify.success(t("branchBatches.detail.receiveSuccess"), {
      description: t("branchBatches.detail.receiveSuccessDescription", {
        count: ids.length,
        value: formatNumberLocalized(ids.length, { language }),
      }),
    });
    if (returned.length) {
      notify.info(t("branchBatches.detail.partialReturned", { value: formatNumberLocalized(returned.length, { language }) }), {
        duration: 6000,
      });
    }
  };

  const handleAcceptSelectedOrders = async () => {
    const ids = Array.from(selectedOrderIds);
    if (ids.length === 0 || receiveBatchOrders.isPending || !batchId) return;
    const returned = orders.filter((order) => !selectedOrderIds.has(order.id)).map((order) => order.id);

    if (returned.length === 0) {
      receiveBatchOrders.mutate(
        { batchId, orderIds: ids },
        {
          onSuccess: () => reportReceived(ids, returned),
          onError: (error: unknown) => {
            const msg = getBackendErrorMessage(error) ?? t("receiveError");
            notify.error(t("receiveError"), { description: msg });
          },
        },
      );
      return;
    }

    // Qisman qabul — tasdiq oynasi; xato oynaning o'zida ko'rinadi (qayta urinish yoki «Bekor qilish»).
    const receivedValue = formatNumberLocalized(ids.length, { language });
    const returnedValue = formatNumberLocalized(returned.length, { language });
    const confirmed = await confirm({
      tone: "primary",
      icon: RotateCcw,
      iconTone: "warning",
      title: t("branchBatches.detail.partialConfirm.title"),
      description: t("branchBatches.detail.partialConfirm.description", { value: receivedValue }),
      consequences: [
        { text: t("branchBatches.detail.partialConfirm.received", { value: receivedValue }), tone: "success" },
        {
          text: t("branchBatches.detail.partialConfirm.returned", { value: returnedValue }),
          hint: t("branchBatches.detail.partialConfirm.returnedHint", { branch: sourceName }),
          tone: "warning",
          icon: RotateCcw,
        },
      ],
      details: (
        <p className="m-0 text-[13px] text-text-muted" data-testid="partial-receive-returned">
          {listOrderRefs(returned)}
        </p>
      ),
      note: t("branchBatches.detail.partialConfirm.note"),
      confirmLabel: t("branchBatches.detail.partialConfirm.confirm", { value: receivedValue }),
      confirmIcon: Check,
      loadingLabel: t("receiving"),
      errorMessage: (error) => getBackendErrorMessage(error) ?? t("receiveError"),
      onConfirm: () => receiveBatchOrders.mutateAsync({ batchId, orderIds: ids }),
    });
    if (confirmed) reportReceived(ids, returned);
  };

  const handleMissingScannedOrder = useCallback(() => {
    // Ro'yxat hali yuklanmoqda — «Bu paketda yo'q» yolg'on bo'lardi (skan auditi #18).
    if (isLoading) {
      void playScanFeedback("error", t("branchBatches.scanLoading"), undefined, { voice: "wait" });
      scanNotify.warning(t("branchBatches.scanLoading"), { duration: 2500 });
      return;
    }
    void playScanFeedback("missing", t("branchBatches.detail.cameraMissing"));
    scanNotify.warning(t("qrNotFound"), { description: t("branchBatches.detail.scanMissing"), duration: 3000 });
  }, [isLoading, t]);

  // Qabul so'rovi ketayotganda kelgan skan — jim yo'qolmaydi (skan auditi #18).
  const handlePausedScan = useCallback(() => {
    void playScanFeedback("error", t("branchBatches.scanWait"), undefined, { voice: "wait" });
    scanNotify.warning(t("branchBatches.scanWait"), { duration: 2500 });
  }, [t]);

  // Skaner chaqiruvlari joriy tanlovni o'qiydi: yon ta'sir (ovoz, xabar) `setState` ichida emas.
  const selectedRef = useRef(selectedOrderIds);
  useEffect(() => {
    selectedRef.current = selectedOrderIds;
  }, [selectedOrderIds]);

  const selectScannedOrder = useCallback(
    (order: BatchOrder) => {
      if (selectedRef.current.has(order.id)) {
        void playScanFeedback("duplicate", t("common:scannerFeedbackDuplicate"));
        scanNotify.warning(t("common:scannerFeedbackDuplicate"), { description: formatOrderIdRef(order.id), duration: 2000 });
        return;
      }
      selectedRef.current = new Set(selectedRef.current).add(order.id);
      setSelectedOrderIds((prev) => {
        const next = new Set(prev);
        next.add(order.id);
        return next;
      });
      touchRecentScan(order.id);
      void playScanFeedback("success", t("branchBatches.detail.cameraSelected", { id: orderNumberFromId(order.id) }), undefined, {
        voice: "selected",
      });
    },
    [t, touchRecentScan],
  );

  const deselectOrder = useCallback((id: string) => {
    selectedRef.current = new Set([...selectedRef.current].filter((item) => item !== id));
    setSelectedOrderIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const scannerEnabled = orders.length > 0 && !receiveBatchOrders.isPending;
  const selectedForCamera = useMemo(
    () => orderByRecent(orders.filter((order) => selectedOrderIds.has(order.id)), (order) => order.id, recentScanIds),
    [orders, recentScanIds, selectedOrderIds],
  );
  const cameraList = useMemo<ScanTargetListItem[]>(
    () =>
      selectedForCamera.map((order) => ({
        key: order.id,
        title: [formatOrderIdRef(order.id), known(order.receiver)].filter(Boolean).join(" · "),
        subtitle: [order.district ?? known(order.address), formatMoneyLocalized(order.price, { language })]
          .filter(Boolean)
          .join(" · "),
        tone: "success",
        onUndo: () => deselectOrder(order.id),
      })),
    [deselectOrder, language, selectedForCamera],
  );
  const allScanned = orders.length > 0 && selectedForCamera.length === orders.length;
  const cameraOrdersCount = formatNumberLocalized(orders.length, { language });
  useOrderQrScanner({
    orders,
    // Qabul so'rovi ketayotganda skan e'tiborsiz (avvalgidek), lekin ochiq kamera yopilmaydi.
    paused: receiveBatchOrders.isPending,
    onPausedScan: handlePausedScan,
    keyboardWhenEmpty: true,
    onMatch: selectScannedOrder,
    onMissing: handleMissingScannedOrder,
    camera: {
      id: `branch-batch:${batchId}`,
      title: t("branchBatches.detail.cameraTitle"),
      context: t("branchBatches.detail.cameraContext", {
        batch: formatBatchDisplayId(batchId),
        value: cameraOrdersCount,
      }),
      note: allScanned
        ? {
            title: t("branchBatches.detail.cameraAllTitle"),
            text: t("branchBatches.detail.cameraAllText", { value: cameraOrdersCount }),
          }
        : { title: t("branchBatches.detail.cameraNoteTitle"), text: t("branchBatches.detail.cameraNoteText") },
      progress: { done: selectedForCamera.length, total: orders.length, label: t("branchBatches.detail.cameraMeter") },
      list: cameraList,
      listTitle: t("branchBatches.detail.cameraListTitle"),
      finish: { label: t("ui:camera.action.finish"), onFinish: () => undefined },
    },
  });

  // ─── Ko'rinish ───────────────────────────────────────────────────────────────
  const money = useCallback((value: number) => formatMoneyLocalized(value, { language }), [language]);
  const count = useCallback((value: number) => formatNumberLocalized(value, { language }), [language]);
  const dateOf = useCallback(
    (order: BatchOrder) => {
      const value = readBatchOrderDate(order, data?.created_at);
      return value ? formatDateTimeLocalized(value, { language }) : "—";
    },
    [data?.created_at, language],
  );
  const statusBadge = useCallback((order: BatchOrder) => {
    const status = readBatchOrderStatus(order);
    return status ? <OrderStatusBadge status={status} /> : null;
  }, []);

  const deliveryBadge = useCallback(
    (order: BatchOrder) => {
      const key = getDeliveryLabelKey(toDeliveryKind(order.where_deliver));
      return key ? <Badge>{t(key, { ns: "orders" })}</Badge> : null;
    },
    [t],
  );

  const selection = useMemo<DataTableSelection<BatchOrder>>(
    () => ({
      isSelected: (order) => selectedOrderIds.has(order.id),
      onToggle: (order, checked) =>
        setSelectedOrderIds((prev) => {
          const next = new Set(prev);
          if (checked) next.add(order.id);
          else next.delete(order.id);
          return next;
        }),
      onToggleAll: (checked) => setSelectedOrderIds(checked ? new Set(orders.map((order) => order.id)) : new Set()),
      headerLabel: t("marketOrders.selectAllLabel"),
      rowLabel: (order) => t("marketOrders.selectRow", { id: orderNumberFromId(order.id) }),
    }),
    [orders, selectedOrderIds, t],
  );

  const columns = useMemo<DataTableColumn<BatchOrder>[]>(
    () => [
      {
        id: "order",
        header: t("marketOrders.columns.order"),
        cell: (order) => (
          <>
            <Link
              to={orderHref(order)}
              className="whitespace-nowrap font-semibold text-text hover:text-action-fg hover:underline"
            >
              {formatOrderIdRef(order.id)}
            </Link>
            <div className="whitespace-nowrap text-[13px] text-text-muted">{dateOf(order)}</div>
          </>
        ),
      },
      {
        id: "customer",
        header: t("marketOrders.columns.customer"),
        cell: (order) => (
          <>
            <div className="whitespace-nowrap font-semibold text-text">{known(order.receiver) ?? "—"}</div>
            <div className="whitespace-nowrap text-[13px] text-text-muted">{formatPhone(order.phone) || "—"}</div>
          </>
        ),
      },
      {
        id: "location",
        header: t("marketOrders.columns.location"),
        cell: (order) => (
          <>
            <div className="whitespace-nowrap">{order.district ?? known(order.address) ?? "—"}</div>
            {order.region ? <div className="whitespace-nowrap text-[13px] text-text-muted">{order.region}</div> : null}
          </>
        ),
      },
      {
        id: "status",
        header: t("branchBatches.batches.columns.status"),
        cell: statusBadge,
      },
      {
        id: "delivery",
        header: t("marketOrders.columns.delivery"),
        hideBelow: "lg",
        cell: deliveryBadge,
      },
      {
        id: "amount",
        header: t("marketOrders.columns.amount"),
        align: "end",
        cell: (order) => <span className="font-semibold text-text">{money(order.price)}</span>,
      },
    ],
    [dateOf, deliveryBadge, money, statusBadge, t],
  );

  // Telefon kartasi: chapda belgi (DataTable, 48 px), o'ngda butun karta — buyurtma tafsilotiga havola.
  const renderCard = useCallback(
    (order: BatchOrder) => {
      const place = order.district ?? known(order.address);
      return (
        <Link to={orderHref(order)} className="flex min-w-0 flex-col gap-1 py-3 pl-12 pr-4 text-sm text-text">
          <span className="flex min-w-0 justify-between gap-2">
            <span className="min-w-0 font-semibold">{known(order.receiver) ?? "—"}</span>
            <span className="whitespace-nowrap font-semibold">{money(order.price)}</span>
          </span>
          <span className="text-[13px] text-text-muted">
            {formatOrderIdRef(order.id)}
            {place ? ` · ${place}` : null}
            {order.phone ? (
              <>
                {" · "}
                <span className="whitespace-nowrap">{formatPhone(order.phone)}</span>
              </>
            ) : null}
          </span>
          <span className="flex flex-wrap gap-1.5">
            {statusBadge(order)}
            {deliveryBadge(order)}
          </span>
        </Link>
      );
    },
    [deliveryBadge, money, statusBadge],
  );

  const isLoaded = data !== undefined;
  // Umumiy filial paketi (bir necha viloyat) — «5 ta viloyat buyurtmalari».
  const region = data
    ? readBatchRegion(data, (value) => t("branchBatches.batches.regionsCount", { value: count(value) }))
    : null;
  const totalSum = sumBatchOrdersTotal(orders);
  const selectedOrders = orders.filter((order) => selectedOrderIds.has(order.id));
  const displayId = formatBatchDisplayId(known(data?.id) ?? batchId);

  const description = isLoaded ? (
    <>
      {region ? <>{t("branchBatches.detail.regionOrders", { region })} · </> : null}
      <span className="whitespace-nowrap">{t("branchBatches.batches.qty", { value: count(orders.length) })}</span> ·{" "}
      <span className="whitespace-nowrap">{money(totalSum)}</span>
    </>
  ) : null;

  const receiveButton = (
    <Button
      size={isPhone ? "lg" : "md"}
      compact={isPhone}
      leftIcon={Check}
      disabled={selectedOrderIds.size === 0}
      loading={receiveBatchOrders.isPending}
      loadingText={t("receiving")}
      onClick={() => void handleAcceptSelectedOrders()}
      className={isPhone ? "flex-1" : undefined}
    >
      <Trans
        t={t}
        i18nKey="marketOrders.receive"
        values={{ value: count(selectedOrderIds.size) }}
        count={selectedOrderIds.size}
        components={{ long: <span className="max-md:hidden" /> }}
      />
    </Button>
  );

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={`/new-orders/branches/${branchId}`}
        backLabel={sourceName}
        title={t("branchBatches.detail.title", { id: displayId })}
        meta={
          data ? (
            <Badge tone={BATCH_STATUS_TONE[data.status]} dot>
              {t(`batchStatus.${data.status}`)}
            </Badge>
          ) : null
        }
        description={description}
        actions={isPhone ? undefined : receiveButton}
        className="md:sticky md:top-0 md:z-20 md:bg-bg"
      />

      <Card as="section" padding="none" aria-label={t("branchBatches.detail.cardLabel")}>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 max-md:px-4">
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="text-xs font-semibold uppercase tracking-[.05em] text-text-muted">
                {t("branchBatches.detail.direction")}
              </span>
              <span className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-text">
                {sourceBranchQuery.isLoading && !readBranchName(data?.from_branch) ? (
                  <Skeleton width={140} height={14} />
                ) : (
                  sourceName
                )}
                {targetName ? (
                  <>
                    <ArrowRight aria-hidden="true" size={16} strokeWidth={2} className="shrink-0 text-text-subtle" />
                    {targetName}
                  </>
                ) : null}
              </span>
            </p>
            <p className="flex items-center gap-1.5 text-xs text-text-muted">
              <ScanLine aria-hidden="true" size={14} className="shrink-0" />
              <span>{t("branchBatches.detail.scanHint")}</span>
            </p>
          </div>
          {scannerEnabled ? (
            <Badge tone="success" dot role="status" className="max-md:hidden">
              {t("marketOrders.scannerReady")}
            </Badge>
          ) : null}
        </div>

        {orders.length > 0 ? (
          <SelectionRegion
            idle={selectedOrders.length === 0}
            label={t("branchBatches.batches.selectionRegion")}
            title={
              selectedOrders.length > 0
                ? t("marketOrders.selectedSummary", {
                    value: count(selectedOrders.length),
                    sum: money(sumBatchOrdersTotal(selectedOrders)),
                  })
                : t("marketOrders.noneSelected")
            }
            hint={t("branchBatches.detail.selectionHint")}
            action={
              <Button variant="ghost" size="sm" leftIcon={ListChecks} onClick={toggleAll} className="max-md:px-2">
                {isAllSelected ? t("deselectAll") : t("selectAll")}
              </Button>
            }
          />
        ) : null}

        <QueryBoundary
          query={{
            data: isLoaded ? orders : undefined,
            isLoading,
            isError,
            error: detailQuery.error ?? remainingQuery.error,
            refetch: refetchBatchData,
          }}
          keepPreviousData={false}
          skeleton="table"
          loadingLabel={t("marketOrders.loading")}
          empty={
            <EmptyState
              icon={Inbox}
              title={t("branchBatches.detail.emptyTitle")}
              description={t("branchBatches.detail.emptyDescription")}
            />
          }
          className="border-t border-border"
        >
          {(list, { isRefetching }) => (
            <DataTable
              rows={list}
              columns={columns}
              getRowKey={(order) => order.id}
              label={t("branchBatches.detail.tableLabel")}
              density="tight"
              selection={selection}
              // Qator bosilsa — tanlov (v1 kartasidagidek); buyurtma raqami havolasi tafsilotni ochadi.
              onRowClick={(order) => selection.onToggle(order, !selectedOrderIds.has(order.id))}
              renderCard={renderCard}
              busy={isRefetching}
            />
          )}
        </QueryBoundary>
      </Card>
      {/* Telefon: asosiy amal pastki menyu ustida (`/dispatch` naqshi, Q7) — 50+ qatorda ham ko'rinadi (ndKkHjhe). Kamera —
          markaziy «Skaner» (oqim ichida kamera tugmasi yo'q, ega qarori 2026-10-19). */}
      {isPhone ? (
        <>
          <div aria-hidden="true" className="h-[72px] shrink-0" />
          <div className="fixed inset-x-0 bottom-[var(--shell-bottomnav-h)] z-30 flex gap-2 border-t border-border bg-surface px-4 py-3">
            {receiveButton}
          </div>
        </>
      ) : null}
    </div>
  );
};

export default memo(BranchBatchDetailPage);
