import {
  Banknote,
  House,
  Warehouse,
  Plug,
  Send,
  Wrench,
  ShoppingBag,
  Mail,
  Tag,
  Users,
  Map as MapIcon,
  MapPinned,
  Inbox,
  Package,
  Receipt,
  CreditCard,
  Wallet,
  Scale,
  ScrollText,
  Building2,
  Truck,
  Zap,
  PiggyBank,
  HandCoins,
  Sparkles,
  Clock,
  type LucideIcon,
} from "lucide-react";
import type { User } from "../../../entities/user/model/types";

export type UserRole =
  | "admin"
  | "superadmin"
  | "market"
  | "courier"
  | "registrator"
  /**
   * Yangi rollar (ROL-0, ega 2026-10-19). Qobiq kaliti bor, bandlari hali BO'SH: har band o'z sahifasi bilan
   * qo'shiladi (maketdagi to'liq menyu — `design/kit/route-map.json` → `plannedMenu.<rol>`):
   * logist — LG-1/LG-3/LG-4/LG-5, market_operator — MO-2/MO-3, investor — IN-1/IN-2.
   */
  | "logist"
  | "market_operator"
  | "investor";
export type BranchDashboardRole = "manager";
export type SidebarUserRole = UserRole | BranchDashboardRole;

export interface NavItem {
  to: string;
  icon: LucideIcon;
  label: string;
  end?: boolean;
}

export type BranchType = "HQ" | "PICKUP" | "REGIONAL" | "HYBRID";

export const normalizeSidebarRole = (
  role: unknown,
  user?: User | null,
): SidebarUserRole | null => {
  const rawRole =
    typeof role === "string" && role.trim()
      ? role
      : typeof user?.role === "string"
        ? user.role
        : "";
  const normalized = rawRole.trim().toLowerCase();

  if (normalized in SIDEBAR_CONFIG) {
    return normalized as SidebarUserRole;
  }

  return null;
};

/**
 * Barcha roller uchun static navigation configuration
 * Icon'lar component'ga JSX sifatida ishlatiladi
 *
 * Ikonkalar — kanonik (`design/icon-registry.json`, maket `design/kit/roles.json` → `icon`) va YAGONA
 * manba: yon menyu, suriluvchi menyu va pastki menyu ularni shu yerdan oladi (almashtirish xaritasi yo'q).
 * `/payments` — `CreditCard`, kassa `/cash-box` — `Wallet`; «Hududlar» — `Map`, kuryerda `MapPinned`.
 */
