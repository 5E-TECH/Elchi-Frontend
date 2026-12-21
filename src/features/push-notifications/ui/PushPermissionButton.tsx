// dizayn-v2: common-settings-notifications, superadmin-notifications-push-explain-dialog, courier-inbox-push-explain-dialog
import { memo, useId } from "react";
import { Bell, BellOff, BellRing, RefreshCw, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cx } from "../../../shared/lib/cx";
import { Badge, Button, Pressable, type Tone } from "../../../shared/ui/primitives";
import { usePushControl, type PushControl } from "../model/usePushControl";
import type { PushDeviceState } from "../model/usePushSubscription";
import { PushExplainDialog } from "./PushExplainDialog";

type PushPermissionButtonProps = {
  /**
   * `button` (sukut) — bitta tugma: «Bildirishnomalarni yoqish» / «Bildirishnomalarni o'chirish», rad etilgan
   * bo'lsa passiv izoh. `switch` — Sozlamalar → Bildirishnomalar qurilma bloki (maket
   * `common-settings-notifications`): «Shu qurilmaga bildirishnomalar» kaliti, «Brauzer ruxsati» badge'i va
   * bloklangan holatda «qanday yoqiladi» qadamlari.
   */
  variant?: "button" | "switch";
};

/**
 * "Bildirishnomalarni yoqish" (davC9QOX).
 *
 * Ikki qadam: avval BIZNING tushuntiruvchi oynamiz (`PushExplainDialog`), faqat "Yoqish" bosilgach
 * brauzer oynasi. Sahifa yuklanganda hech qanday ruxsat so'ralmaydi. Rad etilgan bo'lsa tugma o'rniga passiv
 * izoh — qayta bezovta qilinmaydi (brauzer 'denied' dan keyin dasturiy qayta so'rashga ruxsat bermaydi).
 */
const PushPermissionButton = ({ variant = "button" }: PushPermissionButtonProps) => {
  const control = usePushControl();
  return variant === "switch" ? (
    <PushDeviceSwitch control={control} />
  ) : (
    <PushButton control={control} />
  );
};

const PushButton = ({ control }: { control: PushControl }) => {
  const { t } = useTranslation("notifications");
  const { status, busy } = control;

  if (status === "loading" || status === "unsupported" || status === "unavailable") return null;

  if (status === "denied") {
    return (
      <p
        role="status"
        className="inline-flex max-w-full items-start gap-2 self-start text-[13px] text-text-muted"
      >
        <BellOff size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>{t("push.blocked")}</span>
      </p>
    );
  }

  if (status === "failed") return <PushFailedNote control={control} />;

  if (status === "enabled") {
    return (
      <Button
        variant="secondary"
        leftIcon={BellRing}
        loading={busy}
        onClick={() => void control.turnOff()}
      >
        {t("push.turnOff")}
      </Button>
    );
  }

  return (
    <>
      <Button variant="secondary" leftIcon={Bell} onClick={control.openExplain}>
        {t("push.turnOn")}
      </Button>
      <PushExplainDialog
        open={control.explainOpen}
        busy={busy}
        asksBrowser={control.asksBrowser}
        onClose={control.closeExplain}
        onConfirm={() => void control.confirmEnable()}
      />
    </>
  );
};

const HINT_KEY: Record<PushDeviceState, string> = {
  loading: "push.deviceHintOff",
  unsupported: "push.deviceHintUnsupported",
  unavailable: "push.unavailable",
  default: "push.deviceHintOff",
  "granted-off": "push.deviceHintOff",
  enabled: "push.deviceHintOn",
  failed: "push.deviceHintFailed",
  denied: "push.deviceHintBlocked",
};

const PERMISSION_VIEW: Record<
  "granted" | "default" | "denied",
  { key: string; hint: string; tone: Tone }
> = {
  granted: { key: "push.permissionGranted", hint: "push.permissionGrantedHint", tone: "success" },
  default: { key: "push.permissionDefault", hint: "push.permissionDefaultHint", tone: "neutral" },
  denied: { key: "push.permissionDenied", hint: "push.permissionDeniedHint", tone: "warning" },
};

