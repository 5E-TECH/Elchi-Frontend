export type UserRole =
  | "admin"
  | "manager"
  | "registrator"
  | "marketing"
  | "operator"
  | "courier"
  | "market"
  | "superadmin"
  | "customer"
  // Backend `Roles` (libs/common/enums): yangi rollar — logist (dzyVftBx), market operatori, investor
  // va filial hisobi (`branch`, faqat yorliq). Ularning qobig'i `menuConfig.tsx` da (ROL-0).
  | "logist"
  | "market_operator"
  | "investor"
  | "branch";

export type UserStatus = "active" | "inactive" | "blocked";

/** (2026-12-07) Maoshni kim to'laydi; `null` (alohida) — avtomatik. */
export type SalaryPayer = "hq" | "branch";

/**
 * (2026-12-07) Yaratishdagi maosh shartlari. Ega qarori: maosh, to'lov kuni va «Maoshni kim to'laydi» — faqat
 * superadmin (admin/menejer `salary > 0` yoki `salary_payer` yuborsa — 403). `hired_at` — har yaratuvchi (bo'lmasa
 * bugun, Toshkent); superadmin bo'lmaganda to'lov kuni backend'da `hired_at` kunidan olinadi.
 */
export interface CreateUserSalaryTermsFields {
  /** Ishga kirgan sana `YYYY-MM-DD` (2000-01-01 … bugun + 62 kun). */
  hired_at?: string;
  /** Faqat superadmin, faqat filialda ishlay oladigan rollar (kuryer, menejer, ro'yxatchi); `null` — avtomatik. */
  salary_payer?: SalaryPayer | null;
}

export type ExpenseProofCondition =
  | "sell_any"
  | "sell_extra_cost"
  | "sell_zero_total"
  | "cancel_any"
  | "cancel_extra_cost"
  | "cancel_zero_total"
  // 2026-11-16 (Dilshod): faqat qisman sotishda (soni yoki narxi kamaytirilib); to'liq sotuvga ta'sir qilmaydi.
  | "partly_sell";

export interface OrderItem {
  id: string;
  product_id: string;
  order_id: string;
  quantity: number;
  createdAt: string;
  updatedAt: string;
}

export interface Order {
  id: string;
  market_id: string;
  customer_id: string;
  product_quantity: number;
  where_deliver: "home" | "center";
  total_price: number;
  to_be_paid: number;
  paid_amount: number;
  status: string;
  comment: string | null;
  district_id: string;
  region_id: string;
  createdAt: string;
  updatedAt: string;
  items?: OrderItem[];
}

// Region ma'lumotlari (courier uchun)
export interface Region {
  id: string;
  name: string;
  sato_code: string;
  createdAt: string;
  updatedAt: string;
}