export const SIDEBAR_CONFIG: Record<SidebarUserRole, NavItem[]> = {
  superadmin: [
    { to: "/", icon: House, label: "dashboard", end: true },
    { to: "/orders", icon: ShoppingBag, label: "orders" },
    { to: "/new-orders", icon: Inbox, label: "newOrders" },
    { to: "/mails", icon: Mail, label: "mails" },
    // fix3 CODE-21: marshrut guardi (`canViewBatchesPage`/`canViewReturnsPage`)
    // superadminga ochiq edi, lekin menyuda yo'q edi — faqat URL orqali.
    { to: "/batches", icon: Package, label: "batches" },
    // onXzDc5n: «Kuryerdagi buyurtmalar» — 72 soatdan oshgan, 48 soatga yaqin va kuryerlar bo'yicha (kundalik nazorat).
    { to: "/courier-hold", icon: Clock, label: "courierHold" },
    // Ega 2026-11-16: «Qaytarishlar» (/returns) yon menyuda yo'q — «Pochta» da ham bor. Sahifa URL va paket
    // tafsilotidagi «← Qaytarishlar» havolasi orqali ochiladi (superadmin, admin, menejer).
    // Ega 2026-11-16: «Almashtirishlar» (/replacement-returns, lQjt6sKP) yon menyuda yo'q — /orders sarlavhasidagi
    // «Almashtirishlar» tugmasi orqali ochiladi; sahifada «Buyurtmalar» faol (`navSections` ACTIVE_ALIASES_BY_PATH).
    { to: "/products", icon: Tag, label: "products" },
    // yXC91RRx: «Ombor» — viloyat filiallaridagi omborlar (maket `roles.json`, «Ma'lumotnoma», Mahsulotlardan keyin).
    { to: "/warehouses", icon: Warehouse, label: "warehouse" },
    { to: "/all-users", icon: Users, label: "users" },
    { to: "/payments", icon: CreditCard, label: "payments" },
    { to: "/financial-balance", icon: Scale, label: "balance" },
    // F7PWp6cK / T2: «AI yordamchi» — «Moliya» guruhida «Balans» dan keyin (maket `roles.json`). Superadmin doim
    // kiradi; adminda — ruxsat berilgan bo'lsa (ega 2026-11-23).
    { to: "/ai-assistant", icon: Sparkles, label: "aiAssistant" },
    { to: "/regions", icon: MapIcon, label: "regions" },
    // 2026-12-19 (FE-1/2): «Xabar yuborish» — `/notifications/send` ga yo'naltiradi; tablari «Yangi xabar ·
    // Yuborilganlar · SMS · Telegram guruhlari» (`widgets/messaging-tabs`). Avval «Bildirishnoma sozlamalari» nomi
    // bilan faqat Telegram guruhlarini ochardi. Kalit `notifications` maketdagi menyu (`roles.json`) bilan bir xil.
    { to: "/notifications", icon: Send, label: "notifications" },
    { to: "/branches", icon: Building2, label: "branches" },
    { to: "/integrations", icon: Plug, label: "integrations" },
    // Avval menyuda YO'Q edi — faqat URL orqali ochilardi (B2). Marketga to'lov
    // endi FIFO (eng eski buyurtmadan) AVTOMATIK yopadi — qo'lda /settlement
    // formasi ortiqcha edi, menyudan olindi (ish /payments'da).
    { to: "/activity-logs", icon: ScrollText, label: "activityLogs" },
    { to: "/ops", icon: Wrench, label: "ops" },
  ],
  admin: [
    { to: "/", icon: House, label: "dashboard", end: true },
    { to: "/orders", icon: ShoppingBag, label: "orders" },
    { to: "/new-orders", icon: Inbox, label: "newOrders" },
    { to: "/mails", icon: Mail, label: "mails" },
    { to: "/batches", icon: Package, label: "batches" },
    // onXzDc5n: «Kuryerdagi buyurtmalar».
    { to: "/courier-hold", icon: Clock, label: "courierHold" },
    { to: "/products", icon: Tag, label: "products" },
    // yXC91RRx: «Ombor» (maket `roles.json`).
    { to: "/warehouses", icon: Warehouse, label: "warehouse" },
    { to: "/all-users", icon: Users, label: "users" },
    { to: "/payments", icon: CreditCard, label: "payments" },
    { to: "/financial-balance", icon: Scale, label: "balance" },
    // F7PWp6cK (ega 2026-11-23): «AI yordamchi» — superadmin ruxsat bergan adminga. Band faqat `access/me` →
    // `allowed` bo'lsa ko'rinadi (`navSections.ts` → `useNavSections`), javob kelguncha yashirin.
    { to: "/ai-assistant", icon: Sparkles, label: "aiAssistant" },
    { to: "/regions", icon: MapIcon, label: "regions" },
    // Ega 2026-11-02: filial yaratish adminga ham (backend `@Roles(SUPERADMIN, ADMIN)`).
    { to: "/branches", icon: Building2, label: "branches" },
    { to: "/integrations", icon: Plug, label: "integrations" },
    // NG-A (ega NG-S2): Telegram guruhlari adminga ham — maketdagi menyu (`roles.json`, «Tizim» guruhi). 2026-12-19:
    // band «Xabar yuborish» (yuborish, tarix, SMS va Telegram guruhlari — `widgets/messaging-tabs`).
    { to: "/notifications", icon: Send, label: "notifications" },
    { to: "/activity-logs", icon: ScrollText, label: "activityLogs" },
  ],
  market: [
    { to: "/", icon: House, label: "dashboard", end: true },
    { to: "/orders", icon: ShoppingBag, label: "orders" },
    // GykuOz8f: «Qo'shimcha xarajatli buyurtmalar» — «Buyurtmalar» ostida (maket `roles.json`); tasdiqlash / rad etish.
    { to: "/extra-costs", icon: Receipt, label: "extraCosts" },
    { to: "/new-orders", icon: Inbox, label: "newOrders" },
    { to: "/products", icon: Tag, label: "products" },
    { to: "/cash-box", icon: Wallet, label: "payments" },
    // MO-1 (ega 2026-10-19): market o'z operatorlari — `GET /market-operators` (@Roles(MARKET)). Telefonda pastki
    // menyuda yo'q, «Menyu» varag'ida (maket `market-dashboard-mobile-menu`; ega MO-S1).
    { to: "/market-operators", icon: Users, label: "operators" },
  ],
  registrator: [
    { to: "/", icon: House, label: "dashboard", end: true },
    { to: "/dispatch", icon: Truck, label: "dispatch" },
    { to: "/orders", icon: ShoppingBag, label: "orders" },
    { to: "/new-orders", icon: Inbox, label: "newOrders" },
    { to: "/mails", icon: Mail, label: "mails" },
    { to: "/products", icon: Tag, label: "products" },
    // Ombor — faqat ko'rish (ega qarori 2026-10-24, XtcEyQjb): registrator hamma omborlarni ko'radi.
    { to: "/warehouses", icon: Warehouse, label: "warehouse" },
  ],
  courier: [
    { to: "/", icon: House, label: "dashboard", end: true },
    { to: "/orders", icon: ShoppingBag, label: "orders" },
    { to: "/courier-bulk", icon: Zap, label: "quickAction" },
    { to: "/mails", icon: Mail, label: "mails" },
    // GykuOz8f: «Qo'shimcha xarajatli buyurtmalar» — «Buyurtmalar» va «Pochta» ostida (maket `roles.json`), o'zi yozganlari.
    { to: "/extra-costs", icon: Receipt, label: "extraCosts" },
    { to: "/cash-box", icon: Wallet, label: "payments" },
    // Kuryerda «Hududlar» — `MapPinned` (roles.json istisnosi: kuryer o'z hududini ko'radi).
    { to: "/regions", icon: MapPinned, label: "regions" },
  ],
  /**
   * ⚠️ Menejer menyusi ASLIDA bu yerdan olinmaydi — u `MANAGER_MENU_ORDER` dan
   * qobiliyatlar bo'yicha hosil qilinadi (`buildManagerConfig`). Bu yozuv
   * faqat `Record<SidebarUserRole, NavItem[]>` turini qanoatlantirish uchun va
   * filial turi aniqlanmagandagi bazaviy ro'yxatga TENG bo'lishi shart —
   * tenglik testda qulflangan.
   */
  manager: [
    { to: "/branch-dashboard", icon: House, label: "dashboard", end: true },
    { to: "/orders", icon: ShoppingBag, label: "orders" },
    { to: "/extra-costs", icon: Receipt, label: "extraCosts" },
    { to: "/courier-hold", icon: Clock, label: "courierHold" },
    { to: "/products", icon: Tag, label: "products" },
    { to: "/regions", icon: MapIcon, label: "regions" },
  ],
  /**
   * Yangi rollar — bandlari hali yo'q (ROL-0). Menyu bandi faqat sahifasi bilan qo'shiladi (AGENTS): o'z bosh
   * sahifasi kelguncha `/` da 403 (`routes.tsx` → `DashboardEntry`), shuning uchun bo'sh menyu admin
   * havolalarini (hammasi 403) ko'rsatmaydi. Logist moliyadan butunlay yopiq (ega LG-S1) — bu yerga hech qachon
   * `/payments`, `/cash-box`, `/financial-balance` qo'shilmaydi.
   */
  // LG-1: bosh sahifa (o'z viloyatlari, pulsiz); LG-3: «Hududlar» (o'z viloyati — tumanlar va kuryerlar, pulsiz).
  // Qolgan bandlar — LG-4 (Buyurtmalar), LG-5 (Pochta, Paketlar, Kuryerlar): `route-map.json` → `plannedMenu.logist`.
  // Maket tartibi: Bosh sahifa · Buyurtmalar · Pochta · Paketlar · Kuryerlar · Hududlar — «Hududlar» oxirida qoladi.
  logist: [
    { to: "/", icon: House, label: "dashboard", end: true },
    { to: "/regions", icon: MapIcon, label: "regions" },
  ],
  /**
   * MO-2 (ega 2026-10-19): bosh sahifa (market bosh sahifasi operator rejimida), mahsulotlar (faqat ko'rish, MH-1) va
   * «Daromadim» (o'z stavkasi). MO-3: «Buyurtmalar» (o'z marketi, faqat ko'rish va Excel) va «Buyurtma yaratish»
   * (`/new-orders` → `/new-orders/create`, faqat «AI bilan»; yorlig'i rolga xos — `navSections.ts`).
   * Kassa/to'lov bandlari qo'shilmaydi — operatorda moliya ruxsati yo'q, o'z hisobi faqat «Daromadim» da.
   */
  market_operator: [
    { to: "/", icon: House, label: "dashboard", end: true },
    { to: "/orders", icon: ShoppingBag, label: "orders" },
    // GykuOz8f: «Qo'shimcha xarajatli buyurtmalar» — o'z marketi, faqat ko'rish (telefonda — /orders sarlavhasidagi havola).
    { to: "/extra-costs", icon: Receipt, label: "extraCosts" },
    { to: "/new-orders", icon: Inbox, label: "newOrders" },
    { to: "/products", icon: Tag, label: "products" },
    { to: "/my-earnings", icon: Banknote, label: "earnings" },
  ],
  /**
   * IN-1 / IN-2 (vpKijXce): investor kabineti — `/` (`DashboardEntry` → `InvestorDashboardPage`), «Investitsiyalar»
   * (`/investments`) va «Foyda tarixi» (`/profits`) — maket `roles.json` → investor.menu (ikonkalar PiggyBank,
   * HandCoins). Moliya/kassa sahifalari bu yerga qo'shilmaydi — investor faqat o'z investitsiyasi va foydasini ko'radi.
   */
  investor: [
    { to: "/", icon: House, label: "dashboard", end: true },
    { to: "/investments", icon: PiggyBank, label: "investments" },
    { to: "/profits", icon: HandCoins, label: "profits" },
  ],
};

