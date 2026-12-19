import type { RootState } from "../../../../app/config/store";
import { readFulfillmentSource } from "../../../../entities/order";
import { isCourierHeldOrder } from "../../../../entities/orders/custody";
import {
  hasCancelPost,
  isCancelledSentOrder,
  resolveRollbackAvailability,
} from "../../../../entities/orders/rollbackEligibility";
import { canRollbackOrderStatus } from "../../../../entities/orders/rollbackTarget";
import { canInitiateReturn, canMarkReturnedToMarket } from "../../../../features/order-return";
import { isMarketSideRole } from "../../../../entities/user/lib/role";
import {
  areOrderProductsLocked,
  canRunCourierAction,
  isOrderSentToBranch,
  isRegionalWarehouseOrder,
  normalizeOrderStatus,
  productsLockReasonOf,
} from "../newOrderUpdateRules";
import type { OrderDetail } from "./orderDetailModel";

/**
 * BUYURTMA TAFSILOTI — kim nimani ko'radi va o'zgartira oladi (sof funksiyalar, testlanadi).
 *
 * Qoidalar avvalgi sahifadagidek (fix3 / fix3b FE-ORD-12, LC-04):
 *  - mijoz (PATCH /users/:id) — faqat superadmin / admin;
 *  - manzil va buyurtma/mahsulotlar (PATCH /orders/:id/full) — superadmin / admin / registrator / menejer;
 *  - HQ qabul qilgach mahsulot va summa qulflanadi; filialga jo'natilgach mijoz va manzil ham;
 *    viloyat ombori buyurtmasi (hfkhYrGk №4) HQ'dan o'tmaydi — u yaratilishidanoq (RECEIVED) qulf, sababi «omborda
 *    band qilingan» (`productsLockReason: "warehouse"`); Markaziy ombor (`warehouse.kind: HQ`) — HQ'da qabul, «hq»;
 *    ega 2026-11-13: HQ xodimi ombordan yaratgani `new` — u ham yaratilishidanoq qulf, sababi «omborda band qilingan»;
 *  - sotish / bekor qilish — faqat REGIONAL · HYBRID menejeri VA uning per-menejer
 *    `can_sell_cancel` bayrog'i yoqilgan bo'lsa (ro'yxatdagi `canUseManagerTableActions` bilan
 *    AYNI qoida; backend sotish/bekorni baribir 403 bilan to'sadi);
 *  - qaytarish (BE #738) — server maydoni `rollback.allowed` (filial turi, `can_sell_cancel`, holat shartlari
 *    e'tiborsiz); rad etilgan bo'lsa sababi (`rollback.message`) sahifada; maydon noma'lum (`null` / eski backend) —
 *    avvalgi qoida (superadmin — holat bo'yicha, hududiy menejer — sotilgan / bekor, jo'natilmagan bekor).
 *
 * Ko'rinish maketlar bo'yicha: market va kuryer — faqat o'qish (tahrirlash tugmasi umuman yo'q);
 * market operatori (MO-3; maket yo'q — eng yaqini `market-orders-detail`) — market ko'rinishi, faqat o'qish:
 * tahrirlash, sotish / bekor, qaytarish va marketga topshirish yo'q; «Kuzatuv» va «Qaytarish yo'li» ham yo'q
 * (`GET orders/:id/tracking` — `@Roles` da MARKET_OPERATOR yo'q, 403);
 * registratorda mijoz tugmasi o'chiq (sababi bilan), menejerda tugma yo'q, faqat izoh
 * (`*-orders-detail` maketlari).
 *
 * Logist (ega 2026-12-19 «Ha, ko'ra olsin»; maket yo'q — eng yaqini `manager-orders-detail`) — umumiy ko'rinish, FAQAT
 * O'QISH (`readOnly`): sarlavhada hech qanday amal (chop etish ham) yo'q, tahrir yo'q, qulf izohlari o'rnida bitta
 * «Faqat ko'rish uchun». Moliya yopiq (ega LG-S1, `showFinance: false`): «To'lov» kartasi, pul holati va qo'shimcha
 * xarajat belgilari, kutilayotgan tasdiq ogohlantirishi yo'q — backend ham logistga pul maydonlarini bermaydi.
 * Dalillar yo'q (`canViewProofs`): `files/:key/content` logistga 403. Doira serverda: `GET /orders/:id` va
 * `/tracking` logistni o'z viloyatlariga cheklaydi (4BftLLnc, boshqasi — 403).
 *
 * O'chirish (hfkhYrGk №6; backend `DELETE /orders/:id` — `received` ni faqat SUPERADMIN o'chiradi, ombor buyurtmasida
 * band ham bo'shaydi): faqat superadmin, faqat ombor buyurtmasi (`fulfillment_source: WAREHOUSE`), `received` va kuryerga
 * berilmagan (`holder_type` ≠ COURIER). Boshqa buyurtmalarga kengaytirilmagan — yetishmagan yo'l faqat shu edi.
 */

