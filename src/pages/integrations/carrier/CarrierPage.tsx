// dizayn-v2: superadmin-integrations-carrier1-detail, superadmin-integrations-carrier1-status, superadmin-integrations-carrier1-log, admin-integrations-carrier1-detail, admin-integrations-carrier1-status, admin-integrations-carrier1-log
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronRight, Copy, PackageCheck, Pencil, Wallet } from "lucide-react";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { useHqBranch } from "../../../entities/branch";
import {
  useCarrierAccount,
  useCarrierAccounts,
  useCarrierActivity,
  type CarrierAccount,
  type CarrierActivity,
  type CarrierKindActivity,
} from "../../../entities/integrations/carriers";
import { copyToClipboard } from "../../../shared/lib/clipboard";
import { formatDateTimeLocalized } from "../../../shared/lib/formatDateTime";
import { formatMoneyLocalized, formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { notify } from "../../../shared/lib/notify";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  SkeletonTable,
  StatCard,
  Tabs,
  buttonClasses,
  getPanelId,
  getTabId,
} from "../../../shared/ui/primitives";
import { InlineAlert } from "../ui";
import { CarrierAccountDetail } from "./CarrierAccountDetail";
import { CarrierDictionary } from "./CarrierDictionary";
import { CarrierEditDialog } from "./CarrierEditDialog";
import { CarrierKeyDialog, type CarrierKeyReveal } from "./CarrierKeyDialog";
import { CarrierParcels } from "./CarrierParcels";
import { CarrierRequests } from "./CarrierRequests";
import { CarrierRotateDialog } from "./CarrierRotateDialog";
import { CarrierStatusDialog } from "./CarrierStatusDialog";
import { accountState } from "./carrierModel";
import { useCourierName } from "./carrierFormat";
import { CARRIERS_PATH, CARRIER_TABS, type CarrierTab } from "./carrierLinks";
import { CarrierStateBadge } from "./carrierParts";
import { resultSectionText } from "./carrierTexts";
import { useLinkedCouriers } from "./useCarrierCouriers";
import { scansOf } from "../hub/hubModel";

/**
 * 1-XIL YETKAZUVCHI SAHIFASI — `/integrations/carriers/:carrierId` (maketlar `*-carrier1-detail`, `*-carrier1-status`,
 * `*-carrier1-log`). Tablar (`?t=`): «Umumiy» · «Status lug'ati» · «So'rovlar» · «Posilkalar» · «Sozlamalar».
 *
 *   Sarlavha: «← Tashqi yetkazuvchilar», nom + holat, «Ular bizga ulanadi · kuryer … · uyga … · markazga …»,
 *             «Kuryer kassasi», «Tahrirlash»
 *   «Kompaniya natija yubormayapti» — `no_result_alert` (24 soatda QR/skan bor, natija yo'q): kompaniya dasturchisiga
 *             yuboriladigan bo'lim bir tugma bilan nusxalanadi
 *   Umumiy — «Faollik · 24 soat» (har amal turi bo'yicha son, 0 natija — qizil) + kuryer («Ulardagi posilkalar»),
 *             API kalit, dasturchi bloki
 *   Posilkalar — kompaniya kuryeri qo'lidagi posilkalar (`GET admin/carriers/:id/parcels`), tab soni — `parcels.total`
 *   Sozlamalar — IP cheklovi, ulanish holati (to'xtatish / yoqish) va rollback ruxsati
 *
 * Akkaunt maydonlari — ro'yxat keshidan (`admin/carriers`, oynalar shu keshni yangilaydi); status lug'ati va posilka
 * sanog'i (`parcels`, javob bermasa `null`) — `GET admin/carriers/:id`. «Ulardagi N posilka» — «Posilkalar» tabi.
 */
type DialogState = { kind: "none" } | { kind: "edit" } | { kind: "rotate" } | { kind: "status" };

const CarrierPage = () => {
  const { t } = useTranslation("integrations");
  const { carrierId = "" } = useParams<{ carrierId: string }>();
  const accountsQuery = useCarrierAccounts({ silentError: true });
  const account = accountsQuery.data?.find((row) => row.id === carrierId);

  if (accountsQuery.isPending) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader back={CARRIERS_PATH} backLabel={t("carrier.tab")} title={<Skeleton shape="block" width={200} height={28} />} />
        <SkeletonTable rows={4} columns={["", "", "", ""]} />
      </div>
    );
  }

  if (!account) {
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader back={CARRIERS_PATH} backLabel={t("carrier.tab")} title={t("carriers.page.notFoundTitle")} />
        <Card padding="none">
          {accountsQuery.isError && !accountsQuery.data ? (
            <ErrorState
              error={accountsQuery.error}
              title={t("carrier.loadError")}
              onRetry={() => void accountsQuery.refetch()}
              retrying={accountsQuery.isFetching}
            />
          ) : (
            <EmptyState
              icon={PackageCheck}
              title={t("carriers.page.notFoundTitle")}
              description={t("carriers.page.notFoundText")}
              action={
                <Link to={CARRIERS_PATH} className={buttonClasses({ variant: "secondary" })}>
                  {t("carriers.page.toList")}
                </Link>
              }
            />
          )}
        </Card>
      </div>
    );
  }

  return <CarrierView key={account.id} account={account} />;
};

