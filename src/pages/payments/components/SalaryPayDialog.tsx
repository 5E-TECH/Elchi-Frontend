// dizayn-v2: superadmin-payments-salaries-pay-dialog, superadmin-payments-salaries-pay-overpay-dialog, superadmin-payments-salaries-pay-dialog-card, superadmin-payments-salaries-pay-confirm, superadmin-payments-main-cashbox-salaries-entry
import { memo, useEffect, useId, useMemo, useRef } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { Banknote, Check } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { canPaySalaryByBank } from "../../../app/lib/access";
import {
  usePaySalary,
  useSalaryList,
  type PaySalaryRequest,
  type SalaryListRow,
  type SalaryPaymentMethod,
  type SalaryPaymentResult,
  type SalaryScope,
} from "../../../entities/salary";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { formatDateLocalized } from "../../../shared/lib/formatDateTime";
import {
  CURRENCY_LABEL,
  formatMoneyLocalized,
  resolveMoneyLanguage,
  type MoneyLanguage,
} from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  Dialog,
  Field,
  SegmentedControl,
  Select,
  TextInput,
  useConfirm,
  type SelectOption,
} from "../../../shared/ui/primitives";
import { CashboxCardSelectField } from "./cashboxCards/CashboxCardPicker";
import { useCashboxCardPicker } from "./cashboxCards/useCashboxCardPicker";
import InlineAlert from "./InlineAlert";
import { parseAmountInput } from "./lib/amountInput";
import {
  isUncertainPaymentError,
  salaryPaymentFingerprint,
  settlePaymentKey,
  takePaymentKey,
} from "./lib/paymentIdempotency";

/**
 * «MAOSH TO'LASH» OYNASI (ega 2026-12-07, Bepost oqimi) — Asosiy kassa tezkor amali va «Kassadan xarajat» dagi
 * «Maosh» kategoriyasidan (maketlar `superadmin-payments-salaries-pay-dialog`, `…-pay-overpay-dialog`,
 * `…-pay-dialog-card`, `…-pay-confirm`).
 *
 * `Dialog` md (telefonda pastki varaqa): «Xodim *» (qidiruvli `Select`, `GET finance/salaries?scope=` — superadmin/admin
 * `main`, menejer `branch` (o'z filiali — tokendan); variantda rol, filial va qoldiq: «Qarz: …» / «Avans: …»), tanlangan
 * xodim hisobi (qoldiq, oylik maosh, keyingi maosh kuni, oxirgi to'lov), «Summa *» (sukut — qolgan qarz, `> 0`),
 * «To'lov usuli *» (Naqd · Karta (Click) · Bank — kassasiz, faqat superadmin va asosiy kassada), «Karta (Click)» da
 * asosiy kassa kartasi (`CashboxCardSelectField`; Asosiy karta — `card_id` yuborilmaydi; menejerda tanlov yo'q — filial
 * kassasi bitta jami), «Izoh» (ixtiyoriy, 500 belgigacha).
 *
 * Summa qarzdan katta (yoki qarz yo'q) — ko'rinadigan ogohlantirish «Ortiqcha to'lov — avans» (ortig'i va «Summani … ga
 * tenglash»); tasdiq oynasida ham alohida oqibat qatori. Backend ruxsat beradi (ortig'i avans, keyingi maoshdan ayriladi).
 *
 * Pul harakati — TASDIQ bilan (`useConfirm`: summa + usul, «Qayerdan → Qayerga», qoldiq o'zgarishi), keyin
 * `POST finance/salaries/pay` + `Idempotency-Key` (`paymentIdempotency`): kalit xodim + summa + usul iziga bog'lanadi
 * (karta va izoh kirmaydi — backend takroriyni faqat kalit bo'yicha taniydi) va faqat aniq javob (muvaffaqiyat yoki
 * takroriy) kelganda o'chadi; xatoda saqlanadi — aynan shu to'lov qayta yuborilsa pul ikki marta chiqmaydi. Natija
 * noma'lum (javob yo'q, 502/503/504) — qo'shimcha ogohlantirish. Muvaffaqiyat va takroriy javob — xodimning yangi
 * qoldig'i bilan xabar.
 */

type SalaryPayValues = {
  userId: string;
  amount: string;
  method: string;
  /** «Karta (Click)» da tanlangan asosiy kassa kartasi; `""` — Asosiy karta. */
  cardId: string;
  comment: string;
};

