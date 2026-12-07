// dizayn-v2: (maket yo'q) tizim-states-forms
import { Banknote, CalendarDays, Percent } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  usePayInvestor,
  useSetInvestorShareTerms,
  useSetInvestorStartDate,
  type InvestorProfitBasis,
  type InvestorShareTerm,
} from "../../../entities/investors";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { notify } from "../../../shared/lib/notify";
import {
  Button,
  DateInput,
  Dialog,
  Field,
  SegmentedControl,
  TextInput,
  useConfirm,
} from "../../../shared/ui/primitives";
import { todayISODay } from "../../../shared/ui/primitives/date/calendarMath";

/**
 * ULUSH SHARTI OYNALARI (ega 2026-11-28, BeePost «Ulush / Foyda asosi» naqshi) — superadmin/admin nazorati
 * (`/investor/:id`). Maket yo'q — eng yaqini: forma oynasi `tizim-states-forms`.
 *
 *  - `ShareTermsDialog` — «shu kundan boshlab ulush X%, asos Y» (`PUT investors/:id/share-terms`). Sana joriy shart
 *    boshidan keyin — yangi versiya (o'tgan kunlar eski shart bilan qoladi); teng yoki oldin — joriy shart tuzatiladi
 *    (backend qoidasi). Ulush hali yo'q bo'lsa sana — investorlik sanasi.
 *  - `StartDateDialog` — «Investorlik sanasi»ni tuzatish (`PATCH investors/:id {share_started_at}`).
 *  - `PayoutDialog` — «To'lov qilish» (ega 2026-12-07): summa Asosiy kassadan chiqim bo'ladi va «To'langan»ga
 *    qo'shiladi (`POST investors/:id/payouts`); pul o'tkazish — tasdiq oynasi bilan.
 * Backend 400 matni maydon ostida emas, xabarda (sana qoidalari), oyna ochiq qoladi.
 */

/** «Ulush (%)»: `12`, `12.5`, `12,75` → son; noto'g'ri yoki 0..100 dan tashqari → `null` (yaratish formasi bilan bir xil). */
export const parseSharePercent = (value: string): number | null => {
  const text = value.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null;
  const share = Number(text);
  return share <= 100 ? share : null;
};

const saveErrorDescription = (error: unknown) =>
  getErrorStatus(error) ? getBackendErrorMessage(error) : undefined;

type ShareTermsDialogProps = {
  open: boolean;
  investorId: string;
  /** Joriy (ochiq) shart — maydonlar undan to'ldiriladi; `null` — shart hali yo'q. */
  current: InvestorShareTerm | null;
  /** Joriy tugash sanasi (`YYYY-MM-DD`) yoki `null` — muddatsiz. */
  endsAt: string | null;
  onClose: () => void;
};

/** Pul maydoni («5 000 000») → so'm; bo'sh / noto'g'ri — 0. */
const parseAmount = (value: string) => Number(value.replace(/\D/g, "")) || 0;
const toFieldPercent = (value: number | null | undefined) =>
  value === null || value === undefined ? "" : String(value).replace(".", ",");

type FieldErrors = { share?: string; monthly?: string; from?: string; ends?: string };