// Backend dan kelgan user ma'lumotlari
export interface User {
  id: string;
  name: string; // Backend: name
  phone_number: string; // Backend: phone_number
  username: string;
  role: UserRole;
  status: UserStatus;
  salary: number;
  payment_day: string | null;
  /**
   * (2026-12-07) Ishga kirgan sana `YYYY-MM-DD` (migratsiya 279). Eski xodimlarda `null`; maosh maydonlari yashirin
   * rollarda (kuryer o'z buyurtmasida va h.k.) kalit kelmaydi.
   */
  hired_at?: string | null;
  /**
   * (2026-12-07) Maoshni kim to'laydi: `hq` | `branch`; `null` — avtomatik (hamkor filial xodimi → filial, qolgani →
   * HQ). Faqat superadmin o'zgartiradi.
   */
  salary_payer?: SalaryPayer | null;
  createdAt: string;
  updatedAt: string;
  is_deleted: boolean;
  tariff_home: number | null;
  tariff_center: number | null;
  add_order?: boolean;
  can_add_extra_cost?: boolean;
  can_sell_cancel?: boolean;
  /**
   * (Bot kassir yordamchisi, ega 2026-12-07) Admin/superadmin Telegram botida AI kassir yordamchisidan foydalana
   * oladimi (`GET /users/:id`; sukut `false`). Faqat superadmin o'zgartiradi — `PATCH /users/:id`.
   */
  bot_cashier_enabled?: boolean;
  cancelled_handover_qr_required?: boolean;
  /** Market bo'yicha qo'shimcha xarajat (w2bDrE3i): yangi market — yopiq, eski marketlar — ochiq. */
  extra_cost_enabled?: boolean;
  extra_cost_requires_approval?: boolean;
  /** (ega 2026-12-24) Qo'shimcha xarajatni kim qoplaydi: `true` — Pochta, aks holda marketning o'zi (sukut). */
  extra_cost_paid_by_post?: boolean;
  /** Market kassasi qarzga ishlaydimi: yoqilsa marketga qarzdan ortiq to'lash mumkin (sukut — o'chiq). */
  cashbox_debt_enabled?: boolean;
  /**
   * (2026-12-11) Market «Tasdiqlangan summa» ko'rinadimi (sukut — yoqiq). O'chiq bo'lsa market bosh sahifasida va
   * HQ market kartasida «Tasdiqlangan» yo'q. Muddat — sotgan filialniki (`Branch.sale_confirm_hours`, bo'sh — 48).
   */
  sale_confirm_enabled?: boolean;
  /**
   * (2026-11-12) Market «Qo'shimcha raqam»: yoqiq bo'lsa chekdagi «Muammo bo'lsa» qatorida `problem_phone`
   * (`+998XXXXXXXXX`) chiqadi; o'chiq (sukut) — hozirgi raqam (viloyat logisti yoki umumiy raqam).
   */
  problem_phone_enabled?: boolean;
  problem_phone?: string | null;
  expense_proof_conditions?: ExpenseProofCondition[] | null;
  /**
   * Shaxsiy Telegram botga ulanganmi (td89SKXQ). Backend xom `telegram_id` ni
   * qaytarmaydi — faqat shu holat; `telegram_username` va `telegram_linked_at`
   * esa ulangan bo'lsa keladi (`GET /auth/my-profile`).
   */
  telegram_linked?: boolean;
  telegram_username?: string | null;
  telegram_linked_at?: string | null;
  /**
   * (ysBqD9Nx) Market Telegram GURUHIDAGI buyurtma kartalarida mijoz ismi va telefoni ko'rinadimi.
   * Backend sukuti `true`; `false` — ism yashirin, telefon niqoblangan. Faqat market qatorida.
   */
  tg_group_show_customer_pii?: boolean;
  default_tariff: "home" | "center";
  /** NFiXfmq6: market AI buyurtma narxi (so'm). `null` / yo'q — global narx (sukut ko'rsatilmaydi, FY-S5). */
  ai_price_per_order?: number | string | null;
  /**
   * yXC91RRx: market «Ombordan buyurtma yaratish» kaliti (sukut `false`; faqat superadmin/admin o'zgartiradi —
   * `PATCH /markets/:id/warehouse-order`). Faqat market qatorida.
   */
  can_order_from_warehouse?: boolean;
  region_id?: string | null;
  region?: Region | null;
  /** DtKKY0V8 / YEThmZBn — kuryer tumani (`GET /users/:id`, `GET /users`); tumansiz — `null`. */
  district_id?: string | number | null;
  /**
   * MO-2: market operatori qaysi marketga biriktirilgan (`GET auth/my-profile` → `market_id`; market nomi kelmaydi —
   * N13). Boshqa rollarda yo'q yoki `null`.
   */
  market_id?: string | number | null;
  /**
   * MO-2: market operatorining komissiyasi (`my-profile`, identity `User.commission_*`): `percent` — sotilgan
   * buyurtma narxidan foiz, `fixed` — har sotuvga so'm. Turi `null` yoki qiymati 0 — daromad yozilmaydi.
   * `numeric(14,2)` — qiymat son yoki matn bo'lib kelishi mumkin.
   */
  commission_type?: "percent" | "fixed" | null;
  commission_value?: number | string | null;
  /**
   * XtcEyQjb: market operatori «Ombordagi qoldiq» ni ko'radimi (`GET /auth/my-profile`; market har operatorga alohida
   * yoqadi, sukut `false`). Boshqa rollarda yo'q.
   */
  can_view_warehouse_stock?: boolean;
  /**
   * kGIjOciz (backend 914ff57, prod): foydalanuvchi biriktirilgan filial (`branch_users` dan) — kuryer, menejer,
   * registrator, filial xodimi; boshqalarda yoki filial xizmati javob bermasa `null`.
   */
  branch_id?: string | number | null;
  branch?: { id: string | number; name: string } | null;
  /**
   * KQINMdeQ: so'rovchi shu foydalanuvchini `PATCH /users/:id` (tahrir oynasi, parol SMS) bilan boshqara oladimi —
   * `GET /users/:id` va `GET /users` qatorlarida. Superadmin — hammasi; admin — o'zi va admin/superadmin
   * bo'lmaganlar; menejer — o'zi va HOZIR o'z filialidagi kuryer/ro'yxatchi (`created_by` emas). Eski backend'da yo'q
   * (`undefined`) — UI zaxira qoidaga tushadi. Faqat ko'rsatish uchun: backend har so'rovda qayta tekshiradi.
   */
  can_manage?: boolean;
  /** x6IO746K: market operatori marketi (`GET /users`, `/users/:id`); boshqa rollarda yo'q. */
  market?: { id: string | number; name: string; add_order?: boolean } | null;
  /**
   * pe71yf8L: faqat `market` va `market_operator` qatorlarida (`GET /users`, `GET /users/:id`; SA / admin /
   * menejer). `is_online` — kamida bitta realtime ulanish (yoki oxirgisi 45 s dan kam oldin uzilgan);
   * `last_login_at` — oxirgi kirish, `last_seen_at` — oxirgi faollik (ISO; hech kirmagan — `null`; faollik xizmati
   * javob bermasa kalitlar yo'q). Boshqa rollarda kalit yo'q.
   */
  is_online?: boolean;
  last_login_at?: string | null;
  last_seen_at?: string | null;
  avatar?: string;
  balance?: number;
  orders?: Order[];
}

