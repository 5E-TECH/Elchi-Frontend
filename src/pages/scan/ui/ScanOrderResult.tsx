// dizayn-v2: superadmin-scan-result, manager-scan-result, registrator-scan-result, courier-scan-order-detail
import { Suspense, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  Calendar,
  Check,
  ChevronRight,
  CircleCheck,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Info,
  MapPin,
  MessageSquare,
  Package,
  Store,
  Tag,
  TriangleAlert,
  Truck,
  Usb,
  X,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { hidesMarketMoney } from "../../../entities/order/model/marketMoney";
import { Link, useNavigate } from "react-router-dom";
import type { RootState } from "../../../app/config/store";
import { canViewDispatchPage } from "../../../app/lib/access";
import {
  addToDispatchBasket,
  getDispatchStatusBlock,
  normalizeDispatchOrder,
  useDispatchBasketScope,
} from "../../../features/dispatch-basket";
import {
  CallCustomerButton,
  isWaitingWithCourier,
  orderDisplayStatus,
  OrderStatusBadge,
  ReplacementTag,
} from "../../../entities/order";
import { ExtraCostRequestTag } from "../../../entities/orders/ui/ExtraCostRequestTag";
import { copyToClipboard } from "../../../shared/lib/clipboard";
import { cx } from "../../../shared/lib/cx";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import {
  CURRENCY_LABEL,
  formatMoneyLocalized,
  formatNumberLocalized,
  resolveMoneyLanguage,
} from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  Card,
  IconButton,
  Pressable,
  SkeletonLines,
  buttonClasses,
} from "../../../shared/ui/primitives";
import { buildTrackingContext, type OrderDetail } from "../../new_orders/components/detail/orderDetailModel";
import {
  canAdminDecideExtraCost,
  readPendingExtraCostDecision,
} from "../../new_orders/components/detail/extraCostDecisionModel";
import { getBackendErrorMessage, invalidateAfterScanAction, scanAssignOrder } from "../lib/scanResource";
// Modul yo'li bilan: `features/tg-scan` indeksi Mini App UI'sini ham olib keladi.
import { isAssignRetryable } from "../../../features/tg-scan/model/scanError";
import { playScanFeedback } from "../../../shared/lib/scanner/feedback";
import { getCourierScanAction } from "../model/courierReceive";
import { DISPATCH_ROUTE, orderDetailRoute, SCANNER_ROUTE } from "../model/routes";
import { scanModeState } from "../model/scanModes";
import {
  buildScanOrderView,
  getCourierTakeState,
  getManagerScanActions,
  hasAnyManagerAction,
  type ManagerScanActions,
  type ScanOrderView,
  type ScanRoleKind,
} from "../model/scanOrderView";
import { useOrderDetailAccessRules } from "../model/useOrderDetailAccessRules";
import { useIsBelowLg, useIsBelowMd } from "../model/useViewport";
import { ScanActionCard } from "./ScanActionCard";
import { ScanAlert } from "./ScanAlert";
import { ScanAgainLink, ScanResultHeader } from "./ScanResultHeader";
import { ScanStickyBar } from "./ScanStickyBar";
import { lazy } from "../../../shared/lib/lazy";
import LazyOverlay from "../../../shared/ui/LazyOverlay";
import { orderNumberFromId } from "../../../shared/lib/orderNumber";

/** Og'ir qismlar alohida chunk'da: kuryer telefoni tarix va sotish/bekor oynalarini yuklamaydi (spec G3 §8). */
const ScanTrackingCard = lazy(() => import("./ScanTrackingCard"));
/** Superadmin / admin: qo'shimcha xarajat qarori (tasdiq va rad etish oynalari bilan) — faqat kerak bo'lganda. */
const ScanExtraCostDecisionCard = lazy(() => import("./ScanExtraCostDecisionCard"));
const ManagerOrderDialogs = lazy(() => import("./ManagerOrderDialogs"));

type ScanOrderResultProps = {
  order: OrderDetail;
  /** Skanerlangan (normallashtirilgan) token — «Kuryerga biriktirish» buyurtmani shu token bilan savatga qo'yadi. */
  token: string;
  roleKind: ScanRoleKind;
  /** Sarlavha ostidagi xabar (USB skaner bilan yaroqsiz QR o'qildi). */
  topNotice?: ReactNode;
  /** Menejer amali yoki kuryer «O'zimga olish»i bajarildi — skan so'rovi qayta olinadi. */
  onChanged: () => void;
  /** Sotish / bekor oynasi ochiq — sahifaning USB skaneri to'xtaydi (oynadagi amal uzilmasin). */
  onDialogOpenChange: (open: boolean) => void;
};

type ResultMessage = { tone: "success" | "error"; text: string };

const LIST_ITEM = "flex min-h-14 items-center gap-3 border-b border-border px-4 py-3 last:border-b-0";
const STAT_ICON =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-sunken text-text-muted";