/**
 * ═══════════════ MENEJER QOBILIYATLARI ═══════════════
 *
 * Avval menejer uchun TO'RTTA qo'lda yozilgan menyu ro'yxati bor edi
 * (REGIONAL / PICKUP / HYBRID / HQ). Ikki muammosi bor edi:
 *
 *   1. HYBRID aynan REGIONAL ∪ PICKUP ga teng edi — ya'ni uchinchi ro'yxat
 *      ortiqcha nusxa. REGIONAL ga band qo'shilsa, HYBRID ga ham qo'lda
 *      qo'shish kerak edi; unutilsa ikkisi jimgina ajralib ketardi.
 *   2. Ro'yxat KIRISH HUQUQINI ham belgilaydi (`routes.tsx` guardlari),
 *      shuning uchun ro'yxatdagi tasodifiy farq = ruxsat xatosi.
 *
 * Endi manba bitta: filial turi → QOBILIYATLAR to'plami. Menyu ham, guard ham
 * shundan hosil bo'ladi. HYBRID alohida ro'yxat emas — u shunchaki ikkala
 * qobiliyatga ega.
 */
export type ManagerCapability =
  /** Jo'natish yo'nalishi: kuryerga berish, tezkor amal. */
  | 'dispatch'
  /** Qabul yo'nalishi: buyurtma qabuli, paketlar, qaytarishlar. */
  | 'intake'
  /** Pochta ro'yxati. */
  | 'mails'
  /** Kassa. */
  | 'finance'
  /** Filial xodimlari. */
  | 'staff'
  /**
   * yXC91RRx: o'z filiali omborini ko'rish (faqat o'qish). Ombor faqat viloyat filialida (REGIONAL, HYBRID) ochiladi
   * (backend `POST /warehouses` boshqa turni rad etadi) — HQ va PICKUP menejerida band yo'q.
   */
  | 'warehouse';