const COMMENT_MAX = 500;

type Translate = TFunction<"payments">;

/** Qoldiqning butun so'mi (proratsiyadagi tiyinlar ogohlantirish va sukut summaga ta'sir qilmasin). */
const wholeDebt = (row: SalaryListRow | null | undefined) => Math.max(Math.round(row?.balance ?? 0), 0);

/** Rol nomi (`v2SalaryPay.roles.*`); tanilmagan rol — o'zi. */
const roleLabel = (t: Translate, role: string) => t(`v2SalaryPay.roles.${role}`, { defaultValue: role });

/** Ro'yxat variantidagi qoldiq: «Qarz: …» (> 0), «Avans: …» (< 0), «Qarz yo'q». */
const balanceLabel = (t: Translate, language: MoneyLanguage, balance: number) => {
  const rounded = Math.round(balance);
  if (rounded > 0) return t("v2SalaryPay.balance.debt", { amount: formatMoneyLocalized(rounded, { language }) });
  if (rounded < 0) return t("v2SalaryPay.balance.advance", { amount: formatMoneyLocalized(-rounded, { language }) });
  return t("v2SalaryPay.balance.settled");
};

export interface SalaryPayDialogProps {
  open: boolean;
  onClose: () => void;
  /** `main` — superadmin/admin (Asosiy kassa), `branch` — menejer (o'z filiali kassasi). */
  scope: SalaryScope;
  /** Tasdiqdagi «Qayerdan»: «Asosiy kassa» yoki filial nomi. */
  cashboxLabel: string;
  /** Kartalar qoldig'i ko'rinadimi (kassa sahifasidagi «yashirish»). */
  balanceVisible?: boolean;
}

