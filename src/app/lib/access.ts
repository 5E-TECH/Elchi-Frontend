import type { RootState } from "../config/store";
import { getCurrentBranchId } from "../../shared/lib/currentBranch";
import {
  getUserBranchType,
  managerHasCapability,
  registratorCanDispatch,
  type BranchType,
} from "../../widgets/Sidebar/model/menuConfig";

/**
 * ═══════════════ KIRISH HUQUQI — YAGONA MANBA ═══════════════
 *
 * NEGA BU FAYL BOR. Avval yettita marshrut guardi SIDEBAR'dan hosil bo'lardi:
 *
 *   const canViewSidebarPath = (path) => (state) =>
 *     getSidebarConfigForUser(role, user).some((item) => item.to === path);
 *
 * Ya'ni menyu bir vaqtning o'zida ikki ish qilardi: navigatsiya VA ruxsat.
 * Oqibati og'ir edi:
 *
 *   • bandni menyudan olib tashlash = sahifani HAMMAGA yopish (403);
 *   • bandning `to` qiymatini o'zgartirish = xuddi shu natija, chunki moslik
 *     aniq satr tengligi bo'yicha edi;
 *   • menejerning filial turi aniqlanmasa menyu 3 bandga tushardi va u bilan
 *     birga pochta/kassa/xodimlar sahifalari JIMGINA yopilardi.
 *
 * Shu sababli menyuni guruhlash yoki qayta tartiblash imkonsiz edi — har qanday
 * o'zgarish ruxsat xatosiga aylanardi.
 *
 * ENDI yo'nalish teskari: bu yerda ROL va FILIAL QOBILIYATI bo'yicha aniq
 * shartlar yoziladi; sidebar ham, guardlar ham shu manbadan foydalanadi.
 * Menyuni istagancha guruhlash mumkin — ruxsatga ta'sir qilmaydi.
 *
 * ⚠️ Bu qatlam FAQAT UI uchun: u tugmani yashiradi va marshrutni to'sadi.
 * Haqiqiy himoya baribir backend guardlarida — bu yerdagi hech narsa
 * serverdagi rol tekshiruvining o'rnini bosmaydi.
 */

export type Predicate = (state: RootState) => boolean;

const roleOf = (state: RootState) => state.role.role;
const userOf = (state: RootState) => state.user.user;

/** Menejerning filial qobiliyati bor-yo'qligi. */
const managerCan =
  (capability: Parameters<typeof managerHasCapability>[1]): Predicate =>
  (state) =>
    roleOf(state) === "manager" && managerHasCapability(userOf(state), capability);

const hasRole =
  (...roles: string[]): Predicate =>
  (state) => {
    const role = roleOf(state);
    return Boolean(role && roles.includes(role));
  };

const anyOf =
  (...predicates: Predicate[]): Predicate =>
  (state) =>
    predicates.some((predicate) => predicate(state));

export const branchTypeOf = (state: RootState): BranchType | null =>
  getUserBranchType(userOf(state));

// ═════════ Avval sidebar'dan hosil bo'lgan 7 ta guard ═════════
// Har biri o'sha paytdagi ruxsat matritsasini AYNAN takrorlaydi —
// refaktor hech kimning huquqini kengaytirmaydi va toraytirmaydi.

/**
 * Barcha rollarda bor edi. MO-3 (ega 2026-10-19): market operatori — o'z marketi buyurtmalari (backend `GET /orders`
 * operatorni `user.market_id` ga cheklaydi, tafsilot `assertCanViewOrder` — faqat o'z marketi); faqat ko'rish va Excel.
 */
export const canViewOrders: Predicate = hasRole(
  "superadmin",
  "admin",
  "market",
  "market_operator",
  "registrator",
  "courier",
  "manager",
);

/**
 * Header global qidiruvi buyurtmalarni rolning O'Z ro'yxatidan (`GET /orders?search=`) oladigan rollar: buyurtmalar
 * sahifasi ochiq har rol (`canViewOrders`) va logist (2026-12-19). Backend `GET /orders` logistni o'z viloyatlariga
 * cheklaydi (4BftLLnc: `regions.logist_id` = o'zi, pul maydonlarisiz) — qidiruv indeksi bilan bir xil doira, lekin
 * EL-raqam, mijoz ismi, telefoni va qo'shimcha raqami bo'yicha. Logistda buyurtmalar ro'yxati sahifasi hali yo'q (LG-4),
 * natija tafsilotga olib boradi (`canViewOrderDetail`).
 */