export type OrderPageBranchType = "HQ" | "PICKUP" | "REGIONAL" | "HYBRID";

const BRANCH_TYPES = new Set<OrderPageBranchType>(["HQ", "PICKUP", "REGIONAL", "HYBRID"]);

/** Joriy foydalanuvchi filiali turi — profil javobining har xil shakllaridan. */
export const getOrderPageBranchType = (user: RootState["user"]["user"]): OrderPageBranchType | null => {
  const raw = user as
    | {
        branch_type?: string | null;
        branch?: {
          type?: string | null;
          branch_type?: string | null;
          branch?: { type?: string | null; branch_type?: string | null } | null;
        } | null;
      }
    | null
    | undefined;

  const normalize = (value: unknown): OrderPageBranchType | null => {
    if (typeof value !== "string") return null;
    const upper = value.toUpperCase() as OrderPageBranchType;
    return BRANCH_TYPES.has(upper) ? upper : null;
  };

  return (
    normalize(raw?.branch?.branch?.type) ??
    normalize(raw?.branch?.branch?.branch_type) ??
    normalize(raw?.branch?.type) ??
    normalize(raw?.branch?.branch_type) ??
    normalize(raw?.branch_type) ??
    null
  );
};

/**
 * Menejerning sotish/bekor/qaytarish ruxsati (`can_sell_cancel`, superadmin/admin yoqadi,
 * default — yo'q). Redux `User` tipida bu maydon yo'q, shuning uchun cast bilan o'qiladi.
 */
export const getUserCanSellCancel = (user: RootState["user"]["user"]): boolean =>
  Boolean((user as { can_sell_cancel?: boolean } | null | undefined)?.can_sell_cancel);

/** Sahifa ko'rinishi: `courier` va `market` — o'z maketlari, qolganlar — umumiy. */
export type OrderDetailLayout = "default" | "market" | "courier";

/**
 * Mijoz kartasidagi tahrirlash tugmasi:
 *  - `button` — superadmin / admin (filialga jo'natilgach o'chiq);
 *  - `disabled` — registrator: o'chiq tugma + sabab (`registrator-orders-detail`);
 *  - `hidden` — menejer (`manager-orders-detail`), market, kuryer: tugma yo'q.
 */
export type CustomerEditMode = "button" | "disabled" | "hidden";

