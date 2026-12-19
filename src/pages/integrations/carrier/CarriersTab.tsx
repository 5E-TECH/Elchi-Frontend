// dizayn-v2: superadmin-integrations-carriers, superadmin-integrations-carrier-pick, admin-integrations-carriers, admin-integrations-carrier-pick
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronRight, PackageCheck, Plus, RefreshCw } from "lucide-react";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { useHqBranch } from "../../../entities/branch";
import {
  carrierActivityQuery,
  useCarrierAccounts,
  type CarrierActivity,
} from "../../../entities/integrations/carriers";
import {
  connectionHealth,
  metricsByUid,
  useIntegrationMetrics,
} from "../../../entities/integrations/metrics";
import { cx } from "../../../shared/lib/cx";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonTable,
  StatusBadge,
  TextInput,
  type DataTableColumn,
} from "../../../shared/ui/primitives";
import { HEALTH_KEY, HEALTH_TONE, connectionPath } from "../connectionMeta";
import { InlineAlert } from "../ui";
import { isConfigured, type Connection } from "../useConnections";
import { CarrierCreateDialog, type CarrierCreated } from "./CarrierCreateDialog";
import { CarrierKeyDialog, type CarrierKeyReveal } from "./CarrierKeyDialog";
import { CarrierPickDialog } from "./CarrierPickDialog";
import { accountState, type CourierInfo } from "./carrierModel";
import { useCourierName } from "./carrierFormat";
import { carrierAccountPath } from "./carrierLinks";
import { CarrierStateBadge } from "./carrierParts";
import { carrierRows, filterCarrierRows, pullCounts, type CarrierFilter, type CarrierRow } from "./carrierRows";
import { useLinkedCouriers } from "./useCarrierCouriers";
import { CARRIER2_NEW_PATH } from "../carrier2/carrier2Links";
import { useUrlSearch, useUrlState } from "../../../shared/lib/urlState";

const CARRIER_FILTERS: readonly CarrierFilter[] = ["all", "pull", "push"];

/**
 * «TASHQI YETKAZUVCHILAR» TABI (maket `*-integrations-carriers`; faqat superadmin va admin —
 * `canManageCarrierAccounts`). Ikki xil yetkazuvchi bitta jadvalda (`carrierRows.ts`): ustunlar Kompaniya · Qanday
 * ishlaydi · Kuryer · Oxirgi 24 soat · Holat. «Oxirgi 24 soat»: 1-xil — `GET admin/carriers/:id/activity` («163 skan ·
 * 0 natija»), 2-xil — `GET integrations/metrics` («48 hodisa · 2 xato»). Qator — kompaniya sahifasi (1-xil
 * `/integrations/carriers/:id`, 2-xil — ulanish sahifasi).
 *
 * «Yetkazuvchi qo'shish» (sarlavhada; `?new=1` — katalog, umumiy tab): avval turini tanlash oynasi
 * (`CarrierPickDialog`) → 1-xil yaratish oynasi → bir martalik kalit oynasi → akkaunt sahifasi; 2-xil — shablonli
 * yaratish formasi (`/integrations/carriers/new`, maket `*-integrations-carrier2-new`). `?new=1` ro'yxat yuklangach BIR MARTA o'qiladi va URL'dan olinadi (yaratish band
 * kuryerlarni bilishi kerak).
 */
type DialogState = { kind: "none" } | { kind: "pick" } | { kind: "create" };

