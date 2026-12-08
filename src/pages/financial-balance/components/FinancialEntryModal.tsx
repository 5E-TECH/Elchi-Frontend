// dizayn-v2: superadmin-balance-entry-dialog, admin-balance-entry-dialog, superadmin-balance-entry-dialog-salary
import { memo, useMemo, useRef, useState, type FormEvent } from "react";
import { useSelector } from "react-redux";
import { ArrowUpRight, Info, RotateCw, Scale, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { RootState } from "../../../app/config/store";
import { useFinanceCoverage } from "../../../entities/payments/financeCoverage";
import { newSalaryKey, usePaySalary, useSalaryList } from "../../../entities/salary";
import { getUserRoleLabelKey } from "../../../entities/user/lib/role";
import { getActionErrorMessage } from "../../../shared/lib/actionError";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { cx } from "../../../shared/lib/cx";
import { formatMoneyLocalized, formatSignedMoneyLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  Dialog,
  Field,
  Pressable,
  SegmentedControl,
  Select,
  TextInput,
  TONE_FG,
  useConfirm,
  type SelectOption,
} from "../../../shared/ui/primitives";
import {
  FIXED_DIRECTION,
  MAX_AMOUNT,
  MIN_COMMENT_LENGTH,
  SALARY_SOURCE,
  SOURCE_LABEL_KEYS,
  buildManualEntryPayload,
  isLedgerEntrySource,
  manualEntrySourcesFor,
  newEntryKey,
  type ManualEntrySource,
} from "../lib/manualEntry";

/**
 * Kassa kirim/chiqimi (`finance/cashbox/spend|fill`) P&L daftariga O'ZI yoziladi (IgR4FVsR) — shu ikki turda
 * kassa harakatini bu yerda qayta kiritish foydani ikki marta o'zgartiradi (yKhhqPLE): ogohlantirish.
 */
const CASH_MOVEMENT_SOURCES: ReadonlySet<ManualEntrySource> = new Set(["manual_expense", "manual_income"]);

/** Javob kelmadi yoki 5xx — natija noma'lum: o'sha `Idempotency-Key` bilan qayta bosish ikkinchi to'lov qilmaydi. */
const isUnknownOutcome = (error: unknown) => {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  return typeof status !== "number" || status >= 500;
};

/**
 * QO'LDA DAFTAR YOZUVI (GtAoqHlk) — `POST finance/financial-balance/entries`, dizayn v2
 * (maket `superadmin-balance-entry-dialog`, `admin-balance-entry-dialog`).
 *
 * ⚠️ Gateway DTO `forbidNonWhitelisted` ostida: payload AYNAN `{ amount, source_type, comment }` —
 * ortiqcha maydon 400 beradi. Summa ISHORALI: kirim musbat, chiqim manfiy (backend ishorani o'zi
 * tanlamaydi). Qat'iy yo'nalishli manbada (`FIXED_DIRECTION`) segment tanlangan va o'chiq — ishorani
 * baribir `buildManualEntryPayload` qo'yadi; «Tuzatish»da yo'nalishni operator tanlaydi.
 *
 * Takroriy bosish: `Idempotency-Key` oyna ochilganda bir marta yaratiladi; gateway uni
 * summa/manba/izoh bilan birga xeshlaydi — javobi yo'qolgan urinish qayta yuborilsa ham daftarga bir
 * marta yoziladi. Yuborilayotganda oyna yopilmaydi (`busy`), server xatosi oynada (`role=alert`).
 * Kassa harakati emas — oynaning o'zi «Balansga ta'siri» bilan ko'rib chiqish, alohida tasdiq yo'q
 * (spec §10 savol 5c).
 *
 * «MAOSH» (ega qarori 2026-12-07) — daftar yozuvi EMAS (backend qo'lda `source_type: "salary"` ni 400 bilan rad
 * etadi): faqat superadmin'da, tanlangan xodimga BANK orqali maosh to'lovi — `POST finance/salaries/pay
 * { user_id, amount, method: "bank", comment? }` + o'z `Idempotency-Key` (oyna sessiyasiga bitta). Xodimlar —
 * maoshini HQ to'laydiganlar (`GET finance/salaries?scope=main`, qoldig'i bilan). Pul o'tkazish bo'lgani uchun
 * tasdiq oynasi (`useConfirm`) bilan; xato — tasdiq oynasi ichida. Maket `superadmin-balance-entry-dialog-salary`
 * bu chipda «Maosh jadvaliga» yo'naltirishni ko'rsatadi — ega qarori bilan bank to'lovi (farq).
 */

type FinancialEntryModalProps = { open: boolean; onClose: () => void };

/** Manba chipi (`.el-chip`, `aria-pressed`) — maketda 2 ustunli to'r, telefonda 44 px. */
const CHIP =
  "inline-flex h-10 min-w-0 items-center justify-center rounded-full border border-border-strong bg-surface px-3.5 " +
  "text-[13px] font-medium text-text transition-[background-color,border-color,color] duration-150 " +
  "hover:border-text-subtle motion-reduce:transition-none max-md:h-11 " +
  "aria-pressed:border-action aria-pressed:bg-action-soft aria-pressed:font-semibold aria-pressed:text-action-fg";

const FinancialEntryModal = ({ open, onClose }: FinancialEntryModalProps) => {
  const { t, i18n } = useTranslation(["payments", "salary", "users"]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const role = useSelector((state: RootState) => state.role.role);
  const sources = manualEntrySourcesFor(role);
  const confirm = useConfirm();
  const { createFinancialBalanceEntry } = useFinanceCoverage();
  const paySalary = usePaySalary();
  const idempotencyKey = useRef(newEntryKey());
  // Maosh to'lovi — alohida endpoint, alohida kalit (oyna sessiyasiga bitta, muvaffaqiyat/yopilishda yangilanadi).
  const salaryKey = useRef(newSalaryKey());
  const submittingRef = useRef(false);

  const [source, setSource] = useState<ManualEntrySource>("manual_expense");
  const [direction, setDirection] = useState<1 | -1>(-1);
  const [amountText, setAmountText] = useState("");
  const [comment, setComment] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState("");

  const isSalary = source === SALARY_SOURCE && sources.includes(SALARY_SOURCE);
  const employees = useSalaryList({ scope: "main" }, { enabled: open && isSalary });
  const selected = employees.data?.rows.find((row) => row.userId === employeeId) ?? null;

  const amount = Number(amountText.replace(/\D/g, "") || 0);
  const amountError =
    amount <= 0 ? t("financialEntryAmountRequired") : amount > MAX_AMOUNT ? t("financialEntryAmountTooLarge") : "";
  // Maosh to'lovida izoh ixtiyoriy (backend `comment?`), daftar yozuvida — majburiy.
  const commentError =
    !isSalary && comment.trim().length < MIN_COMMENT_LENGTH ? t("financialEntryCommentRequired") : "";
  const employeeError = isSalary && !employeeId ? t("salary:balancePay.employeeRequired") : "";
  const pending = createFinancialBalanceEntry.isPending || paySalary.isPending;
  const fixed = FIXED_DIRECTION[source];
  const sign = fixed ?? direction;
  const impact = sign * amount;

  const money = (value: number) => formatMoneyLocalized(value, { language });
  const balanceText = (balance: number) =>
    balance > 0
      ? t("salary:balancePay.balanceDebt", { amount: money(balance) })
      : balance < 0
        ? t("salary:balancePay.balanceAdvance", { amount: money(-balance) })
        : t("salary:balancePay.balanceSettled");

  const employeeOptions = useMemo<SelectOption[]>(
    () =>
      (employees.data?.rows ?? [])
        .filter((row) => !row.isDeleted)
        .map((row) => ({
          value: row.userId,
          label: row.name || row.userId,
          description: `${t(getUserRoleLabelKey(row.role), { ns: "users" })} · ${
            row.balance > 0
              ? t("salary:balancePay.balanceDebt", { amount: formatMoneyLocalized(row.balance, { language }) })
              : row.balance < 0
                ? t("salary:balancePay.balanceAdvance", { amount: formatMoneyLocalized(-row.balance, { language }) })
                : t("salary:balancePay.balanceSettled")
          }`,
          searchText: row.phoneNumber ?? undefined,
        })),
    [employees.data?.rows, language, t],
  );

  const reset = () => {
    setSource("manual_expense");
    setDirection(-1);
    setAmountText("");
    setComment("");
    setEmployeeId("");
    setTouched(false);
    setServerError("");
    idempotencyKey.current = newEntryKey();
    salaryKey.current = newSalaryKey();
  };

  const close = () => {
    if (pending) return;
    reset();
    onClose();
  };

  const submitSalary = async () => {
    if (amountError || employeeError || pending || submittingRef.current) return;
    submittingRef.current = true;
    const trimmed = comment.trim();
    const name = selected?.name || employeeId;
    const outcome = { idempotent: false, advance: false };
    try {
      const ok = await confirm({
        title: t("salary:balancePay.confirmTitle"),
        description: t("salary:balancePay.confirmDescription"),
        icon: ArrowUpRight,
        amount: {
          value: amount,
          label: t("salary:balancePay.confirmAmount"),
          badge: <Badge>{t("salary:balancePay.confirmMethodBank")}</Badge>,
        },
        rows: [
          { label: t("salary:balancePay.confirmEmployee"), value: name },
          { label: t("salary:balancePay.confirmMethod"), value: t("salary:balancePay.confirmMethodBank") },
          ...(selected
            ? [{ label: t("salary:balancePay.confirmBalanceAfter"), value: balanceText(selected.balance - amount) }]
            : []),
          ...(trimmed ? [{ label: t("salary:balancePay.confirmComment"), value: trimmed, stacked: true }] : []),
        ],
        confirmLabel: t("salary:balancePay.confirmLabel"),
        confirmIcon: ArrowUpRight,
        loadingLabel: t("salary:balancePay.confirmLoading"),
        errorMessage: (error) =>
          isUnknownOutcome(error)
            ? t("salary:balancePay.unknown")
            : (getBackendErrorMessage(error) ?? t("salary:balancePay.failed")),
        onConfirm: async () => {
          const result = await paySalary.mutateAsync({
            body: { user_id: employeeId, amount, method: "bank", ...(trimmed ? { comment: trimmed } : {}) },
            idempotencyKey: salaryKey.current,
          });
          outcome.idempotent = result.idempotent;
          outcome.advance = result.advance;
        },
      });
      if (!ok) return;
      if (outcome.idempotent) notify.info(t("salary:balancePay.replayed"));
      else
        notify.success(t("salary:balancePay.done"), {
          description: [
            t("salary:balancePay.doneText", { name, amount: money(amount) }),
            outcome.advance ? t("salary:balancePay.doneAdvance") : null,
          ]
            .filter(Boolean)
            .join(" "),
          duration: 4000,
        });
      reset();
      onClose();
    } finally {
      submittingRef.current = false;
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (isSalary) {
      void submitSalary();
      return;
    }
    // «Maosh» daftarga yozilmaydi (backend 400) — bu yo'lda faqat daftar manbalari.
    if (amountError || commentError || pending || !isLedgerEntrySource(source)) return;
    setServerError("");

    createFinancialBalanceEntry.mutate(
      {
        data: buildManualEntryPayload(source, amount, direction, comment),
        idempotencyKey: idempotencyKey.current,
      },
      {
        onSuccess: () => {
          notify.success(t("financialEntryCreated"), { duration: 3000 });
          reset();
          onClose();
        },
        // Javob kelmagan (tarmoq) — xom "Network Error" emas, tarjima qilingan matn.
        // Qayta "Saqlash" xavfsiz: o'sha `Idempotency-Key` bilan bir marta yoziladi.
        onError: (error) =>
          setServerError(getActionErrorMessage(error, t("financialEntryFailed")) ?? t("networkError", { ns: "common" })),
      },
    );
  };

  const directionValue = sign === 1 ? "income" : "expense";

  return (
    <Dialog
      open={open}
      onClose={close}
      busy={pending}
      size="md"
      icon={Scale}
      title={t("v2Balance.entry.title")}
      onSubmit={submit}
      formProps={{ noValidate: true }}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={pending}>
            {t("cancel", { ns: "common" })}
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={pending}
            leftIcon={isSalary ? ArrowUpRight : undefined}
            disabled={isSalary && employees.isError}
          >
            {isSalary ? t("salary:balancePay.save") : t("v2Balance.entry.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-[13px] font-semibold text-text">
            {t("v2Balance.entry.source")}
            <span aria-hidden="true" className="text-danger-fg">
              {" *"}
            </span>
          </legend>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
            {sources.map((value) => (
              <Pressable
                key={value}
                aria-pressed={source === value}
                onClick={() => {
                  setSource(value);
                  setServerError("");
                }}
                disabled={pending}
                className={CHIP}
              >
                <span className="truncate">{t(SOURCE_LABEL_KEYS[value])}</span>
              </Pressable>
            ))}
          </div>
          {CASH_MOVEMENT_SOURCES.has(source) ? (
            <p
              role="note"
              data-testid="cashbox-auto-note"
              className="m-0 mt-1 flex items-start gap-3 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-fg"
            >
              <TriangleAlert size={18} aria-hidden="true" className="mt-px shrink-0" />
              <span className="min-w-0 text-text">{t("v2Balance.entry.cashboxAutoNote")}</span>
            </p>
          ) : null}
          {isSalary ? (
            <p
              role="note"
              data-testid="salary-bank-note"
              className="m-0 mt-1 flex items-start gap-3 rounded-xl bg-info-soft px-4 py-3 text-sm text-info-fg"
            >
              <Info size={18} aria-hidden="true" className="mt-px shrink-0" />
              <span className="min-w-0 text-text">{t("salary:balancePay.note")}</span>
            </p>
          ) : null}
        </fieldset>

        {isSalary ? (
          <Field
            labelAs="span"
            label={t("salary:balancePay.employee")}
            required
            // Tanlangan xodim qoldig'i — xodim maydonida (summa xatosi chiqsa ham ko'rinib tursin).
            hint={selected ? balanceText(selected.balance) : undefined}
            error={touched && employeeError ? employeeError : undefined}
          >
            <Select
              value={employeeId || null}
              onChange={(value) => {
                setEmployeeId(value ?? "");
                setServerError("");
              }}
              options={employeeOptions}
              searchable={employeeOptions.length > 7}
              disabled={pending}
              loading={employees.isLoading}
              placeholder={t("salary:balancePay.employeePlaceholder")}
              listLabel={t("salary:balancePay.employeeList")}
              noOptionsText={t("salary:balancePay.employeesEmpty")}
            />
          </Field>
        ) : (
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-[13px] font-semibold text-text">
              {t("v2Balance.entry.direction")}
              <span aria-hidden="true" className="text-danger-fg">
                {" *"}
              </span>
            </legend>
            <SegmentedControl
              ariaLabel={t("v2Balance.entry.direction")}
              fullWidth
              value={directionValue}
              onValueChange={(value) => setDirection(value === "income" ? 1 : -1)}
              options={[
                { value: "income", label: t("v2Balance.entry.income"), disabled: fixed !== undefined || pending },
                { value: "expense", label: t("v2Balance.entry.expense"), disabled: fixed !== undefined || pending },
              ]}
            />
          </fieldset>
        )}

        {isSalary && employees.isError ? (
          <div
            role="alert"
            className={cx(
              "m-0 flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3 py-2.5 text-[13px] font-semibold",
              TONE_FG.danger,
              "bg-danger-soft",
            )}
          >
            <span>{t("salary:balancePay.employeesFailed")}</span>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={RotateCw}
              loading={employees.isFetching}
              onClick={() => void employees.refetch()}
            >
              {t("salary:balancePay.retry")}
            </Button>
          </div>
        ) : null}

        <Field
          label={t("v2Balance.entry.amount")}
          required
          error={touched && amountError ? amountError : undefined}
        >
          <TextInput
            mode="money"
            autoComplete="off"
            value={amountText}
            onValueChange={(value) => setAmountText(value.replace(/\D/g, ""))}
            disabled={pending}
          />
        </Field>
        <div
          role="status"
          className="-mt-3.5 flex items-center justify-between gap-3 rounded-[10px] bg-sunken px-3 py-2.5"
        >
          <span className="text-[13px] text-text-muted">{t("v2Balance.entry.impact")}</span>
          <span className="sr-only">: </span>
          <span
            className={cx(
              "whitespace-nowrap text-sm font-semibold",
              impact < 0 ? TONE_FG.danger : impact > 0 ? TONE_FG.success : "text-text-muted",
            )}
          >
            {formatSignedMoneyLocalized(impact, { language })}
          </span>
        </div>

        <Field
          label={isSalary ? t("salary:balancePay.comment") : t("v2Balance.entry.comment")}
          required={!isSalary}
          optional={isSalary}
          hint={isSalary ? undefined : t("v2Balance.entry.commentHint")}
          error={touched && commentError ? commentError : undefined}
        >
          <TextInput
            multiline
            rows={3}
            maxLength={500}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder={isSalary ? t("salary:balancePay.commentPlaceholder") : t("v2Balance.entry.commentPlaceholder")}
            disabled={pending}
          />
        </Field>

        {serverError ? (
          <p role="alert" className={cx("m-0 rounded-[10px] px-3 py-2.5 text-[13px] font-semibold", TONE_FG.danger, "bg-danger-soft")}>
            {serverError}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
};

export default memo(FinancialEntryModal);
