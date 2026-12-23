import { memo, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, useParams, useRoutes } from "react-router-dom";
import { useSelector } from "react-redux";
import ProtectedRoute from "../../features/auth/ui/ProtectedRoute";
import type { RootState } from "../config/store";
import {
  canViewCancelReasons,
  canViewOrderDetail,
  canViewOrders,
  canViewMails,
  canViewUsers,
  canViewFinancialBalance,
  canViewAiAdvisor,
  canViewNotifications,
  canSendNotifications,
  canViewBranches,
  canViewLogs,
  canViewDispatchPage,
  canViewCourierBulkPage,
  canViewBatchesPage,
  canViewReturnsPage,
  canCreateOrders,
  canReceiveExternalOrders,
  canManageCarrierAccounts,
  canUseExternalSites,
  canViewBranchPackages,
  canViewPaymentsPage,
  canManageShiftSettings,
  canHandoverCancelledToMarket,
  canCreateProducts,
  canViewProducts,
  canViewAdminDashboard,
  canViewUiKit,
  canViewMarketOperators,
  canViewInvestorCabinet,
  canViewInvestorControl,
  canViewRegionStats,
  canViewMyEarnings,
  canManageDeliveryTariffs,
  canViewWarehouses,
  canViewReplacementReturns,
  canViewExtraCosts,
  canViewCourierHoldPage,
} from "./access";
import { useResetInputsOnPathChange } from "../../shared/lib/useResetInputsOnPathChange";
import { useNavigationHistoryTracker } from "../../shared/lib/navigationHistory";
import { RUNTIME_ERROR_PATH } from "../../shared/lib/runtimeError";
import ErrorBoundary from "../../shared/ui/ErrorBoundary";
// MO-3: market operatori qobiqda faqat yaratadi — qaysi bola yo'l ochiq (sof funksiya, testlanadi).
import {
  MARKET_OPERATOR_CREATE_PATH,
  resolveMarketOperatorNewOrdersAccess,
} from "../../pages/new_orders/model/newOrdersShell";
// Ops tab kalitlari — sof ma'lumot (JSX'siz), eski yo'llarni hub tabiga yo'naltirish uchun.
import { FINANCE_OPERATORS_MOVED_TO, opsTabPath, SHIFT_SETTINGS_TAB } from "../../pages/ops/tabs";
// ✅ Login page: `lazy` + to'g'ridan-to'g'ri `/login` da oldindan yuklash.
import Login from "./loginPage";
import { lazy } from "../../shared/lib/lazy";

// ✅ Auth component (Protected route):
const Auth = lazy(() => import("../../features/auth/page"));
const Orders = lazy(() => import("../../pages/orders"));
const OrderCreate = lazy(() => import("../../pages/orders/create"));
const Profile = lazy(() => import("../../pages/profile/ui/ProfilePage"));
const SettingsPage = lazy(() => import("../../pages/settings/ui/SettingsPage"));
const MarketOperatorsPage = lazy(() => import("../../pages/market-operators"));
const CourierBulkPage = lazy(() => import("../../pages/courier-bulk"));
const OpsPage = lazy(() => import("../../pages/ops"));
const UiKitPage = lazy(() => import("../../pages/ui-kit"));
const ActivityLogsPage = lazy(() => import("../../pages/activity-logs"));

// Telegram skan Mini App (MWYaqprw) — kirishsiz: Telegram `initData` orqali o'z qisqa tokeni bilan ishlaydi.
const TgScanPage = lazy(() => import("../../pages/tg-scan"));

const DashboardLayout = lazy(
  () => import("../../widgets/layout/dashboardLayout"),
);
const ScanLayout = lazy(() => import("../../widgets/layout/scanLayout"));
const DashboardPage = lazy(() => import("../../pages/dashboard/DashboardPage"));
const MarketDashboardPage = lazy(
  () => import("../../pages/dashboard/MarketDashboardPage"),
);
// IN-1: investor kabineti — alohida lazy chunk (dashboard bundle chegarasi 450 KB).
const InvestorDashboardPage = lazy(() => import("../../pages/investor/InvestorDashboardPage"));
/** MO-2: market operatorining «Daromadim» sahifasi (o'z stavkasi). */
const MyEarningsPage = lazy(() => import("../../pages/my-earnings"));
// IN-2: investor ro'yxatlari — «Investitsiyalar» va «Foyda tarixi» (o'z chunk'lari).
const InvestmentsPage = lazy(() => import("../../pages/investor/InvestmentsPage"));
// vpKijXce: superadmin nazorati — investor kabineti faqat o'qish uchun.
const InvestorControlPage = lazy(() => import("../../pages/investor/InvestorControlPage"));
const ProfitsPage = lazy(() => import("../../pages/investor/ProfitsPage"));
const BranchDashboardPage = lazy(() => import("../../pages/branch-dashboard"));
const DispatchPage = lazy(() => import("../../pages/dispatch"));
const BatchesPage = lazy(() => import("../../pages/batches"));
const BatchDetailPage = lazy(() => import("../../pages/batches/detail"));
const ReturnsPage = lazy(() => import("../../pages/returns"));
// lQjt6sKP: «Almashtirish qaytarmalari» — almashtirishga tanlangan eski buyurtmalar (BeePost `replacement-returns`).
const ReplacementReturnsPage = lazy(() => import("../../pages/replacement-returns"));
// GykuOz8f: «Qo'shimcha xarajatli buyurtmalar» — kuryer, menejer, market, operator (admin/superadmin — yo'q).
const ExtraCostsPage = lazy(() => import("../../pages/extra-costs"));
const CourierHoldPage = lazy(() => import("../../pages/courier-hold/CourierHoldEntry"));
const UserListPage = lazy(() => import("../../pages/users/list/UserListPage"));
const CreateUserPage = lazy(
  () => import("../../pages/users/create/CreateUserPage"),
);
const UserDetailPage = lazy(
  () => import("../../pages/users/detail/UserDetailPage"),
);

const ProductTable = lazy(() => import("../../pages/products/list"));
const ProductCreate = lazy(() => import("../../pages/products/create"));

const NewOrders = lazy(() => import("../../pages/new_orders"));
const NewOrdersMarkets = lazy(() => import("../../pages/new_orders/markets"));
const NewOrdersCancelled = lazy(() => import("../../pages/new_orders/cancelled"));
const NewOrdersCancelledDetail = lazy(() => import("../../pages/new_orders/cancelled/detail"));
const NewOrdersCancelledHandover = lazy(() => import("../../pages/new_orders/cancelled/handover"));
const NewOrdersBranches = lazy(() => import("../../pages/new_orders/branches"));
const NewOrdersBranchBatches = lazy(() => import("../../pages/new_orders/branches/batches"));
const NewOrdersBranchBatchDetail = lazy(() => import("../../pages/new_orders/branches/batchDetail"));
const NewOrderDetail = lazy(
  () => import("../../pages/new_orders/components/new_orderDetail"),
);
const NewOrderUpdate = lazy(
  () => import("../../pages/new_orders/components/new_orderUpdate"),
);

