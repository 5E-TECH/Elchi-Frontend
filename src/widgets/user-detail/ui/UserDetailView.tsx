// dizayn-v2: superadmin-users-detail, admin-users-detail, manager-users-detail, superadmin-users-detail-telegram, admin-users-detail-telegram
import { memo, useId, useMemo, useState, type ReactNode } from "react";
import { useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  Calendar,
  Clock,
  History,
  LogIn,
  Pencil,
  Phone,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { RootState } from "../../../app/config/store";
import { orderDisplayStatus, OrderStatusBadge } from "../../../entities/order";
import { useUser } from "../../../entities/user/api/userApi";
import { hasActivity, lastActivityAt } from "../../../entities/user/lib/activity";
import { getUserRoleLabelKey } from "../../../entities/user/lib/role";
import { ActivityTime, UserOnlineBadge, useActivityNow } from "../../../entities/user/ui/UserActivityStatus";
import type { ExpenseProofCondition, Order, User, UserStatus } from "../../../entities/user/types/user";
import { TransferCourierButton } from "../../../features/courier-transfer-branch";
import { canManagePasswordSms } from "../../../features/user/password-sms/model/passwordSms";
import { ResetPasswordSmsButton } from "../../../features/user/password-sms/ui/ResetPasswordSmsButton";
import { runUserRequest } from "../../../features/user/lib/userRequest";
import { readViewerBranch } from "../../../features/user/lib/viewerBranch";
import { UpdateUserModal } from "../../../features/user/update-user/ui/UpdateUserModal";
import { cx } from "../../../shared/lib/cx";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { formatDateLocalized, formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { isCompleteUzbekistanPhone, toUzbekistanPhoneValue, UZBEKISTAN_PHONE_PREFIX } from "../../../shared/lib/phone";
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  PageHeader,
  Pressable,
  TextInput,
  type DataTableColumn,
  type Tone,
} from "../../../shared/ui/primitives";
import { canViewSalaryAccount, SALARIED_ROLES } from "../model/salaryAccount";
import { CourierRegionsCard } from "./CourierRegionsCard";
import { MarketTelegramGroupsCard } from "./MarketTelegramGroupsCard";
import { OperatorAccountSection } from "./OperatorAccountSection";
import { SalaryAccountSection } from "./SalaryAccountSection";

const STATUS_TONE: Record<UserStatus, Tone> = { active: "success", inactive: "neutral", blocked: "danger" };

/**
 * Kalit qatori (`.el-switch`, CODE-MAP 2.2): matn chapda, kalit o'ngda; butun qator bosilmaydi — kalit tugma.
 * `warning` — izoh ostidagi ogohlantirish (`TriangleAlert` + matn, `role="note"`; `MarketTelegramGroupsCard` dagidek).
 */
const SettingSwitch = ({
  title,
  description,
  warning,
  checked,
  disabled,
  busy,
  onToggle,
}: {
  title: string;
  description?: string;
  warning?: string;
  checked: boolean;
  disabled?: boolean;
  busy?: boolean;
  onToggle?: () => void;
}) => {
  const descriptionId = useId();
  const warningId = useId();
  const describedBy = [description ? descriptionId : null, warning ? warningId : null].filter(Boolean).join(" ");
  return (
    <div className="flex min-h-16 items-center gap-4 border-t border-border px-5 py-3 first:border-t-0 max-md:px-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="m-0 text-sm font-semibold text-text">{title}</h3>
        {description ? (
          <p id={descriptionId} className="m-0 text-[13px] text-text-muted">
            {description}
          </p>
        ) : null}
        {warning ? (
          <p
            id={warningId}
            role="note"
            className="m-0 mt-1 inline-flex items-start gap-1.5 text-[13px] leading-[18px] text-warning-fg"
          >
            <TriangleAlert aria-hidden="true" size={14} strokeWidth={2} className="mt-0.5 shrink-0" />
            {warning}
          </p>
        ) : null}
      </div>
      <Pressable
        role="switch"
        aria-checked={checked}
        aria-label={title}
        aria-describedby={describedBy || undefined}
        aria-busy={busy || undefined}
        disabled={disabled || !onToggle}
        onClick={onToggle}
        className="group relative inline-flex h-11 w-12 shrink-0 items-center justify-center disabled:cursor-not-allowed"
      >
        <span
          aria-hidden="true"
          className={cx(
            "relative h-5 w-9 rounded-full transition-colors duration-150 motion-reduce:transition-none group-disabled:opacity-45",
            checked ? "bg-action" : "bg-border-strong",
          )}
        >
          <span
            className={cx(
              "absolute left-0.5 top-0.5 size-4 rounded-full bg-on-solid transition-transform duration-150 motion-reduce:transition-none",
              checked && "translate-x-4",
            )}
          />
        </span>
      </Pressable>
    </div>
  );
};

type ProblemPhoneMutation = ReturnType<typeof useUser>["updateMarketProblemPhone"];

/**
 * (Dilshod 2026-11-12) Market «Qo'shimcha raqam» — chekdagi «Muammo bo'lsa» qatori.
 *  - O'chiq (sukut) — chekda hozirgi raqam (viloyat logisti yoki umumiy raqam), hech narsa yuborilmaydi.
 *  - Kalit yoqilsa raqam maydoni chiqadi; «Saqlash» — `PATCH admin/markets/:id`
 *    `{ problem_phone_enabled: true, problem_phone: "+998…" }`. Shundan keyin shu marketning HAMMA chekida
 *    «Muammo bo'lsa» qatorida shu raqam (backend `problem_contacts`, `source: "market"`).
 *  - Yoqiq holatda raqamni almashtirish — o'sha maydon va «Saqlash».
 *  - O'chirish — darhol `{ problem_phone_enabled: false }` (raqam backendda qoladi, qayta yoqilganda maydonda turadi).
 * Faqat superadmin/admin (backend ham shunday — boshqasiga 403). Saqlangach `user` yangilanadi va komponent
 * `key` bilan qayta tug'iladi — qoralama saqlangan qiymatdan boshlanadi.
 */
const MarketProblemPhoneSetting = ({ user, mutation }: { user: User; mutation: ProblemPhoneMutation }) => {
  const { t } = useTranslation(["users", "common"]);
  const enabled = user.problem_phone_enabled === true;
  const savedPhone = user.problem_phone ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(savedPhone || UZBEKISTAN_PHONE_PREFIX);
  const [error, setError] = useState<string | null>(null);
  const open = enabled || editing;
  const unchanged = enabled && toUzbekistanPhoneValue(draft) === savedPhone;

  const handleToggle = async () => {
    setError(null);
    if (!enabled) {
      setEditing((value) => !value);
      return;
    }
    await runUserRequest({
      t,
      request: () => mutation.mutateAsync({ id: user.id, problem_phone_enabled: false }),
      successMessage: t("marketProblemPhoneDisabled"),
      errorMessage: t("editUserError"),
    });
  };

  const handleSave = async () => {
    if (!isCompleteUzbekistanPhone(draft)) {
      setError(t("v2.detail.marketProblemPhoneInvalid"));
      return;
    }
    await runUserRequest({
      t,
      request: () =>
        mutation.mutateAsync({
          id: user.id,
          problem_phone_enabled: true,
          problem_phone: toUzbekistanPhoneValue(draft),
        }),
      successMessage: t("marketProblemPhoneSaved"),
      errorMessage: t("editUserError"),
    });
  };

  return (
    <>
      <SettingSwitch
        title={t("v2.detail.marketProblemPhone")}
        description={t("v2.detail.marketProblemPhoneHint")}
        checked={open}
        busy={mutation.isPending}
        disabled={mutation.isPending}
        onToggle={() => void handleToggle()}
      />
      {open ? (
        <form
          className="flex flex-wrap items-start gap-3 px-5 pb-4 max-md:px-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          <Field
            label={t("v2.detail.marketProblemPhoneLabel")}
            required
            hint={t("v2.detail.marketProblemPhoneFieldHint")}
            error={error ?? undefined}
            className="min-w-0 flex-[1_1_240px] sm:max-w-xs"
          >
            <TextInput
              mode="phone"
              value={draft}
              disabled={mutation.isPending}
              onValueChange={(value) => {
                setDraft(value);
                setError(null);
              }}
            />
          </Field>
          <Button
            type="submit"
            variant="primary"
            className="mt-6 max-md:mt-0"
            loading={mutation.isPending}
            disabled={mutation.isPending || unchanged}
          >
            {t("v2.detail.marketProblemPhoneSave")}
          </Button>
        </form>
      ) : null}
    </>
  );
};

/** «Aloqa va sanalar» bandi (`.el-stat-icon` + yorliq + qiymat). */
const ContactItem = ({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: ReactNode }) => (
  <div className="flex min-w-0 items-center gap-3">
    <span
      aria-hidden="true"
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-sunken text-text-muted"
    >
      <Icon size={18} strokeWidth={2} />
    </span>
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[13px] text-text-muted">{label}</span>
      <span className="font-semibold text-text wrap-break-word">{value}</span>
    </div>
  </div>
);

/**
 * pe71yf8L — «Oxirgi kirish» / «Oxirgi faollik» qiymati: to'liq sana-vaqt + ostida nisbiy («2 soat oldin»). `null` —
 * hech kirmagan; `undefined` — faollik ma'lumoti kelmadi («—»).
 */
const ActivityMoment = ({ value, now }: { value: string | null | undefined; now: number }) => {
  const { t, i18n } = useTranslation("users");
  if (value === undefined) return <>—</>;
  if (value === null) return <>{t("activity.never")}</>;
  return (
    <span className="flex flex-col gap-0.5">
      <span>{formatDateTimeLocalized(value, { language: i18n.resolvedLanguage ?? i18n.language })}</span>
      <ActivityTime value={value} now={now} className="text-[13px] font-normal text-text-muted" />
    </span>
  );
};

/** Ta'rif ro'yxati qatori (Tarif, Profil ma'lumotlari): nom chapda, qiymat o'ngda (desktopda ustunda). */
const InfoRow = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 py-1.5 text-sm">
    <dt className="text-text-muted">{label}</dt>
    <dd className="m-0 font-semibold text-text wrap-break-word">{value}</dd>
  </div>
);

