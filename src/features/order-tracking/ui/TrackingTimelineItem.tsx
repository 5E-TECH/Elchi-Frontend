// dizayn-v2: superadmin-orders-detail, manager-orders-detail, courier-orders-detail
import { Fragment, useId, useState } from "react";
import { ChevronRight, MessageSquare, MonitorSmartphone } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TrackingEvent } from "../../../entities/order";
import type { User } from "../../../entities/user/model/types";
import { formatPhone, toTelHref } from "../../../shared/lib/formatPhone";
import { cx } from "../../../shared/lib/cx";
import { Badge, Button } from "../../../shared/ui/primitives";
import { formatTrackingDateTime } from "../lib/formatTrackingDate";
import {
  describeTrackingEvent,
  normalizeKey,
  type TrackingContext,
  type TrackingDetail,
} from "../model/describeTrackingEvent";
import { auditChangeViews, auditClientView } from "../model/trackingAudit";
import { useTrackingStatusLabel } from "../model/useTrackingStatusLabel";
import { TrackingAuditRefCard, TrackingAuditRefChip } from "./TrackingAuditRef";
import { TrackingStatusBadge } from "./TrackingStatusBadge";

type TrackingTimelineItemProps = {
  event: TrackingEvent;
  /** Ro'yxatdagi oxirgi (eng eski) yozuv — pastga chiziq chizilmaydi. */
  isLast?: boolean;
  currentUser?: User | null;
  context?: TrackingContext;
};

/** «Kuryer: Ali · Filial: Chilonzor» qatori; telefon — `tel:` havola. */
const DetailsLine = ({ details }: { details: TrackingDetail[] }) => (
  <p className="m-0 text-[13px] text-text-muted wrap-break-word">
    {details.map((detail, index) => {
      const href = detail.kind === "phone" ? toTelHref(detail.value) : undefined;
      const value = detail.kind === "phone" ? formatPhone(detail.value) : detail.value;
      return (
        <Fragment key={`${detail.label}-${detail.value}`}>
          {index > 0 ? <span aria-hidden="true"> · </span> : null}
          <span className="whitespace-nowrap">
            {detail.label}:{" "}
            {href ? (
              <a href={href} className="text-text hover:text-action-hover">
                {value}
              </a>
            ) : (
              <span className="text-text">{value}</span>
            )}
          </span>
        </Fragment>
      );
    })}
  </p>
);

/**
 * TARIX YOZUVI — dizayn v2 (`*-orders-detail` «Buyurtma tarixi» `<li>`):
 * chapda 32px doira ikonka va pastga chiziq; o'ngda jumla («Ro'yxatchi **Bobur Xolmatov** buyurtmani
 * HQ'da qabul qildi»), bog'liq ma'lumotlar qatori, holat o'tishi («Yangi › [Qabul qilindi]») va vaqt,
 * izoh bo'lsa — «Izoh: …» bloki. Holat o'zgarmagan yozuvda o'tish o'rnida amal nomi («Qaytarish so'raldi»).
 */