export interface OrderDetailAccess {
  layout: OrderDetailLayout;
  canEditCustomer: boolean;
  canEditOrderFull: boolean;
  customerEdit: CustomerEditMode;
  /** Mijoz kartasida «faqat admin yoki superadmin» izohi (registrator, menejer). */
  showCustomerLockHint: boolean;
  productsLocked: boolean;
  /**
   * Mahsulot qulfi sababi (matn uchun): `hq` — «HQ qabul qilgandan keyin …», `warehouse` — viloyat ombori buyurtmasi,
   * mahsulot omborda band qilingan (hfkhYrGk №4; `warehouse.kind` yo'q bo'lsa ham viloyat deb olinadi).
   */
  productsLockReason: ProductsLockReason;
  destinationLocked: boolean;
  /** XnnpmbBO: viloyat ombori buyurtmasi — qulf matnlari «ombordan jo'natilgan» (filialga emas). */
  regionalWarehouse: boolean;
  isRegionalManager: boolean;
  /**
   * «Bekor qilish» (va «Sotish», agar `canSell`) — `can_sell_cancel` yoqilgan menejer, WAITING va: post_id bor, yoki
   * buyurtma filialda (kuryer qo'lida emas) — H06, BE #939.
   */
  canUseCourierActions: boolean;
  /** fix3b LC-04: kuryer qo'lidagi buyurtmani menejer sotmaydi (backend 400). */
  canSell: boolean;
  canRollback: boolean;
  /**
   * Qaytarib bo'lmasligining server sababi (`rollback.message`; masalan «Faqat superadmin qaytara oladi») — sarlavha
   * ostida izoh. Ruxsat bor, maydon noma'lum, rol / holat umuman qaytarilmaydigan (`NOT_ALLOWED_ROLE`,
   * `STATUS_NOT_ROLLBACKABLE`) yoki kuryer / market ko'rinishi — `null`.
   */
  rollbackBlockedReason: string | null;
  canStartReturn: boolean;
  canHandOverReturn: boolean;
  /**
   * «Kuzatuv» (tarix) va undan quriladigan «Qaytarish yo'li» — `GET orders/:id/tracking`. Market operatorida yo'q
   * (backend `@Roles` — MARKET_OPERATOR'siz, 403; MO-3).
   */
  canViewTracking: boolean;
  /** Bekor qilingan buyurtmaning QR sahifasi (`/new-orders/cancelled/:marketId`) — faqat market egasi (MO-3). */
  canOpenCancelledQr: boolean;
  /** «O'chirish» — superadmin, qabul qilingan (kuryerga berilmagan) ombor buyurtmasi (hfkhYrGk №6). */
  canDelete: boolean;
  /** Faqat ko'rish (logist): sarlavhada amal yo'q (chop etish ham), qulf izohlari o'rnida «Faqat ko'rish uchun». */
  readOnly: boolean;
  /** «To'lov» kartasi, pul holati / qo'shimcha xarajat belgilari, tasdiq ogohlantirishi (logistda yo'q — LG-S1). */
  showFinance: boolean;
  /** Kuryer dalillari (`files/:key/content` — logistga 403). */
  canViewProofs: boolean;
}

export type ProductsLockReason = "hq" | "warehouse";

const normalizeRole = (role: string | null | undefined) => (role ?? "").trim().toLowerCase();

/**
 * H06 (BE #939 `assertOrderPostForSaleOrCancel`): pochtasiz `waiting` — faqat filial qo'lida (`holder_type = BRANCH`)
 * va kuryerda emas. HQ / MARKET / bo'sh holder — backend 400 «Buyurtma hech qaysi pochtada emas».
 */
const isPostlessBranchWaitingOrder = (order: OrderDetail | null): boolean =>
  Boolean(order) &&
  normalizeOrderStatus(order?.status ?? "") === "waiting" &&
  String(order?.holder_type ?? order?.holderType ?? "").trim().toUpperCase() === "BRANCH" &&
  !isCourierHeldOrder(order);

/** Superadmin o'chira oladigan ombor buyurtmasi: `received`, kuryer qo'lida emas (backend: kuryerdagisi ON_THE_ROAD). */
const isDeletableWarehouseOrder = (order: OrderDetail | null): boolean =>
  Boolean(order) &&
  readFulfillmentSource(order).fromWarehouse &&
  normalizeOrderStatus(order?.status ?? "") === "received" &&
  String(order?.holder_type ?? "").toUpperCase() !== "COURIER";