const SalaryPayDialog = ({ open, onClose, scope, cashboxLabel, balanceVisible = true }: SalaryPayDialogProps) => {
  const { t, i18n } = useTranslation("payments");
  const language = resolveMoneyLanguage(i18n.resolvedLanguage ?? i18n.language);
  const confirm = useConfirm();
  const fieldId = useId();
  // Tasdiq ochiq yoki so'rov ketmoqda — ikkinchi «To'lash» e'tiborsiz.
  const submittingRef = useRef(false);

  const isSuperadmin = useSelector(canPaySalaryByBank);
  // «Bank (kassasiz)» — faqat superadmin va faqat asosiy kassada (backend `method: "bank"` boshqa rolga 403).
  const canBank = isSuperadmin && scope === "main";
  // Kartani tanlash — faqat asosiy kassada (filial kassasi bitta jami, P0 63HO6cBU).
  const withCards = scope === "main";

  const money = (value: number) => formatMoneyLocalized(value, { language });

  const schema: yup.ObjectSchema<SalaryPayValues> = useMemo(
    () =>
      yup.object({
        userId: yup.string().required(t("v2SalaryPay.employeeRequired")),
        amount: yup
          .string()
          .required(t("v2SalaryPay.amountRequired"))
          .test("positive", t("v2SalaryPay.amountPositive"), (value) => parseAmountInput(value) > 0),
        method: yup.string().defined(),
        cardId: yup.string().defined(),
        comment: yup.string().defined().max(COMMENT_MAX, t("v2SalaryPay.commentTooLong")),
      }),
    [t],
  );

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    setFocus,
    watch,
    formState: { errors },
  } = useForm<SalaryPayValues>({
    defaultValues: { userId: "", amount: "", method: "cash", cardId: "", comment: "" },
    resolver: yupResolver(schema) as Resolver<SalaryPayValues>,
  });

  const listQuery = useSalaryList({ scope }, { enabled: open });
  const pay = usePaySalary();
  const busy = pay.isPending;
  const cardPicker = useCashboxCardPicker({ enabled: open && withCards });

  const rows = useMemo(() => listQuery.data?.rows ?? [], [listQuery.data]);
  const listFailed = listQuery.isError && rows.length === 0;
  const listEmpty = listQuery.isSuccess && rows.length === 0;
  const listUnavailable = listFailed || listEmpty;

  const userId = watch("userId");
  const method = watch("method");
  const amount = parseAmountInput(watch("amount"));
  const selected = rows.find((row) => row.userId === userId) ?? null;
  const debt = wholeDebt(selected);
  const excess = selected && amount > 0 ? amount - debt : 0;
  const showAdvance = excess > 0;
  const showCards = withCards && method === "click" && cardPicker.available;

  // Oyna yopilganda forma tozalanadi (keyingi ochilishda bo'sh).
  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  // Tanlangan xodim yangilangan ro'yxatda yo'q (o'chirilgan, to'lovchi o'zgargan) — eskirgan ID yuborilmasin.
  useEffect(() => {
    if (userId && listQuery.isSuccess && !selected) setValue("userId", "");
  }, [listQuery.isSuccess, selected, setValue, userId]);

  const options = useMemo<SelectOption[]>(
    () =>
      rows.map((row) => {
        const name = row.name || t("userFallback");
        const role = row.role ? roleLabel(t, row.role) : "";
        const branch = row.branch?.name ?? "";
        return {
          value: row.userId,
          label: name,
          description: [role, branch, balanceLabel(t, language, row.balance)].filter(Boolean).join(" · "),
          searchText: [row.phoneNumber, role, branch].filter(Boolean).join(" "),
        };
      }),
    [language, rows, t],
  );

  const methodOptions = useMemo(
    () => [
      { value: "cash", label: t("v2SalaryPay.methods.cash") },
      { value: "click", label: t("v2SalaryPay.methods.click") },
      ...(canBank ? [{ value: "bank", label: t("v2SalaryPay.methods.bank") }] : []),
    ],
    [canBank, t],
  );

  const handleClose = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const describeBalance = (name: string, balance: number) => {
    const rounded = Math.round(balance);
    if (rounded > 0) return t("v2SalaryPay.notify.debt", { name, amount: money(rounded) });
    if (rounded < 0) return t("v2SalaryPay.notify.advance", { name, amount: money(-rounded) });
    return t("v2SalaryPay.notify.settled", { name });
  };

  const methodLabel = (value: SalaryPaymentMethod) =>
    value === "bank" ? t("v2SalaryPay.confirm.bankSource") : t(`v2SalaryPay.methods.${value}`);

  const submitForm = async (values: SalaryPayValues) => {
    if (submittingRef.current || busy) return;
    const row = rows.find((item) => item.userId === values.userId);
    if (!row) return;
    const payAmount = parseAmountInput(values.amount);
    const payMethod: SalaryPaymentMethod =
      values.method === "click" ? "click" : values.method === "bank" && canBank ? "bank" : "cash";
    const payByCard = withCards && payMethod === "click";
    // Nomli kartadan chiqim, kartada yetmaydi — xato maydon ostida turibdi: tasdiq ochilmaydi (backend ham 400).
    if (payByCard && cardPicker.shortOf(values.cardId, payAmount)) {
      setFocus("cardId");
      return;
    }
    submittingRef.current = true;
    try {
      const name = row.name || t("userFallback");
      const card = payByCard ? cardPicker.resolve(values.cardId) : null;
      const cardId = payByCard ? cardPicker.requestId(values.cardId) : undefined;
      const comment = values.comment.trim();
      const overpaid = payAmount - wholeDebt(row);

      const ok = await confirm({
        tone: "success",
        title: t("v2SalaryPay.confirm.title"),
        description: t(payMethod === "bank" ? "v2SalaryPay.confirm.descriptionBank" : "v2SalaryPay.confirm.description"),
        amount: { value: payAmount, badge: <Badge>{methodLabel(payMethod)}</Badge> },
        transfer: {
          from: {
            title: payMethod === "bank" ? t("v2SalaryPay.confirm.bankSource") : cashboxLabel,
            meta: card && cardPicker.cards.length > 1 ? card.name : undefined,
          },
          to: { title: name, meta: row.role ? roleLabel(t, row.role) : undefined },
        },
        rows: comment ? [{ label: t("v2SalaryPay.confirm.comment"), value: comment, stacked: true }] : [],
        consequences: [
          {
            text: t("v2SalaryPay.confirm.balanceChange", {
              from: money(row.balance),
              to: money(row.balance - payAmount),
            }),
          },
          ...(overpaid > 0
            ? [{ text: t("v2SalaryPay.confirm.advance", { excess: money(overpaid) }), tone: "warning" as const }]
            : []),
        ],
        confirmLabel: t("v2SalaryPay.confirm.submit"),
        confirmIcon: Check,
      });
      if (!ok) return;

      const body: PaySalaryRequest = {
        user_id: row.userId,
        amount: payAmount,
        method: payMethod,
        ...(cardId ? { card_id: cardId } : {}),
        ...(comment ? { comment } : {}),
      };
      const fingerprint = salaryPaymentFingerprint({ user_id: row.userId, amount: payAmount, method: payMethod });
      const idempotencyKey = takePaymentKey(fingerprint);
      let result: SalaryPaymentResult;
      try {
        result = await pay.mutateAsync({ body, idempotencyKey });
      } catch (error) {
        // Kalit saqlanadi: aynan shu to'lov qayta yuborilsa backend uni bir marta yozadi.
        notify.error(t("common:error"), {
          description: getBackendErrorMessage(error) ?? t("v2SalaryPay.notify.error"),
        });
        if (isUncertainPaymentError(error)) {
          notify.warning(t("common:warning"), {
            description: t("v2SalaryPay.notify.outcomeUnknown"),
            duration: 10000,
          });
        }
        return;
      }

      settlePaymentKey(fingerprint);
      const balanceText = describeBalance(name, result.balanceAfter);
      if (result.idempotent) {
        notify.warning(t("common:warning"), {
          description: t("v2SalaryPay.notify.replay", { balance: balanceText }),
          duration: 8000,
        });
      } else {
        notify.success(t("v2SalaryPay.notify.success"), { description: balanceText });
      }
      reset();
      onClose();
    } finally {
      submittingRef.current = false;
    }
  };

  const methodFieldId = `${fieldId}-method`;

  const employeeHint = listFailed ? (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span>{t("v2SalaryPay.employeeLoadError")}</span>
      <Button variant="link" size="sm" onClick={() => void listQuery.refetch()} className="max-md:min-h-11">
        {t("v2SalaryPay.employeeRetry")}
      </Button>
    </span>
  ) : listEmpty ? (
    t(scope === "branch" ? "v2SalaryPay.employeeNoneBranch" : "v2SalaryPay.employeeNoneMain")
  ) : undefined;

  const summary = selected ? (
    <dl
      aria-label={t("v2SalaryPay.summary.label", { name: selected.name || t("userFallback") })}
      className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-[10px] bg-sunken px-4 py-3 text-sm"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <dt className="text-xs text-text-muted">{t("v2SalaryPay.summary.balance")}</dt>
        <dd className="font-semibold text-text tabular-nums">{money(Math.abs(Math.round(selected.balance)))}</dd>
        <dd className={Math.round(selected.balance) < 0 ? "text-xs text-info-fg" : "text-xs text-text-muted"}>
          {Math.round(selected.balance) > 0
            ? t("v2SalaryPay.summary.balanceDebt")
            : Math.round(selected.balance) < 0
              ? t("v2SalaryPay.summary.balanceAdvance")
              : t("v2SalaryPay.summary.balanceSettled")}
        </dd>
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <dt className="text-xs text-text-muted">{t("v2SalaryPay.summary.salary")}</dt>
        <dd className="font-semibold text-text tabular-nums">{money(selected.salary)}</dd>
        {selected.paymentDay ? (
          <dd className="text-xs text-text-muted">
            {t("v2SalaryPay.summary.paymentDay", { day: selected.paymentDay })}
          </dd>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <dt className="text-xs text-text-muted">{t("v2SalaryPay.summary.nextPayment")}</dt>
        <dd className="font-semibold text-text tabular-nums">
          {selected.nextPaymentDate ? formatDateLocalized(selected.nextPaymentDate) : t("v2SalaryPay.summary.empty")}
        </dd>
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <dt className="text-xs text-text-muted">{t("v2SalaryPay.summary.lastPayment")}</dt>
        {selected.lastPayment ? (
          <>
            <dd className="font-semibold text-text tabular-nums">{money(selected.lastPayment.amount)}</dd>
            {selected.lastPayment.date ? (
              <dd className="text-xs text-text-muted">{formatDateLocalized(selected.lastPayment.date)}</dd>
            ) : null}
          </>
        ) : (
          <dd className="text-text-muted">{t("v2SalaryPay.summary.lastPaymentNone")}</dd>
        )}
      </div>
    </dl>
  ) : null;

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      busy={busy}
      size="md"
      icon={Banknote}
      title={t("v2SalaryPay.title")}
      description={t("v2SalaryPay.subtitle", { cashbox: cashboxLabel })}
      onSubmit={(event) => void handleSubmit(submitForm)(event)}
      formProps={{ noValidate: true }}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={busy}>
            {t("v2SalaryPay.cancel")}
          </Button>
          <Button
            type="submit"
            leftIcon={Banknote}
            disabled={listUnavailable}
            loading={busy}
            loadingText={t("v2SalaryPay.saving")}
          >
            {t("v2SalaryPay.submit")}
          </Button>
        </>
      }
    >
      <Field
        labelAs="span"
        label={t("v2SalaryPay.employee")}
        required
        hint={employeeHint}
        error={errors.userId?.message}
        disabled={listUnavailable}
      >
        <Controller
          control={control}
          name="userId"
          render={({ field }) => (
            <Select
              ref={field.ref}
              searchable
              name={field.name}
              value={field.value || null}
              onChange={(value) => {
                const next = value ?? "";
                field.onChange(next);
                // Sukut summa — qolgan qarz (qarz yo'q / avans — bo'sh, summani kiritadi).
                const row = rows.find((item) => item.userId === next);
                const nextDebt = wholeDebt(row);
                setValue("amount", nextDebt > 0 ? String(nextDebt) : "", { shouldValidate: false });
              }}
              onBlur={field.onBlur}
              options={options}
              placeholder={t("v2SalaryPay.employeePlaceholder")}
              listLabel={t("v2SalaryPay.employeeListLabel")}
              loading={listQuery.isLoading}
              loadingText={t("v2SalaryPay.employeeLoading")}
              emptyText={t("v2SalaryPay.employeeNotFound")}
              noOptionsText={t(scope === "branch" ? "v2SalaryPay.employeeNoneBranch" : "v2SalaryPay.employeeNoneMain")}
            />
          )}
        />
      </Field>

      {summary}

      <Field
        label={t("v2SalaryPay.amount")}
        required
        hint={t("v2SalaryPay.amountHint")}
        error={errors.amount?.message}
      >
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <TextInput
              ref={field.ref}
              mode="money"
              size="lg"
              name={field.name}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              placeholder="0"
              autoComplete="off"
              suffix={<Badge>{CURRENCY_LABEL[language]}</Badge>}
            />
          )}
        />
      </Field>

      {showAdvance ? (
        <InlineAlert
          tone="warning"
          title={t("v2SalaryPay.advance.title")}
          action={
            debt > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setValue("amount", String(debt), { shouldValidate: true })}
              >
                {t("v2SalaryPay.advance.match", { amount: money(debt) })}
              </Button>
            ) : undefined
          }
        >
          {debt > 0
            ? t("v2SalaryPay.advance.text", { excess: money(excess) })
            : t("v2SalaryPay.advance.textNoDebt", { excess: money(excess) })}
        </InlineAlert>
      ) : null}

      <Field
        id={methodFieldId}
        labelAs="span"
        label={t("v2SalaryPay.method")}
        required
        hint={method === "bank" ? t("v2SalaryPay.bankHint") : undefined}
      >
        <Controller
          control={control}
          name="method"
          render={({ field }) => (
            <SegmentedControl
              ariaLabel={t("v2SalaryPay.method")}
              aria-labelledby={`${methodFieldId}-label`}
              fullWidth
              value={field.value}
              onValueChange={field.onChange}
              options={methodOptions}
            />
          )}
        />
      </Field>

      {showCards ? (
        <Controller
          control={control}
          name="cardId"
          render={({ field }) => (
            <CashboxCardSelectField
              ref={field.ref}
              picker={cardPicker}
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              direction="out"
              amount={amount}
              balanceVisible={balanceVisible}
            />
          )}
        />
      ) : null}

      <Field
        label={t("v2SalaryPay.comment")}
        optional
        hint={t("v2SalaryPay.commentHint")}
        error={errors.comment?.message}
      >
        <Controller
          control={control}
          name="comment"
          render={({ field }) => (
            <TextInput
              multiline
              rows={3}
              maxLength={COMMENT_MAX}
              name={field.name}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              placeholder={t("v2SalaryPay.commentPlaceholder")}
            />
          )}
        />
      </Field>
    </Dialog>
  );
};

export default memo(SalaryPayDialog);
