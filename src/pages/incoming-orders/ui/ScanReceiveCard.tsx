// dizayn-v2: superadmin-neworders-incoming-scan, admin-neworders-incoming-scan, manager-new-orders-incoming-scan, registrator-new-orders-incoming-scan
import { memo, useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { CircleCheck, CircleX, Clock, TriangleAlert } from "lucide-react";
import { canReceiveExternalOrders } from "../../../app/lib/access";
import { useOrderIntake } from "../../../entities/order-intake";
import { cx } from "../../../shared/lib/cx";
import { formatNumberLocalized } from "../../../shared/lib/formatMoney";
import { formatTimeLocalized } from "../../../shared/lib/formatDateTime";
import { useScanTarget, type ScanTargetListItem } from "../../../shared/lib/scanner/scanTargets";
import { useKeyboardScanner } from "../../../shared/lib/useKeyboardScanner";
import { useScannerListening } from "../../../shared/lib/useScannerListening";
import { Badge, Card, TONE_FG, TONE_SOFT } from "../../../shared/ui/primitives";
import { useScanReceive, type DescribeScan, type ScanReceiveEntry } from "../useScanReceive";
import ScanInput from "./ScanInput";
import { ScanMessage } from "./ScanMessage";

/** Bundan qisqa qiymat fokussiz yo'lda skan emas, odam bosgan tugma (`useOrderQrScanner` dagi chegara). */
const KEYBOARD_SCAN_MIN_LENGTH = 6;

/** `.el-overline` · `.el-stat-value` (CODE-MAP 0.2, 2.4). */
const OVERLINE = "text-xs font-semibold uppercase tracking-[.05em] text-text-muted";
const STAT_VALUE = "m-0 whitespace-nowrap text-[28px] leading-9 font-bold tracking-[-.01em] text-text";

const TONE_OF = { success: "success", warn: "warning", error: "danger" } as const;
const ICON = { success: CircleCheck, warn: TriangleAlert, error: CircleX } as const;

type Props = {
  /** Kamera maqsadi kaliti (`incoming:<scope>`): «all» — manbalar sahifasi, aks holda manba (market) id'si. */
  scope: string;
  /** Kamera sarlavhasi ostidagi kontekst («BeePost · 3 ta kutilmoqda»). */
  cameraContext?: string;
  /** Ro'yxatdagi posilka nomi (manba sahifasi) — server `received_orders` bermasa. */
  describe?: DescribeScan;
  /** Ro'yxatdagi asl token (registr / kirill tartibi farqi) — `useScanReceive` `resolve`. */
  resolve?: (token: string, raw: string) => string | null;
  /** Har javobdan keyin — sahifa ro'yxatini yangilaydi. */
  onSettled?: () => void;
  /** Qo'shimcha raqam(lar) «Qabul qilindi» yonida (manba sahifasida «Kutilmoqda»). */
  stats?: ReactNode;
  /** Sahifa ochilganda maydon fokusda bo'lsin. */
  autoFocus?: boolean;
  title?: string;
  description?: string;
  /**
   * Karta ramkasisiz (boshqa karta ichida, masalan manbalar sahifasida qobiq tablaridan keyin): ustki chiziq va
   * ichki bo'shliq bilan bo'lim.
   */
  bare?: boolean;
};

const SessionList = memo(({ entries }: { entries: readonly ScanReceiveEntry[] }) => {
  const { t } = useTranslation("common");
  if (!entries.length) return null;
  return (
    <section aria-label={t("incoming.scanSessionTitle")} className="flex flex-col gap-2">
      <h3 className={OVERLINE}>{t("incoming.scanSessionTitle")}</h3>
      <ul className="m-0 flex max-h-72 list-none flex-col gap-1 overflow-y-auto p-0" data-testid="incoming-scan-session">
        {entries.map((entry) => {
          const tone = TONE_OF[entry.tone];
          const Icon = ICON[entry.tone];
          return (
            <li key={entry.key} className="flex min-w-0 items-start gap-2 text-sm" data-tone={tone}>
              <Icon size={16} aria-hidden="true" className={cx("mt-0.5 shrink-0", TONE_FG[tone])} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="font-semibold text-text">{entry.title}</span>
                {entry.subtitle ? <span className="text-text-muted"> · {entry.subtitle}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
SessionList.displayName = "SessionList";

/**
 * «SKANERLAB QABUL QILISH» KARTASI (ega 2026-12-09: qabul faqat skan bilan, «btn bilan emas»).
 *
 * Qop QR'i yoki posilka QR'i skanerlanadi (USB skaner fokussiz ham, maydon, kamera) va DARHOL qabul qilinadi —
 * server o'sha zahoti pochtaga taqsimlaydi (`useScanReceive`). Ekranda oxirgi natija va shu sessiyada qabul
 * qilinganlar ro'yxati; «Qabul qilish» tugmasi, belgilash va «Olib tashlash» yo'q.
 *
 * Hamkor posilkasi skanerlanmaguncha ro'yxatlarda ko'rinmasligi mumkin (backend), shuning uchun skan ro'yxatga
 * bog'lanmaydi: kodni server o'zi topadi.
 *
 * «KUN TARTIBI»: qabul vaqti tugagan bo'lsa ham skan yuboriladi — kunlik chegaraga bo'ysunmaydigan hamkor qopi
 * (ega P0-3) qabul qilinadi, qolganini server `409 ORDER_RECEIVE_CLOSED` bilan rad etadi va sababi ko'rsatiladi.
 */
const ScanReceiveCard = ({
  scope,
  cameraContext,
  describe,
  resolve,
  onSettled,
  stats,
  autoFocus = true,
  title,
  description,
  bare = false,
}: Props) => {
  const { t, i18n } = useTranslation("common");
  const { t: tNewOrders } = useTranslation("newOrders");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const allowed = useSelector(canReceiveExternalOrders);
  const inputRef = useRef<HTMLInputElement>(null);
  const listening = useScannerListening(inputRef);
  const intake = useOrderIntake({ enabled: allowed });
  const refetchIntake = intake.query.refetch;

  const scan = useScanReceive({
    enabled: allowed,
    describe,
    resolve,
    onSettled,
    onReceiveClosed: () => void refetchIntake(),
  });

  useEffect(() => {
    if (allowed && autoFocus) inputRef.current?.focus();
  }, [allowed, autoFocus]);

  useKeyboardScanner({
    enabled: allowed && listening,
    onScan: (value) => {
      if (value.length < KEYBOARD_SCAN_MIN_LENGTH && !value.includes("/scan/")) return false;
      scan.handleScan(value, "keyboard");
      return true;
    },
  });

  const cameraList: ScanTargetListItem[] = scan.entries.map((entry) => ({
    key: entry.key,
    title: entry.title,
    subtitle: entry.subtitle,
    tone: TONE_OF[entry.tone],
  }));

  useScanTarget(
    allowed
      ? {
          id: `incoming:${scope}`,
          title: t("incoming.cameraTitle"),
          context: cameraContext,
          note: { title: t("incoming.scanReceiveNoteTitle"), text: t("incoming.scanReceiveHint") },
          stats: [{ key: "received", label: t("incoming.scanSessionCount"), value: scan.receivedCount, tone: "success" }],
          list: cameraList,
          listTitle: t("incoming.scanSessionTitle"),
          onScan: (raw, source) => scan.handleScan(raw, source),
          finish: { label: t("ui:camera.action.finish"), onFinish: () => undefined },
        }
      : null,
  );

  if (!allowed) return null;

  const receiveClosed = intake.receiveClosed;

  const content = (
    <>
      {receiveClosed ? (
        <div
          role="status"
          data-testid="incoming-receive-closed"
          className={cx("flex items-start gap-3 rounded-xl px-4 py-3 text-sm", TONE_SOFT.warning)}
        >
          <Clock size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 text-text [overflow-wrap:anywhere]">
            <div className="font-bold">
              {tNewOrders("marketOrders.receiveClosedTitle", { time: intake.receiveCutoffTime ?? "" })}
            </div>
            {t("incoming.receiveClosedScanNote")}
            {intake.receiveReopensAt
              ? ` ${tNewOrders("marketOrders.receiveClosedReopens", { time: formatTimeLocalized(intake.receiveReopensAt) })}`
              : null}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
          <ScanInput
            inputRef={inputRef}
            onScan={scan.handleScan}
            placeholder={t("incomingScanPlaceholder")}
            label={t("incoming.scanInputLabel")}
          />
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {listening ? (
              <Badge tone="success" dot role="status" className="max-md:hidden">
                {t("incoming.scannerReady")}
              </Badge>
            ) : null}
            {scan.busy ? (
              <Badge tone="neutral" dot role="status">
                {t("incomingReceiving")}
              </Badge>
            ) : null}
            <span className="text-xs text-text-muted">{t("incoming.scanReceiveHint")}</span>
          </div>
        </div>

        <dl className="m-0 flex items-end gap-8">
          <div className="flex flex-col gap-0.5">
            <dt className={OVERLINE}>{t("incoming.scanSessionCount")}</dt>
            <dd className={STAT_VALUE} data-testid="incoming-received-count">
              <span className="text-success-fg">{formatNumberLocalized(scan.receivedCount, { language })}</span>
            </dd>
          </div>
          {stats}
        </dl>
      </div>

      {scan.message ? <ScanMessage message={scan.message} /> : null}
      <SessionList entries={scan.entries} />
    </>
  );

  if (bare) {
    return (
      <section aria-label={t("incoming.scanCardLabel")} className="flex flex-col gap-4 border-t border-border px-5 py-4">
        {title ? <h2 className="m-0 text-base font-bold text-text">{title}</h2> : null}
        {description ? <p className="m-0 -mt-2 text-[13px] text-text-muted">{description}</p> : null}
        {content}
      </section>
    );
  }

  return (
    <Card
      aria-label={t("incoming.scanCardLabel")}
      title={title}
      description={description}
      bodyClassName="flex flex-col gap-4"
    >
      {content}
    </Card>
  );
};

export default memo(ScanReceiveCard);