export const canSearchOrderList: Predicate = anyOf(canViewOrders, hasRole("logist"));

/**
 * Buyurtma tafsiloti (`/orders/edit/:orderId`): buyurtmalar sahifasi ochiq har rol va logist — FAQAT KO'RISH (ega
 * 2026-12-19 «Ha, ko'ra olsin»; `orderDetailAccess` `readOnly`, pulsiz). Doira serverda: `GET /orders/:id` va
 * `/tracking` logistni o'z viloyatlariga cheklaydi (4BftLLnc, boshqasi — 403). Ro'yxat (`/orders`) logistga ochilmaydi.
 */
export const canViewOrderDetail: Predicate = anyOf(canViewOrders, hasRole("logist"));

/**
 * «Bekor qilish sabablari» hisoboti (GNWDKvmZ): superadmin va admin — filtr bilan, menejer va market — o'z doirasi.
 * Kartada boshqa rol yozilmagan.
 */
export const canViewCancelReasons: Predicate = hasRole("superadmin", "admin", "manager", "market");

/**
 * «Almashtirish qaytarmalari» (`/replacement-returns`, lQjt6sKP) — backend `GET orders/replacement/returns`
 * `@Roles(SUPERADMIN, ADMIN, MARKET)` bilan bir xil: superadmin va admin — hamma marketlar (market filtri bilan),
 * market — faqat o'zinikilar (token). Menyu bandi — superadmin va adminda (BeePost kabi); market (menyusiz) — /orders
 * sarlavhasidagi «Almashtirishlar» havolasi orqali. Registrator backend'da 403 oladi, shuning uchun bu yerda ham yo'q.
 */
export const canViewReplacementReturns: Predicate = hasRole("superadmin", "admin", "market");

/**
 * «Qo'shimcha xarajatli buyurtmalar» (`/extra-costs`, GykuOz8f) — backend `GET orders/extra-costs`
 * `@Roles(COURIER, MANAGER, MARKET, MARKET_OPERATOR)` bilan bir xil: kuryer — o'zi yozganlari, menejer — o'z filiali
 * kuryerlari va o'zi (har filial turida), market — o'z marketi, operator — o'z marketi (faqat ko'rish). Admin va
 * superadmin — karta bo'yicha bu sahifa YO'Q (backend ham 403).
 */
export const canViewExtraCosts: Predicate = hasRole("courier", "manager", "market", "market_operator");

/**
 * «Kuryerdagi buyurtmalar» (`/courier-hold`, onXzDc5n) — backend `GET orders/courier-hold/summary` va
 * `GET /orders?courier_hold=` `@Roles(SUPERADMIN, ADMIN, MANAGER, COURIER, MARKET)` bilan bir xil: superadmin / admin —
 * hammasi, menejer — o'z filiali, kuryer — o'zi, market — o'z marketi (doira tokendan). Registrator, operator, market
 * operatori, logist — 403. Menyu bandi — superadmin, admin, menejer; market va kuryer — /orders sarlavhasidagi havola.
 */
export const canViewCourierHoldPage: Predicate = hasRole("superadmin", "admin", "manager", "courier", "market");

/**
 * Investor kabinetini nazorat uchun ko'rish (vpKijXce): `/investor/:id`. Backend `investors/:id/dashboard` adminga
 * ham ochiq, lekin kirish nuqtasi Ops «Investorlar» (faqat superadmin) edi, shuning uchun karta matnidagidek superadmin
 * (tab LIuf0DcD da olib tashlandi — hozir faqat URL orqali).
 */
export const canViewInvestorControl: Predicate = hasRole("superadmin");

/** Menejerlarda: HQ · REGIONAL · HYBRID (PICKUP da YO'Q edi). */
export const canViewMails: Predicate = anyOf(
  hasRole("superadmin", "admin", "registrator", "courier"),
  managerCan("mails"),
);

/** Menejerlarda: REGIONAL · HYBRID. */
export const canViewUsers: Predicate = anyOf(
  hasRole("superadmin", "admin"),
  managerCan("staff"),
);

export const canViewFinancialBalance: Predicate = hasRole("superadmin", "admin");

