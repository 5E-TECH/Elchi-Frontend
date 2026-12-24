// dizayn-v2: superadmin-users-create, admin-users-create, manager-users-create-courier, manager-users-create-hybrid, superadmin-users-create-logist, admin-users-create-logist, superadmin-users-create-courier-district, superadmin-users-create-password-sms, superadmin-users-create-password-result-dialog
import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Controller, useForm, useWatch, type Path } from "react-hook-form";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Briefcase,
  Check,
  ClipboardPenLine,
  Eye,
  EyeOff,
  KeyRound,
  Map as MapIcon,
  MapPin,
  Route,
  Send,
  Store,
  TrendingUp,
  Truck,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import type {
  CreateAdminRequest,
  CreateCourierRequest,
  CreateInvestorUserRequest,
  CreateLogistRequest,
  CreateManagerRequest,
  CreateMarketRequest,
  CreateRegistratorRequest,
  CreateUserPasswordFields,
  PasswordMode,
  PasswordSms,
  UserRole,
} from "../../../../entities/user/types/user";
import { useSearchParams } from "../../../../shared/lib/useSearchParams";
import { useUser } from "../../../../entities/user/api/userApi";
import { useTariffLimits } from "../../../../entities/user/api/tariffLimits";
import { findTariffIssue } from "../../../../entities/user/lib/tariffLimits";
import { getUserRoleLabelKey } from "../../../../entities/user/lib/role";
import { useBranches, type Branch } from "../../../../entities/branch";
import { useInvestors } from "../../../../entities/investors";
import type { RootState } from "../../../../app/config/store";
import { cx } from "../../../../shared/lib/cx";
import { useGoBack } from "../../../../shared/lib/navigationHistory";
import { notify } from "../../../../shared/lib/notify";
import { isPersonNameRole, normalizePersonName } from "../../../../shared/lib/personName";
import { getUzbekistanPhoneDigits, toUzbekistanPhoneValue } from "../../../../shared/lib/phone";
import { formatDay, todayISODay } from "../../../../shared/ui/primitives/date/calendarMath";
import { formatPhone } from "../../../../shared/lib/formatPhone";
import {
  Button,
  Card,
  DateInput,
  Field,
  IconButton,
  PageHeader,
  SegmentedControl,
  Select,
  TextInput,
  TONE_SOFT,
  type SelectOption,
} from "../../../../shared/ui/primitives";
import { applyBackendFieldErrors } from "../../lib/backendFieldErrors";
import { tariffIssueText, tariffLimitHint } from "../../lib/tariffLimitText";
import {
  checkPasswordPolicy,
  getPasswordPolicyServerMessage,
  PASSWORD_MIN_LENGTH,
} from "../../../../shared/lib/passwordPolicy";
import {
  fromSalaryPayerOption,
  hiredAtBounds,
  isHiredAtInRange,
  isSalaryPayerRole,
  isSalaryStaffRole,
  PAYMENT_DAY_OPTIONS,
  paymentDayFromHireDate,
  SALARY_PAYER_OPTION_VALUES,
  tashkentTodayISODay,
  toPaymentDayOption,
  toSalaryPayerOption,
  type SalaryPayerOption,
} from "../../lib/paymentDay";
import { runUserRequest } from "../../lib/userRequest";
import { readViewerBranch } from "../../lib/viewerBranch";
import { getBranchOptionsForRole, isManagerHqSelection } from "../lib/branchOptions";
import { CourierDistrictField } from "../../courier-district/ui/CourierDistrictField";
import { courierDistrictErrorKind } from "../../courier-district/model/courierDistrict";
import {
  areCourierTariffsRequired,
  buildCourierTariffs,
  getMissingCourierTariffs,
} from "../lib/courierTariffs";
import { PasswordModeSection } from "./PasswordModeSection";
import { readCreatedUser } from "../../password-sms/model/passwordSms";
import {
  PasswordSmsResultDialog,
  type PasswordSmsResultUser,
} from "../../password-sms/ui/PasswordSmsResultDialog";
import { FULL_LIST_LIMIT } from "../../../../shared/config/listLimits";

const parseAmount = (value: string): number => Number(value.replace(/\D/g, ""));
/** «Ulush (%)»: `12`, `12.5`, `12,75` → son; noto'g'ri yoki 0..100 dan tashqari → `null`. */
const parseSharePercent = (value: string): number | null => {
  const text = value.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null;
  const share = Number(text);
  return share <= 100 ? share : null;
};

interface CreateUserFormValues {
  role: UserRole;
  fullName: string;
  phone: string;
  username: string;
  password: string;
  /** xtXKLUwT: faqat «Qo'lda kiritish» da, so'rovga kirmaydi. */
  passwordRepeat: string;
  salary: string;
  paymentDay: string;
  /**
   * (2026-12-07) «Ishga kirgan sana» `YYYY-MM-DD` — xodim rollarida, sukut bugun (Toshkent). Har yaratuvchi yuboradi;
   * to'lov kuni shundan to'ldiriladi (superadmin to'lov kunini qo'lda o'zgartirmagan bo'lsa).
   */
  hiredAt: string;
  /** (2026-12-07) «Maoshni kim to'laydi» — faqat superadmin, kuryer/menejer/ro'yxatchi; «auto» → `null`. */
  salaryPayer: SalaryPayerOption;
  branchId: string;
  homeRate: string;
  centerRate: string;
  deliveryType: "address" | "center" | "";
  /** DtKKY0V8 — kuryer tumani (ixtiyoriy, `""` — tumansiz). */
  districtId: string;
  /** aidsxJ2H: parolni qanday berish (sukut — tizim yaratadi va SMS yuboradi). */
  passwordMode: PasswordMode;
  /** aidsxJ2H: faqat `manual` da yuboriladi (`generate_sms` da backend doim `true`). */
  mustChangePassword: boolean;
  /** Investor: boshlang'ich kapital (ixtiyoriy) — yaratilgach `POST /investments`. */
  capital: string;
  /**
   * Investor: «Investorlik sanasi» `YYYY-MM-DD` (bo'sh — bugun) — ulush shu kundan hisoblanadi, boshlang'ich kapital
   * ham shu sana bilan yoziladi.
   */
  investedAt: string;
  /** Investor: «Ulush (%)» — 0..100, ko'pi bilan 2 kasr (ixtiyoriy, BeePost formasi). */
  sharePercent: string;
  /**
   * Investor turi (ega 2026-11-28 / 2026-12-07): «Sof foydadan» (`net`, sukut), «Daromaddan» (`gross`) yoki
   * «Oylik to'lov» (`fixed` — belgilangan summa yoki kapital foizi, har to'liq oy o'tgach).
   */
  profitBasis: "net" | "gross" | "fixed";
  /** `fixed`: oylik to'lov summa bilanmi yoki kiritilgan kapital foizi bilanmi. */
  fixedMode: "amount" | "percent";
  /** `fixed` + summa: oyiga so'm. */
  monthlyAmount: string;
  /** `fixed` + foiz: oyiga kapitalning foizi. */
  monthlyPercent: string;
}

const INITIAL_FORM: CreateUserFormValues = {
  role: "admin",
  fullName: "",
  phone: "",
  username: "",
  password: "",
  passwordRepeat: "",
  salary: "",
  paymentDay: "",
  hiredAt: "",
  salaryPayer: "auto",
  branchId: "",
  homeRate: "",
  centerRate: "",
  deliveryType: "",
  districtId: "",
  passwordMode: "generate_sms",
  mustChangePassword: true,
  capital: "",
  investedAt: "",
  sharePercent: "",
  profitBasis: "net",
  fixedMode: "amount",
  monthlyAmount: "",
  monthlyPercent: "",
};

/**
 * Formaning boshlang'ich qiymatlari: «Ishga kirgan sana» — bugun (Toshkent; backend sukuti bilan bir xil), to'lov kuni —
 * shu kundan (31 → 30). Har ochilishda / rol almashganda / «Yana yaratish» da qayta hisoblanadi.
 */
const initialFormFor = (role: UserRole): CreateUserFormValues => {
  const hiredAt = tashkentTodayISODay();
  return { ...INITIAL_FORM, role, hiredAt, paymentDay: paymentDayFromHireDate(hiredAt) ?? "" };
};

const SALARY_PAYER_LABEL_KEYS: Record<SalaryPayerOption, string> = {
  auto: "v2.salaryTerms.payerAuto",
  hq: "v2.salaryTerms.payerHq",
  branch: "v2.salaryTerms.payerBranch",
};

/**
 * aidsxJ2H: so'rovdagi parol maydonlari. `generate_sms` — faqat rejim (`password` yuborilsa 400,
 * `must_change_password` — backend doim `true`); `manual` — parol + «birinchi kirishda almashtirsin».
 */
