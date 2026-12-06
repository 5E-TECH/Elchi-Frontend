// dizayn-v2: superadmin-integrations-sites, superadmin-integrations-site-new, superadmin-integrations-site-detail
import { createElement, type ReactNode } from "react";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cx } from "../../../shared/lib/cx";
import { StatusBadge } from "../../../shared/ui/primitives";
import type { SiteEvent } from "./siteConfig";
import { EVENT_TONE } from "./siteStatus";

/**
 * «Saytlar» ekranlarining kichik bo'laklari (maket `*-integrations-site*`): karta sarlavhasi ikonka bilan
 * (`.el-card-head` + `.el-stat-icon` 32), kod bloki (`.el-code` — namuna so'rov), satr ichidagi kod, hodisa belgisi.
 */

/** Karta sarlavhasi: neytral ikonka (32 px, `sunken`) + matn. `Card title` ichida — `h2` ga o'raladi. */
export const CardHeading = ({ icon, children }: { icon: LucideIcon; children: ReactNode }) => (
  <span className="flex min-w-0 items-center gap-2.5">
    <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[10px] bg-sunken text-text-muted">
      {createElement(icon, { size: 18 })}
    </span>
    <span className="min-w-0">{children}</span>
  </span>
);

/** Namuna so'rov / javob — monoshrift, `sunken` fon, qator o'raladi (telefonda gorizontal skroll yo'q). */
export const CodeBlock = ({
  children,
  className,
  "aria-label": ariaLabel,
  live,
}: {
  children: ReactNode;
  className?: string;
  "aria-label"?: string;
  /** Qiymat o'zgarishi o'qilsin (forma maydonlari bilan yangilanadigan namuna). */
  live?: boolean;
}) => (
  <pre
    aria-label={ariaLabel}
    aria-live={live ? "polite" : undefined}
    className={cx(
      "m-0 min-w-0 whitespace-pre-wrap break-all rounded-[10px] bg-sunken px-3.5 py-3 font-mono text-[13px] leading-5 text-text",
      className,
    )}
  >
    {children}
  </pre>
);

/** Satr ichidagi kod: `completed`, `/qrorder/find`. */
export const Mono = ({ children, className }: { children: ReactNode; className?: string }) => (
  <code className={cx("rounded-md bg-sunken px-1.5 py-px font-mono text-[13px] text-text [overflow-wrap:anywhere]", className)}>
    {children}
  </code>
);

/** Saytga yuboriladigan hodisa: «Sotildi» · «Bekor qilindi» · «Qaytarildi» · «Kutilmoqda». */
export const EventBadge = ({ event }: { event: SiteEvent }) => {
  const { t } = useTranslation("integrations");
  return <StatusBadge tone={EVENT_TONE[event]} label={t(`sites.events.${event}`)} />;
};

/** Ko'k o'q (oqim chizig'i, «Status moslash» qatori). */
export const FlowArrow = () => (
  <ArrowRight size={16} aria-hidden="true" className="inline-block flex-none text-action-fg" />
);
