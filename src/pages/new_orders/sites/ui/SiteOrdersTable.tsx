// dizayn-v2: (maket yo'q) superadmin-neworders-incoming-scan
import { memo, useMemo } from "react";
import { Check, CircleAlert, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../../shared/lib/formatMoney";
import { formatPhone } from "../../../../shared/lib/formatPhone";
import { Badge, Button, DataTable, IconButton, Spinner, type DataTableColumn } from "../../../../shared/ui/primitives";
import { isEditableState, type SiteRowState } from "../model/siteAccept";
import { findSiteDistrict, type SiteDistrict } from "../model/siteEdit";
import type { SiteOrderPreview } from "../model/siteOrder";
import { siteOrderLabel } from "./siteOrderLabel";

/** Ko'rsatiladigan mahsulotlar soni — qolgani «+N» (BeePost: 4 ta; jadval ustunida 2 tasi sig'adi). */
const VISIBLE_ITEMS = 2;

type Props = {
  rows: readonly SiteOrderPreview[];
  onRemove: (row: SiteOrderPreview) => void;
  /** Qatorni tuzatish oynasi (telefon, tuman …). */
  onEdit: (row: SiteOrderPreview) => void;
  /** Server rad etgan qatorni qayta yuborish. */
  onRetry: (row: SiteOrderPreview) => void;
  /** «Ehtimoliy dublikat»ni baribir qabul qilish (Q2). */
  onConfirm: (row: SiteOrderPreview) => void;
  /** Qator holati (`siteAccept.ts`): qabul qilingan, ketmoqda, kutmoqda … */
  stateOf: (row: SiteOrderPreview) => SiteRowState;
  /** Qatorning muammosi matni (server xatosi yoki oldindan tekshiruv); yo'q — `null`. */
  errorOf: (row: SiteOrderPreview) => string | null;
  /** Sayt tuman kodini nomga aylantirish uchun; `null` — ro'yxat kelmagan. */
  districts: readonly SiteDistrict[] | null;
};

const RowError = ({ text }: { text: string }) => (
  <span className="flex items-start gap-1.5 text-[13px] font-semibold text-danger-fg">
    <CircleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
    <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
  </span>
);

/**
 * SKANERLANGAN BUYURTMALAR — shu sessiyada skanerlangan posilkalar. Skanerlash = qabul (ega 2026-12-18,
 * `siteAccept.ts`): qator «Qabul qilinmoqda…» → «Qabul qilindi» bo'lib qoladi; o'zi ketmaganida — sababi va bitta
 * amal («Tuzatish», «Qayta urinish», «Baribir qabul qilish»).
 *
 * Maket yo'q — eng yaqini `superadmin-neworders-incoming-scan` (eski «Skanerlangan buyurtmalar» kartasi olib tashlangan) va
 * jadval ritmi `superadmin-neworders-incoming-scan` dan. Ustunlar BeePost kartasidagi ma'lumot: QR · mijoz (ism,
 * telefon) · manzil · mahsulotlar · summa · «olib tashlash» (faqat qabulga ketmagan qatorda). Telefonda — kartalar.
 */
const SiteOrdersTable = ({ rows, onRemove, onEdit, onRetry, onConfirm, stateOf, errorOf, districts }: Props) => {
  const { t, i18n } = useTranslation("newOrders");
  const language = i18n.resolvedLanguage ?? i18n.language;

  const itemsText = (row: SiteOrderPreview) => {
    if (!row.items.length) return null;
    const shown = row.items
      .slice(0, VISIBLE_ITEMS)
      .map((item) => t("sites.itemLine", { name: item.name, value: formatNumberLocalized(item.quantity, { language }) }));
    const rest = row.items.length - VISIBLE_ITEMS;
    return rest > 0 ? [...shown, t("sites.moreItems", { value: formatNumberLocalized(rest, { language }) })].join(", ") : shown.join(", ");
  };

  const amount = (row: SiteOrderPreview) =>
    row.amount === null ? <span className="text-text-muted">—</span> : formatMoneyLocalized(row.amount, { language });

  const removeButton = (row: SiteOrderPreview, className?: string) => (
    <IconButton
      icon={Trash2}
      label={t("sites.remove", { order: siteOrderLabel(row) })}
      className={className}
      onClick={(event) => {
        event.stopPropagation();
        onRemove(row);
      }}
    />
  );

  /** Muammoli qatorda — aniq fe'lli tugma, qolganida — qalamcha. */
  const editButton = (row: SiteOrderPreview, className?: string) => (
    <IconButton
      icon={Pencil}
      label={t("sites.edit.actionLabel", { order: siteOrderLabel(row) })}
      className={className}
      onClick={(event) => {
        event.stopPropagation();
        onEdit(row);
      }}
    />
  );

  /** Qatordagi kichik tugma (aniq fe'l bilan) — «Tuzatish», «Qayta urinish», «Baribir qabul qilish». */
  const rowAction = (
    row: SiteOrderPreview,
    icon: typeof Pencil,
    text: string,
    label: string,
    onClick: (row: SiteOrderPreview) => void,
  ) => (
    <Button
      variant="secondary"
      size="sm"
      leftIcon={icon}
      className="max-md:min-h-11"
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick(row);
      }}
    >
      {text}
    </Button>
  );

  const problem = (row: SiteOrderPreview) => {
    const state = stateOf(row);
    if (state === "accepted" || state === "already") {
      return (
        <span className="flex flex-wrap items-start gap-1">
          <Badge tone={state === "accepted" ? "success" : "neutral"} size="sm">
            {t(state === "accepted" ? "sites.stage.accepted" : "sites.stage.already")}
          </Badge>
        </span>
      );
    }
    if (state === "sending") {
      return (
        <span className="flex flex-wrap items-start gap-1">
          <Badge tone="info" size="sm" role="status">
            <Spinner size="sm" className="mr-1.5" />
            {t("sites.stage.sending")}
          </Badge>
        </span>
      );
    }
    const order = siteOrderLabel(row);
    const error = errorOf(row);
    if (!error) {
      // Dublikat tekshiruvi (2026-12-17): avval yaratilgan — qabul kutilmoqda; shu mijozda shu mahsulot — ehtimoliy dublikat.
      const badges = [
        row.possibleDuplicate ? (
          <Badge key="possible" tone="warning" size="sm">
            {t("sites.dup.possibleBadge", { order: row.possibleDuplicate })}
          </Badge>
        ) : null,
        state === "closed" ? (
          <Badge key="closed" tone="warning" size="sm">
            {t("sites.stage.closed")}
          </Badge>
        ) : null,
        row.pendingOrder ? (
          <Badge key="pending" tone="info" size="sm">
            {t("sites.dup.pendingBadge", { order: row.pendingOrder })}
          </Badge>
        ) : null,
        row.edited ? (
          <Badge key="edited" tone="info" size="sm">
            {t("sites.edit.badge")}
          </Badge>
        ) : null,
      ].filter(Boolean);
      const confirm =
        state === "possible"
          ? rowAction(row, Check, t("sites.confirmPossible"), t("sites.confirmPossibleLabel", { order }), onConfirm)
          : null;
      if (!badges.length && !confirm) return null;
      return (
        <span className="flex flex-col items-start gap-2">
          {badges.length ? <span className="flex flex-wrap items-start gap-1">{badges}</span> : null}
          {confirm}
        </span>
      );
    }
    return (
      <span className="flex flex-col items-start gap-2">
        <RowError text={error} />
        <span className="flex flex-wrap gap-2">
          {rowAction(row, Pencil, t("sites.edit.action"), t("sites.edit.actionLabel", { order }), onEdit)}
          {/* Server rad etgan yoki javob bermagan — qayta yuborish (oldindan tekshiruv xatosi faqat tuzatiladi). */}
          {row.error ? rowAction(row, RotateCcw, t("sites.retry"), t("sites.retryLabel", { order }), onRetry) : null}
        </span>
      </span>
    );
  };

  /** «Jalaquduq, Andijon» — buyurtma qaysi viloyat pochtasiga tushishi qabuldan OLDIN ko'rinadi. */
  const place = (row: SiteOrderPreview) => {
    const district = districts ? findSiteDistrict(districts, row.districtCode) : null;
    return district ? [district.name, district.regionName].filter(Boolean).join(", ") : null;
  };

  const columns = useMemo<DataTableColumn<SiteOrderPreview>[]>(
    () => [
      {
        id: "qr",
        header: t("sites.colQr"),
        className: "w-[18%]",
        cell: (row) => (
          <span className="flex min-w-0 flex-col">
            <span className="font-semibold tabular-nums text-text [overflow-wrap:anywhere]">{row.qr}</span>
            {row.externalId ? (
              <span className="text-[13px] text-text-muted [overflow-wrap:anywhere]">
                {t("sites.siteId", { id: row.externalId })}
              </span>
            ) : null}
          </span>
        ),
      },
      {
        id: "customer",
        header: t("sites.colCustomer"),
        className: "w-[24%]",
        cell: (row) => (
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className={row.name ? "font-semibold text-text" : "text-text-muted"}>
              {row.name || t("sites.unknownCustomer")}
            </span>
            {row.phone ? <span className="whitespace-nowrap text-[13px] text-text-muted">{formatPhone(row.phone)}</span> : null}
            {problem(row)}
          </span>
        ),
      },
      {
        id: "address",
        header: t("sites.colAddress"),
        className: "w-[22%]",
        cell: (row) => {
          const where = place(row);
          if (!where && !row.address) return <span className="text-text-muted">—</span>;
          return (
            <span className="flex min-w-0 flex-col gap-0.5">
              {where ? <span className="font-semibold text-text">{where}</span> : null}
              {row.address ? (
                <span className={where ? "text-[13px] text-text-muted [overflow-wrap:anywhere]" : "[overflow-wrap:anywhere]"}>
                  {row.address}
                </span>
              ) : null}
            </span>
          );
        },
      },
      {
        id: "items",
        header: t("sites.colItems"),
        className: "w-[20%]",
        cell: (row) => {
          const text = itemsText(row);
          return text ? (
            <span className="text-text-muted [overflow-wrap:anywhere]">{text}</span>
          ) : (
            <span className="text-text-muted">—</span>
          );
        },
      },
      {
        id: "amount",
        header: t("sites.colAmount"),
        align: "end",
        className: "w-[12%]",
        cellClassName: "whitespace-nowrap font-semibold",
        cell: amount,
      },
      {
        id: "actions",
        header: <span className="sr-only">{t("sites.colActions")}</span>,
        className: "w-24",
        cellClassName: "text-right",
        cell: (row) =>
          isEditableState(stateOf(row)) ? (
            <span className="flex justify-end gap-1">
              {errorOf(row) ? null : editButton(row)}
              {removeButton(row)}
            </span>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ustunlar til, qator holati, tumanlar va xato matniga bog'liq
    [districts, errorOf, language, onConfirm, onRetry, stateOf, t],
  );

  const renderCard = (row: SiteOrderPreview) => {
    const text = itemsText(row);
    return (
      <div className="flex min-w-0 items-start gap-3 px-4 py-3 text-sm text-text">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 justify-between gap-2">
            <span className={row.name ? "min-w-0 font-semibold [overflow-wrap:anywhere]" : "min-w-0 text-text-muted"}>
              {row.name || t("sites.unknownCustomer")}
            </span>
            <span className="whitespace-nowrap font-semibold">{amount(row)}</span>
          </span>
          {row.phone ? <span className="text-[13px] text-text-muted">{formatPhone(row.phone)}</span> : null}
          {place(row) ? <span className="text-[13px] font-semibold text-text">{place(row)}</span> : null}
          {row.address ? <span className="text-[13px] text-text-muted [overflow-wrap:anywhere]">{row.address}</span> : null}
          {text ? <span className="text-[13px] text-text-muted [overflow-wrap:anywhere]">{text}</span> : null}
          <span className="text-[13px] text-text-subtle [overflow-wrap:anywhere]">
            {[row.qr, row.externalId ? t("sites.siteId", { id: row.externalId }) : null].filter(Boolean).join(" · ")}
          </span>
          {problem(row)}
        </span>
        {isEditableState(stateOf(row)) ? (
          <span className="-mr-2 -mt-1 flex shrink-0">
            {errorOf(row) ? null : editButton(row)}
            {removeButton(row)}
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <DataTable
      rows={rows}
      columns={columns}
      getRowKey={(row) => row.key}
      label={t("sites.listTitle")}
      rowClassName={(row) => (errorOf(row) && isEditableState(stateOf(row)) ? "bg-danger-soft" : null)}
      renderCard={renderCard}
    />
  );
};

export default memo(SiteOrdersTable);