const passwordPayload = (values: CreateUserFormValues): CreateUserPasswordFields =>
  values.passwordMode === "manual"
    ? { password_mode: "manual", password: values.password, must_change_password: values.mustChangePassword }
    : { password_mode: "generate_sms" };

/** Natija oynasi (aidsxJ2H, `generate_sms` bilan yaratilgach). */
type CreatedResult = {
  user: PasswordSmsResultUser;
  sms: PasswordSms | null;
  /** Logist — asosiy amal «Viloyatlarni belgilash» (avvalgi oqim — «Logist biriktirish»). */
  isLogist: boolean;
};

const SERVER_FIELD_NAME_MAP: Record<string, Path<CreateUserFormValues>> = {
  name: "fullName",
  full_name: "fullName",
  fullName: "fullName",
  phone: "phone",
  phone_number: "phone",
  phoneNumber: "phone",
  username: "username",
  password: "password",
  salary: "salary",
  payment_day: "paymentDay",
  paymentDay: "paymentDay",
  hired_at: "hiredAt",
  salary_payer: "salaryPayer",
  branch_id: "branchId",
  branchId: "branchId",
  tariff_home: "homeRate",
  tariffHome: "homeRate",
  home_rate: "homeRate",
  tariff_center: "centerRate",
  tariffCenter: "centerRate",
  center_rate: "centerRate",
  default_tariff: "deliveryType",
  defaultTariff: "deliveryType",
  delivery_type: "deliveryType",
  deliveryType: "deliveryType",
  district_id: "districtId",
  amount: "capital",
  invested_at: "investedAt",
  share_percent: "sharePercent",
  share_started_at: "investedAt",
  profit_basis: "profitBasis",
  monthly_amount: "monthlyAmount",
  monthly_percent: "monthlyPercent",
};

const getBranchOptionLabel = (branch: Branch) => {
  const code = branch.code ? `${branch.code} • ` : "";
  const type = branch.type ? `${branch.type} • ` : "";
  const region = branch.region?.name && branch.region.name !== "—" ? ` • ${branch.region.name}` : "";

  return `${code}${type}${branch.name}${region}`;
};

/** Rol kartalari (maket: ikonka + nom + izoh). `marketing` — market yaratish (API rol nomi). */
const ROLE_ICONS: Record<string, LucideIcon> = {
  admin: UserCog,
  manager: Briefcase,
  registrator: ClipboardPenLine,
  logist: Route,
  courier: Truck,
  marketing: Store,
  investor: TrendingUp,
};
/** Superadmin/admin rollari (LG-2: Admin · Menejer · Ro'yxatchi · Logist · Kuryer · Market). */
const ROLE_ORDER: UserRole[] = ["admin", "manager", "registrator", "logist", "courier", "marketing"];
/**
 * Superadmin — oxirida «Investor» ham (BeePost naqshi: investor yaratish faqat superadmin'da; ega so'rovi
 * 2026-11-05). Maket yo'q — eng yaqini: `superadmin-users-create`.
 */
const SUPERADMIN_ROLE_ORDER: UserRole[] = [...ROLE_ORDER, "investor"];

/** `?role=logist` («Logist biriktirish» → «Logist yaratish») — shu rol tanlangan holda ochiladi. */
const readRoleParam = (value: string | null, allowed: readonly UserRole[]): UserRole | null =>
  value && (allowed as readonly string[]).includes(value) ? (value as UserRole) : null;

/** Logist yaratilgach — «Logist biriktirish» shu logist tanlangan holda. */
const logistAssignmentPath = (id: unknown) =>
  typeof id === "string" || typeof id === "number"
    ? `/regions/logist-assignment?logist=${encodeURIComponent(String(id))}`
    : "/regions/logist-assignment";

/** `POST /logists` javobidan yangi logist id'si (`successRes(user)` → `data.id`; axios javobi ham bo'lishi mumkin). */
const createdIdOf = (response: unknown): unknown => {
  const body = (response as { data?: unknown } | null)?.data ?? response;
  const data = (body as { data?: unknown } | null)?.data ?? body;
  return (data as { id?: unknown } | null)?.id;
};

/** `POST /investor-users` javobidan bog'langan investor yozuvi id'si (`data.investor.id`). */
const createdInvestorIdOf = (response: unknown): string | null => {
  const body = (response as { data?: unknown } | null)?.data ?? response;
  const data = (body as { data?: unknown } | null)?.data ?? body;
  const id = ((data as { investor?: { id?: unknown } } | null)?.investor ?? null)?.id;
  return typeof id === "string" || typeof id === "number" ? String(id) : null;
};

const statusOf = (error: unknown): number | undefined =>
  (error as { response?: { status?: unknown } } | null)?.response?.status as number | undefined;

/** `.el-overline` — bo'lim sarlavhasi. */
const OVERLINE = "m-0 text-xs font-semibold uppercase tracking-[.05em] text-text-muted";
/** Maydonlar to'ri (maket: `repeat(auto-fit, minmax(…, 1fr))`). */
const GRID_200 = "grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-4";
const GRID_260 = "grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-4";

const FormSection = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <div className="flex flex-col gap-4 border-t border-border px-5 py-5 first:border-t-0 max-md:px-4">
    <div className="flex flex-col gap-1">
      <h3 className={OVERLINE}>{title}</h3>
      {note ? <p className="m-0 text-[13px] text-text-muted">{note}</p> : null}
    </div>
    {children}
  </div>
);

/**
 * YANGI FOYDALANUVCHI — `/all-users/create-user` sahifasining butun tarkibi (dizayn v2).
 *
 * Maketlar: `superadmin-users-create` (= admin; 5 rol), `manager-users-create-courier` (REGIONAL menejer —
 * rol tanlanmaydi, «Biriktirish» kartasi), `manager-users-create-hybrid` (HYBRID menejer — Kuryer, Ro'yxatchi,
 * Market). Chapda rol kartasi + «Kirish ma'lumotlarini o'zingiz bering» izohi; o'ngda forma kartasi
 * («{Rol} qo'shish»): «Asosiy ma'lumotlar» → rolga qarab maosh/tarif, filial, kirish ma'lumotlari, yetkazish tarifi;
 * pastda «Bekor qilish» · «Saqlash». Telefonda ustma-ust.
 *
 * Xulq AYNAN saqlangan: rollar (`managerAllowedRoles`), filial ro'yxati va HQ cheklovi, maosh/to'lov kuni
 * qoidalari, kuryer tariflari (fix3b FE-USR-11), har rol payload'i, backend maydon xatolari, muvaffaqiyatda
 * ro'yxatga qaytish (`useGoBack`). Filiallar so'rovi faqat superadmin/admin uchun (menejerga `GET branches` 403).
 *
 * Menejer yaratgan market (ega, 2026-11-12: «Qabul va aralash managerlar market yarata olsin va o'zi yaratgan
 * marketlarni foydalanuvchilar ro'yxatida ko'rib tursin»): market yaratish — «Qabul punkti» (PICKUP) va «Aralash»
 * (HYBRID) menejerida (backend `POST /markets` boshqa turni 403 qiladi). O'zi yaratgan market `GET /users` da
 * («Marketlar» tabi) va `GET /users/:id` da ochiladi — SMS natija oynasida boshqa rollardagidek «Foydalanuvchiga
 * o'tish». Avvalgi (2026-11-04) «Ro'yxatga qaytish» + «ro'yxatda ko'rinmaydi» xabari olib tashlandi.
 */