export const MANAGER_CAPABILITIES: Record<BranchType, ManagerCapability[]> = {
  REGIONAL: ['dispatch', 'mails', 'finance', 'staff', 'warehouse'],
  // `staff` 2026-10-06 da QO'SHILDI (pastdagi HQ izohiga qarang).
  PICKUP: ['intake', 'staff'],
  // HYBRID = REGIONAL ∪ PICKUP — qo'lda emas, hisoblab chiqariladi.
  HYBRID: ['dispatch', 'intake', 'mails', 'finance', 'staff', 'warehouse'],
  /**
   * HQ markaziy filial: pochta va kassa avvaldan bor edi; `intake` 2026-09-10
   * da QO'SHILDI — hamkordan (BeePost) kelgan posilkalarni aynan HQ qabul
   * qiladi, shuning uchun HQ menejeri qabul ekranini ko'rishi kerak.
   *
   * `staff` 2026-10-06 da QO'SHILDI (HQ va PICKUP ga) — backend endi HAR QANDAY
   * menejerga xodimlar ro'yxatini qaytaradi (KQINMdeQ, 2026-11-17: tahrir —
   * HOZIR o'z filialidagi kuryer va ro'yxatchi, kim yaratganidan qat'i nazar),
   * shuning uchun har bir menejer "Xodimlar" bandini ko'rishi kerak.
   * REGIONAL/HYBRID da allaqachon bor edi.
   */
  HQ: ['intake', 'mails', 'finance', 'staff'],
};

