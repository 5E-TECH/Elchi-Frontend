// dizayn-v2: superadmin-orders-detail, superadmin-orders-detail-cancelled, manager-orders-detail-cancelled, market-orders-detail-cancelled, admin-orders-detail, manager-orders-detail, registrator-orders-detail, market-orders-detail, courier-orders-detail, manager-orders-sell-dialog, manager-orders-cancel-dialog, manager-orders-rollback-dialog, superadmin-neworders-market-order-edit, registrator-new-orders-market-order-edit, market-new-orders-edit
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { Check, PackageCheck, RotateCcw, Trash2, Undo2, UserPlus, X } from "lucide-react";
import type { RootState } from "../../../app/config/store";
import {
  isWarehouseReturn,
  normalizeOrderStatus,
  readOrderReplacement,
  readProofFiles,
  resolveCancelReturnStage,
  useCancelHandoverMethodLabel,
} from "../../../entities/order";
import { useOrders } from "../../../entities/orders";
import { useActionDialogError } from "../../../entities/orders/actionDialogError";
import type { CancelOrderPayload } from "../../../entities/orders/cancelReason";
import {
  getActivePendingApproval,
  pollWhileApprovalPending,
  resolveOrderActionResponse,
  usePendingExtraCostApprovals,
} from "../../../entities/orders/extraCostApproval";
import { getSellPaymentStatus, SELL_PAYMENT_NOTICE_KEYS, type SellOrderPayload } from "../../../entities/orders/sellPayment";
import { AssignOperatorDialog, canAssignOrderOperator } from "../../../features/order-operator-assign";
import { InitiateReturnModal, MarkReturnedModal } from "../../../features/order-return";
import { cx } from "../../../shared/lib/cx";
import { notify } from "../../../shared/lib/notify";
import { Button, QueryBoundary } from "../../../shared/ui/primitives";
import { OrderMeta, readOrderMeta } from "../../../widgets/order-meta";
import { OrderReturnPathCard, useOrderReturnPath } from "../../../widgets/order-return-path";
import { OrderTracking } from "../../../widgets/order-tracking";
import { hidesMarketMoney } from "../../../entities/order/model/marketMoney";
import { getSidebarConfigForUser } from "../../../widgets/Sidebar/model/menuConfig";
import CancelModal from "../../orders/list/courier/list/CancelModal";
import {
  notifyOrderActionDone,
  notifyRollbackDone,
  type ActionOrder,
} from "../../orders/list/courier/list/orderActionModel";
import RollbackOrderDialog from "../../orders/list/courier/list/RollbackOrderDialog";
import { useRollbackOrderFlow } from "../../orders/list/courier/list/useRollbackOrderFlow";
import SellModal from "../../orders/list/courier/list/SellModal";
import { AddressCard } from "./detail/AddressCard";
import { CourierContactCard, CourierPaymentCard, CourierProductsCard } from "./detail/CourierCards";
import { CustomerCard } from "./detail/CustomerCard";
import { DetailAlerts } from "./detail/DetailAlerts";
import { DetailErrorState, DetailNotFound } from "./detail/DetailErrorState";
import { DetailHeader } from "./detail/DetailHeader";
import { OrderAiTraceRow } from "./detail/aiTrace/OrderAiTrace";
import { OrderPrintMenu } from "./detail/OrderPrintMenu";
import { OrderQrCard } from "./detail/OrderQrCard";
import { DetailSkeleton } from "./detail/DetailSkeleton";
import { canAdminDecideExtraCost, readPendingExtraCostDecision } from "./detail/extraCostDecisionModel";
import {
  getLockAlertIds,
  getOrderDetailAccess,
  getOrderPageBranchType,
  getUserCanSellCancel,
} from "./detail/orderDetailAccess";
import {
  buildActionOrder,
  buildTrackingAccess,
  buildTrackingContext,
  normalizeOrderDetail,
  readHqName,
  readOrderMarket,
  type OrderDetail,
} from "./detail/orderDetailModel";
import { PaymentCard } from "./detail/PaymentCard";
import { ProductsCard } from "./detail/ProductsCard";
import { ProofCard } from "./detail/ProofCard";
import { useDeleteWarehouseOrder } from "./detail/useDeleteWarehouseOrder";
import { EditAddressDialog, EditCustomerDialog, EditOrderDialog } from "./editDialogs";