export const CarriersTab = ({
  tabs,
  connections,
  connectionsLoading,
}: {
  tabs: ReactNode;
  /** Yetkazuvchi roli integratsiyalari (2-xil) — konsol ro'yxatidan. */
  connections: readonly Connection[];
  connectionsLoading: boolean;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useUrlState<CarrierFilter>("type", "all", { allowed: CARRIER_FILTERS });
  const { text: query, setText: setQuery } = useUrlSearch();
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  /** Bir martalik kalit — faqat shu holatda; oyna yopilishi bilan `null`. */
  const [reveal, setReveal] = useState<CarrierKeyReveal | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  const accountsQuery = useCarrierAccounts({ silentError: true });
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);
  const listReady = accountsQuery.data !== undefined;
  const couriers = useLinkedCouriers(
    accounts.map((account) => account.courier_user_id),
    accounts.length > 0,
  );
  const courierName = useCourierName();
  const hq = useHqBranch(true);
  const hqLabel = hq?.name || t("carrier.hqFallback");
  const activityQueries = useQueries({ queries: accounts.map((account) => carrierActivityQuery(account.id)) });
  const activityKey = activityQueries.map((q) => `${q.status}:${q.dataUpdatedAt}`).join(",");
  const activity = useMemo(() => {
    const map = new Map<string, CarrierActivity>();
    accounts.forEach((account, index) => {
      const data = activityQueries[index]?.data;
      if (data) map.set(account.id, data);
    });
    return map;
    // `activityQueries` har chizishda yangi massiv — holat o'zgargandagina qayta yig'iladi.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yuqoridagi izoh
  }, [accounts, activityKey]);
  const activityPending = (id: string) => {
    const index = accounts.findIndex((account) => account.id === id);
    return index >= 0 && activityQueries[index]?.isPending === true;
  };
  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const metrics = useMemo(() => metricsByUid(metricsQuery.data), [metricsQuery.data]);

  const rows = useMemo(() => carrierRows(accounts, activity, connections, metrics), [accounts, activity, connections, metrics]);
  const infoOf = (row: CarrierRow): CourierInfo | undefined =>
    row.type === "pull" ? couriers.get(row.account.courier_user_id) : undefined;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterCarrierRows(rows, filter).filter((row) => {
      if (!q) return true;
      if (row.name.toLowerCase().includes(q)) return true;
      if (row.type !== "pull") return false;
      const info = couriers.get(row.account.courier_user_id);
      return info?.state === "ready" && info.courier.name.toLowerCase().includes(q);
    });
  }, [rows, filter, query, couriers]);

  /** Katalog / sarlavha / umumiy tabdan `?new=1` — ro'yxat yuklangach turini tanlash oynasi bir marta ochiladi. */
  const wantsNew = searchParams.get("new") === "1";
  const [newTaken, setNewTaken] = useState(false);
  if (wantsNew && listReady && !newTaken) {
    setNewTaken(true);
    setDialog({ kind: "pick" });
  } else if (!wantsNew && newTaken) {
    setNewTaken(false);
  }
  useEffect(() => {
    if (!newTaken || !wantsNew) return;
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete("new");
        return params;
      },
      { replace: true },
    );
  }, [newTaken, wantsNew, setSearchParams]);

  const onCreated = ({ accountId, reveal: next }: CarrierCreated) => {
    setDialog({ kind: "none" });
    setCreatedId(accountId || null);
    setReveal(next);
  };

  const hrefOf = (row: CarrierRow) =>
    row.type === "pull" ? carrierAccountPath(row.account.id) : connectionPath(row.connection.uid);

  const counts = {
    all: rows.length,
    pull: rows.filter((row) => row.type === "pull").length,
    push: rows.filter((row) => row.type === "push").length,
  };

  const filterOptions = (["all", "pull", "push"] as const).map((value) => ({
    value,
    label: t(`carriers.filter.${value}`, { value: num(counts[value]) }),
  }));

  const nameLink = (row: CarrierRow, stretched = false) => (
    <Link
      to={hrefOf(row)}
      className={cx(
        "text-left text-sm font-semibold text-text hover:text-action-fg hover:underline [overflow-wrap:anywhere]",
        stretched && "after:absolute after:inset-0 after:content-['']",
      )}
    >
      {row.name}
    </Link>
  );

  const subOf = (row: CarrierRow) => {
    if (row.type === "pull") return t("carrier.idLabel", { id: row.account.id });
    const raw = row.connection.raw as { base_url?: string | null; api_url?: string | null };
    return raw.base_url || raw.api_url || "—";
  };

  const courierText = (row: CarrierRow): { title: string; sub: string } | null => {
    if (row.type !== "pull") return null;
    const info = infoOf(row);
    const courier = info?.state === "ready" ? info.courier : null;
    const tariff =
      courier?.tariffHome != null
        ? t("carriers.list.tariffHome", { value: formatMoneyLocalized(courier.tariffHome, { language }) })
        : "";
    return {
      title: courier?.name || courierName(row.account, info),
      sub: [courier?.branch?.name ?? "", tariff].filter(Boolean).join(" · "),
    };
  };

  /** «163 skan · 0 natija» (natija 0, skan bor — qizil) yoki «48 hodisa · 2 xato». */
  const activityCell = (row: CarrierRow): ReactNode => {
    if (row.type === "pull") {
      if (!row.activity) {
        return activityPending(row.account.id) ? <Skeleton className="h-4 w-28" /> : <span className="text-text-muted">—</span>;
      }
      const { scans, results } = pullCounts(row.activity);
      const noResult = scans > 0 && results === 0;
      return (
        <span className="whitespace-nowrap">
          {t("carriers.list.scans", { value: num(scans) })}
          {" · "}
          <b className={cx("font-semibold", noResult ? "text-danger-fg" : "text-text")}>
            {t("carriers.list.results", { value: num(results) })}
          </b>
        </span>
      );
    }
    if (!row.metrics) {
      return metricsQuery.isPending ? <Skeleton className="h-4 w-28" /> : <span className="text-text-muted">—</span>;
    }
    return (
      <span className="whitespace-nowrap">
        {t("carriers.list.events", { value: num(row.metrics.events) })}
        {" · "}
        <b className={cx("font-semibold", row.metrics.failed ? "text-danger-fg" : "text-text")}>
          {t("carriers.list.errors", { value: num(row.metrics.failed) })}
        </b>
      </span>
    );
  };

  const statusCell = (row: CarrierRow): ReactNode => {
    if (row.type === "pull") {
      if (row.account.is_active && row.activity?.no_result_alert) {
        return <StatusBadge tone="danger" label={t("carriers.list.noResult")} />;
      }
      return <CarrierStateBadge state={accountState(row.account, infoOf(row))} />;
    }
    const health = connectionHealth({
      isActive: row.connection.is_active,
      configured: isConfigured(row.connection),
      metrics: row.metrics ?? undefined,
    });
    return <StatusBadge tone={HEALTH_TONE[health]} label={t(HEALTH_KEY[health])} />;
  };

  const columns: DataTableColumn<CarrierRow>[] = [
    {
      id: "company",
      header: t("carriers.col.company"),
      cell: (row) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          {nameLink(row)}
          <span className="max-w-[280px] truncate text-[13px] text-text-muted">{subOf(row)}</span>
        </div>
      ),
    },
    { id: "type", header: t("carriers.col.type"), cell: (row) => <Badge>{t(`carriers.type.${row.type}`)}</Badge> },
    {
      id: "courier",
      header: t("carriers.col.courier"),
      cell: (row) => {
        const courier = courierText(row);
        if (!courier) return <span className="text-text-muted">—</span>;
        return (
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium text-text [overflow-wrap:anywhere]">{courier.title}</span>
            {courier.sub ? <span className="text-[13px] text-text-muted">{courier.sub}</span> : null}
          </div>
        );
      },
    },
    { id: "last24", header: t("carriers.col.last24"), cell: activityCell },
    { id: "status", header: t("carriers.col.status"), cell: statusCell },
    {
      id: "open",
      header: <span className="sr-only">{t("carrier.colActions")}</span>,
      className: "w-16",
      cell: (row) => (
        <Link
          to={hrefOf(row)}
          aria-label={t("carrier.openAccount", { name: row.name })}
          title={t("carrier.openAccount", { name: row.name })}
          className="inline-flex size-9 items-center justify-center rounded-[10px] text-text-muted hover:bg-sunken hover:text-text"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const renderCard = (row: CarrierRow) => (
    <div className="flex min-w-0 items-start gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {nameLink(row, true)}
        <span className="text-[13px] text-text-muted">{t(`carriers.type.${row.type}`)}</span>
        <span className="text-[13px] text-text-muted">{activityCell(row)}</span>
        <span className="mt-0.5 flex flex-wrap gap-1.5">{statusCell(row)}</span>
      </div>
      <ChevronRight size={18} aria-hidden="true" className="mt-0.5 flex-none text-text-subtle" />
    </div>
  );

  const loading = accountsQuery.isPending || connectionsLoading;
  const loadError = accountsQuery.isError && !listReady;
  /** Ro'yxat ko'rinib turibdi, lekin yangilab bo'lmadi: `silentError` — umumiy xabar yo'q, izoh shu yerda. */
  const refreshError = accountsQuery.isError && listReady && !accountsQuery.isFetching;

  return (
    <>
      <Card padding="none" aria-label={t("carrier.listAria")}>
        {tabs}
        <div className="flex flex-col gap-3 px-5 py-4 max-md:px-4">
          <p className="text-[13px] leading-[18px] text-text-muted">{t("carriers.list.intro")}</p>
          {!loading && rows.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              {/* Telefonda uch uzun yorliq sig'maydi — o'sha tanlov ro'yxat ko'rinishida (1-bosqich filtrlari kabi). */}
              <SegmentedControl
                ariaLabel={t("carriers.list.filterAria")}
                value={filter}
                onValueChange={setFilter}
                options={filterOptions}
                fullWidth={false}
                className="max-md:hidden"
              />
              <div className="w-full md:hidden">
                <Select
                  value={filter}
                  onChange={(value) => setFilter((value ?? "all") as CarrierFilter)}
                  options={filterOptions}
                  aria-label={t("carriers.list.filterAria")}
                />
              </div>
              <TextInput
                mode="search"
                value={query}
                onValueChange={setQuery}
                placeholder={t("carriers.list.searchPlaceholder")}
                aria-label={t("carrier.searchAria")}
                className="min-w-0 flex-[1_1_280px]"
              />
            </div>
          ) : null}
          {loadError || refreshError ? (
            <InlineAlert
              tone={loadError ? "danger" : "warning"}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={RefreshCw}
                  onClick={() => void accountsQuery.refetch()}
                  className="max-md:min-h-11"
                >
                  {t("retry")}
                </Button>
              }
            >
              {t(loadError ? "carrier.loadError" : "carrier.refreshError")}
            </InlineAlert>
          ) : null}
          {!loading && rows.length > 0 && visible.length === 0 ? (
            <p className="text-[13px] text-text-muted">{t("searchEmpty", { q: query.trim() })}</p>
          ) : null}
        </div>
        {loading ? (
          <SkeletonTable
            framed={false}
            rows={3}
            columns={[t("carriers.col.company"), t("carriers.col.type"), t("carriers.col.courier"), t("carriers.col.last24")]}
            className="border-t border-border"
          />
        ) : rows.length === 0 && !loadError ? (
          <EmptyState
            className="border-t border-border"
            icon={PackageCheck}
            title={t("carrier.empty.title")}
            description={t("carriers.list.emptyText")}
            action={
              <Button variant="secondary" leftIcon={Plus} onClick={() => setDialog({ kind: "pick" })} disabled={!listReady}>
                {t("carriers.add")}
              </Button>
            }
          />
        ) : visible.length > 0 ? (
          <DataTable
            rows={visible}
            columns={columns}
            getRowKey={(row) => row.key}
            label={t("carrier.listAria")}
            cardsLabel={t("carrier.listAria")}
            density="tablet-tight"
            onRowClick={(row) => navigate(hrefOf(row))}
            renderCard={renderCard}
            busy={accountsQuery.isFetching && !accountsQuery.isPending}
            className="border-t border-border"
          />
        ) : null}
      </Card>

      <CarrierPickDialog
        open={dialog.kind === "pick"}
        onClose={() => setDialog({ kind: "none" })}
        onPick={(type) => {
          if (type === "pull") setDialog({ kind: "create" });
          else {
            setDialog({ kind: "none" });
            navigate(CARRIER2_NEW_PATH);
          }
        }}
      />
      <CarrierCreateDialog
        open={dialog.kind === "create"}
        accounts={accounts}
        hqBranchId={hq?.id ?? null}
        hqName={hqLabel}
        onClose={() => setDialog({ kind: "none" })}
        onCreated={onCreated}
        onOpenAccount={(id) => {
          setDialog({ kind: "none" });
          navigate(carrierAccountPath(id));
        }}
        onRefreshList={() => void accountsQuery.refetch()}
      />
      <CarrierKeyDialog
        reveal={reveal}
        onClose={() => {
          setReveal(null);
          // `replace` — `?new=1` li ro'yxat yozuvi o'rniga: «Orqaga» yaratish oynasiga emas, kelgan joyga qaytaradi.
          if (createdId) navigate(carrierAccountPath(createdId), { replace: true });
        }}
      />
    </>
  );
};

export default CarriersTab;
