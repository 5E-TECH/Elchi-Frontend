// dizayn-v2: (maket yo'q) superadmin-payments-salaries-bonus-dialog, superadmin-payments-salaries-reverse-dialog
import { useRef, useState, type FormEvent } from "react";
import { RotateCcw, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  newSalaryKey,
  useAdjustSalary,
  useReverseSalaryPayment,
  type SalaryEntry,
} from "../../../entities/salary";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { formatDateLocalized } from "../../../shared/lib/formatDateTime";
import {
  CURRENCY_LABEL,
  formatMoneyLocalized,
  formatSignedMoneyLocalized,
  resolveMoneyLanguage,
} from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  Dialog,
  Field,
  SegmentedControl,
  TextInput,
  useConfirm,
} from "../../../shared/ui/primitives";
import {
  SALARY_COMMENT_MAX,
  SALARY_COMMENT_MIN,
  SALARY_MAX_AMOUNT,
  isUnknownSalaryOutcome,
  parseSalaryAmount,
} from "../model/salaryAccount";

const useMoneyLanguage = () => {
  const { i18n } = useTranslation();
  return resolveMoneyLanguage(i18n.resolvedLanguage ?? i18n.language);
};

type AdjustDirection = "add" | "deduct";

/**
 * «TUZATISH» (faqat superadmin) — `POST finance/salaries/adjust { user_id, amount (±), comment }` + `Idempotency-Key`.
 * Pul harakatisiz: faqat maosh hisobi o'zgaradi (bonus, hisob xatosi — «Qo'shish», ushlab qolish — «Ushlab qolish»).
 * Forma → tasdiq (`useConfirm`: summa, xodim, qoldiq «eski → yangi», sabab) → so'rov. Kalit oyna ochilganda bir marta
 * tug'iladi (chaqiruvchi har ochilishda `key` ni almashtiradi): natija noma'lum bo'lib qayta bosilsa ikkinchi yozuv
 * bo'lmaydi. Xato — tasdiq oynasi ichida (backend matni). Maket yo'q — eng yaqini `superadmin-payments-salaries-bonus-dialog`.
 */
