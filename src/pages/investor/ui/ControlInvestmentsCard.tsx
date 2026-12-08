// dizayn-v2: (maket yo'q) investor-dashboard-home
import { PiggyBank, Plus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAddInvestorInvestment, useInvestorInvestmentsOf, type InvestorInvestment } from "../../../entities/investors";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { getErrorStatus } from "../../../shared/lib/errorKind";
import { formatDateLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import { Button, Card, DataTable, DateInput, Dialog, EmptyState, Field, TextInput } from "../../../shared/ui/primitives";
import { todayISODay } from "../../../shared/ui/primitives/date/calendarMath";

/**
 * «INVESTITSIYALAR» (ega 2026-12-07) — superadmin nazorati (`/investor/:id`): investor kiritgan kapital (so'nggi 10,
 * yangi tepada) va «Investitsiya qo'shish» (`POST investors/:id/investments`). Investitsiya faqat investor hisobiga
 * yoziladi — kassaga kirim qilinmaydi (yaratish formasidagi «Boshlang'ich kapital» bilan bir xil); «Mening
 * investitsiyam» va kapital foizidagi oylik to'lov shundan hisoblanadi. Maket yo'q — eng yaqini: «So'nggi
 * investitsiyalar» (`investor-dashboard-home`).
 */
export const ControlInvestmentsCard = ({ investorId }: { investorId: string }) => {
  const { t, i18n } = useTranslation("investor");
  const language = i18n.language;
  const [open, setOpen] = useState(false);
  const investments = useInvestorInvestmentsOf(investorId, 10, { silentError: true });
  const rows = investments.data?.items ?? [];
  const money = (value: number) => formatMoneyLocalized(value, { language });
  const k = (key: string, options?: Record<string, unknown>) => t(`control.investments.${key}`, options);

  return (
    <Card
      title={k("title")}
      description={investments.data ? k("total", { amount: money(investments.data.totalAmount) }) : k("description")}
      // Telefonda tugma sarlavha ostida, to'liq enda.
      className="max-md:[&>div:first-child>div:last-child]:w-full"
      actions={
        <Button variant="secondary" compact leftIcon={Plus} className="max-md:w-full" onClick={() => setOpen(true)}>
          {k("add")}
        </Button>
      }
      padding="none"
    >
      {rows.length ? (
        <DataTable<InvestorInvestment>
          rows={rows}
          getRowKey={(row) => row.id}
          label={k("title")}
          cardsLabel={k("title")}
          density="compact"
          columns={[
            {
              id: "date",
              header: t("investments.colDate"),
              cell: (row) => (row.investedAt ? formatDateLocalized(row.investedAt) : "—"),
            },
            { id: "amount", header: t("investments.colAmount"), align: "end", cell: (row) => money(row.amount) },
          ]}
          renderCard={(row) => (
            <div className="flex min-w-0 items-center justify-between gap-2 px-4 py-3">
              <span className="text-[13px] text-text-muted">
                {row.investedAt ? formatDateLocalized(row.investedAt) : "—"}
              </span>
              <span className="whitespace-nowrap font-semibold text-text">{money(row.amount)}</span>
            </div>
          )}
        />
      ) : investments.isPending ? null : (
        <EmptyState size="card" icon={PiggyBank} title={k("emptyTitle")} description={k("emptyText")} />
      )}
      {open ? <InvestmentDialog investorId={investorId} onClose={() => setOpen(false)} /> : null}
    </Card>
  );
};

const InvestmentDialog = ({ investorId, onClose }: { investorId: string; onClose: () => void }) => {
  const { t } = useTranslation("investor");
  const mutation = useAddInvestorInvestment(investorId);
  const today = todayISODay();
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(today);
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; day?: string }>({});
  const amountRef = useRef<HTMLInputElement>(null);
  const busy = mutation.isPending;
  const k = (key: string) => t(`control.investments.dialog.${key}`);

  const handleClose = () => {
    if (!busy) onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const value = Number(amount.replace(/\D/g, "")) || 0;
    const next: typeof errors = {};
    if (value <= 0) next.amount = k("amountRequired");
    if (!day) next.day = t("terms.dialog.fromRequired");
    else if (day > today) next.day = t("terms.dialog.fromFuture");
    if (next.amount || next.day) {
      setErrors(next);
      if (next.amount) amountRef.current?.focus();
      return;
    }
    try {
      await mutation.mutateAsync({
        amount: value,
        invested_at: day,
        ...(comment.trim() ? { description: comment.trim() } : {}),
      });
      notify.success(k("saved"));
      onClose();
    } catch (error) {
      notify.error(k("saveError"), {
        description: getErrorStatus(error) ? getBackendErrorMessage(error) : undefined,
      });
    }
  };

  return (
    <Dialog
      open
      onClose={handleClose}
      busy={busy}
      size="sm"
      icon={PiggyBank}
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
          <Button type="submit" loading={busy} loadingText={t("terms.dialog.saving")}>
            {t("terms.dialog.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={k("amount")} required error={errors.amount}>
          <TextInput
            ref={amountRef}
            mode="money"
            name="amount"
            value={amount}
            onValueChange={(value) => {
              setAmount(value);
              if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
            }}
            placeholder={k("amountPlaceholder")}
          />
        </Field>
        <Field label={k("date")} labelAs="span" required hint={k("dateHint")} error={errors.day}>
          <DateInput
            value={day}
            onChange={(value) => {
              setDay(value);
              if (errors.day) setErrors((prev) => ({ ...prev, day: undefined }));
            }}
            max={today}
            clearable={false}
            invalid={Boolean(errors.day)}
            aria-label={k("date")}
          />
        </Field>
        <Field label={k("comment")}>
          <TextInput name="description" value={comment} onValueChange={setComment} maxLength={500} />
        </Field>
      </div>
    </Dialog>
  );
};