/**
 * AI moliyaviy yordamchi (`/ai-assistant`, F7PWp6cK). Ega qarori 2026-11-23 (T2 «ega qarori 1» ni almashtiradi):
 * superadmin doim, admin — superadmin «Kirish huquqi» oynasida ruxsat bergan bo'lsa. Ruxsat serverda
 * (`GET ai/assistant/access/me` → `allowed`), shuning uchun marshrut rol bo'yicha ochiq: ruxsatsiz admin sahifada
 * «Sizga AI yordamchidan foydalanish ruxsati berilmagan» holatini ko'radi (`ChatPanel`, backend 403), menyuda esa
 * band faqat `allowed` bo'lsa chiqadi (`navSections.ts`). Ogohlantirishlar va sozlamalar (`ai/advisor/*`) — faqat
 * superadmin.
 */
export const canViewAiAdvisor: Predicate = hasRole("superadmin", "admin");

/**
 * Telegram guruhlari (`/notifications`) — backend `GET|POST|PATCH|DELETE /notifications` `@Roles(SUPERADMIN, ADMIN)`
 * bilan bir xil (ega NG-S2, 2026-10-19: adminga ham ochiladi).
 */
export const canViewNotifications: Predicate = hasRole("superadmin", "admin");

/** Xabar yuborish (`/notifications/send`) — backend `POST /notifications/dispatch` `@Roles(SUPERADMIN, ADMIN)` bilan AYNAN bir xil. */
export const canSendNotifications: Predicate = hasRole("superadmin", "admin");

/**
 * Kassa xarajati kategoriyalarini qo'shish / tahrirlash / o'chirish (Elchi Pochta №1) — backend `POST|PATCH|DELETE
 * finance/cashbox/expense-categories` `@Roles(SUPERADMIN)` bilan AYNAN bir xil. Ro'yxatni (tanlov) admin va
 * menejer ham o'qiydi — bu predikat faqat boshqaruv uchun.
 */
export const canManageExpenseCategories: Predicate = hasRole("superadmin");

/**
 * Qo'lda kassa operatsiyalari — «Kassadan xarajat» / «Kassani to'ldirish» (`PATCH finance/cashbox/spend|fill`) va ular
 * bilan bog'liq xarajat kategoriyalari ro'yxati (`GET finance/cashbox/expense-categories`) hamda xarajat cheki
 * (`POST finance/receipts`, `manual_expense`). P0 63HO6cBU (ega 2026-11-17, BE PR-B #728): faqat superadmin/admin —
 * har doim ASOSIY kassada; menejerga backend 403 (filial kassasi bitta jami, xarajat / to'ldirish yo'q).
 */
export const canUseManualCashboxOperations: Predicate = hasRole("superadmin", "admin");

/** Filiallar (`/branches`, yaratish va tahrirlash) — backend `branches` endpointlari `@Roles(SUPERADMIN, ADMIN)` bilan bir xil (ega 2026-11-02). */
export const canViewBranches: Predicate = hasRole("superadmin", "admin");

export const canViewLogs: Predicate = hasRole("superadmin");

/**
 * Dizayn v2 komponentlar to'plami (`/ops/ui-kit`) — ichki namuna sahifasi.
 * Faqat superadmin; menyuda YO'Q (URL orqali ochiladi). Ma'lumot o'qimaydi,
 * lekin ichki vosita bo'lgani uchun boshqa rollarga ko'rinmaydi.
 */
export const canViewUiKit: Predicate = hasRole("superadmin");

// ═════════ Filial qobiliyatiga bog'liq guardlar ═════════

/**
 * `/dispatch` — buyurtmani kuryerga berish.
 *
 * Registrator: filial turi aniq bo'lsa (HQ · REGIONAL · HYBRID · PICKUP) —
 * `registratorCanDispatch`. HQ registratori 2026-10-01 da qo'shildi.
 *
 * ⚠️ AVVALGI NOMUVOFIQLIK TUZATILDI. Bu yerda registrator SHARTSIZ ✓ edi,
 * `routes.tsx` esa o'z guardida HQ va noma'lum turni rad etardi. Endi marshrut
 * shu predikatni to'g'ridan-to'g'ri ishlatadi — ikkalasi ajralib keta olmaydi.
 */
export const canViewDispatchPage: Predicate = anyOf(
  hasRole("superadmin", "admin"),
  (state) => roleOf(state) === "registrator" && registratorCanDispatch(userOf(state)),
  managerCan("dispatch"),
);