export interface UserStats {
  total: number;
  markets: number;
  employees: number;
}

// Backend response strukturasi
export interface UserListResponse {
  success: boolean;
  data: {
    items: User[];
    meta: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
      totalMarket?: number;
      totalEmployees?: number;
      totalUsers?: number;
    };
  };
}

// ==================== PASSWORD MODE (aidsxJ2H) ====================

/**
 * aidsxJ2H: yaratishda parolni qanday berish. `generate_sms` (backend sukuti) — tizim 12 belgili tasodifiy parol
 * yaratadi va telefonga SMS qiladi, `password` YUBORILMAYDI (400), `must_change_password` doim `true` (`false` — 400).
 * `manual` — `password` majburiy, SMS yo'q, `must_change_password` ixtiyoriy.
 */
export type PasswordMode = "generate_sms" | "manual";

/** Barcha yaratish so'rovlaridagi parol maydonlari (`POST /admins|registrators|logists|couriers|managers|markets`). */
export interface CreateUserPasswordFields {
  password_mode?: PasswordMode;
  /** Faqat `manual` da. */
  password?: string;
  /** Faqat `manual` da (`generate_sms` da yuborilmaydi — doim `true`). */
  must_change_password?: boolean;
}

/** Vaqtinchalik parol SMS'ining yetkazish holati (`password_sms.status`). */
export type PasswordSmsStatus = "pending" | "sent" | "delivered" | "failed";

/**
 * Yaratish / `resend-sms` / `sms-status` javobidagi `password_sms` (PAROL YO'Q). `failure_reason` — mashina kodi
 * (`sms_disabled`, `daily_cap_exceeded`, `provider_not_configured`, `invalid_phone`, `template_error`,
 * `notification_unavailable`, `provider_rejected`, `provider_unavailable`, `not_delivered`, `staging_blocked`),
 * `failure_message` — o'zbekcha sabab.
 */
export interface PasswordSms {
  status: PasswordSmsStatus;
  failure_reason: string | null;
  failure_message: string | null;
  requested_at: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  resend_available_at: string | null;
  resends_left_today: number | null;
}

// ==================== CREATE ADMIN ====================