/**
 * BUYURTMA TAFSILOTI — `/orders/edit/:orderId` (va `/new-orders/:marketId/edit/:orderId`), dizayn v2.
 *
 * Maketlar: `<rol>-orders-detail` (superadmin, admin, manager, registrator, market, courier). Sahifa
 * shell ichida chiziladi (tashqi karta / chekka / o'z skrolli yo'q). Tuzilma:
 *  - sarlavha (`DetailHeader`): «← Buyurtmalar», №, holat, rol amallari (sotish, bekor qilish,
 *    qaytarish, marketga qaytarish / topshirish; superadmin — qabul qilingan ombor buyurtmasini «O'chirish»,
 *    hfkhYrGk №6, maket yo'q — eng yaqini `manager-orders-detail` «Bekor qilish» + `manager-new-orders-delete-confirm-dialog`);
 *  - ogohlantirishlar (`DetailAlerts`): market tasdig'i, qulflar, qisman sotuv banneri;
 *  - «Qaytarish yo'li» (bekor / qaytgan buyurtma) — ogohlantirishlardan keyin butun eni bo'ylab, ikkala ekranda birinchi;
 *  - ikki ustun (`flex-row-reverse flex-wrap`: yon ustun DOM'da birinchi — telefonda tepada).
 *    Ega 2026-12-16 (buyurtma tafsiloti UX tahlili, 1-bosqich — maketdan ataylab chetlanish): eng kerakli ma'lumot
 *    birinchi ekranda. Yon — Mijoz + Manzil, To'lov, Buyurtma ma'lumotlari, QR; asosiy — Mahsulotlar, Dalillar, Tarix.
 *    Telefonda ustunlar `contents` bo'lib, kartalar `order` bilan: Mijoz + Manzil → To'lov → Mahsulotlar → Buyurtma
 *    ma'lumotlari → Dalillar → Tarix → QR (`PHONE_ORDER`). Market ham shu tartibda (o'z kartalari bilan);
 *    kuryer — o'z maketidagi tartib (o'zgarmagan).
 *
 * Ruxsat va qulf qoidalari — `detail/orderDetailAccess.ts`; xom javob tozalanadi
 * (`detail/orderDetailModel.ts`): `id` yo'q javob «topilmadi», sahifa yiqilmaydi.
 *
 * `/new-orders/:marketId/edit/:orderId` (maketlar `superadmin-neworders-market-order-edit`,
 * `registrator-new-orders-market-order-edit`, `market-new-orders-edit`): orqaga — market nomi (marketda
 * «Qabul va yaratish»), «Buyurtma ma'lumotlari» kartasi yo'q, qulf bo'lmasa xodimga «Tahrirlash ochiq.»,
 * marketga «Faqat ko'rish uchun» + «Yangi buyurtmalar ro'yxatidan o'chirib, qaytadan yarating».
 */

type EditDialogKind = "customer" | "address" | "order" | null;

/**
 * Telefondagi kartalar tartibi (< 768, ustunlar `contents`): avval «kim, qayerda, qancha», keyin mahsulot, so'ng
 * qolgan ma'lumot. Desktopda bu klasslar ta'sir qilmaydi — ustunlar ichidagi DOM tartibi.
 */
const PHONE_ORDER = {
  contact: "max-md:order-1",
  payment: "max-md:order-2",
  products: "max-md:order-3",
  meta: "max-md:order-4",
  proofs: "max-md:order-5",
  tracking: "max-md:order-6",
  qr: "max-md:order-7",
} as const;

