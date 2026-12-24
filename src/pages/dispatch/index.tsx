// dizayn-v2: registrator-dispatch-list, registrator-dispatch-empty, manager-dispatch-scan, registrator-dispatch-courier-select-dialog, manager-dispatch-courier-dialog, superadmin-integrations-carrier2-assign
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { ListChecks, QrCode, RefreshCw, Truck } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { useDispatchBasket, useDispatchBasketScope } from "../../features/dispatch-basket";
import { readQrScopeText } from "../../shared/lib/coverageReasons";
import { useKeyboardScanner } from "../../shared/lib/useKeyboardScanner";
import { extractScannerToken } from "../../shared/lib/scanToken";
import { getErrorKind, getErrorStatus } from "../../shared/lib/errorKind";
import { fetchScanDetail, getScanResourceType, getBackendErrorMessage } from "../scan/lib/scanResource";
import { playScanFeedback } from "../../shared/lib/scanner/feedback";
import { scanLookupFailureReason } from "../../shared/lib/scanner/exactScanMatch";
import { useScanNotFoundMemory } from "../../shared/lib/scanner/notFoundMemory";
import { useScanTarget, type ScanSource, type ScanTargetListItem } from "../../shared/lib/scanner/scanTargets";
import { formatMoneyLocalized, formatNumberLocalized } from "../../shared/lib/formatMoney";
import { useOrders } from "../../entities/order/api/orderApi";
import { useUser } from "../../entities/user/api/userApi";
import { useBranchDetail } from "../../entities/branch";
import type { RootState } from "../../app/config/store";
import { canViewUsers } from "../../app/lib/access";
import { useDispatchCarrierLinks } from "../../entities/integrations/dispatch";
import { readBranchName } from "../../widgets/header/model/userIdentity";
import { readBackendRejection } from "../../shared/lib/backendReason";
import { notify } from "../../shared/lib/notify";
import { describeOrderIssues, readFailedOrders } from "../../shared/lib/orderIssues";
import { isOutcomeUnknown } from "../../shared/lib/unknownOutcome";
import { SelectionRegion } from "../../shared/ui/SelectionRegion";
import { useIsPhone } from "../../shared/ui/primitives/date/useIsPhone";
import { Badge, Button, Card, EmptyState, PageHeader } from "../../shared/ui/primitives";
import {
  describeStaleDispatchOrders,
  extractCouriers,
  getBranchStem,
  getDispatchBranchScope,
  getDispatchErrorMessage,
  getDispatchStats,
  getDispatchStatusRejection,
  normalizeDispatchOrder,
  readStaleDispatchOrders,
  type DispatchCourier,
} from "./model/dispatchModel";
import { CourierPickerDialog } from "./ui/CourierPickerDialog";
import { DispatchAlert } from "./ui/DispatchAlert";
import { DispatchOrdersTable } from "./ui/DispatchOrdersTable";
import { DispatchStats } from "./ui/DispatchStats";
import { FULL_LIST_LIMIT } from "../../shared/config/listLimits";
import { formatOrderIdRef, orderNumberFromId } from "../../shared/lib/orderNumber";

/** Skan xabari: takror — ogohlantirish, qolganlari — xato (maket «Sahifa holatlari»). */
type ScanNotice = {
  tone: "warning" | "danger";
  text: string;
  title?: string;
  /** Savatdan chiqarilganlar izohi: kuryer oynasi ochiq bo'lsa — oynaning o'zida, yopilsa — sahifada. */
  dropped?: boolean;
};

/** Kamera ro'yxatidagi rad etilgan kod (maket `manager-dispatch-camera-dialog`: «Paket P-0418 · Rad etildi»). */
type RejectedScan = { key: string; title: string; reason: string; at: number };

/** Kamera ro'yxatida rad etilganlardan nechtasi turadi (eng yangilari). */
const REJECTED_LIMIT = 10;