/**
 * Pochtani jo'natish (pochta sahifasidagi "Pochtani jo'natish" tugmasi va
 * «Manzilni tanlang» oynasi) — filialga HAM, HQ kuryeriga HAM (ega qarori
 * 2026-11-15).
 *
 * Backend bilan AYNAN bir xil: GET /branches/dispatch-destinations,
 * POST /branches/posts/:postId/dispatch, GET /branches/posts/:postId/courier-destinations
 * va POST /branches/posts/:postId/dispatch-to-courier faqat superadmin/admin yoki
 * HQ filialidagi registratorga ruxsat beradi (`assertNewPostsRequester`).
 * REGIONAL/HYBRID/PICKUP registratorlari va menejerlar tugmani ko'rmaydi —
 * ular uchun server doim 403 qaytaradi.
 */
/** Jo'natilgan, hali qabul qilinmagan pochtani boshqa filialga o'tkazish — faqat superadmin/admin (backend bilan bir xil). */
export const canReassignPostToBranch: Predicate = hasRole("superadmin", "admin");

export const canDispatchPostToBranch: Predicate = anyOf(
  hasRole("superadmin", "admin"),
  (state) => roleOf(state) === "registrator" && branchTypeOf(state) === "HQ",
);

/**
 * «Yangi pochtalar» (`GET post/new` — HQ'dagi hali jo'natilmagan pochtalar, `/mails/today` xodim ro'yxati va
 * skanerning «Pochtani jo'natish» varag'i). Backend `assertNewPostsRequester` bilan bir xil (Elchi-Backend #620,
 * anKpzwxk): superadmin, admin va HQ filialidagi registrator; filial turi noma'lum — yo'q (fail-closed). Boshqa
 * registratorda server 403 `new_posts_hq_only` qaytaradi — unga «Bugungi» tabi ko'rsatilmaydi, so'rov ketmaydi.
 * Menejer bu yerda yo'q (ega Q2 sukuti): uning «Bugungi»si — o'z filialiga kelayotgan pochtalar
 * (`post?status=sent&branch_id`), HQ menejerida ham.
 */
export const canViewNewPosts: Predicate = anyOf(
  hasRole("superadmin", "admin"),
  (state) => roleOf(state) === "registrator" && branchTypeOf(state) === "HQ",
);

/**
 * Rad etilgan (kuryer qaytargan, `canceled`) pochtani qabul qilish — `/mails/:id` (`type: "refused"`) dagi
 * «Rad etilgan pochtani qabul qilish» (`POST post/cancel/receive/:id`, backend
 * `@Roles(MANAGER, REGISTRATOR, ADMIN, SUPERADMIN)`). Pochta sahifasining o'z shartini AYNAN takrorlaydi
 * (`canReceiveRefusedPost`: superadmin/admin, filial turi aniq menejer, HQ registratori; kuryerda bu sahifa faqat
 * o'qish) va `/mails` marshrutiga kirish bilan (`canViewMails` — PICKUP menejerida pochta yo'q). Universal skaner
 * «Rad etilgan pochta» rejimi (Trello vNcGDnNh) shu bilan ko'rsatiladi; boshqa rollarda sahifa tugmasi o'chiq.
 */
export const canReceiveRefusedMail: Predicate = (state) =>
  canViewMails(state) &&
  (hasRole("superadmin", "admin")(state) ||
    (roleOf(state) === "manager" && branchTypeOf(state) !== null) ||
    (roleOf(state) === "registrator" && branchTypeOf(state) === "HQ"));

/**
 * Bekor buyurtmalarni filialdan Bosh ofisga jo'natish (`POST post/cancel`) — REGIONAL / HYBRID filial menejeri:
 * «Buyurtmalar → Bekor qilingan» dagi jo'natish paneli va «Rad etilgan» dagi «hali jo'natilmagan» eslatmasi.
 */
export const canSendCancelledToHq: Predicate = (state) => {
  const type = branchTypeOf(state);
  return roleOf(state) === "manager" && (type === "REGIONAL" || type === "HYBRID");
};

/** Bosh ofis kuryeri: bekorlarini filialga emas, Bosh ofisga topshiradi — matnlar shunga qarab (2026-12-20). */
export const isHqCourier: Predicate = (state) => roleOf(state) === "courier" && branchTypeOf(state) === "HQ";

/**
 * «Pochta → Rad etilgan → Universal qabul» (CY4FfGex, ega 2026-12-03): bekor qilingan va filialda turgan buyurtmani
 * skanerlash bilan HQ darhol qabul qiladi (`POST post/cancel/hq-receive`). Backend: rollar bekor pochta HQ qabuli
 * bilan bir xil, menejer va registrator — faqat HQ filialida (boshqasiga 403 `hq_scan_receive_hq_only`). Shuning
 * uchun bu yerda ham: superadmin/admin yoki HQ filialidagi menejer/registrator, `/mails` ga kirishi bor.
 */
