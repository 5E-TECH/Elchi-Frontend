// dizayn-v2: superadmin-neworders-market-orders, superadmin-neworders-receive-confirm-dialog, admin-neworders-market-detail, admin-neworders-market-confirm-dialog, manager-new-orders-market-detail, manager-new-orders-receive-confirm-dialog, manager-new-orders-delete-confirm-dialog, registrator-new-orders-market-detail, registrator-new-orders-market-detail-receive-dialog, registrator-new-orders-market-detail-delete-dialog, market-new-orders-list, market-new-orders-delete-dialog
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, Check, Clock, Info, ScanLine, SearchX } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import type { RootState } from "../../../app/config/store";
import { branchTypeOf, canViewBatchesPage } from "../../../app/lib/access";
import { isOrderReceiveClosedError, useOrderIntake } from "../../../entities/order-intake";
import { useOrders } from "../../../entities/orders";
import {
  countReceiptsWithoutQr,
  preloadReceiptPrinting,
  printOrderReceipts,
  useReceiptPrint,
} from "../../../features/print-receipts";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { readQrScopeText } from "../../../shared/lib/coverageReasons";
import { formatTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { useGoBack } from "../../../shared/lib/navigationHistory";
import { notify } from "../../../shared/lib/notify";
import { useUrlSearch, useUrlSort, useUrlState } from "../../../shared/lib/urlState";
import { useOrderQrScanner } from "../../../shared/lib/useOrderQrScanner";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  QueryBoundary,
  Skeleton,
  TextInput,
  type DataTableSelection,
} from "../../../shared/ui/primitives";
import { useIsPhone } from "../../../shared/ui/primitives/date/useIsPhone";
import { extractScannerToken, normalizeScannerCandidates } from "../../../shared/lib/scanToken";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { playScanFeedback } from "../../../shared/lib/scanner/feedback";
import { useScanNotFoundMemory } from "../../../shared/lib/scanner/notFoundMemory";
import { scanNotify } from "../../../shared/lib/scanner/scanSession";
import type { ScanSource, ScanTargetListItem } from "../../../shared/lib/scanner/scanTargets";
import { fetchScanDetail, isTransientScanError } from "../../scan/lib/scanResource";
import { useHasNewOrdersTabs } from "../model/useNewOrdersTabs";
import { extractIntakeProgress, intakeMarketName, intakeProgressForMarket, liveMarketProgress } from "../model/intakeProgress";
import { extractTodayMarkets, listOf } from "../model/todayMarkets";
import { MARKET_ORDERS_TABS, useIntakeRange, type MarketOrdersTab } from "../model/useIntakeRange";
import NewOrdersTabs from "../ui/NewOrdersTabs";
import { DetailAlert } from "./detail/DetailAlert";
import { DeleteOrderDialog, ReceiveConfirmDialog } from "./marketOrders/MarketOrderDialogs";
import { MarketOrdersTable } from "./marketOrders/MarketOrdersTable";
import { MarketOrdersTabs } from "./marketOrders/MarketOrdersTabs";
import { ReceivedOrders } from "./marketOrders/ReceivedOrders";
import { SelectionBar } from "./marketOrders/SelectionBar";
import {
  DEFAULT_MARKET_ORDERS_SORT,
  MARKET_ORDERS_SORT_KEY,
  findDuplicatePhoneGroups,
  matchesMarketOrderSearch,
  pickUnselectedPreview,
  readMarketName,
  readOrderDistrict,
  readOrderRegion,
  readUserBranchName,
  sortMarketOrders,
  sumTotalPrice,
  type MarketOrder,
} from "./marketOrders/marketOrdersModel";
import { resolveReceiveMode } from "./newOrderReceiveRules";
import { formatOrderIdRef, orderNumberFromId } from "../../../shared/lib/orderNumber";

/**
 * MARKETNING BUGUNGI YANGI BUYURTMALARI — `/new-orders/:marketId`, dizayn v2.
 *
 *  - Xodim (superadmin/admin/menejer/registrator; qobiq `bare`): «← Qabul va yaratish» · market nomi ·
 *    «Bugungi yangi buyurtmalar · 6 ta · 1 050 000 so'm», asosiy amal «Qabul qilish — N ta buyurtma».
 *    Karta: qidiruv + «QR skanerlansa…» + «USB skaner tayyor», tanlov paneli (chop etish), jadval/kartalar.
 *    USB skaner (klaviatura) bilan o'qilgan buyurtma darhol qabul qilinadi (`useOrderQrScanner`).
 *  - REGIONAL xodim: qabul yo'q — «Biriktirish» maslahati (`role="note"`), tanlov faqat chop etish uchun.
 *  - Market (qobiq `hosted`): sarlavha qobiqda; karta «Yangi buyurtmalar / Bekor qilinganlar» tablari bilan
 *    boshlanadi, tanlov va skaner yo'q, faqat o'chirish va ochish.
 *
 * Qabul usuli — `newOrderReceiveRules.ts` (HQ — `POST /orders/receive`, PICKUP/HYBRID — transfer-batches).
 *
 * KAMERA (Trello v1eLN2tV 2-bosqich, ega 2026-10-19; maketlar `superadmin-neworders-market-orders-camera`,
 * `admin-neworders-market-detail-camera`, `manager-new-orders-market-detail-camera`,
 * `registrator-new-orders-market-detail-camera`): sahifada kamera tugmasi YO'Q — pastki menyuning markaziy
 * «Skaner» tugmasi (desktopda yuqoridagi «Skanerlash») shu sahifaning skan maqsadini ochadi. Kamera skani USB
 * bilan aynan bir xil yo'ldan o'tadi (`useOrderQrScanner`): «skan = darhol qabul».
 *   - hisoblagich «Qabul qilindi N · Qoldi M · Topilmadi K», «N / jami ta qabul qilindi»;
 *   - ro'yxatda yo'q kod serverdan tekshiriladi (`GET orders/qr-code/:token`): boshqa marketniki — RAD etiladi
 *     («Boshqa market: … — qabul qilinmadi», hisobga kirmaydi), topilmasa — «Topilmadi» (hisoblanadi);
 *   - kamera ichida market almashtiriladi (yangi buyurtmasi bor marketlar, `GET orders/markets/new`) —
 *     `/new-orders/:id` ga o'tiladi, kamera ochiq qoladi va yangi sahifaning maqsadi bilan davom etadi.
 *
 * IKKI BO'LIM (rW9GHdyU, ega 2026-12-26): «Kutyapti» — hozirgi yangi buyurtmalar (yuqoridagi hammasi, sanadan qat'i
 * nazar) va «Qabul qilingan» — tanlangan kunlarda (sukut — bugun) qabul qilinganlar (`ReceivedOrders`). Tanlov URL'da
 * (`?tab=&from=&to=`). Tanlanmagan bo'lsa «Kutyapti»; bugun hammasi qabul qilingan yoki o'tgan kun berilgan bo'lsa —
 * «Qabul qilingan» (bo'sh sahifa emas). USB va kamera skaneri ikkala bo'limda ham ishlaydi, «Qabul qilish» tugmasi —
 * faqat «Kutyapti» da (tanlov ko'rinib turgan joyda).
 *
 * Market almashsa sahifa holati (qabul qilinganlar, topilmaganlar) yangidan boshlanadi — `key={marketId}`.
 */
