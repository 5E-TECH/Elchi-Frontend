// dizayn-v2: (maket yo'q) superadmin-payments-main-cashbox-accounts — qatorlar: ega tasdiqlagan «Ko'chirma» maketi v3 (2026-12-19)
import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Banknote,
  Bike,
  Building2,
  Download,
  FileText,
  Package,
  Receipt,
  RotateCcw,
  Store,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import type { RootState } from "../../../../app/config/store";
import {
  exportCashboxCardLedger,
  useCashboxCardLedger,
  type CashboxCard,
} from "../../../../entities/payments/cashboxCards";
import { useBusinessToday } from "../../../../shared/lib/businessDay";
import { cx } from "../../../../shared/lib/cx";
import { getErrorStatus } from "../../../../shared/lib/errorKind";
import { getExportErrorMessage } from "../../../../shared/lib/exportFile";
import { formatTimeLocalized } from "../../../../shared/lib/formatDateTime";
import {
  formatNumberLocalized,
  formatSignedMoneyLocalized,
  resolveMoneyLanguage,
} from "../../../../shared/lib/formatMoney";
import { notify } from "../../../../shared/lib/notify";
import {
  Button,
  DateRange,
  Dialog,
  EmptyState,
  ErrorState,
  Pagination,
  SkeletonList,
} from "../../../../shared/ui/primitives";
import { getPresetRange } from "../../../../shared/ui/primitives/date/calendarMath";
import {
  cardLedgerDayLabel,
  cardLedgerRowView,
  groupCardLedgerByDay,
  shortPersonName,
  type CardLedgerIcon,
} from "./cardLedgerView";

/**
 * KARTA KO'CHIRMASI (BeePost karta tafsiloti — oyna sifatida). `GET finance/cashbox/cards/:id/ledger`:
 *
 *  - Xulosa: davr boshida, kirim, chiqim, davr oxirida (telefonda — faqat kirim va chiqim).
 *  - Davr filtri (`DateRange`, Toshkent kuni to'liq) — sukut «Bu oy»: backend `from_date` siz HAMMA yozuvni o'qiydi va
 *    2000 dan oshsa 400 qaytaradi (Asosiy kartaga kartasiz CLICK to'lovlari tushadi — tez o'sadi). Davrsiz («Barchasi»)
 *    shu 400 kelsa — texnik matn emas, «davrni qisqartiring» izohi (qayta urinish o'sha so'rovni takrorlardi).
 *  - Qatorlar (maket v3, ega 2026-12-19) — ish kuni bo'yicha guruhlar, sarlavhada kun jami (backend `day_totals` —
 *    butun davr bo'yicha). Qator: turi belgisi, sarlavha — kimga / nima (market, kuryer, filial, kategoriya, karta),
 *    ostida «tur · vaqt · kim kiritgan», izoh alohida; chiqim qizil, kirim yashil, ostida «qoldiq N». `Pagination` (20).
 *  - «Excelga yuklash» — `GET …/ledger/export` (davrdagi hamma qator, 2000 tagacha).
 */

const PAGE_SIZE = 20;

/** Qator belgisi — turi bo'yicha (maket v3): ikonka va yumshoq fon tokeni. */
const ROW_ICON: Record<CardLedgerIcon, { icon: LucideIcon; className: string }> = {
  market: { icon: Store, className: "bg-info-soft text-info-fg" },
  courier: { icon: Bike, className: "bg-info-soft text-info-fg" },
  order: { icon: Package, className: "bg-info-soft text-info-fg" },
  branch: { icon: Building2, className: "bg-success-soft text-success-fg" },
  expense: { icon: Receipt, className: "bg-warning-soft text-warning-fg" },
  reversal: { icon: RotateCcw, className: "bg-danger-soft text-danger-fg" },
  transfer: { icon: ArrowLeftRight, className: "bg-action-soft text-action-fg" },
  cash: { icon: Banknote, className: "bg-action-soft text-action-fg" },
};

const toneOf = (value: number) => (value > 0 ? "text-success-fg" : value < 0 ? "text-danger-fg" : "text-text-muted");

const asList = (value: unknown): string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string") ? value : [];