const Mails = lazy(() => import("../../pages/mails"));
const MailDetail = lazy(() => import("../../pages/mails/detail"));

const Payments = lazy(() => import("../../pages/payments"));
// kiZgTybn — smena hisoboti (kartalar, AI holati) va smena sozlamalari (faqat superadmin).
const ShiftReportPage = lazy(() => import("../../pages/payments/shiftReport"));
const MainCashbox = lazy(
  () => import("../../pages/payments/components/mainCashbox"),
);
const CashDetail = lazy(
  () => import("../../pages/payments/components/cashDetail"),
);
const MyCashboxPage = lazy(
  () => import("../../pages/payments/components/MyCashboxPage"),
);
const ScanPage = lazy(() => import("../../pages/scan"));
const IncomingOrdersPage = lazy(
  () => import("../../pages/incoming-orders"),
);
const IncomingSourcePicker = lazy(
  () => import("../../pages/incoming-orders/SourcePicker"),
);
const ExternalSitesPage = lazy(() => import("../../pages/new_orders/sites"));
const SiteScanPage = lazy(() => import("../../pages/new_orders/sites/scan"));
const IntegrationsPage = lazy(() => import("../../pages/integrations"));
const ConnectionsPage = lazy(
  () => import("../../pages/integrations/ConnectionsPage"),
);
const ConnectionPage = lazy(() => import("../../pages/integrations/ConnectionPage"));
const IntegrationsCatalogPage = lazy(
  () => import("../../pages/integrations/CatalogPage"),
);
const ConnectWizardPage = lazy(
  () => import("../../pages/integrations/wizard/ConnectWizard"),
);
// «Saytlar» (ega 2026-12-03): sayt ulash formasi, sayt sahifasi va status monitori.
const SiteCreatePage = lazy(() => import("../../pages/integrations/sites/SiteCreatePage"));
const SitePage = lazy(() => import("../../pages/integrations/sites/SitePage"));
const SitesMonitorPage = lazy(() => import("../../pages/integrations/sites/SitesMonitorPage"));
const CarrierPage = lazy(() => import("../../pages/integrations/carrier/CarrierPage"));
const Carrier2NewPage = lazy(() => import("../../pages/integrations/carrier2/Carrier2NewPage"));
const CrmWizardPage = lazy(() => import("../../pages/integrations/crm/CrmWizardPage"));
const CrmDetailPage = lazy(() => import("../../pages/integrations/crm/CrmDetailPage"));
const ScanDetailPage = lazy(() => import("../../pages/scan/detail"));

const CancelReasonsPage = lazy(() => import("../../pages/orders/cancel-reasons"));
const FinancialBalance = lazy(() => import("../../pages/financial-balance"));
// F7PWp6cK / T2: AI moliyaviy yordamchi — hozircha faqat suhbat (superadmin).
const AiAssistantPage = lazy(() => import("../../pages/ai-assistant"));

const Region = lazy(() => import("../../pages/region/index"));
const RegionDistrictsPage = lazy(() => import("../../pages/region/pages/districts"));
const RegionSatoManagementPage = lazy(() => import("../../pages/region/pages/sato-management"));
const RegionLogistAssignmentPage = lazy(() => import("../../pages/region/pages/logist-assignment"));
// 47WFHzlx: «Yetkazish tariflari» (superadmin, admin) — «Hududlar» sarlavhasidan havola.
const DeliveryTariffsPage = lazy(() => import("../../pages/delivery-tariffs"));
// yXC91RRx: «Ombor» — ro'yxat (superadmin, admin; menejer — o'z omboriga) va tafsilot.
const WarehousesPage = lazy(() => import("../../pages/warehouses"));
const WarehouseDetailPage = lazy(() => import("../../pages/warehouses/detail"));
const NotificationsPage = lazy(() => import("../../pages/notifications"));
const NotificationSendPage = lazy(() => import("../../pages/notification-send"));
// NS-2: «Yuborilganlar» — qo'lda yuborilgan xabarlar tarixi (menyusiz, «Xabar yuborish» sarlavhasidan).
const NotificationSentPage = lazy(() => import("../../pages/notification-sent"));
const SmsPage = lazy(() => import("../../pages/notifications/ui/SmsPage"));
const NotificationInboxPage = lazy(
  () => import("../../pages/notifications/ui/NotificationInboxPage"),
);
const BranchesPage = lazy(() => import("../../pages/branches"));
const BranchDetailPage = lazy(() => import("../../pages/branches/ui/BranchDetailPage"));
const ForbiddenPage = lazy(() => import("../../shared/ui/Forbidden"));
const NotFound = lazy(() => import("../../shared/ui/NotFound"));
const ServerErrorPage = lazy(() => import("../../shared/ui/ServerError"));
const ErrorBoundaryPage = lazy(() => import("../../shared/ui/ErrorBoundaryPage"));

/**
 * XATO SAHIFALARI (403 · 404 · 500 · ilova xatosi) — taxta `tizim-errors` 01: «Xato sahifasi menyu ichida
 * ochiladi — foydalanuvchi boshqa bo'limga bemalol o'tadi».
 *
 *  - Kirgan foydalanuvchi — shell ICHIDA: `DashboardLayout` ning bolalari (`403`, `404`, `500`, `runtime-error`,
 *    noma'lum yo'l `*`). Yon menyu va yuqori panel joyida qoladi, `ProtectedRoute` → `/403` shell'ni qayta qurmaydi.
 *  - Kirmagan foydalanuvchi — shell'siz, butun ekran (`standalone`): `AppRouter` uni route'lardan oldin shu
 *    jadvaldan chizadi (aks holda `Auth` kirish sahifasiga otib yuborardi).
 *  - Shell yiqilsa (yoki xato sahifasining o'zi) — `AppRouter` dagi `ErrorBoundary` zaxirasi: shu jadvaldagi
 *    shell'siz nusxa (bo'sh ekran emas).
 */
const STANDALONE_ERROR_PAGES = new Map<string, ReactNode>([
  ["/403", <ForbiddenPage standalone />],
  ["/404", <NotFound standalone />],
  ["/500", <ServerErrorPage standalone />],
  [RUNTIME_ERROR_PATH, <ErrorBoundaryPage standalone />],
]);

/** Yo'l → shell'siz xato sahifasi. Route'lardagidek katta-kichik harf va oxiridagi `/` farq qilmaydi. */
const standaloneErrorPageFor = (pathname: string) =>
  STANDALONE_ERROR_PAGES.get(pathname.replace(/\/+$/, "").toLowerCase());

/**
 * Marshrut guardlari.
 *
 * ⚠️ Ular endi SIDEBAR'dan hosil bo'lmaydi. Avvalgi `canViewSidebarPath` naqshi
 * menyuni ruxsat manbaiga aylantirgan edi — bandni ko'chirish yoki guruhlash
 * sahifani jimgina yopib qo'yardi. Aniq shartlar `app/lib/access.ts` da.
 */
const isPaymentsManager = canViewPaymentsPage;

const hasSelfCashboxAccess = (state: RootState) => {
  const role = state.role.role;
  return role === "courier" || role === "market" || role === "manager";
};