export const canQuickReceiveCancelled: Predicate = (state) =>
  canViewMails(state) &&
  (hasRole("superadmin", "admin")(state) ||
    ((roleOf(state) === "manager" || roleOf(state) === "registrator") && branchTypeOf(state) === "HQ"));

/**
 * Bekor qilingan mollarni marketga QR orqali topshirish ("Yangi buyurtmalar"
 * → "Bekor qilinganlar" tabi va market bo'yicha topshirish sahifasi).
 *
 * fix3 CODE-16 / C4: HQ registratori qo'shildi. Mollar HQ omborida turadi va
 * ularni aynan HQ registratori marketga beradi; backend topshirish endpointi
 * (POST /orders/markets/:id/cancelled/handover) REGISTRATOR ga ruxsat beradi,
 * ro'yxat endpointlari esa HQ registratoriga HQ dagi bekorlarni qaytaradi.
 * Boshqa filial registratorlari — yo'q (mollar ularda turmaydi).
 */
export const canHandoverCancelledToMarket: Predicate = anyOf(
  hasRole("superadmin", "admin"),
  (state) => roleOf(state) === "registrator" && branchTypeOf(state) === "HQ",
);

/**
 * Mahsulot YARATISH va TAHRIRLASH — faqat Elchi xodimlari: SUPERADMIN, ADMIN, REGISTRATOR, MANAGER (backend
 * POST /product; market_id majburiy — xodim mahsulotni qaysi market uchun yaratishini tanlaydi).
 * MH-1 (ega qarori 2026-10-15): market endi faqat ko'radi — ro'yxatda «Mahsulot yaratish» va amallar yo'q,
 * `/products/create-product/:id` marketga 403. Backend market yozish yo'llarini keyin yopadi (Pc4CAFdB).
 */
export const canCreateProducts: Predicate = hasRole("superadmin", "admin", "registrator", "manager");

/**
 * Mahsulotlar ro'yxati (`/products`) — avval `routes.tsx` da qo'lda nusxalangan `canManageProducts` edi (ROL-0
 * shu yerga ko'chirdi). Market va market operatori (MH-1) — faqat ko'rish (`GET product/my-products`; operatorga
 * biriktirilgan marketi). Operatorning menyu bandi — MO-2 (`menuConfig.tsx`).
 */
export const canViewProducts: Predicate = hasRole(
  "superadmin",
  "admin",
  "market",
  "market_operator",
  "registrator",
  "manager",
);

/**
 * «Operatorlar» (`/market-operators`) — market O'Z operatorlarini boshqaradi (MO-1, ega qarori 2026-10-19). Backend
 * `market-operators` yo'llari faqat `@Roles(MARKET)` (o'z operatorlari, JWT `sub`) — superadmin/admin uchun `/users`.
 * Market operatori o'zi bu sahifani ko'rmaydi.
 */
export const canViewMarketOperators: Predicate = hasRole("market");

/**
 * Admin `DashboardPage` (`/`) — kompaniya bo'yicha tushum, viloyatlar kesimi (`RegionOverviewCard`) va
 * reytinglar. Faqat sanab o'tilgan rollar: yangi rol (logist, market operatori, investor) unga tushib qolmaydi —
 * avval `DashboardEntry` qolgan har rolni shu sahifaga yuborardi va logist kompaniya tushumini ko'rardi
 * (mDfjKeQi). Ularning o'z bosh sahifasi `DashboardEntry` da (LG-1 logist, MO-2 market operatori — market bosh sahifasi
 * operator rejimida, IN-1 investor). `operator` — avvalgidek (sahifa uni alohida qisqartiradi: kompaniya bloklarisiz). Market va menejerning o'z
 * bosh sahifasi bor (`DashboardEntry`).
 */
export const canViewAdminDashboard: Predicate = hasRole(
  "superadmin",
  "admin",
  "registrator",
  "courier",
  "operator",
);

export const canViewCourierBulkPage: Predicate = anyOf(
  hasRole("courier"),
  managerCan("dispatch"),
);