/** Backend 400 «Oraliqda 2000 dan ortiq yozuv»: davr boshlanishi berilmagan so'rovda. */
const isTooManyRows = (error: unknown, from: string) => !from && getErrorStatus(error) === 400;

export type CardLedgerDialogProps = {
  open: boolean;
  onClose: () => void;
  card: CashboxCard;
  /** Kartalar nomi (qarshi karta: `counterparty_card_id` → nom). */
  cardNames: ReadonlyMap<string, string>;
};

export const CardLedgerDialog = ({ open, onClose, card, cardNames }: CardLedgerDialogProps) => {
  const { t, i18n } = useTranslation(["payments", "ui"]);
  const language = resolveMoneyLanguage(i18n.resolvedLanguage ?? i18n.language);
  const plain = (value: number) => formatNumberLocalized(Math.round(value), { language });
  const role = useSelector((state: RootState) => state.role.role);
  const todayKey = useBusinessToday();
  const [range, setRange] = useState(() => getPresetRange("month"));
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const query = useCashboxCardLedger(card.id, { from: range.from, to: range.to, page, limit: PAGE_SIZE }, open);
  const ledger = query.data;
  const filtered = Boolean(range.from || range.to);
  const days = useMemo(
    () => (ledger ? groupCardLedgerByDay(ledger.items, ledger.day_totals) : []),
    [ledger],
  );
  const dayLabels = {
    today: t("ui:date.presets.today"),
    yesterday: t("ui:date.presets.yesterday"),
    monthsOf: asList(t("ui:date.monthsOf", { returnObjects: true })),
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const suffix = [range.from, range.to].filter(Boolean).join("_");
      await exportCashboxCardLedger(card.id, range, `karta-${card.id}${suffix ? `-${suffix}` : ""}.xlsx`);
    } catch (error) {
      if (isTooManyRows(error, range.from)) {
        notify.error(t("cashboxCards.ledger.tooManyRows"));
        return;
      }
      notify.error((await getExportErrorMessage(error)) ?? t("cashboxCards.ledger.exportError"));
    } finally {
      setExporting(false);
    }
  };

  // Maket v3: 4 ko'rsatkich; telefonda faqat kirim va chiqim (davr boshi / oxiri `max-md:hidden`).
  const summaryItems = ledger
    ? [
        { key: "opening", label: t("cashboxCards.ledger.opening"), value: plain(ledger.summary.opening_balance), className: "max-md:hidden" },
        { key: "in", label: t("cashboxCards.ledger.totalIn"), value: formatSignedMoneyLocalized(ledger.summary.total_in, { language, withCurrency: false }), valueClassName: "text-success-fg" },
        { key: "out", label: t("cashboxCards.ledger.totalOut"), value: formatSignedMoneyLocalized(-Math.abs(ledger.summary.total_out), { language, withCurrency: false }), valueClassName: "text-danger-fg" },
        { key: "closing", label: t("cashboxCards.ledger.closing"), value: plain(ledger.summary.closing_balance), className: "max-md:hidden" },
      ]
    : [];

  let body;
  if (query.isLoading) {
    body = <SkeletonList rows={4} />;
  } else if (query.isError && !ledger) {
    body = isTooManyRows(query.error, range.from) ? (
      <ErrorState
        error={query.error}
        kind="generic"
        title={t("cashboxCards.ledger.error")}
        description={t("cashboxCards.ledger.tooManyRows")}
      />
    ) : (
      <ErrorState
        error={query.error}
        title={t("cashboxCards.ledger.error")}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else if (!ledger || ledger.items.length === 0) {
    body = (
      <EmptyState
        icon={FileText}
        title={filtered ? t("cashboxCards.ledger.emptyFiltered") : t("cashboxCards.ledger.empty")}
      />
    );
  } else {
    body = (
      <>
        <div aria-label={t("cashboxCards.ledger.rows")} role="group" className={cx("flex flex-col", query.isFetching && "opacity-70")}>
          {days.map((day) => {
            const label = cardLedgerDayLabel(day.key, todayKey, t, dayLabels);
            return (
              <section key={day.key || "unknown"} aria-label={label} className="flex flex-col">
                <div className="flex items-baseline justify-between gap-3 px-0.5 pb-1.5 pt-4 text-xs font-bold uppercase tracking-wide text-text-subtle">
                  <span>{label}</span>
                  <span className={cx("whitespace-nowrap font-semibold normal-case tabular-nums max-md:hidden", toneOf(day.net))}>
                    {formatSignedMoneyLocalized(day.net, { language })}
                  </span>
                </div>
                <ul aria-label={label} className="m-0 flex list-none flex-col p-0">
                  {day.rows.map((row) => {
                    const view = cardLedgerRowView(row, t, { role, cashboxType: ledger.cashbox_type, cardNames });
                    const { icon: Icon, className: iconClassName } = ROW_ICON[view.icon];
                    const time = formatTimeLocalized(row.created_at, { language });
                    const meta = [view.typeLabel, time].filter(Boolean).join(" · ");
                    const metaShort = [view.typeLabelShort, time].filter(Boolean).join(" · ");
                    return (
                      <li
                        key={row.key}
                        className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-border px-2 py-2.5 first:border-t-0 max-md:px-0.5"
                      >
                        <span aria-hidden="true" className={cx("grid size-10 place-items-center rounded-xl", iconClassName)}>
                          <Icon size={20} />
                        </span>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-[15px] font-bold text-text max-md:text-sm">{view.title}</span>
                          <span className="text-xs text-text-muted md:truncate">
                            <span className="max-md:hidden">{meta}</span>
                            <span className="md:hidden">{metaShort}</span>
                            {view.actor ? (
                              <>
                                {" · "}
                                {/* Telefonda «Super A.» ikki qatorga bo'linmasin (test server, 2026-12-19). */}
                                <span className="whitespace-nowrap font-semibold text-text">
                                  <span className="max-md:hidden">{view.actor}</span>
                                  <span className="md:hidden">{shortPersonName(view.actor)}</span>
                                </span>
                              </>
                            ) : null}
                          </span>
                          {view.comment ? (
                            <span className="break-words text-xs italic text-text-subtle">
                              {t("cashboxCards.ledger.commentQuoted", { text: view.comment })}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-col items-end gap-0.5 text-right">
                          <span className={cx("whitespace-nowrap text-[15px] font-bold tabular-nums max-md:text-sm", row.delta >= 0 ? "text-success-fg" : "text-danger-fg")}>
                            {formatSignedMoneyLocalized(row.delta, { language, withCurrency: false })}
                          </span>
                          {row.balance_after !== null ? (
                            <span className="whitespace-nowrap text-xs tabular-nums text-text-subtle">
                              <span className="max-md:hidden">{t("cashboxCards.ledger.balanceShort", { amount: plain(row.balance_after) })}</span>
                              <span className="md:hidden">{plain(row.balance_after)}</span>
                            </span>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
        {ledger.total > PAGE_SIZE ? (
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={ledger.total}
            onPageChange={setPage}
            summary={(info) => t("cashboxCards.ledger.pagination", info)}
          />
        ) : null}
      </>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      icon={FileText}
      title={t("cashboxCards.ledger.title")}
      description={card.name}
    >
      <div className="flex flex-wrap items-center gap-2">
        <DateRange
          value={range}
          onChange={(next) => {
            setRange(next);
            setPage(1);
          }}
          aria-label={t("cashboxCards.ledger.period")}
          className="min-w-0 flex-1 basis-[240px]"
        />
        <Button
          variant="secondary"
          leftIcon={Download}
          loading={exporting}
          loadingText={t("cashboxCards.ledger.exporting")}
          onClick={() => void handleExport()}
          className="max-md:w-full"
        >
          {t("cashboxCards.ledger.excel")}
        </Button>
      </div>

      {summaryItems.length > 0 ? (
        <dl
          aria-label={t("cashboxCards.ledger.summary")}
          className="m-0 grid grid-cols-4 gap-px overflow-hidden rounded-[14px] border border-border bg-border max-md:grid-cols-2"
        >
          {summaryItems.map((item) => (
            <div key={item.key} className={cx("flex min-w-0 flex-col gap-0.5 bg-sunken px-3 py-2.5", item.className)}>
              <dt className="text-xs font-semibold text-text-subtle">{item.label}</dt>
              <dd className={cx("m-0 whitespace-nowrap text-sm font-bold tabular-nums", item.valueClassName ?? "text-text")}>{item.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {body}
    </Dialog>
  );
};