const canViewBranchDashboard = (state: RootState) =>
  state.role.role === "manager";

// Registrator qoidasi (filial turi aniq bo'lsa, HQ ham) `access.ts` da —
// menyu bilan bitta manba (`registratorCanDispatch`).
const canViewDispatch = canViewDispatchPage;

const canViewBatches = canViewBatchesPage;
const canViewReturns = canViewReturnsPage;

// «Faoliyat jurnali» (`/activity-logs`) — admin va superadmin (maket `admin-activity-logs-list`). Ops vositalari
// (`/ops`, `*-ops`) bu guard'da EMAS — ular `canViewOpsPages` (faqat superadmin), eski `/logs`
// yo'naltirishi — `canViewLogs` (faqat superadmin). Backend yozish yo'llarini o'zi 403 qiladi; bu faqat UI darvozasi
// (Audit I17, F2NzXpMv).
const canViewOps = (state: RootState) => {
  const role = state.role.role;
  return role === "admin" || role === "superadmin";
};

const canManageUsers = canViewUsers;
const canCreateOrdersByRoleAndBranchType = canCreateOrders;
const canManageExternalIntegrations = canReceiveExternalOrders;

// Ops vositalari — `/ops` (hub) va to'g'ridan-to'g'ri `*-ops`: FAQAT superadmin (maketlar
// `superadmin-ops-*`; admin menyusida «Ops vositalari» yo'q). Ichki dev/texnik shakllar — URL orqali ham yopiq.
const canViewOpsPages = (state: RootState) => state.role.role === "superadmin";
const canViewCourierBulk = canViewCourierBulkPage;


/** LG-1: logist bosh sahifasi (`DashboardEntry` → logist tarmog'i). */
const LogistDashboardPage = lazy(() => import("../../pages/dashboard/LogistDashboardPage"));

/**
 * Bosh sahifa (`/`) — rolga qarab. Admin `DashboardPage` faqat `canViewAdminDashboard` rollarida: o'z bosh sahifasi
 * yo'q har rol (menyusiz eski rollar) 403 ko'radi — `ForbiddenPage` shell ichida, yangi UI yo'q (taxta `tizim-errors`).
 * Yangi rollar — o'z tarmog'ida (LG-1 logist, MO-2 market operatori, IN-1 investor).
 */
const DashboardEntry = () => {
  const role = useSelector((state: RootState) => state.role.role);
  const canViewAdmin = useSelector(canViewAdminDashboard);

  if (role === "manager") {
    return <Navigate replace to="/branch-dashboard" />;
  }

  if (role === "market") {
    return <MarketDashboardPage />;
  }

  // Yangi rollarning o'z bosh sahifasi kelguncha — 403 (admin bosh sahifasi kompaniya tushumini ko'rsatadi).
  // Har rol o'z tarmog'ida: LG-1 / MO-2 / IN-1 faqat o'z qatorini almashtiradi.
  // LG-1: logist — o'z viloyatlari, pulsiz (ega LG-S1).
  if (role === "logist") {
    return <LogistDashboardPage />;
  }

  // MO-2: market operatori — market bosh sahifasi operator rejimida (xarajat tasdiqlarisiz, o'z marketi doirasida).
  if (role === "market_operator") {
    return <MarketDashboardPage variant="operator" />;
  }

  // IN-1: investor kabineti (`canViewInvestorCabinet`) — KPI, oylik foyda, investitsiyalar va foyda tarixi.
  if (role === "investor") {
    return (
      <ProtectedRoute canActivate={canViewInvestorCabinet}>
        <InvestorDashboardPage />
      </ProtectedRoute>
    );
  }

  if (canViewAdmin) {
    return <DashboardPage />;
  }

  return <ForbiddenPage />;
};

/**
 * `/investor` (vpKijXce): investor — o'z kabineti `/`; superadmin — «Foydalanuvchilar → Investorlar» (Ops «Investorlar»
 * tabi LIuf0DcD da olib tashlandi, ega 2026-11-18); boshqa rol — 403.
 */
const InvestorEntryRedirect = () => {
  const role = useSelector((state: RootState) => state.role.role);
  if (role === "investor") return <Navigate replace to="/" />;
  return (
    <ProtectedRoute canActivate={canViewInvestorControl}>
      <Navigate replace to="/all-users?role=investor" />
    </ProtectedRoute>
  );
};

/**
 * Buyurtma yaratish "Qabul va yaratish" sahifasiga ko'chdi. Eski `/orders/add`
 * havolasi (xatcho'p, eski tugma) va Telegram botining eski «Kabinetda yaratish»
 * havolasi `/orders/create` (PIJN1lGp gacha yuborilgan xabarlar) yangi joyga o'tadi —
 * tanlangan market (`location.state.selectedMarket`) yo'qolmaydi.
 */
export const LegacyOrderCreateRedirect = () => {
  const location = useLocation();

  return <Navigate replace to="/new-orders/create" state={location.state} />;
};

/**
 * Bildirishnoma havolasi `/orders/:id` (backend `link`; toast «Ochish», qo'ng'iroqcha, Inbox, push) — buyurtma
 * tafsiloti `/orders/edit/:id` da. Yo'naltirishsiz «Ochish» 404 berardi (uRkw6lk0).
 */
const LegacyOrderDetailRedirect = () => {
  const { orderId } = useParams();

  return <Navigate replace to={`/orders/edit/${orderId ?? ""}`} />;
};

const LegacyBranchBatchRedirect = () => {
  const { branchId, batchId } = useParams();

  return (
    <Navigate
      replace
      to={`/new-orders/branches/${branchId ?? ""}/batches/${batchId ?? ""}`}
    />
  );
};

/**
 * Eski integratsiya detal havolasi — `id` saqlanib sayt sahifasiga o'tadi (eski «Tashqi manbalar» sahifasi
 * 2026-12-03 da «Saytlar» bilan almashtirildi). Oddiy `Navigate` yaramaydi, chunki `:id` ni URL'dan olish kerak.
 */
const LegacyIntegrationDetailRedirect = () => {
  const { id } = useParams();

  return <Navigate replace to={`/integrations/sites/${id ?? ""}`} />;
};

/** Eski `/integrations/sources/:id` («Tashqi manbalar» tafsiloti) → sayt sahifasi. */
const LegacySourceRedirect = () => {
  const { id } = useParams();

  return <Navigate replace to={`/integrations/sites/${id ?? ""}`} />;
};

/**
 * gWI4gYkw: smena hisoboti bildirishnomasi (`finance.shift_closed` / `finance.shift_auto_closed`) superadminga
 * `link: /payments/shift-report/:id` bilan keladi (toast «Ochish», qo'ng'iroqcha, Inbox, push) — hisobot sahifasi
 * `/payments/shifts/:id` da. Ruxsatni nishon route tekshiradi.
 */
const LegacyShiftReportRedirect = () => {
  const { id } = useParams();

  return <Navigate replace to={`/payments/shifts/${id ?? ""}`} />;
};

