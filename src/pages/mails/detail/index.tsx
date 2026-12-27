// dizayn-v2: superadmin-mails-detail, superadmin-mails-detail-duplicates, superadmin-mails-detail-search, superadmin-mails-detail-search-empty, admin-mails-detail-duplicates, admin-mails-detail-search, admin-mails-detail-search-empty, registrator-mails-detail-duplicates, registrator-mails-detail-search, registrator-mails-detail-search-empty, manager-mails-detail-receive-duplicates, manager-mails-detail-receive-search, manager-mails-detail-receive-search-empty, superadmin-mails-detail-send-dialog, superadmin-mails-detail-refused, superadmin-mails-detail-old, admin-mails-detail, admin-mails-send-branch-dialog, admin-mails-refused-detail, admin-mails-old-detail, manager-mails-detail-receive, manager-mails-detail-refused-receive, manager-mails-detail-old, registrator-mails-detail, registrator-mails-detail-send-dialog, registrator-mails-detail-refused, registrator-mails-detail-old, courier-mails-detail-receive, courier-mails-detail-refused, courier-mails-detail-old, courier-mails-detail-print-menu
import { Fragment, memo, useDeferredValue, useEffect, useMemo, useCallback, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useIsMutating, useMutationState, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRightLeft,
  CircleX,
  Info,
  Lock,
  PackageOpen,
  PackageX,
  RotateCcw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import {
  getPostCourierDestinations,
  useDeleteOrdersFromPost,
  useMails,
  useMailDetail,
  type CanceledPostActionResult,
  type CourierDestination,
  type DispatchedPostReceipt,
  type HqDispatchSelection,
  type PostLeftBehindReason,
  type PostOrder,
  type RequestOrderReturnResult,
  useReceiveCanceledPost,
  useReceivePost,
  useRequestOrderReturn,
  useReturnCanceledOrders,
} from "../../../entities/mails";
import { isInPostNow } from "../../../entities/mails/lib/postHistory";
import type { RootState } from "../../../app/config/store";
import { canDispatchPostToBranch, canReassignPostToBranch, canSendCancelledToHq } from "../../../app/lib/access";
import { getDispatchDestinations, type Branch } from "../../../entities/branch";
import { readBackendRejection } from "../../../shared/lib/backendReason";
import { coverageErrorLine, coverageRejectionText, readQrScopeText } from "../../../shared/lib/coverageReasons";
import { getCurrentBranchId } from "../../../shared/lib/currentBranch";
import {
  countReceiptsWithoutQr,
  preloadReceiptPrinting,
  receiptPackageWithoutQr,
  useReceiptPrint,
} from "../../../features/print-receipts";
import { isCourierHeldNotFoundRequest } from "../../../features/order-return";
import { getUserBranchType } from "../../../widgets/Sidebar/model/menuConfig";
import PrintModeSelect from "../../../shared/components/PrintModeSelect";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { useReturnNavigate } from "../../../shared/lib/navigationHistory";
import { notify } from "../../../shared/lib/notify";
import { describeOrderIssues } from "../../../shared/lib/orderIssues";
import { isOutcomeUnknown } from "../../../shared/lib/unknownOutcome";
import { useIsStillHere } from "../../../shared/lib/useIsStillHere";
import { useOrderQrScanner } from "../../../shared/lib/useOrderQrScanner";
import { useIsLeavingPage } from "../../../shared/lib/useSearchParams";
import {
  Badge,
  Button,
  buttonClasses,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  SkeletonTable,
  StatCard,
  StatusBadge,
  useConfirm,
} from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";
import { DetailAlert } from "../../new_orders/components/detail/DetailAlert";
import { extractScannerToken, normalizeScannerCandidates } from "../../../shared/lib/scanToken";
import { playScanFeedback } from "../../../shared/lib/scanner/feedback";
import { useScanNotFoundMemory } from "../../../shared/lib/scanner/notFoundMemory";
import { orderByRecent, scanNotify, useRecentScans } from "../../../shared/lib/scanner/scanSession";
import type { ScanSource, ScanTargetListItem } from "../../../shared/lib/scanner/scanTargets";
import { fetchScanDetail, getBackendErrorMessage, normalizeScanToken } from "../../scan/lib/scanResource";
import {
  describeHqLeftover,
  fetchHqLeftoverScan,
  hqLeftoverLine,
  hqLeftoverReceiveErrorText,
  hqLeftoverRef,
  isHqLeftoverCandidate,
  receiveHqLeftover,
} from "../../../features/hq-leftover";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { getMailTabPath, normalizeMailTab, type MailTab } from "../lib/navigation";

// ─── UI komponentlar ──────────────────────────────────────────────────────────
import MailStatCards from "./ui/MailStatCards";
import OrdersTable, { type OrdersTableColumn } from "./ui/OrdersTable";
import SendButton from "./ui/SendButton";
import SendPostModal, { type SendKind } from "./ui/SendPostModal";
import TransferPostBranchModal from "./ui/TransferPostBranchModal";
import DeleteFromPostDialog from "./ui/DeleteFromPostDialog";
import { DuplicatePhonesAlert } from "./ui/DuplicatePhonesAlert";
import { ReceiveRestDialog } from "./ui/ReceiveRestDialog";
import { DispatchCheckDialog, type DispatchCheck, type DispatchCheckDecision } from "./ui/DispatchCheckDialog";
import { useMailPrintOptions } from "./ui/printOptions";
import { getPostStatusBadge } from "./lib/postStatus";
import {
  printOrders,
  printPostReceipt,
  toPostReceiptSource,
  type OrderPrintMode,
  type PrintMode,
} from "./lib/printMode";
import { resolveDispatchRegionId } from "./lib/dispatchRegion";
import {
  hasOnTheRoadOrders,
  isScanReceivableStatus,
  readScanReceiveOutcome,
} from "./lib/receiveResult";
import {
  duplicateSiblings,
  filterMailOrders,
  findDuplicatePhones,
  isPhoneQuery,
  looksLikeTypedSearch,
  valueBeforeScan,
  type DuplicatePhoneGroup,
  type SearchEdit,
} from "./lib/mailSearch";
import {
  REFUSED_MAIL_ORDER_STATUSES,
  toText,
  unwrapScannedOrder,
} from "./lib/scanMatch";
import {
  findExactScannedRow,
  scanLookupFailureReason,
  scannedOrderKeys,
} from "../../../shared/lib/scanner/exactScanMatch";

// ─── Model ────────────────────────────────────────────────────────────────────
import { useMailDetailState } from "./model/useMailDetailState";
import { resolveReceiveAccess } from "./model/receiveAccess";
import { useReceiveFlow, type RestReturnTarget } from "./model/useReceiveFlow";
import { formatOrderIdRef, orderNumberFromId } from "../../../shared/lib/orderNumber";

/**
 * POCHTA TAFSILOTI — `/mails/:id` (dizayn v2, sahifa shell ichida).
 *
 * Rejim rol va URL/holatdan (`?type=refused`, `?view=old`, `?view=old-all-batches`; URL tozalanib holatda saqlanadi):
 *  - jo'natish (superadmin/admin/HQ registratori) — «Pochtani jo'natish — n ta» → «Manzilni tanlang» oynasi
 *    (filial yoki HQ kuryeri, ega qarori 2026-11-15);
 *  - qabul (kuryer, filial menejeri) — faqat yo'ldagi buyurtmalar, «Pochtani qabul qilish — n ta»;
 *    telefonda (kuryer va xodim) tugma pastki menyu ustidagi panelda;
 *  - rad etilgan pochtani qabul qilish — info ogohlantirish, `POST post/cancel/receive/:id`;
 *    HQ qabul qiluvchisi (admin, superadmin, HQ menejeri / registratori): faqat tanlanganlar qabul qilinadi,
 *    qolganlari shu pochtada qoladi (hech narsa o'zi qaytmaydi); pochtani filial jo'natgan bo'lsa — ikkinchi amal
 *    «Filialga qaytarish» (tasdiq oynasi, `POST post/cancel/return/:id`). Pochtada buyurtma qolmasa — yopiladi,
 *    sahifa kelingan ro'yxatga qaytadi. Filial menejeri (kuryer pochtasi) — belgilanmaganlar uchun oyna: «pochtada
 *    tursin» yoki «kuryerga qaytarish»; pochta yopilsa ro'yxatga qaytiladi va «Bosh ofisga jo'natish» taklif qilinadi;
 *  - filial Bosh ofisga jo'natgan bekor pochta (`direction: "outgoing"`) — jo'natgan filialga faqat o'qish;
 *  - qabul (hammasi): belgilanmagani bo'lsa nima qilinishi aniq so'raladi (`model/useReceiveFlow.ts`, 2026-12-19);
 *  - kuryerning jo'natilgan (`sent`) pochtasi — har yo'ldagi qatorda «Kelmagan — qaytarish» (telefonda kartaning
 *    ostida «Bu buyurtma kelmagan — qaytarish so'rovi», BeePost kabi; ega qarori 2026-11-03): tasdiq oynasi →
 *    `POST post/:id/orders/:orderId/return-request`, qator ro'yxatdan chiqadi, so'rov «Qaytarish»ga tushadi;
 *    qabul qilinadigan buyurtma qolmasa — kelingan ro'yxatga qaytiladi. So'rovi bor buyurtmalar qabul
 *    qilinadiganlar ro'yxatida (tanlov, son, skaner) yo'q — karta izohida sanaladi; ularning QR'i skanerlansa,
 *    buyurtma ro'yxatga qaytib tanlanadi (qabul qilinsa so'rov bekor bo'ladi — backend);
 *  - filial menejeri, o'z filialiga jo'natilgan (`sent`) o'tkazma pochtasi (kuryersiz, `post.branch_id` — menejer
 *    filiali; ega qarori 2026-11-04) — kuryerdagidek «Kelmagan — qaytarish», xuddi shu so'rov va oqim;
 *  - kuryerning rad etilgan pochtasi — faqat o'qish, «Barchasini chop etish»;
 *  - eski pochta (tarix) — faqat o'qish; qolib ketgan yo'ldagi buyurtma bo'lsa qabul qayta ochiladi (fix3b).
 *
 * SKAN = DARHOL QABUL (2026-11-07, BeePost kabi; ega: «skaner qilsa ptichka belgilanishi kerak emas — buyurtma qabul
 * bo'lib ro'yxatdan yo'qolsin»): pochtaning qabul qiluvchisi — kuryer (o'z pochtasi) yoki menejer (o'z filialiga
 * kuryersiz o'tkazma pochtasi) — `sent` pochtada yoki eski pochtadagi yo'ldagi qoldiqda (`view=old`) QR skanerlasa,
 * buyurtma tanlanmaydi: `PATCH post/receive/:id {order_ids: [id], scan: true}` — faqat shu buyurtma qabul qilinadi,
 * qolgan yo'ldagilarga tegilmaydi. Optimistik: ovoz va «№id qabul qilindi · N ta qoldi» darhol, qator yashiriladi
 * (muvaffaqiyatda qaytmaydi); xato — qator qaytadi, «qayta skanerlang». So'rovlar bitta navbatda (mutation `scope`,
 * sahifadan chiqilsa ham yuboriladi); navbat bo'sh bo'lmaguncha «Pochtani qabul qilish», «Kelmagan — qaytarish» va
 * avtomatik orqaga qaytish o'chiq. Faqat aniq moslik (id / QR token / skan javobidagi id) — «o'xshash» moslik yo'q.
 * Pochta to'liq qabul qilinsa — «Pochta to'liq qabul qilindi» va ~1.5 s dan keyin kelingan ro'yxatga. Qo'lda belgilash
 * va tugma qoladi. Jo'natish, rad etilgan pochta, begona pochta — skan avvalgidek tanlaydi.
 *
 * POCHTA TARIXI (backend #618, vaICniE4): `GET post/orders/:id` qabul qilingan pochtaga (`received`,
 * `canceled_received`) sukut bo'yicha `view=all` beradi — pochtaga har qachon kirgan buyurtmalar (`in_post_now`).
 * Amal rejimlari (jo'natish, qabul, rad etilgan, eski holatsiz havola yoki skan — buyurtma sahifasidagi «Pochta»,
 * skanerdagi «Pochtani ochish») aniq `view=current` so'raydi va faqat hozir pochtadagi qatorlar bilan ishlaydi
 * (son, tanlov, skaner, qabul / jo'natish); eski pochta (tarix) — server sukuti. Qolib ketgan qabul faqat qabul
 * qiluvchiga qayta ochiladi: kuryerga — o'z pochtasida, menejerga — filial o'tkazmasi pochtasida (`courier_id` yo'q
 * yoki `'0'`); menejer o'z kuryerining qabul qilingan pochtasini endi ko'radi, lekin uni qabul qilmaydi.
 *
 * Tuzilma: `PageHeader` (orqaga — kelingan tab, holat badge'i, chop etish + bitta asosiy amal) → ogohlantirishlar →
 * `MailStatCards` → `OrdersTable` (skaner izohi, tanlov paneli, jadval / telefonda kartalar). USB (HID) skaner —
 * `useOrderQrScanner`.
 *
 * KAMERA (Trello v1eLN2tV 2-bosqich; maketlar `superadmin-mails-detail-camera`, `registrator-mails-detail-camera`,
 * `manager-mails-detail-receive-camera`, `courier-mails-detail-receive-camera`; rad etilgan pochta — maket yo'q,
 * eng yaqini `manager-mails-detail-receive-camera`): sahifada kamera tugmasi yo'q — markaziy «Skaner» (desktopda
 * «Skanerlash») shu sahifaning maqsadini ochadi. Kamera skani USB bilan aynan bir yo'l: jo'natish va rad etilgan pochtada
 * buyurtma faqat tanlanadi (amal — sahifadagi asosiy tugma), qabul qiluvchining skan-qabul rejimida (yuqorida) — darhol
 * qabul qilinadi («ta qabul qilindi» hisoblagichi). Pochtada yo'q kod ro'yxatda «Bu pochtada yo'q · rad etildi».
 * Eski pochta, kuryerning rad etilgan pochtasi va amalsiz rejimda kamera maqsadi yo'q (markaziy tugma — `/scan`).
 *
 * QIDIRUV VA TAKRORIY TELEFONLAR (MD-1, ega S1–S4; maketlar `*-mails-detail-search`, `-search-empty`,
 * `-duplicates`, menejerda `manager-mails-detail-receive-*`) — xodim jo'natish rejimida (superadmin, admin,
 * registrator) va menejer qabul rejimida. Rad etilgan pochtada (HQ va filial qabuli) — faqat qidiruv, takroriy
 * telefonlar bannerisiz (ega qarori 2026-11-09; maket yo'q — eng yaqini `admin-mails-detail-search`). Qidiruv
 * matni URL'da (`?q=`, `replace`, `location.state` saqlanadi), tanlov butun ro'yxatda qoladi; takroriy raqam banneri faqat ogohlantiradi. Maydon mahalliy qoralamaga bog'langan
 * (URL kechikib yoziladi). USB skaner qidiruv maydoni fokusda bo'lganda tokenni maydonga ham yozadi — skandan keyin
 * oldingi `q` tiklanadi (`valueBeforeScan`); shu pochtada topiladigan matn esa skan emas, qidiruv
 * (`looksLikeTypedSearch`).
 */

/** Qidiruv matni URL'ga (`?q=`) shuncha kutib yoziladi (har harfda `history.replaceState` emas). */
const MAIL_QUERY_DEBOUNCE_MS = 250;

/** «← …» havolasi — qaytiladigan bo'lim nomi (taxta `tizim-states-navigation`). */
const MAIL_TAB_LABEL_KEYS: Record<MailTab, string> = {
  today: "todayTab",
  return: "returnTab",
  refused: "refusedTab",
  old: "oldTab",
};

/** Kuryer maketlari: «Tuman» (manzilsiz), «Holat» planshetda yashirin; eski pochtada «Holat» yo'q. */
const COURIER_COLUMNS: readonly OrdersTableColumn[] = ["order", "customer", "district", "market", "delivery", "status", "amount"];
const COURIER_HISTORY_COLUMNS: readonly OrdersTableColumn[] = ["order", "customer", "district", "market", "delivery", "amount"];
const COURIER_TABLET_HIDDEN: readonly OrdersTableColumn[] = ["district", "market", "status"];
/** Menejer qabul maketi: «Yetkazish» «Holat» dan oldin va planshetda ham ko'rinadi. */
const MANAGER_COLUMNS: readonly OrdersTableColumn[] = [
  "order",
  "customer",
  "districtAddress",
  "market",
  "delivery",
  "status",
  "amount",
];
const MANAGER_TABLET_HIDDEN: readonly OrdersTableColumn[] = ["districtAddress", "market"];

/**
 * «Manzilni tanlang» oynasining ro'yxatlari (bosilganda olinadi): `null` — olinmadi, xato — `*Error` da (axios xatosi,
 * oynadagi `ErrorState` turi va matni shundan).
 */
type SendTargets = {
  branches: Branch[] | null;
  branchesError: unknown;
  couriers: CourierDestination[] | null;
  couriersError: unknown;
  carrierLookupFailed: boolean;
};
const EMPTY_SEND_TARGETS: SendTargets = {
  branches: null,
  branchesError: null,
  couriers: null,
  couriersError: null,
  carrierLookupFailed: false,
};

/** Skan-qabul: pochta to'liq qabul qilingach kelingan ro'yxatga shuncha kutib qaytiladi (BeePost kabi). */
const SCAN_RECEIVE_DONE_BACK_MS = 1500;

/**
 * Tanlash rejimi (jo'natish va h.k.), pochtada yo'q kod (#47): skan javobida pochta id'si bo'lmasa, sahifadagi pochta
 * shundan eski bo'lsagina qayta so'raladi — pochtada haqiqatan yo'q kodlar ketma-ket skanerlansa har biri to'liq
 * pochtani (og'ir `GET post/orders/:id`) qayta so'ramasin.
 */
const SCAN_MISS_REFRESH_AGE_MS = 15_000;

/** Skan-qabul jurnalidagi yozuv: buyurtma (ro'yxatdan yashirilgan bo'lsa ham kamera ro'yxati uchun) va holat. */
type ScanReceiveLogEntry = { order: PostOrder; status: "pending" | "received" | "failed" };

/** Navbatdagi skan-qabul so'rovining buyurtmalari (`useMutationState` — sahifa qayta ochilganda ham). */
const readQueuedOrderIds = (variables: unknown): string[] => {
  const ids = (variables as { payload?: { order_ids?: unknown } } | undefined)?.payload?.order_ids;
  return Array.isArray(ids) ? ids.map((value) => String(value)) : [];
};

// ─── Yuklanish holati: sarlavha, ko'rsatkichlar va jadval skeletlari ──────────
const MailDetailSkeleton = memo(() => {
  const { t } = useTranslation("mails");
  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4" aria-busy="true">
      <div className="flex min-w-0 flex-col gap-2">
        <Skeleton width={128} height={14} />
        <Skeleton width={300} height={28} className="max-w-full" />
        <Skeleton width={220} height={14} />
      </div>
      <div className="grid grid-cols-3 gap-4 max-md:hidden">
        <StatCard loading label={t("detailPage.statSelected")} />
        <StatCard loading label={t("detailPage.statHome")} />
        <StatCard loading label={t("detailPage.statCenter")} />
      </div>
      <SkeletonTable
        rows={6}
        columns={[
          t("detailPage.columns.order"),
          t("detailPage.columns.customer"),
          t("detailPage.columns.districtAddress"),
          t("detailPage.columns.market"),
          t("detailPage.columns.status"),
          t("detailPage.columns.amount"),
        ]}
      />
    </div>
  );
});
MailDetailSkeleton.displayName = "MailDetailSkeleton";