export const ShareTermsDialog = ({ open, investorId, current, endsAt, onClose }: ShareTermsDialogProps) => {
  const { t } = useTranslation("investor");
  const mutation = useSetInvestorShareTerms(investorId);
  const today = todayISODay();
  const [basis, setBasis] = useState<InvestorProfitBasis>(current?.profitBasis ?? "net");
  // Maydonda o'nlik vergul bilan («12,5») — forma ikkalasini ham qabul qiladi.
  const [share, setShare] = useState(toFieldPercent(current?.sharePercent));
  const [fixedMode, setFixedMode] = useState<"amount" | "percent">(
    current?.monthlyPercent !== null && current?.monthlyPercent !== undefined ? "percent" : "amount",
  );
  const [monthlyAmount, setMonthlyAmount] = useState(
    current?.monthlyAmount ? String(Math.round(current.monthlyAmount)) : "",
  );
  const [monthlyPercent, setMonthlyPercent] = useState(toFieldPercent(current?.monthlyPercent));
  const [from, setFrom] = useState(today);
  const [ends, setEnds] = useState(endsAt ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const firstRef = useRef<HTMLInputElement>(null);
  const busy = mutation.isPending;
  const k = (key: string) => t(`terms.dialog.${key}`);
  const clearError = (field: keyof FieldErrors) => {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleClose = () => {
    if (!busy) onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const next: FieldErrors = {};
    const isFixed = basis === "fixed";
    const sharePercent = parseSharePercent(share);
    const percent = parseSharePercent(monthlyPercent);
    const amount = parseAmount(monthlyAmount);
    if (!isFixed) {
      if (!share.trim()) next.share = k("shareRequired");
      else if (sharePercent === null) next.share = k("shareInvalid");
    } else if (fixedMode === "amount" && amount <= 0) {
      next.monthly = k("monthlyAmountRequired");
    } else if (fixedMode === "percent" && (percent === null || percent <= 0)) {
      next.monthly = k("monthlyPercentInvalid");
    }
    if (!from) next.from = k("fromRequired");
    else if (from > today) next.from = k("fromFuture");
    if (ends && from && ends < from && !current) next.ends = k("endsBeforeStart");
    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      if (next.share || next.monthly) firstRef.current?.focus();
      return;
    }
    try {
      await mutation.mutateAsync({
        profit_basis: basis,
        ...(isFixed
          ? fixedMode === "amount"
            ? { monthly_amount: amount }
            : { monthly_percent: percent ?? 0 }
          : { share_percent: sharePercent ?? 0 }),
        effective_from: from,
        ends_at: ends || null,
      });
      notify.success(k("saved"));
      onClose();
    } catch (error) {
      notify.error(k("saveError"), { description: saveErrorDescription(error) });
    }
  };

  const basisHint =
    basis === "fixed"
      ? t("terms.basisFixedHint")
      : basis === "gross"
        ? t("terms.basisGrossHint")
        : t("terms.basisNetHint");

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      busy={busy}
      size="md"
      icon={Percent}
      title={current ? k("title") : k("setTitle")}
      description={k("subtitle")}
      initialFocus={firstRef}
      onSubmit={(event) => void handleSubmit(event)}
      formProps={{ noValidate: true }}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={busy}>
            {k("cancel")}
          </Button>
          <Button type="submit" loading={busy} loadingText={k("saving")}>
            {k("save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t("terms.basis")} labelAs="span" hint={basisHint}>
          <SegmentedControl
            ariaLabel={t("terms.basis")}
            value={basis}
            onValueChange={(value) => {
              setBasis(value === "gross" || value === "fixed" ? value : "net");
              setErrors({});
            }}
            options={[
              { value: "net", label: t("terms.basisNet") },
              { value: "gross", label: t("terms.basisGross") },
              { value: "fixed", label: t("terms.basisFixed") },
            ]}
            className="self-start max-md:self-stretch"
          />
        </Field>
        {basis === "fixed" ? (
          <>
            <Field label={k("fixedMode")} labelAs="span">
              <SegmentedControl
                ariaLabel={k("fixedMode")}
                value={fixedMode}
                onValueChange={(value) => {
                  setFixedMode(value === "percent" ? "percent" : "amount");
                  clearError("monthly");
                }}
                options={[
                  { value: "amount", label: k("fixedModeAmount") },
                  { value: "percent", label: k("fixedModePercent") },
                ]}
                className="self-start max-md:self-stretch"
              />
            </Field>
            {fixedMode === "amount" ? (
              <Field label={k("monthlyAmount")} required hint={k("monthlyAmountHint")} error={errors.monthly}>
                <TextInput
                  ref={firstRef}
                  mode="money"
                  name="monthly_amount"
                  value={monthlyAmount}
                  onValueChange={(value) => {
                    setMonthlyAmount(value);
                    clearError("monthly");
                  }}
                  placeholder={k("monthlyAmountPlaceholder")}
                />
              </Field>
            ) : (
              <Field label={k("monthlyPercent")} required hint={k("monthlyPercentHint")} error={errors.monthly}>
                <TextInput
                  ref={firstRef}
                  name="monthly_percent"
                  value={monthlyPercent}
                  onValueChange={(value) => {
                    setMonthlyPercent(value);
                    clearError("monthly");
                  }}
                  inputMode="decimal"
                  suffix="%"
                  placeholder={k("monthlyPercentPlaceholder")}
                />
              </Field>
            )}
          </>
        ) : (
          <Field label={k("share")} required error={errors.share}>
            <TextInput
              ref={firstRef}
              name="share_percent"
              value={share}
              onValueChange={(value) => {
                setShare(value);
                clearError("share");
              }}
              inputMode="decimal"
              suffix="%"
              placeholder={k("sharePlaceholder")}
            />
          </Field>
        )}
        <Field
          label={k("from")}
          labelAs="span"
          required
          hint={current ? k("fromHint") : k("firstFromHint")}
          error={errors.from}
        >
          <DateInput
            value={from}
            onChange={(value) => {
              setFrom(value);
              clearError("from");
            }}
            max={today}
            clearable={false}
            invalid={Boolean(errors.from)}
            aria-label={k("from")}
          />
        </Field>
        <Field label={k("ends")} labelAs="span" hint={k("endsHint")} error={errors.ends}>
          <DateInput
            value={ends}
            onChange={(value) => {
              setEnds(value);
              clearError("ends");
            }}
            invalid={Boolean(errors.ends)}
            placeholder={k("endsPlaceholder")}
            aria-label={k("ends")}
          />
        </Field>
      </div>
    </Dialog>
  );
};

type StartDateDialogProps = {
  open: boolean;
  investorId: string;
  /** Joriy investorlik sanasi (`YYYY-MM-DD`). */
  startedAt: string;
  onClose: () => void;
};

export const StartDateDialog = ({ open, investorId, startedAt, onClose }: StartDateDialogProps) => {
  const { t } = useTranslation("investor");
  const mutation = useSetInvestorStartDate(investorId);
  const today = todayISODay();
  const [day, setDay] = useState(startedAt);
  const [error, setError] = useState<string | undefined>(undefined);
  const busy = mutation.isPending;
  const k = (key: string) => t(`terms.startDialog.${key}`);

  const handleClose = () => {
    if (!busy) onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!day) return setError(t("terms.dialog.fromRequired"));
    if (day > today) return setError(t("terms.dialog.fromFuture"));
    if (day === startedAt) return onClose();
    try {
      await mutation.mutateAsync(day);
      notify.success(k("saved"));
      onClose();
    } catch (saveError) {
      notify.error(k("saveError"), { description: saveErrorDescription(saveError) });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      busy={busy}
      size="sm"
      icon={CalendarDays}
      title={k("title")}
      description={k("subtitle")}
      onSubmit={(event) => void handleSubmit(event)}
      formProps={{ noValidate: true }}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={busy}>
            {t("terms.dialog.cancel")}
          </Button>
          <Button type="submit" loading={busy} loadingText={t("terms.dialog.saving")}>
            {t("terms.dialog.save")}
          </Button>
        </>
      }
    >
      <Field label={k("field")} labelAs="span" required error={error}>
        <DateInput
          value={day}
          onChange={(value) => {
            setDay(value);
            setError(undefined);
          }}
          max={today}
          clearable={false}
          invalid={Boolean(error)}
          aria-label={k("field")}
        />
      </Field>
    </Dialog>
  );
};

type PayoutDialogProps = {
  open: boolean;
  investorId: string;
  /** Hozir to'lanishi kerak (`Kutilayotgan`) — musbat bo'lsa maydonga sukut sifatida qo'yiladi. */
  suggested: number;
  onClose: () => void;
};

export const PayoutDialog = ({ open, investorId, suggested, onClose }: PayoutDialogProps) => {
  const { t, i18n } = useTranslation("investor");
  const mutation = usePayInvestor(investorId);
  const confirm = useConfirm();
  const [amount, setAmount] = useState(suggested > 0 ? String(Math.round(suggested)) : "");
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const amountRef = useRef<HTMLInputElement>(null);
  const busy = mutation.isPending;
  const k = (key: string, options?: Record<string, unknown>) => t(`terms.payout.${key}`, options);

  const handleClose = () => {
    if (!busy) onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const value = parseAmount(amount);
    if (value <= 0) {
      setError(k("amountRequired"));
      amountRef.current?.focus();
      return;
    }
    const money = formatMoneyLocalized(value, { language: i18n.language });
    const ok = await confirm({
      title: k("confirmTitle"),
      description: k("confirmText", { amount: money }),
      confirmLabel: k("confirmLabel"),
    });
    if (!ok) return;
    try {
      await mutation.mutateAsync({ amount: value, ...(comment.trim() ? { comment: comment.trim() } : {}) });
      notify.success(k("paid"), { description: money });
      onClose();
    } catch (payError) {
      notify.error(k("payError"), { description: saveErrorDescription(payError) });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      busy={busy}
      size="sm"
      icon={Banknote}
      title={k("title")}
      description={k("subtitle")}
      initialFocus={amountRef}
      onSubmit={(event) => void handleSubmit(event)}
      formProps={{ noValidate: true }}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={busy}>
            {t("terms.dialog.cancel")}
          </Button>
          <Button type="submit" loading={busy} loadingText={k("paying")}>
            {k("submit")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={k("amount")} required hint={k("amountHint")} error={error}>
          <TextInput
            ref={amountRef}
            mode="money"
            name="amount"
            value={amount}
            onValueChange={(value) => {
              setAmount(value);
              setError(undefined);
            }}
            placeholder={k("amountPlaceholder")}
          />
        </Field>
        <Field label={k("comment")}>
          <TextInput
            name="comment"
            value={comment}
            onValueChange={setComment}
            maxLength={500}
            placeholder={k("commentPlaceholder")}
          />
        </Field>
      </div>
    </Dialog>
  );
};