export interface UserDetailViewProps {
  user: User;
  /**
   * «← Foydalanuvchilar» havolasi: `/all-users` (sukut) yoki `true` — tarixda orqaga («Orqaga»;
   * `/new-orders/userDetail/:id` route'i — sahifa boshqa bo'limdan ochiladi).
   */
  back?: string | true;
}

/**
 * FOYDALANUVCHI TAFSILOTI — `/all-users/:id` va `/new-orders/userDetail/:id` (dizayn v2).
 *
 * Maketlar: `superadmin-users-detail` / `admin-users-detail` (market: sarlavha + holat, «{Rol} · Login: …»,
 * «Tahrirlash»; «Aloqa va sanalar»; «Ruxsatlar» (darhol saqlanadi) + «Tarif» + «Telegram token»),
 * `superadmin-users-courier-transfer-dialog` (kuryer: «Boshqa filialga o'tkazish», «Ruxsatlar · Qo'shimcha
 * xarajat», «Tarif»), `manager-users-detail` (rol va holat badge'lari, «{filial} · {telefon}», «Profil
 * ma'lumotlari»). «Faoliyat» (Taklif) va menejerdagi «Oylik maosh» kartasi CHIZILMAYDI (spec §6, §9.9).
 * Mijoz (`customer`, maket yo'q — eng yaqini `superadmin-users-detail`): «Aloqa va sanalar» + buyurtmalar jadvali.
 * FY-1: market «Tarif» kartasida «AI narxi (1 buyurtma)» (`superadmin-users-edit-market-ai`) — faqat marketga
 * belgilangan qiymat; `null` (global narx) bo'lsa qator yo'q (FY-S5); faqat superadmin/admin (tahrirda ham menejerda
 * yashirin). Logist — «Profil ma'lumotlari»da maosh va
 * to'lov kuni (xodimlar kabi).
 *
 * Xulq (eski, o'chirilgan `UserDetailWidget` dan): ruxsat bayroqlari, har kalit mutatsiyasi va
 * xabarlari, kutish holatlari, «Tahrirlash» — `UpdateUserModal`, kuryer o'tkazish — `TransferCourierButton`.
 * TG-B (`*-users-detail-telegram`): market tafsilotida superadmin va admin uchun «Telegram guruhi» kartasi
 * (`MarketTelegramGroupsCard`: har tur holati va «Ulash», «Guruhda mijoz ismi va telefoni» kaliti — «Ruxsatlar»
 * dan ko'chdi). Menejer va ro'yxatchi kartani ham, kalitni ham ko'rmaydi (maket `manager-users-detail`).
 * Kuryer tafsilotida superadmin va admin uchun «Xizmat viloyatlari» kartasi (`CourierRegionsCard`, ega qarori
 * 2026-11-15; maket yo'q — eng yaqini `superadmin-users-detail`).
 * B1te60bD (ega 2026-11-18): market operatori tafsilotida superadmin va admin uchun «Hisob» bo'limi
 * (`OperatorAccountSection`: Ishlab topdi · To'landi · Qoldiq, «To'lovlar», «Daromadlar») — FAQAT O'QISH, market
 * o'zi to'laydi va yozadi (F2qp6FtE). Maket yo'q — eng yaqini `market_operator-earnings`, `superadmin-users-detail`.
 * Ega 2026-12-07: maoshli xodimda (adminlar ham) «Maosh hisobi» bo'limi (`SalaryAccountSection`: qoldiq, yozuvlar,
 * maosh shartlari o'zgarishi; superadmin — «Tuzatish», «Qaytarish»), «Profil ma'lumotlari»da «Ishga kirgan sana».
 * Bot kassir yordamchisi (ega 2026-12-07; 2026-12-19 dan adminniki «AI yordamchi → Kirish huquqi» oynasida, AI
 * yordamchi bilan bitta kalit): superadmin tafsilotida FAQAT superadmin uchun «Ruxsatlar» da
 * «Telegram kassir yordamchisi» kaliti (`bot_cashier_enabled`, darhol saqlanadi); xodim Telegram'i ulanmagan bo'lsa
 * (`telegram_linked: false`) kalit ostida eslatma. Maket yo'q — eng yaqini `superadmin-users-detail` («Ruxsatlar»).
 */