export const getOrderDetailAccess = ({
  role: rawRole,
  branchType,
  canSellCancel = false,
  order,
}: {
  role: string | null | undefined;
  branchType: OrderPageBranchType | null;
  /** Menejerning `can_sell_cancel` bayrog'i (`getUserCanSellCancel`); berilmasa — ruxsat yo'q. */
  canSellCancel?: boolean;
  order: OrderDetail | null;
}): OrderDetailAccess => {
  const role = normalizeRole(rawRole);
  const layout: OrderDetailLayout = role === "courier" ? "courier" : isMarketSideRole(role) ? "market" : "default";
  const isMarketOperator = role === "market_operator";
  const readOnly = role === "logist";
  const canEditCustomer = role === "superadmin" || role === "admin";
  const canEditOrderFull = canEditCustomer || role === "registrator" || role === "manager";
  const isRegionalManager = role === "manager" && (branchType === "REGIONAL" || branchType === "HYBRID");
  const canManagerSellCancel = isRegionalManager && canSellCancel;
  // H06 (ega 2026-12-16 «Ha, sota ham olsin», BE #939): filial qo'lidagi (BRANCH, kuryerda emas) pochtasiz `waiting`
  // buyurtmani ham menejer sotadi va bekor qiladi — ro'yxatdagi amallar bilan bir xil. Kuryer qo'lidagisi — faqat
  // pochta bilan (backend 400 «Buyurtma hech qaysi pochtada emas»).
  const canUseCourierActions =
    canManagerSellCancel && (canRunCourierAction(order) || isPostlessBranchWaitingOrder(order));
  // Ortga qaytarish (y2RarzlT). Zaxira (maydon noma'lum): superadmin — sotilgan, bekor, yopilgan, to'langan, qisman
  // to'langan; hududiy menejer (`can_sell_cancel`) — sotilgan, bekor (jo'natilgan bekor posilka — yo'q).
  const rollback = resolveRollbackAvailability(order, () =>
    Boolean(order) &&
    !isCancelledSentOrder(order) &&
    ((role === "superadmin" && canRollbackOrderStatus("superadmin", order?.status)) ||
      (canManagerSellCancel && canRollbackOrderStatus("manager", order?.status) && !hasCancelPost(order))),
  );
  // Tugma faqat umumiy ko'rinishda (kuryer / market sarlavhasida amallar yo'q); logistda — hech qanday amal.
  const actionable = layout === "default" && !readOnly;
  const canRollback = actionable && rollback.allowed;

  return {
    layout,
    canEditCustomer,
    canEditOrderFull,
    customerEdit: canEditCustomer ? "button" : role === "registrator" ? "disabled" : "hidden",
    showCustomerLockHint: role === "registrator" || role === "manager",
    productsLocked: areOrderProductsLocked(order),
    productsLockReason: productsLockReasonOf(order),
    destinationLocked: Boolean(order && isOrderSentToBranch(order)),
    regionalWarehouse: isRegionalWarehouseOrder(order),
    isRegionalManager,
    canUseCourierActions,
    canSell: canUseCourierActions && !isCourierHeldOrder(order),
    canRollback,
    rollbackBlockedReason: actionable && !rollback.allowed ? rollback.reason : null,
    canStartReturn: !readOnly && canInitiateReturn(rawRole, order),
    canHandOverReturn: !readOnly && canMarkReturnedToMarket(rawRole, order),
    canViewTracking: !isMarketOperator,
    canOpenCancelledQr: role === "market",
    canDelete: role === "superadmin" && isDeletableWarehouseOrder(order),
    readOnly,
    showFinance: !readOnly,
    canViewProofs: !readOnly,
  };
};

/** Qulf ogohlantirishlarining id'lari — o'chiq «Tahrirlash» tugmalari `aria-describedby` bilan bog'lanadi. */
export const LOCK_ALERT_ID = {
  products: "products-lock",
  all: "edit-lock",
  destination: "destination-lock",
} as const;

/** Qaysi qulf ogohlantirishi chiqadi (va tugmalar qaysi id'ga bog'lanadi). */
export const getLockAlertIds = (productsLocked: boolean, destinationLocked: boolean) => {
  if (productsLocked && destinationLocked) return { products: LOCK_ALERT_ID.all, destination: LOCK_ALERT_ID.all };
  return {
    products: productsLocked ? LOCK_ALERT_ID.products : undefined,
    destination: destinationLocked ? LOCK_ALERT_ID.destination : undefined,
  };
};
