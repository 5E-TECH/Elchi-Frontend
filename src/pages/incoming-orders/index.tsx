// dizayn-v2: superadmin-neworders-incoming-scan, admin-neworders-incoming-scan, manager-new-orders-incoming-scan, registrator-new-orders-incoming-scan, superadmin-neworders-incoming-scan-partial, admin-neworders-incoming-scan-partial, manager-new-orders-incoming-scan-partial, registrator-new-orders-incoming-scan-partial
import { memo, useCallback, useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { Inbox, RefreshCw, TriangleAlert } from "lucide-react";
import { canReceiveExternalOrders } from "../../app/lib/access";
import { scanKeyCandidates } from "../../shared/lib/scanToken";
import { getBackendErrorMessage } from "../../shared/lib/backendError";
import { cx } from "../../shared/lib/cx";
import { formatMoneyLocalized, formatNumberLocalized } from "../../shared/lib/formatMoney";
import {
  sourceLabel,
  useIncomingExternalOrders,
  useIncomingSources,
  type IncomingOrder,
} from "../../entities/incoming-orders";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  QueryBoundary,
  Skeleton,
  SkeletonTable,
  TONE_SOFT,
} from "../../shared/ui/primitives";
import {
  bagLabel,
  bagProgressIndex,
  countBags,
  districtName,
  findByScanKeys,
  indexByBatch,
  indexByToken,
  orderLabel,
  parcelToken,
} from "./lib";
import IncomingTable from "./ui/IncomingTable";
import PartialBagsAlert from "./ui/PartialBagsAlert";
import ScanReceiveCard from "./ui/ScanReceiveCard";
import type { DescribeScan } from "./useScanReceive";

/**
 * Bu ekranga kimlar kira oladi — `canReceiveExternalOrders` (route guard va qobiqdagi «Kiruvchi posilkalar»
 * tabi bilan BIR XIL): superadmin, admin, registrator va `intake` li menejer (HQ · PICKUP · HYBRID).
 *
 * ⚠️ ROL O'ZI YETARLI EMAS. Backend menejer va registratorni O'Z FILIALI bilan
 * cheklaydi (`resolveReceiveBranchScope`): begona filial buyurtmasi bo'lsa
 * butun so'rov rad etiladi, filiali yo'q xodim esa hech nima qabul qila
 * olmaydi. Bu yerdagi shart faqat ekranni ko'rsatadi — haqiqiy chegara
 * serverda.
 */

/** `.el-overline` · `.el-stat-value` · `.el-stat-unit` (CODE-MAP 0.2, 2.4). */
const OVERLINE = "text-xs font-semibold uppercase tracking-[.05em] text-text-muted";
const STAT_VALUE = "m-0 whitespace-nowrap text-[28px] leading-9 font-bold tracking-[-.01em] text-text";
const STAT_UNIT = "ml-1 text-sm font-semibold tracking-normal text-text-muted";

/** Muvaffaqiyatli skan xabarining kulrang davomi: «Rustam Jo'rayev, Olmazor tumani». */
const orderDetail = (order: IncomingOrder) =>
  [order.customer?.name, districtName(order)].filter((part) => part && part !== "—").join(", ") || undefined;

/** Ochiq skaner sahifasida kiruvchi ro'yxatni yangilash oralig'i (skan auditi #12/#102). */
const INCOMING_LIST_POLL_MS = 30_000;

/**
 * BITTA MANBANING KIRUVCHI POSILKALARI (HQ) — SKANERLASH = QABUL.
 *
 * Tashqi tizim Partner API orqali posilka yaratganda buyurtma bizda `new` holatida paydo bo'ladi, lekin JISMONAN
 * hali yetib kelmagan. Operator qop yoki posilka QR'ini skanerlaydi va u DARHOL qabul qilinadi, server o'sha zahoti
 * pochtaga taqsimlaydi (ega 2026-12-09: «btn bilan emas, xuddi tashqi saytdan qabul qilgandek»). «Qabul qilish»
 * tugmasi, oldindan belgilash, «Olib tashlash» va F5 qoralamasi yo'q — skanerlangan posilka allaqachon qabul
 * qilingan (`ScanReceiveCard`, `useScanReceive`).
 *
 * Pastda — shu manbaning hali qabul qilinmagan posilkalari (qop hisobi «2/3», chala qop ogohlantirishi). Har
 * qabuldan keyin ro'yxat yangilanadi va qabul qilinganlar undan chiqadi. Skan ro'yxatga BOG'LANMAGAN: kodni server
 * topadi (hamkor posilkasi skanergacha ro'yxatda ko'rinmasligi ham mumkin) — ro'yxat faqat xabarda posilka nomini
 * aytish uchun.
 *
 * ⚠️ EKRAN BITTA MANBAGA BOG'LANGAN (`:marketId`) — manba `/new-orders/incoming` sahifasida tanlanadi (o'sha
 * sahifada ham istalgan manba skanerlab qabul qilinadi).
 */