export const TrackingTimelineItem = ({ event, isLast = false, currentUser, context }: TrackingTimelineItemProps) => {
  const { t, i18n } = useTranslation("orders");
  const statusLabel = useTrackingStatusLabel();
  const view = describeTrackingEvent(event, t, currentUser, context);
  const Icon = view.icon;
  const showRole = Boolean(view.roleLabel) && normalizeKey(view.roleLabel) !== normalizeKey(view.actor);
  const oldKey = normalizeKey(view.oldStatus);
  const newKey = normalizeKey(view.newStatus);
  const language = i18n.resolvedLanguage ?? i18n.language;
  // Ega 2026-12-07 (BeePost kabi): jurnaldan — eski → yangi qiymatlar (narx, tuman…) va admin uchun IP/qurilma.
  const changes = auditChangeViews(event.audit?.changes, {
    t,
    language,
    statusLabel,
    // Ombor e2e G bloki: «Ombor: #1» o'rniga buyurtmadagi ombor nomi.
    idName: (field, id) => (field === "warehouse_id" ? (context?.warehouseNamesById?.[id] ?? null) : null),
  });
  const client = auditClientView(event.audit);
  // Ega 2026-12-08: o'zgarishdagi id (market, mijoz, pochta…) bosilsa — pastda karta; bir vaqtda bittasi ochiq.
  const refBaseId = useId();
  const [openRef, setOpenRef] = useState<string | null>(null);
  // Ega 2026-12-16 (UX tahlili, 1-bosqich): telefon, qurilma va IP — «Batafsil» ostida; asosiy jumla, holat va vaqt
  // qisqa qoladi (uzun tarixda har yozuv 2–3 qator kam). Boshqa bog'liq ma'lumotlar (kuryer, filial…) ochiq.
  const mainDetails = view.details.filter((detail) => detail.kind !== "phone");
  const phoneDetails = view.details.filter((detail) => detail.kind === "phone");
  const hasMore = phoneDetails.length > 0 || client !== null;
  const [showMore, setShowMore] = useState(false);
  const moreId = `${refBaseId}-more`;
  const toggleRef = (key: string) => setOpenRef((current) => (current === key ? null : key));

  const statusRow = (() => {
    if (view.newStatus && oldKey && oldKey !== newKey) {
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13px] text-text-muted">{statusLabel(view.oldStatus)}</span>
          <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-text-subtle" />
          <span className="sr-only">→</span>
          <TrackingStatusBadge status={view.newStatus} warehouseReturn={view.warehouseReturn} />
        </div>
      );
    }
    if (view.newStatus && !oldKey) {
      return <TrackingStatusBadge status={view.newStatus} warehouseReturn={view.warehouseReturn} />;
    }
    return (
      <Badge variant="outline" tone="neutral">
        {view.actionName}
      </Badge>
    );
  })();

  return (
    <li data-testid="tracking-event" className="flex gap-3">
      <div className="flex w-8 flex-none flex-col items-center">
        <span
          role="img"
          aria-label={view.actionName}
          className="inline-flex size-8 items-center justify-center rounded-full bg-sunken text-text-muted"
        >
          <Icon size={16} aria-hidden="true" />
        </span>
        {!isLast ? <span aria-hidden="true" className="my-1 w-0.5 flex-1 rounded-full bg-border" /> : null}
      </div>

      <div className={cx("flex min-w-0 flex-1 flex-col gap-2 pt-[5px]", !isLast && "pb-5")}>
        <p className="m-0 text-sm text-text wrap-break-word">
          {view.sentence.before}
          {showRole ? `${view.roleLabel} ` : null}
          <span className="font-semibold">{view.actor}</span>
          {view.sentence.after}
        </p>

        {mainDetails.length > 0 ? <DetailsLine details={mainDetails} /> : null}

        {changes.length > 0 ? (
          <dl
            data-tracking-audit-changes=""
            aria-label={t("tracking.audit.changesTitle")}
            className="m-0 flex flex-col gap-1 rounded-[10px] border border-border px-3 py-2 text-[13px]"
          >
            {changes.map((change) => {
              const oldKey = `${change.field}:old`;
              const newKey = `${change.field}:new`;
              const cardId = `${refBaseId}-${change.field}`;
              const openView = openRef === oldKey ? change.oldRef : openRef === newKey ? change.newRef : null;
              return (
                <div key={change.field} data-tracking-audit-field={change.field} className="flex flex-wrap gap-x-1.5">
                  <dt className="text-text-muted">{change.label}:</dt>
                  <dd className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-1.5 wrap-break-word">
                    {change.oldText !== null ? (
                      <>
                        <del className="text-text-muted">
                          {change.oldRef ? (
                            <TrackingAuditRefChip
                              view={change.oldRef}
                              struck
                              expanded={openRef === oldKey}
                              onToggle={() => toggleRef(oldKey)}
                              controlsId={cardId}
                            />
                          ) : (
                            change.oldText
                          )}
                        </del>
                        <span aria-hidden="true" className="text-text-subtle">
                          →
                        </span>
                        <span className="sr-only">{t("tracking.audit.changedTo")}</span>
                      </>
                    ) : null}
                    {change.newRef ? (
                      <TrackingAuditRefChip
                        view={change.newRef}
                        expanded={openRef === newKey}
                        onToggle={() => toggleRef(newKey)}
                        controlsId={cardId}
                      />
                    ) : (
                      <span className="font-semibold text-text">{change.newText}</span>
                    )}
                  </dd>
                  {openView ? (
                    <dd className="m-0 basis-full">
                      <TrackingAuditRefCard view={openView} id={cardId} />
                    </dd>
                  ) : null}
                </div>
              );
            })}
          </dl>
        ) : null}

        {hasMore && showMore ? (
          <div id={moreId} data-tracking-more="" className="flex flex-col gap-1">
            {phoneDetails.length > 0 ? <DetailsLine details={phoneDetails} /> : null}
            {client ? (
              <p
                data-tracking-audit-client=""
                title={client.title}
                className="m-0 flex min-w-0 items-center gap-1.5 text-xs text-text-muted"
              >
                <MonitorSmartphone size={14} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 wrap-break-word">
                  {[client.device, client.ip ? t("tracking.audit.ip", { ip: client.ip }) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {statusRow}
          <span className="flex items-center gap-x-3">
            {hasMore ? (
              <Button
                variant="link"
                size="sm"
                aria-expanded={showMore}
                aria-controls={showMore ? moreId : undefined}
                onClick={() => setShowMore((value) => !value)}
              >
                {showMore ? t("tracking.lessDetails") : t("tracking.moreDetails")}
              </Button>
            ) : null}
            <time dateTime={event.created_at} className="whitespace-nowrap text-[13px] text-text-muted">
              {formatTrackingDateTime(event.created_at, { language })}
            </time>
          </span>
        </div>

        {view.note ? (
          <p className="m-0 flex items-start gap-2 rounded-[10px] bg-sunken px-3 py-2 text-[13px] text-text">
            <MessageSquare size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-text-muted" />
            <span className="min-w-0 wrap-break-word">
              <span className="text-text-muted">{t("tracking.noteLabel")}</span> {view.note}
            </span>
          </p>
        ) : null}
      </div>
    </li>
  );
};

export default TrackingTimelineItem;