/** Qurilma bloki (Sozlamalar): kalit qatori + «Brauzer ruxsati» + bloklanganda yo'riqnoma. */
const PushDeviceSwitch = ({ control }: { control: PushControl }) => {
  const { t } = useTranslation("notifications");
  const hintId = useId();
  const { state, busy } = control;
  // Ulanmay qolgan qurilma ham «yoqilgan» ko'rinadi (foydalanuvchi yoqqan) — shu kalit bilan o'chirsa bo'ladi.
  const checked = state === "enabled" || state === "failed";
  const usable = state !== "loading" && state !== "unsupported" && state !== "unavailable";
  const disabled = !usable || state === "denied" || busy;
  const view = PERMISSION_VIEW[control.permission];

  const toggle = () => {
    if (checked) void control.turnOff();
    else control.openExplain();
  };

  return (
    <div className="flex flex-col gap-4">
      <Pressable
        role="switch"
        aria-checked={checked}
        aria-label={t("push.deviceToggle")}
        aria-describedby={hintId}
        aria-busy={busy || state === "loading" || undefined}
        disabled={disabled}
        onClick={toggle}
        className="group flex w-full items-center gap-4 rounded-xl bg-sunken p-4 text-left disabled:cursor-not-allowed max-md:gap-3 max-md:p-3"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface text-text-muted"
        >
          {state === "denied" || state === "unsupported" || state === "unavailable" ? (
            <BellOff size={18} />
          ) : (
            <BellRing size={18} />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold text-text">{t("push.deviceToggle")}</span>
          <span id={hintId} className="text-[13px] text-text-muted">
            {t(HINT_KEY[state])}
          </span>
        </span>
        <SwitchTrack />
      </Pressable>

      {state === "failed" ? <PushFailedNote control={control} /> : null}

      {usable ? (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-sm font-semibold text-text">{t("push.permissionTitle")}</span>
            <Badge tone={view.tone} dot>
              {t(view.key)}
            </Badge>
          </div>
          <span className="text-[13px] text-text-muted">{t(view.hint)}</span>
        </div>
      ) : null}

      {state === "denied" ? <PushBlockedHowTo /> : null}

      {checked && isAndroidDevice() ? <PushAndroidPopupHowTo /> : null}

      <PushExplainDialog
        open={control.explainOpen}
        busy={busy}
        asksBrowser={control.asksBrowser}
        onClose={control.closeExplain}
        onConfirm={() => void control.confirmEnable()}
      />
    </div>
  );
};

/** `.el-switch` ko'rinishi (CODE-MAP 2.2): 36 × 20, yoqiq — `action`; bosish maydoni — butun qator. */
const SwitchTrack = () => (
  <span
    aria-hidden="true"
    className={cx(
      "relative h-5 w-9 flex-none rounded-full bg-border-strong transition-colors duration-150 motion-reduce:transition-none",
      "group-aria-checked:bg-action group-disabled:opacity-45",
    )}
  >
    <span className="absolute left-0.5 top-0.5 size-4 rounded-full bg-on-solid transition-transform duration-150 group-aria-checked:translate-x-4 motion-reduce:transition-none" />
  </span>
);

/** Yoqilgan, ruxsat bor, lekin obuna ochilmadi yoki serverga yozilmadi — sababi va «Qayta urinish». */
export const PushFailedNote = ({ control }: { control: PushControl }) => {
  const { t } = useTranslation("notifications");
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-fg"
    >
      <TriangleAlert size={18} aria-hidden="true" className="shrink-0" />
      <div className="min-w-0 flex-[1_1_260px]">
        <p className="font-bold">{t("push.failedTitle")}</p>
        <p className="text-text">{t("push.failedBody")}</p>
      </div>
      <Button
        variant="secondary"
        size="sm"
        leftIcon={RefreshCw}
        loading={control.busy}
        onClick={() => void control.confirmEnable()}
      >
        {t("push.retry")}
      </Button>
    </div>
  );
};

/** «Brauzerda bloklangan bo'lsa, qanday yoqiladi» — 3 qadam (maket `common-settings-notifications`). */
export const PushBlockedHowTo = () => {
  const { t } = useTranslation("notifications");
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-fg"
    >
      <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="font-bold">{t("push.howToTitle")}</p>
        <ol className="mt-1 flex list-decimal flex-col gap-0.5 pl-[18px] text-[13px] text-text">
          <li>{t("push.howToStep1")}</li>
          <li>{t("push.howToStep2")}</li>
          <li>{t("push.howToStep3")}</li>
        </ol>
      </div>
    </div>
  );
};

/** Android telefonmi (planshet ham) — qalqib chiqish yo'riqnomasi faqat shu yerda kerak. */
const isAndroidDevice = () =>
  typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

/**
 * (ega 2026-12-21, Samsung) Push keladi, lekin ekran tepasida qalqib chiqmaydi: saytdan o'rnatilgan ilovaning
 * «General» toifasi Android'da oddiy muhimlikda yaratiladi va buni sayt o'zgartira olmaydi — faqat telefon egasi.
 * Samsung toifalarni sukut bo'yicha yashiradi. Yo'riqnoma yig'ilgan holda turadi, kerak bo'lganda ochiladi.
 */
export const PushAndroidPopupHowTo = () => {
  const { t } = useTranslation("notifications");
  return (
    <details className="group rounded-xl bg-sunken px-4 py-3 text-sm text-text">
      <summary className="cursor-pointer select-none font-semibold text-text marker:text-text-muted">
        {t("push.popupTitle")}
      </summary>
      <div className="mt-2 flex flex-col gap-2 text-[13px]">
        <p className="text-text-muted">{t("push.popupWhy")}</p>
        <ol className="flex list-decimal flex-col gap-1 pl-[18px]">
          <li>{t("push.popupStep1")}</li>
          <li>{t("push.popupStep2")}</li>
          <li>{t("push.popupStep3")}</li>
        </ol>
        <p className="text-text-muted">{t("push.popupShortcut")}</p>
        <p className="text-text-subtle">{t("push.popupNames")}</p>
      </div>
    </details>
  );
};

export default memo(PushPermissionButton);
