import { Fragment } from "react";
import { ChevronDown } from "lucide-react";
import { cx } from "../../../shared/lib/cx";
import { formatPhone, toTelHref } from "../../../shared/lib/formatPhone";
import { Pressable } from "../../../shared/ui/primitives";
import type { AuditRefView } from "../model/trackingAudit";

type TrackingAuditRefChipProps = {
  view: AuditRefView;
  expanded: boolean;
  onToggle: () => void;
  /** Kartaning `id` si (`aria-controls`). */
  controlsId: string;
  /** Eski qiymat — ustidan chizilgan, xira. */
  struck?: boolean;
};

/**
 * OCHILADIGAN ID (ega 2026-12-08): o'zgarishdagi «#55» o'rniga nom («Mars Market ▾»). Ustiga olib borilganda —
 * qisqa maslahat (`title`), bosilganda — pastda to'liq karta. Ochadigan qatori yo'q karta — oddiy matn.
 */
export const TrackingAuditRefChip = ({ view, expanded, onToggle, controlsId, struck = false }: TrackingAuditRefChipProps) => {
  if (!view.rows.length) {
    return (
      <span title={view.hint} className={struck ? "text-text-muted line-through" : "font-semibold text-text"}>
        {view.title}
      </span>
    );
  }
  return (
    <Pressable
      data-tracking-audit-ref-toggle={view.kind}
      aria-expanded={expanded}
      aria-controls={controlsId}
      title={view.hint}
      onClick={onToggle}
      className={cx(
        "inline-flex max-w-full items-center gap-0.5 rounded-md text-left underline-offset-2 hover:text-action-hover",
        struck ? "text-text-muted line-through" : "font-semibold text-text underline decoration-dotted",
      )}
    >
      <span className="min-w-0 wrap-break-word">{view.title}</span>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className={cx("shrink-0 transition-transform motion-reduce:transition-none", expanded && "rotate-180")}
      />
    </Pressable>
  );
};

/** Id'ning to'liq kartasi: tur, nom va qatorlar (telefon — qo'ng'iroq havolasi). */
export const TrackingAuditRefCard = ({ view, id }: { view: AuditRefView; id: string }) => (
  <div id={id} data-tracking-audit-ref={view.kind} className="mt-1 flex flex-col gap-1 rounded-lg bg-sunken px-3 py-2">
    <p className="m-0 flex flex-wrap items-baseline gap-x-1.5">
      <span className="text-xs text-text-muted">{view.kindLabel}</span>
      <span className="font-semibold text-text wrap-break-word">{view.title}</span>
    </p>
    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
      {view.rows.map((row) => (
        <Fragment key={row.key}>
          <dt className="text-text-muted">{row.label}</dt>
          <dd className="m-0 text-text wrap-break-word">
            {row.phone ? (
              <a href={toTelHref(row.value)} className="text-text hover:text-action-hover">
                {formatPhone(row.value)}
              </a>
            ) : (
              row.value
            )}
          </dd>
        </Fragment>
      ))}
    </dl>
  </div>
);
