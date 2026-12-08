// dizayn-v2: (maket yo'q) superadmin-payments-salaries-employee, superadmin-users-detail
import { useCallback, useId, useState } from "react";
import { Banknote, Building2, Calendar, Wallet, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSalaryAccount, useSalaryChanges, type SalaryAccount, type SalaryEntry } from "../../../entities/salary";
import { cx } from "../../../shared/lib/cx";
import { formatDateLocalized } from "../../../shared/lib/formatDateTime";
import { CURRENCY_LABEL, formatNumberLocalized, resolveMoneyLanguage } from "../../../shared/lib/formatMoney";
import { Button, Card, ErrorState, SkeletonLines, StatCard } from "../../../shared/ui/primitives";
import { canReverseSalaryEntry, canViewSalaryAccount, isHiddenSalaryError } from "../model/salaryAccount";
import { AdjustSalaryDialog, ReverseSalaryPaymentDialog } from "./SalaryAccountDialogs";
import { SalaryChangesCard, SalaryEntriesCard } from "./SalaryAccountTables";

type Props = {
  /** Xodim (`GET finance/salaries/:user_id`). */
  userId: string;
  userName: string;
  userRole: string;
  /** Ko'ruvchi roli (`state.role.role`). */
  viewerRole: string | null;
  /** Ko'ruvchi — xodimning o'zi. */
  isSelf: boolean;
};

type Cell = { key: string; label: string; value: string; unit?: string; hint?: string; icon: LucideIcon };

/** Ko'rsatkichlar: qoldiq («Kompaniya qarzi» / «Avans» / «To'langan»), oylik, keyingi to'lov kuni, to'lovchi. */
const useSummaryCells = (account: SalaryAccount | undefined): Cell[] => {
  const { t, i18n } = useTranslation("salary");
  const language = resolveMoneyLanguage(i18n.resolvedLanguage ?? i18n.language);
  const unit = CURRENCY_LABEL[language];
  const balance = account?.balance ?? 0;
  const user = account?.user;
  const paymentDay = user?.paymentDay ?? null;
  const branchName = user?.branch?.name?.trim() || null;
  const payerHint = [user && !user.payerExplicit ? t("account.payerAuto") : null, user?.payer === "branch" ? branchName : null]
    .filter(Boolean)
    .join(" · ");

  const cells: Cell[] = [
    {
      key: "balance",
      // Javobgacha — betaraf «Qoldiq» (aks holda yuklanishda «To'langan» chiqib, keyin «Kompaniya qarzi» ga sakraydi).
      label: !account
        ? t("entries.balanceAfter")
        : t(balance > 0 ? "account.balanceDebt" : balance < 0 ? "account.balanceAdvance" : "account.balanceSettled"),
      // Ma'no yorliqda («Avans») — qiymat musbat ko'rinishda.
      value: formatNumberLocalized(Math.round(Math.abs(balance)), { language }),
      unit,
      hint: t(
        balance > 0 ? "account.balanceDebtHint" : balance < 0 ? "account.balanceAdvanceHint" : "account.balanceSettledHint",
      ),
      icon: Wallet,
    },
    {
      key: "salary",
      label: t("account.salary"),
      value: formatNumberLocalized(Math.round(user?.salary ?? 0), { language }),
      unit,
      hint:
        paymentDay !== null
          ? t("account.salaryHint", { day: formatNumberLocalized(paymentDay, { language }) })
          : t("account.salaryHintNoDay"),
      icon: Banknote,
    },
    {
      key: "nextPayment",
      label: t("account.nextPayment"),
      value: account?.nextPaymentDate ? formatDateLocalized(account.nextPaymentDate, { language }) : "—",
      hint: account?.lastAccruedPeriod
        ? t("account.nextPaymentHint", { period: account.lastAccruedPeriod })
        : t("account.nextPaymentHintNone"),
      icon: Calendar,
    },
    {
      key: "payer",
      label: t("account.payer"),
      value: t(user?.payer === "branch" ? "account.payerBranch" : "account.payerHq"),
      hint: payerHint || undefined,
      icon: Building2,
    },
  ];
  // Javobgacha izohlar yo'q («To'lov kuni belgilanmagan», «Hali hisoblanmagan» — hali noma'lum).
  return account ? cells : cells.map((cell) => ({ ...cell, hint: undefined }));
};

/**
 * MAOSH HISOBI (ega 2026-12-07) — `/all-users/:id` (va `/new-orders/userDetail/:id`) maoshli xodim tafsilotida
 * (superadmin, admin, menejer, ro'yxatchi, logist, kuryer). Ko'radi: superadmin, admin, menejer (o'z filiali — boshqasida
 * backend 403, bo'lim jim yashiriladi) va xodimning o'zi. 404 ham — bo'lim yo'q.
 *
 * Bo'limlar: «Maosh hisobi» (qoldiq: musbat — kompaniya xodimga qarz, manfiy — avans; oylik + to'lov kuni; keyingi
 * to'lov kuni; to'lovchi — HQ / Filial, belgilanmagan bo'lsa «avtomatik») → «To'lovlar va hisoblashlar» (yozuvlar)
 * → «Maosh shartlari o'zgarishi». Faqat superadmin: «Tuzatish» (± summa, sabab) va to'lov qatorida «Qaytarish» —
 * ikkalasi tasdiq oynasi bilan. Maoshni (summa, kun, to'lovchi, ishga kirgan sana) faqat superadmin foydalanuvchi
 * formasida o'zgartiradi — bu yerda emas.
 *
 * Kuryer: maoshi 0, yozuvi va qoldig'i yo'q bo'lsa bo'lim chizilmaydi (tarif bo'yicha ishlaydi — maket
 * `superadmin-users-detail-salary` «Maoshsiz kuryer»). Maket yo'q — eng yaqini `superadmin-payments-salaries-employee`.
 */