/**
 * Menyu bandlarining KANONIK tartibi.
 *
 * Tartib ataylab bitta joyda: har bir filial turi shu ro'yxatdan o'ziga
 * tegishlisini FILTRLAB oladi. Shu sababli ikki filial turi orasida tartib
 * hech qachon farq qilmaydi.
 *
 * `null` qobiliyat = bazaviy band, hamma menejerda bor.
 */
const MANAGER_MENU_ORDER: { item: NavItem; capability: ManagerCapability | null }[] = [
  { item: { to: "/branch-dashboard", icon: House, label: "dashboard", end: true }, capability: null },
  { item: { to: "/dispatch", icon: Truck, label: "dispatch" }, capability: 'dispatch' },
  { item: { to: "/orders", icon: ShoppingBag, label: "orders" }, capability: null },
  { item: { to: "/courier-bulk", icon: Zap, label: "quickAction" }, capability: 'dispatch' },
  { item: { to: "/new-orders", icon: Inbox, label: "newOrders" }, capability: 'intake' },
  { item: { to: "/mails", icon: Mail, label: "mails" }, capability: 'mails' },
  // GykuOz8f: «Qo'shimcha xarajatli buyurtmalar» — «Buyurtmalar» / «Pochta» ostida, har filial turida (o'z filiali
  // kuryerlari va o'zi yozgan xarajatlar).
  { item: { to: "/extra-costs", icon: Receipt, label: "extraCosts" }, capability: null },
  // onXzDc5n: «Kuryerdagi buyurtmalar» — har filial turida (o'z filiali; backend doirani tokendan oladi).
  { item: { to: "/courier-hold", icon: Clock, label: "courierHold" }, capability: null },
  { item: { to: "/batches", icon: Package, label: "batches" }, capability: 'intake' },
  // Mahsulotlar — menejer filiali uchun mahsulot qo'sha oladi (registrator
  // menyusidagidek shartsiz; backend POST /product MANAGER ga ruxsat beradi).
  { item: { to: "/products", icon: Tag, label: "products" }, capability: null },
  // yXC91RRx: o'z filiali ombori — faqat ko'rish (`/warehouses` menejerni o'z omboriga olib boradi).
  { item: { to: "/warehouses", icon: Warehouse, label: "warehouse" }, capability: 'warehouse' },
  { item: { to: "/all-users", icon: Users, label: "users" }, capability: 'staff' },
  { item: { to: "/payments", icon: CreditCard, label: "payments" }, capability: 'finance' },
  { item: { to: "/regions", icon: MapIcon, label: "regions" }, capability: null },
];