/**
 * Kassa sahifasi.
 *
 * ⚠️ AVVALGI NOMUVOFIQLIK TUZATILDI. HQ menejerining menyusida "/payments"
 * bandi bor edi, lekin marshrut guardi faqat REGIONAL/HYBRID ni qabul qilardi —
 * ya'ni HQ menejeri bandni ko'rib, bosganda 403 olardi. Menyu va guard ikki
 * joyda alohida yozilgani uchun bu farq hech kimga ko'rinmasdi.
 *
 * Endi ikkalasi ham `finance` qobiliyatidan kelib chiqadi (HQ · REGIONAL ·
 * HYBRID), shuning uchun ular ajralib keta olmaydi.
 */
export const canViewPaymentsPage: Predicate = anyOf(
  hasRole("admin", "superadmin"),
  managerCan("finance"),
);

export const canViewBatchesPage: Predicate = anyOf(
  hasRole("superadmin", "admin"),
  managerCan("intake"),
);

export const canViewReturnsPage: Predicate = anyOf(
  hasRole("superadmin", "admin"),
  managerCan("intake"),
);

/**
 * Buyurtma YARATISH.
 *
 * ⚠️ Bu `canReceiveExternalOrders` dan ATAYLAB ajratilgan. Avval ikkalasi bitta
 * shart edi, ya'ni "hamkordan kelgan posilkani qabul qilish" huquqini berish
 * uchun "yangi buyurtma yaratish" huquqini ham berishga to'g'ri kelardi.
 *
 * MO-3 (ega MO-S3): market operatori — faqat «AI bilan» (`POST orders/ai-parse`, `ai-confirm` `@Roles(…
 * MARKET_OPERATOR)`, market serverda `user.market_id` dan). «Qabul va yaratish» qobig'idan unga faqat
 * `/new-orders/create` ochiq (`/new-orders` → shu yerga, qolgan bolalar 403 — `newOrdersShell.ts`). Qo'lda yaratish
 * (`POST /orders`) — backend ruxsatidan keyin (OfRSoRUX, MO-7).
 */
export const canCreateOrders: Predicate = anyOf(
  hasRole("superadmin", "admin", "market", "market_operator", "registrator"),
  managerCan("intake"),
);

/**
 * Hamkordan (BeePost) kelgan posilkalarni qabul qilish va tashqi manbalarni
 * boshqarish.
 *
 * `market` roli chetlatilgan: market o'z buyurtmasini yaratadi, lekin boshqa
 * tizimning posilkasini qabul qilmaydi.
 */
export const canReceiveExternalOrders: Predicate = anyOf(
  hasRole("superadmin", "admin", "registrator"),
  managerCan("intake"),
);

/**
 * «Tashqi saytlar» — «Qabul va yaratish» tabi (`/new-orders/sites*`): sayt tanlanadi, posilka QR'i bo'yicha buyurtma
 * saytdan olinadi va qabul qilinadi (BeePost «Tashqi buyurtmalar» naqshi). Backend `GET /integrations`, `/:id`,
 * `search-by-qr`, `orders/external/receive` — SUPERADMIN, ADMIN, REGISTRATOR (9rzmWFVm, ega 2026-11-26: registratorga
 * ham; uning javobida faqat saytlar, ulanish sozlamasiz). Menejerda tab yo'q (saytlar ro'yxati unga 403).
 */
export const canUseExternalSites: Predicate = hasRole("superadmin", "admin", "registrator");

/**
 * «Filial paketlari» — «Qabul va yaratish» tabi (`/new-orders/branches*`): filiallardan HQ ga (ota filialga) kelgan
 * paketlarni ko'rish va qabul qilish. Superadmin/admin — hamma paketlar; registrator (9rzmWFVm, ega 2026-11-26) —
 * backend doirasi bilan faqat O'Z filialiga kelgan paketlar (`with-sent-batches`, `transfer-batches`), qabul —
 * manzil filialda ishlasa. Filial kartasi (`GET /branches/:id`, pul maydonlari bilan) registratorga ochilmaydi —
 * sahifalar nomni paket javobidan oladi (`canViewBranches` bo'lmasa so'ralmaydi).
 */
export const canViewBranchPackages: Predicate = hasRole("superadmin", "admin", "registrator");

/**
 * Carrier API akkauntlari — «Tashqi yetkazuvchilar» tabi (`/integrations/connections?scope=carrier`) va katalog
 * kartasi. Backend `admin/carriers` — faqat SUPERADMIN, ADMIN: konsolga kiradigan menejer va registratorda tab
 * chizilmaydi va so'rov yuborilmaydi (aks holda 403).
 */
export const canManageCarrierAccounts: Predicate = hasRole("superadmin", "admin");