/**
 * Buyurtma allaqachon shu kuryerda yoki boshqa kuryerda (6qypMFeT) — «O'zimga olish» faol emas, sababi yonida.
 * Matnlar maket `courier-scan-other-courier` dan («Boshqa kuryerga biriktirilgan», «Bu buyurtmani o'zingizga
 * ololmaysiz…»); «Allaqachon sizda» — universal skanerning «O'zimga olish» natijasi bilan bir xil ma'no.
 */
const CourierTakeNotice = ({ state, courierName }: { state: "mine" | "other"; courierName: string | null }) => {
  const { t } = useTranslation("scan");
  return state === "mine" ? (
    <ScanAlert tone="success" icon={CircleCheck} title={t("courier.alreadyMine")} role="status" data-testid="courier-take-mine">
      {t("courier.alreadyMineText")}
    </ScanAlert>
  ) : (
    <ScanAlert
      tone="danger"
      icon={TriangleAlert}
      title={courierName ? t("courier.otherCourier", { name: courierName }) : t("courier.otherCourierUnknown")}
      role="status"
      data-testid="courier-take-other"
    >
      {t("courier.otherCourierText")}
    </ScanAlert>
  );
};

const ResultAlert = ({ result }: { result: ResultMessage }) => (
  <ScanAlert
    tone={result.tone === "success" ? "success" : "danger"}
    icon={result.tone === "success" ? CircleCheck : TriangleAlert}
    title={result.text}
    role={result.tone === "success" ? "status" : "alert"}
  />
);

/**
 * «O'zimga olish» (P1b) — faqat kuryer: `POST orders/scan-assign { qr_token }`. COURIER-SCAN (ega, 2026-11-17):
 * skan = qabul — buyurtma darhol «Kutilmoqda» va kuryerda; muvaffaqiyat → ovoz, xabar va skan so'rovi qayta olinadi:
 * shu sahifaning o'zida «Sotish» / «Bekor qilish» ochiladi (ilgari 1,5 s dan keyin `/scan` ga qaytardi; savol 6
 * sukuti). Xato → ovoz va backend matni SO'ZMA-SO'Z (u aniq sababni aytadi: «boshqa kuryerga biriktirilgan», «HQ da
 * qabul qilinmagan», «kelmagan deb belgilangan» — maket `courier-scan-other-courier`).
 */
const useCourierAssign = (token: string, onAssigned: () => void) => {
  const { t } = useTranslation("scan");
  const queryClient = useQueryClient();
  const [result, setResult] = useState<ResultMessage | null>(null);
  const mutation = useMutation({
    mutationFn: () => scanAssignOrder(token),
    // skan auditi #59: gateway 504 / vaqt tugashi — logistika odatda biriktirib bo'lgan; o'sha so'rov darhol bir marta
    // qayta yuboriladi (backend idempotent — «allaqachon sizda» ham muvaffaqiyat: «Biriktirildi»).
    retry: (failureCount, error) => failureCount < 1 && isAssignRetryable(error),
    retryDelay: 0,
    onSuccess: () => {
      // Buyurtma kuryerga o'tdi (filial qabuli ham) — ro'yxatlar, pochta va paketlar eskirmasin (6qypMFeT).
      void invalidateAfterScanAction(queryClient);
      void playScanFeedback("success", undefined, undefined, { voice: "assigned" });
      setResult({ tone: "success", text: t("courier.assignSuccess") });
      onAssigned();
    },
    onError: (error) => {
      void playScanFeedback("error");
      setResult({ tone: "error", text: getBackendErrorMessage(error) ?? t("courier.assignError") });
    },
  });
  return { mutation, result };
};

/** Market tasdig'i kutilmoqda (202, GykuOz8f) — shu sessiyada sotish / bekor yashirin. */
const CourierApprovalAlert = () => {
  const { t } = useTranslation("scan");
  return (
    <ScanAlert tone="warning" icon={Clock} role="status" title={t("courier.approvalPending")} data-testid="courier-approval-pending">
      {t("courier.approvalPendingText")}
    </ScanAlert>
  );
};

/* ─── Kartalar ──────────────────────────────────────────────────────────── */