export const CreateUserForm = memo(() => {
  const { t, i18n } = useTranslation(["users", "common", "auth"]);
  const navigate = useNavigate();
  const goBack = useGoBack("/all-users");
  const [searchParams] = useSearchParams();
  const formId = useId();
  const authRole = useSelector((state: RootState) => state.role.role);
  const viewerBranch = useSelector((state: RootState) => readViewerBranch(state.user.user), shallowBranch);

  const currentBranchType = viewerBranch.type;
  const currentBranchId = viewerBranch.id;
  const isManagerHybridCreator = authRole === "manager" && currentBranchType === "HYBRID";
  // 2026-11-12: «Qabul punkti» menejeri ham market yaratadi (backend `POST /markets` — PICKUP · HYBRID).
  const isManagerPickupCreator = authRole === "manager" && currentBranchType === "PICKUP";
  // HYBRID — Kuryer, Ro'yxatchi, Market; PICKUP — Kuryer, Market; REGIONAL va boshqalar — faqat kuryer
  // (fix3 CODE-21: noma'lum tur uchun eng tor to'plam, backend baribir tekshiradi).
  const managerAllowedRoles = useMemo<UserRole[] | null>(
    () =>
      authRole !== "manager"
        ? null
        : isManagerHybridCreator
          ? ["courier", "registrator", "marketing"]
          : isManagerPickupCreator
            ? ["courier", "marketing"]
            : ["courier"],
    [authRole, isManagerHybridCreator, isManagerPickupCreator],
  );

  const [showPassword, setShowPassword] = useState(false);
  const [created, setCreated] = useState<CreatedResult | null>(null);
  // Menejer yaratgan market — «Foydalanuvchilar» → «Marketlar» tabida ko'rinadi (2026-11-12).
  const marketCreatedMessage = authRole === "manager" ? t("v2.create.managerMarketCreated") : t("createMarket");
  const getRoleLabel = (userRole: UserRole) => t(getUserRoleLabelKey(userRole));

  const staffRoles = authRole === "superadmin" ? SUPERADMIN_ROLE_ORDER : ROLE_ORDER;
  const [initialRole] = useState<UserRole>(
    () => readRoleParam(searchParams.get("role"), managerAllowedRoles ?? staffRoles) ?? INITIAL_FORM.role,
  );
  const methods = useForm<CreateUserFormValues>({
    defaultValues: initialFormFor(initialRole),
    mode: "onTouched",
  });

  const { control, handleSubmit, reset, setValue, setError, clearErrors } = methods;

  const role = useWatch({ control, name: "role" });
  // Ega 2026-12-07: maosh, to'lov kuni va «Maoshni kim to'laydi» — faqat superadmin (admin/menejer yuborsa 403):
  // boshqalarda maydonlar ko'rinmaydi va yuborilmaydi, maoshni keyin superadmin belgilaydi. «Ishga kirgan sana» —
  // barcha xodim rollarida, har yaratuvchida.
  const canSetSalary = authRole === "superadmin";
  const isStaffRole = isSalaryStaffRole(role);
  const showSalaryPayer = canSetSalary && isSalaryPayerRole(role);
  // To'lov kuni ishga kirgan sanadan to'ldiriladi — superadmin uni shu formada qo'lda tanlaguncha.
  const paymentDayManualRef = useRef(false);
  const [hiredAtLimits] = useState(() => hiredAtBounds());
  // DtKKY0V8: kuryer «Ish hududi» — tanlangan filial (superadmin/admin) va uning viloyati.
  const watchedBranchId = useWatch({ control, name: "branchId" }) ?? "";
  const passwordMode = useWatch({ control, name: "passwordMode" }) ?? "generate_sms";
  // Investor turi va oylik to'lov usuli (ega 2026-12-07) — tegishli maydonlar ko'rinadi.
  const profitBasis = useWatch({ control, name: "profitBasis" }) ?? "net";
  const fixedMode = useWatch({ control, name: "fixedMode" }) ?? "amount";
  const mustChangePassword = useWatch({ control, name: "mustChangePassword" }) ?? true;
  const phoneValue = useWatch({ control, name: "phone" }) ?? "";
  const isSmsMode = passwordMode === "generate_sms";
  const smsPhone =
    getUzbekistanPhoneDigits(phoneValue).length === 9 ? formatPhone(toUzbekistanPhoneValue(phoneValue)) : null;
  // fix3b FE-USR-11: kuryer tariflari maosh kiritilmaguncha majburiy (yulduzcha). Maosh faqat superadmin'da.
  const salaryValue = useWatch({ control, name: "salary" }) ?? "";
  const courierTariffsRequired = areCourierTariffsRequired({ salary: canSetSalary ? salaryValue : "" });
  // Menejer: o'z tartibida (maket `manager-users-create-hybrid`: Kuryer, Ro'yxatchi, Market).
  const visibleRoles = managerAllowedRoles ?? staffRoles;
  const shouldShowRolePanel = visibleRoles.length > 1;

  const { createAdmin, createManager, createRegistrator, createMarket, createCourier, createLogist, createInvestorUser } =
    useUser();
  const { createInvestment } = useInvestors();
  // Filial tanlovi faqat superadmin/admin formasida — menejer uchun `GET branches` 403 (BatchesPage naqshi).
  const canLoadBranches = authRole === "superadmin" || authRole === "admin";
  // Tarif chegarasi (ega 2026-12-24): zararli tarif yuborilmaydi. Menejerga ko'rsatilmaydi (market tariflari yopiq).
  const tariffTarget = role === "marketing" ? "market" : role === "manager" || role === "courier" ? "seller" : null;
  const { data: tariffLimits } = useTariffLimits({
    enabled: (authRole === "superadmin" || authRole === "admin") && tariffTarget !== null,
  });
  // To'liq ro'yxat (ilgari `limit: 500`, backend 100 ga kesardi — 101-filial «Filial» tanlovida yo'q edi).
  const { data: branchesResponse, isLoading: isBranchesLoading } = useBranches(
    { page: 1, limit: FULL_LIST_LIMIT },
    canLoadBranches,
  );

  // Menejer uchun HQ ko'rsatilmaydi (HQ da menejer bo'lmaydi), registrator
  // uchun HQ qoladi — qoida `getBranchOptionsForRole` da.
  const branchOptions: SelectOption[] = getBranchOptionsForRole(branchesResponse?.data, role).map((branch) => ({
    value: branch.id,
    label: getBranchOptionLabel(branch),
  }));
  // Kuryer viloyati: menejer — o'z filiali; superadmin/admin — tanlangan filial (tanlanmasa HQ — viloyat noma'lum,
  // tuman tanlanmaydi: maket «Avval filialni tanlang»).
  const selectedCourierBranch = canLoadBranches
    ? (branchesResponse?.data ?? []).find((branch) => String(branch.id) === String(watchedBranchId)) ?? null
    : null;
  const selectedBranchRegion =
    selectedCourierBranch?.region?.id && selectedCourierBranch.region.name !== "—" ? selectedCourierBranch.region : null;
  const courierRegionId = canLoadBranches ? (selectedBranchRegion?.id ?? null) : viewerBranch.regionId || null;
  const courierRegionName = canLoadBranches ? (selectedBranchRegion?.name ?? null) : viewerBranch.regionName;

  useEffect(() => {
    paymentDayManualRef.current = false;
    reset(initialFormFor(role));
  }, [role, reset]);

  useEffect(() => {
    if (managerAllowedRoles && !managerAllowedRoles.includes(role)) {
      setValue("role", managerAllowedRoles[0]);
    }
  }, [managerAllowedRoles, role, setValue]);

  const isPending =
    createAdmin.isPending ||
    createManager.isPending ||
    createRegistrator.isPending ||
    createMarket.isPending ||
    createCourier.isPending ||
    createLogist.isPending ||
    createInvestorUser.isPending ||
    createInvestment.isPending;

  const validateByRole = (values: CreateUserFormValues): boolean => {
    let valid = true;

    if (!values.fullName.trim()) {
      setError("fullName", { message: t(role === "marketing" ? "v2.create.errors.marketNameRequired" : "firstNameRequired") });
      valid = false;
    }

    if (getUzbekistanPhoneDigits(values.phone).length !== 9) {
      setError("phone", { message: t("phoneValidation") });
      valid = false;
    }

    // NDmZMzCP: kamida 8 (xodim — 10) belgi, boshida/oxirida bo'shliqsiz; qolganini (oddiy / ketma-ket / telefon) server.
    // aidsxJ2H: faqat «Qo'lda kiritish» da — SMS rejimida parolni tizim yaratadi.
    const passwordIssue = values.passwordMode === "manual" ? checkPasswordPolicy(values.password) : null;
    if (passwordIssue === "required") {
      setError("password", { message: t("passwordRequired") });
      valid = false;
    } else if (passwordIssue) {
      setError("password", {
        message: t(`auth:passwordPolicy.${passwordIssue}`, { min: PASSWORD_MIN_LENGTH }),
      });
      valid = false;
    }
    if (values.passwordMode === "manual") {
      if (!values.passwordRepeat) {
        setError("passwordRepeat", { message: t("v2.create.fields.passwordRepeatRequired") });
        valid = false;
      } else if (values.passwordRepeat !== values.password) {
        setError("passwordRepeat", { message: t("v2.create.fields.passwordMismatch") });
        valid = false;
      }
    }

    // (2026-12-07) «Ishga kirgan sana» — xodim rollarida majburiy (sukut bugun), backend chegaralari ichida.
    if (isStaffRole) {
      if (!values.hiredAt) {
        setError("hiredAt", { message: t("v2.salaryTerms.hiredAtRequired") });
        valid = false;
      } else if (!isHiredAtInRange(values.hiredAt)) {
        setError("hiredAt", {
          message: t("v2.salaryTerms.hiredAtRange", {
            min: formatDay(hiredAtLimits.min),
            max: formatDay(hiredAtLimits.max),
          }),
        });
        valid = false;
      }
    }

    // Maosh va to'lov kuni — faqat superadmin formasida (boshqalarda yashirin, majburiy emas).
    if (canSetSalary && (role === "admin" || role === "registrator" || role === "logist")) {
      if (!values.salary) {
        setError("salary", { message: t("salaryRequired") });
        valid = false;
      }
    }

    if (canSetSalary && (role === "admin" || role === "registrator")) {
      if (!values.paymentDay) {
        setError("paymentDay", { message: t("dateRequired") });
        valid = false;
      } else {
        const day = Number(values.paymentDay);
        if (day < 1 || day > 30) {
          setError("paymentDay", { message: t("paymentDayValidation") });
          valid = false;
        }
      }
    }

    const isHybridManagerRegistrator = isManagerHybridCreator && role === "registrator";
    const resolvedBranchId = isHybridManagerRegistrator ? currentBranchId : values.branchId;

    if ((role === "manager" || role === "registrator") && !resolvedBranchId) {
      setError("branchId", { message: t("branchRequired") });
      valid = false;
    } else if (isManagerHqSelection(branchesResponse?.data, role, resolvedBranchId)) {
      // Himoya: HQ ga menejer biriktirilmaydi (backend ham 400 qaytaradi).
      setError("branchId", { message: t("managerHqNotAllowed") });
      valid = false;
    }

    // Logist: to'lov kuni ixtiyoriy (backend sukuti — ishga kirgan kun), berilsa 1–30.
    if (canSetSalary && role === "logist" && values.paymentDay) {
      const day = Number(values.paymentDay);
      if (day < 1 || day > 30) {
        setError("paymentDay", { message: t("paymentDayValidation") });
        valid = false;
      }
    }

    if (role === "courier" || role === "manager") {
      const hasSalary = canSetSalary && Boolean(values.salary.trim());
      if (hasSalary && !values.paymentDay) {
        setError("paymentDay", { message: t("dateRequired") });
        valid = false;
      } else if (hasSalary && values.paymentDay) {
        const day = Number(values.paymentDay);
        if (day < 1 || day > 30) {
          setError("paymentDay", { message: t("paymentDayValidation") });
          valid = false;
        }
      }

      const hasHomeRate = Boolean(values.homeRate.trim());
      const hasCenterRate = Boolean(values.centerRate.trim());
      // fix3b FE-USR-11: maoshsiz kuryerda ikkala tarif ham majburiy (0 ga
      // tushirish faqat maoshli kuryer uchun). Menejerda tariflar ixtiyoriy.
      const missingCourierTariffs =
        role === "courier"
          ? getMissingCourierTariffs({ ...values, salary: canSetSalary ? values.salary : "" })
          : { home: false, center: false };
      if (missingCourierTariffs.home || missingCourierTariffs.center) {
        if (missingCourierTariffs.home) {
          setError("homeRate", { message: t("homeTariffRequiredNoSalary") });
        }
        if (missingCourierTariffs.center) {
          setError("centerRate", { message: t("centerTariffRequiredNoSalary") });
        }
        valid = false;
      } else if (hasHomeRate !== hasCenterRate) {
        if (!hasHomeRate) {
          setError("homeRate", { message: t("homeTariffRequired") });
        }
        if (!hasCenterRate) {
          setError("centerRate", { message: t("centerTariffRequired") });
        }
        valid = false;
      }
    }

    if (role === "investor" && values.investedAt && values.investedAt > todayISODay()) {
      setError("investedAt", { message: t("v2.create.investor.investedAtFuture") });
      valid = false;
    }

    if (
      role === "investor" &&
      values.profitBasis !== "fixed" &&
      values.sharePercent.trim() &&
      parseSharePercent(values.sharePercent) === null
    ) {
      setError("sharePercent", { message: t("v2.create.investor.sharePercentInvalid") });
      valid = false;
    }

    // «Oylik to'lov» turi: summa yoki kapital foizi majburiy.
    if (role === "investor" && values.profitBasis === "fixed") {
      if (values.fixedMode === "amount" && !(parseAmount(values.monthlyAmount) > 0)) {
        setError("monthlyAmount", { message: t("v2.create.investor.monthlyAmountRequired") });
        valid = false;
      }
      if (values.fixedMode === "percent") {
        const percent = parseSharePercent(values.monthlyPercent);
        if (percent === null || percent <= 0) {
          setError("monthlyPercent", { message: t("v2.create.investor.monthlyPercentInvalid") });
          valid = false;
        }
      }
    }

    if (role === "marketing") {
      if (!values.username.trim()) {
        // Eski «Username kiritilmadi» — inglizcha so'z; maketdagi maydon nomi «Login».
        setError("username", { message: t("v2.create.errors.loginRequired") });
        valid = false;
      }
      if (!values.homeRate) {
        setError("homeRate", { message: t("homeTariffRequired") });
        valid = false;
      }
      if (!values.centerRate) {
        setError("centerRate", { message: t("centerTariffRequired") });
        valid = false;
      }
      if (!values.deliveryType) {
        setError("deliveryType", { message: t("deliveryTypeRequired") });
        valid = false;
      }
    }

    if (tariffTarget) {
      for (const [name, mode] of [
        ["homeRate", "home"],
        ["centerRate", "center"],
      ] as const) {
        if (!values[name].trim()) continue;
        const issue = findTariffIssue(tariffLimits, tariffTarget, mode, parseAmount(values[name]), null);
        if (!issue) continue;
        setError(name, { message: tariffIssueText(t, i18n.language, issue) });
        valid = false;
      }
    }

    return valid;
  };

  /** aidsxJ2H: SMS rejimida — natija oynasi (xabar o'rniga); qo'lda — avvalgidek xabar va orqaga (`useGoBack`). */
  const showCreatedResult = (response: unknown, values: CreateUserFormValues, isLogist = false) => {
    const result = readCreatedUser(response);
    setCreated({
      user: {
        id: result.id,
        name: result.name ?? values.fullName.trim(),
        phoneNumber: result.phoneNumber ?? toUzbekistanPhoneValue(values.phone),
        role: values.role,
        roleLabel: getRoleLabel(values.role),
      },
      sms: result.passwordSms,
      isLogist,
    });
  };

  const submitRequest = <T,>(
    request: () => Promise<T>,
    successMessage: string,
    values: CreateUserFormValues,
    describeError?: (error: unknown) => string | undefined,
  ) =>
    runUserRequest({
      t,
      request,
      successMessage: values.passwordMode === "generate_sms" ? null : successMessage,
      errorMessage: t("loadError"),
      onError: (error) => {
        applyBackendFieldErrors(error, setError, SERVER_FIELD_NAME_MAP);
        // Parol siyosati 400 (`message` massivi, `errors` siz) — matn parol maydoni ostida ham.
        const passwordMessage = getPasswordPolicyServerMessage(error);
        if (passwordMessage) setError("password", { type: "server", message: passwordMessage });
      },
      onSuccess: (response) =>
        values.passwordMode === "generate_sms" ? showCreatedResult(response, values) : goBack(),
      describeError,
    });

  /**
   * Investor yaratilgach boshlang'ich kapital — `POST /investments` (`data.investor.id`). Login va investor yozuvi
   * allaqachon yaratilgan: kapital yozilmasa yaratish bekor qilinmaydi, faqat ogohlantirish (qo'lda qo'shiladi).
   */
  const recordInitialCapital = async (response: unknown, amount: number, investedAt: string) => {
    const investorId = createdInvestorIdOf(response);
    try {
      if (!investorId) throw new Error("investor id yo'q");
      await createInvestment.mutateAsync({
        investor_id: investorId,
        amount,
        invested_at: investedAt || new Date().toISOString(),
      });
    } catch {
      notify.warning(t("v2.create.investor.capitalFailedTitle"), {
        description: t("v2.create.investor.capitalFailedText"),
      });
    }
  };

  const onSubmit = async (submitted: CreateUserFormValues) => {
    clearErrors();
    if (!validateByRole(submitted)) return;
    // Xodim ismi — shaxs ismi: har so'z bosh harfi katta (Enter bilan yuborilsa blur bo'lmagan bo'lishi mumkin);
    // market nomi — biznes nomi, yozilgandek.
    const values = isPersonNameRole(role)
      ? { ...submitted, fullName: normalizePersonName(submitted.fullName) }
      : submitted;

    const rawPhone = toUzbekistanPhoneValue(values.phone);
    // (2026-12-07) Ishga kirgan sana — har yaratuvchi; «Maoshni kim to'laydi» — faqat superadmin, filial rollarida.
    const hiredAtPayload = values.hiredAt ? { hired_at: values.hiredAt } : {};
    const salaryPayerPayload = showSalaryPayer ? { salary_payer: fromSalaryPayerOption(values.salaryPayer) } : {};

    if (role === "admin") {
      const payload: CreateAdminRequest = {
        name: values.fullName,
        phone_number: rawPhone,
        ...passwordPayload(values),
        ...hiredAtPayload,
      };
      if (canSetSalary) {
        payload.salary = parseAmount(values.salary);
        payload.payment_day = Number(values.paymentDay);
      }
      await submitRequest(() => createAdmin.mutateAsync(payload), t("createAdmin"), values);
      return;
    }

    if (role === "registrator") {
      const branchId = isManagerHybridCreator && currentBranchId ? currentBranchId : values.branchId;

      const payload: CreateRegistratorRequest = {
        name: values.fullName,
        phone_number: rawPhone,
        ...passwordPayload(values),
        ...hiredAtPayload,
        ...salaryPayerPayload,
        branch_id: branchId,
      };
      if (canSetSalary) {
        payload.salary = parseAmount(values.salary);
        payload.payment_day = Number(values.paymentDay);
      }
      await submitRequest(() => createRegistrator.mutateAsync(payload), t("createRegistrator"), values);
      return;
    }

    if (role === "manager") {
      const payload: CreateManagerRequest = {
        name: values.fullName,
        phone_number: rawPhone,
        ...passwordPayload(values),
        ...hiredAtPayload,
        ...salaryPayerPayload,
        branch_id: values.branchId,
      };

      if (canSetSalary && values.salary.trim()) {
        payload.salary = parseAmount(values.salary);
        if (values.paymentDay) {
          payload.payment_day = Number(values.paymentDay);
        }
      }
      if (values.homeRate.trim() && values.centerRate.trim()) {
        payload.tariff_home = parseAmount(values.homeRate);
        payload.tariff_center = parseAmount(values.centerRate);
      }

      await submitRequest(() => createManager.mutateAsync(payload), t("createManager"), values);
      return;
    }

    if (role === "courier") {
      const payload: CreateCourierRequest = {
        name: values.fullName,
        phone_number: rawPhone,
        ...passwordPayload(values),
        ...hiredAtPayload,
        ...salaryPayerPayload,
      };
      // `region_id` yuborilmaydi: gateway DTO'sida yo'q (doim 400 edi) — hudud filialdan olinadi.
      if (authRole === "manager" && currentBranchId) payload.branch_id = currentBranchId;
      // perqZ3oM / FY-6 (maket `superadmin-users-create-courier-district`): superadmin/admin filial tanlasa — kuryer
      // o'sha filialda (viloyati filialdan); tanlanmasa — avvalgidek HQ.
      if (canLoadBranches && values.branchId) payload.branch_id = values.branchId;
      // DtKKY0V8: tuman — ixtiyoriy, faqat kuryer viloyatidan (backend ham tekshiradi: 400 / 503).
      if (values.districtId) payload.district_id = values.districtId;
      if (canSetSalary && values.salary.trim()) {
        payload.salary = parseAmount(values.salary);
        if (values.paymentDay) {
          payload.payment_day = Number(values.paymentDay);
        }
      }
      // Backend ikkala tarifni ham majburiy qiladi. Bo'sh tariflar 0 bo'ladi
      // FAQAT maoshli kuryerda (fix3 FE-USR-11, fix3b) — boshqa holatni forma
      // tekshiruvi to'xtatgan; bu himoya tekshiruvi.
      const tariffs = buildCourierTariffs({ ...values, salary: canSetSalary ? values.salary : "" });
      if (!tariffs) return;
      payload.tariff_home = tariffs.tariff_home;
      payload.tariff_center = tariffs.tariff_center;

      const districtSent = Boolean(payload.district_id);
      const districtError = (error: unknown) => {
        const kind = courierDistrictErrorKind(error, { districtSent });
        return kind ? t(`v2.courierDistrict.errors.${kind}`) : undefined;
      };
      await submitRequest(
        () =>
          createCourier.mutateAsync(payload).catch((error: unknown) => {
            // Tuman xatosi — maydon ostida ham (kuryer yaratilmagan, kiritilganlar joyida).
            const message = districtError(error);
            if (message) setError("districtId", { type: "server", message });
            throw error;
          }),
        t("createCourier"),
        values,
        districtError,
      );
      return;
    }

    if (role === "logist") {
      const payload: CreateLogistRequest = {
        name: values.fullName.trim(),
        phone_number: rawPhone,
        ...passwordPayload(values),
        ...hiredAtPayload,
      };
      if (canSetSalary) {
        payload.salary = parseAmount(values.salary);
        if (values.paymentDay) payload.payment_day = Number(values.paymentDay);
      }
      try {
        const response = await createLogist.mutateAsync(payload);
        if (values.passwordMode === "generate_sms") {
          showCreatedResult(response, values, true);
          return;
        }
        notify.success(t("v2.logist.created"), {
          description: t("v2.logist.createdDescription", { name: payload.name }),
        });
        navigate(logistAssignmentPath(createdIdOf(response)));
      } catch (error) {
        // Server matni ko'rsatilmaydi: 409 — telefon band (maydon ostida), qolgani — umumiy xabar.
        const passwordMessage = getPasswordPolicyServerMessage(error);
        if (statusOf(error) === 409) {
          setError("phone", { type: "server", message: t("v2.logist.phoneTaken") });
        } else if (passwordMessage) {
          setError("password", { type: "server", message: passwordMessage });
        } else {
          notify.error(t("v2.logist.createError"), { description: t("v2.logist.createErrorText") });
        }
      }
      return;
    }

    if (role === "investor") {
      const isFixed = values.profitBasis === "fixed";
      const sharePercent =
        !isFixed && values.sharePercent.trim() ? parseSharePercent(values.sharePercent) : null;
      const monthly = !isFixed
        ? {}
        : values.fixedMode === "amount"
          ? { monthly_amount: parseAmount(values.monthlyAmount) }
          : { monthly_percent: parseSharePercent(values.monthlyPercent) ?? 0 };
      const payload: CreateInvestorUserRequest = {
        name: values.fullName,
        phone_number: rawPhone,
        ...passwordPayload(values),
        ...(sharePercent === null ? {} : { share_percent: sharePercent }),
        ...monthly,
        profit_basis: values.profitBasis,
        // Ulush shu kundan hisoblanadi (ega 2026-11-28); bo'sh — bugun.
        share_started_at: values.investedAt || todayISODay(),
      };
      const capital = parseAmount(values.capital);
      await submitRequest(
        async () => {
          const response = await createInvestorUser.mutateAsync(payload);
          if (capital > 0) await recordInitialCapital(response, capital, values.investedAt);
          return response;
        },
        t("v2.create.investor.created"),
        values,
      );
      return;
    }

    if (role === "marketing") {
      const payload: CreateMarketRequest = {
        name: values.fullName,
        phone_number: rawPhone,
        username: values.username,
        ...passwordPayload(values),
        tariff_home: parseAmount(values.homeRate),
        tariff_center: parseAmount(values.centerRate),
        default_tariff: values.deliveryType === "center" ? "center" : "address",
      };

      await submitRequest(() => createMarket.mutateAsync(payload), marketCreatedMessage, values);
    }
  };

  // ─── Maydonlar ────────────────────────────────────────────────────────────

  const renderTextField = (
    name: "fullName" | "username",
    label: string,
    placeholder: string,
    hint?: string,
  ) => (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} required hint={hint} error={fieldState.error?.message}>
          <TextInput
            // Ism — shaxs rollarida fokusdan chiqqanda bosh harfi katta; «Market nomi» yozilgandek.
            personName={name === "fullName" && isPersonNameRole(role)}
            name={field.name}
            value={field.value}
            onValueChange={field.onChange}
            onBlur={field.onBlur}
            placeholder={placeholder}
            autoComplete="off"
          />
        </Field>
      )}
    />
  );

  const renderMoneyField = (
    name: "salary" | "homeRate" | "centerRate" | "capital" | "monthlyAmount",
    label: string,
    placeholder: string,
    { required, hint }: { required: boolean; hint?: string },
  ) => (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} required={required} hint={hint} error={fieldState.error?.message}>
          <TextInput
            mode="money"
            name={field.name}
            value={field.value}
            onValueChange={field.onChange}
            onBlur={field.onBlur}
            placeholder={placeholder}
          />
        </Field>
      )}
    />
  );

  const phoneField = (
    <Controller
      control={control}
      name="phone"
      render={({ field, fieldState }) => (
        <Field
          label={t("v2.create.fields.phone")}
          required
          // aidsxJ2H (maket `superadmin-users-create-password-sms`): SMS rejimida login va parol shu raqamga.
          hint={isSmsMode && role !== "marketing" ? t("v2.create.passwordMode.phoneHint") : undefined}
          error={fieldState.error?.message}
        >
          <TextInput
            mode="phone"
            name={field.name}
            value={field.value}
            onValueChange={field.onChange}
            onBlur={field.onBlur}
            placeholder={t("v2.create.fields.phonePlaceholder")}
          />
        </Field>
      )}
    />
  );

  const passwordField = (
    <Controller
      control={control}
      name="password"
      render={({ field, fieldState }) => (
        <Field
          label={t("v2.create.fields.password")}
          required
          hint={t("auth:passwordPolicy.hint", { min: PASSWORD_MIN_LENGTH })}
          error={fieldState.error?.message}
        >
          <TextInput
            type={showPassword ? "text" : "password"}
            name={field.name}
            value={field.value}
            onValueChange={field.onChange}
            onBlur={field.onBlur}
            placeholder="••••••"
            autoComplete="new-password"
            suffix={
              <IconButton
                label={t(showPassword ? "v2.create.fields.hidePassword" : "v2.create.fields.showPassword")}
                icon={showPassword ? EyeOff : Eye}
                size="sm"
                aria-pressed={showPassword}
                className="-mr-2 max-md:-mr-3"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setShowPassword((previous) => !previous)}
              />
            }
          />
        </Field>
      )}
    />
  );

  const passwordRepeatField = (
    <Controller
      control={control}
      name="passwordRepeat"
      render={({ field, fieldState }) => (
        <Field label={t("v2.create.fields.passwordRepeat")} required error={fieldState.error?.message}>
          <TextInput
            type={showPassword ? "text" : "password"}
            name={field.name}
            value={field.value}
            onValueChange={field.onChange}
            onBlur={field.onBlur}
            placeholder="••••••"
            autoComplete="new-password"
          />
        </Field>
      )}
    />
  );

  const renderPaymentDayField = (required: boolean, hint?: string) => (
    <Controller
      control={control}
      name="paymentDay"
      render={({ field, fieldState }) => (
        <Field
          label={t("v2.create.fields.paymentDay")}
          labelAs="span"
          required={required}
          hint={hint ?? t(required ? "v2.create.fields.paymentDayHintRequired" : "v2.create.fields.paymentDayHint")}
          error={fieldState.error?.message}
        >
          {/* Ega qarori 2026-10-16: oylik kalendar o'rniga 1–30 kunlar; qiymat avvalgidek satr. */}
          <Select
            options={PAYMENT_DAY_OPTIONS}
            value={toPaymentDayOption(field.value)}
            onChange={(next) => {
              // Qo'lda tanlangan kun — ishga kirgan sana keyin o'zgarsa ham saqlanadi.
              paymentDayManualRef.current = true;
              field.onChange(next ?? "");
            }}
            onBlur={field.onBlur}
            placeholder={t("paymentDayPlaceholder")}
          />
        </Field>
      )}
    />
  );

  // (2026-12-07) «Ishga kirgan sana» — kalendar (ega: «raqam bilan yozilmasin»), 2000-01-01 … bugun + 62 kun.
  // Sana o'zgarsa to'lov kuni shu kundan (31 → 30), agar superadmin uni qo'lda tanlamagan bo'lsa.
  const hiredAtField = (
    <Controller
      control={control}
      name="hiredAt"
      render={({ field, fieldState }) => (
        <Field
          label={t("v2.salaryTerms.hiredAt")}
          labelAs="span"
          required
          hint={t(canSetSalary ? "v2.salaryTerms.hiredAtHint" : "v2.salaryTerms.hiredAtHintNoSalary")}
          error={fieldState.error?.message}
        >
          <DateInput
            value={field.value}
            onChange={(next) => {
              field.onChange(next);
              clearErrors("hiredAt");
              const day = paymentDayManualRef.current ? null : paymentDayFromHireDate(next);
              if (day) {
                setValue("paymentDay", day);
                clearErrors("paymentDay");
              }
            }}
            min={hiredAtLimits.min}
            max={hiredAtLimits.max}
            clearable={false}
            invalid={Boolean(fieldState.error)}
            aria-label={t("v2.salaryTerms.hiredAt")}
          />
        </Field>
      )}
    />
  );

  const salaryPayerOptions: SelectOption[] = SALARY_PAYER_OPTION_VALUES.map((value) => ({
    value,
    label: t(SALARY_PAYER_LABEL_KEYS[value]),
  }));
  const salaryPayerField = (
    <Controller
      control={control}
      name="salaryPayer"
      render={({ field }) => (
        <Field label={t("v2.salaryTerms.payer")} labelAs="span" hint={t("v2.salaryTerms.payerHint")}>
          <Select
            options={salaryPayerOptions}
            value={field.value}
            onChange={(next) => field.onChange(toSalaryPayerOption(next))}
            onBlur={field.onBlur}
          />
        </Field>
      )}
    />
  );

  const branchField = (
    <Controller
      control={control}
      name="branchId"
      render={({ field, fieldState }) => (
        <Field label={t("v2.create.fields.branch")} labelAs="span" required error={fieldState.error?.message}>
          <Select
            searchable
            options={branchOptions}
            value={field.value || null}
            onChange={(next) => field.onChange(next ?? "")}
            onBlur={field.onBlur}
            placeholder={t("branchPlaceholder")}
            loading={isBranchesLoading}
          />
        </Field>
      )}
    />
  );

  // DtKKY0V8 (maketlar `superadmin-users-create-courier-district`, `manager-users-create-courier-district`):
  // superadmin/admin — Filial (ixtiyoriy) · Viloyat (filialdan, faqat o'qish) · Tuman; menejer — faqat Tuman (o'z
  // filiali viloyati). Filial almashsa tuman tozalanadi (boshqa viloyat tumani 400 bo'lardi).
  const courierDistrictField = (
    <Controller
      control={control}
      name="districtId"
      render={({ field, fieldState }) => (
        <CourierDistrictField
          regionId={courierRegionId}
          regionName={courierRegionName}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
          disabledHint={
            canLoadBranches && !watchedBranchId
              ? t("v2.courierDistrict.needBranch")
              : t("v2.courierDistrict.branchNoRegion")
          }
        />
      )}
    />
  );
  const courierWorkArea = (
    <FormSection title={t("v2.edit.workArea")}>
      <div className={GRID_200}>
        {canLoadBranches ? (
          <>
            <Controller
              control={control}
              name="branchId"
              render={({ field, fieldState }) => (
                <Field
                  label={t("v2.create.fields.branch")}
                  labelAs="span"
                  hint={t("v2.courierDistrict.branchHint")}
                  error={fieldState.error?.message}
                >
                  <Select
                    searchable
                    clearable
                    options={branchOptions}
                    value={field.value || null}
                    onChange={(next) => {
                      field.onChange(next ?? "");
                      setValue("districtId", "");
                      clearErrors("districtId");
                    }}
                    onBlur={field.onBlur}
                    placeholder={t("branchPlaceholder")}
                    loading={isBranchesLoading}
                  />
                </Field>
              )}
            />
            <Field label={t("v2.edit.region")} hint={t("v2.courierDistrict.regionHint")}>
              <TextInput readOnly icon={MapPin} value={selectedBranchRegion?.name ?? "—"} />
            </Field>
          </>
        ) : null}
        {courierDistrictField}
      </div>
    </FormSection>
  );

  const salaryPlaceholder = t("v2.create.fields.salaryPlaceholder");
  const tariffHint = (mode: "home" | "center", base: string) =>
    [base, tariffTarget && tariffLimitHint(t, i18n.language, tariffLimits, tariffTarget, mode)]
      .filter(Boolean)
      .join(". ");
  const homeTariff = (required: boolean) =>
    renderMoneyField("homeRate", t("v2.create.fields.homeTariff"), t("v2.create.fields.homeTariffPlaceholder"), {
      required,
      hint: tariffHint("home", t("v2.create.fields.homeTariffHint")),
    });
  const centerTariff = (required: boolean) =>
    renderMoneyField("centerRate", t("v2.create.fields.centerTariff"), t("v2.create.fields.centerTariffPlaceholder"), {
      required,
      hint: tariffHint("center", t("v2.create.fields.centerTariffHint")),
    });

  const showBranchField =
    role === "manager" || (role === "registrator" && !(isManagerHybridCreator && Boolean(currentBranchId)));
  const isMarketRole = role === "marketing";
  const RoleIcon = ROLE_ICONS[role] ?? UserCog;

  const roleHint = (key: UserRole) => {
    if (key === "marketing") return t("v2.create.roleHint.market");
    if (key === "logist") return t("v2.logist.roleHint");
    if (key === "investor") return t("v2.create.roleHint.investor");
    if (key === "registrator" && isManagerHybridCreator) return t("v2.create.roleHint.registratorOwnBranch");
    return t(`v2.create.roleHint.${key}`);
  };

  // ─── Chap ustun: rol kartasi / biriktirish kartasi + izoh ────────────────

  const rolePanel = shouldShowRolePanel ? (
    <Card title={t("v2.create.roleCard")} divided padding="none">
      <fieldset className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-2 border-0 p-4">
        <legend className="sr-only">{t("v2.create.roleGroup")}</legend>
        {visibleRoles.map((key, index) => {
          const Icon = ROLE_ICONS[key] ?? UserCog;
          const selected = key === role;
          const lastOdd = index === visibleRoles.length - 1 && visibleRoles.length % 2 === 1;
          return (
            <label
              key={key}
              className={cx(
                "flex min-h-[60px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5",
                "transition-[background-color,border-color] duration-150 motion-reduce:transition-none",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-action",
                selected ? "border-action bg-action-soft" : "border-border bg-surface hover:bg-sunken",
                lastOdd && "col-span-full",
              )}
            >
              <input
                type="radio"
                name={`${formId}-role`}
                value={key}
                checked={selected}
                onChange={() => setValue("role", key)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={cx(
                  "inline-flex size-9 shrink-0 items-center justify-center rounded-[10px]",
                  selected ? "bg-surface text-action-fg" : "bg-sunken text-text-muted",
                )}
              >
                <Icon size={18} strokeWidth={2} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold text-text">{getRoleLabel(key)}</span>
                <span className="text-xs text-text-muted">{roleHint(key)}</span>
              </span>
              {selected ? <Check size={18} strokeWidth={2} aria-hidden="true" className="shrink-0 text-action-fg" /> : null}
            </label>
          );
        })}
        {isManagerHybridCreator ? (
          <p className="col-span-full m-0 text-[13px] text-text-muted">
            {viewerBranch.name
              ? t("v2.create.hybridNote", { branch: viewerBranch.name })
              : t("v2.create.hybridNoteOwnBranch")}
          </p>
        ) : null}
      </fieldset>
    </Card>
  ) : (
    <Card title={t("v2.create.assignCard")} divided bodyClassName="flex flex-col gap-4">
      <div className="flex items-center gap-3 rounded-xl border border-action bg-action-soft px-3.5 py-2.5">
        <span
          aria-hidden="true"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface text-action-fg"
        >
          <Truck size={18} strokeWidth={2} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-semibold text-text">{t("v2.create.assignCourier")}</span>
          <span className="text-xs text-text-muted">{t("v2.create.assignCourierHint")}</span>
        </span>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-4 text-sm">
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-[13px] text-text-muted">{t("v2.create.assignBranch")}</dt>
          <dd className="m-0 font-semibold text-text">{viewerBranch.name ?? "—"}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-[13px] text-text-muted">{t("v2.create.assignRegion")}</dt>
          <dd className="m-0 font-semibold text-text">{viewerBranch.regionName ?? "—"}</dd>
        </div>
      </dl>
      <p className="m-0 text-[13px] text-text-muted">{t("v2.create.assignNote")}</p>
    </Card>
  );

  const credentialsNote = (
    <div role="note" className={cx("flex min-w-0 items-start gap-3 rounded-xl px-4 py-3 text-sm", TONE_SOFT.info)}>
      <KeyRound size={18} aria-hidden="true" className="mt-px shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-text">
        <div className="font-bold">
          {isSmsMode ? t("v2.create.passwordMode.alertTitle") : t("v2.create.alertTitle")}
        </div>
        <div className="text-[13px] leading-[18px]">
          {isSmsMode
            ? t("v2.create.passwordMode.alertText")
            : t(shouldShowRolePanel ? "v2.create.alertText" : "v2.create.alertTextCourier")}
        </div>
      </div>
    </div>
  );

  // ─── O'ng ustun: forma kartasi ────────────────────────────────────────────

  const formDescription =
    role === "courier"
      ? t("v2.create.formDescription.courier")
      : isMarketRole
        ? t("v2.create.formDescription.market")
        : role === "logist"
          ? t("v2.logist.formDescription")
          : role === "investor"
            ? t("v2.create.formDescription.investor")
            : undefined;

  const formTitle = (
    <span className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-sunken text-text-muted"
      >
        <RoleIcon size={20} strokeWidth={2} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span>{t("addRoleTitle", { role: getRoleLabel(role) })}</span>
        {formDescription ? <span className="text-[13px] font-normal text-text-muted">{formDescription}</span> : null}
      </span>
    </span>
  );

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader
        back="/all-users"
        backLabel={t("v2.common.back")}
        title={t("createNewUser")}
        description={
          <>
            {shouldShowRolePanel ? t("v2.create.description") : t("v2.create.descriptionCourierOnly")}
          </>
        }
      />

      <div className="flex flex-wrap items-start gap-6 max-md:gap-4">
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          {rolePanel}
          {credentialsNote}
        </div>

        <form
          id={formId}
          noValidate
          onSubmit={(event) => void handleSubmit(onSubmit)(event)}
          aria-label={t("addRoleTitle", { role: getRoleLabel(role) })}
          className="min-w-0 flex-[3_1_520px]"
        >
          <Card
            as="div"
            padding="none"
            title={formTitle}
            divided
            footer={
              // Telefonda maketdagidek (`*-users-create`: `el-card-foot el-show-mobile`) ustma-ust, to'liq enli — yonma-yon
              // «Yaratish va SMS yuborish» 360 px da kartadan 22 px chiqib, sahifa yonga surilardi.
              <div className="ml-auto flex gap-2 max-md:w-full max-md:flex-col max-md:items-stretch">
                <Button variant="secondary" onClick={goBack} disabled={isPending}>
                  {t("cancel")}
                </Button>
                <Button
                  type="submit"
                  loading={isPending}
                  loadingText={t("v2.create.saving")}
                  leftIcon={isSmsMode ? Send : undefined}
                >
                  {isSmsMode ? t("v2.create.passwordMode.submitSms") : t("save")}
                </Button>
              </div>
            }
          >
            <FormSection title={t("v2.create.sections.main")}>
              <div className={GRID_200}>
                {renderTextField(
                  "fullName",
                  t(isMarketRole ? "v2.create.fields.marketName" : "v2.create.fields.name"),
                  t(isMarketRole ? "v2.create.fields.marketNamePlaceholder" : "v2.create.fields.namePlaceholder"),
                )}
                {phoneField}
                {isStaffRole ? hiredAtField : null}
              </div>
            </FormSection>

            {showBranchField ? (
              <FormSection title={t("v2.create.sections.branch")}>
                <div className={GRID_260}>{branchField}</div>
              </FormSection>
            ) : null}

            {canSetSalary && (role === "admin" || role === "registrator") ? (
              <FormSection title={t("v2.create.sections.salary")}>
                <div className={GRID_260}>
                  {renderMoneyField("salary", t("v2.create.fields.salary"), salaryPlaceholder, { required: true })}
                  {renderPaymentDayField(true)}
                  {showSalaryPayer ? salaryPayerField : null}
                </div>
              </FormSection>
            ) : null}

            {role === "logist" ? (
              <>
                {canSetSalary ? (
                  <FormSection title={t("v2.logist.sections.salary")}>
                    <div className={GRID_260}>
                      {renderMoneyField("salary", t("v2.create.fields.salary"), salaryPlaceholder, {
                        required: true,
                        hint: t("v2.logist.salaryHint"),
                      })}
                      {renderPaymentDayField(false, t("v2.logist.paymentDayHint"))}
                    </div>
                  </FormSection>
                ) : null}
                <FormSection title={t("v2.logist.sections.regions")}>
                  <div className="flex items-start gap-3 rounded-xl bg-sunken px-4 py-3">
                    <MapIcon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-text-subtle" />
                    <p className="m-0 min-w-0 text-[13px] leading-[18px] text-text">{t("v2.logist.regionsNote")}</p>
                  </div>
                </FormSection>
              </>
            ) : null}

            {role === "manager" ? (
              <FormSection title={t(canSetSalary ? "v2.create.sections.salaryTariff" : "v2.salaryTerms.tariffSection")}>
                {canSetSalary ? (
                  <div className={GRID_260}>
                    {renderMoneyField("salary", t("v2.create.fields.salary"), salaryPlaceholder, {
                      required: false,
                      hint: t("v2.create.fields.salaryOptional"),
                    })}
                    {renderPaymentDayField(false)}
                    {salaryPayerField}
                  </div>
                ) : null}
                <div className={GRID_260}>
                  {homeTariff(false)}
                  {centerTariff(false)}
                </div>
              </FormSection>
            ) : null}

            {role === "courier" ? courierWorkArea : null}

            {role === "courier" ? (
              <FormSection
                title={t(canSetSalary ? "v2.create.sections.salaryTariff" : "courierTariff")}
                note={t(canSetSalary ? "v2.create.fields.courierSalaryNote" : "v2.salaryTerms.courierTariffNote")}
              >
                {canSetSalary ? (
                  <div className={GRID_260}>
                    {renderMoneyField("salary", t("v2.create.fields.salary"), salaryPlaceholder, {
                      required: false,
                      hint: t("v2.create.fields.salaryOptional"),
                    })}
                    {renderPaymentDayField(false)}
                    {salaryPayerField}
                  </div>
                ) : null}
                <div className={GRID_260}>
                  {homeTariff(courierTariffsRequired)}
                  {centerTariff(courierTariffsRequired)}
                </div>
              </FormSection>
            ) : null}

            {isMarketRole ? (
              <>
                <FormSection title={t("v2.create.sections.login")}>
                  <div className={GRID_260}>
                    {renderTextField(
                      "username",
                      t("v2.create.fields.login"),
                      t("v2.create.fields.loginPlaceholder"),
                      t("v2.create.fields.loginHint"),
                    )}
                  </div>
                </FormSection>
                <FormSection title={t("v2.create.sections.delivery")}>
                  <Controller
                    control={control}
                    name="deliveryType"
                    render={({ field, fieldState }) => (
                      <Field
                        label={t("v2.create.fields.defaultTariff")}
                        labelAs="span"
                        required
                        hint={t("v2.create.fields.defaultTariffHint")}
                        error={fieldState.error?.message}
                      >
                        <SegmentedControl
                          ariaLabel={t("v2.create.fields.defaultTariff")}
                          value={field.value || ""}
                          onValueChange={(next) => {
                            field.onChange(next);
                            field.onBlur();
                          }}
                          options={[
                            { value: "address", label: t("v2.create.fields.tariffHome") },
                            { value: "center", label: t("v2.create.fields.tariffCenter") },
                          ]}
                          className="self-start max-md:self-stretch"
                        />
                      </Field>
                    )}
                  />
                  <div className={GRID_260}>
                    {homeTariff(true)}
                    {centerTariff(true)}
                  </div>
                </FormSection>
              </>
            ) : null}

            {role === "investor" ? (
              <FormSection title={t("v2.create.sections.investment")} note={t("v2.create.investor.sectionNote")}>
                <div className={GRID_260}>
                  {renderMoneyField(
                    "capital",
                    t("v2.create.investor.capital"),
                    t("v2.create.investor.capitalPlaceholder"),
                    { required: false, hint: t("v2.create.investor.capitalHint") },
                  )}
                  <Controller
                    control={control}
                    name="profitBasis"
                    render={({ field }) => (
                      <Field
                        label={t("v2.create.investor.profitBasis")}
                        labelAs="span"
                        hint={
                          field.value === "fixed"
                            ? t("v2.create.investor.profitBasisFixedHint")
                            : field.value === "gross"
                              ? t("v2.create.investor.profitBasisGrossHint")
                              : t("v2.create.investor.profitBasisNetHint")
                        }
                        className="col-span-full"
                      >
                        <SegmentedControl
                          ariaLabel={t("v2.create.investor.profitBasis")}
                          value={field.value}
                          onValueChange={(next) =>
                            field.onChange(next === "gross" || next === "fixed" ? next : "net")
                          }
                          options={[
                            { value: "net", label: t("v2.create.investor.profitBasisNet") },
                            { value: "gross", label: t("v2.create.investor.profitBasisGross") },
                            { value: "fixed", label: t("v2.create.investor.profitBasisFixed") },
                          ]}
                          className="self-start max-md:self-stretch"
                        />
                      </Field>
                    )}
                  />
                  {profitBasis === "fixed" ? (
                    <>
                      <Controller
                        control={control}
                        name="fixedMode"
                        render={({ field }) => (
                          <Field label={t("v2.create.investor.fixedMode")} labelAs="span">
                            <SegmentedControl
                              ariaLabel={t("v2.create.investor.fixedMode")}
                              value={field.value}
                              onValueChange={(next) => field.onChange(next === "percent" ? "percent" : "amount")}
                              options={[
                                { value: "amount", label: t("v2.create.investor.fixedModeAmount") },
                                { value: "percent", label: t("v2.create.investor.fixedModePercent") },
                              ]}
                              className="self-start max-md:self-stretch"
                            />
                          </Field>
                        )}
                      />
                      {fixedMode === "amount" ? (
                        renderMoneyField(
                          "monthlyAmount",
                          t("v2.create.investor.monthlyAmount"),
                          t("v2.create.investor.monthlyAmountPlaceholder"),
                          { required: true, hint: t("v2.create.investor.monthlyAmountHint") },
                        )
                      ) : (
                        <Controller
                          control={control}
                          name="monthlyPercent"
                          render={({ field, fieldState }) => (
                            <Field
                              label={t("v2.create.investor.monthlyPercent")}
                              required
                              hint={t("v2.create.investor.monthlyPercentHint")}
                              error={fieldState.error?.message}
                            >
                              <TextInput
                                name={field.name}
                                value={field.value}
                                onValueChange={field.onChange}
                                onBlur={field.onBlur}
                                inputMode="decimal"
                                suffix="%"
                                placeholder={t("v2.create.investor.monthlyPercentPlaceholder")}
                              />
                            </Field>
                          )}
                        />
                      )}
                    </>
                  ) : (
                    <Controller
                      control={control}
                      name="sharePercent"
                      render={({ field, fieldState }) => (
                        <Field
                          label={t("v2.create.investor.sharePercent")}
                          hint={t("v2.create.investor.sharePercentHint")}
                          error={fieldState.error?.message}
                        >
                          <TextInput
                            name={field.name}
                            value={field.value}
                            onValueChange={field.onChange}
                            onBlur={field.onBlur}
                            inputMode="decimal"
                            suffix="%"
                            placeholder={t("v2.create.investor.sharePercentPlaceholder")}
                          />
                        </Field>
                      )}
                    />
                  )}
                  <Controller
                    control={control}
                    name="investedAt"
                    render={({ field, fieldState }) => (
                      <Field
                        label={t("v2.create.investor.investedAt")}
                        labelAs="span"
                        hint={t("v2.create.investor.investedAtHint")}
                        error={fieldState.error?.message}
                      >
                        <DateInput
                          value={field.value}
                          onChange={field.onChange}
                          max={todayISODay()}
                          invalid={Boolean(fieldState.error)}
                          aria-label={t("v2.create.investor.investedAt")}
                        />
                      </Field>
                    )}
                  />
                </div>
              </FormSection>
            ) : null}

            {/* aidsxJ2H: «Parol» — maket `superadmin-users-create-password-sms` (barcha rollar). */}
            <FormSection title={t("v2.create.passwordMode.section")}>
              <PasswordModeSection
                mode={passwordMode}
                onModeChange={(next) => {
                  setValue("passwordMode", next);
                  clearErrors(["password", "passwordRepeat"]);
                }}
                mustChangePassword={mustChangePassword}
                onMustChangePasswordChange={(next) => setValue("mustChangePassword", next)}
                phone={smsPhone}
                passwordField={
                  <div className={GRID_260}>
                    {passwordField}
                    {passwordRepeatField}
                  </div>
                }
                disabled={isPending}
              />
            </FormSection>
          </Card>
        </form>
      </div>

      {created ? (
        <PasswordSmsResultDialog
          open
          user={created.user}
          initialSms={created.sms}
          viewerRole={authRole}
          primaryLabel={t(created.isLogist ? "v2.passwordSms.openLogistAssignment" : "v2.passwordSms.openUser")}
          onPrimary={() => {
            navigate(
              created.isLogist
                ? logistAssignmentPath(created.user.id)
                : created.user.id
                  ? `/all-users/${encodeURIComponent(created.user.id)}`
                  : "/all-users",
            );
          }}
          onCreateAnother={() => {
            setCreated(null);
            paymentDayManualRef.current = false;
            reset(initialFormFor(role));
          }}
          onClose={goBack}
        />
      ) : null}
    </div>
  );
});

CreateUserForm.displayName = "CreateUserForm";

/** `readViewerBranch` har chaqiruvda yangi obyekt — selektor qayta chizishni maydonlar bo'yicha solishtiradi. */
function shallowBranch(left: ReturnType<typeof readViewerBranch>, right: ReturnType<typeof readViewerBranch>) {
  return (
    left.id === right.id &&
    left.name === right.name &&
    left.type === right.type &&
    left.regionId === right.regionId &&
    left.regionName === right.regionName
  );
}
