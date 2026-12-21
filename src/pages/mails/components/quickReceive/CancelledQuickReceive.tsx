// dizayn-v2: maket yo'q — eng yaqini `superadmin-mails-refused` (karta ichidagi tana) va `courier-scan-active` (skan ro'yxati)
import { memo, useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { CircleCheck, CircleX, Info, Loader2, PackageCheck, RotateCcw, ScanLine } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useHqQuickReceiveCancelled, type HqQuickReceiveResult } from "../../../../entities/mails";
import { cx } from "../../../../shared/lib/cx";
import { readBackendRejection } from "../../../../shared/lib/backendReason";
import { getErrorKind, getErrorStatus } from "../../../../shared/lib/errorKind";
import { isForeignScanUrl } from "../../../../shared/lib/scanToken";
import {
  playScanFeedback,
  useScanTarget,
  type ScanSource,
  type ScanTargetListItem,
} from "../../../../shared/lib/scanner";
import { useScanNotFoundMemory } from "../../../../shared/lib/scanner/notFoundMemory";
import { useKeyboardScanner } from "../../../../shared/lib/useKeyboardScanner";
import { Button, EmptyState, TextInput, TONE_SOFT } from "../../../../shared/ui/primitives";
import {
  isQuickReceiveReason,
  parseManualCode,
  parseScannedCode,
  QUICK_RECEIVE_MAX_ENTRIES,
  QUICK_RECEIVE_RESCAN_MS,
  type QuickReceiveCode,
} from "./quickReceiveModel";
import { formatOrderIdRef } from "../../../../shared/lib/orderNumber";

/**
 * «RAD ETILGAN → TEZKOR QABUL» (CY4FfGex, ega 2026-12-03) — HQ xodimi (`canQuickReceiveCancelled`).
 *
 * Bekor qilingan va filialda (ega 2026-12-21: yoki kuryerda) turgan buyurtmani skanerlash (USB, kamera — markaziy
 * tugma, yoki qo'lda raqam) bilan HQ darhol qabul qiladi — viloyatidan va qaytish pochtasiga solinganidan qat'i nazar
 * (`POST post/cancel/hq-receive`). Oyna yopilmaydi: ketma-ket skanlar, natijalar ro'yxati (yangisi tepada):
 *   - qabul qilindi — «Samarqand filialidan», «Kuryerdan: Ism» yoki «pochta №… dan» (ovoz «muvaffaqiyat»);
 *   - allaqachon qabul qilingan (ikkinchi skan) — xato emas, «takror» ovozi;
 *   - rad — sabab o'zbekcha (filialga ketayotgan pochtada, bekor emas …), hech narsa o'zgarmaydi;
 *   - tarmoq / server javob bermadi — «qayta skanerlang» (server bajargan bo'lsa ikkinchi skan «allaqachon» deydi).
 * Bir kod parallel ikki marta ketmaydi; qabul qilingan kod 3 s ichida qayta o'qilsa — so'rovsiz «takror»; server
 * hozirgina 404 bergan kod qayta skanlansa — so'rovsiz o'sha «topilmadi» (`useScanNotFoundMemory`, qo'lda — baribir so'rov).
 */

type EntryStatus = "pending" | "received" | "already" | "rejected" | "failed";

type Entry = {
  id: number;
  key: string;
  status: EntryStatus;
  title: string;
  detail: string | null;
};

const STATUS_ICON = {
  pending: Loader2,
  received: CircleCheck,
  already: RotateCcw,
  rejected: CircleX,
  failed: CircleX,
} as const;

const STATUS_TONE = {
  pending: "text-text-muted",
  received: "text-success-fg",
  already: "text-text-muted",
  rejected: "text-danger-fg",
  failed: "text-warning-fg",
} as const;

const LIST_TONE: Record<EntryStatus, ScanTargetListItem["tone"]> = {
  pending: "neutral",
  received: "success",
  already: "neutral",
  rejected: "danger",
  failed: "warning",
};

/** Keyboard skaner: qisqa qiymat — odam yozgan matn (qo'lda maydon o'zi yuboradi). */
const MIN_SCAN_LENGTH = 6;

