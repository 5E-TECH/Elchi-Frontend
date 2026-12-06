// dizayn-v2: superadmin-integrations-hub, admin-integrations-hub
import { useMemo, type ReactNode } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronRight, Globe, Plus, SquareKanban, Store, Truck, Users, type LucideIcon } from "lucide-react";
import { canManageCarrierAccounts } from "../../../app/lib/access";
import { CATEGORY_LABEL } from "../../../entities/integrations";
import {
  carrierActivityQuery,
  useCarrierAccounts,
  type CarrierActivity,
} from "../../../entities/integrations/carriers";
import {
  connectionHealth,
  metricsByUid,
  useIntegrationMetrics,
  type ConnectionMetrics,
} from "../../../entities/integrations/metrics";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { Badge, Card, Skeleton, StatusBadge, buttonClasses } from "../../../shared/ui/primitives";
import { HEALTH_KEY, HEALTH_TONE, ROLE_ONE_KEY, connectionPath, scopePath, type Scope } from "../connectionMeta";
import { carrierAccountPath } from "../carrier/carrierLinks";
import { SITE_NEW_PATH, sitePath } from "../sites/siteLinks";
import { EntityFlow, InlineAlert } from "../ui";
import { isConfigured, type Connection } from "../useConnections";
import { hubAttention, hubStats, otherConnections, type AttentionItem, type HubStats } from "./hubModel";

/**
 * «UMUMIY» — Integratsiyalar bo'limining kirish tabi (maket `*-integrations-hub`, ega 2026-12-03). Bitta savolga
 * javob: «Hammasi joyidami, qayerda muammo bor?».
 *
 *   «Diqqat talab qiladi · N» — muammo turgan ulanishlar, «Ko'rish» to'g'ridan-to'g'ri muammo joyini ochadi
 *   5 ta tur kartasi — sxema, izoh, son va muammo, «+ … ulash» (karta bosilsa — shu turning tabi)
 *   «Boshqa ulanishlar» — hech bir tabga tushmaydigan eski yozuvlar (to'lov, ko'zgu …): ma'lumot o'chmaydi, sahifasi
 *   ochiladi (maketda yo'q — ega topshirig'i: «eski yozuvlarga yo'l qolsin»).
 */

export const HUB_ADD_PATH: Record<Exclude<Scope, "hub">, string> = {
  site: SITE_NEW_PATH,
  carrier: `${scopePath("carrier")}&new=1`,
  delivery: `${scopePath("delivery")}&new=1`,
  marketplace: `${scopePath("marketplace")}&new=1`,
  crm: `${scopePath("crm")}&new=1`,
};

type TypeCard = {
  scope: Exclude<Scope, "hub">;
  icon: LucideIcon;
  flow: { from: string; to: string; both?: boolean; theirsFirst?: boolean };
};

const TYPE_CARDS: readonly TypeCard[] = [
  { scope: "site", icon: Globe, flow: { from: "elchi", to: "site" } },
  { scope: "carrier", icon: Truck, flow: { from: "carrier", to: "elchi", both: true } },
  { scope: "delivery", icon: Users, flow: { from: "partner", to: "elchi" } },
  { scope: "marketplace", icon: Store, flow: { from: "marketplace", to: "elchi", both: true } },
  { scope: "crm", icon: SquareKanban, flow: { from: "crm", to: "elchi", both: true } },
];