const NewOrderUpdate = () => {
  const { t } = useTranslation(["newOrders", "orders", "common"]);
  const navigate = useNavigate();
  const location = useLocation();
  const { orderId = "", marketId } = useParams<{ orderId: string; marketId?: string }>();
  /** «Qabul va yaratish» ichidagi yangi buyurtma (`/new-orders/:marketId/edit/:orderId`). */
  const isNewOrdersRoute = Boolean(marketId);
  const role = useSelector((state: RootState) => state.role.role);
  const user = useSelector((state: RootState) => state.user.user);
  const menu = useMemo(() => getSidebarConfigForUser(role, user), [role, user]);
  /** Pochta raqami / mijoz ismi havola bo'ladimi — `/mails`, `/all-users` marshrutlari bilan AYNI qoida. */
  const canOpenMails = menu.some((item) => item.to === "/mails");
  const canOpenProfiles = menu.some((item) => item.to === "/all-users");
  const branchType = getOrderPageBranchType(user);
  const canSellCancel = getUserCanSellCancel(user);

  // ─── Ma'lumot ─────────────────────────────────────────────────────────────
  const { useGetOrderById, SellOrder, PartlySellOrder, CancelOrder, RollbackOrder, deleteOrder } = useOrders();
  const orderQuery = useGetOrderById(orderId, Boolean(orderId), (current) => {
    const detail = normalizeOrderDetail(current);
    return pollWhileApprovalPending(detail ? [detail] : []);
  });
  const order = useMemo(() => normalizeOrderDetail(orderQuery.data), [orderQuery.data]);
  const access = getOrderDetailAccess({ role, branchType, canSellCancel, order });
  const pendingApprovals = usePendingExtraCostApprovals();
  // Logist (LG-S1): qo'shimcha xarajat tasdig'i — moliya, ko'rsatilmaydi (summasi ham unga kelmaydi).
  const pendingApproval = access.showFinance ? (getActivePendingApproval(pendingApprovals, order) ?? null) : null;
  // Rizo e2e (2026-12-11): market loginisiz hamkor buyurtmasi — superadmin / admin ham qaror qiladi.
  const adminDecisionApproval = canAdminDecideExtraCost(role) ? readPendingExtraCostDecision(order) : null;
  /**
   * Logistda buyurtmalar ro'yxati yo'q (LG-4 gacha) — tafsilotga header qidiruvidan keladi; to'g'ridan-to'g'ri ochilsa
   * qaytish bosh sahifaga (`/orders` unga 403).
   */
  const listPath = access.readOnly ? "/" : "/orders";
  const homeBackLabel = access.readOnly ? t("orderDetail.backHome", { ns: "orders" }) : undefined;
  const lockIds = getLockAlertIds(access.productsLocked, access.destinationLocked);

  const actionOrder = useMemo(() => buildActionOrder(order), [order]);
  // lQjt6sKP: almashtirish banneri (yangi buyurtma — eski №EL-… o'rniga; eski buyurtma — qaytarma holati).
  const replacement = useMemo(() => (order ? readOrderReplacement(order) : null), [order]);
  const trackingAccess = useMemo(() => buildTrackingAccess(order), [order]);
  const orderMeta = useMemo(() => readOrderMeta(order), [order]);
  /** Qisman sotuvdan tug'ilgan bo'lsa — asosiy buyurtma id'si. */
  const parentOrderId = orderMeta?.parentOrderId ?? null;
  /** Buyurtma marketi — «Operator biriktirish» ro'yxati shu market bo'yicha. */
  const orderMarketId = orderMeta?.market?.id ?? (order?.market_id != null ? String(order.market_id) : null);
  // 2026-11-16: operatori yo'q buyurtmaga keyin operator biriktirish («Buyurtma ma'lumotlari» → «Operator»).
  const canAssignOperator = canAssignOrderOperator(
    role,
    orderMeta
      ? { operatorId: orderMeta.operator.id, operatorExternal: orderMeta.operator.external, marketId: orderMarketId }
      : null,
  );
  /** Kuryer biriktirgan dalillar — bo'sh bo'lsa karta umuman chiqmaydi. */
  const proofKeys = useMemo(() => readProofFiles(order?.proof_files), [order]);

  // ─── Oynalar ──────────────────────────────────────────────────────────────
  const [editing, setEditing] = useState<EditDialogKind>(null);
  const [isSellOpen, setIsSellOpen] = useState(false);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isInitiateReturnOpen, setIsInitiateReturnOpen] = useState(false);
  const [isMarkReturnedOpen, setIsMarkReturnedOpen] = useState(false);
  const [isAssignOperatorOpen, setIsAssignOperatorOpen] = useState(false);
  // Market tasdig'iga tushgan amal: oyna yopilmaydi, holat ko'rsatiladi.
  const [isApprovalRequested, setIsApprovalRequested] = useState(false);
  // Tarix (tracking) o'zi qayta so'ralmaydi — amaldan keyin qayta mount.
  const [trackingVersion, setTrackingVersion] = useState(0);
  const refreshTracking = useCallback(() => setTrackingVersion((version) => version + 1), []);
  // Holat boshqa joyda o'zgarsa (market tasdig'i, boshqa xodim — kutish so'rovi yoki realtime) tarix va «Qaytarish
  // yo'li» ham qayta o'qiladi; aks holda badge «Sotildi» bo'ladi, tarixda esa yozuv yo'q.
  const lastStatusRef = useRef(order?.status);
  useEffect(() => {
    const status = order?.status;
    if (status && lastStatusRef.current && status !== lastStatusRef.current) refreshTracking();
    lastStatusRef.current = status;
  }, [order?.status, refreshTracking]);
  // Bekor bosqichi va «Qaytarish yo'li» (maketlar `*-orders-detail-cancelled`): sarlavhadagi usul va karta
  // bitta so'rovdan (`GET orders/:id/tracking`).
  const cancelStage = resolveCancelReturnStage(order);
  const returnPath = useOrderReturnPath(order, {
    hqName: readHqName(order),
    version: trackingVersion,
    // Kuryer tafsilotida karta yo'q (maket `courier-orders-detail` o'zgarmagan); market operatoriga tarix 403 (MO-3).
    enabled: access.layout !== "courier" && access.canViewTracking,
  });
  const handoverMethodLabel = useCancelHandoverMethodLabel();
  const handoverStep = returnPath.path?.steps.find((step) => step.kind === "handed") ?? null;
  const handoverMethod = handoverStep ? handoverMethodLabel(handoverStep.handover) : null;
  // Topshirish vaqti — tarixdagi hodisadan (`mark-returned-to-market` `last_handover_at` ni yangilamaydi);
  // tarix kelgach topshirish hodisasi bo'lmasa — `last_handover_at` (bulk topshirish uni yozadi).
  const handoverAt =
    handoverStep?.at ?? (returnPath.isLoading ? null : (order?.last_handover_at ?? order?.lastHandoverAt ?? null));
  // Tarix jumlalaridagi HQ nomi «Qaytarish yo'li» bilan bir xil bo'lsin (topshirilgandan keyin ham «— Toshkent HQ»).
  const returnPathHqName = returnPath.path?.hqName ?? null;
  const trackingContext = useMemo(() => {
    const context = buildTrackingContext(order);
    return context.hqName || !returnPathHqName ? context : { ...context, hqName: returnPathHqName };
  }, [order, returnPathHqName]);
  // Qulf sababi holatdan ham: qabulgacha bekor qilingan (bosqichsiz) buyurtma «filialga jo'natilgan» emas.
  // hfkhYrGk №3: ombor buyurtmasi omborga qaytgan (`returned_to_market` + WAREHOUSE) — marketga topshirilmagan.
  const normalizedStatus = normalizeOrderStatus(order?.status);
  const lockReason = isWarehouseReturn(order)
    ? "warehouse"
    : cancelStage === "market" || normalizedStatus === "returned_to_market"
      ? "returned"
      : cancelStage || normalizedStatus === "cancelled" || normalizedStatus === "cancelled (sent)"
        ? "cancelled"
        : null;
  const closeEdit = useCallback(() => setEditing(null), []);

  const handleBack = useCallback(() => {
    // Havoladan to'g'ridan-to'g'ri ochilgan sahifada tarix bo'sh — ota ro'yxatga.
    if (location.key !== "default") navigate(-1);
    else navigate(marketId ? `/new-orders/${marketId}` : listPath);
  }, [listPath, location.key, marketId, navigate]);

  // ─── Sotish / bekor qilish / qaytarish ──────────────────────────────────────
  // 2KisY7DL: sotish / qisman sotish / bekor rad etilsa sabab oyna ichida (toast oyna ortida qolardi).
  const { message: sellErrorMessage, show: showSellError, clear: clearSellError } = useActionDialogError(
    t("orderActionError", { ns: "orders" }),
  );
  const { message: cancelErrorMessage, show: showCancelError, clear: clearCancelError } = useActionDialogError(
    t("orderActionError", { ns: "orders" }),
  );

  const closeSellModal = useCallback(() => {
    setIsSellOpen(false);
    setIsApprovalRequested(false);
    clearSellError();
  }, [clearSellError]);

  const closeCancelModal = useCallback(() => {
    setIsCancelOpen(false);
    setIsApprovalRequested(false);
    clearCancelError();
  }, [clearCancelError]);

  const handleSell = useCallback(
    (id: string, payload: SellOrderPayload) => {
      const target = actionOrder ?? { id };
      clearSellError();
      SellOrder.mutate(
        { orderId: id, data: payload },
        {
          onSuccess: (response) => {
            // Marketga to'lov yozilgan bo'lsa — natija (to'liq / qisman) o'sha xabarning o'zi.
            const paymentStatus = getSellPaymentStatus(response);
            resolveOrderActionResponse(response, {
              order: target,
              action: "sell",
              extraCost: payload.extraCost,
              onCompleted: () => {
                closeSellModal();
                refreshTracking();
                if (!paymentStatus) notifyOrderActionDone("sell", actionOrder);
              },
              onApprovalRequested: () => setIsApprovalRequested(true),
            });
            if (paymentStatus) notify.success(t(SELL_PAYMENT_NOTICE_KEYS[paymentStatus], { ns: "orders" }));
          },
          onError: showSellError,
        },
      );
    },
    [SellOrder, actionOrder, clearSellError, closeSellModal, refreshTracking, showSellError, t],
  );

  const handlePartlySell = useCallback(
    (
      id: string,
      payload: {
        order_item_info: { order_item_id: string; product_id?: string; quantity: number }[];
        totalPrice: number;
        extraCost: number;
        comment: string;
        proof?: File;
      },
    ) => {
      const target = actionOrder ?? { id };
      clearSellError();
      PartlySellOrder.mutate(
        { orderId: id, data: payload },
        {
          onSuccess: (response) =>
            resolveOrderActionResponse(response, {
              order: target,
              action: "partly_sell",
              extraCost: payload.extraCost,
              onCompleted: () => {
                closeSellModal();
                refreshTracking();
                notifyOrderActionDone("partly_sell", actionOrder);
              },
              onApprovalRequested: () => setIsApprovalRequested(true),
            }),
          onError: showSellError,
        },
      );
    },
    [PartlySellOrder, actionOrder, clearSellError, closeSellModal, refreshTracking, showSellError],
  );

  const handleCancel = useCallback(
    (id: string, payload: CancelOrderPayload) => {
      const target = actionOrder ?? { id };
      clearCancelError();
      CancelOrder.mutate(
        { orderId: id, data: payload },
        {
          onSuccess: (response) =>
            resolveOrderActionResponse(response, {
              order: target,
              action: "cancel",
              extraCost: payload.extraCost,
              onCompleted: () => {
                closeCancelModal();
                refreshTracking();
                notifyOrderActionDone("cancel", actionOrder);
              },
              onApprovalRequested: () => setIsApprovalRequested(true),
            }),
          onError: showCancelError,
        },
      );
    },
    [CancelOrder, actionOrder, clearCancelError, closeCancelModal, refreshTracking, showCancelError],
  );

  // Qaytarish oynasi (BE #738): xato oyna ichida, `Idempotency-Key`, «holat o'zgardi» → qayta o'qib qayta urinish.
  const rollback = useRollbackOrderFlow<ActionOrder>({
    mutation: RollbackOrder,
    onSuccess: (response, rolledBack, targetStatus) => {
      refreshTracking();
      notifyRollbackDone(rolledBack, targetStatus, response);
    },
  });

  // hfkhYrGk №6: superadmin — qabul qilingan ombor buyurtmasini o'chirish (tasdiq oynasi, band bo'shaydi).
  const requestDelete = useDeleteWarehouseOrder({ order, deleteOrder, onDeleted: handleBack });

  // ─── Sarlavha amallari (bitta asosiy — «Sotish») ───────────────────────────
  const printMenu = order ? <OrderPrintMenu order={order} /> : null;
  // Logist — faqat ko'rish: sarlavhada hech qanday amal (chop etish ham — chekda summa bor).
  const headerActions =
    order && access.layout === "default" && !access.readOnly ? (
      <>
        {printMenu}
        {access.canDelete ? (
          <Button
            variant="danger-soft"
            leftIcon={Trash2}
            data-testid="delete-order-button"
            aria-haspopup="dialog"
            onClick={() => void requestDelete()}
          >
            {t("orderDetail.deleteAction", { ns: "orders" })}
          </Button>
        ) : null}
        {access.canStartReturn ? (
          <Button
            variant="secondary"
            leftIcon={Undo2}
            data-testid="initiate-return-button"
            aria-haspopup="dialog"
            onClick={() => setIsInitiateReturnOpen(true)}
          >
            {t("returnInitiate", { ns: "orders" })}
          </Button>
        ) : null}
        {access.canHandOverReturn ? (
          <Button
            variant="secondary"
            leftIcon={PackageCheck}
            data-testid="mark-returned-button"
            aria-haspopup="dialog"
            onClick={() => setIsMarkReturnedOpen(true)}
          >
            {t("returnHandover", { ns: "orders" })}
          </Button>
        ) : null}
        {access.canRollback ? (
          <Button
            variant="secondary"
            leftIcon={RotateCcw}
            title={t("ordersList.rollbackHint", { ns: "orders" })}
            aria-haspopup="dialog"
            onClick={() => {
              if (actionOrder) rollback.open(actionOrder);
            }}
          >
            {t("ordersList.rollback", { ns: "orders" })}
          </Button>
        ) : null}
        {access.canUseCourierActions ? (
          <Button variant="danger-soft" leftIcon={X} aria-haspopup="dialog" onClick={() => setIsCancelOpen(true)}>
            {t("cancelOrderAction", { ns: "orders" })}
          </Button>
        ) : null}
        {access.canSell ? (
          <Button leftIcon={Check} aria-haspopup="dialog" onClick={() => setIsSellOpen(true)}>
            {t("sell", { ns: "orders" })}
          </Button>
        ) : null}
      </>
    ) : null;

  // ─── Ko'rinishlar ─────────────────────────────────────────────────────────
  // MO-3: market operatorida «Kuzatuv» yo'q — `GET orders/:id/tracking` unga 403 (`access.canViewTracking`).
  const tracking = (detail: OrderDetail, variant: "default" | "courier" = "default") =>
    access.canViewTracking ? (
      <OrderTracking
        key={`${detail.id}:${trackingVersion}`}
        orderId={detail.id}
        currentStatus={detail.status}
        access={trackingAccess}
        context={trackingContext}
        variant={variant}
        defaultCollapsed={Boolean(returnPath.path)}
        className={variant === "default" ? PHONE_ORDER.tracking : undefined}
      />
    ) : null;
  // `/new-orders/:marketId/edit` maketlarida «Buyurtma ma'lumotlari» kartasi yo'q.
  // Raqam (sarlavhada nusxalash bilan) va yetkazish turi (Mahsulotlar / Manzil / kuryer sarlavhasi) — takror emas.
  const meta = (className?: string) =>
    isNewOrdersRoute ? null : (
      <OrderMeta
        order={order}
        role={role}
        self={user}
        canOpenMails={canOpenMails}
        handoverAt={handoverAt}
        showOrderNumber={false}
        showDelivery={false}
        operatorAction={
          canAssignOperator ? (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={UserPlus}
              onClick={() => setIsAssignOperatorOpen(true)}
              className="-my-1 max-md:-my-2.5"
              data-testid="meta-operator-assign"
            >
              {t("operatorAssign.open", { ns: "orders" })}
            </Button>
          ) : null
        }
        className={className}
      />
    );
  /** «Buyurtma topilmadi» holatidagi qaytish manzili — sarlavhadagi «←» bilan bir ro'yxat. */
  const notFoundBackTo = marketId ? `/new-orders/${marketId}` : listPath;
  const notFoundBackLabel = access.readOnly ? t("orderDetail.backToHome", { ns: "orders" }) : undefined;
  const newOrdersBackLabel = isNewOrdersRoute
    ? access.layout === "market"
      ? t("orderEdit.backToNewOrders")
      : (readOrderMarket(order)?.name ?? t("orderEdit.backToNewOrders"))
    : homeBackLabel;
  const editOpen =
    isNewOrdersRoute && access.layout === "default" && access.canEditOrderFull
      ? access.canEditCustomer
        ? "full"
        : "limited"
      : null;
  // Logistga `files/:key/content` — 403: karta buzilgan rasmlar bilan chiqmasin.
  const proofs =
    access.canViewProofs && proofKeys.length > 0 ? <ProofCard keys={proofKeys} className={PHONE_ORDER.proofs} /> : null;
  const returnPathCard = returnPath.path ? (
    <OrderReturnPathCard
      path={returnPath.path}
      isLoading={returnPath.isLoading}
      isError={returnPath.isError}
      onRetry={returnPath.retry}
      marketView={access.layout === "market"}
      qrHref={access.canOpenCancelledQr && order?.market_id ? `/new-orders/cancelled/${String(order.market_id)}` : null}
    />
  ) : null;

  /** Ikki ustunli tartib (xodim va market): telefonda ustunlar yo'qoladi, kartalar `PHONE_ORDER` bo'yicha. */
  const renderColumns = ({ side, main }: { side: ReactNode; main: ReactNode }) => (
    // Telefonda `flex-nowrap` shart: ko'p qatorli (wrap) ustunda «stretch» qator kengligiga cho'ziladi — uzun matnli karta
    // ekrandan chiqib ketardi.
    <div className="flex flex-row-reverse flex-wrap items-start gap-6 max-md:flex-col max-md:flex-nowrap max-md:items-stretch max-md:gap-4">
      <div className="flex min-w-0 flex-[2_1_340px] flex-col gap-6 max-md:contents">{side}</div>
      <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-6 max-md:contents">{main}</div>
    </div>
  );

  const renderDefault = (detail: OrderDetail) =>
    renderColumns({
      side: (
        <>
          <div
            className={cx(
              "grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-6 max-md:gap-4",
              PHONE_ORDER.contact,
            )}
          >
            <CustomerCard
              order={detail}
              canOpenProfile={canOpenProfiles}
              edit={access.customerEdit}
              locked={access.destinationLocked}
              lockDescribedBy={lockIds.destination}
              showLockHint={access.showCustomerLockHint}
              onEdit={() => setEditing("customer")}
            />
            <AddressCard
              order={detail}
              editable={access.canEditOrderFull}
              locked={access.destinationLocked}
              lockDescribedBy={lockIds.destination}
              onEdit={() => setEditing("address")}
            />
          </div>
          {access.showFinance ? (
            <PaymentCard order={detail} hideMarketMoney={hidesMarketMoney(role)} className={PHONE_ORDER.payment} />
          ) : null}
          {meta(PHONE_ORDER.meta)}
          <OrderQrCard order={detail} className={PHONE_ORDER.qr} />
        </>
      ),
      main: (
        <>
          <ProductsCard
            order={detail}
            editable={access.canEditOrderFull}
            locked={access.productsLocked}
            lockReason={access.productsLockReason}
            lockDescribedBy={lockIds.products}
            onEdit={() => setEditing("order")}
            className={PHONE_ORDER.products}
          />
          {proofs}
          {tracking(detail)}
        </>
      ),
    });

  const renderMarket = (detail: OrderDetail) =>
    renderColumns({
      side: (
        <>
          <div
            className={cx(
              "grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-6 max-md:gap-4",
              PHONE_ORDER.contact,
            )}
          >
            <CustomerCard order={detail} variant="market" />
            <AddressCard order={detail} showDelivery />
          </div>
          <PaymentCard order={detail} audience="market" className={PHONE_ORDER.payment} />
          {meta(PHONE_ORDER.meta)}
          <OrderQrCard order={detail} className={PHONE_ORDER.qr} />
        </>
      ),
      main: (
        <>
          <ProductsCard order={detail} showDelivery={false} className={PHONE_ORDER.products} />
          {proofs}
          {tracking(detail)}
        </>
      ),
    });

  const renderCourier = (detail: OrderDetail) => (
    <div className="flex flex-row-reverse flex-wrap items-start gap-x-6 gap-y-4">
      <div className="flex min-w-0 flex-[2_1_340px] flex-wrap content-start gap-4">
        <CourierPaymentCard order={detail} className="min-w-0 flex-[1_1_300px]" />
        <CourierContactCard order={detail} locked={access.destinationLocked} className="min-w-0 flex-[1_1_300px]" />
        {meta("basis-full")}
      </div>
      <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-4">
        <CourierProductsCard order={detail} locked={access.productsLocked} lockReason={access.productsLockReason} />
        {proofs}
        {tracking(detail, "courier")}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <DetailHeader
        orderId={orderId}
        order={order}
        layout={access.layout}
        onBack={handleBack}
        backLabel={newOrdersBackLabel}
        actions={access.layout === "market" ? printMenu : headerActions}
        handoverMethod={handoverMethod}
        handoverAt={handoverAt}
        // vncdmXOy: AI bilan yaratilgan buyurtma — «AI izi» (faqat superadmin/admin; iz topilmasa qator yo'q).
        aiTrace={access.layout === "default" ? <OrderAiTraceRow orderId={orderId} order={order} role={role} /> : null}
        showFinance={access.showFinance}
      />

      {order ? (
        <DetailAlerts
          layout={access.layout}
          pendingApproval={pendingApproval}
          adminDecision={adminDecisionApproval ? { approval: adminDecisionApproval, onDecided: refreshTracking } : null}
          productsLocked={access.productsLocked}
          productsLockReason={access.productsLockReason}
          destinationLocked={access.destinationLocked}
          regionalWarehouse={access.regionalWarehouse}
          canEditCustomer={access.canEditCustomer}
          parentOrderId={parentOrderId}
          editOpen={editOpen}
          marketListHref={isNewOrdersRoute && access.layout === "market" ? `/new-orders/${marketId}` : null}
          lockReason={lockReason}
          replacement={replacement}
          rollbackBlockedReason={access.rollbackBlockedReason}
          readOnly={access.readOnly}
        />
      ) : null}

      {/* Bekor / qaytgan buyurtma: «posilka qayerda» — ikkala ekranda birinchi blok (ega 2026-12-16, 1-bosqich). */}
      {order && access.layout !== "courier" ? returnPathCard : null}

      <QueryBoundary
        query={{ ...orderQuery, data: order }}
        keepPreviousData={false}
        loading={<DetailSkeleton />}
        // D-13: bo'sh javob va 404 — «Buyurtma topilmadi» («Buyurtmalarga qaytish»); boshqa xato — «Qayta urinish».
        empty={<DetailNotFound orderId={orderId} backTo={notFoundBackTo} backLabel={notFoundBackLabel} />}
        error={(error, retry) => (
          <DetailErrorState
            orderId={orderId}
            backTo={notFoundBackTo}
            backLabel={notFoundBackLabel}
            error={error}
            onRetry={retry}
          />
        )}
        size="page"
      >
        {(detail) =>
          access.layout === "courier"
            ? renderCourier(detail)
            : access.layout === "market"
              ? renderMarket(detail)
              : renderDefault(detail)
        }
      </QueryBoundary>

      {/* Tahrirlash oynalari — har biri o'zi saqlaydi va natijani aytadi; ruxsat (rol, qulf) — sahifada. */}
      {access.canEditCustomer ? (
        <EditCustomerDialog open={editing === "customer"} order={order} onClose={closeEdit} />
      ) : null}
      {access.canEditOrderFull ? (
        <>
          <EditAddressDialog open={editing === "address"} order={order} onClose={closeEdit} />
          <EditOrderDialog open={editing === "order"} order={order} onClose={closeEdit} />
        </>
      ) : null}

      <SellModal
        order={actionOrder}
        open={isSellOpen}
        onClose={closeSellModal}
        onSell={handleSell}
        onPartlySell={handlePartlySell}
        error={sellErrorMessage}
        isLoading={SellOrder.isPending || PartlySellOrder.isPending}
        awaitingApproval={isApprovalRequested}
        variant="manager"
      />
      <CancelModal
        order={actionOrder}
        open={isCancelOpen}
        onClose={closeCancelModal}
        onCancel={handleCancel}
        error={cancelErrorMessage}
        isLoading={CancelOrder.isPending}
        awaitingApproval={isApprovalRequested}
        variant="manager"
      />
      <RollbackOrderDialog {...rollback.dialogProps} variant="manager" ledgerNote={role === "superadmin"} />

      {/* Faqat ochilganda mount — yopiq oyna so'rov hook'larini yaratmaydi. */}
      {isInitiateReturnOpen && order ? (
        <InitiateReturnModal
          open
          orderId={order.id}
          onClose={() => setIsInitiateReturnOpen(false)}
          onDone={refreshTracking}
        />
      ) : null}
      {isMarkReturnedOpen && order ? (
        <MarkReturnedModal
          open
          orderId={order.id}
          marketId={order.market_id != null ? String(order.market_id) : null}
          // Skan auditi #43: admin market uchun QR talabini o'chirgan bo'lsa — QR so'ralmaydi.
          qrRequired={
            (order.market as { cancelled_handover_qr_required?: boolean | null } | null | undefined)
              ?.cancelled_handover_qr_required !== false
          }
          onClose={() => setIsMarkReturnedOpen(false)}
          onDone={refreshTracking}
        />
      ) : null}
      {/* Ochiq oyna 409 dan keyin buyurtma yangilanib `canAssignOperator` o'chsa ham xabar bilan turadi. */}
      {isAssignOperatorOpen && order && orderMarketId ? (
        <AssignOperatorDialog
          open
          orderId={order.id}
          orderNumber={orderMeta?.orderNumber}
          marketId={orderMarketId}
          role={role}
          onClose={() => setIsAssignOperatorOpen(false)}
          onDone={refreshTracking}
        />
      ) : null}
    </div>
  );
};

export default memo(NewOrderUpdate);