const MetaItem = ({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <dt className="inline-flex items-center gap-1.5 text-xs text-text-muted">
      <Icon size={14} aria-hidden="true" className="shrink-0" />
      {label}
    </dt>
    <dd className="m-0 min-w-0 font-semibold wrap-break-word text-text">{children}</dd>
  </div>
);

const SummaryCard = ({
  view,
  order,
  staff,
  hideMarketMoney,
}: {
  view: ScanOrderView;
  order: OrderDetail;
  staff: boolean;
  /** D5NxxpJW: menejer / filial / registrator — «To'langan» (marketga) yo'q, backend ham yubormaydi. */
  hideMarketMoney: boolean;
}) => {
  const { t, i18n } = useTranslation("scan");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const isPhone = useIsBelowMd();
  const titleId = useId();
  const date = view.createdAt ? formatDateTimeLocalized(view.createdAt, { language }) : null;
  const deliveryLabel = view.delivery ? t(view.delivery === "home" ? "order.deliveryHome" : "order.deliveryCenter") : null;
  // Maket: telefonda ma'lumot qatori yashirin, yetkazish turi badge bo'lib holat yonida (kuryer, menejer);
  // xodimlar maketida (`superadmin-scan-result`) «To'langan» telefonda ham ko'rinadi.
  const showMeta = !isPhone || staff;

  return (
    <Card padding="md" aria-labelledby={titleId} bodyClassName="flex flex-col gap-3">
      <h2 id={titleId} className="sr-only">
        {t("order.summary")}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <span className="sr-only">{t("statusLabel")}</span>
        {/* COURIER-SCAN: kuryerdagi tayyor buyurtma — «Kuryerda» (faqat shu holatda yozuv beriladi: bekor bosqichi
            belgisi bu sahifada chizilmaydi). */}
        {/* BE #936: omborga qaytgan — «Omborga qaytdi» (`display_status`). */}
        <OrderStatusBadge
          status={orderDisplayStatus(order)}
          order={isWaitingWithCourier(view.status, order) ? order : undefined}
        />
        {/* lQjt6sKP: almashtirish — kuryer yangisini topshirib, eskisini mijozdan oladi. */}
        <ReplacementTag order={order} />
        {/* SPEC v2: qo'shimcha xarajat so'rovi (kutilmoqda / tasdiqlangan / rad etildi). */}
        <ExtraCostRequestTag order={order} showDecided />
        {!showMeta && deliveryLabel ? (
          <>
            <span className="sr-only">{t("order.deliveryLabel")}</span>
            <Badge>{deliveryLabel}</Badge>
          </>
        ) : null}
        {date ? (
          <span className="ml-auto inline-flex items-center gap-1 whitespace-nowrap text-[13px] text-text-muted">
            <Calendar size={16} aria-hidden="true" />
            <span className="sr-only">{t("dateLabel")}</span>
            {date}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-[13px] font-semibold text-text-muted">{t("total")}</span>
        <span className="text-[28px] leading-9 font-bold tracking-[-.01em] text-text">
          {formatMoneyLocalized(view.total, { language, withCurrency: false })}
          <span className="ml-1 text-sm font-semibold tracking-normal text-text-muted">
            {CURRENCY_LABEL[resolveMoneyLanguage(language)]}
          </span>
        </span>
      </div>
      {showMeta ? (
        <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-x-4 gap-y-3 border-t border-border pt-3">
          <MetaItem icon={Store} label={t("order.sender")}>
            {view.marketName ?? "—"}
          </MetaItem>
          <MetaItem icon={Truck} label={t("order.delivery")}>
            {deliveryLabel ?? "—"}
          </MetaItem>
          <MetaItem icon={Package} label={t("order.products")}>
            {t("quantity", { count: view.items.length, value: formatNumberLocalized(view.items.length, { language }) })}
          </MetaItem>
          {staff ? (
            <>
              {hideMarketMoney ? null : (
                <MetaItem icon={Banknote} label={t("order.paid")}>
                  {formatMoneyLocalized(view.paid, { language })}
                </MetaItem>
              )}
              <MetaItem icon={Calendar} label={t("order.created")}>
                {date ?? "—"}
              </MetaItem>
            </>
          ) : null}
        </dl>
      ) : null}
    </Card>
  );
};

const CustomerCard = ({ view }: { view: ScanOrderView }) => {
  const { t } = useTranslation("scan");
  const isPhone = useIsBelowMd();
  const name = view.customerName || "—";
  const phone = formatPhone(view.customerPhone);

  return (
    <Card
      padding="none"
      title={isPhone ? undefined : t("order.customerTitle")}
      aria-label={isPhone ? t("order.customerTitle") : undefined}
    >
      <ul className="m-0 flex list-none flex-col p-0">
        <li className={LIST_ITEM}>
          <span
            aria-hidden="true"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-avatar text-[13px] font-bold text-on-avatar"
          >
            {view.initials}
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold wrap-break-word text-text">
              <span className="sr-only">{t("order.customerLabel")}</span>
              {name}
            </div>
            <div className="whitespace-nowrap text-[13px] text-text-muted">{phone}</div>
            {view.customerPhones
              .filter((item) => item.extra)
              .map((item) => (
                <div
                  key={item.phone}
                  className="text-[13px] text-text-muted"
                  data-testid="scan-customer-extra-phone"
                >
                  <span className="text-text-subtle">{t("callMenu.extra", { ns: "ui" })}: </span>
                  {/* Butun qator `nowrap` 390 da kartadan chiqib ketardi — faqat raqam bo'linmaydi. */}
                  <span className="whitespace-nowrap tabular-nums">{formatPhone(item.phone)}</span>
                </div>
              ))}
          </div>
          {/* Raqam ikkita bo'lsa — «Qaysi raqamga?» menyusi (ega 2026-12-19). */}
          <CallCustomerButton
            phones={view.customerPhones}
            name={name}
            singleLabel={(text) => t("order.call", { name, phone: text })}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-action-soft text-action-fg transition-[background-color,color] duration-150 hover:bg-action hover:text-on-solid motion-reduce:transition-none"
          />
        </li>
        <li className={cx(LIST_ITEM, "items-start")}>
          <span className={STAT_ICON}>
            <MapPin size={20} aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-semibold wrap-break-word text-text">
              <span className="sr-only">{t("order.addressLabel")}</span>
              {view.place ?? "—"}
            </span>
            {view.address ? (
              <span className="text-[13px] wrap-break-word text-text-muted">{view.address}</span>
            ) : null}
          </div>
        </li>
        {view.comment ? (
          <li className={cx(LIST_ITEM, "items-start")}>
            <span className={STAT_ICON}>
              <MessageSquare size={20} aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-xs font-semibold uppercase tracking-[.05em] text-text-muted">{t("order.comment")}</span>
              <p className="text-[13px] wrap-break-word text-text">{view.comment}</p>
            </div>
          </li>
        ) : null}
      </ul>
    </Card>
  );
};

const ProductsCard = ({ view }: { view: ScanOrderView }) => {
  const { t, i18n } = useTranslation("scan");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const isPhone = useIsBelowMd();

  return (
    <Card
      padding="none"
      title={t("order.products")}
      actions={
        isPhone && view.marketName ? (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-text-muted">
            <Store size={16} aria-hidden="true" />
            <span className="sr-only">{t("order.senderMarket")}</span>
            {view.marketName}
          </span>
        ) : undefined
      }
    >
      <ul className="m-0 flex list-none flex-col p-0">
        {view.items.length === 0 ? (
          <li className={cx(LIST_ITEM, "text-[13px] text-text-muted")}>{t("order.noProducts")}</li>
        ) : (
          view.items.map((item) => (
            <li key={item.key} className={cx(LIST_ITEM, "min-h-0 py-2.5")}>
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-sunken text-text-muted">
                <Tag size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 font-semibold wrap-break-word text-text">{item.name}</span>
              <span className="whitespace-nowrap font-semibold text-text">
                {t("quantity", { count: item.quantity, value: formatNumberLocalized(item.quantity, { language }) })}
              </span>
            </li>
          ))
        )}
      </ul>
    </Card>
  );
};

const TrackingFallback = () => {
  const { t } = useTranslation("scan");
  return (
    <Card title={t("history.title")} description={t("history.subtitle")}>
      <SkeletonLines />
    </Card>
  );
};

/* ─── Menejer ───────────────────────────────────────────────────────────── */

const CourierHeldAlert = ({ name }: { name: string | null }) => {
  const { t } = useTranslation("scan");
  return (
    <ScanAlert
      tone="info"
      icon={Truck}
      role="status"
      title={name ? t("manager.courierHeld", { name }) : t("manager.courierHeldNoName")}
    >
      {t("manager.courierHeldText")}
    </ScanAlert>
  );
};

type ManagerPanelProps = {
  view: ScanOrderView;
  actions: ManagerScanActions;
  /**
   * Skanergacha yashirin hamkor posilkasi (Rizo qopi): `GET orders/:id` ataylab 404 — «Tafsilot» havolasi
   * yo'q (u «Buyurtma topilmadi» ochardi), o'rniga «qabul qilingandan keyin ochiladi» izohi.
   */
  intakeHidden: boolean;
  onSell: () => void;
  onCancel: () => void;
  onDispatch: () => void;
};

const ManagerAside = ({ view, actions, intakeHidden, onSell, onCancel, onDispatch }: ManagerPanelProps) => {
  const { t } = useTranslation("scan");
  const hints = [
    ...(intakeHidden ? [{ icon: FileText, text: t("manager.detailAfterIntake") }] : []),
    ...(actions.hasSellPermission ? [{ icon: Info, text: t("manager.rulesHint") }] : []),
    { icon: Usb, text: t("usbHint") },
  ];

  return (
    <ScanActionCard
      title={t("manager.title")}
      headerAction={
        intakeHidden ? undefined : (
          <Link to={orderDetailRoute(view.id)} className={buttonClasses({ variant: "ghost", size: "sm" })}>
            <ExternalLink size={16} aria-hidden="true" className="shrink-0" />
            {t("manager.detail")}
          </Link>
        )
      }
      text={actions.canSell ? t("manager.text") : null}
      hints={hints}
    >
      {actions.courierHeld ? <CourierHeldAlert name={view.courierName} /> : null}
      {actions.canSell ? (
        <Button size="lg" fullWidth leftIcon={Check} aria-haspopup="dialog" onClick={onSell}>
          {t("manager.sell")}
        </Button>
      ) : null}
      {actions.canDispatch ? (
        <Button variant="secondary" size="lg" fullWidth leftIcon={Truck} onClick={onDispatch}>
          {t("manager.dispatch")}
        </Button>
      ) : null}
      {actions.canCancel ? (
        <Button variant="danger-soft" size="lg" fullWidth leftIcon={X} aria-haspopup="dialog" onClick={onCancel}>
          {t("manager.cancel")}
        </Button>
      ) : null}
      {!actions.hasSellPermission && !actions.courierHeld ? (
        <p className="text-xs text-text-muted">{t("manager.noPermission")}</p>
      ) : null}
    </ScanActionCard>
  );
};

/** < 1024: «Boshqa amallar» kartasi (maket `manager-scan-result` planshet/telefon). */
const ManagerMoreCard = ({
  view,
  actions,
  intakeHidden,
  dispatchInList,
  onDispatch,
}: {
  view: ScanOrderView;
  actions: ManagerScanActions;
  /** Yashirin posilka: «Buyurtma tafsiloti» qatori yo'q (`ManagerPanelProps.intakeHidden`). */
  intakeHidden: boolean;
  /** «Kuryerga biriktirish» shu ro'yxatda (pastki panelda sotish/bekor bo'lsa). */
  dispatchInList: boolean;
  onDispatch: () => void;
}) => {
  const { t } = useTranslation("scan");
  const rowClass = cx(
    LIST_ITEM,
    "w-full text-left text-text transition-[background-color] duration-150 hover:bg-row-hover motion-reduce:transition-none",
  );
  const rowBody = (icon: LucideIcon, title: string, sub: string) => {
    const Icon = icon;
    return (
      <>
        <span className={STAT_ICON}>
          <Icon size={20} aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold text-text">{title}</span>
          <span className="text-[13px] text-text-muted">{sub}</span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-text-subtle" />
      </>
    );
  };

  const showDetailRow = !intakeHidden;
  const hasRows = dispatchInList || showDetailRow;
  const notes = [
    ...(intakeHidden ? [t("manager.detailAfterIntake")] : []),
    ...(!actions.hasSellPermission && !actions.courierHeld ? [t("manager.noPermission")] : []),
  ];

  return (
    <Card padding="none" title={t("manager.moreTitle")}>
      {hasRows ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {dispatchInList ? (
            <li className={cx(showDetailRow && "border-b border-border")}>
              <Pressable className={cx(rowClass, "border-b-0")} onClick={onDispatch}>
                {rowBody(Truck, t("manager.dispatch"), t("manager.dispatchSub"))}
              </Pressable>
            </li>
          ) : null}
          {showDetailRow ? (
            <li>
              <Link to={orderDetailRoute(view.id)} className={cx(rowClass, "border-b-0")}>
                {rowBody(FileText, t("manager.detailTitle"), t("manager.detailSub"))}
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}
      {notes.map((note, index) => (
        <p
          key={note}
          className={cx("px-4 py-3 text-xs text-text-muted", (hasRows || index > 0) && "border-t border-border")}
        >
          {note}
        </p>
      ))}
    </Card>
  );
};

/* ─── Sahifa ────────────────────────────────────────────────────────────── */

/**
 * Buyurtma natijasi — bitta tuzilma hamma rol uchun (spec G3 §2.2): sarlavha, «Holat va summa», «Mijoz va
 * manzil» + «Mahsulotlar» (≥ 1024 ikki ustun), o'ngda (≥ 1024) amallar kartasi, < 1024 da pastki panel.
 * Rol farqi (§2.3): kuryer — «O'zimga olish» (2026-11-07: o'z yo'ldagi buyurtmasi — «Qabul qilish», qabul qilingani —
 * «Sotish» / «Bekor qilish», keyin `/scan` «Qabul qilish» rejimiga qaytadi); superadmin/admin/registrator — «Holat tarixi» va «Buyurtma
 * sahifasi»; menejer — sotish / kuryerga biriktirish / bekor (tafsilotdagi qoidalar bilan); market — faqat
 * ma'lumot. Amal tugmasi DOM'da bir marta (yon karta YOKI pastki panel — `useIsBelowLg`).
 */
export const ScanOrderResult = ({
  order,
  token,
  roleKind,
  topNotice,
  onChanged,
  onDialogOpenChange,
}: ScanOrderResultProps) => {
  const { t, i18n } = useTranslation("scan");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isBelowLg = useIsBelowLg();
  const isPhone = useIsBelowMd();
  const view = useMemo(() => buildScanOrderView(order), [order]);

  // Menejer amallari — buyurtma tafsilotidagi AYNI qoida (`getOrderDetailAccess`; modul faqat menejerga yuklanadi).
  const role = useSelector((state: RootState) => state.role.role);
  const user = useSelector((state: RootState) => state.user.user);
  const canViewDispatch = useSelector(canViewDispatchPage);
  const accessRules = useOrderDetailAccessRules(roleKind === "manager");
  const managerActions = useMemo(() => {
    if (!accessRules) return null;
    const canSellCancel = accessRules.getUserCanSellCancel(user);
    const access = accessRules.getOrderDetailAccess({
      role,
      branchType: accessRules.getOrderPageBranchType(user),
      canSellCancel,
      order,
    });
    return getManagerScanActions({
      access,
      canSellCancel,
      courierHeld: view.courierHeld,
      // Rizo e2e (2026-12-11): sotilgan / bekor qilingan buyurtma biriktirish savatiga qo'shilmaydi (`/dispatch`
      // bilan bir xil qoida) — «Kuryerga biriktirish» tugmasi yo'q.
      canViewDispatch: canViewDispatch && getDispatchStatusBlock(order.status) === null,
    });
  }, [accessRules, canViewDispatch, order, role, user, view.courierHeld]);

  // `pending` — menejer qoidalari hali yuklanmoqda (bir lahza): amallar chizilmaydi.
  const layout: "courier" | "manager" | "detail" | "readonly" | "pending" =
    roleKind === "courier"
      ? "courier"
      : roleKind === "manager"
        ? managerActions === null
          ? "pending"
          : hasAnyManagerAction(managerActions)
            ? "manager"
            : "detail"
        : roleKind === "staff"
          ? "detail"
          : "readonly";
  const showTracking = roleKind === "staff";
  // Skanergacha yashirin hamkor posilkasi (Rizo qopi): `GET orders/:id` va `/tracking` ataylab 404 — tarix
  // so'ralmaydi, buyurtma sahifasiga havola yo'q (u «topilmadi» ko'rsatardi) — xodimda ham, menejerda ham
  // («Tafsilot» / «Buyurtma tafsiloti», 2026-12-12).
  const intakeHidden = (order as { intake_hidden?: unknown }).intake_hidden === true;
  // Rizo e2e (2026-12-11): market loginisiz hamkor — superadmin / admin ham qaror qiladi.
  const adminDecision =
    roleKind === "staff" && canAdminDecideExtraCost(role) ? readPendingExtraCostDecision(order) : null;
  const trackingContext = useMemo(() => (showTracking ? buildTrackingContext(order) : undefined), [order, showTracking]);

  const { mutation: assignMutation, result: assignResult } = useCourierAssign(token, onChanged);
  // Qayta skanda (6qypMFeT): buyurtma allaqachon shu kuryerda yoki boshqa kuryerda — tugma faol emas, sababi yonida.
  const courierTake = roleKind === "courier" ? getCourierTakeState(order, user?.id) : "free";
  // COURIER-SCAN: o'z buyurtmasi (kutilmoqda / yo'lda / mijoz kutilmoqda) — darhol «Sotish» / «Bekor qilish».
  const courierAction = roleKind === "courier" ? getCourierScanAction(order, user?.id) : "take";
  // 202 «tasdiq kutilmoqda» (shu sessiyada) yoki serverdagi kutilayotgan so'rov — sotish / bekor yashirin.
  const [approvalRequested, setApprovalRequested] = useState(false);
  const approvalPending =
    approvalRequested || Boolean((order as { pending_extra_cost_approval?: unknown }).pending_extra_cost_approval);
  // Kuryer sotdi / bekor qildi — skanerga «O'zimga olish» rejimida qaytadi (keyingi posilka).
  const backToTakeScanner = () => {
    // Sotildi / bekor qilindi: orqaga qaytilganda yoki qayta skanda natija sahifasi eski «kutilmoqda» surati bilan
    // (30 s kesh) «Sotish» ni ko'rsatmasin — scan-detail eskirgan deb belgilanadi (ro'yxatlar ham yangilanadi).
    void invalidateAfterScanAction(queryClient);
    navigate(SCANNER_ROUTE, { state: scanModeState("take") });
  };

  const [dialog, setDialog] = useState<"sell" | "cancel" | null>(null);
  useEffect(() => {
    onDialogOpenChange(dialog !== null);
    return () => onDialogOpenChange(false);
  }, [dialog, onDialogOpenChange]);

  // «Kuryerga biriktirish» («Buyurtma biriktirish savatiga qo'shiladi»): savat qurilmada (ega qarori D2) —
  // buyurtma `/dispatch` savatiga qo'shiladi (bor bo'lsa — tanlanadi), so'ng savat ochiladi.
  const dispatchBasketScope = useDispatchBasketScope();
  const goDispatch = () => {
    const basketOrder = normalizeDispatchOrder(order, token);
    if (basketOrder) addToDispatchBasket(dispatchBasketScope, basketOrder);
    navigate(DISPATCH_ROUTE);
  };

  const copyNumber = () => {
    void copyToClipboard(view.id).then((copied) => {
      if (copied) notify.success(t("order.numberCopied"));
      else notify.error(t("order.numberCopyFailed", { id: view.id }));
    });
  };

  const deliveryLabel = view.delivery
    ? t(view.delivery === "home" ? "order.deliveryHome" : "order.deliveryCenter")
    : null;
  const stickySummary = {
    title: t("order.summaryLine", { id: view.id, name: view.customerName || "—" }),
    sub: [formatMoneyLocalized(view.total, { language }), deliveryLabel].filter(Boolean).join(" · "),
  };

  const orderPageLink = (size: "md" | "lg", compact = false) => (
    <Link to={orderDetailRoute(view.id)} className={buttonClasses({ variant: "secondary", size, compact })}>
      {compact ? null : <ExternalLink size={18} aria-hidden="true" className="shrink-0" />}
      <span className="min-w-0 truncate">{t("order.orderPage")}</span>
    </Link>
  );

  const header = (
    <ScanResultHeader
      icon={CircleCheck}
      title={t("order.title", { id: orderNumberFromId(view.id) })}
      phoneTitle={t("order.phoneTitle", { id: view.id })}
      phoneSub={t("order.phoneSub")}
      sub={t("order.sub")}
      alertText={t("order.alertText")}
      titleAction={<IconButton size="sm" icon={Copy} label={t("order.copyNumber")} onClick={copyNumber} />}
      phoneDetailHref={layout === "readonly" || intakeHidden ? null : orderDetailRoute(view.id)}
      phoneDetailLabel={t("order.openDetail")}
      actions={
        layout === "detail" ? (
          <>
            {intakeHidden ? null : orderPageLink("md")}
            <ScanAgainLink variant="primary" />
          </>
        ) : undefined
      }
    />
  );

  /* Kuryer: «O'zimga olish» — yon kartada (≥ 1024) yoki pastki panelda. */
  const assignButton = (block: boolean) => (
    <Button
      size="lg"
      fullWidth={block}
      leftIcon={Check}
      loading={assignMutation.isPending}
      loadingText={t("courier.assigning")}
      disabled={assignResult?.tone === "success" || courierTake !== "free"}
      onClick={() => assignMutation.mutate()}
    >
      {t("courier.assign")}
    </Button>
  );

  let aside: ReactNode = null;
  let mainExtras: ReactNode = null;
  let sticky: ReactNode = null;

  if (layout === "courier" && courierAction === "sell") {
    // «O'zimga olish» shu sahifada bajarildi — «Buyurtma sizga biriktirildi» xabari amallar ustida.
    const notice = assignResult ? <ResultAlert result={assignResult} /> : null;
    if (approvalPending) {
      // Tasdiq kutilmoqda — amal yo'q, faqat holat (telefonda kontentda, desktopda yon kartada).
      if (isBelowLg) {
        mainExtras = <CourierApprovalAlert />;
      } else {
        aside = (
          <ScanActionCard title={t("courier.actionsTitle")}>
            <CourierApprovalAlert />
          </ScanActionCard>
        );
      }
    } else if (isBelowLg) {
      sticky = (
        <ScanStickyBar summary={stickySummary} notice={notice}>
          <Button variant="danger-soft" size="lg" leftIcon={X} aria-haspopup="dialog" onClick={() => setDialog("cancel")}>
            {t("courier.cancel")}
          </Button>
          <Button size="lg" leftIcon={Check} aria-haspopup="dialog" onClick={() => setDialog("sell")}>
            {t("courier.sell")}
          </Button>
        </ScanStickyBar>
      );
    } else {
      aside = (
        <ScanActionCard title={t("courier.actionsTitle")} text={t("courier.actionsText")}>
          {notice}
          <Button size="lg" fullWidth leftIcon={Check} aria-haspopup="dialog" onClick={() => setDialog("sell")}>
            {t("courier.sell")}
          </Button>
          <Button
            variant="danger-soft"
            size="lg"
            fullWidth
            leftIcon={X}
            aria-haspopup="dialog"
            onClick={() => setDialog("cancel")}
          >
            {t("courier.cancel")}
          </Button>
        </ScanActionCard>
      );
    }
  } else if (layout === "courier") {
    if (isBelowLg) {
      sticky = (
        <ScanStickyBar
          summary={stickySummary}
          notice={
            assignResult ? (
              <ResultAlert result={assignResult} />
            ) : courierTake !== "free" ? (
              <CourierTakeNotice state={courierTake} courierName={view.courierName} />
            ) : null
          }
        >
          {assignButton(false)}
        </ScanStickyBar>
      );
    } else {
      aside = (
        <ScanActionCard title={t("courier.title")} text={t("courier.text")}>
          {assignResult ? (
            <ResultAlert result={assignResult} />
          ) : courierTake !== "free" ? (
            <CourierTakeNotice state={courierTake} courierName={view.courierName} />
          ) : null}
          {assignButton(true)}
        </ScanActionCard>
      );
    }
  }

  if (layout === "manager" && managerActions) {
    const panel = {
      view,
      actions: managerActions,
      intakeHidden,
      onSell: () => setDialog("sell"),
      onCancel: () => setDialog("cancel"),
      onDispatch: goDispatch,
    };
    if (isBelowLg) {
      const hasSellOrCancel = managerActions.canSell || managerActions.canCancel;
      mainExtras = (
        <>
          {managerActions.courierHeld ? <CourierHeldAlert name={view.courierName} /> : null}
          <ManagerMoreCard
            view={view}
            actions={managerActions}
            intakeHidden={intakeHidden}
            dispatchInList={managerActions.canDispatch && hasSellOrCancel}
            onDispatch={goDispatch}
          />
        </>
      );
      if (hasSellOrCancel) {
        sticky = (
          <ScanStickyBar summary={stickySummary}>
            {managerActions.canCancel ? (
              <Button variant="danger-soft" size="lg" leftIcon={X} aria-haspopup="dialog" onClick={panel.onCancel}>
                {t("manager.cancel")}
              </Button>
            ) : null}
            {managerActions.canSell ? (
              <Button size="lg" leftIcon={Check} aria-haspopup="dialog" onClick={panel.onSell}>
                {t("manager.sell")}
              </Button>
            ) : null}
          </ScanStickyBar>
        );
      } else if (managerActions.canDispatch) {
        sticky = (
          <ScanStickyBar summary={stickySummary}>
            <Button variant="secondary" size="lg" leftIcon={Truck} onClick={goDispatch}>
              {t("manager.dispatch")}
            </Button>
          </ScanStickyBar>
        );
      }
    } else {
      aside = <ManagerAside {...panel} />;
    }
  }

  if (layout === "detail") {
    const decision = adminDecision ? (
      <Suspense fallback={null}>
        <ScanExtraCostDecisionCard approval={adminDecision} onDecided={onChanged} />
      </Suspense>
    ) : null;
    const tracking = showTracking ? (
      <Suspense fallback={<TrackingFallback />}>
        <ScanTrackingCard orderId={view.id} context={trackingContext} intakeHidden={intakeHidden} />
      </Suspense>
    ) : null;
    const extras =
      decision && tracking ? (
        <div className="flex flex-col gap-4">
          {decision}
          {tracking}
        </div>
      ) : (
        (decision ?? tracking)
      );
    if (isBelowLg) mainExtras = extras;
    else aside = extras;
    if (isPhone) {
      sticky = (
        <ScanStickyBar>
          {intakeHidden ? null : orderPageLink("lg", true)}
          <ScanAgainLink variant="primary" size="lg" compact />
        </ScanStickyBar>
      );
    }
  }

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      {header}
      {topNotice}
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          <SummaryCard
            view={view}
            order={order}
            staff={roleKind === "staff"}
            hideMarketMoney={hidesMarketMoney(role)}
          />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-4">
            <CustomerCard view={view} />
            <ProductsCard view={view} />
          </div>
          {mainExtras}
        </div>
        {aside ? (
          <aside
            aria-label={layout === "detail" ? t("history.title") : t("manager.title")}
            className="min-w-0 flex-[1_1_360px]"
          >
            {aside}
          </aside>
        ) : null}
      </div>
      {sticky}
      {layout === "manager" && managerActions && (managerActions.canSell || managerActions.canCancel) ? (
        <LazyOverlay open={dialog !== null} onFail={() => setDialog(null)}>
          <ManagerOrderDialogs
            order={order}
            dialog={dialog}
            onClose={() => setDialog(null)}
            onDone={onChanged}
          />
        </LazyOverlay>
      ) : null}
      {/* Kuryer: oynalar kodi faqat qabul qilingan buyurtmada yuklanadi (lazy chunk qoidasi — spec G3 §8). */}
      {layout === "courier" && courierAction === "sell" ? (
        <LazyOverlay open={dialog !== null} onFail={() => setDialog(null)}>
          <ManagerOrderDialogs
            order={order}
            dialog={dialog}
            onClose={() => setDialog(null)}
            onDone={backToTakeScanner}
            variant="courier"
            restrictExtraCostToCenter
            onApprovalRequested={() => setApprovalRequested(true)}
          />
        </LazyOverlay>
      ) : null}
    </div>
  );
};