export const IntegrationsHub = ({
  tabs,
  connections,
  connectionsLoading,
  connectionsError,
}: {
  tabs: ReactNode;
  connections: readonly Connection[];
  connectionsLoading: boolean;
  /** Ulanishlar ro'yxati to'liq olinmadi — sonlar va muammolar to'liq emas. */
  connectionsError?: ReactNode;
}) => {
  const { t, i18n } = useTranslation("integrations");
  const language = i18n.language;
  const num = (value: number) => formatNumberLocalized(value, { language });
  const canManageCarriers = useSelector(canManageCarrierAccounts);
  const metricsQuery = useIntegrationMetrics(undefined, { silentError: true });
  const carriersQuery = useCarrierAccounts({ enabled: canManageCarriers, silentError: true });
  const carriers = useMemo(() => carriersQuery.data ?? [], [carriersQuery.data]);
  const activityQueries = useQueries({
    queries: carriers.map((account) => ({ ...carrierActivityQuery(account.id), enabled: canManageCarriers })),
  });
  const activityKey = activityQueries.map((q) => q.dataUpdatedAt).join(",");
  const activity = useMemo(() => {
    const map = new Map<string, CarrierActivity>();
    carriers.forEach((account, index) => {
      const data = activityQueries[index]?.data;
      if (data) map.set(account.id, data);
    });
    return map;
    // `activityQueries` har chizishda yangi massiv — `dataUpdatedAt` lar o'zgargandagina qayta yig'iladi.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yuqoridagi izoh
  }, [carriers, activityKey]);

  const metrics = useMemo(() => metricsByUid(metricsQuery.data), [metricsQuery.data]);
  const input = useMemo(() => ({ connections, metrics, carriers, activity }), [connections, metrics, carriers, activity]);
  const attention = useMemo(() => hubAttention(input), [input]);
  const stats = useMemo(() => hubStats(input, attention), [input, attention]);
  const others = useMemo(() => otherConnections(connections), [connections]);
  const loading = connectionsLoading || metricsQuery.isPending;

  return (
    <>
      {/* Tablar va «Diqqat talab qiladi» — bitta karta; tur kartalari kanvasda (karta ichida karta yo'q). */}
      <Card padding="none" aria-label={t("scope.hub")}>
        {tabs}
      <section aria-labelledby="hub-attention" className="flex flex-col gap-2.5 px-5 py-4 max-md:px-4">
        {connectionsError}
        <h2 id="hub-attention" className="text-sm font-semibold text-text">
          {attention.length
            ? t("hub.attentionTitle", { value: num(attention.length) })
            : t("hub.attentionTitleNone")}
        </h2>
        {loading ? (
          <Skeleton shape="block" height={64} />
        ) : attention.length ? (
          <ul className="flex flex-col gap-2.5" aria-labelledby="hub-attention">
            {attention.map((item) => (
              <li key={item.key}>
                <AttentionRow item={item} />
              </li>
            ))}
          </ul>
        ) : (
          <InlineAlert tone="success">{t("hub.allGood")}</InlineAlert>
        )}
      </section>
      </Card>

      <ul aria-label={t("hub.typesAria")} className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-4">
        {TYPE_CARDS.filter((card) => card.scope !== "carrier" || canManageCarriers).map((card) => (
          <li key={card.scope} className="flex">
            <TypeCardView card={card} stats={stats} loading={loading || (card.scope === "carrier" && carriersQuery.isPending)} />
          </li>
        ))}
      </ul>

      {others.length ? <OtherConnections connections={others} metrics={metrics} /> : null}
    </>
  );
};

const AttentionRow = ({ item }: { item: AttentionItem }) => {
  const { t, i18n } = useTranslation("integrations");
  const num = (value: number) => formatNumberLocalized(value, { language: i18n.language });
  const view: { title: string; text: string; href: string } =
    item.kind === "site"
      ? {
          title: t("hub.attention.siteTitle", { name: item.name, value: num(item.failed) }),
          text: t("hub.attention.siteText"),
          href: sitePath(item.id, "sync", "failed"),
        }
      : item.kind === "carrier"
        ? {
            title: t("hub.attention.carrierTitle", { name: item.name }),
            text: t("hub.attention.carrierText", { value: num(item.scans) }),
            href: carrierAccountPath(item.id),
          }
        : {
            title: t("hub.attention.partnerTitle", { name: item.name, value: num(item.failed) }),
            text: t("hub.attention.partnerText"),
            href: connectionPath(item.uid, "log"),
          };
  return (
    <InlineAlert
      tone="danger"
      role="status"
      title={view.title}
      actionPlacement="below"
      action={
        <Link
          to={view.href}
          aria-label={t("hub.openAria", { name: item.name })}
          className={buttonClasses({ variant: "secondary", size: "sm", className: "max-md:min-h-11" })}
        >
          {t("hub.open")}
        </Link>
      }
    >
      {view.text}
    </InlineAlert>
  );
};