/**
 * Menejerning qobiliyatlari.
 *
 * ⚠️ Filial turi ANIQLANMASA bo'sh to'plam qaytadi — ya'ni menejer faqat
 * bazaviy bandlarni ko'radi. Bu ATAYLAB: noma'lum filialga kengroq huquq
 * berishdan ko'ra torroq berish xavfsiz. Foydalanuvchi sababni bilishi uchun
 * sidebar ogohlantirish ko'rsatadi (`hasUnknownBranchType`).
 */
export const getManagerCapabilities = (
  user?: User | null,
): ManagerCapability[] => {
  const branchType = getUserBranchType(user);
  return branchType ? MANAGER_CAPABILITIES[branchType] : [];
};

export const managerHasCapability = (
  user: User | null | undefined,
  capability: ManagerCapability,
): boolean => getManagerCapabilities(user).includes(capability);

/** Menejer roli, lekin filial turi aniqlanmagan — menyu qisqarib qoladi. */
export const hasUnknownBranchType = (
  role: SidebarUserRole | string | null | undefined,
  user?: User | null,
): boolean =>
  normalizeSidebarRole(role, user) === "manager" && getUserBranchType(user) === null;

const buildManagerConfig = (user?: User | null): NavItem[] => {
  const capabilities = getManagerCapabilities(user);
  return MANAGER_MENU_ORDER.filter(
    ({ capability }) => capability === null || capabilities.includes(capability),
  ).map(({ item }) => item);
};

const toBranchType = (value: unknown): BranchType | null => {
  if (typeof value !== "string") return null;
  const normalized = value.toUpperCase();
  if (
    normalized === "HQ" ||
    normalized === "PICKUP" ||
    normalized === "REGIONAL" ||
    normalized === "HYBRID"
  ) {
    return normalized;
  }
  return null;
};

export const getUserBranchType = (user: User | null | undefined): BranchType | null => {
  if (!user || typeof user !== "object") return null;

  const rawUser = user as User & {
    branch_type?: string | null;
    branch?: {
      type?: string | null;
      branch_type?: string | null;
      branch?: { type?: string | null; branch_type?: string | null } | null;
    } | null;
  };

  return (
    toBranchType(rawUser.branch?.branch?.type) ??
    toBranchType(rawUser.branch?.branch?.branch_type) ??
    toBranchType(rawUser.branch?.type) ??
    toBranchType(rawUser.branch?.branch_type) ??
    toBranchType(rawUser.branch_type) ??
    null
  );
};

