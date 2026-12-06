// dizayn-v2: superadmin-integrations-hub, superadmin-integrations-carriers, superadmin-integrations-deliver
import { Fragment, type ReactNode } from "react";
import { ArrowLeftRight, ArrowRight } from "lucide-react";
import { cx } from "../../../shared/lib/cx";

/**
 * «Qanday ishlaydi» oqimi va kim-kimga ulanishi sxemasi (maket `*-integrations-hub`, `*-carriers`, `*-deliver`):
 * `sunken` blok, qadamlar orasida ko'k o'q; sxemada Elchi — brend chipi, tashqi tizim — neytral chip.
 */

/** O'q — keyingi qadam bilan bir bo'lak (tor ekranda qator oxirida «osilib» qolmaydi). */
export const FlowBox = ({ title, steps, className }: { title?: ReactNode; steps: readonly ReactNode[]; className?: string }) => (
  <p
    className={cx(
      "flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl bg-sunken px-4 py-3 text-[13px] leading-[18px] text-text-muted",
      className,
    )}
  >
    {title ? <b className="font-semibold text-text">{title}</b> : null}
    {steps.map((step, index) => (
      <span key={index} className="inline-flex items-center gap-2.5">
        {index > 0 ? <ArrowRight size={16} aria-hidden="true" className="flex-none text-action-fg" /> : null}
        {step}
      </span>
    ))}
  </p>
);

/** Sxemadagi tomon: `ours` — Elchi (brend), aks holda tashqi tizim. */
export const EntityChip = ({ children, ours = false }: { children: ReactNode; ours?: boolean }) => (
  <span
    className={cx(
      "inline-flex h-[26px] items-center rounded-lg px-2.5 text-xs font-bold",
      ours ? "bg-brand text-surface" : "border border-border-strong bg-surface text-text",
    )}
  >
    {children}
  </span>
);

/** «Yetkazuvchi → Elchi» yoki ikki tomonlama «Marketplace ⇄ Elchi». `label` — ekran o'quvchi uchun butun gap. */
export const EntityFlow = ({
  from,
  to,
  both = false,
  label,
}: {
  from: { text: ReactNode; ours?: boolean };
  to: { text: ReactNode; ours?: boolean };
  both?: boolean;
  label: string;
}) => {
  const Arrow = both ? ArrowLeftRight : ArrowRight;
  return (
    <span role="img" aria-label={label} className="inline-flex flex-wrap items-center gap-2">
      {[from, to].map((side, index) => (
        <Fragment key={index}>
          {index > 0 ? <Arrow size={16} aria-hidden="true" className="flex-none text-action-fg" /> : null}
          <EntityChip ours={side.ours}>{side.text}</EntityChip>
        </Fragment>
      ))}
    </span>
  );
};