const NewOrdersCancelledDetailEntry = () => {
  const { marketId } = useParams();
  const role = useSelector((state: RootState) => state.role.role);
  const roleId = useSelector((state: RootState) => state.role.id);
  const profileId = useSelector((state: RootState) => state.user.user?.id);
  // fix3 CODE-16 / C4: superadmin/admin va HQ registratori topshiradi.
  const canHandover = useSelector(canHandoverCancelledToMarket);
  const ownMarketId = roleId ?? profileId;
  const isOwnMarket =
    role === "market" &&
    Boolean(ownMarketId) &&
    String(ownMarketId) === String(marketId);

  if (!canHandover && !isOwnMarket) {
    return <Navigate replace to="/403" />;
  }

  return <NewOrdersCancelledDetail />;
};

/**
 * MO-3: «Qabul va yaratish» qobig'i market operatorida — faqat `/new-orders/create` («AI bilan» yaratish).
 * `/new-orders` (menyu bandi) → yaratishga, qolgan bolalar (market ro'yxati, bekorlar, qabul, paketlar,
 * foydalanuvchi tafsiloti) → 403: ularning backend yo'llari operatorga yopiq. Boshqa rollar — o'zgarishsiz.
 */
const NewOrdersRoleGate = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  const role = useSelector((state: RootState) => state.role.role);
  if (role !== "market_operator") return <>{children}</>;

  const access = resolveMarketOperatorNewOrdersAccess(pathname);
  if (access === "redirect") return <Navigate replace to={MARKET_OPERATOR_CREATE_PATH} />;
  if (access === "forbidden") return <Navigate replace to="/403" />;
  return <>{children}</>;
};

const NewOrdersMarketAccessEntry = ({ children }: { children: ReactNode }) => {
  const { marketId } = useParams();
  const role = useSelector((state: RootState) => state.role.role);
  const roleId = useSelector((state: RootState) => state.role.id);
  const profileId = useSelector((state: RootState) => state.user.user?.id);
  const ownMarketId = roleId ?? profileId;
  const isOwnMarket =
    role === "market" &&
    Boolean(ownMarketId) &&
    String(ownMarketId) === String(marketId);

  if (role === "market" && !isOwnMarket) {
    return <Navigate replace to="/403" />;
  }

  return <>{children}</>;
};