export const AdjustSalaryDialog = ({
  open,
  onClose,
  userId,
  userName,
  balance,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  userName: string;
  balance: number;
}) => {
  const { t } = useTranslation("salary");
  const language = useMoneyLanguage();
  const money = (value: number) => formatMoneyLocalized(value, { language });
  const confirm = useConfirm();
  const adjust = useAdjustSalary();
  const idempotencyKey = useRef(newSalaryKey());
  const submittingRef = useRef(false);

  const [direction, setDirection] = useState<AdjustDirection>("add");
  const [amountInput, setAmountInput] = useState("");
  const [comment, setComment] = useState("");
  const [touched, setTouched] = useState(false);
  const busy = adjust.isPending;

  const amount = parseSalaryAmount(amountInput);
  const signed = direction === "add" ? amount : -amount;
  const nextBalance = balance + signed;
  const trimmed = comment.trim();
  const amountError = amount <= 0 || amount > SALARY_MAX_AMOUNT ? t("adjust.amountRequired") : undefined;
  const commentError = trimmed.length < SALARY_COMMENT_MIN ? t("adjust.commentRequired") : undefined;

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (amountError || commentError || busy || submittingRef.current) return;
    submittingRef.current = true;
    let replayed = false;
    try {
      const ok = await confirm({
        title: t("adjust.confirmTitle"),
        description: t("adjust.confirmDescription", { name: userName }),
        icon: Wallet,
        amount: {
          value: signed,
          label: t("adjust.confirmAmount"),
          badge: <Badge tone={signed > 0 ? "success" : "warning"}>{t(direction === "add" ? "adjust.add" : "adjust.deduct")}</Badge>,
        },
        rows: [
          { label: t("adjust.confirmEmployee"), value: userName },
          {
            label: t("adjust.confirmBalance"),
            value: t("adjust.confirmBalanceValue", { from: money(balance), to: money(nextBalance) }),
          },
          { label: t("adjust.confirmComment"), value: trimmed, stacked: true },
        ],
        note: t("adjust.note"),
        confirmLabel: t("adjust.confirmLabel"),
        loadingLabel: t("adjust.confirmLoading"),
        errorMessage: (error) =>
          isUnknownSalaryOutcome(error) ? t("adjust.unknown") : (getBackendErrorMessage(error) ?? t("adjust.failed")),
        onConfirm: async () => {
          const result = await adjust.mutateAsync({
            body: { user_id: userId, amount: signed, comment: trimmed },
            idempotencyKey: idempotencyKey.current,
          });
          replayed = result.idempotent;
        },
      });
      if (!ok) return;
      if (replayed) notify.info(t("adjust.replayed"));
      else
        notify.success(t("adjust.done"), {
          description: t("adjust.doneText", { name: userName, amount: formatSignedMoneyLocalized(signed, { language }) }),
        });
      onClose();
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      busy={busy}
      size="md"
      icon={Wallet}
      title={t("adjust.title")}
      description={t("adjust.description", { name: userName, balance: money(balance) })}
      onSubmit={(event) => void handleSubmit(event)}
      formProps={{ noValidate: true }}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={busy}>
            {t("adjust.cancel")}
          </Button>
          <Button type="submit" loading={busy}>
            {t("adjust.submit")}
          </Button>
        </>
      }
    >
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 text-[13px] font-semibold text-text">{t("adjust.direction")}</legend>
        <SegmentedControl
          ariaLabel={t("adjust.direction")}
          fullWidth
          value={direction}
          onValueChange={(value) => setDirection(value)}
          options={[
            { value: "add", label: t("adjust.add"), disabled: busy },
            { value: "deduct", label: t("adjust.deduct"), disabled: busy },
          ]}
        />
      </fieldset>

      <Field
        label={t("adjust.amount")}
        required
        error={touched ? amountError : undefined}
        hint={amount > 0 ? `${t("adjust.balancePreview")}: ${money(nextBalance)}` : undefined}
        hintLive
      >
        <TextInput
          mode="money"
          size="lg"
          autoComplete="off"
          value={amountInput}
          onValueChange={setAmountInput}
          placeholder="0"
          disabled={busy}
          suffix={<Badge>{CURRENCY_LABEL[language]}</Badge>}
        />
      </Field>

      <Field
        label={t("adjust.comment")}
        required
        hint={t("adjust.commentHint")}
        error={touched ? commentError : undefined}
      >
        <TextInput
          multiline
          rows={2}
          maxLength={SALARY_COMMENT_MAX}
          value={comment}
          onValueChange={setComment}
          placeholder={t("adjust.commentPlaceholder")}
          disabled={busy}
        />
      </Field>

      <p className="m-0 text-[13px] text-text-muted">{t("adjust.note")}</p>
    </Dialog>
  );
};

/** To'lov usuli matni (Naqd / Karta / Bank). */
const useMethodLabel = () => {
  const { t } = useTranslation("salary");
  return (entry: SalaryEntry) =>
    entry.paymentMethod && ["cash", "click", "bank"].includes(entry.paymentMethod)
      ? t(`entries.methods.${entry.paymentMethod}`)
      : (entry.paymentMethod ?? "—");
};

/**
 * «QAYTARISH» (faqat superadmin) — `POST finance/salaries/entries/:id/reverse { comment }`. Faqat qaytarilmagan
 * to'lov; o'z filial kassasidan to'langani qaytarilmaydi (tugma chiqmaydi, backend 400). Yozuv o'chirilmaydi —
 * tarixda «Qaytarilgan» bo'lib qoladi, xodim qoldig'iga summa qaytadi, pul kassaga (bank — daftarga teskari yozuv).
 * Forma (sabab, 3–500) → tasdiq (`useConfirm`, qizil) → so'rov. Maket yo'q — eng yaqini
 * `superadmin-payments-salaries-reverse-dialog`.
 */