const IncomingOrdersPage = () => {
  const { t, i18n } = useTranslation("common");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { marketId } = useParams<{ marketId: string }>();
  const allowed = useSelector(canReceiveExternalOrders);

  /**
   * ⚠️ `market_id` — manba filtri. Hamkor posilka yaratganda `elchi_market_id`
   * MAJBURIY, ya'ni Elchi modelida kiruvchi buyurtma aynan shu marketning
   * buyurtmasi bo'ladi.
   */
  const query = useIncomingExternalOrders(
    {
      status: "new",
      market_id: marketId,
    },
    // Skan auditi #12/#102: ochiq sahifada ro'yxat o'zi yangilanadi.
    { refetchInterval: allowed ? INCOMING_LIST_POLL_MS : false },
  );

  // Sarlavhada manba nomi ko'rinishi kerak — operator qaysi qopni skanerlayotganini ekrandan tasdiqlab olsin.
  const sources = useIncomingSources();
  const source = (sources.data ?? []).find((s) => s.market_id === marketId);

  const orders = useMemo(() => query.data?.items ?? [], [query.data]);
  const total = query.data?.total ?? orders.length;
  // So'rov yiqilganda bo'sh massiv "posilka kelmagan" bilan bir xil ko'rinib qolmasligi kerak.
  const listFailed = query.isError && orders.length === 0;
  const listStale = query.isError && orders.length > 0;
  const listReady = !query.isLoading && !listFailed;
  const hasServerResponse = Boolean((query.error as { response?: unknown } | null)?.response);
  const listErrorReason = hasServerResponse ? getBackendErrorMessage(query.error) : undefined;

  const byBatch = useMemo(() => indexByBatch(orders), [orders]);
  const byToken = useMemo(() => indexByToken(orders), [orders]);
  const bags = useMemo(() => bagProgressIndex(query.data?.batches ?? []), [query.data]);
  const partialBags = useMemo(() => [...bags.values()].filter((bag) => bag.missing > 0), [bags]);

  /** Skanerlangan kod ro'yxatdagi posilka bo'lsa — xabarda uning nomi («№10263», mijoz, tuman). */
  const describe = useCallback<DescribeScan>(
    (_token, raw) => {
      const keys = scanKeyCandidates(raw, window.location.origin);
      const order = findByScanKeys(byToken, keys);
      if (order) return { title: orderLabel(order), detail: orderDetail(order) };
      const members = findByScanKeys(byBatch, keys);
      const bag = members?.length ? bagLabel(members[0]) : null;
      return bag ? { title: t("incoming.bagLabel", { bag }), bag } : null;
    },
    [byBatch, byToken, t],
  );

  /** Ro'yxatdagi asl token: KATTA harfli / kirill tartibida o'qilgan kod ham serverga aynan token bilan ketadi. */
  const resolve = useCallback(
    (_token: string, raw: string) => {
      const keys = scanKeyCandidates(raw, window.location.origin);
      const order = findByScanKeys(byToken, keys);
      if (order) return parcelToken(order) || null;
      const members = findByScanKeys(byBatch, keys);
      return members?.[0]?.external_batch_token ?? null;
    },
    [byBatch, byToken],
  );

  const refetchList = query.refetch;
  const onSettled = useCallback(() => void refetchList(), [refetchList]);

  if (!allowed) {
    return <ErrorState kind="forbidden" framed title={t("incomingNoAccess")} description={null} />;
  }

  const unit = t("incoming.unitTa");
  const ordersSum = orders.reduce(
    (sum, order) => sum + (typeof order.total_price === "number" ? order.total_price : 0),
    0,
  );
  const bagsCount = countBags(orders);
  const cameraSource = source ? sourceLabel(source) : t("incoming.untitledSource", { id: marketId });

  // Manba nomi manbalar ro'yxatidan: yuklanayotganda — skelet (boshqa manba nomi miltillamasin).
  const title = source ? (
    sourceLabel(source)
  ) : sources.isLoading ? (
    <>
      <span className="sr-only">{t("incoming.sourcesTitle")}</span>
      <Skeleton shape="block" width={180} height={28} className="inline-block align-middle" />
    </>
  ) : (
    t("incoming.untitledSource", { id: marketId })
  );

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        back="/new-orders/incoming"
        backLabel={t("incoming.sourcesTitle")}
        title={title}
        description={t("incomingSubtitle")}
        actions={
          <Button
            variant="secondary"
            leftIcon={RefreshCw}
            loading={query.isFetching && !query.isLoading}
            onClick={() => void query.refetch()}
          >
            {t("refresh")}
          </Button>
        }
      />

      {/* ===== Skaner = qabul ===== */}
      <ScanReceiveCard
        scope={String(marketId ?? "")}
        cameraContext={t("incoming.cameraContext", {
          source: cameraSource,
          count: total,
          value: formatNumberLocalized(total, { language }),
        })}
        describe={describe}
        resolve={resolve}
        onSettled={onSettled}
        stats={
          <div className="flex flex-col gap-0.5">
            <dt className={OVERLINE}>{t("incoming.waitingCount")}</dt>
            <dd className={STAT_VALUE} data-testid="incoming-waiting-count">
              {listReady ? (
                <>
                  {formatNumberLocalized(total, { language })}
                  {unit ? <span className={STAT_UNIT}>{unit}</span> : null}
                </>
              ) : (
                "—"
              )}
            </dd>
          </div>
        }
      />

      {/* ===== Ro'yxat ===== */}
      {listStale ? (
        <div
          role="alert"
          className={cx("flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 text-sm", TONE_SOFT.warning)}
        >
          <TriangleAlert size={20} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1 font-semibold text-text [overflow-wrap:anywhere]">
            {t("incomingStaleWarning")}
          </span>
          <Button variant="secondary" size="sm" leftIcon={RefreshCw} loading={query.isFetching} onClick={() => void query.refetch()}>
            {t("retry")}
          </Button>
        </div>
      ) : null}

      {listReady && partialBags.length > 0 ? <PartialBagsAlert bags={partialBags} /> : null}

      <Card
        padding="none"
        title={t("incoming.listTitle")}
        actions={
          listReady && orders.length > 0 ? (
            <p className="m-0 text-[13px] text-text-muted">
              <Trans
                t={t}
                i18nKey={bagsCount > 0 ? "incoming.listSummaryBags" : "incoming.listSummary"}
                values={{
                  count: orders.length,
                  value: formatNumberLocalized(orders.length, { language }),
                  bags: formatNumberLocalized(bagsCount, { language }),
                  sum: formatMoneyLocalized(ordersSum),
                }}
                components={{ b: <strong className="font-semibold text-text" /> }}
              />
            </p>
          ) : null
        }
      >
        <QueryBoundary
          query={query}
          isEmpty={(data) => data.items.length === 0}
          // Boshqa manbaga o'tilsa (`:marketId` almashdi) oldingi manbaning ro'yxati ko'rsatilmaydi — skelet.
          keepPreviousData={false}
          loading={
            <SkeletonTable
              framed={false}
              rows={6}
              columns={[t("incoming.colOrder"), t("incoming.colBag"), t("incoming.colCustomer"), t("incoming.colDistrict"), t("incoming.colAmount")]}
            />
          }
          empty={<EmptyState icon={Inbox} title={t("incomingEmpty")} description={t("incoming.emptyScanHint")} />}
          error={(error, retry) => (
            <ErrorState
              error={error}
              title={t("incomingLoadError")}
              description={listErrorReason}
              onRetry={retry}
              retrying={query.isFetching}
            />
          )}
        >
          {(_data, { isRefetching }) => <IncomingTable orders={orders} bags={bags} busy={isRefetching} />}
        </QueryBoundary>
      </Card>
    </div>
  );
};

/** Manba almashsa — sessiya va xabar yangidan (`key={marketId}`). */
const IncomingOrdersRoute = () => {
  const { marketId } = useParams<{ marketId: string }>();
  return <IncomingOrdersPage key={marketId} />;
};

export default memo(IncomingOrdersRoute);