/**
 * Investor kabineti (IN-1, vpKijXce): `/` da `InvestorDashboardPage` — faqat investor roli. Ma'lumot doirasi
 * backendda JWT'dan (`GET investors/me/*`, `@Roles(INVESTOR)`); superadmin/admin investorni «Foydalanuvchilar →
 * Investorlar» (`/all-users?role=investor`) da ko'radi.
 */
export const canViewInvestorCabinet: Predicate = hasRole("investor");

/**
 * «Hududlar» (`/regions`). Superadmin va admin — butun kompaniya xaritasi; menejer va kuryer — o'z viloyati
 * (`region/my/district-stats`); logist (LG-3, ega LG-S3) — faqat o'ziga biriktirilgan viloyatlar, PULSIZ
 * (`RegionPage` → `LogistRegionView`). Avval `routes.tsx` ichidagi qo'lda yozilgan predikat edi.
 */
export const canViewRegionStats: Predicate = hasRole("superadmin", "admin", "manager", "courier", "logist");

/**
 * «Daromadim» (`/my-earnings`, MO-2, ega 2026-10-19) — faqat market operatori: o'z stavkasi (`GET auth/my-profile` →
 * `commission_type`, `commission_value`). Hisob, to'lovlar va daromadlar ro'yxati — backend `finance/operators/me/*`
 * (E6iEOAVs, MO-6) kelgach; operator boshqa moliya sahifalarini ko'rmaydi.
 */
export const canViewMyEarnings: Predicate = hasRole("market_operator");

/**
 * «Yetkazish tariflari» (`/delivery-tariffs`, 47WFHzlx) — tariflar, hisob qoidalari, kalkulyator, tarix. Backend
 * `GET/POST /delivery/tariffs` va `GET/PATCH /delivery/pricing-settings` faqat SUPERADMIN, ADMIN (boshqa rol — 403).
 * Mahsulot formasidagi narx izohi ham chegara va yaxlitlashni shu rollarda sozlamadan oladi (6FLyjO6j).
 */
export const canManageDeliveryTariffs: Predicate = hasRole("superadmin", "admin");

/**
 * «Ombor» (`/warehouses`, `/warehouses/:id`; yXC91RRx, backend hY7uacJu): superadmin va admin — hamma omborlar,
 * ochish, kirim, inventarizatsiya, to'xtatish (backend yozish faqat SUPERADMIN, ADMIN). Filial menejeri — faqat o'z
 * filiali omborini KO'RADI (ega qarori 10; backend `GET /warehouses*` menejerni o'z filialiga cheklaydi, begonasi
 * 404). Ombor faqat viloyat filialida (REGIONAL, HYBRID) ochiladi — boshqa turdagi filial menejeriga band yo'q.
 */
export const canManageWarehouses: Predicate = hasRole("superadmin", "admin");
/**
 * XtcEyQjb (ega 2026-10-24): HAMMA omborlar ro'yxati — superadmin, admin va REGISTRATOR (registrator faqat ko'radi:
 * yozish tugmalari `canManageWarehouses` bilan). Filial xodimi (menejer) — faqat o'z filiali ombori: menyuda band
 * `GET /warehouses` bo'sh bo'lmasagina (`navSections.ts`), `/warehouses` uni o'z omboriga olib boradi. Kuryer,
 * market, market operatori, mijoz, investor — yo'q (backend `WAREHOUSE_READ_ROLES`).
 */
export const canViewAllWarehouses: Predicate = hasRole("superadmin", "admin", "registrator");
export const canViewWarehouses: Predicate = anyOf(canViewAllWarehouses, managerCan("warehouse"));

/** `warehouseStockWriteScope` qiymati: hamma omborlar. */
export const WAREHOUSE_WRITE_ALL = "*";
/**
 * Ombor QOLDIG'IGA yozish — «Mahsulot qo'shish» (kirim), «Inventarizatsiya», skaner (ega 2026-12-16: «Ha, ruxsat
 * ber» — Bosh ofis omborchilari registrator sifatida ishlaydi). Superadmin, admin — hamma omborlar
 * (`WAREHOUSE_WRITE_ALL`); registrator — faqat O'Z filiali ombori (filial id; begona omborda «Faqat ko'rish» qoladi);
 * qolganlar — `null`. Ombor ochish, tahrirlash, to'xtatish, chegara va qoldiqdan o'chirish — `canManageWarehouses`.
 * Backend `POST warehouses/:id/stock-in | inventory` va `GET warehouses/:id/lookup` registratorni o'z filiali
 * omboriga cheklaydi (begonasi 403).
 */