// Admin yaratish uchun request body. (2026-12-07) Maosh va to'lov kuni — faqat superadmin yuboradi (boshqasi
// yubormaydi — maoshni keyin superadmin belgilaydi); «Maoshni kim to'laydi» adminda yo'q (doim HQ).
export interface CreateAdminRequest extends CreateUserPasswordFields, Pick<CreateUserSalaryTermsFields, "hired_at"> {
  name: string; // Admin ismi
  phone_number: string; // Telefon raqam (+998...)
  salary?: number; // Maosh (so'm), faqat superadmin
  payment_day?: number; // To'lov kuni (1-30), faqat superadmin
}

export interface CreateRegistratorRequest extends CreateAdminRequest, CreateUserSalaryTermsFields {
  branch_id: string;
}

export interface CreateManagerRequest extends CreateUserPasswordFields, CreateUserSalaryTermsFields {
  name: string;
  phone_number: string;
  salary?: number;
  payment_day?: number;
  tariff_home?: number;
  tariff_center?: number;
  branch_id: string;
}

// Admin yaratish response
export interface CreateAdminResponse {
  success: boolean;
  data: User; // Yaratilgan admin ma'lumotlari
}

// ==================== CREATE MARKET ====================

// Market yaratish uchun request body
export interface CreateMarketRequest extends CreateUserPasswordFields {
  name: string; // Market nomi
  phone_number: string; // Telefon (+998...)
  username: string; // Username
  tariff_home: number; // Uyga tarif (so'm)
  tariff_center: number; // Markazga tarif (so'm)
  default_tariff: "address" | "center"; // Asosiy tarif turi
}

// Market yaratish response
export interface CreateMarketResponse {
  success: boolean;
  data: User;
}

// ==================== CREATE COURIER ====================

// `region_id` yo'q: gateway `CreateCourierRequestDto` da bu maydon yo'q (400 «should not exist») — kuryer hududi
// filial biriktiruvidan keladi (LG-2 tozalash).
export interface CreateCourierRequest extends CreateUserPasswordFields, CreateUserSalaryTermsFields {
  branch_id?: string;
  name: string; // Kuryer ismi
  phone_number: string; // Telefon (+998...)
  salary?: number;
  payment_day?: number;
  tariff_home?: number; // Uyga tarif (so'm)
  tariff_center?: number; // Markazga tarif (so'm)
  /** DtKKY0V8 — tuman (raqamli satr): mavjud va kuryer viloyatiga tegishli; yo'q / `null` — tumansiz. */
  district_id?: string | null;
}

// ==================== CREATE LOGIST ====================

/**
 * `POST /logists` (superadmin, admin; dzyVftBx) — admin naqshi: ism, telefon, parol, ishga kirgan sana; maosh va
 * to'lov kuni — faqat superadmin (2026-12-07). `branch_id` yo'q — logist filialga biriktirilmaydi, viloyatlar
 * `POST /region/logist/bulk` bilan; «Maoshni kim to'laydi» ham yo'q (doim HQ).
 */
export interface CreateLogistRequest extends CreateUserPasswordFields, Pick<CreateUserSalaryTermsFields, "hired_at"> {
  name: string;
  phone_number: string;
  salary?: number;
  payment_day?: number;
}

// ==================== CREATE INVESTOR ====================

/**
 * `POST /investor-users` (superadmin, admin; BeePost `POST /users/investor` naqshi) — faqat kirish: ism, telefon,
 * parol. Backend shu telefondagi investor yozuvini loginga bog'laydi (yo'q bo'lsa yaratadi): javob `data.investor`.
 * Boshlang'ich kapital — alohida `POST /investments`.
 */
export interface CreateInvestorUserRequest extends CreateUserPasswordFields {
  name: string;
  phone_number: string;
  /** «Ulush (%)» — 0..100, ko'pi bilan 2 kasr; investor yozuviga saqlanadi. */
  share_percent?: number;
  /** Investor turi: `net` — sof foydadan (sukut), `gross` — daromaddan, `fixed` — belgilangan oylik to'lov. */
  profit_basis?: "net" | "gross" | "fixed";
  /** `fixed`: oyiga summa (so'm) — `monthly_percent` bilan bittasi. */
  monthly_amount?: number;
  /** `fixed`: oyiga kiritilgan kapitalning foizi. */
  monthly_percent?: number;
  /** «Investorlik sanasi» `YYYY-MM-DD` — ulush shu kundan hisoblanadi. */
  share_started_at?: string;
}

