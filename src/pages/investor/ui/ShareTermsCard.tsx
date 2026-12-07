// dizayn-v2: (maket yo'q) investor-dashboard-home
import { Banknote, Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useInvestorPayouts,
  type InvestorProfitBasis,
  type InvestorSelfProfile,
  type InvestorShareTerm,
  type InvestorSummary,
} from "../../../entities/investors";
import { formatDateLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { Button, Card, DataTable } from "../../../shared/ui/primitives";
import { addDays } from "../../../shared/ui/primitives/date/calendarMath";
import { PayoutDialog, ShareTermsDialog, StartDateDialog } from "./ShareTermsDialogs";

/**
 * «INVESTOR SHARTLARI» (ega 2026-11-28 / 2026-12-07) — superadmin/admin nazorati (`/investor/:id`): investor turi
 * («Sof foydadan» — daromad − toifali xarajatlar, «Daromaddan» — xarajat ayrilmaydi, «Oylik to'lov» — belgilangan
 * summa yoki kapital foizi), joriy ulush / oylik, investorlik va tugash sanasi, bugungacha hisoblangan, shartlar
 * tarixi va so'nggi to'lovlar. Amallar: «To'lov qilish» (asosiy — Asosiy kassadan), «Shartni o'zgartirish»,
 * «Sanani tuzatish» — `ShareTermsDialogs`. Maket yo'q — eng yaqini: `investor-dashboard-home` kartalari.
 */
export const ShareTermsCard = ({
  investorId,
  terms,
  summary,
  investor,
}: {
  investorId: string;
  terms: InvestorShareTerm[];
  summary: InvestorSummary | undefined;
  investor: InvestorSelfProfile | null;
}) => {
  const { t, i18n } = useTranslation("investor");
  const language = i18n.language;
  const [dialog, setDialog] = useState<"terms" | "start" | "payout" | null>(null);
  const payouts = useInvestorPayouts(investorId, 5, { silentError: true });
  const current = terms.find((term) => term.effectiveTo === null) ?? null;
  const first = terms[0] ?? null;
  const endsAt = investor?.shareEndsAt ?? null;

  const basisLabel = (basis: InvestorProfitBasis) =>
    basis === "fixed" ? t("terms.basisFixed") : basis === "gross" ? t("terms.basisGross") : t("terms.basisNet");
  const basisHint = (basis: InvestorProfitBasis) =>
    basis === "fixed" ? t("terms.basisFixedHint") : basis === "gross" ? t("terms.basisGrossHint") : t("terms.basisNetHint");
  const percent = (value: number) => `${formatNumberLocalized(value, { language, fractionDigits: 2 })} %`;
  const money = (value: number) => formatMoneyLocalized(value, { language });
  const date = (day: string) => formatDateLocalized(day);
  /** Shart qiymati: ulush foizi yoki oylik summa / kapital foizi. */
  const termValue = (term: InvestorShareTerm) =>
    term.profitBasis !== "fixed"
      ? percent(term.sharePercent ?? 0)
      : term.monthlyAmount !== null
        ? t("terms.perMonth", { value: money(term.monthlyAmount) })
        : t("terms.percentOfCapital", { value: percent(term.monthlyPercent ?? 0) });
  const period = (term: InvestorShareTerm) =>
    term.effectiveTo === null
      ? t("terms.periodOpen", { from: date(term.effectiveFrom) })
      : // `effectiveTo` — eksklyuziv: oxirgi kun bir kun oldin.
        t("terms.periodClosed", { from: date(term.effectiveFrom), to: date(addDays(term.effectiveTo, -1)) });

  const unpaid = summary?.totalUnpaidProfit ?? 0;
  const items = current
    ? [
        {
          key: "basis",
          label: t("terms.basis"),
          value: basisLabel(current.profitBasis),
          hint: basisHint(current.profitBasis),
        },
        {
          key: "value",
          label: current.profitBasis === "fixed" ? t("terms.monthly") : t("terms.current"),
          value: termValue(current),
        },
        {
          key: "start",
          label: t("terms.startedAt"),
          value: first ? date(first.effectiveFrom) : "—",
          hint: endsAt ? t("terms.endsAt", { date: date(endsAt) }) : t("terms.noEnd"),
          action: first ? (
            <Button variant="ghost" compact onClick={() => setDialog("start")}>
              {t("terms.fixDate")}
            </Button>
          ) : null,
        },
        {
          key: "accrued",
          label: summary?.accruedThrough
            ? t("terms.accrued", { date: date(summary.accruedThrough) })
            : t("terms.accruedNoDate"),
          value: money(summary?.accruedProfit ?? 0),
          hint: t("terms.toPay", { amount: money(unpaid) }),
        },
      ]
    : [];

  const payoutRows = payouts.data?.items ?? [];

  return (
    <Card
      title={t("terms.title")}
      description={t("terms.description")}
      // Telefonda tugmalar sarlavha ostida, to'liq enda («Oylik foyda» kartasi bilan bir xil).
      className="max-md:[&>div:first-child>div:last-child]:w-full"
      actions={
        <>
          <Button
            variant="secondary"
            compact
            leftIcon={Pencil}
            className="max-md:w-full"
            onClick={() => setDialog("terms")}
          >
            {current ? t("terms.change") : t("terms.set")}
          </Button>
          {current ? (
            <Button compact leftIcon={Banknote} className="max-md:w-full" onClick={() => setDialog("payout")}>
              {t("terms.payout.open")}
            </Button>
          ) : null}
        </>
      }
      bodyClassName="flex flex-col gap-4"
    >
      {current ? (
        <dl className="m-0 grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-md:grid-cols-1">
          {items.map((item) => (
            <div key={item.key} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-xs text-text-muted">{item.label}</dt>
              <dd className="m-0 whitespace-nowrap text-base font-bold text-text">{item.value}</dd>
              {"hint" in item && item.hint ? <dd className="m-0 text-xs text-text-muted">{item.hint}</dd> : null}
              {"action" in item && item.action ? <dd className="m-0 -ml-2 self-start">{item.action}</dd> : null}
            </div>
          ))}
        </dl>
      ) : (
        <p className="m-0 text-sm text-text-muted">{t("terms.none")}</p>
      )}

      {terms.length > 1 ? (
        <DataTable<InvestorShareTerm>
          rows={[...terms].reverse()}
          getRowKey={(row) => row.effectiveFrom}
          label={t("terms.history")}
          cardsLabel={t("terms.history")}
          density="compact"
          className="overflow-hidden rounded-xl border border-border"
          columns={[
            { id: "period", header: t("terms.colPeriod"), cell: (row) => period(row) },
            { id: "basis", header: t("terms.colBasis"), cell: (row) => basisLabel(row.profitBasis) },
            { id: "share", header: t("terms.colShare"), align: "end", cell: (row) => termValue(row) },
          ]}
          renderCard={(row) => (
            <div className="flex min-w-0 flex-col gap-0.5 px-4 py-3">
              <span className="font-semibold text-text">{period(row)}</span>
              <span className="text-[13px] text-text-muted">
                {basisLabel(row.profitBasis)} · {termValue(row)}
              </span>
            </div>
          )}
        />
      ) : null}

      {payoutRows.length ? (
        <DataTable
          rows={payoutRows}
          getRowKey={(row) => row.id}
          label={t("terms.payouts")}
          cardsLabel={t("terms.payouts")}
          density="compact"
          className="overflow-hidden rounded-xl border border-border"
          columns={[
            {
              id: "date",
              header: t("terms.colPaidAt"),
              cell: (row) => (row.paidAt ? formatDateLocalized(row.paidAt) : "—"),
            },
            { id: "amount", header: t("terms.colAmount"), align: "end", cell: (row) => money(row.amount) },
          ]}
          renderCard={(row) => (
            <div className="flex min-w-0 items-center justify-between gap-2 px-4 py-3">
              <span className="text-[13px] text-text-muted">
                {row.paidAt ? formatDateLocalized(row.paidAt) : "—"}
              </span>
              <span className="whitespace-nowrap font-semibold text-text">{money(row.amount)}</span>
            </div>
          )}
        />
      ) : null}

      {dialog === "terms" ? (
        <ShareTermsDialog
          open
          investorId={investorId}
          current={current}
          endsAt={endsAt}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "start" && first ? (
        <StartDateDialog
          open
          investorId={investorId}
          startedAt={first.effectiveFrom}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "payout" ? (
        <PayoutDialog open investorId={investorId} suggested={unpaid} onClose={() => setDialog(null)} />
      ) : null}
    </Card>
  );
};