export const UserDetailView = memo(({ user, back = "/all-users" }: UserDetailViewProps) => {
  const { t, i18n } = useTranslation(["users", "common", "salary"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const navigate = useNavigate();
  const [showEdit, setShowEdit] = useState(false);
  const {
    updateUser,
    updateMarketAddOrder,
    updateMarketExpenseProof,
    updateMarketCancelledHandoverQr,
    updateMarketExtraCost,
    updateMarketCashboxDebt,
    updateMarketSaleConfirm,
    updateMarketProblemPhone,
  } = useUser();
  const currentRole = useSelector((state: RootState) => state.role.role);
  const viewerId = useSelector((state: RootState) => state.role.id);
  const viewerBranchName = useSelector((state: RootState) => readViewerBranch(state.user.user).name);

  const canManagePrivilegedToggles = currentRole === "admin" || currentRole === "superadmin";
  const isManagerViewer = currentRole === "manager";
  const isMarket = user.role === "market" || user.role === "marketing";
  const isCourier = user.role === "courier";
  const isCustomer = user.role === "customer";
  const canReceiveExtraCostPermission = user.role === "manager" || user.role === "courier";
  // Per-menejer sotish/bekor qilish ruxsati — faqat menejer rolida ko'rsatiladi.
  const canReceiveSellCancelPermission = user.role === "manager";
  // Bot kassir yordamchisi (ega 2026-12-07): backend `PATCH /users/:id` → `bot_cashier_enabled` ni faqat SUPERADMIN
  // o'zgartiradi (boshqasi — 403). Adminning kaliti bu yerda EMAS (ega 2026-12-19): «AI yordamchi → Kirish huquqi»
  // dagi bitta kalit sayt va botni birga boshqaradi. Superadmin u oynada yo'q («Doim kiradi») — o'zi uchun shu yerda.
  const showBotCashier = currentRole === "superadmin" && user.role === "superadmin";
  // Admin filial sahifalarini ocha olmaydi — kuryerni o'tkazishning uning uchun yagona kirish joyi shu sahifa.
  const canTransferCourier = isCourier && canManagePrivilegedToggles;
  const isSelfView = String(viewerId ?? "") === String(user.id);
  // KQINMdeQ (ega, 2026-11-17): huquq backend'da — nishonning HOZIRGI filiali bo'yicha (`created_by` emas).
  // `can_manage` (`GET /users/:id`) — so'rovchi shu foydalanuvchini `PATCH /users/:id` bilan boshqara oladimi:
  // menejerga o'z filialidagi kuryer va ro'yxatchi; boshqa menejer va o'zi yaratgan market (2026-11-12, faqat
  // ko'rish) — yo'q. Maydon kelmasa (eski backend) — zaxira: menejer ko'ruvchiga market va boshqa menejerda
  // «Tahrirlash» yo'q.
  const canEdit =
    user.can_manage ?? !(isManagerViewer && (isMarket || (user.role === "manager" && !isSelfView)));
  // xtXKLUwT: backend bilan bir xil huquq; o'ziga — 403 (o'z parolini profilda almashtiradi). KQINMdeQ: menejer —
  // o'z filialidagi kuryer va ro'yxatchi; `can_manage: false` (boshqa filialga o'tkazilgan va h.k.) — tugma yo'q.
  const canResetPassword =
    !isSelfView && user.can_manage !== false && canManagePasswordSms(currentRole, user.role);
  // «Telegram guruhi» (holat, «Ulash», PII kaliti) — superadmin va admin (ega javobi tg-link S2; backend
  // `GET /notifications` va `POST /telegram/link-code` ikkalasiga ochiq).
  const showMarketTelegramGroups = isMarket && canManagePrivilegedToggles;
  // «Xizmat viloyatlari» (`GET / PUT couriers/:id/regions` — SUPERADMIN, ADMIN): HQ kuryeri shu viloyatlar
  // pochtasida «HQ kuryeriga» ro'yxatida chiqadi (ega qarori 2026-11-15).
  const showCourierRegions = isCourier && canManagePrivilegedToggles;
  // B1te60bD: operator hisobi (`GET finance/operators/:id/*` — SUPERADMIN, ADMIN, MANAGER) — ko'rish faqat superadmin
  // va admin uchun (ega 2026-11-18), yozish amali yo'q.
  const showOperatorAccount = user.role === "market_operator" && canManagePrivilegedToggles;
  // Ega 2026-12-07: har maoshli xodimning (adminlar ham) maosh hisobi — superadmin, admin, menejer (o'z filiali;
  // boshqasida 403 — bo'lim jim yashiriladi) va xodimning o'zi ko'radi. Amallar (tuzatish, qaytarish) — faqat superadmin.
  const showSalaryAccount = canViewSalaryAccount({ userRole: user.role, viewerRole: currentRole, isSelf: isSelfView });
  const proofConditions = useMemo(
    () => (Array.isArray(user.expense_proof_conditions) ? user.expense_proof_conditions : []),
    [user.expense_proof_conditions],
  );

  const roleLabel = t(getUserRoleLabelKey(user.role));
  const status: UserStatus = user.status in STATUS_TONE ? user.status : "inactive";
  const money = (value: number | null | undefined) => formatMoneyLocalized(Number(value ?? 0), { language });
  const date = (value: string | null | undefined) => (value ? formatDateLocalized(value, { language }) : "—");
  const phone = formatPhone(user.phone_number);
  // pe71yf8L: market / market operatori — «Faollik», «Oxirgi kirish», «Oxirgi faollik» (backend `GET /users/:id`).
  const showActivity = hasActivity(user);
  const now = useActivityNow(showActivity);

  // ─── Mutatsiyalar ─────────────────
  const editError = t("editUserError");

  const handleToggleExtraCostPermission = async () => {
    if (!canReceiveExtraCostPermission || !canManagePrivilegedToggles) return;
    const nextValue = !user.can_add_extra_cost;
    await runUserRequest({
      t,
      request: () => updateUser.mutateAsync({ id: user.id, data: { can_add_extra_cost: nextValue } }),
      successMessage: nextValue ? t("extraCostPermissionEnabled") : t("extraCostPermissionDisabled"),
      errorMessage: editError,
    });
  };

  const handleToggleSellCancelPermission = async () => {
    if (!canReceiveSellCancelPermission || !canManagePrivilegedToggles) return;
    const nextValue = !user.can_sell_cancel;
    await runUserRequest({
      t,
      request: () => updateUser.mutateAsync({ id: user.id, data: { can_sell_cancel: nextValue } }),
      successMessage: nextValue ? t("sellCancelPermissionEnabled") : t("sellCancelPermissionDisabled"),
      errorMessage: editError,
    });
  };

  const handleToggleBotCashier = async () => {
    if (!showBotCashier) return;
    const nextValue = user.bot_cashier_enabled !== true;
    await runUserRequest({
      t,
      request: () => updateUser.mutateAsync({ id: user.id, data: { bot_cashier_enabled: nextValue } }),
      successMessage: nextValue ? t("v2.detail.botCashierEnabled") : t("v2.detail.botCashierDisabled"),
      errorMessage: editError,
      // Backend matni faqat o'zbekcha — 403/400 uchun tanlangan tildagi tushunarli matn.
      describeError: (error) => {
        const status = getErrorStatus(error);
        if (status === 403) return t("v2.detail.botCashierForbidden");
        if (status === 400) return t("v2.detail.botCashierRoleError");
        return undefined;
      },
    });
  };

  const handleToggleMarketAddOrder = async () => {
    if (!isMarket || !canManagePrivilegedToggles) return;
    const nextValue = !user.add_order;
    await runUserRequest({
      t,
      request: () => updateMarketAddOrder.mutateAsync({ id: user.id, add_order: nextValue }),
      successMessage: nextValue
        ? t("marketAddOrderEnabled", { defaultValue: "Market uchun buyurtma qo'shish yoqildi" })
        : t("marketAddOrderDisabled", { defaultValue: "Market uchun buyurtma qo'shish o'chirildi" }),
      errorMessage: editError,
    });
  };

  const marketExtraCostEnabled = user.extra_cost_enabled === true;
  const marketExtraCostPaidByPost = user.extra_cost_paid_by_post === true;
  // Pochta qoplasa market tasdig'i so'ralmaydi — kalit o'chiq ko'rinadi (saqlangan qiymat o'zgarmaydi).
  const marketExtraCostApproval = !marketExtraCostPaidByPost && user.extra_cost_requires_approval !== false;

  const handleToggleMarketExtraCost = async () => {
    if (!isMarket || !canManagePrivilegedToggles) return;
    const nextValue = !marketExtraCostEnabled;
    await runUserRequest({
      t,
      request: () => updateMarketExtraCost.mutateAsync({ id: user.id, extra_cost_enabled: nextValue }),
      successMessage: nextValue ? t("marketExtraCostEnabled") : t("marketExtraCostDisabled"),
      errorMessage: editError,
    });
  };

  const handleToggleMarketExtraCostApproval = async () => {
    if (!isMarket || !canManagePrivilegedToggles) return;
    const nextValue = !marketExtraCostApproval;
    await runUserRequest({
      t,
      request: () => updateMarketExtraCost.mutateAsync({ id: user.id, extra_cost_requires_approval: nextValue }),
      successMessage: nextValue ? t("marketExtraCostApprovalEnabled") : t("marketExtraCostApprovalDisabled"),
      errorMessage: editError,
    });
  };

  const handleToggleMarketExtraCostPaidByPost = async () => {
    if (!isMarket || !canManagePrivilegedToggles) return;
    const nextValue = !marketExtraCostPaidByPost;
    await runUserRequest({
      t,
      request: () => updateMarketExtraCost.mutateAsync({ id: user.id, extra_cost_paid_by_post: nextValue }),
      successMessage: nextValue ? t("marketExtraCostPaidByPostEnabled") : t("marketExtraCostPaidByPostDisabled"),
      errorMessage: editError,
    });
  };

  const marketCashboxDebtEnabled = user.cashbox_debt_enabled === true;

  const handleToggleMarketCashboxDebt = async () => {
    if (!isMarket || !canManagePrivilegedToggles) return;
    const nextValue = !marketCashboxDebtEnabled;
    await runUserRequest({
      t,
      request: () => updateMarketCashboxDebt.mutateAsync({ id: user.id, cashbox_debt_enabled: nextValue }),
      successMessage: nextValue ? t("marketCashboxDebtEnabled") : t("marketCashboxDebtDisabled"),
      errorMessage: editError,
    });
  };

  // (2026-12-11) Sukut yoqiq: maydonsiz eski javob ham «yoqiq».
  const marketSaleConfirmEnabled = user.sale_confirm_enabled !== false;

  const handleToggleMarketSaleConfirm = async () => {
    if (!isMarket || !canManagePrivilegedToggles) return;
    const nextValue = !marketSaleConfirmEnabled;
    await runUserRequest({
      t,
      request: () => updateMarketSaleConfirm.mutateAsync({ id: user.id, sale_confirm_enabled: nextValue }),
      successMessage: nextValue ? t("marketSaleConfirmEnabled") : t("marketSaleConfirmDisabled"),
      errorMessage: editError,
    });
  };

  const handleToggleMarketProof = async (condition: ExpenseProofCondition) => {
    if (!isMarket || !canManagePrivilegedToggles) return;
    const nextConditions = proofConditions.includes(condition)
      ? proofConditions.filter((item) => item !== condition)
      : [...proofConditions, condition];
    await runUserRequest({
      t,
      request: () =>
        updateMarketExpenseProof.mutateAsync({ id: user.id, expense_proof_conditions: nextConditions }),
      successMessage: nextConditions.includes(condition)
        ? t("marketProofEnabled", { defaultValue: "Market uchun rasm/video isbot yoqildi" })
        : t("marketProofDisabled", { defaultValue: "Market uchun rasm/video isbot o'chirildi" }),
      errorMessage: editError,
    });
  };

  const handleToggleMarketCancelledHandoverQr = async () => {
    if (!isMarket || !canManagePrivilegedToggles) return;
    const nextValue = user.cancelled_handover_qr_required === false;
    await runUserRequest({
      t,
      request: () =>
        updateMarketCancelledHandoverQr.mutateAsync({ id: user.id, cancelled_handover_qr_required: nextValue }),
      successMessage: nextValue
        ? t("cancelledHandoverQrEnabled", {
            defaultValue: "Bekor qilingan buyurtmalarni topshirishda market QR talabi yoqildi",
          })
        : t("cancelledHandoverQrDisabled", {
            defaultValue: "Bekor qilingan buyurtmalarni topshirishda market QR talabi o'chirildi",
          }),
      errorMessage: editError,
    });
  };

  // ─── Sarlavha ──────────────────────────────────────────────────────────────
  // Foydalanuvchining O'Z filiali (kGIjOciz, `GET /users/:id` → `branch`); ilgari ko'ruvchining (menejer) filiali
  // olinardi. Eski javobda `branch` yo'q bo'lsa — menejer ko'ruvchida o'z filiali (u faqat o'z filiali
  // xodimlarini ko'radi).
  // Market filialga bog'lanmagan — menejer ko'ruvchida ham uning filiali qo'yilmaydi (faqat telefon).
  const branchName = user.branch?.name?.trim() || (isManagerViewer && !isMarket ? viewerBranchName : null) || null;
  const description = isManagerViewer
    ? branchName
      ? t("v2.detail.descriptionBranch", { branch: branchName, phone })
      : phone
    : user.username && !isCustomer
      ? branchName
        ? t("v2.detail.descriptionWithBranch", { role: roleLabel, branch: branchName, login: user.username })
        : t("v2.detail.description", { role: roleLabel, login: user.username })
      : branchName
        ? t("v2.detail.descriptionNoLoginBranch", { role: roleLabel, branch: branchName })
        : t("v2.detail.descriptionNoLogin", { role: roleLabel });

  const headerMeta = (
    <span className="inline-flex flex-wrap items-center gap-2">
      {isManagerViewer ? <Badge>{roleLabel}</Badge> : null}
      <Badge tone={STATUS_TONE[status]} dot>
        {t(`v2.common.status.${status}`)}
      </Badge>
    </span>
  );

  const actions = (
    <>
      {canTransferCourier ? (
        <TransferCourierButton variant="secondary" courierId={user.id} courierName={user.name} />
      ) : null}
      {canResetPassword ? (
        <ResetPasswordSmsButton
          user={{
            id: String(user.id),
            name: user.name,
            phoneNumber: user.phone_number ?? null,
            role: user.role,
            roleLabel,
          }}
          viewerRole={currentRole}
        />
      ) : null}
      {canEdit ? (
        <Button leftIcon={Pencil} onClick={() => setShowEdit(true)}>
          {t("edit")}
        </Button>
      ) : null}
    </>
  );

  // ─── Kartalar ──────────────────────────────────────────────────────────────
  const showExtraCost = canReceiveExtraCostPermission && canManagePrivilegedToggles;
  const showSellCancel = canReceiveSellCancelPermission && canManagePrivilegedToggles;
  const permissionsCard =
    isMarket || showExtraCost || showSellCancel || showBotCashier ? (
      <Card
        as="section"
        title={t("v2.detail.permissions")}
        actions={<span className="text-[13px] text-text-muted">{t("v2.detail.permissionsHint")}</span>}
        divided
        padding="none"
      >
        {isMarket ? (
          <>
            <SettingSwitch
              title={t("v2.detail.addOrder")}
              description={t("v2.detail.addOrderHint")}
              checked={Boolean(user.add_order)}
              busy={updateMarketAddOrder.isPending}
              disabled={updateMarketAddOrder.isPending}
              onToggle={canManagePrivilegedToggles ? () => void handleToggleMarketAddOrder() : undefined}
            />
            <SettingSwitch
              title={t("v2.detail.handoverQr")}
              description={t("v2.detail.handoverQrHint")}
              checked={user.cancelled_handover_qr_required !== false}
              busy={updateMarketCancelledHandoverQr.isPending}
              disabled={updateMarketCancelledHandoverQr.isPending}
              onToggle={canManagePrivilegedToggles ? () => void handleToggleMarketCancelledHandoverQr() : undefined}
            />
            {canManagePrivilegedToggles ? (
              <>
                <SettingSwitch
                  title={t("v2.detail.marketExtraCost")}
                  description={t("v2.detail.marketExtraCostHint")}
                  checked={marketExtraCostEnabled}
                  busy={updateMarketExtraCost.isPending}
                  disabled={updateMarketExtraCost.isPending}
                  onToggle={() => void handleToggleMarketExtraCost()}
                />
                <SettingSwitch
                  title={t("v2.detail.marketExtraCostPaidByPost")}
                  description={t("v2.detail.marketExtraCostPaidByPostHint")}
                  checked={marketExtraCostPaidByPost}
                  busy={updateMarketExtraCost.isPending}
                  disabled={updateMarketExtraCost.isPending || !marketExtraCostEnabled}
                  onToggle={() => void handleToggleMarketExtraCostPaidByPost()}
                />
                <SettingSwitch
                  title={t("v2.detail.marketExtraCostApproval")}
                  description={
                    marketExtraCostPaidByPost
                      ? t("v2.detail.marketExtraCostApprovalByPostHint")
                      : t("v2.detail.marketExtraCostApprovalHint")
                  }
                  checked={marketExtraCostApproval}
                  busy={updateMarketExtraCost.isPending}
                  disabled={updateMarketExtraCost.isPending || !marketExtraCostEnabled || marketExtraCostPaidByPost}
                  onToggle={() => void handleToggleMarketExtraCostApproval()}
                />
                <SettingSwitch
                  title={t("v2.detail.marketCashboxDebt")}
                  description={t("v2.detail.marketCashboxDebtHint")}
                  checked={marketCashboxDebtEnabled}
                  busy={updateMarketCashboxDebt.isPending}
                  disabled={updateMarketCashboxDebt.isPending}
                  onToggle={() => void handleToggleMarketCashboxDebt()}
                />
                <SettingSwitch
                  title={t("v2.detail.marketSaleConfirm")}
                  description={t("v2.detail.marketSaleConfirmHint")}
                  checked={marketSaleConfirmEnabled}
                  busy={updateMarketSaleConfirm.isPending}
                  disabled={updateMarketSaleConfirm.isPending}
                  onToggle={() => void handleToggleMarketSaleConfirm()}
                />
                <MarketProblemPhoneSetting
                  key={`${user.id}:${user.problem_phone_enabled === true}:${user.problem_phone ?? ""}`}
                  user={user}
                  mutation={updateMarketProblemPhone}
                />
                <div className="flex flex-col gap-0.5 border-t border-border px-5 pb-1 pt-4 max-md:px-4">
                  <h3 className="m-0 text-xs font-semibold uppercase tracking-[.05em] text-text-muted">
                    {t("v2.detail.proofTitle")}
                  </h3>
                  <p className="m-0 text-[13px] text-text-muted">{t("v2.detail.proofHint")}</p>
                </div>
                {/* Bo'lim sarlavhasidan keyingi birinchi qatorda chiziq yo'q (maket). */}
                <div>
                  {(
                    [
                      ["sell_any", "sellProof"],
                      ["cancel_any", "cancelProof"],
                      ["sell_extra_cost", "sellExtraProof"],
                      ["cancel_extra_cost", "cancelExtraProof"],
                      ["partly_sell", "partlySellProof"],
                    ] as const
                  ).map(([condition, key]) => (
                    <SettingSwitch
                      key={condition}
                      title={t(`v2.detail.${key}`)}
                      description={t(`v2.detail.${key}Hint`)}
                      checked={proofConditions.includes(condition)}
                      busy={updateMarketExpenseProof.isPending}
                      disabled={updateMarketExpenseProof.isPending}
                      onToggle={() => void handleToggleMarketProof(condition)}
                    />
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : null}
        {showExtraCost ? (
          <SettingSwitch
            title={t("v2.detail.extraCost")}
            description={isCourier ? t("v2.detail.extraCostHint") : undefined}
            checked={Boolean(user.can_add_extra_cost)}
            busy={updateUser.isPending}
            disabled={updateUser.isPending}
            onToggle={() => void handleToggleExtraCostPermission()}
          />
        ) : null}
        {showSellCancel ? (
          <SettingSwitch
            title={t("v2.detail.sellCancel")}
            checked={Boolean(user.can_sell_cancel)}
            busy={updateUser.isPending}
            disabled={updateUser.isPending}
            onToggle={() => void handleToggleSellCancelPermission()}
          />
        ) : null}
        {showBotCashier ? (
          <SettingSwitch
            title={t("v2.detail.botCashier")}
            description={t("v2.detail.botCashierHint")}
            // `telegram_linked` (`GET /users/:id`, backend `sanitize`) — faqat aniq `false` bo'lsa; maydon kelmasa jim.
            warning={user.telegram_linked === false ? t("v2.detail.botCashierTelegramMissing") : undefined}
            checked={user.bot_cashier_enabled === true}
            busy={updateUser.isPending}
            disabled={updateUser.isPending}
            onToggle={() => void handleToggleBotCashier()}
          />
        ) : null}
      </Card>
    ) : null;

  const hasTariffs = user.tariff_home != null || user.tariff_center != null;
  // AI narxi: `null` / bo'sh — global narx, sukut (300) ko'rsatilmaydi (FY-S5); 0 — bepul («0 so'm»).
  const aiPrice = user.ai_price_per_order == null || user.ai_price_per_order === "" ? null : Number(user.ai_price_per_order);
  const hasAiPrice = aiPrice !== null && Number.isFinite(aiPrice);
  const tariffCard =
    isMarket || isCourier || (user.role === "manager" && hasTariffs) ? (
      <Card key="tariff" as="section" title={t("v2.detail.tariff")} divided>
        <dl className="m-0 flex flex-col">
          {isMarket ? (
            <InfoRow
              label={t("v2.detail.defaultTariff")}
              value={
                <Badge>{t(user.default_tariff === "center" ? "v2.detail.tariffCenter" : "v2.detail.tariffHome")}</Badge>
              }
            />
          ) : null}
          {/* CS-C: marketda «Uyga / Markazga standart narx» (maket); kuryer va menejer yorlig'i o'zgarmaydi. */}
          <InfoRow
            label={t(isMarket ? "v2.detail.marketHomePrice" : "v2.detail.homeTariff")}
            value={money(user.tariff_home)}
          />
          <InfoRow
            label={t(isMarket ? "v2.detail.marketCenterPrice" : "v2.detail.centerTariff")}
            value={money(user.tariff_center)}
          />
          {isMarket && hasAiPrice && canManagePrivilegedToggles ? (
            <InfoRow label={t("v2.edit.aiPrice")} value={money(aiPrice)} />
          ) : null}
        </dl>
      </Card>
    ) : null;

  const paymentDay = Number(user.payment_day);
  const hasPaymentDay = Number.isInteger(paymentDay) && paymentDay >= 1 && paymentDay <= 31;
  const hasSalary = Number(user.salary ?? 0) > 0;
  const isStaff =
    user.role === "admin" || user.role === "manager" || user.role === "registrator" || user.role === "logist";
  // Kuryer (va boshqa maoshli rol) — maoshi > 0 bo'lsa maosh va to'lov kuni (maoshsiz kuryer — faqat tarif).
  const showSalaryRows = isStaff || hasSalary;
  // «Ishga kirgan sana» (`hired_at`, ega 2026-12-07) — maoshli xodimda, maydon kelgan bo'lsa.
  const hiredAt = SALARIED_ROLES.has(user.role) ? (user.hired_at ?? null) : null;
  const showPaymentDay = hasPaymentDay && showSalaryRows;
  const profileCard =
    !isCustomer && !isMarket && (showSalaryRows || branchName || hiredAt) ? (
      <Card key="profile" as="section" title={t("v2.detail.profile")} divided>
        <dl className="m-0 flex flex-col">
          {branchName ? <InfoRow label={t("v2.detail.branch")} value={branchName} /> : null}
          {showSalaryRows ? <InfoRow label={t("v2.detail.salary")} value={money(user.salary)} /> : null}
          {showPaymentDay ? (
            <InfoRow
              label={t("v2.detail.paymentDay")}
              value={t("v2.detail.paymentDayValue", { day: formatNumberLocalized(paymentDay, { language }) })}
            />
          ) : null}
          {hiredAt ? <InfoRow label={t("salary:profile.hiredAt")} value={date(hiredAt)} /> : null}
        </dl>
      </Card>
    ) : null;

  const sideCards = [
    profileCard,
    tariffCard,
    // Ega qarori 2026-11-15: «Xizmat viloyatlari» — kuryerda, faqat superadmin/admin (backend ham shunday).
    showCourierRegions ? <CourierRegionsCard key={`courier-regions-${user.id}`} user={user} /> : null,
    showMarketTelegramGroups ? (
      // `key`: boshqa marketga o'tilsa (sahifa qayta o'rnatilmaydi) oyna holati qolmaydi.
      <MarketTelegramGroupsCard key={`tg-group-${user.id}`} user={user} mode="staff" />
    ) : null,
  ].filter(Boolean);

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader
        {...(back === true ? { back: true as const } : { back, backLabel: t("v2.common.back") })}
        title={user.name}
        meta={headerMeta}
        description={description}
        actions={actions}
      />

      <Card as="section" aria-label={t("v2.detail.contactLabel")}>
        <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
          <ContactItem icon={Phone} label={t("v2.detail.phone")} value={phone} />
          <ContactItem icon={Calendar} label={t("v2.detail.registered")} value={date(user.createdAt)} />
          <ContactItem icon={History} label={t("v2.detail.updated")} value={date(user.updatedAt)} />
          {showActivity ? (
            <>
              <ContactItem
                icon={Activity}
                label={t("activity.label")}
                value={<UserOnlineBadge online={Boolean(user.is_online)} />}
              />
              <ContactItem
                icon={LogIn}
                label={t("activity.lastLogin")}
                value={<ActivityMoment value={user.last_login_at} now={now} />}
              />
              <ContactItem
                icon={Clock}
                label={t("activity.lastSeen")}
                value={user.is_online ? t("activity.now") : <ActivityMoment value={lastActivityAt(user)} now={now} />}
              />
            </>
          ) : null}
        </div>
      </Card>

      {permissionsCard || sideCards.length > 0 ? (
        <div
          className={cx(
            "grid items-start gap-6 max-md:gap-4",
            permissionsCard && sideCards.length > 0 ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : null,
          )}
        >
          {permissionsCard}
          {sideCards.length > 0 ? (
            <div className={cx("flex min-w-0 flex-col gap-6 max-md:gap-4", !permissionsCard && "lg:max-w-[560px]")}>
              {sideCards}
            </div>
          ) : null}
        </div>
      ) : null}

      {showSalaryAccount ? (
        // `key`: boshqa xodimga o'tilsa (sahifa qayta o'rnatilmaydi) oyna va sahifalash holati qolmaydi.
        <SalaryAccountSection
          key={`salary-account-${user.id}`}
          userId={String(user.id)}
          userName={user.name}
          userRole={user.role}
          viewerRole={currentRole}
          isSelf={isSelfView}
        />
      ) : null}

      {showOperatorAccount ? (
        // `key`: boshqa operatorga o'tilsa (sahifa qayta o'rnatilmaydi) sahifalash holati qolmaydi.
        <OperatorAccountSection
          key={`operator-account-${user.id}`}
          operatorId={String(user.id)}
          marketName={user.market?.name ?? null}
        />
      ) : null}

      {isCustomer ? <CustomerOrdersCard orders={user.orders ?? []} onOpen={(order) => navigate(customerOrderHref(order))} /> : null}

      <UpdateUserModal
        userId={showEdit ? user.id : null}
        initialUser={showEdit ? user : null}
        onClose={() => setShowEdit(false)}
      />
    </div>
  );
});

UserDetailView.displayName = "UserDetailView";

/** Mijoz buyurtmasi — tahrirlash sahifasi (avvalgi `CustomerOrdersTable` dagi yo'l). */
const customerOrderHref = (order: Order) => `/new-orders/${order.market_id}/edit/${order.id}`;

/** Mijoz buyurtmalari (maket yo'q — eng yaqini `superadmin-users-detail`; avvalgi `CustomerOrdersTable` o'rnida). */
const CustomerOrdersCard = ({ orders, onOpen }: { orders: readonly Order[]; onOpen: (order: Order) => void }) => {
  const { t, i18n } = useTranslation("users");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const columns: DataTableColumn<Order>[] = [
    {
      id: "order",
      header: t("v2.detail.orderColumns.order"),
      cell: (order) => (
        <>
          {/* Qatorni bosish — sichqoncha uchun; klaviatura uchun qatorda havola (DataTable qoidasi). */}
          <Link
            to={customerOrderHref(order)}
            className="font-semibold text-text hover:text-action-fg hover:underline"
          >
            {t("v2.detail.orderId", { id: order.id })}
          </Link>
          <div className="whitespace-nowrap text-[13px] text-text-muted">
            {order.createdAt ? formatDateTimeLocalized(order.createdAt, { language }) : "—"}
          </div>
        </>
      ),
    },
    {
      id: "products",
      header: t("v2.detail.orderColumns.products"),
      cell: (order) => t("productCount", { count: order.product_quantity }),
    },
    {
      id: "amount",
      header: t("v2.detail.orderColumns.amount"),
      align: "end",
      cell: (order) => (
        <span className="font-semibold text-text">{formatMoneyLocalized(Number(order.total_price ?? 0), { language })}</span>
      ),
    },
    {
      id: "status",
      header: t("v2.detail.orderColumns.status"),
      cell: (order) => <OrderStatusBadge status={orderDisplayStatus(order)} />,
    },
  ];

  return (
    <Card as="section" title={t("v2.detail.orders")} divided padding="none">
      {orders.length === 0 ? (
        <EmptyState title={t("v2.detail.ordersEmpty")} description={t("v2.detail.ordersEmptyDescription")} />
      ) : (
        <DataTable
          rows={orders}
          columns={columns}
          getRowKey={(order) => String(order.id)}
          label={t("v2.detail.ordersLabel")}
          onRowClick={onOpen}
          renderCard={(order) => (
            <Pressable
              onClick={() => onOpen(order)}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left text-sm text-text"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex justify-between gap-2">
                  <span className="font-semibold">{t("v2.detail.orderId", { id: order.id })}</span>
                  <span className="whitespace-nowrap font-semibold">
                    {formatMoneyLocalized(Number(order.total_price ?? 0), { language })}
                  </span>
                </span>
                <span className="text-[13px] text-text-muted">
                  {t("productCount", { count: order.product_quantity })} ·{" "}
                  {order.createdAt ? formatDateTimeLocalized(order.createdAt, { language }) : "—"}
                </span>
                <span>
                  <OrderStatusBadge status={orderDisplayStatus(order)} />
                </span>
              </span>
            </Pressable>
          )}
        />
      )}
    </Card>
  );
};