const KPI_KINDS = [
  { id: "token", label: "carriers.kpi.token" },
  { id: "qr", label: "carriers.kpi.qr" },
  { id: "status", label: "carriers.kpi.status" },
  { id: "returns", label: "carriers.kpi.returns" },
] as const;

const CarrierView = ({ account }: { account: CarrierAccount }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("t");
  const tab: CarrierTab = CARRIER_TABS.includes(tabParam as CarrierTab) ? (tabParam as CarrierTab) : "overview";
  const setTab = useCallback(
    (next: CarrierTab) =>
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === "overview") params.delete("t");
          else params.set("t", next);
          return params;
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  const [reveal, setReveal] = useState<CarrierKeyReveal | null>(null);
  /** Kalit oynasi yopilgach fokus — sarlavhadagi nom (tafsilot kartasining o'z sarlavhasi bu sahifada yo'q). */
  const titleRef = useRef<HTMLSpanElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rotateRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLButtonElement>(null);

  const couriers = useLinkedCouriers([account.courier_user_id], true);
  const info = couriers.get(account.courier_user_id);
  const courier = info?.state === "ready" ? info.courier : null;
  const courierName = useCourierName()(account, info);
  const hq = useHqBranch(true);
  const activityQuery = useCarrierActivity(account.id);
  const activity = activityQuery.data ?? null;
  const detailQuery = useCarrierAccount(account.id, { silentError: true });
  const state = accountState(account, info);
  const noResult = account.is_active && activity?.no_result_alert === true;

  const description = [
    t("carriers.type.pull"),
    t("carriers.page.courierOf", { name: courierName }),
    courier?.tariffHome != null ? t("carriers.page.tariffHome", { value: num(courier.tariffHome) }) : null,
    courier?.tariffCenter != null
      ? t("carriers.page.tariffCenter", { value: formatMoneyLocalized(courier.tariffCenter, { language }) })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const copyResultSection = () => {
    void copyToClipboard(resultSectionText(t)).then((ok) => {
      if (ok) notify.success(t("carriers.page.resultCopied"));
      else notify.error(t("console.copyFailed"));
    });
  };

  const idPrefix = `carrier-${account.id}`;
  const errors24 = activity?.total.errors_24h ?? 0;
  const parcels = detailQuery.data?.parcels ?? null;

  const panel = (): ReactNode => {
    if (tab === "dictionary") {
      if (detailQuery.isPending) return <SkeletonTable rows={4} columns={["", "", ""]} />;
      if (!detailQuery.data) {
        return (
          <Card padding="none">
            <ErrorState
              error={detailQuery.error}
              title={t("carriers.dict.loadError")}
              onRetry={() => void detailQuery.refetch()}
              retrying={detailQuery.isFetching}
            />
          </Card>
        );
      }
      return <CarrierDictionary key={detailQuery.dataUpdatedAt} account={account} detail={detailQuery.data} />;
    }
    if (tab === "requests") return <CarrierRequests accountId={account.id} activity={activity} />;
    if (tab === "parcels") return <CarrierParcels accountId={account.id} summary={parcels} />;
    const detail = (
      <CarrierAccountDetail
        part={tab === "settings" ? "settings" : "overview"}
        account={account}
        info={info}
        hqBranchId={hq?.id ?? null}
        onEdit={() => setDialog({ kind: "edit" })}
        onRotate={() => setDialog({ kind: "rotate" })}
        onStatus={() => setDialog({ kind: "status" })}
        onCreate={() => undefined}
        headingRef={headingRef}
        rotateRef={rotateRef}
        statusRef={statusRef}
        parcels={tab === "settings" ? undefined : { loading: detailQuery.isPending, summary: parcels }}
      />
    );
    if (tab === "settings") return detail;
    return (
      <div className="flex flex-col gap-6 max-md:gap-4">
        <ActivityKpis activity={activity} loading={activityQuery.isPending} />
        {detail}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back={CARRIERS_PATH}
        backLabel={t("carrier.tab")}
        title={
          <span ref={titleRef} tabIndex={-1} className="outline-none">
            {account.name}
          </span>
        }
        meta={<CarrierStateBadge state={state} />}
        description={description}
        actions={
          <>
            {info?.state === "missing" ? null : (
              <Link
                to={`/payments/cash-detail/${account.courier_user_id}?type=courier`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <Wallet size={18} aria-hidden="true" />
                {t("carrier.detail.cashLink")}
              </Link>
            )}
            <Button variant="secondary" leftIcon={Pencil} onClick={() => setDialog({ kind: "edit" })} aria-haspopup="dialog">
              {t("carrier.detail.edit")}
            </Button>
          </>
        }
      />

      {noResult && activity ? (
        <InlineAlert
          tone="danger"
          title={t("carriers.page.noResultTitle")}
          actionPlacement="below"
          action={
            <>
              <Button variant="secondary" size="sm" leftIcon={Copy} onClick={copyResultSection} className="max-md:min-h-11">
                {t("carriers.page.copyResult")}
              </Button>
              {parcels && parcels.total > 0 ? (
                <Button variant="ghost" size="sm" rightIcon={ChevronRight} onClick={() => setTab("parcels")} className="max-md:min-h-11">
                  {t("carriers.parcels.openHeld", { count: num(parcels.total) })}
                </Button>
              ) : null}
            </>
          }
        >
          {t("carriers.page.noResultText", { value: num(scansOf(activity)) })}
        </InlineAlert>
      ) : null}

      <Tabs
        items={CARRIER_TABS.map((value) => ({
          value,
          count: value === "parcels" && parcels ? parcels.total : undefined,
          label:
            value === "requests" && errors24 > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                {t("carriers.tab.requests")}
                <Badge tone="danger" size="sm">
                  {num(errors24)}
                </Badge>
              </span>
            ) : (
              t(`carriers.tab.${value}`)
            ),
        }))}
        value={tab}
        onValueChange={setTab}
        ariaLabel={t("carriers.page.tabsAria", { name: account.name })}
        idPrefix={idPrefix}
        controlsPanel
        background="bg"
      />

      <div role="tabpanel" id={getPanelId(idPrefix, tab)} aria-labelledby={getTabId(idPrefix, tab)} className="min-w-0">
        {panel()}
      </div>

      <CarrierEditDialog
        account={dialog.kind === "edit" ? account : null}
        couriers={couriers}
        onClose={() => setDialog({ kind: "none" })}
      />
      <CarrierRotateDialog
        account={dialog.kind === "rotate" ? account : null}
        couriers={couriers}
        returnFocus={rotateRef}
        onClose={() => setDialog({ kind: "none" })}
        onRotated={(next) => {
          setDialog({ kind: "none" });
          setReveal(next);
        }}
      />
      <CarrierStatusDialog
        account={dialog.kind === "status" ? account : null}
        couriers={couriers}
        returnFocus={statusRef}
        onClose={() => setDialog({ kind: "none" })}
      />
      <CarrierKeyDialog reveal={reveal} returnFocus={titleRef} onClose={() => setReveal(null)} />
    </div>
  );
};

/** «Faollik · oxirgi 24 soat» — har amal turi: son, oxirgi so'rov vaqti; natija 0 (skan bor) — qizil. */
const ActivityKpis = ({ activity, loading }: { activity: CarrierActivity | null; loading: boolean }) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const kindOf = (id: (typeof KPI_KINDS)[number]["id"]): CarrierKindActivity | null => {
    if (!activity) return null;
    if (id !== "qr") return activity.kinds[id];
    // «Posilka olish» — QR bo'yicha olish va skan birga.
    const qr = activity.kinds.qr;
    const scan = activity.kinds.scan;
    const last = [qr.last_request_at, scan.last_request_at].filter((v): v is string => Boolean(v)).sort().pop() ?? null;
    return {
      count_24h: qr.count_24h + scan.count_24h,
      count_7d: qr.count_7d + scan.count_7d,
      errors_24h: qr.errors_24h + scan.errors_24h,
      errors_7d: qr.errors_7d + scan.errors_7d,
      last_request_at: last,
    };
  };
  const scans = activity ? scansOf(activity) : 0;
  return (
    <section aria-labelledby="carrier-activity" className="flex min-w-0 flex-col gap-3">
      <h2 id="carrier-activity" className="text-xs font-semibold uppercase tracking-[.04em] text-text-muted">
        {t("carriers.kpi.title")}
      </h2>
      <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-md:gap-3">
        {KPI_KINDS.map(({ id, label }) => {
          const kind = kindOf(id);
          const danger = id === "status" && kind !== null && kind.count_24h === 0 && scans > 0;
          return (
            <StatCard
              key={id}
              label={t(label)}
              loading={loading}
              value={kind ? num(kind.count_24h) : "—"}
              valueTone={danger ? "danger" : undefined}
              hint={
                kind
                  ? kind.last_request_at
                    ? t("carriers.kpi.last", { at: formatDateTimeLocalized(kind.last_request_at, { language }) })
                    : t(id === "status" ? "carriers.kpi.never" : "carriers.kpi.none")
                  : undefined
              }
            >
              {kind && kind.errors_24h > 0 ? (
                <span className="text-xs font-semibold text-danger-fg">
                  {t("carriers.kpi.errors", { value: num(kind.errors_24h) })}
                </span>
              ) : null}
            </StatCard>
          );
        })}
      </div>
    </section>
  );
};

export default CarrierPage;