const TypeCardView = ({ card, stats, loading }: { card: TypeCard; stats: HubStats; loading: boolean }) => {
  const { t, i18n } = useTranslation("integrations");
  const num = (value: number) => formatNumberLocalized(value, { language: i18n.language });
  const stat = stats[card.scope];
  const Icon = card.icon;
  const title = t(`hub.type.${card.scope}.title`);
  // «Elchi» va «CRM» — nom, tarjima qilinmaydi.
  const entity = (key: string) => ({
    text: key === "elchi" ? "Elchi" : key === "crm" ? "CRM" : t(`hub.entity.${key}`),
    ours: key === "elchi",
  });
  const status: ReactNode = loading ? (
    <Skeleton className="h-4 w-36" />
  ) : stat.total === 0 ? (
    t("hub.statusNone")
  ) : (
    [
      t(`hub.type.${card.scope}.count`, { value: num(stat.total) }),
      stat.problems ? t("hub.statusProblems", { value: num(stat.problems) }) : t("hub.statusOk"),
    ].join(" · ")
  );
  return (
    <Card
      padding="none"
      className="relative flex w-full flex-col p-[18px] hover:border-border-strong"
      bodyClassName="flex flex-1 flex-col gap-3"
    >
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="inline-flex size-9 flex-none items-center justify-center rounded-[10px] bg-sunken text-text-muted">
          <Icon size={20} />
        </span>
        <h3 className="min-w-0 flex-1 text-[15px] font-semibold text-text">
          <Link
            to={scopePath(card.scope)}
            className="after:absolute after:inset-0 after:rounded-[14px] after:content-[''] hover:text-action-fg focus-visible:outline-none"
          >
            {title}
          </Link>
        </h3>
        <ChevronRight size={18} aria-hidden="true" className="flex-none text-action-fg" />
      </div>
      <EntityFlow
        from={entity(card.flow.from)}
        to={entity(card.flow.to)}
        both={card.flow.both}
        label={t(`hub.type.${card.scope}.flowAria`)}
      />
      <p className="text-[13px] leading-[18px] text-text-muted">{t(`hub.type.${card.scope}.text`)}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <span className="text-[13px] font-semibold text-text">{status}</span>
        <Link
          to={HUB_ADD_PATH[card.scope]}
          className={buttonClasses({ variant: "secondary", size: "sm", className: "relative z-[1] max-md:min-h-11" })}
        >
          <Plus size={16} aria-hidden="true" />
          {t(`hub.type.${card.scope}.add`)}
        </Link>
      </div>
    </Card>
  );
};

const OtherConnections = ({
  connections,
  metrics,
}: {
  connections: readonly Connection[];
  metrics: ReadonlyMap<string, ConnectionMetrics>;
}) => {
  const { t } = useTranslation("integrations");
  return (
    <Card padding="none" title={t("hub.othersTitle")} description={t("hub.othersText")} titleSize="sm">
      <ul aria-label={t("hub.othersTitle")} className="flex flex-col">
        {connections.map((c) => {
          const health = connectionHealth({ isActive: c.is_active, configured: isConfigured(c), metrics: metrics.get(c.uid) });
          return (
            <li key={c.uid} className="relative flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border px-5 py-3 max-md:px-4">
              <Link
                to={connectionPath(c.uid)}
                className="min-w-0 flex-1 text-sm font-semibold text-text after:absolute after:inset-0 after:content-[''] hover:text-action-fg hover:underline max-md:basis-full"
              >
                {c.name}
              </Link>
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge>{t(ROLE_ONE_KEY[c.role])}</Badge>
                <Badge>{t(CATEGORY_LABEL[c.category])}</Badge>
                <StatusBadge tone={HEALTH_TONE[health]} label={t(HEALTH_KEY[health])} />
              </span>
              <ChevronRight size={18} aria-hidden="true" className="flex-none text-text-subtle" />
            </li>
          );
        })}
      </ul>
    </Card>
  );
};