const CancelledQuickReceive = () => {
  const { t } = useTranslation("mailsShell");
  const { mutateAsync } = useHqQuickReceiveCancelled();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const nextId = useRef(1);
  const inFlight = useRef(new Set<string>());
  const doneAt = useRef(new Map<string, number>());
  const scanNotFound = useScanNotFoundMemory();

  const titleOf = useCallback(
    (result: HqQuickReceiveResult, fallback: string) => {
      const order = result.order;
      const number = order?.orderNumber ?? (result.orderId ? formatOrderIdRef(result.orderId) : fallback);
      const name = order?.customerName ?? order?.marketName;
      return name ? t("quick.entryTitle", { number, name }) : number;
    },
    [t],
  );

  const receivedDetail = useCallback(
    (result: HqQuickReceiveResult) => {
      if (result.source === "post" && result.postId) {
        return t(result.postClosed ? "quick.fromPostClosed" : "quick.fromPost", { id: result.postId });
      }
      if (result.source === "courier") {
        if (!result.fromCourierName) return t("quick.fromCourierPlain");
        return result.fromBranchName
          ? t("quick.fromCourierBranch", { courier: result.fromCourierName, branch: result.fromBranchName })
          : t("quick.fromCourier", { courier: result.fromCourierName });
      }
      if (result.fromBranchName) return t("quick.fromBranch", { branch: result.fromBranchName });
      return t("quick.receivedPlain");
    },
    [t],
  );

  const update = useCallback((id: number, patch: Partial<Entry>) => {
    setEntries((previous) => previous.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
  }, []);

  const submit = useCallback(
    async (code: QuickReceiveCode, source: ScanSource) => {
      if (inFlight.current.has(code.key)) {
        playScanFeedback("duplicate", t("quick.inFlight", { code: code.label }), source, { voice: "wait" });
        return;
      }
      const last = doneAt.current.get(code.key);
      if (last !== undefined && Date.now() - last < QUICK_RECEIVE_RESCAN_MS) {
        playScanFeedback("duplicate", t("quick.alreadyShort", { code: code.label }), source);
        return;
      }

      const notFoundMessage = t("quick.notFoundMessage", { code: code.label });
      // Serverga ketadigan AYNAN kod (`key` registrni tenglashtiradi — Caps Lock o'chgach o'sha kod topilishi mumkin).
      const lookupKey = JSON.stringify(code.payload);
      if (source !== "manual" && scanNotFound.recall(lookupKey)) {
        playScanFeedback("missing", notFoundMessage, source, { voice: "notFound" });
        return;
      }
      scanNotFound.forget(lookupKey);

      const id = nextId.current++;
      inFlight.current.add(code.key);
      setEntries((previous) =>
        [{ id, key: code.key, status: "pending" as const, title: code.label, detail: t("quick.pending") }, ...previous].slice(
          0,
          QUICK_RECEIVE_MAX_ENTRIES,
        ),
      );

      try {
        const result = await mutateAsync(code.payload);
        const title = titleOf(result, code.label);
        doneAt.current.set(code.key, Date.now());
        if (result.result === "already_received") {
          update(id, { status: "already", title, detail: t("quick.already") });
          playScanFeedback("duplicate", t("quick.alreadyMessage", { title }), source);
        } else {
          const detail = receivedDetail(result);
          update(id, { status: "received", title, detail });
          playScanFeedback("success", t("quick.receivedMessage", { title }), source, { voice: "received" });
        }
      } catch (error) {
        const status = getErrorStatus(error);
        const rejection = readBackendRejection(error);
        if (status === 404) {
          update(id, { status: "rejected", detail: t("quick.notFound") });
          scanNotFound.remember(lookupKey, error);
          playScanFeedback("missing", notFoundMessage, source, { voice: "notFound" });
        } else if (status !== undefined && status >= 400 && status < 500) {
          const detail = isQuickReceiveReason(rejection.reason)
            ? t(`quick.reasons.${rejection.reason}`)
            : (rejection.message ?? t("quick.rejectedPlain"));
          update(id, { status: "rejected", detail });
          playScanFeedback("error", detail, source);
        } else {
          const kind = getErrorKind(error);
          const detail = t(kind === "offline" ? "quick.offline" : "quick.retry");
          update(id, { status: "failed", detail });
          playScanFeedback("error", detail, source);
        }
      } finally {
        inFlight.current.delete(code.key);
      }
    },
    [mutateAsync, receivedDetail, scanNotFound, t, titleOf, update],
  );

  const handleScan = useCallback(
    (raw: string, source: ScanSource) => {
      const origin = typeof window === "undefined" ? undefined : window.location.origin;
      const code = isForeignScanUrl(raw, origin) ? null : parseScannedCode(raw, origin);
      if (!code) {
        playScanFeedback("missing", t("quick.unreadable"), source, { voice: "invalid" });
        return;
      }
      void submit(code, source);
    },
    [submit, t],
  );

  useKeyboardScanner({
    enabled: true,
    captureEditableTargets: true,
    restoreEditableOnScan: true,
    onScan: (raw) => {
      if (raw.trim().length < MIN_SCAN_LENGTH && !raw.includes("/scan/")) return false;
      handleScan(raw, "keyboard");
      return true;
    },
  });

  const counts = useMemo(
    () => ({
      received: entries.filter((entry) => entry.status === "received").length,
      already: entries.filter((entry) => entry.status === "already").length,
      rejected: entries.filter((entry) => entry.status === "rejected" || entry.status === "failed").length,
    }),
    [entries],
  );

  useScanTarget({
    id: "mails:refused:quick-receive",
    title: t("quick.cameraTitle"),
    context: t("quick.cameraContext"),
    note: { title: t("quick.noteTitle"), text: t("quick.noteText") },
    icon: PackageCheck,
    stats: [
      { key: "received", label: t("quick.stats.received"), value: counts.received, tone: "success" },
      { key: "already", label: t("quick.stats.already"), value: counts.already },
      { key: "rejected", label: t("quick.stats.rejected"), value: counts.rejected, tone: "danger" },
    ],
    list: entries.map((entry) => ({
      key: String(entry.id),
      title: entry.title,
      subtitle: entry.detail ?? undefined,
      tone: LIST_TONE[entry.status],
    })),
    listTitle: t("quick.listTitle"),
    onScan: (raw, source) => handleScan(raw, source),
  });

  const onManualSubmit = (event: FormEvent) => {
    event.preventDefault();
    const origin = typeof window === "undefined" ? undefined : window.location.origin;
    const code = parseManualCode(manual, origin);
    if (!code) {
      setManualError(t("quick.manualInvalid"));
      return;
    }
    setManualError(null);
    setManual("");
    void submit(code, "manual");
  };

  const stat = (label: string, value: number, tone: string) => (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-text-muted">
      {label}
      <span className={cx("font-semibold tabular-nums", tone)}>{value}</span>
    </span>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 px-5 pb-5 pt-4 max-md:px-4">
      <div role="note" className={cx("flex items-start gap-3 rounded-xl px-4 py-3", TONE_SOFT.info)}>
        <Info aria-hidden="true" size={18} strokeWidth={2} className="mt-px shrink-0" />
        <div className="min-w-0">
          <p className="m-0 text-sm font-semibold text-text">{t("quick.noteTitle")}</p>
          <p className="m-0 text-[13px] text-text">{t("quick.noteText")}</p>
        </div>
      </div>

      <form onSubmit={onManualSubmit} className="flex items-start gap-2 max-md:flex-col max-md:items-stretch" noValidate>
        <div className="min-w-0 flex-1">
          <TextInput
            aria-label={t("quick.manualLabel")}
            placeholder={t("quick.manualPlaceholder")}
            value={manual}
            onValueChange={(value) => {
              setManual(value);
              if (manualError) setManualError(null);
            }}
            invalid={Boolean(manualError)}
            autoComplete="off"
            spellCheck={false}
          />
          {manualError ? (
            <p role="alert" className="m-0 mt-1 text-[13px] text-danger-fg">
              {manualError}
            </p>
          ) : null}
        </div>
        <Button type="submit" variant="primary" leftIcon={ScanLine} disabled={!manual.trim()}>
          {t("quick.submit")}
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1" aria-label={t("quick.statsLabel")}>
        {stat(t("quick.stats.received"), counts.received, "text-success-fg")}
        {stat(t("quick.stats.already"), counts.already, "text-text")}
        {stat(t("quick.stats.rejected"), counts.rejected, "text-danger-fg")}
      </div>

      {entries.length === 0 ? (
        <EmptyState icon={ScanLine} title={t("quick.emptyTitle")} description={t("quick.emptyText")} />
      ) : (
        <ul aria-label={t("quick.listTitle")} aria-live="polite" className="m-0 flex list-none flex-col gap-2 p-0">
          {entries.map((entry) => {
            const Icon = STATUS_ICON[entry.status];
            return (
              <li
                key={entry.id}
                className="flex items-start gap-3 rounded-xl border border-border bg-surface px-4 py-3"
                data-status={entry.status}
              >
                <Icon
                  aria-hidden="true"
                  size={18}
                  strokeWidth={2}
                  className={cx("mt-px shrink-0", STATUS_TONE[entry.status], entry.status === "pending" && "animate-spin")}
                />
                <div className="min-w-0">
                  <p className="m-0 truncate text-sm font-semibold text-text">{entry.title}</p>
                  {entry.detail ? <p className="m-0 text-[13px] text-text-muted">{entry.detail}</p> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default memo(CancelledQuickReceive);