/**
 * `GET /couriers` parametrlari — BARCHA rollar uchun faqat FAOL kuryerlar (revMyIKg): nofaol kuryerga biriktirish
 * backendda 400 «Kuryer faol emas» beradi, shuning uchun u tanlovda umuman chiqmaydi (ilgari SA/admin ro'yxatida
 * nofaol kuryerlar ham bor edi). Rolga bog'liq emas, shuning uchun modul darajasidagi doimiy qiymat.
 *
 * Menejer/registrator uchun region_id YUBORILMAYDI: GET /couriers so'rovchining filialiga o'zi cheklaydi (filial
 * kuryerlari bo'yicha, sahifalashdan oldin). Avvalgi viloyat filtri HQ registratorida ro'yxatni butunlay bo'sh
 * qoldirardi — HQ ning viloyati yo'q (region_id NULL). SA/admin — tanlangan buyurtmalar filialining faol kuryerlari
 * (`branch_id`, staging 2026-12-24: ilgari barcha filiallarniki chiqardi — 64 ta begona kuryer, tanlansa backend 400
 * berardi). Buyurtma tanlanmagan yoki filiali noma'lum (eski savat yozuvi) — avvalgidek barchasi.
 */
/** «Kuryerni tanlang» — to'liq ro'yxat (ilgari `limit: 100`: SA/admin'da 101-kuryer qidiruvda ham yo'q edi). */
const COURIER_PARAMS = { page: 1, limit: FULL_LIST_LIMIT, status: "active" } as const;

/** `GET integrations/dispatch-carriers` ochiq rollar — `/dispatch` ga kira oladiganlarning hammasi (backend `@Roles`). */
const CARRIER_LINK_ROLES: ReadonlySet<string> = new Set(["superadmin", "admin", "manager", "registrator"]);

/**
 * «KURYERGA BIRIKTIRISH» — `/dispatch` (superadmin, admin, filialda jo'natish bor registrator, REGIONAL/HYBRID
 * menejer). Buyurtma QR kodlari USB skaner yoki kamera bilan ro'yxatga qo'shiladi (qo'shilgani darhol tanlanadi),
 * so'ng tanlanganlar bitta kuryerga biriktiriladi (`POST orders/assign-to-courier`).
 *
 * Maketlar: `registrator-dispatch-list`, `registrator-dispatch-empty`, `manager-dispatch-scan` (barcha rollar uchun
 * bitta tartib), kuryer oynasi `*-dispatch-courier-select-dialog` / `manager-dispatch-courier-dialog`.
 *
 * SAVAT QURILMADA (ega qarori D2; Trello v1eLN2tV 2-bosqich): ro'yxat — `features/dispatch-basket` (foydalanuvchi +
 * filial kaliti, 12 soatdan eskisi tashlanadi). Sahifa yangilansa yoki boshqa joyga o'tib qaytilsa ham buyurtmalar
 * va tanlov saqlanadi; `/scan/:token` dagi «Kuryerga biriktirish» ham shu savatga qo'shadi.
 *
 * KAMERA (maketlar `manager-dispatch-camera-dialog`, `registrator-dispatch-camera-scanner-dialog`): sahifada kamera
 * tugmasi yo'q (ega qarori — oqim ichidagi «Kamera» / «Kamera bilan skanerlash» o'rniga markaziy «Skaner» /
 * «Skanerlash» shu sahifaning maqsadini ochadi). Kamera skani USB bilan AYNAN bitta handler (`handleScanValue`);
 * kamera har skandan keyin yopilmaydi («Biriktirish · <filial> · savatda N ta», ro'yxatda «Bekor qilish» —
 * savatdan olish, server amali hali yo'q). «Tugatish» kamerani yopadi, kuryer sahifadagi tugma bilan tanlanadi.
 *
 * Saqlangan xatti-harakat: takror va noto'g'ri turdagi QR, parallel tekshiruvlar soni va «sekin» izohi (1,2 s),
 * filialda bitta kuryer bo'lsa — oynasiz to'g'ridan-to'g'ri biriktirish, biriktirilganlar ro'yxatdan olinadi
 * (tanlanmaganlari qoladi), so'rov tanasi o'zgarmagan.
 *
 * ESKIRGAN SAVAT (2026-12-19): savatda turgan buyurtma shu orada sotilgan / yopilgan bo'lsa, server biriktirishni rad
 * etadi va yaroqsizlarning hammasini aytadi (`orders_not_assignable`). Ular savatdan o'zi chiqariladi va sababi
 * ko'rsatiladi; qolganlari savatda va tanlovda qoladi — foydalanuvchi tugmani yana bosadi (o'zi yuborilmaydi).
 * Izoh — toast EMAS: u oynaning «Biriktirish» tugmasini yopib, kursor ostida qotib qolardi (staging, 2026-12-19).
 *
 * SKAN JIM YO'QOLMAYDI (skan auditi #31, #63): ilgari sahifa darvozasi (150 / 2600 ms) va natijadan keyingi
 * pauzalar (`blockScans` 250 / 600 ms) skanni ovozsiz, xabarsiz tashlardi — xato bergan kodni qayta skanerlash
 * ham, xatodan keyin 0,6 s ichidagi BOSHQA posilka ham. Endi sahifa darvozasi yo'q: kamera skanlari kamera
 * sessiyasida allaqachon saralangan, USB esa har skanni Enter bilan o'zi chegaralaydi; takror savat va
 * yo'ldagi tekshiruvlar bo'yicha aniqlanadi va har doim signal bilan bildiriladi. Xato bergan kodning
 * qayta skani qayta so'raydi; istisno — server hozirgina 404 bergan kod: bir daqiqa ichida o'sha natija so'rovsiz
 * (`useScanNotFoundMemory`). Qidiruv xatosi turi bo'yicha (#55): 5xx / 429 / tarmoq —
 * «topilmadi» emas, sababi bilan.
 */
