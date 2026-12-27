// dizayn-v2: (maket yo'q) courier-courier-bulk-scanner-camera, courier-scan-active
import { useId, type ReactNode } from "react";
import { Check, CircleCheck, CircleX, History, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cx } from "../../../shared/lib/cx";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import {
  SCAN_TARGET_SEGMENT_MAX_MODES,
  type ScanTargetListItem,
  type ScanTargetTone,
} from "../../../shared/lib/scanner";
import { Button, Card, EmptyState, SegmentedControl, Select } from "../../../shared/ui/primitives";
import type { UniversalScanMode } from "../model/scanModes";

/**
 * Universal skaner yon paneli (planshet / desktop) — 3-bosqich rejimlari. Maket yo'q — eng yaqini
 * `courier-courier-bulk-scanner-camera` (kamera ichidagi «Bekor / Ertaga» segmenti) va `courier-scan-active`
 * («Oxirgi skanerlar» qatorlari). Telefonda xuddi shu segment kamera ichida (`ScanTarget.modes`).
 */

export type ScanModeOption = { value: UniversalScanMode; label: string };

/**
 * «Skaner rejimi»: rejim tanlovi, rejim izohi va rejimning amali (masalan «Marketni tanlang»). Rejimlar
 * `SCAN_TARGET_SEGMENT_MAX_MODES` tagacha — segment; ko'p bo'lsa (superadmin, admin, HQ registratori — 5–6 rejim,
 * Trello vNcGDnNh) — ochiladigan ro'yxat (`Select`): segmentga sig'maydi. Telefon kamerasida — «Rejim: … ▾» varag'i.
 */
export const ScanModeCard = ({
  options,
  mode,
  onModeChange,
  text,
  action,
}: {
  options: readonly ScanModeOption[];
  mode: UniversalScanMode;
  onModeChange: (mode: UniversalScanMode) => void;
  text: string;
  action?: ReactNode;
}) => {
  const { t } = useTranslation("scan");
  const titleId = useId();
  return (
    <Card padding="lg" aria-labelledby={titleId} bodyClassName="flex flex-col gap-3">
      <h2 id={titleId} className="text-base font-bold text-text">
        {t("scanner.modes.label")}
      </h2>
      {options.length > SCAN_TARGET_SEGMENT_MAX_MODES ? (
        <Select
          aria-label={t("scanner.modes.label")}
          options={options}
          value={mode}
          onChange={(value) => {
            const next = options.find((option) => option.value === value);
            if (next && next.value !== mode) onModeChange(next.value);
          }}
          className="w-full"
        />
      ) : (
        <SegmentedControl
          ariaLabel={t("scanner.modes.label")}
          options={options}
          value={mode}
          onValueChange={onModeChange}
          fullWidth
        />
      )}
      <p className="text-[13px] text-text-muted">{text}</p>
      {action}
    </Card>
  );
};

const ROW_TONE: Record<ScanTargetTone, { icon: LucideIcon; className: string }> = {
  success: { icon: CircleCheck, className: "text-success-fg" },
  warning: { icon: TriangleAlert, className: "text-warning-fg" },
  danger: { icon: CircleX, className: "text-danger-fg" },
  neutral: { icon: Info, className: "text-text-muted" },
};

/**
 * Kuryer skan sessiyasi (yon panel): hisoblagich, natija qatorlari (yangisi birinchi) va ixtiyoriy pastki amal.
 * «O'zimga olish» (`ScanTakeCard` — «Tugatish» bilan) va «Qabul qilish» (2026-11-07, amalsiz — har skan darhol
 * qabul qilinadi) bir xil ko'rinishda.
 */
export const ScanSessionCard = ({
  list,
  count,
  title,
  meter,
  emptyText,
  footer,
}: {
  list: readonly ScanTargetListItem[];
  count: number;
  title: string;
  /** Son yonidagi matn: «ta biriktirildi» / «ta qabul qilindi». */
  meter: string;
  emptyText: string;
  footer?: ReactNode;
}) => {
  const { t, i18n } = useTranslation("scan");
  const language = i18n.resolvedLanguage ?? i18n.language;
  return (
    <Card
      padding="none"
      title={title}
      actions={
        <span className="text-[13px] text-text-muted">
          <span className="text-base font-bold text-text">{formatNumberLocalized(count, { language })}</span> {meter}
        </span>
      }
      className="overflow-hidden"
      footer={footer}
    >
      {list.length === 0 ? (
        <EmptyState icon={History} title={t("scanner.recentEmptyTitle")} description={emptyText} />
      ) : (
        <ul className="max-h-[360px] divide-y divide-border overflow-y-auto border-t border-border">
          {list.map((item) => {
            const tone = ROW_TONE[item.tone ?? "neutral"];
            const Icon = item.icon ?? tone.icon;
            return (
              <li key={item.key} className="flex min-h-14 min-w-0 items-center gap-3 px-5 py-2.5">
                <Icon aria-hidden="true" size={18} strokeWidth={2} className={cx("shrink-0", tone.className)} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold text-text">{item.title}</span>
                  {item.subtitle ? (
                    <span className={cx("truncate text-[13px]", item.tone === "neutral" ? "text-text-muted" : tone.className)}>
                      {item.subtitle}
                    </span>
                  ) : null}
                </span>
                {item.action ? (
                  <Button
                    size="md"
                    compact
                    loading={item.action.busy}
                    disabled={item.action.busy}
                    onClick={item.action.onClick}
                    className="shrink-0"
                  >
                    {item.action.label}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

/** Kuryer «O'zimga olish»: hisoblagich, natija qatorlari (yangisi birinchi) va «Tugatish». */
export const ScanTakeCard = ({
  list,
  assigned,
  finishing,
  onFinish,
}: {
  list: readonly ScanTargetListItem[];
  assigned: number;
  finishing: boolean;
  onFinish: () => void;
}) => {
  const { t } = useTranslation("scan");
  return (
    <ScanSessionCard
      list={list}
      count={assigned}
      title={t("scanner.take.listTitle")}
      meter={t("scanner.take.meter")}
      emptyText={t("scanner.take.emptyText")}
      footer={
        <Button fullWidth leftIcon={Check} loading={finishing} onClick={onFinish}>
          {t("scanner.take.finish")}
        </Button>
      }
    />
  );
};
