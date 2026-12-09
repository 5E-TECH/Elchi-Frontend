// dizayn-v2: superadmin-neworders-incoming-scan, admin-neworders-incoming-scan, manager-new-orders-incoming-scan, registrator-new-orders-incoming-scan, superadmin-neworders-incoming-scan-partial, admin-neworders-incoming-scan-partial, manager-new-orders-incoming-scan-partial, registrator-new-orders-incoming-scan-partial
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { IncomingOrder } from "../../../entities/incoming-orders";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import { Badge, DataTable, type DataTableColumn } from "../../../shared/ui/primitives";
import { bagLabel, bagProgressOf, districtName, orderLabel, type BagProgress } from "../lib";

/** Summa: son bo'lmasa (hamkor bermagan) — «—», «0 so'm» emas. */
const money = (value: unknown) => (typeof value === "number" ? formatMoneyLocalized(value) : "—");

type Props = {
  orders: readonly IncomingOrder[];
  /** Qop hisobi (`bagProgressIndex`): «2/3» belgisi. Bo'sh bo'lsa — faqat qop yorlig'i. */
  bags: ReadonlyMap<string, BagProgress>;
  /** Fonda yangilanmoqda (masalan qabuldan keyin) — ro'yxat xiralashadi. */
  busy?: boolean;
};

/** Keldi / hamkor aytgani: chala qop — sariq nuqta bilan, to'liq — neytral (maket `*-incoming-scan-partial`). */
const BagBadge = ({ bag }: { bag: BagProgress }) => {
  const { t } = useTranslation("common");
  const partial = bag.missing > 0;
  return (
    <Badge tone={partial ? "warning" : "neutral"} dot={partial}>
      <span className="sr-only">
        {partial ? t("incoming.bagPartialSr", { size: bag.size, arrived: bag.arrived }) : t("incoming.bagFullSr")}
      </span>
      {bag.arrived}/{bag.size}
    </Badge>
  );
};

/** Qop yorlig'i: «BP-24817» / «3733ff7b…» + «2/3»; qopsiz — kulrang «—». */
const BagCell = ({ order, bag }: { order: IncomingOrder; bag: BagProgress | null }) => {
  const label = bagLabel(order);
  return label ? (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <span className="text-text-muted">{label}</span>
      {bag ? <BagBadge bag={bag} /> : null}
    </span>
  ) : (
    <span className="text-text-subtle">—</span>
  );
};

/**
 * QABULNI KUTAYOTGAN POSILKALAR (maket `superadmin-neworders-incoming-scan` → «Kelgan posilkalar»).
 *
 * Skanerlash = qabul (ega 2026-12-09): skanerlangan posilka darhol qabul qilinadi va ro'yxat yangilanganda undan
 * chiqadi — shuning uchun jadvalda skan belgisi va «Olib tashlash» yo'q. Desktop/planshet — jadval (Buyurtma · Qop ·
 * Mijoz · Tuman · Summa; planshetda «Tuman» yashirin), telefonda — ro'yxat. Qop yonida «2/3» — backend sonlaridan
 * (`meta.batches`).
 *
 * `data-testid="incoming-parcel"` — testlar va e2e qatorni shu yerdan topadi.
 */
const IncomingTable = ({ orders, bags, busy = false }: Props) => {
  const { t } = useTranslation("common");

  const columns = useMemo<DataTableColumn<IncomingOrder>[]>(
    () => [
      {
        id: "order",
        header: t("incoming.colOrder"),
        className: "w-[13%] whitespace-nowrap",
        cell: (order) => (
          <span className="font-semibold" data-testid="incoming-parcel" data-order-id={order.id}>
            {orderLabel(order)}
          </span>
        ),
      },
      {
        id: "bag",
        header: t("incoming.colBag"),
        className: "w-[20%]",
        cell: (order) => <BagCell order={order} bag={bagProgressOf(order, bags)} />,
      },
      {
        id: "customer",
        header: t("incoming.colCustomer"),
        cellClassName: "whitespace-nowrap",
        cell: (order) => order.customer?.name ?? "—",
      },
      {
        id: "district",
        header: t("incoming.colDistrict"),
        hideBelow: "lg",
        cellClassName: "whitespace-nowrap text-text-muted",
        cell: (order) => districtName(order),
      },
      {
        id: "amount",
        header: t("incoming.colAmount"),
        align: "end",
        cellClassName: "font-semibold",
        cell: (order) => money(order.total_price),
      },
    ],
    [bags, t],
  );

  const renderCard = (order: IncomingOrder) => {
    const bag = bagLabel(order);
    const progress = bagProgressOf(order, bags);
    return (
      <div
        className="flex min-h-14 min-w-0 flex-col gap-1 px-4 py-3 text-sm text-text"
        data-testid="incoming-parcel"
        data-order-id={order.id}
      >
        <span className="flex min-w-0 justify-between gap-2">
          <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{order.customer?.name ?? "—"}</span>
          <span className="whitespace-nowrap font-semibold">{money(order.total_price)}</span>
        </span>
        <span className="text-[13px] text-text-muted">
          {orderLabel(order)} · {districtName(order)}
        </span>
        {bag ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-text-muted">{t("incoming.bagLabel", { bag })}</span>
            {progress ? <BagBadge bag={progress} /> : null}
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <DataTable
      rows={orders}
      columns={columns}
      getRowKey={(order) => order.id}
      label={t("incoming.listTitle")}
      renderCard={renderCard}
      busy={busy}
    />
  );
};

export default memo(IncomingTable);