// ─── Asosiy Page ──────────────────────────────────────────────────────────────
const MailDetailPage = () => {
  const { t, i18n } = useTranslation(["mails", "newOrders", "orders"]);
  const queryClient = useQueryClient();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = useReturnNavigate();
  const isPhone = useIsPhone();
  const postId = id;
  const { role } = useSelector((state: RootState) => state.role);
  const user = useSelector((state: RootState) => state.user.user);
  // Menejer ham, registrator ham ishlatadi — shuning uchun "user" filial turi.
  const userBranchType = getUserBranchType(user);
  const isBranchReceiverManager =
    role === "manager" &&
    (userBranchType === "HQ" ||
      userBranchType === "PICKUP" ||
      userBranchType === "REGIONAL" ||
      userBranchType === "HYBRID");
  const isCourier = role === "courier";
  const isCourierLikeReceiver = isCourier || isBranchReceiverManager;
  const isHqRefusedReceiver =
    role === "admin" ||
    role === "superadmin" ||
    ((role === "manager" || role === "registrator") && userBranchType === "HQ");
  // Pochtani filialga jo'natish: superadmin/admin yoki HQ registratori
  // (backend bilan bir xil). Boshqa registratorlar uchun server doim 403
  // qaytaradi, shuning uchun ularga "jo'natish" tugmasi ko'rsatilmaydi.
  const canDispatchToBranch = useSelector(canDispatchPostToBranch);
  const canReassignPost = useSelector(canReassignPostToBranch);
  const canSendToHq = useSelector(canSendCancelledToHq);
  /** Ko'ruvchining filiali — menejer o'tkazma pochtasining manzili o'zimi (`post.branch_id`) shundan. */
  const viewerBranchId = useSelector(getCurrentBranchId);
  const navState = location.state as {
    fromTab?: string;
    type?: string;
    view?: string;
    fromSearch?: string;
    fallbackRegionId?: string;
    fallbackRegionName?: string;
    /**
     * `outgoing` — filialim Bosh ofisga jo'natgan bekor pochta (ro'yxatdagi «Bosh ofisga jo'natilgan»); `branches` —
     * admin «Filiallarda kutmoqda»dan ochgan, filial qabul qiladigan pochta. Ikkalasi ham faqat ko'rish.
     */
    direction?: string;
    /** Bosh ofis qaytargan bekor pochta: kuryeri yo'q — «Kuryerga qaytarish» taklif qilinmaydi. */
    returnedByHq?: boolean;
  } | null;

  const search = location.search ? new URLSearchParams(location.search) : null;
  /** Pochta ichidagi qidiruv (MD-1, `?q=`). */
  const mailQuery = search?.get("q") ?? "";
  const fromTabRaw = navState?.fromTab ?? search?.get("from") ?? undefined;
  const typeRaw = navState?.type ?? search?.get("type") ?? undefined;
  const viewRaw = navState?.view ?? search?.get("view") ?? undefined;
  const fromSearch = navState?.fromSearch ?? "";

  const isRefusedDetail = typeRaw === "refused";
  const isAllBatchesDetail = viewRaw === "old-all-batches";
  /**
   * «Pochta №N: K ta buyurtma qabul qilinmadi» bildirishnomasidan (`?view=unreceived`, ega 2026-12-22): pochta tarixi
   * (`view=all` — ochiq pochtada ham), faqat «Qabul qilinmadi» belgili qatorlar; faqat o'qish.
   */
  const isUnreceivedView = viewRaw === "unreceived";
  const isOldMailView = viewRaw === "old" || isUnreceivedView;
  const fromTab = fromTabRaw;
  const { useGetRefusedMailsCourierByPostId } = useMails();
  // #618: eski pochta (tarix) — server sukuti (qabul qilinganda sobiq a'zolar ham); qolgan har rejim — `current`.
  const {
    data: regularResponse,
    isLoading: regularLoading,
    isError: regularError,
    error: regularErrorValue,
    refetch: refetchRegularDetail,
    dataUpdatedAt: regularDataUpdatedAt,
  } = useMailDetail(!isRefusedDetail && !isAllBatchesDetail ? postId ?? "" : "", {
    view: isUnreceivedView ? "all" : isOldMailView ? undefined : "current",
    // Xato sahifaning o'zida chiziladi (`ErrorState`) — global xabar takrorlanmaydi (anKpzwxk S8: kuryerga
    // 403 `post_not_visible_to_courier` ikki marta chiqardi).
    silentError: true,
  });
  const refusedQuery = useGetRefusedMailsCourierByPostId(isRefusedDetail ? postId ?? "" : "");
  const { data: refusedResponse, isLoading: refusedLoading, isError: refusedError } = refusedQuery;
  /**
   * HQ qabul qiluvchisi, rad etilgan rejim: qatorlar `post/orders/rejected/:id` dan, pochtaning o'zi (holat,
   * jo'natgan filial `post.branch`, qabul joyi `post.branch_id`) — shu yordamchi `current` so'rovidan. U faqat
   * «Filialga qaytarish» uchun: yiqilsa sahifa xato holatiga o'tmaydi, global xabar ham yo'q — tugma ko'rinmaydi.
   */
  const { data: refusedMetaResponse } = useMailDetail(isRefusedDetail && isHqRefusedReceiver ? postId ?? "" : "", {
    view: "current",
    silentError: true,
  });
  // URL ni tozalash: /mails/:id?from=...&q=... -> /mails/:id?q=... (rejim state orqali saqlanadi; qidiruv URL'da qoladi)
  useEffect(() => {
    if (!location.search) return;
    const keptQuery = mailQuery ? `?${new URLSearchParams({ q: mailQuery }).toString()}` : "";
    if (location.search === keptQuery) return;
    navigate({ pathname: location.pathname, search: keptQuery }, {
      replace: true,
      state: {
        fromTab: fromTabRaw,
        type: typeRaw,
        view: viewRaw,
        fallbackRegionId: navState?.fallbackRegionId,
        fallbackRegionName: navState?.fallbackRegionName,
        direction: navState?.direction,
        returnedByHq: navState?.returnedByHq,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [sentOrderIds, setSentOrderIds] = useState<Set<string>>(new Set());
  /**
   * Kuryer / filial menejeri: qaytarish so'rovi bor, lekin QR'i shu sahifada skanerlangan buyurtmalar — yana qabul
   * qilinadiganlar.
   */
  const [reclaimedOrderIds, setReclaimedOrderIds] = useState<Set<string>>(new Set());
  /**
   * Skan-qabul (2026-11-07): shu sahifada skanerlab qabulga yuborilgan buyurtmalar — ro'yxatdan (va qaytarish
   * so'rovi izohidan) yashiriladi. Muvaffaqiyatda HECH QACHON olib tashlanmaydi (refetch kechiksa ham qaytib
   * chiqmaydi); faqat xatoda chiqariladi (qator qaytadi).
   */
  const [scanHiddenIds, setScanHiddenIds] = useState<Set<string>>(new Set());
  /** Skan-qabul jurnali (kamera ro'yxati, hisoblagich): navbatda · qabul qilindi · qabul qilinmadi. */
  const [scanLog, setScanLog] = useState<Record<string, ScanReceiveLogEntry>>({});
  /**
   * Shu sahifada skan-qabul bo'ldi — sahifa qabul rejimida «qulflanadi»: pochta `received` bo'lsa yoki eski
   * pochtadagi oxirgi yo'ldagi qoldiq qabul qilinsa ham refetchdan keyin faqat o'qish tarixiga o'tmaydi (kamera
   * yopilib ketmaydi, keyingi skan ham qabul — `already_received`).
   */
  const [scanReceiveLocked, setScanReceiveLocked] = useState(false);
  // Boshqa pochtaga o'tilsa (sahifa qayta o'rnatilmaydi) — skan-qabul holati yangidan (render paytida, React tavsiyasi).
  const [scanReceiveOwner, setScanReceiveOwner] = useState(id);
  if (scanReceiveOwner !== id) {
    setScanReceiveOwner(id);
    setScanHiddenIds(new Set());
    setScanLog({});
    setScanReceiveLocked(false);
  }
  const scanReceiveScope = `post-receive:${postId ?? ""}`;
  /**
   * Skan-qabul so'rovlari — bitta navbat (`useReceivePost` `scope`): ketma-ket, sahifa yashirin bo'lsa ham va sahifadan
   * chiqilsa ham yuboriladi.
   */
  const scanReceivePost = useReceivePost({ scope: scanReceiveScope });
  const scanQueueMutating = useIsMutating({ mutationKey: ["post-receive", scanReceiveScope] });
  const queuedOrderIdLists = useMutationState({
    filters: { mutationKey: ["post-receive", scanReceiveScope] },
    select: (mutation) => {
      const ids = readQueuedOrderIds(mutation.state.variables);
      if (mutation.state.status === "pending") return ids;
      // Qabul qilingani (yoki allaqachon qabul qilingani) — sahifa qayta ochilganda ham detal qayta so'rovi «kutilmoqda»
      // ni ko'rsatguncha yashirin qoladi (eski «yo'lda» surat bilan qaytib chiqmasin). Xato — qator qaytadi.
      if (mutation.state.status === "success") {
        return ids.filter((orderId) => readScanReceiveOutcome(mutation.state.data, orderId).ok);
      }
      return [];
    },
  });
  /** Navbatdagi va qabul qilingan buyurtmalar — sahifa yopilib qayta ochilganda ham (oldingi ochilishdagi so'rovlar). */
  const queuedOrderIds = useMemo(() => new Set(queuedOrderIdLists.flat()), [queuedOrderIdLists]);
  /** Ro'yxatdan yashiriladiganlar: shu sahifada skanerlab yuborilganlar + navbatdagilar. */
  const scanHiddenAll = useMemo(
    () => (queuedOrderIds.size === 0 ? scanHiddenIds : new Set([...scanHiddenIds, ...queuedOrderIds])),
    [queuedOrderIds, scanHiddenIds],
  );
  const scanPendingCount = useMemo(
    () => Object.values(scanLog).filter((entry) => entry.status === "pending").length,
    [scanLog],
  );
  /** Navbat bo'sh emas: «Pochtani qabul qilish», «Kelmagan — qaytarish» va avtomatik orqaga qaytish o'chiq. */
  const isScanQueueBusy = scanQueueMutating > 0 || scanPendingCount > 0;
  const regularOrdersFromPost = useMemo(
    () => regularResponse?.data?.allOrdersByPostId ?? [],
    [regularResponse],
  );
  /** Hozir pochtadagi qatorlar (#618: `view=all` dagi sobiq a'zolarsiz) — amal rejimlarining yagona manbasi. */
  const currentOrdersFromPost = useMemo(() => regularOrdersFromPost.filter(isInPostNow), [regularOrdersFromPost]);
  const postMeta = regularResponse?.data?.post ?? null;
  // Pochtaning o'zi: rad etilgan rejimda — yordamchi so'rovdan, holatsiz havolada — asosiy tafsilotdan.
  const refusedPostMeta = isRefusedDetail ? (refusedMetaResponse?.data?.post ?? null) : postMeta;
  const refusedOrdersFromPost = useMemo<PostOrder[]>(() => refusedResponse?.data ?? [], [refusedResponse]);
  /**
   * fix3b LC-11: eski yozuvlarda filial/kuryer qabulidan keyin pochta RECEIVED
   * bo'lib qolgan, ichida esa hamon yo'lda (ON_THE_ROAD) buyurtma bor (bitta
   * yangilash yiqilgan yoki qabul paytida HQ yangi buyurtma qo'shgan).
   * RECEIVED pochta "eski" ko'rinishda faqat o'qish uchun ochilardi va bu
   * posilkalarni hech kim qabul qila olmasdi. Qabul qiluvchiga (kuryer yoki
   * filial menejeri) qabul qilish qayta ochiladi — backend ham bunday
   * pochtani qabul qiladi.
   *
   * vaICniE4 (#618): faqat hozir pochtadagi yo'ldagi qator sanaladi va faqat
   * pochtaning qabul qiluvchisiga: kuryer — `post.courier_id` o'zi bo'lsa;
   * menejer — filial o'tkazmasi pochtasida (`courier_id` yo'q yoki `'0'`).
   * Menejer o'z kuryerining qabul qilingan pochtasini (backend endi unga
   * `branch_id` yozadi va `receivePost` ni o'tkazadi) faqat ko'radi — kuryer
   * posilkalarini qabul qilmaydi: eski pochtada qabul qayta ochilmaydi,
   * holatsiz havolada (buyurtma sahifasidagi «Pochta», skanerdagi «Pochtani
   * ochish») esa sahifa eski pochtadagidek faqat o'qish uchun
   * (`isForeignReceivedPost`).
   */
  const postCourierId = toText(postMeta?.courier_id);
  /** Pochta qayerga ketgan: o'tkazma pochtasida — manzil filial (qabul qiladigan menejer filiali). */
  const postBranchId = toText(postMeta?.branch_id);
  const viewerId = toText(user?.id);
  /**
   * anKpzwxk (backend #620/#621): HQ → filial o'tkazmasini faqat manzil filial menejeri (REGIONAL/HYBRID,
   * `post.branch_id` — o'z filiali) qabul qiladi; HQ menejeri va boshqa filial menejeriga jo'natilgan o'tkazma —
   * faqat o'qish (`model/receiveAccess.ts`).
   */
  const receiveAccess = resolveReceiveAccess({
    role,
    branchType: userBranchType,
    myBranchId: viewerBranchId,
    viewerId,
    post: postMeta,
  });
  const { isPostReceiver, isReadOnlyForeignTransfer } = receiveAccess;
  const isReceivedPost = String(postMeta?.status ?? "").toLowerCase() === "received";
  const hasStuckOnTheRoadOrders =
    isOldMailView &&
    !isUnreceivedView &&
    !isRefusedDetail &&
    isPostReceiver &&
    // Skan-qabul bo'lgan bo'lsa — oxirgi qoldiq qabul qilingach ham qabul rejimi (qulf).
    (hasOnTheRoadOrders(currentOrdersFromPost) || scanReceiveLocked);
  /** Holat (eski pochta yoki «Hamma batchlar») bo'yicha faqat o'qish. */
  const isOldByState = (isOldMailView && !hasStuckOnTheRoadOrders) || isAllBatchesDetail;
  const isRegularRefusedDetail =
    !isOldByState &&
    currentOrdersFromPost.length > 0 &&
    currentOrdersFromPost.every((order) => REFUSED_MAIL_ORDER_STATUSES.has(order.status));
  const isEffectiveRefusedDetail = isRefusedDetail || isRegularRefusedDetail;
  /**
   * Holatsiz ochilgan qabul qilingan (RECEIVED) oddiy pochta, ko'ruvchi — uning qabul qiluvchisi bo'lmagan kuryer
   * yoki menejer: qabul rejimi ochilmaydi (aks holda yo'ldagi qator «Pochtani qabul qilish» bilan chiqadi), sahifa
   * eski pochtadagidek faqat o'qish uchun.
   */
  const isForeignReceivedPost =
    !isOldByState && !isEffectiveRefusedDetail && isCourierLikeReceiver && isReceivedPost && !isPostReceiver;
  /** Jo'natilgan o'tkazma, ko'ruvchi — manzil filial menejeri emas: faqat o'qish («Faqat o'qish» + izoh). */
  const isForeignTransferPost = !isOldByState && !isEffectiveRefusedDetail && isReadOnlyForeignTransfer;
  const isOldDetail = isOldByState || isForeignReceivedPost || isForeignTransferPost;
  /**
   * Filial Bosh ofisga jo'natgan bekor pochta (2026-12-19): jo'natgan filial xodimi ochadi, lekin qabulni Bosh ofis
   * qiladi. Holatsiz havolada — qabul joyi (`post.branch_id`) o'z filiali emasligidan.
   */
  const isOutgoingRefused =
    isEffectiveRefusedDetail &&
    !isCourier &&
    !isHqRefusedReceiver &&
    (navState?.direction === "outgoing" ||
      (postBranchId !== "" && viewerBranchId !== "" && postBranchId !== viewerBranchId));
  /**
   * Bosh ofis xodimi filialda kutayotgan bekor pochtani ochdi (2026-12-20): «Filiallarda kutmoqda» ro'yxatidan yoki
   * havoladan (server belgisi) — posilkalar filialda, qabulni filial qiladi (Bosh ofisga server 403 beradi).
   */
  const isBranchWaitingRefused =
    isEffectiveRefusedDetail &&
    isHqRefusedReceiver &&
    (navState?.direction === "branches" || (refusedPostMeta ?? postMeta)?.awaiting_branch_receipt === true);
  /** Bekor pochtani jo'natgan odam (kuryer yoki jo'natgan filial) yoki kuzatayotgan admin ko'ryapti — faqat o'qish. */
  const isReadOnlyRefused = (isCourier && isEffectiveRefusedDetail) || isOutgoingRefused || isBranchWaitingRefused;
  const canReceiveRefusedPost =
    (isCourierLikeReceiver || isHqRefusedReceiver) && !isOutgoingRefused && !isBranchWaitingRefused;
  const shouldReceiveCurrentPost = isEffectiveRefusedDetail ? canReceiveRefusedPost : receiveAccess.canReceive;
  /**
   * Filial menejeri: o'z filialiga jo'natilgan o'tkazma pochtasi (kuryersiz, `post.branch_id` — menejer filiali).
   * Boshqa filialning o'tkazmasi (havola orqali ochilgan) yoki filiali noma'lum — «kelmagan» yo'q (backend — 403).
   */
  const isOwnBranchTransferPost = receiveAccess.isDestinationManager;
  /**
   * Jo'natilgan (`sent`) pochta, qabul rejimi — kuryerning pochtasi yoki menejer filialiga o'tkazma (ega qarori
   * 2026-11-04): qaytarish so'rovi bor buyurtmalar qabul qilinadiganlardan ajratiladi (karta izohida sanaladi).
   */
  const isSentReturnReceive =
    (isCourier || isOwnBranchTransferPost) &&
    shouldReceiveCurrentPost &&
    !isEffectiveRefusedDetail &&
    !isOldDetail &&
    String(postMeta?.status ?? "").toLowerCase() === "sent";
  /**
   * «Bu buyurtma kelmagan — qaytarish so'rovi» — faqat pochtaning o'z kuryeriga yoki manzil filial menejeriga
   * (backend ham shuni tekshiradi).
   */
  const canRequestReturn = isSentReturnReceive && isPostReceiver;
  /**
   * Skan = darhol qabul (2026-11-07): pochtaning qabul qiluvchisi — kuryer (o'z pochtasi) yoki menejer (o'z filialiga
   * kuryersiz o'tkazma); pochta jo'natilgan (`sent`) yoki eski pochtadagi yo'ldagi qoldiq (`view=old`). Bir marta
   * skan-qabul bo'lgach — qulf (pochta `received` bo'lsa ham rejim saqlanadi). Boshqa hamma joyda skan — tanlash.
   */
  const isScanReceive =
    !isRefusedDetail &&
    !isEffectiveRefusedDetail &&
    !isOldDetail &&
    isPostReceiver &&
    (isCourier || isOwnBranchTransferPost) &&
    (String(postMeta?.status ?? "").toLowerCase() === "sent" || hasStuckOnTheRoadOrders || scanReceiveLocked);
  // Qabul rejimi (kuryer/menejer, bekor qilingan pochta) — hozirgidek hammaga;
  // "jo'natish" rejimi — faqat filialga jo'nata oladiganlarga.
  const canShowActionButton = shouldReceiveCurrentPost || isEffectiveRefusedDetail || canDispatchToBranch;
  const fallbackRegionId = toText(navState?.fallbackRegionId);
  const fallbackRegionName = toText(navState?.fallbackRegionName);
  /**
   * Faqat SHU pochtaning buyurtmalari. Ilgari pochta bo'sh bo'lsa viloyatning boshqa buyurtmalari «shu pochtaniki» deb
   * chiqarilardi (viloyat zaxirasi): ular qabulga tanlanar, server esa rad etardi (2026-12-19) — endi bo'sh holat.
   */
  const rawOrders = useMemo<PostOrder[]>(() => {
    // «Hamma batchlar» dan ochilgan tarix — pochta emas, ro'yxat bo'sh (v1 dagidek).
    if (isAllBatchesDetail) return [];
    if (isUnreceivedView) return regularOrdersFromPost.filter((order) => Boolean(order.unreceived_at));
    return isRefusedDetail ? refusedOrdersFromPost : regularOrdersFromPost;
  }, [isAllBatchesDetail, isUnreceivedView, isRefusedDetail, refusedOrdersFromPost, regularOrdersFromPost]);
  const orders = useMemo(
    () =>
      rawOrders.filter((order) => {
        // Tarix (eski) ko'rinishida hamma buyurtma ko'rinadi — shu sahifada
        // qabul qilingan qoldiqlar ham (LC-11), faqat ish rejimida yashiriladi.
        if (!isOldDetail && sentOrderIds.has(order.id)) return false;
        // Skan-qabulga yuborilganlar (navbatda yoki qabul qilingan) — ro'yxatdan darhol chiqadi.
        if (!isOldDetail && scanHiddenAll.has(order.id)) return false;
        // Ish rejimi — faqat hozir pochtadagilar (#618: sobiq a'zo tanlanmaydi, sanalmaydi, qabul qilinmaydi).
        if (!isOldDetail && !isInPostNow(order)) return false;

        if (
          shouldReceiveCurrentPost &&
          !isEffectiveRefusedDetail &&
          !isOldDetail &&
          order.status !== "on the road"
        ) {
          return false;
        }
        // Kuryer / filial menejeri: qaytarish so'rovi bor buyurtma qabul qilinmaydi (QR'i skanerlanmagan bo'lsa) —
        // izohda sanaladi.
        if (isSentReturnReceive && order.return_requested === true && !reclaimedOrderIds.has(order.id)) {
          return false;
        }

        return true;
      }),
    [
      rawOrders,
      sentOrderIds,
      scanHiddenAll,
      shouldReceiveCurrentPost,
      isEffectiveRefusedDetail,
      isOldDetail,
      isSentReturnReceive,
      reclaimedOrderIds,
    ],
  );
  /**
   * Jo'natilgan pochtada (kuryerniki yoki menejer filialiga o'tkazma) qaytarish so'rovi yuborilgan buyurtmalar —
   * karta izohi. O'tkazma pochtasida ular yo'lda; kuryer pochtasida 2026-12-04 dan kuryerda «Kutilmoqda»
   * (`waiting` + belgi, marketga qaytarish sababisiz) — skanerlansa so'rov qaytarib olinadi.
   */
  const requestedOrders = useMemo(
    () =>
      isSentReturnReceive
        ? rawOrders.filter(
            (order) =>
              isInPostNow(order) &&
              (order.status === "on the road" ||
                (!isOwnBranchTransferPost && order.status === "waiting" && isCourierHeldNotFoundRequest(order))) &&
              order.return_requested === true &&
              !reclaimedOrderIds.has(order.id) &&
              // So'rovi bor buyurtma skanerlab qabul qilinsa — izohdan ham chiqadi.
              !scanHiddenAll.has(order.id),
          )
        : [],
    [isSentReturnReceive, isOwnBranchTransferPost, rawOrders, reclaimedOrderIds, scanHiddenAll],
  );
  const requestedOrderIds = useMemo(() => new Set(requestedOrders.map((order) => order.id)), [requestedOrders]);
  /** Skaner ro'yxati: qabul qilinadiganlar + so'rovi borlar (QR'i skanerlansa, buyurtma ro'yxatga qaytadi). */
  const scanOrders = useMemo(
    () => (requestedOrders.length > 0 ? [...orders, ...requestedOrders] : orders),
    [orders, requestedOrders],
  );
  const homeStats = useMemo(() => {
    const homeOrders = orders.filter(
      (order: PostOrder) => order.where_deliver === "address",
    );
    return {
      homeOrders: homeOrders.length,
      homeOrdersTotalPrice: homeOrders.reduce(
        (sum: number, order: PostOrder) => sum + order.total_price,
        0,
      ),
    };
  }, [orders]);
  const centerStats = useMemo(() => {
    const centerOrders = orders.filter(
      (order: PostOrder) => order.where_deliver === "center",
    );
    return {
      centerOrders: centerOrders.length,
      centerOrdersTotalPrice: centerOrders.reduce(
        (sum: number, order: PostOrder) => sum + order.total_price,
        0,
      ),
    };
  }, [orders]);

  // ─── Checkbox state ────────────────────────────────────────────────────────
  const {
    selectedIds,
    allSelected,
    someSelected,
    toggleAll,
    toggleOne,
    selectOne,
    deselectOne,
    clearSelection,
    setManySelected,
  } = useMailDetailState(orders);

  // ─── Qidiruv va takroriy telefonlar (MD-1) ────────────────────────────────
  // Qidiruv: xodim jo'natish, menejer qabul rejimi (maketlar) va rad etilgan pochta (ega qarori 2026-11-09 — maket
  // yo'q, eng yaqini `admin-mails-detail-search`); kuryer va eski pochtada yo'q.
  const searchMode: "send" | "receive" | "refused" | null =
    isOldDetail || isCourier
      ? null
      : isEffectiveRefusedDetail
        ? "refused"
        : role === "manager"
          ? shouldReceiveCurrentPost
            ? "receive"
            : null
          : "send";
  /** Takroriy telefonlar banneri — faqat jo'natish va qabul rejimida (rad etilgan pochtada — faqat qidiruv). */
  const duplicatesMode = searchMode === "refused" ? null : searchMode;
  // `q` — URL'da (`replace`; rejim `location.state` da saqlanadi). Maydon MAHALLIY qoralamaga bog'langan: router
  // har bir joylashuv o'zgarishini `startTransition` ichida qo'llaydi — URL'ga bevosita bog'langan maydonda kursor
  // oxirga sakraydi, tez yozilgan harflar yo'qoladi (IME ham buziladi). URL kechikish bilan yoziladi; tozalash,
  // chip va skandan keyingi tiklash — darhol.
  const [queryDraft, setQueryDraft] = useState(mailQuery);
  /** Oxirgi o'zimiz URL'ga yozgan (yoki URL'dan olgan) `q`. */
  const [writtenQuery, setWrittenQuery] = useState(mailQuery);
  const [prevMailQuery, setPrevMailQuery] = useState(mailQuery);
  if (prevMailQuery !== mailQuery) {
    // URL tashqaridan o'zgardi (back/forward, boshqa pochta) — maydon ham. O'zimiz yozgan qiymat — maydon tegilmaydi.
    setPrevMailQuery(mailQuery);
    if (mailQuery !== writtenQuery) {
      setWrittenQuery(mailQuery);
      setQueryDraft(mailQuery);
    }
  }
  /** Jadval qoralamadan bir qadam orqada (sekin telefonda yozish tormozlanmasin). */
  const appliedQuery = useDeferredValue(queryDraft);
  const searchResult = useMemo(
    () => filterMailOrders(orders, searchMode ? appliedQuery : ""),
    [appliedQuery, orders, searchMode],
  );
  const duplicateGroups = useMemo(() => (duplicatesMode ? findDuplicatePhones(orders) : []), [orders, duplicatesMode]);
  const duplicateMap = useMemo(() => duplicateSiblings(duplicateGroups), [duplicateGroups]);
  const duplicateNote = useCallback(
    (order: PostOrder) => {
      const siblings = duplicateMap.get(String(order.id));
      return siblings?.length
        ? t("detailPage.duplicates.rowBadgeTitle", { ids: siblings.map(formatOrderIdRef).join(", ") })
        : null;
    },
    [duplicateMap, t],
  );

  const isLeavingPage = useIsLeavingPage();
  const writeMailQuery = useCallback(
    (value: string) => {
      // Boshqa bo'limga o'tilgan, fayli hali yuklanmoqda — kechikkan yozuv o'tishni bekor qilmasin.
      if (isLeavingPage()) return;
      setWrittenQuery(value);
      const next = value ? `?${new URLSearchParams({ q: value }).toString()}` : "";
      navigate({ pathname: location.pathname, search: next }, { replace: true, state: location.state });
    },
    [isLeavingPage, location.pathname, location.state, navigate],
  );
  // Kechikkan yozuv ENG SO'NGGI `writeMailQuery` ni chaqiradi (yo'l / `location.state` kutish orasida o'zgarishi mumkin).
  const writeMailQueryRef = useRef(writeMailQuery);
  useEffect(() => {
    writeMailQueryRef.current = writeMailQuery;
  });
  useEffect(() => {
    if (queryDraft === writtenQuery) return;
    const timer = window.setTimeout(() => writeMailQueryRef.current(queryDraft), MAIL_QUERY_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [queryDraft, writtenQuery]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchEditsRef = useRef<SearchEdit[]>([]);
  const queryDraftRef = useRef(queryDraft);
  useEffect(() => {
    queryDraftRef.current = queryDraft;
  }, [queryDraft]);
  /** Darhol qo'llash (chip, tozalash, skandan keyin tiklash): qoralama va URL birga. */
  const applyMailQuery = useCallback(
    (value: string) => {
      queryDraftRef.current = value;
      setQueryDraft(value);
      writeMailQuery(value);
    },
    [writeMailQuery],
  );
  const handleQueryChange = useCallback(
    (value: string) => {
      searchEditsRef.current = [
        ...searchEditsRef.current.slice(-63),
        { before: queryDraftRef.current, after: value, at: Date.now() },
      ];
      if (!value) {
        applyMailQuery("");
        return;
      }
      queryDraftRef.current = value;
      setQueryDraft(value);
    },
    [applyMailQuery],
  );
  /** USB skan qidiruv maydoniga ham yozilgan bo'lsa — maydon skandan oldingi qiymatiga qaytadi. */
  const restoreQueryAfterScan = useCallback(
    (source: ScanSource) => {
      if (source !== "keyboard" || !searchInputRef.current) return;
      if (document.activeElement !== searchInputRef.current) return;
      const before = valueBeforeScan(searchEditsRef.current, Date.now());
      searchEditsRef.current = [];
      if (before === null || before === queryDraftRef.current) return;
      applyMailQuery(before);
    },
    [applyMailQuery],
  );
  /**
   * Qidiruv maydoniga TEZ yozib Enter bosilgani (USB skanerga o'xshaydi): «kod» shu pochtadagi buyurtmalarni
   * ism / tuman / market bo'yicha topsa — bu qidiruv, skan emas («Bu pochtada yo'q» va tiklash yo'q).
   */
  const isTypedSearchInField = useCallback(
    (rawValue: string, source: ScanSource) =>
      source === "keyboard" &&
      searchMode !== null &&
      searchInputRef.current !== null &&
      document.activeElement === searchInputRef.current &&
      looksLikeTypedSearch(orders, rawValue),
    [orders, searchMode],
  );
  const activeDuplicateKey = duplicateGroups.find((group) => isPhoneQuery(queryDraft, group))?.key ?? null;
  const toggleDuplicatePhone = useCallback(
    (group: DuplicatePhoneGroup, active: boolean) => applyMailQuery(active ? "" : group.phone),
    [applyMailQuery],
  );
  // Kamera ro'yxati: skan tartibi (`order:<id>` / `missing:<kod>`) va pochtada yo'q kodlar.
  const { recent: recentScanKeys, touch: touchRecentScan, clear: clearRecentScans } = useRecentScans();
  const [rejectedCodes, setRejectedCodes] = useState<string[]>([]);
  // Boshqa pochta / paketga o'tilsa (sahifa qayta o'rnatilmaydi) — kamera ro'yxati yangidan. Effekt emas, render
  // paytida (React tavsiyasi): oldingisining «… yo'q» qatorlari bir kadr ham yangisida turmaydi.
  const [scanListOwner, setScanListOwner] = useState(id);
  if (scanListOwner !== id) {
    setScanListOwner(id);
    setRejectedCodes([]);
    clearRecentScans();
  }
  const hasRefusedOrders = orders.some((order) => REFUSED_MAIL_ORDER_STATUSES.has(order.status));
  const canManualSelectRefusedOrder =
    !isOldDetail &&
    !isReadOnlyRefused &&
    canReceiveRefusedPost &&
    (isEffectiveRefusedDetail || hasRefusedOrders);

  // ─── Modal state (faqat courier bo'lmaganlar uchun) ────────────────────────
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCheckingCouriers, setIsCheckingCouriers] = useState(false);
  const [sendTargets, setSendTargets] = useState<SendTargets>(EMPTY_SEND_TARGETS);
  const [retryingSendTarget, setRetryingSendTarget] = useState<SendKind | null>(null);

  // ─── Receive post hook (faqat courier uchun) ──────────────────────────────
  const receivePost = useReceivePost();
  const requestOrderReturn = useRequestOrderReturn();
  const receiveCanceledPost = useReceiveCanceledPost();
  const returnCanceledOrders = useReturnCanceledOrders();
  /** Rad etilgan pochtadagi ikki amal (qabul, filialga qaytarish) bir vaqtda yurmaydi. */
  const isRefusedActionBusy = receiveCanceledPost.isPending || returnCanceledOrders.isPending;
  const isReceiving = isEffectiveRefusedDetail
    ? receiveCanceledPost.isPending
    : receivePost.isPending;

  // ─── HQ: rad etilgan pochta → «Filialga qaytarish» ────────────────────────
  /** HQ qabul qiluvchisi rad etilgan pochtada: tanlanmaganlar pochtada qoladi, qaytarish — alohida amal. */
  const isHqRefusedFlow = isEffectiveRefusedDetail && isHqRefusedReceiver && !isOldDetail && !isBranchWaitingRefused;
  const senderBranchId = toText(refusedPostMeta?.branch?.id);
  const senderBranchName = refusedPostMeta?.branch?.name?.trim() || null;
  /**
   * Faqat filial jo'natgan, hali ochiq (`canceled`) pochtada: jo'natgan filial (`post.branch`) bor va u qabul
   * joyining o'zi (HQ, `post.branch_id`) emas. HQ kuryeri olib kelgan pochtada (jo'natuvchi — HQ) tugma yo'q.
   */
  /** Ombor e2e G bloki: HQ rad etilgan pochtasini filial jo'natgan (kuryer olib kelgan emas) — yo'riqnoma matni boshqa. */
  const refusedFromBranch =
    isHqRefusedFlow &&
    Boolean(senderBranchId) &&
    Boolean(senderBranchName) &&
    senderBranchId !== toText(refusedPostMeta?.branch_id);
  const canReturnToSender =
    refusedFromBranch && String(refusedPostMeta?.status ?? "").toLowerCase() === "canceled";
  // Pochtadan o'chirish (yokjwjXG): faqat superadmin, faqat jo'natilmagan (NEW) pochta.
  const deleteFromPost = useDeleteOrdersFromPost();
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[]>([]);
  const [deleteError, setDeleteError] = useState("");
  const postStatus = postMeta?.status ?? null;
  // Holat badge'i: server holati birlamchi; u yo'q, lekin pochta rad etilgan deb aniqlangan bo'lsa — «Rad etilgan».
  // Menejerga jo'natilgan (`sent`) pochta uning qabul ekranida «Yangi» (`manager-mails-detail-receive`, ro'yxatdagidek).
  const isManagerIncoming =
    role === "manager" && !isOldDetail && !isEffectiveRefusedDetail && String(postStatus ?? "").toLowerCase() === "sent";
  const headerStatus = getPostStatusBadge(
    isManagerIncoming ? "new" : (postStatus ?? (isEffectiveRefusedDetail ? "canceled" : null)),
  );
  const canDeleteFromPost =
    role === "superadmin" && !isEffectiveRefusedDetail && !isOldDetail && postStatus === "new";

  // ─── ZQ5cb1KC: Bosh ofis jo'natishi — tanlov skan bilan, qoldiq sabab bilan ──
  const isSuperadmin = role === "superadmin";
  /** Pochtani jo'natish rejimi (`SendPostModal` shu rejimda ochiladi): Bosh ofis xodimi, qabul yoki tarix emas. */
  const isHqDispatchMode =
    canDispatchToBranch &&
    !isCourierLikeReceiver &&
    !isEffectiveRefusedDetail &&
    !isOldDetail &&
    !shouldReceiveCurrentPost &&
    !isScanReceive;
  /**
   * Registrator va admin: tanlov FAQAT QR skan yoki EL raqamini qo'lda kiritish bilan — katakcha, qatorni bosish va
   * «Barchasini tanlash» yo'q (tanlangani bekor qilinadi). Superadmin «Barchasini tanlash» bilan qoladi, lekin
   * skansiz tanlov sababi so'raladi (server ham shuni tekshiradi).
   */
  const scanOnlySelection = isHqDispatchMode && !isSuperadmin;
  /** Tanlangan buyurtma qanday tanlangani: QR skan (kamera / USB) yoki EL raqami qo'lda. Belgisi yo'q — skansiz. */
  const [scanMarks, setScanMarks] = useState<ReadonlyMap<string, "scan" | "manual">>(() => new Map());
  useEffect(() => {
    // Tanlovdan chiqqan buyurtma belgisi ham ketadi (keyin «Barchasini tanlash» bilan qaytsa — skansiz).
    setScanMarks((prev) => {
      if (prev.size === 0) return prev;
      const next = new Map(prev);
      for (const orderId of prev.keys()) if (!selectedIds.has(orderId)) next.delete(orderId);
      return next.size === prev.size ? prev : next;
    });
  }, [selectedIds]);
  const markScanned = useCallback((orderId: string, source?: ScanSource) => {
    const kind = source === "manual" ? "manual" : "scan";
    setScanMarks((prev) => (prev.get(orderId) === kind ? prev : new Map(prev).set(orderId, kind)));
  }, []);
  /** Avvalgi jo'natishda sabab bilan qoldirilganlar — ro'yxat tepasida, eng eskisi birinchi. */
  const leftBehindOrders = useMemo(
    () =>
      isHqDispatchMode
        ? orders
            .filter((order) => Boolean(order.left_behind?.first_left_at))
            .sort((a, b) => String(a.left_behind?.first_left_at).localeCompare(String(b.left_behind?.first_left_at)))
        : [],
    [isHqDispatchMode, orders],
  );
  const tableOrders = useMemo(() => {
    if (leftBehindOrders.length === 0) return orders;
    const leftIds = new Set(leftBehindOrders.map((order) => order.id));
    return [...leftBehindOrders, ...orders.filter((order) => !leftIds.has(order.id))];
  }, [leftBehindOrders, orders]);

  // ─── Region nomi ──────────────────────────────────────────────────────────
  // `regionLabel` — aniq viloyat (yo'q bo'lsa `null`); `regionName` — sarlavha uchun, pochta raqami bilan to'ldirilgan.
  const regionLabel = useMemo(
    () =>
      // 4YZcTTDQ: pochtaning o'z viloyati (`data.post.region`) birlamchi — buyurtmalar bo'sh yoki tuman
      // boshqa viloyatga o'tkazilgan bo'lsa ham to'g'ri; qolganlari — eski backend uchun zaxira.
      postMeta?.region?.name ??
      orders[0]?.district?.region?.name ??
      orders[0]?.region?.name ??
      (fallbackRegionName || null),
    [postMeta, orders, fallbackRegionName],
  );
  const regionName =
    regionLabel ??
    (isEffectiveRefusedDetail
      ? t("refusedMailNumber", { id: postId })
      : t("mailNumberWithId", { id: postId }));

  // ─── Region ID (manzil filiallar uchun) ───────────────────────────────────
  // fix3 LC-09: pochtaning o'z viloyati (tuman qayta biriktirilgan bo'lsa ham
  // to'g'ri), birinchi buyurtmaning geografik viloyati EMAS.
  const regionId = useMemo(
    () => resolveDispatchRegionId(postMeta?.region_id || fallbackRegionId, orders),
    [postMeta, fallbackRegionId, orders],
  );

  const selectScannedOrder = useCallback((order: PostOrder, source?: ScanSource) => {
    if (selectedIds.has(order.id)) {
      // ZQ5cb1KC: «Barchasini tanlash» bilan (skansiz) tanlangan buyurtma endi skanerlandi — skan deb belgilanadi.
      if (isHqDispatchMode && !scanMarks.has(order.id)) {
        markScanned(order.id, source);
        touchRecentScan(`order:${order.id}`);
        void playScanFeedback("success", t("detailPage.cameraSelected", { id: orderNumberFromId(order.id) }), undefined, { voice: "selected" });
        scanNotify.success(t("orderSelected"), { description: formatOrderIdRef(order.id), duration: 2000 });
        return;
      }
      void playScanFeedback("duplicate", t("common:scannerFeedbackDuplicate"));
      scanNotify.warning(t("common:scannerFeedbackDuplicate"), { description: formatOrderIdRef(order.id), duration: 2000 });
      return;
    }

    // Kuryer / filial menejeri: qaytarish so'rovi bor buyurtmaning QR'i — posilka kelgan; u qabul qilinadiganlarga
    // qaytib tanlanadi (bloklanmaydi: qabul qilinsa backend so'rovni bekor qiladi).
    const reclaimed = requestedOrderIds.has(order.id);
    if (reclaimed) {
      setReclaimedOrderIds((prev) => new Set(prev).add(order.id));
      setSentOrderIds((prev) => {
        if (!prev.has(order.id)) return prev;
        const next = new Set(prev);
        next.delete(order.id);
        return next;
      });
    }
    selectOne(order.id);
    markScanned(order.id, source);
    touchRecentScan(`order:${order.id}`);
    void playScanFeedback("success", t("detailPage.cameraSelected", { id: orderNumberFromId(order.id) }), undefined, { voice: "selected" });
    scanNotify.success(t("orderSelected"), {
      description: reclaimed ? t("detailPage.requestReturn.scannedRequested", { id: orderNumberFromId(order.id) }) : formatOrderIdRef(order.id),
      duration: reclaimed ? 4000 : 2000,
    });
  }, [isHqDispatchMode, markScanned, requestedOrderIds, scanMarks, selectOne, selectedIds, t, touchRecentScan]);

  const scanNotFound = useScanNotFoundMemory();
  const rejectScannedCode = useCallback((rawValue: string) => {
    const code = extractScannerToken(rawValue) ?? rawValue.trim();
    setRejectedCodes((prev) => (prev.includes(code) ? prev : [...prev, code]));
    touchRecentScan(`missing:${code}`);
    void playScanFeedback("missing", t("detailPage.cameraNotInMail"));
  }, [t, touchRecentScan]);

  /** Skan javobini olib bo'lmadi: 404 — bu pochtada yo'q kod (ro'yxatda «rad etildi»); boshqa xato — tekshirib bo'lmadi. */
  const reportScanLookupError = useCallback((rawValue: string, error: unknown) => {
    if (getErrorStatus(error) === 404) {
      rejectScannedCode(rawValue);
      scanNotify.warning(t("qrNotFound"), { description: t("mailScanMissing"), duration: 3000 });
      return;
    }
    // Begona QR (#620, anKpzwxk): boshqa filial buyurtmasi — lokal sarlavha va izoh, «QR topilmadi» emas.
    const scope = readQrScopeText(t, error);
    if (scope) {
      void playScanFeedback("error", scope.line);
      scanNotify.error(scope.title, { description: scope.description || undefined, duration: 3000 });
      return;
    }
    // Tarmoq, vaqt, 5xx, 429 — qidiruv bajarilmadi, bu «QR topilmadi» EMAS (skan auditi #48): qayta skan odatda o'tadi,
    // kod «Bu pochtada yo'q» ro'yxatiga tushmaydi.
    const reason = scanLookupFailureReason(t, error, { tooMany: t("scanTooManyRequests") });
    void playScanFeedback("error", t("scanCheckFailed"));
    // Skaner oqimi: xato qisqa turadi (v1 dagidek 3 s) — keyingi skanerlashda ekran to'silib qolmasin.
    scanNotify.error(t("scanCheckFailed"), {
      description: reason,
      duration: 3000,
    });
  }, [rejectScannedCode, t]);

  /**
   * Pochtaga sahifa ochilgandan keyin qo'shilgan buyurtma (#47) — qayta so'rovdan keyin ro'yxatda paydo bo'lganda
   * tanlanadi (tanlov ro'yxatdagi qatorlarga qisqaradi — qator kelmasdan tanlab bo'lmaydi). `after` — shu vaqtdan
   * keyingi javob: unda ham ro'yxatda yo'q bo'lsa (masalan shu sahifada jo'natilgan) — «Bu pochtada yo'q».
   */
  const [pendingScanSelect, setPendingScanSelect] = useState<{
    id: string;
    rawValue: string;
    after: number;
    source?: ScanSource;
  } | null>(null);
  const regularUpdatedAt = regularDataUpdatedAt ?? 0;
  useEffect(() => {
    if (!pendingScanSelect) return;
    const row = scanOrders.find((order) => String(order.id) === pendingScanSelect.id);
    if (row) {
      setPendingScanSelect(null);
      selectScannedOrder(row, pendingScanSelect.source);
      return;
    }
    if (regularUpdatedAt < pendingScanSelect.after) return;
    setPendingScanSelect(null);
    rejectScannedCode(pendingScanSelect.rawValue);
    scanNotify.warning(t("qrNotFound"), { description: t("mailScanMissing"), duration: 3000 });
  }, [pendingScanSelect, regularUpdatedAt, rejectScannedCode, scanOrders, selectScannedOrder, t]);

  /**
   * Tanlash rejimi (jo'natish, rad etilgan pochta): indeksda yo'q kod. Faqat AYNAN o'sha buyurtma (#46): id / QR token
   * / skan javobidagi id — ilgari moslik topilmasa bir xil mijoz + market (+ tuman) dagi BOSHQA buyurtma tanlanardi va
   * uning o'z skani «allaqachon tanlangan» bo'lardi. Pochtaga keyin qo'shilgan buyurtma (#47): javobdagi `post_id` shu
   * pochta bo'lsa (yoki noma'lum, sahifadagi pochta eskirgan bo'lsa) pochta bir marta qayta so'raladi.
   */
  const handleMissingScannedOrder = useCallback(async (rawValue: string, source: ScanSource) => {
    const rawCandidates = normalizeScannerCandidates(rawValue, window.location.origin);
    const rejectMissing = () => {
      rejectScannedCode(rawValue);
      scanNotify.warning(t("qrNotFound"), { description: t("mailScanMissing"), duration: 3000 });
    };

    try {
      const detail = await fetchScanDetail(rawValue, {
        orderOnly: true,
        notFound: scanNotFound,
        fresh: source === "manual",
      });
      const scannedOrder = detail.type === "order" ? unwrapScannedOrder(detail.data) : {};
      const matchedOrder = findExactScannedRow(scanOrders, scannedOrderKeys(scannedOrder, rawCandidates));
      if (matchedOrder) {
        selectScannedOrder(matchedOrder, source);
        return;
      }

      const scannedId = toText(scannedOrder.id);
      const scannedPostId = toText(scannedOrder.post_id);
      const canRefreshPost = !isRefusedDetail && !isAllBatchesDetail && Boolean(postId) && Boolean(scannedId);
      const mayBeInThisPost =
        scannedPostId === String(postId) ||
        (!scannedPostId && Date.now() - regularUpdatedAt > SCAN_MISS_REFRESH_AGE_MS);
      if (!canRefreshPost || !mayBeInThisPost) {
        rejectMissing();
        return;
      }

      // `cancelRefetch: false` — yo'ldagi so'rov bo'lsa o'shaning javobi kutiladi (ketma-ket skanlarda bitta so'rov).
      const result = await refetchRegularDetail({ cancelRefetch: false });
      // Qayta so'rov yiqildi (429, vaqt, 5xx) — eski ro'yxat bo'yicha «Bu pochtada yo'q» deyilmaydi: tekshirib bo'lmadi.
      if (result?.isError) {
        reportScanLookupError(rawValue, result.error);
        return;
      }
      const freshRows = result?.data?.data?.allOrdersByPostId ?? [];
      const inPost = freshRows.some((order) => String(order.id) === scannedId && isInPostNow(order));
      if (!inPost) {
        rejectMissing();
        return;
      }
      setPendingScanSelect({ id: scannedId, rawValue, after: result?.dataUpdatedAt ?? 0, source });
    } catch (error) {
      reportScanLookupError(rawValue, error);
    }
  }, [
    isAllBatchesDetail,
    isRefusedDetail,
    postId,
    refetchRegularDetail,
    regularUpdatedAt,
    rejectScannedCode,
    reportScanLookupError,
    scanNotFound,
    scanOrders,
    selectScannedOrder,
    t,
  ]);

  // Ro'yxatdan kelingan bo'lsa — uning oxirgi holatiga (filtr, sahifa, skroll), aks holda tab manziliga.
  const handleBack = useCallback(() => {
    const viewSearch: Record<string, string> = { outgoing: "?view=sent", branches: "?view=branches" };
    const search = fromSearch || (viewSearch[navState?.direction ?? ""] ?? "");
    returnTo(`${getMailTabPath(normalizeMailTab(fromTab))}${search}`);
  }, [fromSearch, fromTab, navState?.direction, returnTo]);

  const count = useCallback((value: number) => formatNumberLocalized(value, { language }), [language]);

  // ─── Skan = darhol qabul (2026-11-07) ─────────────────────────────────────
  // Skaner indeksi — pochtadagi HAMMA joriy qator (yo'ldagi, qaytarish so'ralgan, kutilmoqda): ro'yxat bo'shasa ham
  // USB tinglaydi, qabul qilingan buyurtmaning qayta skani esa «Allaqachon qabul qilingan» bo'ladi (so'rovsiz).
  const scanReceiveIndex = useMemo(
    () => (isScanReceive ? currentOrdersFromPost : []),
    [currentOrdersFromPost, isScanReceive],
  );
  /** Shu ochilishda yuborilgan (javobi kutilayotgan) va qabul qilingan buyurtmalar — tez ketma-ket skanlar uchun ref. */
  const scanPendingRef = useRef(new Set<string>());
  const scanReceivedRef = useRef(new Set<string>());
  const queuedOrderIdsRef = useRef(queuedOrderIds);
  const scanVisibleOrdersRef = useRef(orders);
  const scanReceiveIndexRef = useRef(scanReceiveIndex);
  const isScanQueueBusyRef = useRef(isScanQueueBusy);
  const handleBackRef = useRef(handleBack);
  useEffect(() => {
    queuedOrderIdsRef.current = queuedOrderIds;
    scanVisibleOrdersRef.current = orders;
    scanReceiveIndexRef.current = scanReceiveIndex;
    isScanQueueBusyRef.current = isScanQueueBusy;
    handleBackRef.current = handleBack;
  });
  // Boshqa pochta — yangi to'plamlar (oldingi pochtaning so'rovlari o'z to'plamini yangilaydi).
  useEffect(() => {
    scanPendingRef.current = new Set();
    scanReceivedRef.current = new Set();
  }, [postId]);
  const mountedRef = useRef(false);
  const doneTimerRef = useRef<number | null>(null);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
      doneTimerRef.current = null;
    };
  }, []);

  /** Pochta to'liq qabul qilindi (javob `post_status: received`, navbat bo'sh) — xabar va ~1.5 s dan keyin orqaga. */
  const finishScanReceive = useCallback(() => {
    notify.success(t("detailPage.scanReceive.done"), {
      description: mountedRef.current ? t("detailPage.scanReceive.doneText") : undefined,
    });
    // Sahifadan chiqib ketilgan (navbat orqada tugadi) — hech qayoqqa o'tilmaydi.
    if (!mountedRef.current) return;
    // Kamera ochiq bo'lsa xabar uning ichida (ovozsiz — skan ovozi allaqachon chalingan).
    void playScanFeedback("success", t("detailPage.scanReceive.done"), undefined, { silent: true });
    if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
    doneTimerRef.current = window.setTimeout(() => {
      doneTimerRef.current = null;
      if (mountedRef.current && !isScanQueueBusyRef.current && scanPendingRef.current.size === 0) {
        handleBackRef.current();
      }
    }, SCAN_RECEIVE_DONE_BACK_MS);
  }, [t]);

  /**
   * Skanerlangan buyurtmani darhol qabul qilish: navbatda / allaqachon qabul qilingan — «Allaqachon qabul qilingan»
   * (so'rovsiz); yo'lda emas — xato (so'rovsiz); aks holda optimistik (ovoz, xabar, qator yashiriladi) va
   * `PATCH post/receive/:id {order_ids: [id], scan: true}` navbatga. Qaytarish so'ralgan buyurtma ham to'g'ridan
   * qabul qilinadi (backend so'rovni bekor qiladi) — `reclaimedOrderIds` ga tegilmaydi.
   */
  /**
   * 2026-12-04: kuryerning o'z pochtasidagi «topilmagan» so'rovi (kuryerda «Kutilmoqda» + belgi, marketga qaytarish
   * sababisiz) — skan bilan qaytarib olinadi. O'tkazma pochtasi (menejer) — yo'q (u yerda so'rovli buyurtma yo'lda).
   */
  const isCourierWithdrawableRequest = useCallback(
    (order: PostOrder) =>
      isCourier &&
      !isOwnBranchTransferPost &&
      String(order.status ?? "").toLowerCase() === "waiting" &&
      isCourierHeldNotFoundRequest(order),
    [isCourier, isOwnBranchTransferPost],
  );
  const receiveScannedOrder = useCallback(
    (order: PostOrder, source?: ScanSource) => {
      if (!postId) return;
      const orderId = String(order.id);
      touchRecentScan(`order:${orderId}`);
      const pending = scanPendingRef.current;
      const received = scanReceivedRef.current;
      // 2026-12-04: kuryerning o'z «topilmagan» so'rovi (kuryerda «Kutilmoqda» + belgi) — skan so'rovni qaytarib
      // oladi (backend faqat belgini o'chiradi), «allaqachon qabul qilingan» emas.
      const withdrawsRequest = isCourierWithdrawableRequest(order);
      if (
        pending.has(orderId) ||
        received.has(orderId) ||
        queuedOrderIdsRef.current.has(orderId) ||
        (String(order.status ?? "").toLowerCase() === "waiting" && !withdrawsRequest)
      ) {
        const message = t("detailPage.scanReceive.duplicate", { id: orderNumberFromId(orderId) });
        void playScanFeedback("duplicate", message, source);
        scanNotify.warning(message, { duration: 2000 });
        return;
      }
      if (!withdrawsRequest && !isScanReceivableStatus(order.status)) {
        const message = t("detailPage.scanReceive.notReceivable", { id: orderNumberFromId(orderId) });
        void playScanFeedback("error", message, source);
        scanNotify.error(message, { duration: 3000 });
        return;
      }

      pending.add(orderId);
      setScanReceiveLocked(true);
      setScanHiddenIds((prev) => new Set(prev).add(orderId));
      setScanLog((prev) => ({ ...prev, [orderId]: { order, status: "pending" } }));
      // «N ta qoldi» — ko'rinadigan qabul qilinadiganlar minus navbatdagilar (lokal hisob, ref'lar orqali: tez
      // ketma-ket skanlarda ham to'g'ri).
      const left = scanVisibleOrdersRef.current.filter(
        (row) => !pending.has(row.id) && !received.has(row.id) && !queuedOrderIdsRef.current.has(row.id),
      ).length;
      const leftValue = count(left);
      void playScanFeedback("success", t("detailPage.scanReceive.received", { id: orderNumberFromId(orderId) }), source, {
        voice: "received",
        text: t("detailPage.scanReceive.left", { value: leftValue, count: left }),
      });
      scanNotify.success(t("detailPage.scanReceive.toast", { id: orderNumberFromId(orderId), value: leftValue, count: left }), {
        duration: 2000,
      });

      /** `heading` — o'z sarlavhasi («qayta skanerlang» siz); `sticky` — xabar foydalanuvchi yopguncha turadi. */
      const fail = (reason: string | null, heading?: string, sticky = false) => {
        pending.delete(orderId);
        setScanHiddenIds((prev) => {
          if (!prev.has(orderId)) return prev;
          const next = new Set(prev);
          next.delete(orderId);
          return next;
        });
        setScanLog((prev) => ({ ...prev, [orderId]: { order, status: "failed" } }));
        const title = heading ?? t("detailPage.scanReceive.failed", { id: orderNumberFromId(orderId) });
        void playScanFeedback("error", title, undefined, reason ? { text: reason } : {});
        scanNotify.error(title, { description: reason ?? undefined, duration: sticky ? undefined : 6000 });
      };

      // `Promise.resolve().then` — so'rov xatosi (hatto sinxron) ham shu yerda ushlanadi, skan oqimi uzilmaydi.
      void Promise.resolve()
        .then(() => scanReceivePost.mutateAsync({ postId, payload: { order_ids: [orderId], scan: true } }))
        .then(
          (response) => {
            const outcome = readScanReceiveOutcome(response, orderId);
            if (!outcome.ok) {
              fail(outcome.error);
              return;
            }
            pending.delete(orderId);
            received.add(orderId);
            setScanLog((prev) => ({ ...prev, [orderId]: { order, status: "received" } }));
            if (outcome.postStatus === "received" && pending.size === 0) finishScanReceive();
          },
          (error: unknown) => {
            // #621 `post_receive_manager_only`: qabul faqat manzil filial menejerida — qayta skan foydasiz:
            // «Pochta qabul qilinmadi» + sabab (qolguncha turadi), sahifa yangilanadi (`handleReceive` dagidek).
            const rejection = readBackendRejection(error);
            if (rejection.reason === "post_receive_manager_only") {
              const text = coverageRejectionText(t, rejection, { context: "receive", fallbackTitle: "" });
              fail(text.description, text.title, true);
              void refetchRegularDetail();
              return;
            }
            // COURIER-SCAN: kuryer bu buyurtmani o'tkazma pochtasidan skan bilan olib ketgan — u endi pochtada emas,
            // qayta skan foydasiz: o'z sarlavhasi («№X kuryerda: <ism>»), sahifa yangilanadi (qator va
            // «Pochtani qabul qilish — n ta» soni).
            if (rejection.reason === "order_taken_by_courier") {
              const name = typeof rejection.details.courier_name === "string" ? rejection.details.courier_name.trim() : "";
              fail(
                t("detailPage.scanReceive.takenByCourierText"),
                name
                  ? t("detailPage.scanReceive.takenByCourier", { id: orderNumberFromId(orderId), name })
                  : t("detailPage.scanReceive.takenByCourierNoName", { id: orderNumberFromId(orderId) }),
              );
              void refetchRegularDetail();
              return;
            }
            // Boshqa tanilgan sabab — lokal matn; noma'lum — backend matni.
            fail(coverageErrorLine(t, error, "receive") ?? getBackendErrorMessage(error) ?? null);
          },
        );
    },
    [
      count,
      finishScanReceive,
      isCourierWithdrawableRequest,
      postId,
      refetchRegularDetail,
      scanReceivePost,
      t,
      touchRecentScan,
    ],
  );

  /**
   * ZQ5cb1KC TC8: skan-qabulda begona QR (403 `order_not_in_your_branch`) — Bosh ofisda skanerlanmay qolgan buyurtma
   * bo'lishi mumkin (HQ jo'natishda qoldirgan, lekin u shu qopda kelgan). Qoldiq bo'lsa xabar «Bu buyurtma Bosh ofisda
   * skanerlanmay qolgan (Pochta №…)»: viloyat to'g'ri va menejer — «Qabul qilish» tugmasi, boshqa viloyat — qaysi
   * viloyatga tegishli ekani. Kamera ochiq bo'lsa ham ko'rinadi (`notify`, `scanNotify` emas). `true` — ko'rsatildi.
   */
  const offerHqLeftover = useCallback(
    async (rawValue: string, source: ScanSource): Promise<boolean> => {
      const token = normalizeScanToken(rawValue);
      if (!token) return false;
      const scan = await fetchHqLeftoverScan(token).catch(() => null);
      if (!scan) return false;
      const text = describeHqLeftover(t, scan);
      const ref = hqLeftoverRef(scan);
      void playScanFeedback("error", hqLeftoverLine(text), source, { voice: false });
      const receive = async () => {
        try {
          const result = await receiveHqLeftover(token);
          if (result && !result.received) {
            notify.warning(t("common:hqLeftover.dispatchedOnly", { ref }));
          } else {
            notify.success(t("common:hqLeftover.received", { ref }));
            void playScanFeedback("success", t("common:hqLeftover.received", { ref }), "manual", { voice: "received" });
          }
          // Buyurtma filialga tushdi — pochtalar ro'yxatlari va buyurtmalar yangilansin.
          void queryClient.invalidateQueries({ queryKey: ["mails"], refetchType: "active" });
          void queryClient.invalidateQueries({ queryKey: ["orders"], refetchType: "none" });
        } catch (error) {
          notify.error(t("common:hqLeftover.receiveFailed"), { description: hqLeftoverReceiveErrorText(t, error) });
        }
      };
      notify.warning(`${ref} · ${text.title}`, {
        description: hqLeftoverLine(text),
        ...(scan.canReceive ? { action: { label: t("common:hqLeftover.receive"), onClick: () => void receive() } } : {}),
      });
      return true;
    },
    [queryClient, t],
  );

  /** Skan-qabul: indeksda yo'q kod — faqat skan javobidagi buyurtma id'si pochta qatoriga AYNAN teng bo'lsa qabul. */
  const handleMissingScanReceive = useCallback(
    async (rawValue: string, source: ScanSource) => {
      try {
        // Qop zaxirasisiz (pochtada qop yo'q): 404 — bitta so'rovda. To'liq javob — `post_id` va holat kerak.
        const detail = await fetchScanDetail(rawValue, {
          orderOnly: true,
          notFound: scanNotFound,
          fresh: source === "manual",
        });
        const scanned = detail.type === "order" ? unwrapScannedOrder(detail.data) : {};
        const scannedId = toText(scanned.id);
        const row = scannedId
          ? scanReceiveIndexRef.current.find((order) => String(order.id) === scannedId)
          : undefined;
        if (row) {
          receiveScannedOrder(row, source);
          return;
        }
        // Kuryerning yo'ldagi pochtasi ro'yxatida faqat yo'ldagilar keladi: qabul qilingan buyurtma qayta
        // skanerlansa indeksda yo'q — «QR topilmadi» emas, «Allaqachon qabul qilingan» (shu ochilishda yoki avval).
        const alreadyReceived =
          !!scannedId &&
          (scanReceivedRef.current.has(scannedId) ||
            scanPendingRef.current.has(scannedId) ||
            (toText(scanned.post_id) === String(postId) && toText(scanned.status).toLowerCase() === "waiting"));
        if (alreadyReceived) {
          const message = t("detailPage.scanReceive.duplicate", { id: orderNumberFromId(scannedId) });
          void playScanFeedback("duplicate", message, source);
          scanNotify.warning(message, { duration: 2000 });
          return;
        }
        rejectScannedCode(rawValue);
        scanNotify.warning(t("qrNotFound"), { description: t("mailScanMissing"), duration: 3000 });
      } catch (error) {
        if (isHqLeftoverCandidate(error) && (await offerHqLeftover(rawValue, source))) return;
        reportScanLookupError(rawValue, error);
      }
    },
    [offerHqLeftover, postId, receiveScannedOrder, rejectScannedCode, reportScanLookupError, scanNotFound, t],
  );

  const scannerEnabled =
    (isScanReceive ? scanReceiveIndex.length > 0 : orders.length > 0) && !isOldDetail && !isReadOnlyRefused;
  // Kamera — faqat amal bor rejimda (jo'natish, qabul, rad etilganni qabul): aks holda markaziy tugma `/scan`.
  const cameraEnabled = !isOldDetail && !isReadOnlyRefused && canShowActionButton;
  const cameraMode = isEffectiveRefusedDetail ? "refused" : shouldReceiveCurrentPost ? "receive" : "send";
  /** Skan-qabul hisoblagichi: kutilmoqdadagilar + shu sahifada skanerlab qabulga yuborilganlar (optimistik). */
  const scanReceivedCount = useMemo(() => {
    if (!isScanReceive) return 0;
    const ids = new Set(scanHiddenAll);
    currentOrdersFromPost.forEach((order) => {
      if (String(order.status ?? "").toLowerCase() === "waiting") ids.add(order.id);
    });
    return ids.size;
  }, [currentOrdersFromPost, isScanReceive, scanHiddenAll]);
  const scanReceiveTotal = scanReceivedCount + orders.length;
  const cameraList = useMemo<ScanTargetListItem[]>(() => {
    const orderSubtitle = (order: PostOrder) =>
      [order.district?.name?.trim(), formatMoneyLocalized(Number(order.total_price) || 0, { language })]
        .filter(Boolean)
        .join(" · ");
    const orderTitle = (order: PostOrder) =>
      [formatOrderIdRef(order.id), order.customer?.name?.trim()].filter(Boolean).join(" · ");
    // Skan-qabul: qabul qilinganlar (bekor qilib bo'lmaydi — server amali) va qabul qilinmaganlar; tanlash rejimi —
    // tanlanganlar («Bekor qilish» tanlovdan chiqaradi).
    const orderItems = isScanReceive
      ? Object.entries(scanLog).map<{ key: string; item: ScanTargetListItem }>(([orderId, entry]) => ({
          key: `order:${orderId}`,
          item: {
            key: `order:${orderId}`,
            title: orderTitle(entry.order),
            subtitle: entry.status === "failed" ? t("detailPage.scanReceive.failedShort") : orderSubtitle(entry.order),
            tone: entry.status === "failed" ? "danger" : "success",
          },
        }))
      : orders
          .filter((order) => selectedIds.has(order.id))
          .map<{ key: string; item: ScanTargetListItem }>((order) => ({
            key: `order:${order.id}`,
            item: {
              key: `order:${order.id}`,
              title: orderTitle(order),
              subtitle: orderSubtitle(order),
              tone: "success",
              onUndo: () => deselectOne(order.id),
            },
          }));
    const rejectedItems = rejectedCodes.map<{ key: string; item: ScanTargetListItem }>((code) => ({
      key: `missing:${code}`,
      item: {
        key: `missing:${code}`,
        title: t("detailPage.cameraRejectedTitle", { code }),
        subtitle: t("detailPage.cameraRejectedText"),
        tone: "danger",
      },
    }));
    return orderByRecent([...orderItems, ...rejectedItems], (entry) => entry.key, recentScanKeys).map(
      (entry) => entry.item,
    );
  }, [deselectOne, isScanReceive, language, orders, recentScanKeys, rejectedCodes, scanLog, selectedIds, t]);
  const cameraContext = [
    postId ? t("mailNumberWithId", { id: postMeta?.id ?? postId }) : null,
    regionLabel,
  ]
    .filter(Boolean)
    .join(" · ");
  useOrderQrScanner({
    orders: isScanReceive ? scanReceiveIndex : scanOrders,
    enabled: !isOldDetail && !isReadOnlyRefused,
    onMatch: (order, _rawValue, source) => {
      if (isScanReceive) receiveScannedOrder(order, source);
      else selectScannedOrder(order, source);
      restoreQueryAfterScan(source);
    },
    onMissing: (rawValue, source) => {
      if (isTypedSearchInField(rawValue, source)) {
        searchEditsRef.current = [];
        return;
      }
      restoreQueryAfterScan(source);
      if (isScanReceive) void handleMissingScanReceive(rawValue, source);
      else void handleMissingScannedOrder(rawValue, source);
    },
    camera: cameraEnabled
      ? {
          id: `mail:${postId}:${cameraMode}`,
          title: t(`detailPage.cameraTitle.${cameraMode}`),
          context: cameraContext || undefined,
          note: {
            title: t(isScanReceive ? "detailPage.cameraNoteTitleReceive" : "detailPage.cameraNoteTitle"),
            text: t("detailPage.cameraNoteText"),
          },
          progress: isScanReceive
            ? { done: scanReceivedCount, total: scanReceiveTotal, label: t("detailPage.cameraMeterReceive") }
            : { done: selectedIds.size, total: orders.length, label: t("detailPage.cameraMeter") },
          list: cameraList,
          listTitle: t("detailPage.cameraListTitle"),
          finish: { label: t("ui:camera.action.finish"), onFinish: () => undefined },
        }
      : undefined,
  });

  /** Shu sahifada qabul qilingan / qaytarilgan buyurtmalar ro'yxatdan darhol yashiriladi. */
  const hideHandledOrders = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setSentOrderIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
  }, []);

  // ─── Pochtani qabul qilish (kuryer, menejer, rad etilgan pochta) ─────────
  // Oddiy tafsilot faqat holatsiz havolada yoqilgan: rad etilgan rejimda u bo'sh id'li o'chiq so'rov (`refetch` uni
  // baribir `post/orders/` ga yuborardi) — u yerda qatorlarni invalidatsiya yangilaydi.
  const refreshRegularDetail = useCallback(() => {
    if (!isRefusedDetail) void refetchRegularDetail();
  }, [isRefusedDetail, refetchRegularDetail]);
  const handleReceived = useCallback(
    (ids: string[]) => {
      hideHandledOrders(ids);
      clearSelection();
      refreshRegularDetail();
    },
    [clearSelection, hideHandledOrders, refreshRegularDetail],
  );
  const orderIds = useMemo(() => orders.map((order) => order.id), [orders]);
  const returnedByHq = navState?.returnedByHq === true;
  /**
   * Qabul qilinmagan bekor kimga qaytadi (ega 2026-12-20): filialga kelgan pochtada — kuryerga, Bosh ofisda — jo'natgan
   * filialga yoki kuryeriga. Noma'lum (Bosh ofis qaytargan pochta, pochta ma'lumoti kelmagan) — `null`: qolgani pochtada turadi.
   */
  const refusedCourierName = refusedPostMeta?.courier?.name?.trim() || null;
  const returnTarget = useMemo<RestReturnTarget | null>(() => {
    if (!isEffectiveRefusedDetail || returnedByHq) return null;
    if (!isHqRefusedReceiver) return { to: "courier", name: refusedCourierName };
    if (refusedFromBranch) return { to: "branch", name: senderBranchName };
    return senderBranchId || refusedCourierName ? { to: "courier", name: refusedCourierName } : null;
  }, [
    isEffectiveRefusedDetail,
    isHqRefusedReceiver,
    refusedCourierName,
    refusedFromBranch,
    returnedByHq,
    senderBranchId,
    senderBranchName,
  ]);
  const {
    start: startReceive,
    startNone: startReceiveNone,
    rest: receiveRest,
    closeRest: closeReceiveRest,
    submitRest: submitReceiveRest,
  } = useReceiveFlow({
    postId,
    mode: !isEffectiveRefusedDetail ? "post" : isHqRefusedReceiver ? "refusedHq" : "refusedBranch",
    orderIds,
    selectedIds,
    returnTarget,
    offerHqSend: canSendToHq,
    receivePost,
    receiveCanceledPost,
    onHandled: handleReceived,
    onClosed: handleBack,
    onRejected: refreshRegularDetail,
  });
  const handleReceive = useCallback(() => {
    // Skan-qabul navbati bo'sh emas — qo'lda qabul kutadi; rad etilgan pochtada ikki amal birga yurmaydi (tugma ham o'chiq).
    if (isEffectiveRefusedDetail ? isRefusedActionBusy : isScanQueueBusyRef.current || receivePost.isPending) return;
    startReceive();
  }, [isEffectiveRefusedDetail, isRefusedActionBusy, receivePost.isPending, startReceive]);

  // ─── HQ: tanlanganlarni jo'natgan filialga qaytarish (tasdiq bilan) ───────
  const confirm = useConfirm();
  const isStillHere = useIsStillHere();
  const handleReturnToSender = useCallback(async () => {
    if (!postId || !canReturnToSender || !senderBranchName || selectedIds.size === 0 || isRefusedActionBusy) return;
    const returnIds = Array.from(selectedIds);
    const value = count(returnIds.length);
    const left = Math.max(0, orders.length - returnIds.length);
    // `confirm()` faqat `true/false` qaytaradi — javob shu yerga yoziladi (xato bo'lsa oyna ichida ko'rinadi).
    const outcome: { result?: CanceledPostActionResult; late?: boolean } = {};
    const confirmed = await confirm({
      tone: "primary",
      icon: RotateCcw,
      title: t("detailPage.returnDialog.title"),
      description: t("detailPage.returnDialog.description", { value }),
      transfer: {
        from: { title: t("detailPage.returnDialog.from") },
        to: { title: senderBranchName, meta: t("detailPage.returnDialog.toMeta") },
      },
      consequences: [
        {
          text: t("detailPage.returnDialog.consequenceBranch", { value, branch: senderBranchName }),
          tone: "info",
          icon: RotateCcw,
        },
        left > 0
          ? { text: t("detailPage.returnDialog.consequenceRemaining", { value: count(left) }) }
          : { text: t("detailPage.returnDialog.consequenceClosed") },
      ],
      confirmLabel: t("detailPage.returnDialog.confirm"),
      confirmIcon: RotateCcw,
      loadingLabel: t("detailPage.returnDialog.loading"),
      errorMessage: (error) => getBackendErrorMessage(error) ?? t("detailPage.returnDialog.error"),
      onConfirm: async () => {
        try {
          outcome.result = await returnCanceledOrders.mutateAsync({ postId, payload: { order_ids: returnIds } });
        } catch (error) {
          // Javob kechikdi — server davom etayotgan bo'lishi mumkin: oyna yopiladi, ro'yxat o'zi yangilanadi.
          if (!isOutcomeUnknown(error)) throw error;
          outcome.late = true;
        }
      },
    });
    if (outcome.late) {
      notify.warning(t("detailPage.receiveResult.lateTitle"), {
        description: t("detailPage.receiveResult.lateText"),
        duration: 12_000,
      });
      return;
    }
    const result = outcome.result;
    if (!confirmed || !result) return;

    // Bitta buyurtma yozilmasa qolganlari qaytariladi (`failed`) — yozilmagani ro'yxatda va tanlovda turadi.
    const failedIds = new Set(result.failed.map((issue) => issue.orderId));
    const returnedIds = (result.orderIds.length > 0 ? result.orderIds : returnIds).filter((id) => !failedIds.has(id));
    const closed = result.postClosed ?? result.remainingOrderIds?.length === 0;
    const returnedText = t(closed ? "detailPage.returnDialog.successClosed" : "detailPage.returnDialog.success", {
      value: count(returnedIds.length),
      branch: senderBranchName,
    });
    if (failedIds.size > 0) {
      notify.warning(t("detailPage.returnDialog.failedTitle", { value: count(failedIds.size) }), {
        description: [
          t("detailPage.returnDialog.failedText", { orders: describeOrderIssues(t, result.failed) }),
          returnedIds.length > 0 ? returnedText : null,
        ]
          .filter(Boolean)
          .join(" "),
        duration: 12_000,
      });
    } else {
      notify.success(t("common:success"), { description: returnedText });
    }
    // Javob kelguncha boshqa sahifaga o'tilgan — faqat xabar.
    if (!isStillHere()) return;
    hideHandledOrders(returnedIds);
    setManySelected(returnedIds, false);
    if (!isRefusedDetail) void refetchRegularDetail();
    if (closed) handleBack();
  }, [
    postId,
    canReturnToSender,
    senderBranchName,
    selectedIds,
    isRefusedActionBusy,
    count,
    orders.length,
    confirm,
    t,
    returnCanceledOrders,
    isStillHere,
    hideHandledOrders,
    setManySelected,
    isRefusedDetail,
    refetchRegularDetail,
    handleBack,
  ]);

  // ─── Kuryer / menejer: «Bu buyurtma kelmagan» — qaytarish so'rovi (tasdiq bilan) ─
  // Maket yo'q — eng yaqini: `courier-mails-detail-receive` (qator / karta), `courier-orders-pending` (danger-soft
  // qator amali). Ega qarori 2026-11-03 (BeePost kabi); menejer — o'z filialiga o'tkazmada (2026-11-04), xuddi shu
  // so'rov va oqim. Buyurtma «yo'lda» qoladi, so'rov «Qaytarish»ga tushadi.
  const handleRequestReturn = useCallback(async (order: PostOrder) => {
    if (
      !postId ||
      !canRequestReturn ||
      requestOrderReturn.isPending ||
      receivePost.isPending ||
      isScanQueueBusyRef.current
    ) {
      return;
    }
    const orderId = order.id;
    const left = orders.filter((item) => item.id !== orderId).length;
    const place = [order.district?.name?.trim(), order.market?.name?.trim()].filter(Boolean);
    const outcome: { result?: RequestOrderReturnResult } = {};
    const confirmed = await confirm({
      tone: "primary",
      icon: RotateCcw,
      title: t("detailPage.requestReturn.title"),
      description: t(
        isOwnBranchTransferPost ? "detailPage.requestReturn.descriptionBranch" : "detailPage.requestReturn.description",
        { id: orderNumberFromId(orderId) },
      ),
      details: (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-0.5">
            <span className="font-semibold">
              {formatOrderIdRef(orderId)} · {order.customer?.name?.trim() || "—"}
            </span>
            {place.length > 0 ? <span className="text-text-muted">{place.join(" · ")}</span> : null}
          </div>
          <div className="ml-auto flex flex-col gap-0.5 text-right">
            <span className="text-xs text-text-muted">{t("detailPage.requestReturn.amount")}</span>
            <span className="whitespace-nowrap font-semibold">
              {formatMoneyLocalized(Number(order.total_price) || 0, { language })}
            </span>
          </div>
        </div>
      ),
      consequences: [
        // Menejer: so'rov HQ ro'yxatiga tushadi (filialning o'z «Qaytarish»ida ko'rinmaydi — backend HQ doirasida).
        {
          text: t(
            isOwnBranchTransferPost
              ? "detailPage.requestReturn.consequenceRequestBranch"
              : // Ombor e2e G06: HQ kuryeri — buyurtma bosh ofisga qaytadi («omborga» emas; filial kuryeri — avvalgidek).
                isCourier && userBranchType === "HQ"
                ? "detailPage.requestReturn.consequenceRequestHq"
                : "detailPage.requestReturn.consequenceRequest",
          ),
          tone: "info",
          icon: RotateCcw,
        },
        {
          text: t(
            isOwnBranchTransferPost
              ? "detailPage.requestReturn.consequenceHidden"
              : "detailPage.requestReturn.consequenceHiddenCourier",
          ),
        },
        left > 0
          ? { text: t("detailPage.requestReturn.consequenceRemaining", { value: count(left) }) }
          : { text: t("detailPage.requestReturn.consequenceLast") },
      ],
      confirmLabel: t("detailPage.requestReturn.confirm"),
      confirmIcon: RotateCcw,
      loadingLabel: t("detailPage.requestReturn.loading"),
      errorMessage: (error) => getBackendErrorMessage(error) ?? t("detailPage.requestReturn.error"),
      onConfirm: async () => {
        outcome.result = await requestOrderReturn.mutateAsync({ postId, orderId });
      },
    });
    const result = outcome.result;
    if (!confirmed || !result) return;

    hideHandledOrders([orderId]);
    setReclaimedOrderIds((prev) => {
      if (!prev.has(orderId)) return prev;
      const next = new Set(prev);
      next.delete(orderId);
      return next;
    });
    void refetchRegularDetail();
    // Backend `remaining_receivable` QR'i shu sahifada skanerlangan (qayta olingan) buyurtmani sanamaydi — serverda u
    // hali so'rovli. Ular ham qo'shiladi: qayta olingan buyurtma kutib turgan bo'lsa sahifa yopilmaydi.
    const reclaimedLeft = orders.filter((item) => item.id !== orderId && reclaimedOrderIds.has(item.id)).length;
    const remaining =
      result.remainingReceivable === null || result.remainingReceivable === undefined
        ? left
        : result.remainingReceivable + reclaimedLeft;
    const title = t(
      result.alreadyRequested ? "detailPage.requestReturn.alreadyRequested" : "detailPage.requestReturn.success",
      { id: orderNumberFromId(orderId) },
    );
    const description = remaining === 0 ? t("detailPage.requestReturn.successLast") : undefined;
    if (result.alreadyRequested) notify.info(title, { description });
    else notify.success(title, { description });
    // Skan-qabul navbati hali ketayotgan bo'lsa — sahifada qolinadi (javoblar shu yerda ko'rinadi).
    if (remaining === 0 && !isScanQueueBusyRef.current && isStillHere()) handleBack();
  }, [
    postId,
    canRequestReturn,
    isOwnBranchTransferPost,
    isCourier,
    userBranchType,
    requestOrderReturn,
    receivePost.isPending,
    orders,
    reclaimedOrderIds,
    confirm,
    t,
    language,
    count,
    hideHandledOrders,
    refetchRegularDetail,
    isStillHere,
    handleBack,
  ]);

  // ─── ZQ5cb1KC: jo'natishdan oldin taqqoslash va natija ────────────────────
  const [dispatchCheck, setDispatchCheck] = useState<DispatchCheck | null>(null);
  /** Taqqoslash oynasidagi qaror (qoldiq sababi, izoh, skansiz sababi) — jo'natish so'rovida ishlatiladi. */
  const [dispatchDecision, setDispatchDecision] = useState<DispatchCheckDecision | null>(null);
  /** Server aytgan, sahifada hali yo'q qoldiqlar (sahifa ochilgandan keyin pochtaga tushgan). */
  const [extraLeftBehindIds, setExtraLeftBehindIds] = useState<string[]>([]);
  /** «K ta jo'natildi · M ta Bosh ofisda qoldi» — yopilguncha turadi (TC5). */
  const [dispatchResult, setDispatchResult] = useState<{
    sent: number;
    leftIds: string[];
    reason: PostLeftBehindReason | null;
  } | null>(null);

  // ─── Muvaffaqiyatli yuborilgandan keyin ───────────────────────────────────
  const handleSendSuccess = useCallback(async (sentIds: string[] = Array.from(selectedIds), leftBehindIds: string[] = []) => {
    if (isHqDispatchMode) {
      setDispatchResult(
        leftBehindIds.length > 0
          ? { sent: sentIds.length, leftIds: leftBehindIds, reason: dispatchDecision?.reason ?? null }
          : null,
      );
      setDispatchDecision(null);
      setExtraLeftBehindIds([]);
    }
    setSentOrderIds((prev) => {
      const next = new Set(prev);
      sentIds.forEach((id) => next.add(id));
      return next;
    });
    // Jo'natilmay qolganlari (qisman natija) tanlangan turadi — qayta jo'natiladi.
    setManySelected(sentIds, false);
    const refreshed = await refetchRegularDetail();
    const remainingOrders =
      refreshed.data?.data?.allOrdersByPostId?.filter(
        (order) => isInPostNow(order) && !sentIds.includes(order.id),
      ).length ?? 0;

    if (remainingOrders === 0 && isStillHere()) {
      returnTo(getMailTabPath("today"));
    }
  }, [dispatchDecision, isHqDispatchMode, isStillHere, refetchRegularDetail, returnTo, selectedIds, setManySelected]);

  // ─── «Manzilni tanlang» oynasini ochish (jo'natish) ──────────────────────
  // Manzil filiallar (faol REGIONAL/HYBRID, menejeri bilan) bitta so'rovda. Avvalgi GET /branches +
  // GET /managers faqat superadmin/admin uchun edi — HQ registratori 403 olardi.
  const loadSendBranches = useCallback(
    () =>
      getDispatchDestinations({ region_id: String(regionId) }).then((response) =>
        // Himoya: backend filtrlaydi, lekin viloyat va faollik shu yerda ham tekshiriladi.
        (response?.data ?? []).filter(
          (branch) => String(branch.region?.id ?? "") === String(regionId) && branch.status === "active",
        ),
      ),
    [regionId],
  );

  // Ega qarori 2026-11-15: filial ham, HQ kuryeri ham — ikkala ro'yxat FAQAT bosilganda, parallel olinadi (sahifa
  // ochilganda so'rov yo'q). Oyna kamida bittasi bo'sh bo'lmasa ochiladi; xato bo'lgan ro'yxat o'z tabida
  // «Qayta urinish» bilan. Ikkalasi bo'sh — «faol filial ham, HQ kuryeri ham yo'q»; ikkalasi xato yoki biri xato,
  // ikkinchisi bo'sh — backend xabari (zaxira: «Filiallarni / Kuryerlarni yuklab bo'lmadi»).
  const handleSend = useCallback(() => {
    if (selectedIds.size === 0 || !postId || !regionId || isCheckingCouriers) return;

    setIsCheckingCouriers(true);

    void Promise.allSettled([loadSendBranches(), getPostCourierDestinations(postId)])
      .then(([branchResult, courierResult]) => {
        const branches = branchResult.status === "fulfilled" ? branchResult.value : null;
        const destinations = courierResult.status === "fulfilled" ? courierResult.value : null;
        const branchesError = branchResult.status === "rejected" ? (branchResult.reason as unknown) ?? {} : null;
        const couriersError = courierResult.status === "rejected" ? (courierResult.reason as unknown) ?? {} : null;
        const couriers = destinations?.couriers ?? null;

        if ((branches?.length ?? 0) === 0 && (couriers?.length ?? 0) === 0) {
          // 403 va boshqa rad javoblarda backend xabari ko'rinadi.
          const description =
            branchesError !== null
              ? (getBackendErrorMessage(branchesError) ?? t("branchesLoadError"))
              : couriersError !== null
                ? (getBackendErrorMessage(couriersError) ?? t("couriersLoadError"))
                : t("noRecipientInRegion");
          notify.error(t("common:error"), { description });
          return;
        }

        setSendTargets({
          branches,
          branchesError,
          couriers,
          couriersError,
          carrierLookupFailed: destinations?.carrier_lookup_failed ?? false,
        });
        setIsModalOpen(true);
      })
      .finally(() => {
        setIsCheckingCouriers(false);
      });
  }, [selectedIds, postId, regionId, isCheckingCouriers, loadSendBranches, t]);

  /** Jo'natishga ketadigan buyurtma: tanlangan va (superadmindan boshqada) skan / qo'lda belgili. */
  const isPickedForDispatch = useCallback(
    (orderId: string) => selectedIds.has(orderId) && (isSuperadmin || scanMarks.has(orderId)),
    [isSuperadmin, scanMarks, selectedIds],
  );

  const buildDispatchCheck = useCallback(
    (notice: string | null = null, extraIds: readonly string[] = extraLeftBehindIds): DispatchCheck | null => {
      const picked = orders.filter((order) => isPickedForDispatch(order.id));
      const left = orders.filter((order) => !isPickedForDispatch(order.id));
      const known = new Set(orders.map((order) => order.id));
      const extra = extraIds.filter((orderId) => !known.has(orderId));
      const unscanned = isSuperadmin ? picked.filter((order) => !scanMarks.has(order.id)) : [];
      if (left.length === 0 && extra.length === 0 && unscanned.length === 0 && !notice) return null;
      return {
        total: orders.length + extra.length,
        selected: picked.length,
        leftBehind: left,
        extraLeftBehindIds: extra,
        unscanned,
        notice,
      };
    },
    [extraLeftBehindIds, isPickedForDispatch, isSuperadmin, orders, scanMarks],
  );

  /**
   * «Pochtani jo'natish» (ZQ5cb1KC): Bosh ofis jo'natishida tanlanganlar pochtadagidan kam bo'lsa yoki superadmin
   * skansiz tanlagan bo'lsa — avval taqqoslash oynasi; hammasi skanerlangan bo'lsa (TC3) — to'g'ridan-to'g'ri.
   */
  const requestSend = useCallback(() => {
    if (!isHqDispatchMode) {
      handleSend();
      return;
    }
    // Himoya: registrator / adminda belgisiz tanlov bo'lmaydi (katakcha yo'q) — bo'lsa, tanlovdan chiqadi.
    if (!isSuperadmin) {
      const stray = orders.filter((order) => selectedIds.has(order.id) && !scanMarks.has(order.id));
      if (stray.length > 0) setManySelected(stray.map((order) => order.id), false);
    }
    const check = buildDispatchCheck();
    if (!check) {
      setDispatchDecision(null);
      handleSend();
      return;
    }
    setDispatchCheck(check);
  }, [buildDispatchCheck, handleSend, isHqDispatchMode, isSuperadmin, orders, scanMarks, selectedIds, setManySelected]);

  const submitDispatchCheck = useCallback(
    (decision: DispatchCheckDecision) => {
      setDispatchDecision(decision);
      setDispatchCheck(null);
      handleSend();
    },
    [handleSend],
  );

  /** Jo'natish so'rovidagi tanlov ma'lumoti — oyna yuborilayotgan paytdagi tanlov va belgilar bo'yicha. */
  const buildDispatchSelection = useCallback(
    (orderIds: string[]): HqDispatchSelection | null => {
      if (!isHqDispatchMode) return null;
      const chosen = new Set(orderIds);
      const known = new Set(orders.map((order) => order.id));
      const leftIds = [
        ...orders.filter((order) => !chosen.has(order.id)).map((order) => order.id),
        ...extraLeftBehindIds.filter((orderId) => !known.has(orderId) && !chosen.has(orderId)),
      ];
      return {
        scannedOrderIds: orderIds.filter((orderId) => scanMarks.get(orderId) === "scan"),
        manualOrderIds: orderIds.filter((orderId) => scanMarks.get(orderId) === "manual"),
        unscannedReason: dispatchDecision?.unscannedReason ?? null,
        leftBehind:
          leftIds.length > 0 && dispatchDecision?.reason
            ? { orderIds: leftIds, reason: dispatchDecision.reason, note: dispatchDecision.note }
            : null,
      };
    },
    [dispatchDecision, extraLeftBehindIds, isHqDispatchMode, orders, scanMarks],
  );

  /**
   * Server tanlov / qoldiqni rad etdi (hech narsa jo'natilmadi): skansiz tanlov (403) — o'sha buyurtmalar tanlovdan
   * chiqadi; sabab yo'q yoki pochtaga yangi buyurtma tushgan — pochta qayta o'qiladi va taqqoslash oynasi server
   * aytgan buyurtmalar bilan qayta ochiladi.
   */
  const handleSelectionRejected = useCallback(
    (error: unknown) => {
      const rejection = readBackendRejection(error);
      setIsModalOpen(false);
      void refetchRegularDetail();
      if (rejection.reason === "unscanned_selection_forbidden") {
        setManySelected(rejection.orderIds, false);
        return;
      }
      const extraIds =
        rejection.reason === "unscanned_reason_required"
          ? extraLeftBehindIds
          : Array.from(new Set([...extraLeftBehindIds, ...rejection.orderIds]));
      setExtraLeftBehindIds(extraIds);
      setDispatchCheck(buildDispatchCheck(getBackendErrorMessage(error) ?? t("sendError"), extraIds));
    },
    [buildDispatchCheck, extraLeftBehindIds, refetchRegularDetail, setManySelected, t],
  );

  /** Oynadagi «Qayta urinish»: faqat xato bo'lgan ro'yxat qayta so'raladi. */
  const handleRetrySendTarget = useCallback(
    (kind: SendKind) => {
      if (!postId || retryingSendTarget) return;
      setRetryingSendTarget(kind);
      const request =
        kind === "branch"
          ? loadSendBranches().then((branches) =>
              setSendTargets((prev) => ({ ...prev, branches, branchesError: null })),
            )
          : getPostCourierDestinations(postId).then((destinations) =>
              setSendTargets((prev) => ({
                ...prev,
                couriers: destinations.couriers,
                couriersError: null,
                carrierLookupFailed: destinations.carrier_lookup_failed,
              })),
            );
      void request
        .catch((error: unknown) =>
          setSendTargets((prev) =>
            kind === "branch" ? { ...prev, branchesError: error ?? {} } : { ...prev, couriersError: error ?? {} },
          ),
        )
        .finally(() => setRetryingSendTarget(null));
    },
    [postId, retryingSendTarget, loadSendBranches],
  );

  // ─── Eski pochta → «Filialga o'tkazish» ───────────────────────────────────
  // HQ pochtani adashib boshqa filialga jo'natgan, u filial hali qabul qilmagan (pochta «Jo'natilgan», kuryersiz,
  // hamma buyurtma yo'lda): superadmin/admin uni shu viloyatning boshqa filialiga o'tkazadi. Qolgan shartlarni
  // («kelmadi» belgisi, tuman qamrovi, shu orada qabul) backend tekshiradi va matn bilan rad etadi.
  const canTransferPost =
    canReassignPost &&
    isOldDetail &&
    !isEffectiveRefusedDetail &&
    String(postMeta?.status ?? "").toLowerCase() === "sent" &&
    (postCourierId === "" || postCourierId === "0") &&
    Boolean(postBranchId) &&
    // Filial qabul qila boshlagan pochta (birorta buyurtma «kutilmoqda») o'tkazilmaydi — tugma ham yo'q.
    currentOrdersFromPost.length > 0 &&
    currentOrdersFromPost.every((order: PostOrder) => order.status === "on the road");
  const [transferTarget, setTransferTarget] = useState<{ branches: Branch[]; currentName: string | null } | null>(
    null,
  );
  const [isLoadingTransfer, setIsLoadingTransfer] = useState(false);
  const handleOpenTransfer = useCallback(() => {
    if (!canTransferPost || !regionId || isLoadingTransfer) return;
    setIsLoadingTransfer(true);
    getDispatchDestinations({ region_id: String(regionId) })
      .then((response) => {
        const inRegion = (response?.data ?? []).filter(
          (branch) => String(branch.region?.id ?? "") === String(regionId) && branch.status === "active",
        );
        const branches = inRegion.filter((branch) => String(branch.id) !== postBranchId);
        if (branches.length === 0) {
          notify.error(t("common:error"), { description: t("detailPage.transferDialog.noOtherBranch") });
          return;
        }
        const currentName = inRegion.find((branch) => String(branch.id) === postBranchId)?.name ?? null;
        setTransferTarget({ branches, currentName });
      })
      .catch((error: unknown) => {
        notify.error(t("common:error"), {
          description: getBackendErrorMessage(error) ?? t("branchesLoadError"),
        });
      })
      .finally(() => setIsLoadingTransfer(false));
  }, [canTransferPost, regionId, isLoadingTransfer, postBranchId, t]);

  const selectedOrders = useMemo(
    () => orders.filter((order: PostOrder) => selectedIds.has(order.id)),
    [orders, selectedIds],
  );
  // vaICniE4: «Pochta cheki» ish rejimida faqat hozir pochtadagi qatorlardan (soni); eski pochta (tarix) — server
  // javobicha (pochta cheki va qayta chop etishdagi son — F3-6/F3-7 ega qarori). Summa chekda yo'q (ega 2026-12-11).
  const postReceiptOrders = isOldDetail ? regularOrdersFromPost : currentOrdersFromPost;
  // HJ5sLHiz: «Pochta cheki» (qop uchun) — pochtaning o'z ma'lumoti bor oddiy pochtada (rad etilganda emas).
  const canPrintPostReceipt = Boolean(postId) && !isEffectiveRefusedDetail && postReceiptOrders.length > 0;
  const printOptions = useMailPrintOptions({ withPostReceipt: canPrintPostReceipt });
  // «Chop etish» (tanlanganlar): hech narsa tanlanmasa ham «Pochta cheki» ishlaydi, buyurtma cheklari — o'chiq.
  const selectedPrintOptions = useMailPrintOptions({
    withPostReceipt: canPrintPostReceipt,
    ordersDisabled: selectedIds.size === 0,
  });
  const receiptPrint = useReceiptPrint();
  const runReceiptPrint = receiptPrint.run;

  // Chek (HJ5sLHiz, `features/print-receipts`): buyurtma cheklari — tanlanganlar / barchasi / bitta qator;
  // «Pochta cheki» — pochtaning o'zi (№, qayerga, buyurtmalar soni, qabul qiluvchi telefoni, QR).
  const handlePrintOrders = useCallback(
    (mode: PrintMode, printTargets: PostOrder[], key: string) => {
      if (mode === "post_receipt") {
        if (!postId) return;
        const source = toPostReceiptSource({
          postId,
          post: postMeta,
          orders: postReceiptOrders,
          regionName: regionLabel,
        });
        void runReceiptPrint({
          key,
          // Pochta tokeni yo'q — oldindan «Pochta chekida QR yo'q» (buyurtmalardagidek).
          packageWithoutQr: receiptPackageWithoutQr(source),
          print: () => printPostReceipt(source),
        });
        return;
      }
      if (printTargets.length === 0) return;
      void runReceiptPrint({
        key,
        withoutQr: countReceiptsWithoutQr(printTargets),
        print: () => printOrders(mode, printTargets),
      });
    },
    [postId, postMeta, postReceiptOrders, regionLabel, runReceiptPrint],
  );

  const handlePrint = useCallback(
    (mode: PrintMode) => {
      handlePrintOrders(mode, selectedOrders, "selected");
    },
    [handlePrintOrders, selectedOrders],
  );

  // Ega 2026-12-11 («Ikkalasi ham», A): filialga jo'natilgach «Pochta cheki» darhol chiqadi — manzil pochtaning
  // o'z ma'lumoti (№, QR, «Qayerdan», viloyat, son, «Menejer telefoni») dispatch javobidan (`destination_posts`,
  // «Eski»dagi qayta chiqarish bilan bir xil manba). Kelmasa (eski backend / o'qib bo'lmadi) — «Eski pochtalar»dan
  // chiqarish haqida xabar. Bir nechta pochta (kam) — ketma-ket.
  const handleBranchDispatched = useCallback(
    (posts: DispatchedPostReceipt[] | undefined) => {
      const printable = (posts ?? []).filter((post) => Boolean(post?.id));
      if (printable.length === 0) {
        notify.info(t("dispatchReceiptUnavailable"), {
          description: t("dispatchReceiptUnavailableHint"),
          id: "dispatch-receipt-unavailable",
        });
        return;
      }
      void (async () => {
        for (const post of printable) {
          const source = toPostReceiptSource({
            postId: post.id,
            post,
            orders: [],
            ordersCount: post.orders_count ?? post.order_quantity ?? 0,
          });
          await runReceiptPrint({
            key: `dispatched:${post.id}`,
            packageWithoutQr: receiptPackageWithoutQr(source),
            print: () => printPostReceipt(source),
          });
        }
      })();
    },
    [runReceiptPrint, t],
  );

  // D16: kuryerning rad etilgan pochtasida tanlov yo'q — «Barchasini chop etish» hamma buyurtmani oladi.
  const handlePrintAll = useCallback(
    (mode: PrintMode) => {
      handlePrintOrders(mode, orders, "all");
    },
    [handlePrintOrders, orders],
  );

  const handlePrintOne = useCallback(
    (order: PostOrder, mode: OrderPrintMode) => {
      handlePrintOrders(mode, [order], `row:${order.id}`);
    },
    [handlePrintOrders],
  );
  const printingOrderId = receiptPrint.printingKey?.startsWith("row:")
    ? receiptPrint.printingKey.slice(4)
    : null;

  const openDeleteConfirm = useCallback((orderIds: string[]) => {
    if (orderIds.length === 0) return;
    setDeleteTargetIds(orderIds);
    setDeleteError("");
    setIsDeleteConfirmOpen(true);
  }, []);

  const handleDeleteOne = useCallback((orderId: string) => openDeleteConfirm([orderId]), [openDeleteConfirm]);

  const closeDeleteConfirm = useCallback(() => {
    setIsDeleteConfirmOpen(false);
    setDeleteTargetIds([]);
    setDeleteError("");
  }, []);

  /**
   * `POST /post/delete` — yo hammasi, yo hech biri. Rad etilsa (409: pochta
   * jo'natilgan, buyurtma kuryerda …) sabab oynada qoladi.
   */
  const handleDeleteFromPost = useCallback(
    async (reason: string) => {
      if (!postId || deleteTargetIds.length === 0) return;
      setDeleteError("");
      try {
        const result = await deleteFromPost.mutateAsync({ post_id: postId, order_ids: deleteTargetIds, reason });
        closeDeleteConfirm();
        clearSelection();
        if (result.deleted.length > 0) {
          notify.success(t("deleteFromPostSuccess", { count: result.deleted.length }), {
            description: result.skipped.length > 0 ? t("deleteFromPostSkipped", { count: result.skipped.length }) : undefined,
          });
        } else {
          // Backend hech narsani o'chirmadi — "o'chirildi" deyish yolg'on bo'lardi.
          notify.warning(t("deleteFromPostNothing"), {
            description: result.skipped.length > 0 ? t("deleteFromPostSkipped", { count: result.skipped.length }) : undefined,
          });
        }
        if (result.post_deleted) {
          notify.info(t("deleteFromPostEmptied"));
          returnTo(getMailTabPath("today"));
          return;
        }
        await refetchRegularDetail();
      } catch (error) {
        setDeleteError(getBackendErrorMessage(error) ?? t("deleteFromPostFailed"));
      }
    },
    [postId, deleteTargetIds, deleteFromPost, closeDeleteConfirm, clearSelection, t, returnTo, refetchRegularDetail],
  );

  // ─── Yuklanish ────────────────────────────────────────────────────────────
  if (regularLoading || refusedLoading) return <MailDetailSkeleton />;

  // ─── Xato ─────────────────────────────────────────────────────────────────
  // Butun sahifa xatosi — faqat ko'rsatadigan ma'lumot YO'Q bo'lsa (birinchi yuklanish). Fon yangilanishi yiqilsa
  // (skan-qabul paytida, 429, sekin logistika) jadval / kartalar o'rnida turadi, ustida ogohlantirish (skan auditi #44 —
  // ilgari skan o'rtasida sahifa «Yuklab bo'lmadi» ga almashardi).
  const regularLoadFailed = regularError && !regularResponse;
  const refusedLoadFailed = refusedError && !refusedResponse;
  const backgroundRefreshFailed = (regularError && !regularLoadFailed) || (refusedError && !refusedLoadFailed);
  if (regularLoadFailed || refusedLoadFailed) {
    const loadError = (regularLoadFailed ? regularErrorValue : null) ?? refusedQuery.error;
    const rejection = readBackendRejection(loadError);
    // Kuryer filialga hali qabul qilinmagan o'tkazmani ochdi (#620): kulrang holat, lokal matn, «Qayta urinish»siz.
    const courierHidden =
      rejection.reason === "post_not_visible_to_courier"
        ? coverageRejectionText(t, rejection, { context: "post", fallbackTitle: t("loadError") })
        : null;
    return (
      <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
        <PageHeader
          back={handleBack}
          backLabel={t(MAIL_TAB_LABEL_KEYS[normalizeMailTab(fromTab)])}
          title={t("mailNumberWithId", { id: postId })}
        />
        <ErrorState
          framed
          error={loadError}
          title={courierHidden?.title ?? t("loadError")}
          description={courierHidden?.description}
          onRetry={() => {
            if (regularLoadFailed) void refetchRegularDetail();
            if (refusedLoadFailed) void refusedQuery.refetch?.();
          }}
        />
      </div>
    );
  }

  // ─── Sarlavha (dizayn v2) ─────────────────────────────────────────────────
  // Holat birlamchi manbasi — serverdagi `data.post` (4YZcTTDQ). Maketlar rolga qarab:
  //  - superadmin/admin/registrator (`*-mails-detail`, `-refused`, `-old`): viloyat sarlavhasi,
  //    holat badge'i, eski pochtada «Faqat o'qish», izohda «Pochta №… · N ta buyurtma»;
  //  - kuryer (`courier-mails-detail-*`): badge yo'q, rad etilganda izoh oldida qizil ikonka,
  //    rad etilgan / eski pochtada «N ta rad etilgan buyurtma» / «N ta buyurtma»;
  //  - menejer (`manager-mails-detail-receive`, `-refused-receive`): sarlavhada pochta raqami,
  //    izohda viloyat va sana; eski pochtasi — adminniki kabi (`admin-mails-old-detail`).
  const mailNumber = postId ? t("mailNumberWithId", { id: postMeta?.id ?? postId }) : null;
  const isManagerHeader = role === "manager" && !isOldDetail && Boolean(mailNumber);
  const ordersCountText = isCourier && isOldDetail
    ? t("headerOrdersCount", { count: orders.length })
    : isOldDetail
      ? // Jo'natilgan begona o'tkazma faqat o'qish uchun, lekin «eski» emas (anKpzwxk). Qabul qilinmaganlar
        // ko'rinishi ham (staging 2026-12-22: bugungi pochtada «1 ta eski buyurtma mavjud» chiqardi).
        t(isForeignTransferPost || isUnreceivedView ? "ordersCount" : "oldOrdersCount", { count: orders.length })
      : isManagerHeader || (isCourier && isEffectiveRefusedDetail)
        ? t(isEffectiveRefusedDetail ? "headerRefusedOrdersCount" : "headerOrdersCount", { count: orders.length })
        : isEffectiveRefusedDetail
          ? t("refusedOrdersCount", { count: orders.length })
          : t("ordersCount", { count: orders.length });
  const headerParts = (
    isManagerHeader
      ? [
          regionLabel,
          postMeta?.createdAt ? formatDateTimeLocalized(postMeta.createdAt, { language: i18n.language }) : null,
          ordersCountText,
        ]
      : [mailNumber, ordersCountText]
  ).filter((part): part is string => Boolean(part));
  const showStatusBadge = !isCourier && headerStatus !== null;
  const showReadOnlyBadge = !isCourier && (isOldDetail || isReadOnlyRefused);

  // ─── Rejimlar (maket) ─────────────────────────────────────────────────────
  const isManager = role === "manager";
  const isCourierHistory = isCourier && (isOldDetail || isReadOnlyRefused);
  const showPrimaryAction = orders.length > 0 && !isOldDetail && !isReadOnlyRefused && canShowActionButton;
  const primaryIsReceive = shouldReceiveCurrentPost || isEffectiveRefusedDetail;
  const selectedCount = selectedIds.size;
  const selectedValue = count(selectedCount);
  const totalSum = orders.reduce((sum, order) => sum + (Number(order.total_price) || 0), 0);
  const selectedSum = selectedOrders.reduce((sum, order) => sum + (Number(order.total_price) || 0), 0);

  /** Telefonda qabul tugmasi doim ko'rinib turadi — pastki menyu ustidagi panelda (xodimda ham, 2026-12-19). */
  const phoneReceivePanel = isPhone && showPrimaryAction && (isCourier || primaryIsReceive);
  const primaryButton = showPrimaryAction ? (
    <SendButton
      selectedCount={selectedCount}
      isCourier={shouldReceiveCurrentPost}
      mode={isEffectiveRefusedDetail ? "receive" : "send"}
      onSend={requestSend}
      onReceive={handleReceive}
      disabled={
        (isEffectiveRefusedDetail && (!canReceiveRefusedPost || returnCanceledOrders.isPending)) ||
        requestOrderReturn.isPending ||
        isScanQueueBusy
      }
      isBusy={primaryIsReceive ? isReceiving : isCheckingCouriers}
      block={phoneReceivePanel}
    />
  ) : null;
  // HQ, filial jo'natgan rad etilgan pochta: ikkinchi (secondary) amal — faqat tanlanganlarni qaytarish.
  // Hech narsa tanlanmagan bekor pochta: «Hech biri kelmadi» — hammasi jo'natuvchiga qaytadi (oynada tasdiqlanadi).
  const returnButton =
    showPrimaryAction && selectedCount === 0 && canReceiveRefusedPost && returnTarget ? (
      <Button
        variant="secondary"
        leftIcon={PackageX}
        aria-haspopup="dialog"
        disabled={isRefusedActionBusy}
        onClick={startReceiveNone}
        className="max-md:w-full"
      >
        {t("detailPage.noneArrivedButton")}
      </Button>
    ) : showPrimaryAction && canReturnToSender ? (
      <Button
        variant="secondary"
        leftIcon={RotateCcw}
        aria-haspopup="dialog"
        disabled={selectedCount === 0 || receiveCanceledPost.isPending}
        loading={returnCanceledOrders.isPending}
        loadingText={t("detailPage.returnDialog.loading")}
        onClick={() => void handleReturnToSender()}
        className="max-md:w-full"
      >
        {t("detailPage.returnButton", { value: selectedValue, count: selectedCount })}
      </Button>
    ) : null;

  // Chop etish: tanlanganlar (menyu; telefonda pastki varaqa). Kuryerning rad etilgan pochtasida — barchasi.
  // Hech narsa tanlanmagan: tugma «Pochta cheki» uchun faol (`allowEmpty`), buyurtma cheklari o'chiq (HJ5sLHiz).
  const nothingSelected = selectedCount === 0;
  const renderPrintSelected = (className?: string, compact = false) => (
    <PrintModeSelect
      count={selectedCount}
      allowEmpty={canPrintPostReceipt}
      onSelect={(mode) => handlePrint(mode as PrintMode)}
      buttonLabel={t("print")}
      ariaLabel={
        isCourier && !nothingSelected
          ? t("detailPage.printSelectedLabel", { value: selectedValue, count: selectedCount })
          : undefined
      }
      menuLabel={t("detailPage.printMenuLabel")}
      menuTitle={
        nothingSelected
          ? t("detailPage.printMenuTitleNone")
          : t(isCourier ? "detailPage.printMenuTitleLabels" : "detailPage.printMenuTitle", {
              value: selectedValue,
              count: selectedCount,
            })
      }
      sheetTitle={t("detailPage.printSheetTitle")}
      sheetDescription={
        nothingSelected
          ? t("detailPage.printSheetDescriptionNone")
          : t("detailPage.printSheetDescription", { value: selectedValue, count: selectedCount })
      }
      options={selectedPrintOptions}
      loading={receiptPrint.printingKey === "selected"}
      onOpen={preloadReceiptPrinting}
      className={className}
      compact={compact}
    />
  );
  const printAll = (
    <PrintModeSelect
      count={orders.length}
      hideCount
      onSelect={(mode) => handlePrintAll(mode as PrintMode)}
      buttonLabel={t("detailPage.printAll")}
      ariaLabel={t("detailPage.printAllLabel", { value: count(orders.length), count: orders.length })}
      menuLabel={t("detailPage.printMenuLabel")}
      menuTitle={t("detailPage.printAllMenuTitle", { value: count(orders.length), count: orders.length })}
      sheetTitle={t("detailPage.printSheetTitle")}
      sheetDescription={t("detailPage.printAllSheetDescription", { value: count(orders.length), count: orders.length })}
      options={printOptions}
      loading={receiptPrint.printingKey === "all"}
      onOpen={preloadReceiptPrinting}
      className="w-full"
    />
  );

  // Sarlavha amallari: telefonda kuryer uchun yo'q (chop etish — kartada, qabul — pastki panelda).
  const headerActions = isOldDetail
    ? canTransferPost
      ? (
          <Button
            variant="secondary"
            leftIcon={ArrowRightLeft}
            loading={isLoadingTransfer}
            disabled={!regionId}
            onClick={handleOpenTransfer}
            className="max-md:w-full"
          >
            {t("detailPage.transferDialog.open")}
          </Button>
        )
      : null
    : isReadOnlyRefused
      ? isPhone || orders.length === 0
        ? null
        : printAll
      : isCourier && isPhone
        ? null
        : (
            <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:flex-col max-md:items-stretch">
              {renderPrintSelected("max-md:w-full")}
              {returnButton}
              {phoneReceivePanel ? null : primaryButton}
            </div>
          );

  // Karta: sarlavha, skaner izohi va tanlov izohi rejimga qarab (maketlar).
  const ordersTitle =
    isCourier && !isEffectiveRefusedDetail && !isCourierHistory ? t("detailPage.onTheRoadTitle") : undefined;
  // Boshqa filialning yo'ldagi o'tkazmasi (faqat o'qish) eski pochta emas — sukut «Pochtadagi buyurtmalar».
  const ordersAria = isOldDetail && !isForeignTransferPost
    ? t("detailPage.oldOrdersAria")
    : isEffectiveRefusedDetail
      ? t("detailPage.refusedOrdersAria")
      : undefined;
  const scanHint =
    scannerEnabled && !isEffectiveRefusedDetail
      ? t(
          isScanReceive
            ? "detailPage.scanHintReceive"
            : isCourier
              ? "detailPage.scanHintCourier"
              : isManager
                ? "detailPage.scanHintManager"
                : "detailPage.scanHintStaff",
        )
      : undefined;
  // Bekor pochta: qabul qilinmagani kimga qaytishi (oynada tasdiqlanadi); qaytaradigan joy yo'q — pochtada qoladi.
  const refusedHintSuffix = returnTarget ? (returnTarget.to === "branch" ? "Branch" : "Courier") : "Stay";
  const refusedSelectionHintKey = `detailPage.selectionHintRefused${refusedHintSuffix}`;
  const refusedAlertTextKey = `detailPage.refusedAlertText${refusedHintSuffix}`;
  const selectionHint = isEffectiveRefusedDetail
    ? t(refusedSelectionHintKey)
    : isCourier
      ? t("detailPage.selectionHintReceiveShort")
      : shouldReceiveCurrentPost
        ? t("detailPage.selectionHintReceive")
        : scanOnlySelection
          ? t("detailPage.dispatchCheck.scanOnlyHint")
          : t("detailPage.selectionHintSend");
  const tableColumns = isCourier
    ? isOldDetail
      ? COURIER_HISTORY_COLUMNS
      : COURIER_COLUMNS
    : isManager && !isOldDetail
      ? MANAGER_COLUMNS
      : undefined;
  const tabletHidden = isCourier ? COURIER_TABLET_HIDDEN : isManager && !isOldDetail ? MANAGER_TABLET_HIDDEN : undefined;
  const readOnlyBadge = isCourierHistory ? (
    <Badge icon={Lock}>{t("detailPage.readOnly")}</Badge>
  ) : null;

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={handleBack}
        backLabel={t(MAIL_TAB_LABEL_KEYS[normalizeMailTab(fromTab)])}
        title={isManagerHeader ? mailNumber : t("regionOrdersTitle", { region: regionName })}
        meta={
          showStatusBadge || showReadOnlyBadge ? (
            <>
              {showStatusBadge && headerStatus ? (
                <StatusBadge data-testid="mail-post-status" tone={headerStatus.tone} label={t(headerStatus.labelKey)} />
              ) : null}
              {showReadOnlyBadge ? (
                <Badge data-testid="mail-read-only" icon={Lock}>
                  {t("readOnlyBadge")}
                </Badge>
              ) : null}
            </>
          ) : null
        }
        description={
          <span data-testid="mail-detail-sub">
            {isCourier && isEffectiveRefusedDetail ? (
              <CircleX size={14} aria-hidden="true" className="mr-1.5 inline-block align-[-2px] text-danger-fg" />
            ) : null}
            {headerParts.map((part, index) => (
              <Fragment key={index}>
                {index > 0 ? " · " : null}
                <span className="whitespace-nowrap">{part}</span>
              </Fragment>
            ))}
          </span>
        }
        actions={headerActions}
      />

      {backgroundRefreshFailed ? (
        <DetailAlert
          tone="warning"
          icon={TriangleAlert}
          role="alert"
          titleBlock
          title={t("detailPage.refreshFailedTitle")}
          aside={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                if (regularError) void refetchRegularDetail();
                if (refusedError) void refusedQuery.refetch?.();
              }}
            >
              {t("ui:states.retry")}
            </Button>
          }
        >
          <span className="text-[13px]">{t("detailPage.refreshFailedText")}</span>
        </DetailAlert>
      ) : null}

      {isUnreceivedView && regularResponse ? (
        <DetailAlert
          tone="warning"
          icon={PackageX}
          role="note"
          titleBlock
          title={t("detailPage.unreceivedViewTitle", { value: count(orders.length), count: orders.length })}
          aside={
            <Link
              to={{ pathname: location.pathname }}
              state={{ fromTab: fromTabRaw, view: "old" }}
              replace
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              {t("detailPage.unreceivedViewAll")}
            </Link>
          }
        >
          <span data-testid="mail-unreceived-view" className="text-[13px]">
            {t("detailPage.unreceivedViewText")}
          </span>
        </DetailAlert>
      ) : null}

      {canManualSelectRefusedOrder ? (
        <DetailAlert
          tone="info"
          icon={Info}
          role="note"
          title={
            refusedFromBranch
              ? t("detailPage.refusedAlertTitleBranch", { branch: senderBranchName })
              : t(returnedByHq ? "detailPage.refusedAlertTitleHqReturned" : "detailPage.refusedAlertTitle")
          }
          titleBlock
        >
          {t(refusedAlertTextKey)}
        </DetailAlert>
      ) : null}

      {showPrimaryAction && isEffectiveRefusedDetail && !canReceiveRefusedPost ? (
        // Filial registratori (va qabul huquqi yo'q boshqa xodim): tugma o'chiq turadi — sababi yozuvda.
        <DetailAlert tone="warning" icon={Lock} role="note" titleBlock title={t("detailPage.refusedNoAccessTitle")}>
          <span data-testid="mail-refused-no-access" className="text-[13px]">
            {t("detailPage.refusedNoAccessText")}
          </span>
        </DetailAlert>
      ) : null}

      {hasStuckOnTheRoadOrders && orders.length > 0 ? (
        <DetailAlert
          tone="warning"
          icon={TriangleAlert}
          role="note"
          titleBlock
          title={t("detailPage.leftoversTitle", { value: count(orders.length), count: orders.length })}
        >
          <span className="text-[13px]">{t("detailPage.leftoversText")}</span>
        </DetailAlert>
      ) : null}

      <MailStatCards
        totalOrders={orders.length}
        selectedCount={selectedCount}
        homeStats={homeStats}
        centerStats={centerStats}
        showSelectionCard={!isOldDetail && !isReadOnlyRefused}
        layout={isCourier ? "courier" : "staff"}
        leadCard={
          isScanReceive
            ? "received"
            : isCourier
              ? isOldDetail
                ? "total"
                : isReadOnlyRefused
                  ? "refused"
                  : "selected"
              : undefined
        }
        selectedSum={selectedSum}
        totalSum={totalSum}
        receivedCount={scanReceivedCount}
        receiveTotal={scanReceiveTotal}
      />

      {dispatchResult ? (
        <DetailAlert
          tone="warning"
          icon={PackageX}
          role="status"
          titleBlock
          data-testid="mail-dispatch-result"
          title={t("detailPage.dispatchResult.title", {
            sent: count(dispatchResult.sent),
            left: count(dispatchResult.leftIds.length),
          })}
          aside={
            <Button variant="ghost" size="sm" onClick={() => setDispatchResult(null)} data-testid="mail-dispatch-result-close">
              {t("common:close")}
            </Button>
          }
        >
          {t(dispatchResult.reason ? "detailPage.dispatchResult.textReason" : "detailPage.dispatchResult.text", {
            orders: dispatchResult.leftIds.map((orderId) => formatOrderIdRef(orderId)).join(", "),
            reason: dispatchResult.reason ? t(`detailPage.dispatchCheck.reasons.${dispatchResult.reason}`) : "",
          })}
        </DetailAlert>
      ) : null}

      <OrdersTable
        orders={tableOrders}
        scanOnlySelection={scanOnlySelection}
        selectedIds={selectedIds}
        allSelected={allSelected}
        someSelected={someSelected}
        onToggleAll={toggleAll}
        onToggleOne={toggleOne}
        onClearSelection={clearSelection}
        onPrintOne={isOldDetail ? undefined : handlePrintOne}
        printingOrderId={printingOrderId}
        onDeleteOne={handleDeleteOne}
        // yokjwjXG: savat = buyurtmani SHU pochtadan o'chirish (`POST /post/delete`),
        // `POST /post/cancel` (bekor qilinganlarni qaytarish) EMAS. Faqat
        // superadmin va jo'natilmagan (NEW) pochtada — backend bilan bir xil.
        canDelete={canDeleteFromPost}
        variant={isOldDetail ? "history" : "default"}
        readOnly={isOldDetail || isReadOnlyRefused}
        title={ordersTitle}
        ariaLabel={ordersAria}
        headerExtra={readOnlyBadge}
        scanHint={scanHint}
        scannerReady={scannerEnabled && (!isEffectiveRefusedDetail || isManager)}
        scannerReadyLabel={isEffectiveRefusedDetail ? t("detailPage.scannerReadyShort") : undefined}
        scannerReadyTitle={isScanReceive ? t("detailPage.scannerReadyTitleReceive") : undefined}
        selectionHint={selectionHint}
        columns={tableColumns}
        tabletHidden={tabletHidden}
        orderHref={isCourier ? null : undefined}
        sortable={isCourier}
        cardVariant={isCourier ? "courier" : "default"}
        notice={
          isForeignTransferPost ? (
            <>
              <Info aria-hidden="true" size={16} className="shrink-0 text-text-subtle" />
              <span className="min-w-0" data-testid="mail-receive-destination-only">
                {t("detailPage.receiveDestinationOnly")}
              </span>
            </>
          ) : isReadOnlyRefused ? (
            <>
              <Info aria-hidden="true" size={16} className="shrink-0 text-text-subtle" />
              <span className="min-w-0">
                {t(
                  isOutgoingRefused
                    ? "detailPage.outgoingRefusedNote"
                    : isBranchWaitingRefused
                      ? "detailPage.branchWaitingRefusedNote"
                      : "detailPage.courierRefusedNote",
                )}
              </span>
            </>
          ) : requestedOrders.length > 0 ? (
            <>
              <RotateCcw aria-hidden="true" size={16} className="shrink-0 text-text-subtle" />
              <span className="min-w-0" data-testid="mail-requested-notice">
                {t(isOwnBranchTransferPost ? "detailPage.requestReturn.noticeBranch" : "detailPage.requestReturn.notice", {
                  value: count(requestedOrders.length),
                  ids: requestedOrders.map((order) => formatOrderIdRef(order.id)).join(", "),
                })}
              </span>
            </>
          ) : leftBehindOrders.length > 0 ? (
            <>
              <PackageX aria-hidden="true" size={16} className="shrink-0 text-warning-fg" />
              <span className="min-w-0" data-testid="mail-left-behind-notice">
                {t("detailPage.leftBehind.notice", {
                  value: count(leftBehindOrders.length),
                  count: leftBehindOrders.length,
                })}
              </span>
            </>
          ) : undefined
        }
        onRequestReturn={canRequestReturn ? (order) => void handleRequestReturn(order) : undefined}
        requestingOrderId={requestOrderReturn.isPending ? (requestOrderReturn.variables?.orderId ?? null) : null}
        requestReturnDisabled={receivePost.isPending || requestOrderReturn.isPending || isScanQueueBusy}
        phoneHeaderAction={isReadOnlyRefused && isPhone && orders.length > 0 ? printAll : undefined}
        phoneSelectionAction={isCourier && isPhone ? renderPrintSelected("shrink-0", true) : undefined}
        printLabel={isCourier ? (order) => t("detailPage.printRowLabel", { id: orderNumberFromId(order.id) }) : undefined}
        search={
          searchMode && orders.length > 0
            ? {
                value: queryDraft,
                query: appliedQuery,
                onValueChange: handleQueryChange,
                active: searchResult.active,
                visible: searchResult.visible,
                byMarket: searchResult.byMarket,
                // Faqat skan rejimi: qidiruvdagi belgi faqat tanlovdan chiqaradi.
                onSelectRows: scanOnlySelection
                  ? (ids: string[], selected: boolean) => {
                      if (!selected) setManySelected(ids, false);
                    }
                  : setManySelected,
              }
            : undefined
        }
        searchInputRef={searchInputRef}
        alert={
          duplicatesMode && duplicateGroups.length > 0 ? (
            <DuplicatePhonesAlert
              groups={duplicateGroups}
              mode={duplicatesMode}
              activeKey={activeDuplicateKey}
              onToggle={toggleDuplicatePhone}
            />
          ) : undefined
        }
        duplicateNote={duplicatesMode && duplicateGroups.length > 0 ? duplicateNote : undefined}
        empty={
          isAllBatchesDetail ? undefined : (
            <EmptyState
              icon={PackageOpen}
              title={t("detailPage.emptyPostTitle")}
              description={t("detailPage.emptyPostText")}
              action={
                <Button variant="secondary" leftIcon={ArrowLeft} onClick={handleBack}>
                  {t("detailPage.emptyPostBack")}
                </Button>
              }
            />
          )
        }
      />

      {/* Tanlanganlarni pochtadan o'chirish (superadmin, NEW pochta). */}
      {canDeleteFromPost && selectedCount > 0 ? (
        <div
          data-testid="mail-delete-selected"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-surface px-5 py-3 max-md:px-4"
        >
          <span className="text-sm font-semibold text-text">
            {t("selectedCountLabel", { count: selectedCount })}
          </span>
          <Button
            variant="danger-soft"
            leftIcon={Trash2}
            aria-haspopup="dialog"
            onClick={() => openDeleteConfirm(Array.from(selectedIds))}
            className="max-md:w-full"
          >
            {t("deleteSelectedFromPost")}
          </Button>
        </div>
      ) : null}

      {/*
        Telefon: «Pochtani qabul qilish — n ta» pastki menyu ustidagi panelda (maket `courier-mails-detail-receive`).
        Xodimda ham: tugma sarlavhada qolsa, uzun ro'yxatni belgilagach tepaga qaytish kerak edi.
      */}
      {phoneReceivePanel ? (
        <>
          <div aria-hidden="true" className="h-[72px] shrink-0" />
          <div className="fixed inset-x-0 bottom-[var(--shell-bottomnav-h)] z-30 border-t border-border bg-surface px-4 py-3">
            {primaryButton}
          </div>
        </>
      ) : null}

      {/* Pochta jo'natish oynasi — filial yoki HQ kuryeri */}
      {canDispatchToBranch && !isCourierLikeReceiver && !isEffectiveRefusedDetail && !isOldDetail && (
        <SendPostModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          postId={postId ?? ""}
          branches={sendTargets.branches}
          branchesError={sendTargets.branchesError}
          couriers={sendTargets.couriers}
          couriersError={sendTargets.couriersError}
          carrierLookupFailed={sendTargets.carrierLookupFailed}
          onRetry={handleRetrySendTarget}
          retrying={retryingSendTarget}
          selectedIds={selectedIds}
          onSuccess={handleSendSuccess}
          onBranchDispatched={handleBranchDispatched}
          buildSelection={buildDispatchSelection}
          onSelectionRejected={handleSelectionRejected}
          regionName={regionLabel}
        />
      )}

      {/* Eski pochta → boshqa filialga o'tkazish (faqat ochilganda — hook shu yerda chaqiriladi) */}
      {transferTarget && canTransferPost ? (
        <TransferPostBranchModal
          postId={postId ?? ""}
          currentBranchName={transferTarget.currentName}
          branches={transferTarget.branches}
          orderCount={currentOrdersFromPost.length}
          onClose={() => setTransferTarget(null)}
          onSuccess={() => {
            setTransferTarget(null);
            void refetchRegularDetail();
          }}
        />
      ) : null}

      <DispatchCheckDialog
        value={dispatchCheck}
        onClose={() => setDispatchCheck(null)}
        onRescan={() => setDispatchCheck(null)}
        onSubmit={submitDispatchCheck}
      />

      <ReceiveRestDialog
        value={receiveRest}
        busy={receivePost.isPending || receiveCanceledPost.isPending}
        onClose={closeReceiveRest}
        onSubmit={(choice) => void submitReceiveRest(choice)}
      />

      <DeleteFromPostDialog
        open={isDeleteConfirmOpen}
        count={deleteTargetIds.length}
        pending={deleteFromPost.isPending}
        error={deleteError}
        onCancel={closeDeleteConfirm}
        onConfirm={(reason) => void handleDeleteFromPost(reason)}
      />
    </div>
  );
};

export default memo(MailDetailPage);