const AppRouter = () => {
  useResetInputsOnPathChange();
  useNavigationHistoryTracker();
  const { pathname } = useLocation();
  const isSignedIn = useSelector((state: RootState) => state.user.isAuthenticated);
  const standaloneErrorPage = standaloneErrorPageFor(pathname);
  // `/payments` ↔ `/cash-box`: har biri faqat ikkinchisiga KIRA OLADIGAN rolni o'sha yerga yuboradi, qolgani — 403.
  // Avval ikkala guard bir-biriga qaytarardi: ikkalasiga ham ruxsati yo'q rol (registrator, logist, market operatori,
  // investor) qo'lda yozilgan manzilda ikki sahifa orasida cheksiz aylanardi.
  const canOpenCashbox = useSelector(hasSelfCashboxAccess);
  const canOpenPayments = useSelector(isPaymentsManager);

  const routes = useRoutes([
    { path: "/login", element: <Login /> },
    { path: "/tg/scan", element: <TgScanPage /> },
    {
      path: "/",
      element: <Auth />,
      children: [
        {
          path: "/",
          element: <ScanLayout />,
          children: [
            {
              path: "scan",
              element: <ScanPage />,
            },
            {
              path: "scan/:token",
              element: <ScanDetailPage />,
            },
          ],
        },
        {
          path: "/",
          element: <DashboardLayout />,
          children: [
            { index: true, element: <DashboardEntry /> },
            {
              /**
               * INTEGRATSIYALAR UYI — barcha tashqi ulanishlar bir joyda.
               *
               * Ilgari integratsiya IKKI joyda boshqarilardi va ikkalasi ham
               * "Integratsiyalar" deb nomlanardi: `/partners` (bizga
               * ulanadiganlar) va `/new-orders/integrations` (biz
               * ulanadiganlar). Ikkinchisi kunlik buyurtma ekranining ICHIDA
               * turardi — ya'ni integratsiya qo'shish/o'chirish buyurtma
               * sahifasida edi.
               *
               * Ruxsat har bir TAB marshrutida tekshiriladi, uyda emas: bir
               * tabga ruxsati yo'q foydalanuvchi boshqasini ko'rishi kerak.
               */
              path: "integrations",
              element: <IntegrationsPage />,
              children: [
                {
                  /**
                   * YANGI YAGONA YUZA — ulanish tanlagichi + panel.
                   *
                   * Ilgari bu yer ikki tabga bo'lingan edi ("Hamkorlar (API)"
                   * va "Tashqi tizimlar") va har birida o'z formasi bor edi.
                   * Foydalanuvchi uchun ikkisi bitta ish, shuning uchun
                   * birlashtirildi.
                   */
                  /**
                   * MANZARA — bo'limning kirish nuqtasi. "Hammasi qalay?"
                   * degan savolga javob beradi: jami raqamlar + jadval.
                   *
                   * Ilgari bo'lim to'g'ridan-to'g'ri bitta ulanish paneliga
                   * olib borardi va umumiy manzara YO'Q edi — operator har
                   * bir ulanishni navbatma-navbat ochib tekshirardi.
                   */
                  index: true,
                  // «Umumiy» — sukut tab (ega tasdiqlagan qayta dizayn, 2026-12-03: bo'limning kirish sahifasi).
                  element: <Navigate replace to="/integrations/connections" />,
                },
                {
                  /** KONSOL — ulanishlar ro'yxati; qator bosilsa ulanishning o'z sahifasi ochiladi. */
                  path: "connections",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <ConnectionsPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  /** BITTA ULANISH — o'z sahifasi (`integration-3`, `partner-7`; ega qarori 2026-11-25). */
                  path: "connections/:connectionId",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <ConnectionPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  /**
                   * KATALOG — "qanday tizim ulaymiz?".
                   *
                   * Ilgari "Yangi ulanish" bitta forma ochardi va operator
                   * o'zi hal qilishi kerak edi: bu hamkormi yoki tashqi
                   * tizimmi, kalit bizdanmi yoki ulardanmi. Bu TEXNIK savol
                   * va ulanish noto'g'ri jadvalga tushardi.
                   */
                  path: "new",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <IntegrationsCatalogPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  /**
                   * ULASH USTASI — Nomi → Kalitlar → Sinash → Tayyor.
                   *
                   * `:typeKey` registr kaliti (`CONNECTION_TYPES`). Noto'g'ri
                   * kalit bo'lsa usta katalogga qaytaradi — 404 emas, chunki
                   * havola eskirgan bo'lishi mumkin.
                   */
                  path: "new/:typeKey",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <ConnectWizardPage />
                    </ProtectedRoute>
                  ),
                },
                /**
                 * «SAYTLAR» — QR bo'yicha buyurtma olinadigan tashqi saytlar (ega 2026-12-03). Ro'yxat — konsolning
                 * birinchi tabi (`?scope=site`); ulash formasi, sayt sahifasi (Umumiy · Status yuborish · Sozlamalar)
                 * va barcha saytlar bo'yicha status monitori — alohida yo'llarda. `new` va `monitor` statik segment —
                 * `:siteId` dan ustun.
                 */
                /**
                 * 1-XIL TASHQI YETKAZUVCHI (Carrier API akkaunti) — o'z sahifasi: Umumiy · Status lug'ati · So'rovlar ·
                 * Sozlamalar (`?t=`). Faqat superadmin va admin (`admin/carriers`). Ro'yxat — «Tashqi yetkazuvchilar» tabi;
                 * eski `?scope=carrier&c=carrier:9` havolasi shu sahifaga yo'naltiriladi.
                 */
                { path: "carriers", element: <Navigate replace to="/integrations/connections?scope=carrier" /> },
                {
                  /**
                   * 2-XIL TASHQI YETKAZUVCHI (biz ularga jo'natamiz) — shablonli yaratish formasi (LDG / Elchi standarti;
                   * «Boshqa API» — eski usta). Statik `new` — `:carrierId` dan ustun. Sahifasi — ulanish sahifasi
                   * (`/integrations/connections/integration-N`, shablonli ulanishda o'z ko'rinishi).
                   */
                  path: "carriers/new",
                  element: (
                    <ProtectedRoute canActivate={canManageCarrierAccounts}>
                      <Carrier2NewPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "carriers/:carrierId",
                  element: (
                    <ProtectedRoute canActivate={canManageCarrierAccounts}>
                      <CarrierPage />
                    </ProtectedRoute>
                  ),
                },
                /**
                 * CRM ULAGICHI (amoCRM / Kommo, Bitrix24; faqat superadmin va admin — backend `crm-gateway`): 4 qadamli
                 * usta — yangi (`new?provider=`) va davom ettirish / sozlamalar (`:crmId/setup?step=`), CRM sahifasi
                 * (`:crmId`). Ro'yxat — «CRM» tabi.
                 */
                { path: "crm", element: <Navigate replace to="/integrations/connections?scope=crm" /> },
                {
                  path: "crm/new",
                  element: (
                    <ProtectedRoute canActivate={canManageCarrierAccounts}>
                      <CrmWizardPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "crm/:crmId/setup",
                  element: (
                    <ProtectedRoute canActivate={canManageCarrierAccounts}>
                      <CrmWizardPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "crm/:crmId",
                  element: (
                    <ProtectedRoute canActivate={canManageCarrierAccounts}>
                      <CrmDetailPage />
                    </ProtectedRoute>
                  ),
                },
                { path: "sites", element: <Navigate replace to="/integrations/connections?scope=site" /> },
                {
                  path: "sites/new",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <SiteCreatePage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "sites/monitor",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <SitesMonitorPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "sites/:siteId",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <SitePage />
                    </ProtectedRoute>
                  ),
                },
                /**
                 * ESKI «Tashqi manbalar» sahifalari (2026-12-03 gacha zaxira) «Saytlar» bilan almashtirildi —
                 * xatcho'p va Telegram havolalari buzilmasin: ro'yxat → «Saytlar» tabi, yaratish → sayt ulash
                 * formasi, tafsilot → sayt sahifasi (id saqlanadi).
                 */
                { path: "sources", element: <Navigate replace to="/integrations/connections?scope=site" /> },
                { path: "sources/create", element: <Navigate replace to="/integrations/sites/new" /> },
                { path: "sources/:id", element: <LegacySourceRedirect /> },
                {
                  /**
                   * KO'CHIRILDI -> `/new-orders/incoming`.
                   *
                   * Kiruvchi posilkalarni skanerlab qabul qilish — KUNLIK
                   * OPERATSIYA, sozlama emas. Integratsiyalar sahifasi faqat
                   * ulanishlarni sozlash uchun qolishi kerak.
                   *
                   * Marshrut redirect bo'lib saqlanadi: xatcho'p va tashqi
                   * havolalar buzilmasin.
                   */
                  path: "incoming",
                  element: <Navigate replace to="/new-orders/incoming" />,
                },
              ],
            },
            {
              path: "branch-dashboard",
              element: (
                <ProtectedRoute canActivate={canViewBranchDashboard}>
                  <BranchDashboardPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "dispatch",
              element: (
                <ProtectedRoute canActivate={canViewDispatch}>
                  <DispatchPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "batches",
              children: [
                {
                  index: true,
                  element: (
                    <ProtectedRoute canActivate={canViewBatches}>
                      <BatchesPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: ":id",
                  element: (
                    <ProtectedRoute canActivate={canViewBatches}>
                      <BatchDetailPage />
                    </ProtectedRoute>
                  ),
                },
              ],
            },
            {
              path: "returns",
              element: (
                <ProtectedRoute canActivate={canViewReturns}>
                  <ReturnsPage />
                </ProtectedRoute>
              ),
            },
            {
              // lQjt6sKP: almashtirish qaytarmalari — superadmin, admin (menyuda), market (o'zinikilar, menyusiz — /orders
              // sarlavhasidagi «Almashtirishlar» havolasi orqali).
              path: "replacement-returns",
              element: (
                <ProtectedRoute canActivate={canViewReplacementReturns}>
                  <ReplacementReturnsPage />
                </ProtectedRoute>
              ),
            },
            {
              // GykuOz8f: qo'shimcha xarajatli buyurtmalar — kuryer, menejer, market (menyuda), market operatori (faqat
              // ko'rish; telefonda «Menyu» yo'q — /orders sarlavhasidagi havola orqali). Admin va superadmin — 403.
              path: "extra-costs",
              element: (
                <ProtectedRoute canActivate={canViewExtraCosts}>
                  <ExtraCostsPage />
                </ProtectedRoute>
              ),
            },
            {
              // onXzDc5n: kuryerdagi buyurtmalar — kuryerda o'z sahifasi (o'z «Buyurtmalar» sarlavhasidagi havola).
              // Ega 2026-12-23: superadmin, admin, menejer, market — /orders «Limitdan oshganlar» rejimiga yo'naltiriladi
              // (`CourierHoldEntry`, eski havolalar ishlayveradi). Boshqasi — 403.
              path: "courier-hold",
              element: (
                <ProtectedRoute canActivate={canViewCourierHoldPage}>
                  <CourierHoldPage />
                </ProtectedRoute>
              ),
            },
            { path: "profile", element: <Profile /> },
            { path: "settings", element: <SettingsPage /> },
            {
              /**
               * Ops vositalari markazi — ichki xizmat ekranlari bitta uyda, menyudan ochiladigan kirish nuqtasi.
               * «Ikki eshik» yopildi (F2NzXpMv, bhitm9do): `/system-ops` — shu hubning tabiga, `/branch-ops` —
               * `/batches` ga, `/integrations-ops` — `/integrations` ga yo'naltiradi (guard o'sha). `/logistics-ops` —
               * «Pochta → Qaytarish» ga (u5HTJtqK: Ops nusxasi olib tashlandi). LIuf0DcD (ega 2026-11-16, 2026-11-18):
               * «Kirish diagnostikasi», «Xodimlar», «Investorlar» va «Yetkazish narxi» tablari olib tashlandi — `/logs`
               * → `/activity-logs`, `/identity-ops` → `/all-users`, `/investors-ops` → `/all-users?role=investor`
               * (guard o'sha; `?tab=` — `MOVED_OPS_TABS`).
               */
              path: "ops",
              element: (
                <ProtectedRoute canActivate={canViewOpsPages}>
                  <OpsPage />
                </ProtectedRoute>
              ),
            },
            {
              /**
               * Dizayn v2 komponentlar to'plami — primitivlar namunasi (kunduzgi +
               * tungi yonma-yon). Faqat superadmin, menyuda yo'q.
               * `?section=<id>` — bitta bo'lim, `?theme-pair=0` — faqat joriy mavzu.
               */
              path: "ops/ui-kit",
              element: (
                <ProtectedRoute canActivate={canViewUiKit}>
                  <UiKitPage />
                </ProtectedRoute>
              ),
            },
            {
              /**
               * F2qp6FtE (ega qarori 2026-11-16): «Moliya operatorlari» olib tashlandi — market o'z operatoriga O'ZI
               * to'laydi («Operatorlar → To'lovlar»), Elchi kassasiga ta'sir qilmaydi. Eski havola superadminni
               * «Foydalanuvchilar → Market operatorlari» ga olib boradi (guard o'sha).
               */
              path: "finance-operators",
              element: (
                <ProtectedRoute canActivate={canViewOpsPages}>
                  <Navigate replace to={FINANCE_OPERATORS_MOVED_TO} />
                </ProtectedRoute>
              ),
            },
            {
              path: "integrations-ops",
              element: (
                <ProtectedRoute canActivate={canViewOpsPages}>
                  <Navigate replace to="/integrations" />
                </ProtectedRoute>
              ),
            },
            {
              // LIuf0DcD (ega 2026-11-18): Ops «Investorlar» olib tashlandi — ro'yxat «Foydalanuvchilar → Investorlar»
              // da, yaratish «Foydalanuvchi qo'shish» → «Investor» (login bilan). Guard o'sha (faqat superadmin ochardi).
              path: "investors-ops",
              element: (
                <ProtectedRoute canActivate={canViewOpsPages}>
                  <Navigate replace to="/all-users?role=investor" />
                </ProtectedRoute>
              ),
            },
            {
              // u5HTJtqK: qaytarish so'rovlari — «Pochta → Qaytarish» da (tasdiq oynasi bilan); eski havola buzilmaydi,
              // guard o'sha (faqat superadmin ochardi).
              path: "logistics-ops",
              element: (
                <ProtectedRoute canActivate={canViewOpsPages}>
                  <Navigate replace to="/mails/return" />
                </ProtectedRoute>
              ),
            },
            {
              path: "branch-ops",
              element: (
                <ProtectedRoute canActivate={canViewOpsPages}>
                  <Navigate replace to="/batches" />
                </ProtectedRoute>
              ),
            },
            {
              // LIuf0DcD (ega 2026-11-16): Ops «Xodimlar» (faqat o'qish ro'yxatlari) olib tashlandi — xodimlar
              // «Foydalanuvchilar» rol tablarida (nofaol qilish, parol SMS'i — o'sha yerda). Guard o'sha.
              path: "identity-ops",
              element: (
                <ProtectedRoute canActivate={canViewOpsPages}>
                  <Navigate replace to="/all-users" />
                </ProtectedRoute>
              ),
            },
            {
              path: "system-ops",
              element: (
                <ProtectedRoute canActivate={canViewOpsPages}>
                  <Navigate replace to="/ops?tab=system" />
                </ProtectedRoute>
              ),
            },
            {
              path: "activity-logs",
              element: (
                <ProtectedRoute canActivate={canViewOps}>
                  <ActivityLogsPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "all-users",
              element: (
                <ProtectedRoute canActivate={canManageUsers}>
                  <Outlet />
                </ProtectedRoute>
              ),
              children: [
                {
                  index: true,
                  element: (
                    <ProtectedRoute canActivate={canViewUsers}>
                      <UserListPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "create-user",
                  element: (
                    <ProtectedRoute canActivate={canViewUsers}>
                      <CreateUserPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: ":id",
                  element: (
                    <ProtectedRoute canActivate={canViewUsers}>
                      <UserDetailPage />
                    </ProtectedRoute>
                  ),
                },
              ],
            },
            {
              path: "orders",
              children: [
                {
                  index: true,
                  element: (
                    <ProtectedRoute canActivate={canViewOrders}>
                      <Orders />
                    </ProtectedRoute>
                  ),
                },
                {
                  // Logist ham (ega 2026-12-19) — faqat ko'rish, o'z viloyatlari (header qidiruvidan); ro'yxat unga yopiq.
                  path: "edit/:orderId",
                  element: (
                    <ProtectedRoute canActivate={canViewOrderDetail}>
                      <NewOrderUpdate />
                    </ProtectedRoute>
                  ),
                },
                {
                  // `:orderId` dan oldin: maket va menyu bandi yo'q, kirish `/orders` sarlavhasidan (GNWDKvmZ).
                  path: "cancel-reasons",
                  element: (
                    <ProtectedRoute canActivate={canViewCancelReasons}>
                      <CancelReasonsPage />
                    </ProtectedRoute>
                  ),
                },
                { path: "add", element: <LegacyOrderCreateRedirect /> },
                { path: "create", element: <LegacyOrderCreateRedirect /> },
                {
                  path: ":orderId",
                  element: (
                    <ProtectedRoute canActivate={canViewOrders}>
                      <LegacyOrderDetailRedirect />
                    </ProtectedRoute>
                  ),
                },
              ],
            },
            {
              path: "products",
              children: [
                {
                  index: true,
                  element: (
                    <ProtectedRoute canActivate={canViewProducts}>
                      <ProductTable />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "create-product/:id",
                  element: (
                    <ProtectedRoute canActivate={canCreateProducts}>
                      <ProductCreate />
                    </ProtectedRoute>
                  ),
                },
              ],
            },
            {
              path: "new-orders",
              element: (
                <ProtectedRoute canActivate={canCreateOrdersByRoleAndBranchType}>
                  <NewOrdersRoleGate>
                    <NewOrders />
                  </NewOrdersRoleGate>
                </ProtectedRoute>
              ),
              children: [
                { index: true, element: <NewOrdersMarkets /> },
                // Buyurtma YARATISH shu sahifada (ilgari `/orders/add` edi).
                { path: "create", element: <OrderCreate /> },
                /**
                 * ESKI YO'LLAR — barchasi Integratsiyalar uyiga yo'naltiriladi.
                 *
                 * Integratsiya QO'SHISH/O'CHIRISH kunlik buyurtma ekranining
                 * ichida turishi mantiqan xato edi: bu sozlama ishi, kunlik
                 * operatsiya emas. Sahifalarning O'ZI o'chirilmadi — faqat
                 * uyga ko'chdi, shuning uchun bu yerda redirect qoladi
                 * (xatcho'p, tashqi hujjat, Telegram havolasi buzilmasin).
                 */
                { path: "external", element: <Navigate replace to="/integrations/connections?scope=site" /> },
                { path: "external/:id", element: <Navigate replace to="/integrations/connections?scope=site" /> },
                { path: "integrations", element: <Navigate replace to="/integrations/connections?scope=site" /> },
                {
                  // Eski yo'l — endi ayni sahifaning yangi joyiga.
                  path: "integrations/incoming",
                  element: <Navigate replace to="/new-orders/incoming" />,
                },
                {
                  /**
                   * Hamkordan (BeePost, marketplace) kelgan posilkalarni
                   * skanerlab QABUL QILISH — kunlik operatsiya, shuning uchun
                   * buyurtma yuzasida turadi, integratsiya sozlamalarida emas.
                   */
                  /**
                   * MANBA TANLASH — ekranning kirish nuqtasi.
                   *
                   * Ilgari bu yo'l to'g'ridan-to'g'ri skanerlash ro'yxatini
                   * ochardi va unda BARCHA tashqi buyurtma aralash turardi.
                   * Operator qo'lida bir manbaning qopi turib, ro'yxatda
                   * boshqasining posilkasini ham ko'rardi.
                   */
                  path: "incoming",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <IncomingSourcePicker />
                    </ProtectedRoute>
                  ),
                },
                {
                  /**
                   * Tanlangan manbaning posilkalarini skanerlab qabul qilish.
                   * `:marketId` — manba kaliti (hamkor posilka yaratganda
                   * `elchi_market_id` majburiy, shu bois guruhlash kaliti shu).
                   */
                  path: "incoming/:marketId",
                  element: (
                    <ProtectedRoute canActivate={canManageExternalIntegrations}>
                      <IncomingOrdersPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  /**
                   * «TASHQI SAYTLAR» — sayt tanlash (tablar ostida). Sayt bizga buyurtma yubormaydi: posilkadagi
                   * saytning QR'i skanerlanadi va buyurtma saytdan olinadi (BeePost «Tashqi buyurtmalar»).
                   */
                  path: "sites",
                  element: (
                    <ProtectedRoute canActivate={canUseExternalSites}>
                      <ExternalSitesPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  /** Tanlangan saytning QR skani → ro'yxat → «Qabul qilish». `:integrationId` — ulanish. */
                  path: "sites/:integrationId",
                  element: (
                    <ProtectedRoute canActivate={canUseExternalSites}>
                      <SiteScanPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "integrations/create",
                  element: <Navigate replace to="/integrations/sites/new" />,
                },
                {
                  path: "branches",
                  element: (
                    <ProtectedRoute canActivate={canViewBranchPackages}>
                      <NewOrdersBranches />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "branches/:branchId",
                  element: (
                    <ProtectedRoute canActivate={canViewBranchPackages}>
                      <NewOrdersBranchBatches />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "branches/:branchId/batches/:batchId",
                  element: (
                    <ProtectedRoute canActivate={canViewBranchPackages}>
                      <NewOrdersBranchBatchDetail />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "branches/:branchId/:batchId",
                  element: (
                    <ProtectedRoute canActivate={canViewBranchPackages}>
                      <LegacyBranchBatchRedirect />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "cancelled",
                  element: (
                    <ProtectedRoute canActivate={canHandoverCancelledToMarket}>
                      <NewOrdersCancelled />
                    </ProtectedRoute>
                  ),
                },
                {
                  // «Bekor qilinganlar → Topshirilgan» kartasi: bitta topshirish sessiyasi buyurtmalari.
                  path: "cancelled/handovers/:batchId",
                  element: (
                    <ProtectedRoute canActivate={canHandoverCancelledToMarket}>
                      <NewOrdersCancelledHandover />
                    </ProtectedRoute>
                  ),
                },
                { path: "cancelled/:marketId", element: <NewOrdersCancelledDetailEntry /> },
                {
                  // Eski detal havolasi — id saqlanib uyga o'tadi.
                  path: "integrations/:id",
                  element: <LegacyIntegrationDetailRedirect />,
                },
                {
                  path: ":marketId",
                  element: (
                    <NewOrdersMarketAccessEntry>
                      <NewOrderDetail />
                    </NewOrdersMarketAccessEntry>
                  ),
                },
                {
                  path: ":marketId/edit/:orderId",
                  element: (
                    <NewOrdersMarketAccessEntry>
                      <NewOrderUpdate />
                    </NewOrdersMarketAccessEntry>
                  ),
                },
                { path: "userDetail/:id", element: <UserDetailPage /> },
              ],
            },
            {
              path: "mails",
              children: [
                {
                  index: true,
                  element: (
                    <ProtectedRoute canActivate={canViewMails}>
                      <Mails />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "today",
                  element: (
                    <ProtectedRoute canActivate={canViewMails}>
                      <Mails />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "return",
                  element: (
                    <ProtectedRoute canActivate={canViewMails}>
                      <Mails />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "refused",
                  element: (
                    <ProtectedRoute canActivate={canViewMails}>
                      <Mails />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "old",
                  element: (
                    <ProtectedRoute canActivate={canViewMails}>
                      <Mails />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: ":id",
                  element: (
                    <ProtectedRoute canActivate={canViewMails}>
                      <MailDetail />
                    </ProtectedRoute>
                  ),
                },
              ],
            },
            {
              path: "payments",
              children: [
                {
                  index: true,
                  element: (
                    <ProtectedRoute
                      canActivate={isPaymentsManager}
                      redirectTo={canOpenCashbox ? "/cash-box" : "/403"}
                    >
                      <Payments />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "main-cashbox",
                  element: (
                    <ProtectedRoute
                      canActivate={isPaymentsManager}
                      redirectTo={canOpenCashbox ? "/cash-box" : "/403"}
                    >
                      <MainCashbox />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "cash-detail/:id",
                  element: (
                    <ProtectedRoute
                      canActivate={isPaymentsManager}
                      redirectTo={canOpenCashbox ? "/cash-box" : "/403"}
                    >
                      <CashDetail />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: "shifts/:id",
                  element: (
                    <ProtectedRoute
                      canActivate={isPaymentsManager}
                      redirectTo={canOpenCashbox ? "/cash-box" : "/403"}
                    >
                      <ShiftReportPage />
                    </ProtectedRoute>
                  ),
                },
                { path: "shift-report/:id", element: <LegacyShiftReportRedirect /> },
                {
                  /**
                   * Ega 2026-11-16: «Kassa smenasi sozlamalari» Ops vositalarida alohida tab (`/ops?tab=shift-settings`) —
                   * eski yo'l (xatcho'p, eski havola) shu tabga yo'naltiradi. Guard o'sha (faqat superadmin).
                   */
                  path: "shift-settings",
                  element: (
                    <ProtectedRoute canActivate={canManageShiftSettings}>
                      <Navigate replace to={opsTabPath(SHIFT_SETTINGS_TAB)} />
                    </ProtectedRoute>
                  ),
                },
              ],
            },
            {
              path: "cash-box",
              element: (
                <ProtectedRoute
                  canActivate={hasSelfCashboxAccess}
                  redirectTo={canOpenPayments ? "/payments" : "/403"}
                >
                  <MyCashboxPage />
                </ProtectedRoute>
              ),
            },
            {
              // MO-2: market operatorining «Daromadim» (o'z stavkasi; hisob/to'lovlar — backend E6iEOAVs, MO-6).
              path: "my-earnings",
              element: (
                <ProtectedRoute canActivate={canViewMyEarnings}>
                  <MyEarningsPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "market-operators",
              element: (
                <ProtectedRoute canActivate={canViewMarketOperators}>
                  <MarketOperatorsPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "courier-bulk",
              element: (
                <ProtectedRoute canActivate={canViewCourierBulk}>
                  <CourierBulkPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "financial-balance",
              element: (
                <ProtectedRoute canActivate={canViewFinancialBalance}>
                  <FinancialBalance />
                </ProtectedRoute>
              ),
            },
            {
              path: "ai-assistant",
              element: (
                <ProtectedRoute canActivate={canViewAiAdvisor}>
                  <AiAssistantPage />
                </ProtectedRoute>
              ),
            },
            {
              // vpKijXce: `/investor` — investor o'z kabinetiga (`/`), superadmin investorlar ro'yxatiga
              // («Foydalanuvchilar → Investorlar»); `/investor/:id` — kabinet nazorat uchun, faqat o'qish.
              path: "investor",
              children: [
                { index: true, element: <InvestorEntryRedirect /> },
                {
                  path: ":investorId",
                  element: (
                    <ProtectedRoute canActivate={canViewInvestorControl}>
                      <InvestorControlPage />
                    </ProtectedRoute>
                  ),
                },
              ],
            },
            // IN-2: investor kabineti ro'yxatlari — faqat investor (`canViewInvestorCabinet`; backend `@Roles(INVESTOR)`).
            {
              path: "investments",
              element: (
                <ProtectedRoute canActivate={canViewInvestorCabinet}>
                  <InvestmentsPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "profits",
              element: (
                <ProtectedRoute canActivate={canViewInvestorCabinet}>
                  <ProfitsPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "regions",
              element: (
                <ProtectedRoute canActivate={canViewRegionStats}>
                  <Region />
                </ProtectedRoute>
              ),
              children: [
                { path: "districts", element: <RegionDistrictsPage /> },
                { path: "sato-management", element: <RegionSatoManagementPage /> },
                { path: "logist-assignment", element: <RegionLogistAssignmentPage /> },
              ],
            },
            {
              path: "delivery-tariffs",
              element: (
                <ProtectedRoute canActivate={canManageDeliveryTariffs}>
                  <DeliveryTariffsPage />
                </ProtectedRoute>
              ),
            },
            // yXC91RRx: «Ombor» — superadmin, admin (to'liq); filial menejeri (REGIONAL/HYBRID) — o'z ombori, faqat ko'rish.
            {
              path: "warehouses",
              element: (
                <ProtectedRoute canActivate={canViewWarehouses}>
                  <WarehousesPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "warehouses/:id",
              element: (
                <ProtectedRoute canActivate={canViewWarehouses}>
                  <WarehouseDetailPage />
                </ProtectedRoute>
              ),
            },
            {
              // 2026-12-19 (FE-1/2): yon menyudagi «Xabar yuborish» → birinchi tab «Yangi xabar». Telegram guruhlari
              // (avval shu manzilda, «Bildirishnoma sozlamalari») — `/notifications/telegram-groups`.
              path: "notifications",
              element: <Navigate replace to="/notifications/send" />,
            },
            {
              path: "notifications/telegram-groups",
              element: (
                <ProtectedRoute canActivate={canViewNotifications}>
                  <NotificationsPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "notifications/send",
              element: (
                <ProtectedRoute canActivate={canSendNotifications}>
                  <NotificationSendPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "notifications/sent",
              element: (
                <ProtectedRoute canActivate={canSendNotifications}>
                  <NotificationSentPage />
                </ProtectedRoute>
              ),
            },
            {
              // SMS: kampaniya, shablonlar, xarajat, provayder (superadmin/admin).
              path: "notifications/sms",
              element: (
                <ProtectedRoute canActivate={canSendNotifications}>
                  <SmsPage />
                </ProtectedRoute>
              ),
            },
            {
              path: "notification",
              element: <Navigate replace to="/notifications" />,
            },
            {
              // Per-user notification inbox (header bell target). Available to
              // every authenticated user — the dashboard layout already gates auth.
              path: "inbox",
              element: <NotificationInboxPage />,
              // (2026-12-21) `/inbox/:id` — bildirishnoma tafsiloti: sahifaning o'zi (`useMatch`) ro'yxat ustida chizadi,
              // ro'yxat orqada joyida qoladi (filtr, sahifa, skroll). Bola faqat yo'lni tanitadi.
              children: [{ path: ":id", element: null }],
            },
            {
              path: "branches",
              children: [
                {
                  index: true,
                  element: (
                    <ProtectedRoute canActivate={canViewBranches}>
                      <BranchesPage />
                    </ProtectedRoute>
                  ),
                },
                {
                  path: ":id",
                  element: (
                    <ProtectedRoute canActivate={canViewBranches}>
                      <BranchDetailPage />
                    </ProtectedRoute>
                  ),
                },
              ],
            },
            {
              // LIuf0DcD (ega 2026-11-16): «Kirish diagnostikasi» (token yangilash sinovi, bhitm9do) olib tashlandi —
              // eski «Loglar» havolasi haqiqiy jurnalga olib boradi. Guard o'sha (faqat superadmin ochardi).
              path: "logs",
              element: (
                <ProtectedRoute canActivate={canViewLogs}>
                  <Navigate replace to="/activity-logs" />
                </ProtectedRoute>
              ),
            },
            // Xato sahifalari kirgan foydalanuvchiga shell ichida (kirmaganga — `STANDALONE_ERROR_PAGES`).
            {
              path: "403",
              element: <ForbiddenPage />,
            },
            {
              path: "404",
              element: <NotFound />,
            },
            {
              path: "500",
              element: <ServerErrorPage />,
            },
            {
              path: "runtime-error",
              element: <ErrorBoundaryPage />,
            },
            {
              path: "*",
              element: <NotFound />,
            },
          ],
        },
      ],
    },
    {
      path: "*",
      element: <Navigate replace to="/404" />,
    },
  ]);

  return (
    // Sahifa yiqilsa — global chegara bilan bir xil: xato saqlanadi, `/runtime-error` ga. Kirgan foydalanuvchining
    // xato sahifasida shell yiqilsa — o'sha sahifaning shell'siz nusxasi; yo'l o'zgarsa chegara tozalanadi.
    <ErrorBoundary resetKey={pathname} fallback={isSignedIn ? standaloneErrorPage : undefined}>
      {!isSignedIn && standaloneErrorPage ? standaloneErrorPage : routes}
    </ErrorBoundary>
  );
};

export default memo(AppRouter);