export const SalaryAccountSection = ({ userId, userName, userRole, viewerRole, isSelf }: Props) => {
  const { t } = useTranslation("salary");
  const titleId = useId();
  const enabled = canViewSalaryAccount({ userRole, viewerRole, isSelf });
  const account = useSalaryAccount(userId, { enabled });
  const changes = useSalaryChanges(userId, { enabled });
  const cells = useSummaryCells(account.data);
  const isSuperadmin = viewerRole === "superadmin";

  // Har ochilish — yangi oyna (va yangi `Idempotency-Key`): `key` sifatida.
  const [adjustSession, setAdjustSession] = useState(0);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [reverseSession, setReverseSession] = useState(0);
  const [reverseEntry, setReverseEntry] = useState<SalaryEntry | null>(null);
  const [reverseOpen, setReverseOpen] = useState(false);

  const data = account.data;
  const ownership = data?.user.branch?.ownership ?? null;
  const canReverse = useCallback((entry: SalaryEntry) => canReverseSalaryEntry(entry, ownership), [ownership]);
  const openReverse = useCallback((entry: SalaryEntry) => {
    setReverseEntry(entry);
    setReverseSession((value) => value + 1);
    setReverseOpen(true);
  }, []);

  if (!enabled) return null;
  if (account.isError && isHiddenSalaryError(account.error)) return null;
  // Bo'lim ko'rinishi javobga bog'liq (menejer — 403 bo'lishi mumkin, kuryer — maoshsiz bo'lishi mumkin): javobgacha
  // skelet chizilmaydi, aks holda chiqib-yo'qolib qoladi.
  const certain = (isSelf || viewerRole === "superadmin" || viewerRole === "admin") && userRole !== "courier";
  if (account.isLoading && !certain) return null;
  if (data && userRole === "courier" && data.user.salary <= 0 && data.entries.length === 0 && data.balance === 0) {
    return null;
  }

  const loading = account.isLoading;
  const changesHidden = changes.isError && isHiddenSalaryError(changes.error);

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id={titleId} className="m-0 text-base leading-6 font-bold text-text">
              {t("account.title")}
            </h2>
            <p className="m-0 text-[13px] text-text-muted">{t("account.description")}</p>
          </div>
          {isSuperadmin && data ? (
            <Button
              variant="secondary"
              onClick={() => {
                setAdjustSession((value) => value + 1);
                setAdjustOpen(true);
              }}
            >
              {t("account.adjust")}
            </Button>
          ) : null}
        </div>
        {account.isError ? (
          <Card>
            <ErrorState
              error={account.error}
              size="card"
              onRetry={() => void account.refetch()}
              retrying={account.isFetching}
            />
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-lg:gap-3 max-md:hidden">
              {cells.map((cell) => (
                <StatCard
                  key={cell.key}
                  label={cell.label}
                  value={cell.value}
                  unit={cell.unit}
                  hint={cell.hint}
                  icon={cell.icon}
                  loading={loading}
                />
              ))}
            </div>
            {/* Telefon: 2 × 2 ixcham panel (operator «Hisob» naqshi) — KPI kartalari 390 px da sig'maydi. */}
            <dl className="m-0 hidden grid-cols-2 overflow-hidden rounded-[14px] border border-border bg-surface max-md:grid">
              {cells.map((cell, index) => (
                <div
                  key={cell.key}
                  className={cx(
                    "flex min-w-0 flex-col gap-0.5 px-3.5 py-3",
                    index % 2 === 1 && "border-l border-border",
                    index >= 2 && "border-t border-border",
                  )}
                >
                  <dt className="truncate text-xs font-semibold text-text-muted">{cell.label}</dt>
                  <dd className="m-0 truncate text-[15px] font-semibold text-text tabular-nums">
                    {loading ? "…" : cell.unit ? `${cell.value} ${cell.unit}` : cell.value}
                  </dd>
                  {cell.hint && !loading ? <dd className="m-0 truncate text-xs text-text-muted">{cell.hint}</dd> : null}
                </div>
              ))}
            </dl>
          </>
        )}
      </section>

      {data ? (
        <SalaryEntriesCard
          entries={data.entries}
          canReverse={isSuperadmin ? canReverse : undefined}
          onReverse={isSuperadmin ? openReverse : undefined}
        />
      ) : null}

      {data && !changesHidden ? (
        changes.data ? (
          <SalaryChangesCard changes={changes.data} />
        ) : (
          <Card as="section" title={t("changes.title")} description={t("changes.description")}>
            {changes.isError ? (
              <ErrorState
                error={changes.error}
                size="card"
                onRetry={() => void changes.refetch()}
                retrying={changes.isFetching}
              />
            ) : (
              <SkeletonLines lines={3} />
            )}
          </Card>
        )
      ) : null}

      {isSuperadmin && data ? (
        <>
          <AdjustSalaryDialog
            key={`adjust-${adjustSession}`}
            open={adjustOpen}
            onClose={() => setAdjustOpen(false)}
            userId={userId}
            userName={userName}
            balance={data.balance}
          />
          <ReverseSalaryPaymentDialog
            key={`reverse-${reverseSession}`}
            open={reverseOpen}
            entry={reverseEntry}
            onClose={() => setReverseOpen(false)}
            userName={userName}
          />
        </>
      ) : null}
    </div>
  );
};