// ==================== USER DETAIL ====================

export interface UserDetailResponse {
  success: boolean;
  data: User;
}

// ==================== UPDATE USER ====================

export interface UpdateUserRequest {
  name?: string;
  phone_number?: string;
  username?: string;
  password?: string;
  /**
   * aidsxJ2H: O'Z parolini almashtirishda (`PATCH /auth/my-profile`, o'zini `PATCH /users/:id`) `password` bilan
   * MAJBURIY — joriy parol (yo'q — 400 `OLD_PASSWORD_REQUIRED`, noto'g'ri — 400 `OLD_PASSWORD_INVALID`).
   * Admin boshqa foydalanuvchi parolini o'rnatganda yuborilmaydi.
   */
  old_password?: string;
  status?: UserStatus;
  /**
   * (2026-12-07) Maosh shartlari — `salary`, `payment_day`, `hired_at`, `salary_payer`: QIYMATI o'zgarsa faqat
   * superadmin (boshqasiga 403; o'zgarmagan qiymatni qayta yuborish mumkin). Forma faqat o'zgarganini yuboradi.
   */
  salary?: number;
  payment_day?: number;
  /** Ishga kirgan sana `YYYY-MM-DD` (2000-01-01 … bugun + 62 kun); tozalab bo'lmaydi. */
  hired_at?: string;
  /** `null` — avtomatik. */
  salary_payer?: SalaryPayer | null;
  /** Maosh o'zgarishi sababi (≤ 500) — maosh tarixiga yoziladi; faqat maosh sharti o'zgarganda yuboriladi. */
  salary_change_reason?: string;
  tariff_home?: number;
  tariff_center?: number;
  add_order?: boolean;
  can_add_extra_cost?: boolean;
  can_sell_cancel?: boolean;
  /**
   * Telegram kassir yordamchisi (`UpdateAdminRequestDto.bot_cashier_enabled`): faqat SUPERADMIN yuboradi (boshqasi —
   * 403) va faqat admin/superadmin nishonga (boshqa rol — 400).
   */
  bot_cashier_enabled?: boolean;
  default_tariff?: "address" | "center";
  /**
   * NFiXfmq6: market AI buyurtma narxi (so'm, 1 ta buyurtma). `null` — global narx; 0 — bepul. Faqat
   * superadmin/admin va faqat market yozuvida (backend boshqasiga 403/400). `region_id` olib tashlandi (FY-1):
   * identity `updateUser` uni e'tiborsiz qoldiradi — kuryer hududi filial biriktiruvidan keladi.
   */
  ai_price_per_order?: number | null;
  /**
   * DtKKY0V8 / YEThmZBn — kuryer tumani (raqamli satr; `null` — tozalash). Tuman foydalanuvchi viloyatiga tegishli
   * bo'lishi kerak (400), logistika javob bermasa — 503. O'zini tahrirlashda backend e'tiborsiz qoldiradi.
   */
  district_id?: string | null;
}

// ==================== CHANGE ROLE (FY-2) ====================

/**
 * K3scaE0W — `PATCH /users/:id/role` da manba ham, nishon ham bo'la oladigan rollar (backend `CHANGEABLE_ROLES`:
 * pul/hisob bog'lanmagan xodimlar). Kuryer, market, operator, investor va superadmin almashtirilmaydi.
 */
export type ChangeableUserRole = "admin" | "manager" | "registrator" | "logist";

export interface ChangeUserRoleRequest {
  role: ChangeableUserRole;
}

/** `GET /roles` — frontend faqat `changeable_roles` ni oladi (katalog yorliqlari faqat o'zbekcha, nomlar i18n'dan). */
export interface RoleCatalog {
  changeableRoles: ChangeableUserRole[];
}