const DispatchPage = () => {
  const { t, i18n } = useTranslation(["dispatch", "orders", "status"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const isPhone = useIsPhone();
  const { assignCourier } = useOrders();
  const { useGetCouriers } = useUser();
  const role = useSelector((state: RootState) => state.role.role);
  const user = useSelector((state: RootState) => state.user.user);
  const showUsersLink = useSelector(canViewUsers);
  const isBranchScopedRole = role === "manager" || role === "registrator";
  const branchFullName = isBranchScopedRole ? readBranchName(user) : null;

  const basket = useDispatchBasket(useDispatchBasketScope());
  const { items: basketItems, orders: pendingOrders, selectedIds: selectedOrderIds } = basket;
  const { add: addToBasket, remove: removeFromBasket, setSelected: setBasketSelected, has: isInBasket } = basket;
  const selectedOrders = useMemo(
    () => pendingOrders.filter((order) => selectedOrderIds.has(order.id)),
    [pendingOrders, selectedOrderIds],
  );

  /**
   * SA/admin: kuryer tanlovi — tanlangan buyurtmalar filiali (backend `assignOrdersToCourier` qoidasi: kuryer AYNAN
   * o'sha filialning COURIER a'zosi; HQ'dagi buyurtma — HQ kuryerlari). Menejer/registrator — server o'z filialiga
   * o'zi cheklaydi (`branch_id` e'tiborsiz). Aralash filial — ogohlantirish, biriktirish o'chiq (server ham 400).
   */
  const branchScope = useMemo(
    () => (isBranchScopedRole ? ({ kind: "none" } as const) : getDispatchBranchScope(selectedOrders)),
    [isBranchScopedRole, selectedOrders],
  );
  const scopeBranchId = branchScope.kind === "single" ? branchScope.branchId : undefined;
  const isMixedBranches = branchScope.kind === "mixed";
  const courierParams = useMemo(
    () => (scopeBranchId ? { ...COURIER_PARAMS, branch_id: scopeBranchId } : COURIER_PARAMS),
    [scopeBranchId],
  );
  const scopeBranchQuery = useBranchDetail(scopeBranchId, { silentError: true });
  const scopeBranchName = scopeBranchId ? scopeBranchQuery.data?.name?.trim() || null : null;
  const branchName = getBranchStem(isBranchScopedRole ? branchFullName : scopeBranchName);

  const {
    data: couriersResponse,
    isLoading: isCouriersLoading,
    isError: isCouriersError,
    refetch: refetchCouriers,
  } = useGetCouriers(courierParams, true);

  const couriers = useMemo(() => extractCouriers(couriersResponse), [couriersResponse]);
  /**
   * 2-xil tashqi yetkazuvchilar (maket `*-integrations-carrier2-assign`): bog'langan kuryer tanlansa posilka API orqali
   * avtomatik jo'natiladi — oynada belgi va izoh. Manba — `GET integrations/dispatch-carriers` (2026-12-06): superadmin,
   * admin, menejer va registrator — hammasida bir xil belgi (biriktirish mantig'i o'zgarmaydi).
   */
  const carrierLinks = useDispatchCarrierLinks(CARRIER_LINK_ROLES.has(String(role ?? ""))).data;

  const [scanNotice, setScanNotice] = useState<ScanNotice | null>(null);
  const [rejectedScans, setRejectedScans] = useState<RejectedScan[]>([]);
  const [activeLookupCount, setActiveLookupCount] = useState(0);
  const [isLookupSlow, setIsLookupSlow] = useState(false);
  const [isCourierDialogOpen, setIsCourierDialogOpen] = useState(false);
  const [courierDialogKey, setCourierDialogKey] = useState(0);
  const isLookingUpOrder = activeLookupCount > 0;

  const lookupTokensRef = useRef<Set<string>>(new Set());
  const scanNotFound = useScanNotFoundMemory();

  useEffect(() => {
    if (!isLookingUpOrder) {
      setIsLookupSlow(false);
      return;
    }
    const timeout = window.setTimeout(() => setIsLookupSlow(true), 1200);
    return () => window.clearTimeout(timeout);
  }, [isLookingUpOrder]);

  const handleRemoveOrder = useCallback((orderId: string) => removeFromBasket([orderId]), [removeFromBasket]);

  const handleToggleOrder = useCallback(
    (orderId: string, checked: boolean) => setBasketSelected([orderId], checked),
    [setBasketSelected],
  );

  const handleToggleAll = useCallback(
    (checked: boolean) => setBasketSelected(pendingOrders.map((order) => order.id), checked),
    [pendingOrders, setBasketSelected],
  );

  /** Rad etilgan kod — kamera ro'yxatida (faqat shu sessiya, savatga kirmaydi). */
  const rejectScan = useCallback((token: string, title: string, reason: string) => {
    const key = `rejected:${token.toLowerCase()}`;
    setRejectedScans((prev) =>
      [...prev.filter((item) => item.key !== key), { key, title, reason, at: Date.now() }].slice(-REJECTED_LIMIT),
    );
  }, []);

  const stats = useMemo(() => getDispatchStats(pendingOrders, selectedOrderIds), [pendingOrders, selectedOrderIds]);

  const handleScanValue = useCallback(
    async (rawValue: string, source: ScanSource) => {
      const normalizedToken = extractScannerToken(rawValue, window.location.origin) ?? rawValue.trim();
      if (!normalizedToken) return false;

      const tokenKey = normalizedToken.toLowerCase();

      const resourceType = getScanResourceType(normalizedToken);
      if (resourceType !== "order") {
        setScanNotice({ tone: "danger", text: t("scanErrors.wrongType") });
        rejectScan(
          normalizedToken,
          t(
            resourceType === "post"
              ? "camera.rejectedPost"
              : resourceType === "market-qr"
                ? "camera.rejectedMarketQr"
                : "camera.rejectedPackage",
            { code: normalizedToken },
          ),
          t("camera.rejectedWrongType"),
        );
        void playScanFeedback("error", t("camera.wrongType"), undefined, { voice: "invalid" });
        return true;
      }

      // Shu kod hali tekshirilmoqda (USB qo'shaloq o'qishi yoki tez qayta skan) — «allaqachon ro'yxatda» emas: natija
      // hali yo'q, u kelgach o'z signali bilan bildiriladi.
      if (lookupTokensRef.current.has(tokenKey)) {
        void playScanFeedback("duplicate", t("scanErrors.checking"), undefined, { voice: false });
        return true;
      }
      if (isInBasket(tokenKey)) {
        setScanNotice({ tone: "warning", text: t("scanErrors.duplicate") });
        void playScanFeedback("duplicate", t("scanErrors.duplicate"));
        return true;
      }

      lookupTokensRef.current.add(tokenKey);
      setActiveLookupCount((count) => count + 1);
      setScanNotice(null);

      try {
        const detail = await fetchScanDetail(normalizedToken, { notFound: scanNotFound, fresh: source === "manual" });
        if (detail.type !== "order") throw new Error(t("scanErrors.wrongType"));

        const nextOrder = normalizeDispatchOrder(detail.data, normalizedToken);
        if (!nextOrder) throw new Error(t("scanErrors.lookup"));

        // Rizo e2e (2026-12-11): sotilgan / bekor qilingan va boshqa mos bo'lmagan holat — savatga qo'shilmaydi,
        // sababi skan paytida aytiladi (avval server faqat «Biriktirish» bosilganda rad etardi).
        const statusRejection = getDispatchStatusRejection(t, nextOrder);
        if (statusRejection) {
          setScanNotice({ tone: "danger", text: statusRejection });
          rejectScan(normalizedToken, t("camera.rejectedOrder", { id: orderNumberFromId(nextOrder.id) }), statusRejection);
          void playScanFeedback("error", statusRejection);
          return true;
        }

        // Savatda bor (boshqa token bilan skanerlangan) — qayta qo'shilmaydi, faqat tanlanadi.
        if (addToBasket(nextOrder) === "duplicate") {
          setScanNotice({ tone: "warning", text: t("scanErrors.duplicate") });
          void playScanFeedback("duplicate", t("scanErrors.duplicate"));
        } else {
          void playScanFeedback("success", t("camera.added", { id: orderNumberFromId(nextOrder.id) }), undefined, { voice: "added" });
        }
        return true;
      } catch (error) {
        // Begona QR (#620, anKpzwxk): lokal uz/ru/en matn («Bu buyurtma sizning filialingizda emas»), backend matni
        // faqat noma'lum sabab uchun (404 va boshqa 4xx). 5xx / 504 / 429 / tarmoq — sababi bilan (#55).
        const status = getErrorStatus(error);
        const kind = getErrorKind(error);
        const transient =
          status === 429 || (status ?? 0) >= 500 || (status === undefined && (kind === "offline" || kind === "timeout"));
        const message =
          readQrScopeText(t, error)?.line ??
          (transient
            ? scanLookupFailureReason(t, error, { tooMany: t("scanErrors.tooMany") })
            : (getBackendErrorMessage(error) ?? t("scanErrors.lookup")));
        setScanNotice({ tone: "danger", text: message });
        rejectScan(normalizedToken, normalizedToken, message);
        void playScanFeedback("error", message);
        return true;
      } finally {
        lookupTokensRef.current.delete(tokenKey);
        setActiveLookupCount((count) => Math.max(0, count - 1));
      }
    },
    [addToBasket, isInBasket, rejectScan, scanNotFound, t],
  );

  useKeyboardScanner({
    enabled: true,
    captureEditableTargets: true,
    onScan: (value) => {
      void handleScanValue(value, "keyboard");
      return true;
    },
  });

  // ─── Kamera maqsadi (markaziy «Skaner» / «Skanerlash») ─────────────────────
  const cameraCount = formatNumberLocalized(pendingOrders.length, { language });
  const cameraList = useMemo<ScanTargetListItem[]>(() => {
    const rows = [
      ...basketItems.map((item) => ({
        at: item.addedAt,
        item: {
          key: `order:${item.order.id}`,
          title: [formatOrderIdRef(item.order.id), item.order.name].filter(Boolean).join(" · "),
          subtitle: [item.order.district, formatMoneyLocalized(item.order.amount, { language })].filter(Boolean).join(" · "),
          tone: item.selected ? "success" : "neutral",
          // Server amali hali yo'q — «Bekor qilish» buyurtmani savatdan oladi.
          onUndo: () => removeFromBasket([item.order.id]),
        } satisfies ScanTargetListItem,
      })),
      ...rejectedScans.map((rejected) => ({
        at: rejected.at,
        item: {
          key: rejected.key,
          title: rejected.title,
          subtitle: t("camera.rejected", { reason: rejected.reason }),
          tone: "danger",
        } satisfies ScanTargetListItem,
      })),
    ];
    // Yangisi birinchi (maket «Oxirgi skanerlar»).
    return rows.sort((a, b) => b.at - a.at).map((row) => row.item);
  }, [basketItems, language, rejectedScans, removeFromBasket, t]);

  useScanTarget({
    id: "dispatch",
    title: t("camera.title"),
    context: branchFullName
      ? t("camera.context", { branch: branchFullName, value: cameraCount })
      : t("camera.contextNoBranch", { value: cameraCount }),
    hint: t("camera.hint"),
    icon: Truck,
    note: { title: t("camera.noteTitle"), text: t("camera.noteText") },
    progress: {
      done: pendingOrders.length,
      label: t("camera.meter", { value: formatNumberLocalized(selectedOrderIds.size, { language }) }),
    },
    list: cameraList,
    listTitle: t("camera.listTitle"),
    listDescription: t("camera.contextNoBranch", { value: cameraCount }),
    onScan: (rawValue, source) => {
      void handleScanValue(rawValue, source);
    },
    // Kamerada ko'rilgan rad etish xabari «Tugatish» dan keyin sahifada qolib ketmasin.
    finish: { label: t("ui:camera.action.finish"), onFinish: () => setScanNotice(null) },
  });

  const handleComplete = async (courier: DispatchCourier) => {
    if (!courier.id || selectedOrders.length === 0 || assignCourier.isPending) return;
    const assignedOrderIds = new Set(selectedOrders.map((order) => order.id));
    const assignedCount = selectedOrders.length;

    try {
      const response = await assignCourier.mutateAsync({
        courier_id: courier.id,
        order_ids: Array.from(assignedOrderIds),
      });

      // Yozilmay qolganlari savatda (va tanlovda) qoladi — qayta bosiladi.
      const failed = readFailedOrders(response).filter(({ orderId }) => assignedOrderIds.delete(orderId));
      if (failed.length > 0) {
        notify.warning(
          assignedOrderIds.size > 0
            ? t("assign.partialTitle", { done: assignedOrderIds.size, failed: failed.length })
            : t("assign.failedTitle", { count: failed.length }),
          { description: t("assign.failedText", { orders: describeOrderIssues(t, failed) }), duration: 12_000 },
        );
      } else {
        notify.success(t("assign.successTitle"), {
          description: t("assign.success", { count: assignedCount, courier: courier.name }),
          duration: 3000,
        });
      }

      removeFromBasket(assignedOrderIds);
      setIsCourierDialogOpen(false);
      setScanNotice(null);
      setRejectedScans([]);
      lookupTokensRef.current.clear();
    } catch (error) {
      const stale = readStaleDispatchOrders(error).filter((order) => assignedOrderIds.has(order.id));
      if (stale.length > 0) {
        const remaining = assignedCount - stale.length;
        removeFromBasket(stale.map((order) => order.id));
        if (remaining === 0) setIsCourierDialogOpen(false);
        setScanNotice({
          tone: "warning",
          title: t("assign.droppedTitle", { count: stale.length }),
          text: [
            t("assign.droppedReason", { orders: describeStaleDispatchOrders(t, stale) }),
            remaining > 0 ? t("assign.droppedRemaining", { count: remaining }) : "",
          ]
            .filter(Boolean)
            .join(" "),
          dropped: true,
        });
        return;
      }
      // Javob kechikdi: biriktirish serverda tugagan bo'lishi mumkin — savat turadi, qayta bosish xavfsiz.
      if (isOutcomeUnknown(error)) {
        notify.warning(t("assign.lateTitle"), { description: t("assign.lateText"), duration: 12_000 });
        return;
      }
      // Shu kuryerga boshqa xodim ham berayapti — hech narsa yozilmadi, savat turadi.
      if (readBackendRejection(error).reason === "courier_assign_busy") {
        notify.info(t("assign.busyTitle"), { description: t("assign.busyText") });
        return;
      }
      notify.error(t("assign.errorTitle"), { description: getDispatchErrorMessage(error, t("scanErrors.lookup")) });
    }
  };

  // Menejer/registrator: filialda bitta faol kuryer — tanlash oynasi ochilmaydi, buyurtmalar darhol unga biriktiriladi.
  // SA/admin uchun oyna doim (filial buyurtmalarga qarab o'zgaradi — kimga ketayotgani ko'rinib tursin).
  const assignsWithoutDialog = isBranchScopedRole && couriers.length === 1;

  const handleAssignCourier = () => {
    if (isMixedBranches) return;
    if (assignsWithoutDialog) {
      void handleComplete(couriers[0]);
      return;
    }
    // Oldingi urinishning izohi yangi oynaga o'tmasin (undagi «qolgan N ta» eskirgan bo'lishi mumkin).
    setScanNotice((notice) => (notice?.dropped ? null : notice));
    setCourierDialogKey((key) => key + 1);
    setIsCourierDialogOpen(true);
  };

  const noCouriers = !isCouriersLoading && !isCouriersError && couriers.length === 0;
  const assignDisabled =
    selectedOrders.length === 0 ||
    isMixedBranches ||
    isLookingUpOrder ||
    isCouriersLoading ||
    isCouriersError ||
    couriers.length === 0;
  const assignLabel = t("page.assign", { count: selectedOrders.length });
  const hasOrders = pendingOrders.length > 0;
  const allSelected = hasOrders && selectedOrders.length === pendingOrders.length;
  const dialogNotice = isCourierDialogOpen && scanNotice?.dropped ? scanNotice : null;
  const visibleNotice = dialogNotice ? null : scanNotice;

  // Telefonda «Kuryerga biriktirish» pastki panelda (bitta element; jsdom/desktopda — sarlavhada).
  const assignButton = (
    <Button
      size={isPhone ? "lg" : "md"}
      compact={isPhone}
      leftIcon={Truck}
      disabled={assignDisabled}
      loading={assignCourier.isPending}
      loadingText={t("page.assigning")}
      aria-haspopup={assignsWithoutDialog || couriers.length === 0 ? undefined : "dialog"}
      aria-label={isPhone && !assignCourier.isPending ? assignLabel : undefined}
      onClick={handleAssignCourier}
      className={isPhone ? "min-w-0 flex-1" : undefined}
    >
      {isPhone ? t("page.assignShort", { count: selectedOrders.length }) : assignLabel}
    </Button>
  );

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      {isCouriersError ? (
        <DispatchAlert
          tone="danger"
          action={
            <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={() => void refetchCouriers()}>
              {t("couriers.retry")}
            </Button>
          }
        >
          {t("couriers.loadError")}
        </DispatchAlert>
      ) : null}

      <PageHeader
        title={t("page.title")}
        description={hasOrders ? t("page.subtitle", { count: pendingOrders.length }) : t("page.subtitleEmpty")}
        actions={isPhone ? undefined : assignButton}
      />

      <DispatchStats stats={stats} />

      <Card
        title={t("scanCard.title")}
        description={t("scanCard.description")}
        padding="none"
        className="overflow-hidden"
        actions={
          isPhone ? undefined : (
            <Badge tone="success" dot role="status">
              {t("scanCard.usbReady")}
            </Badge>
          )
        }
      >
        {visibleNotice || isLookingUpOrder ? (
          <div className="flex flex-col gap-3 px-5 py-4 max-md:px-4">
            {isLookingUpOrder ? (
              <DispatchAlert tone="info" busy title={t("lookup.checking", { count: activeLookupCount })}>
                {isLookupSlow ? t("lookup.slow") : null}
              </DispatchAlert>
            ) : null}
            {visibleNotice ? (
              <DispatchAlert tone={visibleNotice.tone} title={visibleNotice.title}>
                {visibleNotice.text}
              </DispatchAlert>
            ) : null}
          </div>
        ) : null}

        <div className={visibleNotice || isLookingUpOrder ? undefined : "-mt-px"}>
          <SelectionRegion
            label={t("selection.label")}
            idle={selectedOrders.length === 0}
            title={
              <>
                {t("selection.title", { count: selectedOrders.length })}
                {hasOrders ? (
                  <span className="font-medium text-text-muted">
                    {" "}
                    {t("selection.ofTotal", { count: pendingOrders.length, total: pendingOrders.length })}
                  </span>
                ) : null}
              </>
            }
            hint={t("selection.hint")}
            action={
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={ListChecks}
                  disabled={!hasOrders || allSelected}
                  onClick={() => handleToggleAll(true)}
                >
                  {t("selection.selectAll")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={selectedOrders.length === 0}
                  onClick={() => handleToggleAll(false)}
                >
                  {t("selection.clear")}
                </Button>
              </>
            }
          />
        </div>

        {hasOrders ? (
          <DispatchOrdersTable
            rows={pendingOrders}
            selectedIds={selectedOrderIds}
            onToggle={handleToggleOrder}
            onToggleAll={handleToggleAll}
            onRemove={handleRemoveOrder}
          />
        ) : (
          <EmptyState
            icon={QrCode}
            title={t("empty.title")}
            description={t("empty.description")}
            className="min-h-[260px] justify-center border-t border-border"
          />
        )}
      </Card>

      {branchScope.kind === "mixed" ? (
        <DispatchAlert tone="warning" title={t("branchScope.mixedTitle")}>
          {t("branchScope.mixedText", { count: branchScope.branchIds.length })}
        </DispatchAlert>
      ) : null}

      {noCouriers && !isMixedBranches ? (
        <DispatchAlert tone="warning" title={t("couriers.emptyTitle")}>
          {branchName || showUsersLink ? (
            <>
              {branchName ? t("couriers.emptyBranch", { branch: branchName }) : null}
              {branchName && showUsersLink ? " " : null}
              {showUsersLink ? (
                <Trans
                  t={t}
                  ns="dispatch"
                  i18nKey="couriers.emptyUsers"
                  components={{
                    usersLink: <Link to="/all-users" className="font-semibold text-action-fg underline-offset-2 hover:underline" />,
                  }}
                />
              ) : null}
            </>
          ) : null}
        </DispatchAlert>
      ) : null}

      {/* Telefon (< 768): «Biriktirish — N ta» pastki menyu ustidagi panelda (spec §3.3, Q7). Kamera — markaziy
          «Skaner» tugmasi (sahifada ikkinchi skaner tugmasi yo'q, ega qarori 2026-10-19). */}
      {isPhone ? (
        <>
          <div aria-hidden="true" className="h-[72px] shrink-0" />
          <div className="fixed inset-x-0 bottom-[var(--shell-bottomnav-h)] z-30 flex gap-2 border-t border-border bg-surface px-4 py-3">
            {assignButton}
          </div>
        </>
      ) : null}

      <CourierPickerDialog
        key={courierDialogKey}
        open={isCourierDialogOpen}
        couriers={couriers}
        externalCarriers={carrierLinks}
        count={selectedOrders.length}
        branchName={branchName}
        pending={assignCourier.isPending}
        notice={dialogNotice}
        onClose={() => setIsCourierDialogOpen(false)}
        onAssign={(courier) => void handleComplete(courier)}
      />
    </div>
  );
};

export default memo(DispatchPage);