/**
 * Registrator `/dispatch` (buyurtmani o'z filiali kuryeriga berish) sahifasini
 * ko'radimi — menyu ham, marshrut guardi ham (`access.ts` →
 * `canViewDispatchPage`) shu funksiyadan foydalanadi.
 *
 * - Kuryeri bor filiallar — ha: HQ, REGIONAL, HYBRID. HQ 2026-10-01 da
 *   QO'SHILDI: HQ registratori HQ kuryerlariga buyurtma beradi (backend
 *   POST /orders/assign-to-courier buni allaqachon qo'llaydi).
 * - PICKUP — yo'q (fix3 CODE-21): PICKUP filialda kuryer bo'lmaydi (backend
 *   kuryerni faqat HQ/REGIONAL/HYBRID ga biriktiradi), sahifa bo'sh ro'yxat
 *   bilan ochilardi. PICKUP menejerida ham `dispatch` qobiliyati yo'q.
 * - Filial turi aniqlanmasa — yo'q (marshrut guardi avval ham rad etardi).
 *
 * ⚠️ `access.ts` da emas, shu yerda: `access.ts` bu faylni import qiladi —
 * import halqasi bo'lmasligi uchun.
 */
const COURIER_HOST_BRANCH_TYPES: ReadonlySet<BranchType> = new Set<BranchType>([
  "HQ",
  "REGIONAL",
  "HYBRID",
]);

export const registratorCanDispatch = (user: User | null | undefined): boolean => {
  const branchType = getUserBranchType(user);
  return branchType !== null && COURIER_HOST_BRANCH_TYPES.has(branchType);
};

/**
 * ═══════════════ B1 — MENYU GURUHLARI ═══════════════
 *
 * Sidebar 14 bandgacha cho'zilgan TEKIS ro'yxat edi: operator kerakli bandni
 * topish uchun hammasini ko'zdan kechirishi kerak edi, chunki kundalik ish,
 * ma'lumotnoma va tizim sozlamalari bir darajada turardi.
 *
 * ⚠️ Guruhlash faqat B0 dan KEYIN mumkin bo'ldi. Avval marshrut guardlari
 * menyudan hosil bo'lardi (`canViewSidebarPath`), ya'ni bandni ko'chirish yoki
 * qayta tartiblash sahifani yopib qo'yardi. Endi ruxsat `app/lib/access.ts`
 * da alohida, shuning uchun bu yerda faqat KO'RINISH o'zgaradi.
 *
 * `to` qiymatlari TEGILMAYDI — marshrutlar o'sha-o'sha.
 */
export type SidebarGroupId =
  | 'work'
  | 'finance'
  | 'directory'
  | 'integrations'
  | 'system';

/** Guruhlar chiqish tartibi — kundalik ishdan tizim sozlamalari tomon. */
export const SIDEBAR_GROUP_ORDER: SidebarGroupId[] = [
  'work',
  'finance',
  'directory',
  'integrations',
  'system',
];

/**
 * Yo'l → guruh.
 *
 * Bu yerda YO'Q yo'l guruhsiz qoladi va ro'yxat oxirida ko'rinadi — jimgina
 * yo'qolmaydi. Testda har bir rol konfiguratsiyasidagi barcha yo'l qamralgani
 * tekshiriladi.
 */
export const SIDEBAR_GROUP_BY_PATH: Record<string, SidebarGroupId> = {
  // Kundalik ish
  "/orders": 'work',
  "/new-orders": 'work',
  "/mails": 'work',
  "/dispatch": 'work',
  "/courier-bulk": 'work',
  "/batches": 'work',
  // GykuOz8f: qo'shimcha xarajatli buyurtmalar.
  "/extra-costs": 'work',
  // onXzDc5n: kuryerdagi buyurtmalar.
  "/courier-hold": 'work',
  // Moliya
  "/payments": 'finance',
  "/cash-box": 'finance',
  "/financial-balance": 'finance',
  "/ai-assistant": 'finance',
  // IN-1/IN-2: investor kabineti ro'yxatlari — Moliya guruhida (investor menyusi qisqa — guruh sarlavhasi chiqmaydi).
  "/investments": 'finance',
  "/profits": 'finance',
  // MO-2: market operatorining «Daromadim» sahifasi.
  "/my-earnings": 'finance',
  // Ma'lumotnoma
  "/products": 'directory',
  // yXC91RRx: «Ombor» — maketda «Ma'lumotnoma» guruhida, Mahsulotlardan keyin.
  "/warehouses": 'directory',
  "/all-users": 'directory',
  "/branches": 'directory',
  "/regions": 'directory',
  "/market-operators": 'directory',
  // Integratsiyalar — barcha tashqi ulanishlar bir uyda (B3). Eski `/partners`, `/integrations/partners`
  // sahifalari olindi (Dj70iDbD): hamkor amallari va webhook jurnali `/integrations` konsolida.
  "/integrations": 'integrations',
  // Tizim
  "/notifications": 'system',
  "/ops": 'system',
  "/activity-logs": 'system',
};