export const warehouseStockWriteScope = (state: RootState): string | null => {
  if (canManageWarehouses(state)) return WAREHOUSE_WRITE_ALL;
  if (roleOf(state) !== "registrator") return null;
  const branchId = getCurrentBranchId(state);
  return branchId ? String(branchId) : null;
};
/** Shu doira shu omborga yozadimi (`warehouseStockWriteScope` natijasi bilan). */
export const scopeCanWriteWarehouse = (
  scope: string | null,
  warehouse: { branchId?: string | null } | null | undefined,
): boolean =>
  scope === WAREHOUSE_WRITE_ALL || Boolean(scope && warehouse?.branchId && String(warehouse.branchId) === scope);
/** Ombor bo'yicha predikat yasaydi — shuning uchun `can*` emas (`accessRoles.test.ts` jadvali faqat holat predikatlari). */
export const warehouseStockWritable =
  (warehouse: { branchId?: string | null } | null | undefined): Predicate =>
  (state) =>
    scopeCanWriteWarehouse(warehouseStockWriteScope(state), warehouse);

/**
 * Kassa smenasi sozlamalari (kiZgTybn: kartalar qoldig'ini tasdiqlash, rasm, AI kalitlari) — backend
 * `PATCH finance/shift/settings` `@Roles(SUPERADMIN)` bilan AYNAN bir xil. O'qish (GET) yopuvchi rollarga ochiq.
 */
export const canManageShiftSettings: Predicate = hasRole("superadmin");

/**
 * cards1111 — kassa kartalarini boshqarish (qo'shish, tahrirlash, asosiy qilish, faollashtirish, o'chirish,
 * kartalararo o'tkazma, karta ↔ naqd). Backend `POST|PATCH finance/cashbox/cards…` — `@Roles(SUPERADMIN, ADMIN)`
 * bilan AYNAN bir xil. Menejer o'z filiali kartalarini faqat ko'radi (ro'yxat va ko'chirma).
 */
export const canManageCashboxCards: Predicate = hasRole("superadmin", "admin");
/**
 * Kassa kartalari orasida pul ko'chirish — «Kartalararo o'tkazma» va «Karta ↔ Naqd» (`POST finance/cashbox/cards/transfer
 * | convert`) — faqat superadmin/admin (asosiy kassa). P0 63HO6cBU (ega 2026-11-17): FILIAL kassasi naqd/kartaga
 * bo'linmaydi, nomli filial kartalari nofaol — menejerda (ega 2026-11-11 dagi ruxsat bekor) ko'chirish yo'q. Karta
 * qo'shish, tahrirlash, o'chirish — faqat `canManageCashboxCards`.
 */
export const canMoveCashboxCardMoney: Predicate = hasRole("superadmin", "admin");

/**
 * T6 N2 — kassa tarixidagi to'lovni qaytarish va summasini tuzatish («Qaytarish» / «Summani tahrirlash»). Backend
 * `POST finance/history/:id/reverse` va `POST finance/history/:id/correct-amount` — `@Roles(SUPERADMIN)` (servis ham
 * `assertSuperadmin`), `correctable` ham faqat superadmin tafsilotida keladi. Admin va boshqa rollarda tasodifan
 * `correctable` kelsa ham tugma chizilmaydi (ega qarori 2026-11-03).
 */
export const canCorrectPayments: Predicate = hasRole("superadmin");

/**
 * «Maosh to'lash» (ega 2026-12-07, Bepost oqimi) — kassa sahifasidagi tezkor amal va `SalaryPayDialog`. Backend
 * `GET finance/salaries` va `POST finance/salaries/pay` — `@Roles(SUPERADMIN, ADMIN, MANAGER)` bilan AYNAN bir xil:
 * superadmin/admin — Asosiy kassadan (maoshini HQ to'laydigan xodimlar, admin o'ziga ham), menejer — o'z filiali
 * kassasidan (maoshini filial to'laydigan o'z filiali xodimlari; doira tokendan, filial turidan qat'i nazar).
 */
export const canPaySalary: Predicate = hasRole("superadmin", "admin", "manager");

/** «Bank (kassasiz)» maosh to'lovi — faqat superadmin (backend `method: "bank"` boshqa rolga 403). */
export const canPaySalaryByBank: Predicate = hasRole("superadmin");