export const ReverseSalaryPaymentDialog = ({
  open,
  entry,
  onClose,
  userName,
}: {
  open: boolean;
  /** Yopilish harakati paytida ham oxirgi yozuv turadi (matn sakramasin). */
  entry: SalaryEntry | null;
  onClose: () => void;
  userName: string;
}) => {
  const { t } = useTranslation("salary");
  const language = useMoneyLanguage();
  const confirm = useConfirm();
  const reverse = useReverseSalaryPayment();
  const methodLabel = useMethodLabel();
  const submittingRef = useRef(false);
  const [comment, setComment] = useState("");
  const [touched, setTouched] = useState(false);
  const busy = reverse.isPending;
  const trimmed = comment.trim();
  const commentError = trimmed.length < SALARY_COMMENT_MIN ? t("reverse.commentRequired") : undefined;

  const amount = entry ? Math.abs(entry.amount) : 0;
  const date = entry?.createdAt ? formatDateLocalized(entry.createdAt, { language }) : "—";

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (!entry || commentError || busy || submittingRef.current) return;
    submittingRef.current = true;
    const money = formatMoneyLocalized(amount, { language });
    const cashbox =
      entry.paymentMethod === "bank" || !entry.cashboxType
        ? t("reverse.confirmBank")
        : entry.cashboxType === "branch"
          ? t("reverse.confirmCashboxBranch")
          : t("reverse.confirmCashboxMain");
    try {
      const ok = await confirm({
        tone: "danger",
        icon: RotateCcw,
        title: t("reverse.confirmTitle"),
        description: t("reverse.confirmDescription", { name: userName, date }),
        amount: { value: amount, label: t("reverse.confirmAmount"), badge: <Badge>{methodLabel(entry)}</Badge> },
        consequences: [
          { text: t("reverse.confirmBalance", { amount: money }), tone: "info" },
          { text: cashbox, tone: "neutral" },
        ],
        rows: [{ label: t("reverse.confirmComment"), value: trimmed, stacked: true }],
        note: t("reverse.note"),
        confirmLabel: t("reverse.confirmLabel"),
        confirmIcon: RotateCcw,
        cancelLabel: t("reverse.back"),
        loadingLabel: t("reverse.confirmLoading"),
        errorMessage: (error) => getBackendErrorMessage(error) ?? t("reverse.failed"),
        onConfirm: () => reverse.mutateAsync({ entryId: entry.id, comment: trimmed }),
      });
      if (!ok) return;
      notify.success(t("reverse.done"), { description: t("reverse.doneText", { name: userName, amount: money }) });
      onClose();
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <Dialog
      open={open && entry !== null}
      onClose={handleClose}
      busy={busy}
      size="sm"
      icon={RotateCcw}
      iconTone="danger"
      title={t("reverse.title")}
      description={
        entry
          ? t("reverse.summary", { amount: formatMoneyLocalized(amount, { language }), method: methodLabel(entry), date })
          : undefined
      }
      onSubmit={(event) => void handleSubmit(event)}
      formProps={{ noValidate: true }}
      footer={
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 max-md:[&>button]:flex-1">
          <Button variant="secondary" disabled={busy} onClick={handleClose}>
            {t("reverse.back")}
          </Button>
          <Button type="submit" variant="danger" leftIcon={RotateCcw} loading={busy}>
            {t("reverse.submit")}
          </Button>
        </div>
      }
    >
      <Field label={t("reverse.comment")} required hint={t("reverse.commentHint")} error={touched ? commentError : undefined}>
        <TextInput
          multiline
          rows={2}
          maxLength={SALARY_COMMENT_MAX}
          value={comment}
          onValueChange={setComment}
          placeholder={t("reverse.commentPlaceholder")}
          disabled={busy}
        />
      </Field>
      <p className="m-0 text-[13px] text-text-muted">{t("reverse.note")}</p>
    </Dialog>
  );
};