/** Boshqaruv paneli guruhga kirmaydi — u doim eng tepada, yakka turadi. */
const STANDALONE_PATHS = new Set(["/", "/branch-dashboard"]);

/**
 * Guruh sarlavhalari shu chegaradan KEYIN ko'rsatiladi.
 *
 * Sabab: kuryer yoki market 6 bandli menyuga ega — ular ustiga to'rtta
 * sarlavha qo'yish yordam bermaydi, aksincha shovqin qo'shadi. Guruhlash
 * uzun menyularda (admin 14, superadmin 16, HYBRID menejer 11) foyda beradi.
 */
export const SIDEBAR_GROUPING_THRESHOLD = 7;

export interface SidebarGroup {
  /** `null` — guruhsiz (boshqaruv paneli yoki qisqa menyu). */
  id: SidebarGroupId | null;
  items: NavItem[];
}

/**
 * Rolga mos menyuni guruhlarga ajratadi.
 *
 * Guruh ichidagi tartib rol konfiguratsiyasidan olinadi — ya'ni odam
 * o'rgangan ketma-ketlik saqlanadi, faqat ustiga sarlavha qo'shiladi.
 */
export const getSidebarGroupsForUser = (
  role: SidebarUserRole | string | null | undefined,
  user?: User | null,
): SidebarGroup[] => {
  const items = getSidebarConfigForUser(role, user);
  if (!items.length) return [];

  const standalone = items.filter((item) => STANDALONE_PATHS.has(item.to));
  const rest = items.filter((item) => !STANDALONE_PATHS.has(item.to));

  // Qisqa menyu — guruhsiz, avvalgidek tekis.
  if (items.length <= SIDEBAR_GROUPING_THRESHOLD) {
    return [{ id: null, items }];
  }

  const groups: SidebarGroup[] = [];
  if (standalone.length) groups.push({ id: null, items: standalone });

  for (const groupId of SIDEBAR_GROUP_ORDER) {
    const groupItems = rest.filter(
      (item) => SIDEBAR_GROUP_BY_PATH[item.to] === groupId,
    );
    if (groupItems.length) groups.push({ id: groupId, items: groupItems });
  }

  // Guruhga biriktirilmagan bandlar — oxirida, lekin YO'QOLMAYDI.
  const ungrouped = rest.filter((item) => !SIDEBAR_GROUP_BY_PATH[item.to]);
  if (ungrouped.length) groups.push({ id: null, items: ungrouped });

  return groups;
};

export const getSidebarConfigForUser = (
  role: SidebarUserRole | string | null | undefined,
  user?: User | null,
): NavItem[] => {
  const normalizedRole = normalizeSidebarRole(role, user);
  if (!normalizedRole) return [];

  if (normalizedRole === "manager") {
    return buildManagerConfig(user);
  }

  // Menyu va marshrut guardi bitta qoidadan: `registratorCanDispatch`.
  if (normalizedRole === "registrator" && !registratorCanDispatch(user)) {
    return SIDEBAR_CONFIG.registrator.filter((item) => item.to !== "/dispatch");
  }

  return SIDEBAR_CONFIG[normalizedRole];
};