const NewOrderDetail = () => {
  const { t, i18n } = useTranslation(["newOrders", "orders", "common"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const navigate = useNavigate();
  const goBack = useGoBack("/new-orders");
  const { marketId = "" } = useParams();
  const roleState = useSelector((state: RootState) => state.role);
  const currentUser = useSelector((state: RootState) => state.user.user as Record<string, unknown> | null);
  const isMarketRole = roleState.role === "market";
  // Qabul usuli rol va filial turidan kelib chiqadi (newOrderReceiveRules.ts):
  // HQ menejer/registratori — POST /orders/receive (HQ ning ota filiali yo'q,
  // transfer-batches 400 qaytaradi); boshqa filiallarda — transfer-batches.
  // Profil hali yuklanmagan bo'lsa — avvalgidek POST /orders/receive.
  const branchType = useSelector(branchTypeOf);
  const receiveMode = resolveReceiveMode(roleState.role, branchType);
  const shouldUseBranchTransferReceive = !!currentUser && receiveMode === "transfer";
  // fix3 CODE-17: REGIONAL xodimida qabul tugmasi va skaner-qabul yo'q
  // (backend transfer batch'ni doim 403 qiladi) — o'rniga /dispatch maslahati.
  const canReceive = !isMarketRole && receiveMode !== "none";
  // «Kun tartibi» (Ops, 2026-11-10): qabul chegarasi o'tgan — kun almashguncha «Qabul qilish» va skaner-qabul yopiq
  // (backend ham `409 ORDER_RECEIVE_CLOSED` beradi — xato matni o'zbekcha). Eski backendda hech qachon yopiq emas.
  const intake = useOrderIntake({ enabled: canReceive });
  const receiveClosed = canReceive && intake.receiveClosed;
  // Qabul shu orada yopildi (409 `ORDER_RECEIVE_CLOSED` — vaqt o'tdi yoki superadmin o'zgartirdi): holat qayta
  // o'qiladi — ogohlantirish chiqadi, «Qabul qilish» va skaner o'chadi (soat kutilmaydi).
  const refetchIntake = intake.query.refetch;
  const isPhone = useIsPhone();
  const showReceiveViaDispatchHint = !isMarketRole && receiveMode === "none";
  const canOpenBatches = useSelector(canViewBatchesPage);
  const hasTabs = useHasNewOrdersTabs();
  // Qabul oynasida filial nomi faqat to'g'ridan-to'g'ri qabulda (transferda buyurtma HQ'ga jo'natiladi).
  const branchName = !isMarketRole && receiveMode === "receive" ? readUserBranchName(currentUser) : null;

  /** Xodim o'zgartirgan tanlov; `null` — hali tegilmagan (sukut tanlov, pastda `selectedIds`). */
  const [pickedIds, setPickedIds] = useState<ReadonlySet<string> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MarketOrder | null>(null);
  const [isReceiveConfirmOpen, setIsReceiveConfirmOpen] = useState(false);
  const [receivedOrderIds, setReceivedOrderIds] = useState<Set<string>>(new Set());
  // Qidiruv va saralash URL'da: buyurtma ichiga kirib qaytganda saqlanadi.
  const { text: search, setText: setSearch, commit: commitSearch } = useUrlSearch();
  const [sort, setSort] = useUrlSort("sort", DEFAULT_MARKET_ORDERS_SORT, [MARKET_ORDERS_SORT_KEY]);
  const pendingScanOrderIdsRef = useRef<Set<string>>(new Set());
  const receivedScanKeysRef = useRef<Set<string>>(new Set());
  /**
   * Skan kalitlari (id, token, skanerlangan matn) → server javobi kutilayotgan buyurtma. Javob kelmasdan qayta
   * skanerlangan kod ro'yxatda bo'lmasa ham (ro'yxat shu orada yangilangan) «Topilmadi» emas, «Qabul qilinmoqda».
   */
  const pendingScanKeysRef = useRef<Map<string, string>>(new Map());
  /**
   * Qabul qilinganlar — holat (`receivedOrderIds`) bilan bir xil, lekin ref: serverdan tekshirish (`await`) tugaganda
   * eski render closure'idagi holat emas, eng so'nggisi o'qiladi.
   */
  const receivedIdsRef = useRef<Set<string>>(new Set());
  /** Shu sahifada skan bilan qabulga yuborilganlar — timeout'dan keyingi «allaqachon» aslida o'zimizning qabul. */
  const attemptedScanIdsRef = useRef<Set<string>>(new Set());
  /**
   * Ommaviy «Qabul qilish» javobi kutilmoqda (skan auditi #6). Shu payt skan-qabul (`mutateAsync`) ommaviy chaqiruvning
   * `onSuccess` ini uzib qo'yardi (TanStack: faqat oxirgi chaqiruvniki) — qabul qilinganlar ro'yxatda qolib, keyin
   * skanerlansa «Topilmadi» chiqardi. Endi skan aniq xabar bilan kutadi.
   */
  const bulkReceivingRef = useRef(false);
  // Kamera hisoblagichi va ro'yxati: shu sessiyada qabul qilinganlar (yangisi oxirida) va topilmagan kodlar.
  const [receivedLog, setReceivedLog] = useState<MarketOrder[]>([]);
  const [pendingLog, setPendingLog] = useState<MarketOrder[]>([]);
  const [missingCodes, setMissingCodes] = useState<string[]>([]);
  const lookupKeysRef = useRef<Set<string>>(new Set());
  const scanNotFound = useScanNotFoundMemory();

  const {
    useGetTodayOrders,
    useGetTodayOrdersByMarket,
    useIntakeProgress,
    deleteOrder,
    createReceiveOrder,
    createTransferBatch,
  } = useOrders();
  const receiveMutation = shouldUseBranchTransferReceive ? createTransferBatch : createReceiveOrder;

  // Qidiruv mijoz tomonida (backend `markets/:id/new` qidiruv parametrini qabul qilmaydi). Parametrsiz so'rov
  // kaliti market tabidagi son bilan umumiy (`useNewOrdersTabs`).
  const ordersQuery = useGetTodayOrdersByMarket(marketId ? Number(marketId) : 0);
  const { data: res, refetch } = ordersQuery;
  const rawOrders = useMemo(() => listOf<MarketOrder>(res), [res]);
  const orders = useMemo(
    () => rawOrders.filter((order) => !receivedOrderIds.has(String(order.id))),
    [rawOrders, receivedOrderIds],
  );
  /** Qidiruvda topilganlar (qidiruvsiz — hammasi), server tartibida; jadval saralangan holda ko'rsatadi. */
  const foundOrders = useMemo(() => orders.filter((order) => matchesMarketOrderSearch(order, search)), [orders, search]);
  const visibleRows = useMemo(() => sortMarketOrders(foundOrders, sort), [foundOrders, sort]);
  const duplicates = useMemo(() => findDuplicatePhoneGroups(orders), [orders]);
  /**
   * Tanlov (ega 2026-12-20, avvalgi QMvu5Ajx o'rniga): qabul qiladigan xodim sahifaga kirganda HAMMASI tanlangan — kerak
   * bo'lmaganini belgidan chiqaradi. Tanlovga tegilmagan bo'lsa yangi kelgan buyurtma ham tanlanadi, tegilgan bo'lsa —
   * yo'q. Qabul huquqi yo'q joyda (market, REGIONAL xodim — faqat chop etish) sukut — hech biri.
   */
  const defaultIds = useMemo<ReadonlySet<string>>(
    () => new Set(canReceive ? orders.map((order) => order.id) : []),
    [canReceive, orders],
  );
  const selectedIds = pickedIds ?? defaultIds;
  const updateSelection = useCallback(
    (change: (next: Set<string>) => void) =>
      setPickedIds((prev) => {
        const next = new Set(prev ?? defaultIds);
        change(next);
        return next;
      }),
    [defaultIds],
  );

  // wTu14ux7: bugun shu marketdan nechta buyurtma bor va nechtasi qabul qilingan (market roli — backend o'zinikini
  // beradi). Xato bo'lsa jim — sarlavha hisobsiz.
  const progressQuery = useIntakeProgress(marketId ? { market_id: String(marketId) } : undefined, Boolean(marketId));
  const todayProgress = useMemo(
    () =>
      res === undefined
        ? null
        : liveMarketProgress(
            intakeProgressForMarket(extractIntakeProgress(progressQuery.data), marketId),
            orders.length,
          ),
    [marketId, orders.length, progressQuery.data, res],
  );

  // rW9GHdyU: «Kutyapti | Qabul qilingan» va qabul kuni — URL'da.
  const intakeRange = useIntakeRange();
  const [tabParam, setTab] = useUrlState<MarketOrdersTab | "">("tab", "", { allowed: MARKET_ORDERS_TABS });
  const historyQuery = useIntakeProgress(
    { market_id: String(marketId), ...intakeRange.params },
    Boolean(marketId) && !intakeRange.isToday,
  );
  const historyProgress = useMemo(
    () => intakeProgressForMarket(extractIntakeProgress(historyQuery.data), marketId),
    [historyQuery.data, marketId],
  );
  const receivedInRange = (intakeRange.isToday ? todayProgress : historyProgress)?.received;
  // Bo'lim tanlanmagan va bugun hammasi qabul qilingan — «Qabul qilingan». Bir marta: keyin yangi buyurtma kelsa
  // ro'yxat xodim qarab turganda o'zi almashib ketmaydi.
  const allReceived = todayProgress !== null && todayProgress.waiting === 0 && todayProgress.received > 0;
  const [openedReceived, setOpenedReceived] = useState(false);
  if (allReceived && !openedReceived) setOpenedReceived(true);
  const tab: MarketOrdersTab =
    tabParam || (openedReceived || !intakeRange.isToday ? "received" : "waiting");
  // Yangi buyurtma yo'q, bugungi hisob esa hali kelmagan: «Bugun yangi buyurtma yo'q» bir lahza chiqib yo'qolmasin.
  const isChoosingTab =
    !tabParam && intakeRange.isToday && res !== undefined && orders.length === 0 && progressQuery.isLoading;

  // Sarlavhadagi market nomi: buyurtmadan; ro'yxat bo'sh bo'lsa — marketlar ro'yxati (kesh «Marketlar» bilan umumiy).
  const nameFromOrders = readMarketName(rawOrders, undefined, marketId);
  const marketsQuery = useGetTodayOrders(undefined, !isMarketRole && ordersQuery.isSuccess && !nameFromOrders);
  // Kutayotgan buyurtma qolmagan bo'lsa nom kunlik hisobdan (bugungi yoki tanlangan kunlarniki).
  const marketName =
    nameFromOrders ??
    readMarketName([], marketsQuery.data, marketId) ??
    intakeMarketName(extractIntakeProgress(progressQuery.data), String(marketId)) ??
    intakeMarketName(extractIntakeProgress(historyQuery.data), String(marketId));
  const marketsData = marketsQuery.data;
  const refetchMarkets = marketsQuery.refetch;

  const logReceived = useCallback((received: readonly MarketOrder[]) => {
    if (received.length === 0) return;
    setReceivedLog((prev) => {
      const known = new Set(prev.map((order) => order.id));
      return [...prev, ...received.filter((order) => !known.has(order.id))];
    });
  }, []);

  const rememberReceivedScan = useCallback((order: MarketOrder, rawValue?: string) => {
    const keys = receivedScanKeysRef.current;
    scanKeysOf(order, rawValue).forEach((key) => keys.add(key));
  }, []);

  const markReceived = useCallback((ids: readonly string[]) => {
    if (ids.length === 0) return;
    ids.forEach((id) => receivedIdsRef.current.add(String(id)));
    setReceivedOrderIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(String(id)));
      return next;
    });
  }, []);

  const showAlreadyReceivedFeedback = useCallback(
    (orderId?: string | number) => {
      const title = orderId ? t("marketOrders.camera.alreadyReceived", { id: orderNumberFromId(orderId) }) : t("common:scannerFeedbackDuplicate");
      void playScanFeedback("duplicate", title);
      scanNotify.warning(title, {
        description: orderId ? undefined : t("newOrderAlreadyReceivedDescription"),
        duration: 2000,
        ...(orderId ? { id: scanToastId(orderId) } : {}),
      });
    },
    [t],
  );

  // Skan javobi kelguncha: darhol ko'rinadigan belgi (sekin internetda operator «o'tmadi» deb qayta skanerlamasin).
  // Xabar `id` si bilan — natija (qabul qilindi / xato) shu xabarning o'rnini egallaydi.
  const showReceivingFeedback = useCallback(
    (orderId: string) => {
      scanNotify.info(t("marketOrders.camera.receiving", { id: orderNumberFromId(orderId) }), { id: scanToastId(orderId), duration: 0 });
    },
    [t],
  );

  const markMissingCode = useCallback(
    (rawValue: string) => {
      const code = extractScannerToken(rawValue) ?? rawValue.trim();
      setMissingCodes((prev) => (prev.includes(code) ? prev : [...prev, code]));
      const message = t("marketOrders.camera.notFound");
      void playScanFeedback("missing", t("marketOrders.camera.notFoundCode", { code }), undefined, {
        voice: "notFound",
      });
      scanNotify.warning(message, { description: code, duration: 3000 });
    },
    [t],
  );

  /**
   * Kesilgan kod (prod o'lchovi 2026-12-03: QR qidiruvining 43% i 404, ko'pi — skaner kodning bir qismini yo'qotgan):
   * kod ro'yxatdagi bitta buyurtma tokenining bo'lagi. «Topilmadi» emas va serverga so'rov yo'q — qaysi posilka
   * ekani ma'lum, operator shu posilkani qayta skanerlaydi. Shu sahifada qabul qilingan / javobi kutilayotgan bo'lsa —
   * o'sha holat aytiladi.
   */
  const showPartialScanFeedback = useCallback(
    (order: MarketOrder) => {
      const orderId = String(order.id);
      if (receivedIdsRef.current.has(orderId)) {
        showAlreadyReceivedFeedback(orderId);
        return;
      }
      if (pendingScanOrderIdsRef.current.has(orderId)) {
        showReceivingFeedback(orderId);
        return;
      }
      const message = t("marketOrders.camera.partialCode", { id: orderNumberFromId(orderId) });
      void playScanFeedback("error", message, undefined, { voice: "invalid" });
      scanNotify.warning(message, { id: scanToastId(orderId), duration: 3000 });
    },
    [showAlreadyReceivedFeedback, showReceivingFeedback, t],
  );

  const receiveScannedOrder = useCallback(
    (order: MarketOrder, rawValue: string) => {
      const orderId = String(order.id);
      if (receivedIdsRef.current.has(orderId)) {
        rememberReceivedScan(order, rawValue);
        showAlreadyReceivedFeedback(orderId);
        return;
      }
      if (bulkReceivingRef.current) {
        const message = t("marketOrders.camera.waitBulk");
        void playScanFeedback("error", message, undefined, { voice: "wait" });
        scanNotify.warning(message, { description: formatOrderIdRef(orderId), duration: 3000 });
        return;
      }

      const pendingKeys = pendingScanKeysRef.current;
      scanKeysOf(order, rawValue).forEach((key) => pendingKeys.set(key, orderId));
      // Javob hali kelmagan — yangi so'rov yo'q, lekin jim ham emas: «Qabul qilinmoqda №…».
      if (pendingScanOrderIdsRef.current.has(orderId)) {
        showReceivingFeedback(orderId);
        return;
      }

      pendingScanOrderIdsRef.current.add(orderId);
      const attemptedBefore = attemptedScanIdsRef.current.has(orderId);
      attemptedScanIdsRef.current.add(orderId);
      setPendingLog((prev) => [...prev.filter((item) => String(item.id) !== orderId), order]);
      showReceivingFeedback(orderId);

      const settleReceived = () => {
        rememberReceivedScan(order, rawValue);
        markReceived([orderId]);
        setPickedIds((prev) => (prev?.has(orderId) ? new Set([...prev].filter((id) => id !== orderId)) : prev));
      };
      const showReceived = () => {
        logReceived([order]);
        void playScanFeedback("success", t("marketOrders.camera.received", { id: orderNumberFromId(orderId) }), undefined, {
          voice: "received",
        });
        scanNotify.success(t("newOrderReceiveSuccess"), {
          id: scanToastId(orderId),
          description: t("newOrderReceiveDescription"),
          duration: 2000,
        });
      };

      // `mutateAsync` — har skanning O'Z natijasi: `mutate(vars, { onSuccess })` dagi chaqiruv callbacklari keyingi
      // `mutate` boshlanishi bilan uziladi (TanStack: faqat oxirgi chaqiruvniki ishlaydi). Sekin internetda USB
      // skaner bilan B oldingi A javobidan oldin skanerlansa, A ning ovozi, hisobi va xatosi yo'qolar, A esa
      // `pendingScanOrderIdsRef` da abadiy qolib, qayta skanerlansa jim e'tiborsiz qolardi.
      const receiveOnce = () => receiveMutation.mutateAsync({ orderIds: [orderId] });
      // Bu skan ichida qayta yuborilganmi — server «allaqachon» desa, bu o'zimizning birinchi urinishimiz.
      let retried = false;
      /**
       * ⚠️ NATIJA NOMA'LUM — XATO EMAS (skan auditi 2026-11-28).
       *
       * Gateway qabulni 8 s kutadi, order-service esa ishni davom ettirib keyinroq yozardi. Javob kelmasa (504/502/
       * 503/500, tarmoq, timeout) ilgari darhol «Qabul qilishda xatolik» chiqardi, server esa buyurtmani baribir
       * qabul qilardi — operatorning ikkinchi skani «allaqachon» olib ishlab ketardi. Endi bunday xatoda: avval
       * buyurtma holati tekshiriladi (yengil qidiruv), «qabul qilingan» bo'lsa — «Qabul qilindi»; aks holda BIR
       * marta qayta yuboriladi (qabul idempotent — ikki marta yozilmaydi). Filial (transfer) rejimida holatdan
       * paketga qo'shilgani ko'rinmaydi — to'g'ridan-to'g'ri qayta yuboriladi («allaqachon paketda» — muvaffaqiyat).
       */
      const receiveWithRecovery = async (): Promise<{ result?: unknown; verified?: boolean }> => {
        try {
          return { result: await receiveOnce() };
        } catch (error) {
          if (!isUncertainReceiveError(error)) throw error;
          scanNotify.info(t("marketOrders.camera.verifying", { id: orderNumberFromId(orderId) }), {
            id: scanToastId(orderId),
            duration: 0,
          });
          if (isReceiveInProgressError(error)) await waitMs(RECEIVE_IN_PROGRESS_WAIT_MS);
          const token = order.qr_code_token?.trim();
          if (!shouldUseBranchTransferReceive && token) {
            const status = await fetchScanDetail(token, { light: true, orderOnly: true, retryTransient: true })
              .then((detail) => (detail.type === "order" ? unwrapScannedMarketOrder(detail.data)?.status : null))
              .catch(() => null);
            if (String(status ?? "").trim().toLowerCase() === "received") return { verified: true };
          }
          retried = true;
          return { result: await receiveOnce() };
        }
      };

      receiveWithRecovery()
        .then(
          ({ result, verified }) => {
            settleReceived();
            if (verified) {
              showReceived();
              return;
            }
            // Server: «allaqachon qabul qilingan» (idempotent qabul). Shu sahifadan avval yuborilgan bo'lsa (birinchi
            // urinish timeout bo'lib, server baribir yozgan) — bu o'zimizning qabul: «Qabul qilindi».
            if (readAlreadyReceivedIds(result).has(orderId) && !attemptedBefore && !retried) {
              showAlreadyReceivedFeedback(orderId);
              return;
            }
            // Ro'yxatni qayta so'rash shart emas: qabul hook'i `orders` keshini o'zi yangilaydi (bu sahifa so'rovi ham
            // shu kalit ostida) — qo'shimcha `refetch()` har skanda ro'yxatni ikki marta yuklardi.
            showReceived();
          },
          (err: unknown) => {
            const msg = getBackendErrorMessage(err) ?? t("receiveError");
            const lowerMsg = msg.toLowerCase();
            const isAlreadyReceived =
              lowerMsg.includes("already") || lowerMsg.includes("allaqachon") || lowerMsg.includes("qabul qilingan");

            if (isAlreadyReceived) {
              settleReceived();
              if (attemptedBefore || retried) showReceived();
              else showAlreadyReceivedFeedback(orderId);
              return;
            }

            if (isOrderReceiveClosedError(err)) void refetchIntake();
            void playScanFeedback("error", msg);
            scanNotify.error(t("receiveError"), { id: scanToastId(orderId), description: msg });
          },
        )
        .finally(() => {
          pendingScanOrderIdsRef.current.delete(orderId);
          pendingKeys.forEach((id, key) => {
            if (id === orderId) pendingKeys.delete(key);
          });
          setPendingLog((prev) => prev.filter((item) => String(item.id) !== orderId));
        });
    },
    [
      logReceived,
      markReceived,
      receiveMutation,
      refetchIntake,
      rememberReceivedScan,
      shouldUseBranchTransferReceive,
      showAlreadyReceivedFeedback,
      showReceivingFeedback,
      t,
    ],
  );

  /**
   * Ro'yxatda yo'q kod: avval shu sahifada qabul qilinganmi (takror) yoki javobi kutilyaptimi, so'ng server — qaysi
   * marketniki?
   *   - boshqa market — RAD («Boshqa market: … — qabul qilinmadi»), «Topilmadi» ga kirmaydi;
   *   - shu marketning yangi buyurtmasi (ro'yxat hali yangilanmagan) — odatdagidek darhol qabul;
   *   - shu marketning yangi bo'lmagan (qabul qilingan) buyurtmasi — «Allaqachon qabul qilingan», «Topilmadi» EMAS
   *     (skan auditi 2026-11-23: sekin javobda ro'yxat yangilanib, real posilka «Topilmadi» chiqardi);
   *   - topilmadi (404) — «Topilmadi», hisoblanadi;
   *   - tekshirib bo'lmadi (tarmoq, 5xx) — xato, hisobga kirmaydi (qayta skanerlash mumkin).
   */
  const handleMissingScannedOrder = useCallback(
    async (rawValue: string, source: ScanSource) => {
      const candidates = normalizeScannerCandidates(rawValue, window.location.origin);
      if (candidates.some((candidate) => receivedScanKeysRef.current.has(candidate))) {
        showAlreadyReceivedFeedback();
        return;
      }
      const pendingId = candidates.map((candidate) => pendingScanKeysRef.current.get(candidate)).find(Boolean);
      if (pendingId) {
        showReceivingFeedback(pendingId);
        return;
      }

      const code = extractScannerToken(rawValue) ?? rawValue.trim();
      const lookupKey = code.toLowerCase();
      // Kamera va USB bir kodni ketma-ket yuborsa — bitta so'rov.
      if (!code || lookupKeysRef.current.has(lookupKey)) return;
      lookupKeysRef.current.add(lookupKey);

      try {
        // Yengil javob (id/token/holat/market — shu yerga yetarli) va qop zaxirasisiz: «topilmadi» bitta so'rovda.
        const detail = await fetchScanDetail(code, {
          light: true,
          orderOnly: true,
          retryTransient: true,
          notFound: scanNotFound,
          fresh: source === "manual",
        });
        const scanned = detail.type === "order" ? unwrapScannedMarketOrder(detail.data) : null;
        if (!scanned) {
          markMissingCode(rawValue);
          return;
        }

        // Shu sahifada (ommaviy «Qabul qilish» yoki skan bilan) qabul qilingan — takror, «Topilmadi» emas. Ref —
        // tekshiruv davomida tugagan qabul ham ko'rinadi (render closure'idagi eski holat emas).
        const scannedId = String(scanned.id);
        if (receivedIdsRef.current.has(scannedId)) {
          rememberReceivedScan(scanned, rawValue);
          showAlreadyReceivedFeedback(scanned.id);
          return;
        }
        if (pendingScanOrderIdsRef.current.has(scannedId)) {
          scanKeysOf(scanned, rawValue).forEach((key) => pendingScanKeysRef.current.set(key, scannedId));
          showReceivingFeedback(scannedId);
          return;
        }

        const scannedMarketId = String(scanned.market_id ?? scanned.market?.id ?? "").trim();
        if (scannedMarketId && scannedMarketId !== String(marketId)) {
          const otherName =
            scanned.market?.name?.trim() ||
            extractTodayMarkets(marketsData).find((row) => row.market_id === scannedMarketId)?.name ||
            t("marketOrders.camera.otherMarketFallback");
          const message = t("marketOrders.camera.otherMarket", { market: otherName });
          void playScanFeedback("error", message);
          scanNotify.error(message, { description: formatOrderIdRef(scanned.id), duration: 3000 });
          return;
        }

        const scannedStatus = String(scanned.status ?? "").trim().toLowerCase();
        if (scannedMarketId === String(marketId) && scannedStatus === "new") {
          receiveScannedOrder(scanned, rawValue);
          return;
        }
        // Shu marketniki, lekin endi «yangi» emas — qabul bosqichidan o'tgan (boshqa xodim yoki shu sahifa qabul
        // qilgan, javobi kechikkan). Real posilka — «Topilmadi» emas.
        if (scannedMarketId === String(marketId) && scannedStatus) {
          rememberReceivedScan(scanned, rawValue);
          showAlreadyReceivedFeedback(scanned.id);
          return;
        }

        markMissingCode(rawValue);
      } catch (error) {
        if (getErrorStatus(error) === 404) {
          markMissingCode(rawValue);
          return;
        }
        // Begona QR (#620, anKpzwxk): boshqa filial buyurtmasi — lokal sabab, «qayta skanerlang» emas (qayta skan
        // foydasiz). 503 `branch_scope_unavailable` — o'z matni, qayta skan bilan urinib ko'rish mumkin.
        const scope = readQrScopeText(t, error);
        if (scope) {
          void playScanFeedback("error", scope.line);
          scanNotify.error(scope.title, { description: scope.description || undefined, duration: 3000 });
          return;
        }
        const message = t("marketOrders.camera.checkFailed");
        void playScanFeedback("error", message);
        scanNotify.error(message, { description: code, duration: 3000 });
      } finally {
        lookupKeysRef.current.delete(lookupKey);
      }
    },
    [
      marketId,
      marketsData,
      markMissingCode,
      receiveScannedOrder,
      rememberReceivedScan,
      scanNotFound,
      showAlreadyReceivedFeedback,
      showReceivingFeedback,
      t,
    ],
  );

  // USB skaner ro'yxat bo'sh bo'lsa ham tinglaydi (hammasi qabul qilingan / keyin yaratilgan buyurtma) — kod
  // serverdan tekshiriladi. Ilgari bo'sh ro'yxatda USB skan jimgina yo'qolardi.
  const scannerEnabled = canReceive && !receiveClosed && res !== undefined;
  const remainingCount = orders.length;
  const receivedCount = receivedLog.length;
  const cameraMarketName = marketName ?? t("marketOrders.titleFallback");
  const cameraMoney = useCallback((value: number) => formatMoneyLocalized(value, { language }), [language]);
  const cameraList = useMemo<ScanTargetListItem[]>(() => {
    const received = receivedLog.map<ScanTargetListItem>((order) => ({
      key: `received:${order.id}`,
      title: [formatOrderIdRef(order.id), order.customer?.name?.trim()].filter(Boolean).join(" · "),
      subtitle: [readOrderDistrict(order) ?? readOrderRegion(order), cameraMoney(Number(order.total_price) || 0)]
        .filter(Boolean)
        .join(" · "),
      tone: "success",
    }));
    const missing = missingCodes.map<ScanTargetListItem>((code) => ({
      key: `missing:${code}`,
      title: code,
      subtitle: t("marketOrders.camera.notFound"),
      tone: "danger",
    }));
    // Javobi kutilayotganlar — eng tepada (kamera ochiq bo'lsa xabarlar jim: skan «o'tdi»mi shu yerdan ko'rinadi).
    const pending = pendingLog.map<ScanTargetListItem>((order) => ({
      key: `pending:${order.id}`,
      title: [formatOrderIdRef(order.id), order.customer?.name?.trim()].filter(Boolean).join(" · "),
      subtitle: t("marketOrders.camera.receivingShort"),
      tone: "neutral",
    }));
    // Yangisi birinchi: qabul qilinganlar va topilmaganlar alohida tartibda — ikkalasi ham oxirgisi tepada.
    return [...pending.reverse(), ...received.reverse(), ...missing.reverse()];
  }, [cameraMoney, missingCodes, pendingLog, receivedLog, t]);

  const isTransfer = receiveMode === "transfer";
  useOrderQrScanner({
    orders: rawOrders,
    enabled: canReceive && !receiveClosed,
    keyboardWhenEmpty: true,
    onMatch: receiveScannedOrder,
    onMissing: (rawValue, source) => {
      void handleMissingScannedOrder(rawValue, source);
    },
    onPartial: showPartialScanFeedback,
    camera: {
      id: `new-orders:market:${marketId}`,
      title: isTransfer ? t("marketOrders.camera.titleTransfer") : t("marketOrders.camera.title"),
      context: t("marketOrders.camera.context", {
        market: cameraMarketName,
        value: formatNumberLocalized(receivedCount + remainingCount, { language }),
      }),
      note: {
        title: isTransfer ? t("marketOrders.camera.noteTitleTransfer") : t("marketOrders.camera.noteTitle"),
        text: isTransfer
          ? t("marketOrders.camera.noteTextTransfer", { market: cameraMarketName })
          : t("marketOrders.camera.noteText", { market: cameraMarketName }),
      },
      progress: { done: receivedCount, total: receivedCount + remainingCount, label: t("marketOrders.camera.meter") },
      stats: [
        { key: "received", label: t("marketOrders.camera.statReceived"), value: receivedCount, tone: "success" },
        { key: "left", label: t("marketOrders.camera.statLeft"), value: remainingCount },
        { key: "missing", label: t("marketOrders.camera.statMissing"), value: missingCodes.length, tone: "danger" },
      ],
      list: cameraList,
      listTitle: t("marketOrders.camera.listTitle"),
      switcher: {
        label: cameraMarketName,
        value: String(marketId),
        title: t("marketOrders.camera.switcherTitle"),
        // Varaq ochilganda yangi ro'yxat (so'rov sahifa ochilganda emas, faqat shu yerda).
        options: async () => {
          const result = await refetchMarkets();
          if (result.isError && result.data === undefined) throw result.error;
          return extractTodayMarkets(result.data).map((row) => ({
            value: row.market_id,
            label: row.name,
            meta: t("marketOrders.camera.switcherMeta", { value: formatNumberLocalized(row.orders_count, { language }) }),
          }));
        },
        onSelect: (value) => navigate(`/new-orders/${value}`),
      },
      finish: { label: t("ui:camera.action.finish"), onFinish: () => undefined },
    },
  });

  // «Barchasini tanlash» va sarlavhadagi belgi — ekrandagi (qidiruvda topilgan) qatorlar. Ilgari tugma qidiruvga
  // qaramay hammasini tanlardi: xodim 3 tasini topib, ko'rinmagan 250 tasini ham qabul qilib yuborishi mumkin edi.
  // Market ham tanlaydi — faqat chop etish uchun (ega 2026-12-18: «o'zi chiqarib olib kelaversin», qabul yo'q).
  const allSelected = foundOrders.length > 0 && foundOrders.every((order) => selectedIds.has(order.id));
  const toggleVisible = useCallback(
    (checked: boolean) =>
      updateSelection((next) =>
        foundOrders.forEach((order) => (checked ? next.add(order.id) : next.delete(order.id))),
      ),
    [updateSelection, foundOrders],
  );

  const selection = useMemo<DataTableSelection<MarketOrder>>(
    () => ({
      isSelected: (order) => selectedIds.has(order.id),
      onToggle: (order, checked) =>
        updateSelection((next) => (checked ? next.add(order.id) : next.delete(order.id))),
      onToggleAll: toggleVisible,
      headerLabel: t("marketOrders.selectAllLabel"),
      rowLabel: (order) => t("marketOrders.selectRow", { id: orderNumberFromId(order.id) }),
    }),
    [selectedIds, t, toggleVisible, updateSelection],
  );

  // Xodimda qator (karta) bosilsa — tanlov (avvalgi kartadagidek); marketda — buyurtmani ochish (tanlov — belgi bilan).
  const handleRowClick = useCallback(
    (order: MarketOrder) => {
      if (isMarketRole) {
        navigate(`/new-orders/${marketId}/edit/${order.id}`);
        return;
      }
      selection.onToggle(order, !selectedIds.has(order.id));
    },
    [isMarketRole, marketId, navigate, selectedIds, selection],
  );

  // Tasdiqlansa — API; xato bo'lsa oynada ko'rsatiladi va oyna ochiq qoladi.
  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    await deleteOrder.mutateAsync(deleteTarget.id);
    setDeleteTarget(null);
  }, [deleteOrder, deleteTarget]);

  // Son, qabul va chop etish — EKRANDA ko'rinib turgan tanlanganlardan: qidiruvdan tashqaridagilar tanlovda qoladi, lekin
  // amalga kirmaydi (panelda soni aytiladi); qabul qilingan / o'chirilgan buyurtma ham qo'shilmaydi.
  const selectedOrders = useMemo(
    () => foundOrders.filter((order) => selectedIds.has(order.id)),
    [foundOrders, selectedIds],
  );
  const hiddenSelectedCount = orders.filter((order) => selectedIds.has(order.id)).length - selectedOrders.length;
  const selectedTotal = sumTotalPrice(selectedOrders);
  const totalSum = sumTotalPrice(orders);

  const handleAccepted = useCallback(() => {
    // Snapshot: javob kelguncha ro'yxat va tanlov o'zgarishi mumkin. Qabul qilinganlar ro'yxatdan chiqadi, qolganlarning
    // tanlovi (qidiruvdan tashqaridagilar ham) o'z holicha turadi.
    const accepted = selectedOrders;
    const ids = accepted.map((order) => order.id);
    const isAll = ids.length === orders.length;
    bulkReceivingRef.current = true;
    receiveMutation.mutate(
      { orderIds: ids },
      {
        onSuccess: () => {
          bulkReceivingRef.current = false;
          markReceived(ids);
          logReceived(accepted);
          // Ommaviy qabul ham skan kalitlariga yoziladi: keyin skanerlansa — «Topilmadi» emas, takror ogohlantirish.
          accepted.forEach((order) => rememberReceivedScan(order));
          setIsReceiveConfirmOpen(false);
          if (isAll) {
            // Hammasi qabul qilindi — ro'yxatga qaytish (havoladan ochilgan bo'lsa — «Qabul va yaratish»).
            goBack();
          } else {
            void refetch();
          }
        },
        onError: (err: unknown) => {
          bulkReceivingRef.current = false;
          setIsReceiveConfirmOpen(false);
          if (isOrderReceiveClosedError(err)) void refetchIntake();
          const msg = getBackendErrorMessage(err) ?? t("receiveError");
          notify.error(t("receiveError"), { description: msg });
        },
      },
    );
  }, [
    goBack,
    logReceived,
    markReceived,
    orders.length,
    receiveMutation,
    refetch,
    refetchIntake,
    rememberReceivedScan,
    selectedOrders,
    t,
  ]);

  // Chek (HJ5sLHiz, `features/print-receipts`): «Brauzer orqali» va «PDF» — termal 100×60, «A4 varaq» — 12 tadan.
  const receiptPrint = useReceiptPrint();
  const runReceiptPrint = receiptPrint.run;
  const handlePrint = useCallback(
    (mode: string) => {
      const printableOrders = selectedOrders.length > 0 ? selectedOrders : foundOrders;

      if (!printableOrders.length) {
        notify.warning(t("print"), { description: t("notFound") });
        return;
      }

      void runReceiptPrint({
        withoutQr: countReceiptsWithoutQr(printableOrders),
        print: () =>
          printOrderReceipts(printableOrders, {
            sheet: mode === "a4" ? "a4" : "thermal",
            output: mode === "pdf" ? "pdf" : "browser",
          }),
      });
    },
    [runReceiptPrint, selectedOrders, t, foundOrders],
  );

  // ─── Ko'rinish ───────────────────────────────────────────────────────────────
  const qty = (count: number) => t("marketOrders.ordersQty", { value: formatNumberLocalized(count, { language }) });
  const receivedToday = todayProgress ? (
    <span className="whitespace-nowrap" data-testid="market-orders-received-today">
      {t("marketOrders.receivedToday", {
        received: formatNumberLocalized(todayProgress.received, { language }),
        total: formatNumberLocalized(todayProgress.total, { language }),
      })}
    </span>
  ) : null;
  const money = (value: number) => formatMoneyLocalized(value, { language });
  const isLoaded = res !== undefined;
  const cardTitle = marketName ?? t("marketOrders.titleFallback");

  const searchField = (
    <TextInput
      mode="search"
      value={search}
      onValueChange={setSearch}
      onClear={() => commitSearch("")}
      placeholder={isMarketRole ? t("marketOrders.marketSearchPlaceholder") : t("marketOrders.searchPlaceholder")}
      aria-label={t("marketOrders.searchLabel")}
      className="min-w-0 max-w-[480px] flex-[1_1_320px]"
    />
  );

  const toolbar = isMarketRole ? (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 max-md:px-4">
      {searchField}
      {isLoaded ? (
        <p className="text-sm text-text-muted">
          <Trans
            t={t}
            i18nKey="marketOrders.marketSummary"
            values={{ value: formatNumberLocalized(orders.length, { language }), sum: money(totalSum) }}
            components={{ strong: <strong className="font-semibold text-text" /> }}
          />
          {receivedToday ? <> · {receivedToday}</> : null}
        </p>
      ) : null}
    </div>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 max-md:px-4">
      {searchField}
      {/* Qabul vaqti tugagan bo'lsa — «QR skanerlansa … qabul qilinadi» yolg'on bo'lardi (skaner ham o'chiq). */}
      {(canReceive && !receiveClosed) || scannerEnabled ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          {canReceive && !receiveClosed ? (
            <p className="flex items-center gap-1.5 text-xs text-text-muted">
              <ScanLine size={16} aria-hidden="true" className="shrink-0" />
              <span>{t("marketOrders.scanHint")}</span>
            </p>
          ) : null}
          {scannerEnabled ? (
            <Badge tone="success" dot role="status" className="max-md:hidden">
              {t("marketOrders.scannerReady")}
            </Badge>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  const emptyState = (
    <EmptyState
      title={t("marketOrders.emptyTitle")}
      description={isMarketRole ? t("marketOrders.marketEmptyDescription") : t("marketOrders.emptyDescription")}
    />
  );

  const list = (
    <QueryBoundary
      query={{
        ...ordersQuery,
        data: isLoaded && !isChoosingTab ? orders : undefined,
        isLoading: ordersQuery.isLoading || isChoosingTab,
      }}
      skeleton="table"
      loadingLabel={t("marketOrders.loading")}
      empty={emptyState}
      className="border-t border-border"
    >
      {() =>
        visibleRows.length > 0 ? (
          <MarketOrdersTable
            variant={isMarketRole ? "market" : "staff"}
            rows={visibleRows}
            marketId={marketId}
            compactKeeps={roleState.role === "manager" || roleState.role === "registrator" ? "products" : "delivery"}
            sort={sort}
            onSortChange={setSort}
            selection={selection}
            onRowClick={handleRowClick}
            onDelete={setDeleteTarget}
            label={t("marketOrders.tableLabel")}
            busy={ordersQuery.isFetching}
            duplicateIds={duplicates.orderIds}
          />
        ) : (
          <EmptyState
            icon={SearchX}
            title={t("marketOrders.noMatchTitle")}
            description={t("marketOrders.noMatchDescription")}
            action={
              <Button variant="secondary" size="sm" onClick={() => commitSearch("")}>
                {t("marketOrders.clearSearch")}
              </Button>
            }
          />
        )
      }
    </QueryBoundary>
  );

  // BeePost «Takroriy telefon raqamlar aniqlandi»: bitta raqamga bir nechta yangi buyurtma — qabuldan oldin tekshirish
  // uchun ogohlantirish (qabul to'xtamaydi). Qidiruvdan qat'i nazar butun ro'yxat bo'yicha.
  const duplicateAlert =
    duplicates.groups.length > 0 ? (
      <DetailAlert
        tone="warning"
        icon={AlertTriangle}
        role="status"
        titleBlock
        title={t("marketOrders.duplicateTitle")}
        data-testid="market-orders-duplicate-phones"
      >
        <p>
          {t("marketOrders.duplicateBody", {
            count: duplicates.groups.length,
            value: formatNumberLocalized(duplicates.groups.length, { language }),
          })}
        </p>
        <ul className="mt-1 flex flex-col gap-0.5 text-[13px]">
          {duplicates.groups.map((group) => {
            const names = [...new Set(group.orders.map((order) => order.customer?.name?.trim()).filter(Boolean))];
            return (
              <li key={group.phone}>
                <span className="font-semibold">{formatPhone(group.phone) || group.phone}</span>
                {" — "}
                {group.orders.map((order) => formatOrderIdRef(order.id)).join(", ")}
                {names.length > 0 ? ` · ${names.join(", ")}` : null}
              </li>
            );
          })}
        </ul>
      </DetailAlert>
    ) : null;

  const deleteDialog = (
    <DeleteOrderDialog
      order={deleteTarget}
      variant={isMarketRole ? "market" : "staff"}
      marketName={marketName}
      onCancel={() => setDeleteTarget(null)}
      onConfirm={handleConfirmDelete}
    />
  );

  // Tanlov paneli. Market — faqat chop etish (qabul tugmasi va skaneri yo'q; izohda qabulni pochta xodimi qilishi).
  const selectionBar =
    visibleRows.length > 0 ? (
      <SelectionBar
        selectedCount={selectedOrders.length}
        selectedTotal={selectedTotal}
        allSelected={allSelected}
        onToggleAll={() => toggleVisible(!allSelected)}
        searching={foundOrders.length < orders.length}
        hiddenSelectedCount={hiddenSelectedCount}
        transferHint={canReceive && receiveMode === "transfer"}
        printOnly={!canReceive}
        hint={isMarketRole ? t("marketOrders.selectionHintMarket") : undefined}
        canOpenBatches={canOpenBatches}
        onPrint={handlePrint}
        printing={receiptPrint.printing}
        onPrintMenuOpen={preloadReceiptPrinting}
      />
    ) : null;

  const isWaitingTab = tab === "waiting";
  const tabs = (
    <MarketOrdersTabs
      value={tab}
      onValueChange={setTab}
      counts={{ waiting: isLoaded ? orders.length : undefined, received: receivedInRange }}
    />
  );
  const body = isWaitingTab ? (
    <>
      {toolbar}
      {selectionBar}
      {list}
    </>
  ) : (
    <ReceivedOrders marketId={marketId} intakeRange={intakeRange} />
  );

  // Market — sarlavha va sahifa ildizi qobiqda (`hosted`); karta tablar bilan boshlanadi.
  if (isMarketRole) {
    return (
      <>
        <Card
          as="section"
          padding="none"
          aria-label={t(isWaitingTab ? "marketOrders.marketCardLabel" : "marketOrders.received.marketCardLabel")}
          title={hasTabs ? undefined : t("marketOrders.marketHeadTitle")}
        >
          <NewOrdersTabs />
          {tabs}
          {isWaitingTab && duplicateAlert ? <div className="px-5 pt-4 max-md:px-4">{duplicateAlert}</div> : null}
          {body}
        </Card>
        {deleteDialog}
      </>
    );
  }

  const receiveCount = formatNumberLocalized(selectedOrders.length, { language });
  const receiveButton = canReceive && isWaitingTab ? (
    <Button
      size={isPhone ? "lg" : "md"}
      compact={isPhone}
      leftIcon={Check}
      aria-haspopup="dialog"
      disabled={selectedOrders.length === 0 || receiveClosed}
      loading={receiveMutation.isPending}
      loadingText={t("receiving")}
      onClick={() => setIsReceiveConfirmOpen(true)}
      className={isPhone ? "flex-1" : undefined}
    >
      <Trans
        t={t}
        i18nKey="marketOrders.receive"
        values={{ value: receiveCount }}
        count={selectedOrders.length}
        components={{ long: <span className="max-md:hidden" /> }}
      />
    </Button>
  ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader
        back="/new-orders"
        backLabel={t("pageTitle")}
        title={marketName ?? (ordersQuery.isLoading ? <Skeleton width={224} height={32} /> : cardTitle)}
        description={
          isLoaded ? (
            <>
              {t("marketOrders.todayNew")} · <span className="whitespace-nowrap">{qty(orders.length)}</span> ·{" "}
              <span className="whitespace-nowrap">{money(totalSum)}</span>
              {receivedToday ? <> · {receivedToday}</> : null}
            </>
          ) : null
        }
        actions={isPhone ? undefined : receiveButton}
        className="md:sticky md:top-0 md:z-20 md:bg-bg"
      />

      {showReceiveViaDispatchHint ? (
        <DetailAlert tone="info" icon={Info} role="note">
          {t("receiveViaDispatchHint")}
        </DetailAlert>
      ) : null}

      {receiveClosed ? (
        <DetailAlert
          tone="warning"
          icon={Clock}
          role="status"
          titleBlock
          title={t("marketOrders.receiveClosedTitle", { time: intake.receiveCutoffTime ?? "" })}
          data-testid="market-orders-receive-closed"
        >
          {intake.receiveReopensAt
            ? t("marketOrders.receiveClosedReopens", { time: formatTimeLocalized(intake.receiveReopensAt) })
            : t("marketOrders.receiveClosedBody")}
        </DetailAlert>
      ) : null}

      {isWaitingTab ? duplicateAlert : null}

      <Card
        as="section"
        padding="none"
        aria-label={t(isWaitingTab ? "marketOrders.cardLabel" : "marketOrders.received.cardLabel", { market: cardTitle })}
      >
        {tabs}
        {body}
      </Card>

      {canReceive ? (
        <ReceiveConfirmDialog
          open={isReceiveConfirmOpen}
          marketName={cardTitle}
          count={selectedOrders.length}
          total={selectedTotal}
          unselected={pickUnselectedPreview(orders, new Set(selectedOrders.map((order) => order.id)))}
          branchName={branchName}
          loading={receiveMutation.isPending}
          onCancel={() => setIsReceiveConfirmOpen(false)}
          onConfirm={handleAccepted}
        />
      ) : null}
      {/* Telefon: asosiy amal pastki menyu ustida (`/dispatch` naqshi, Q7) — 50+ qatorda ham ko'rinadi (ndKkHjhe). Kamera —
          markaziy «Skaner» (oqim ichida kamera tugmasi yo'q, ega qarori 2026-10-19). */}
      {isPhone && receiveButton ? (
        <>
          <div aria-hidden="true" className="h-[72px] shrink-0" />
          <div className="fixed inset-x-0 bottom-[var(--shell-bottomnav-h)] z-30 flex gap-2 border-t border-border bg-surface px-4 py-3">
            {receiveButton}
          </div>
        </>
      ) : null}
      {deleteDialog}
    </div>
  );
};

/** Backend: shu buyurtmaning boshqa qabul so'rovi hali tugamagan (409 `RECEIVE_IN_PROGRESS`). */
const isReceiveInProgressError = (error: unknown): boolean =>
  getErrorStatus(error) === 409 &&
  (error as { response?: { data?: { code?: unknown } } } | null)?.response?.data?.code === "RECEIVE_IN_PROGRESS";

/** Qabul natijasi noma'lum: javob kelmadi / timeout / 5xx yoki boshqa so'rov hali yozmoqda — holat tekshiriladi. */
const isUncertainReceiveError = (error: unknown): boolean =>
  isTransientScanError(error) || isReceiveInProgressError(error);

/** «Qabul qilinmoqda» javobidan keyin holatni tekshirishdan oldingi pauza. */
const RECEIVE_IN_PROGRESS_WAIT_MS = 1_500;

const waitMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Skan natijasi xabarining barqaror kaliti — «Qabul qilinmoqda» xabari natija bilan almashadi. */
const scanToastId = (orderId: string | number) => `new-orders:scan-receive:${orderId}`;

/** Buyurtmaning skan kalitlari: id, token va skanerlangan matnning variantlari (kichik harfda). */
const scanKeysOf = (order: { id: string | number; qr_code_token?: string | null }, rawValue?: string): string[] => {
  const keys = [String(order.id).toLowerCase()];
  const token = order.qr_code_token?.trim();
  if (token) keys.push(token.toLowerCase());
  if (rawValue) keys.push(...normalizeScannerCandidates(rawValue, window.location.origin));
  return keys;
};

/**
 * `POST /orders/receive` javobidagi `data.already_received_ids` (idempotent qabul, backend 2026-11-23). Eski backend
 * yoki transfer paketi javobida yo'q — bo'sh to'plam.
 */
const readAlreadyReceivedIds = (body: unknown): Set<string> => {
  const data = body && typeof body === "object" ? (body as { data?: unknown }).data : undefined;
  const ids = data && typeof data === "object" ? (data as { already_received_ids?: unknown }).already_received_ids : undefined;
  return new Set(Array.isArray(ids) ? ids.map(String) : []);
};

/** QR javobidagi buyurtma (`{ data: order }` o'ramlari bilan) — id bo'lmasa `null`. */
type ScannedMarketOrder = MarketOrder & { market_id?: string | number | null };
const unwrapScannedMarketOrder = (payload: unknown): ScannedMarketOrder | null => {
  let current: unknown = payload;
  for (let depth = 0; depth < 3; depth += 1) {
    if (!current || typeof current !== "object") return null;
    const record = current as Record<string, unknown>;
    if (record.id !== undefined && record.id !== null && (record.qr_code_token !== undefined || record.market_id !== undefined || record.status !== undefined)) {
      return { ...(record as unknown as ScannedMarketOrder), id: String(record.id) };
    }
    current = record.order ?? record.data;
  }
  return null;
};

/** Market almashsa (kamera ichidagi tanlov ham) — sahifa holati yangidan: qabul qilinganlar, topilmaganlar, tanlov. */
const NewOrderDetailRoute = () => {
  const { marketId = "" } = useParams();
  return <NewOrderDetail key={marketId} />;
};

export default memo(NewOrderDetailRoute);
