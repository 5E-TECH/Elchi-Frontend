// dizayn-v2: common-settings-notifications, common-settings-notifications-pwa
import { useId, useState, type ReactNode } from "react";
import { ArrowRight, Clock, ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { type AppSettings, type AppSettingsPatch } from "../../../entities/settings";
import {
  PERSONAL_CHANNEL_IDS,
  categoryChange,
  channelChange,
  isCategoryOn,
  isChannelOn,
  useNotificationPreferences,
  useUpdateNotificationPreferences,
  type NotificationPreferences,
  type PersonalChannelId,
} from "../../../entities/notification-preferences";
import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
} from "../../../entities/notification-inbox";
import { PushPermissionButton } from "../../../features/push-notifications";
import { AppInstallStatusBlock } from "../../../features/pwa-install";
import { buttonClasses, Card, ErrorState, Field, TextInput } from "../../../shared/ui/primitives";
import { CLOCK_TIME, toClockDraft } from "../../../shared/lib/clockTime";
import { getBackendErrorMessage } from "../../../shared/lib/backendError";
import { notify } from "../../../shared/lib/notify";
import { SectionHead, SwitchList, SwitchRow } from "./settingsUi";

/** Marketing alohida blokda ("Reklama va aksiyalar") — opt-out ko'zga tashlansin. */
const SERVICE_CATEGORIES = NOTIFICATION_CATEGORIES.filter(
  (category): category is Exclude<NotificationCategory, "marketing"> => category !== "marketing",
);

/** Karta: sarlavha + izoh (`.el-card-pad`), so'ng kalitlar ro'yxati. */
const SwitchCard = ({
  title,
  hint,
  children,
  testId,
}: {
  title: string;
  hint: string;
  children: ReactNode;
  testId?: string;
}) => {
  const headId = useId();
  return (
    <Card padding="none" data-testid={testId} aria-labelledby={headId}>
      <div className="p-5 max-md:p-4">
        <SectionHead id={headId} title={title} hint={hint} />
      </div>
      <SwitchList labelledBy={headId}>{children}</SwitchList>
    </Card>
  );
};

/**
 * Sokin soat maydoni — `HH:mm`, 24 soatlik, Toshkent vaqti. Brauzerning `type="time"` maydoni EMAS: u brauzer
 * tiliga qarab «10:00 PM» ko'rsatardi (eski antd `TimePicker` — doim «22:00»). Raqam yoziladi, «:» o'zi qo'yiladi;
 * to'liq va o'zgargan qiymat — `onCommit`, noto'g'ri qiymat maydondan chiqqanda saqlangan qiymatga qaytadi.
 */
const QuietTimeField = ({
  label,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onCommit: (value: string) => void;
}) => {
  const [draft, setDraft] = useState(value);
  // Saqlangan qiymat o'zgarsa (server, boshqa tab) — qoralama unga tenglashadi (effektsiz, render paytida).
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setDraft(value);
  }
  return (
    <Field label={label} disabled={disabled} className="w-40 max-md:w-full max-md:flex-1">
      <TextInput
        icon={Clock}
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        placeholder="22:00"
        value={draft}
        onValueChange={(next) => {
          const formatted = toClockDraft(next);
          setDraft(formatted);
          if (CLOCK_TIME.test(formatted) && formatted !== value) onCommit(formatted);
        }}
        onBlur={() => {
          if (!CLOCK_TIME.test(draft)) setDraft(value);
        }}
      />
    </Field>
  );
};

/** Sozlama hali kelmagan — kalitlar sukut holatida, bosib bo'lmaydi. */
const LOADING_PREFS: NotificationPreferences = { items: [] };

/**
 * «BILDIRISHNOMALAR» — maket `common-settings-notifications`: «Qurilma bildirishnomalari» (push kaliti, brauzer
 * ruxsati, bloklanganda yo'riqnoma — `PushPermissionButton variant="switch"`), pastida «Qutini ochish»; so'ng «Ilova»
 * kartasi (maket `common-settings-notifications-pwa`, KI-2) — o'rnatish holati `AppInstallStatusBlock` (4 holat).
 *
 * Maketda yo'q, lekin kodda bor bo'limlar (kanallar, kategoriyalar, reklama, sokin soatlar — e2e
 * `settings-notifications.*`) — spec §10 savol 3 sukuti, maket kartalari uslubida.
 *
 * 2026-12-19 (tekshiruv BE-1/FE-4): kanallar, kategoriyalar va reklama — backend `GET/PATCH
 * /notifications/preferences` (xabar yuborishda shu o'qiladi; avval `auth/my-settings` ga yozilib, hech qayerda
 * hisobga olinmasdi). «Ilova ichida» kaliti yo'q — quti doim yoziladi. Sokin soatlar — `auth/my-settings`
 * (`notifications.quiet_hours`): backend push'ni shu oraliqdan keyinga suradi.
 */
export const NotificationsPanel = ({
  settings,
  persist,
}: {
  settings: AppSettings["notifications"];
  persist: (patch: AppSettingsPatch) => void;
}) => {
  const { t } = useTranslation(["settings", "notifications"]);
  const quiet = settings.quiet_hours;
  const deviceHeadId = useId();
  const appHeadId = useId();
  const prefsQuery = useNotificationPreferences();
  const updatePrefs = useUpdateNotificationPreferences();
  const prefs = prefsQuery.data ?? LOADING_PREFS;
  const prefsReady = Boolean(prefsQuery.data);

  // Saqlanmasa kalit avvalgi holatiga qaytadi (optimistik kesh) va sababi aytiladi.
  const onSaveError = (error: unknown) =>
    notify.error(t("settings:notifications.save_error"), {
      description: getBackendErrorMessage(error) ?? undefined,
    });
  const onChannel = (id: PersonalChannelId, on: boolean) =>
    updatePrefs.mutate([channelChange(id, on)], { onError: onSaveError });
  // Kalit "olaman" ma'nosida: o'chirilsa — shu kategoriya xabarlari kelmaydi (muhimlari bundan mustasno).
  const onCategory = (category: NotificationCategory, receive: boolean) =>
    updatePrefs.mutate([categoryChange(category, receive)], { onError: onSaveError });

  return (
    <div className="flex flex-col gap-4">
      <Card padding="none" aria-labelledby={deviceHeadId}>
        <div className="flex flex-col gap-4 p-5 max-md:p-4">
          <SectionHead
            id={deviceHeadId}
            title={t("settings:notifications.device_title")}
            hint={t("settings:notifications.device_hint")}
          />
          <PushPermissionButton variant="switch" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border px-5 py-3 max-md:flex-col max-md:items-start max-md:px-4">
          <span className="text-[13px] text-text-muted">{t("settings:notifications.footer")}</span>
          <Link
            to="/inbox"
            className={buttonClasses({ variant: "link", className: "-ml-1 max-md:min-h-11" })}
          >
            {t("settings:notifications.open_inbox")}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </Card>

      <Card padding="none" aria-labelledby={appHeadId} data-testid="settings-app-install">
        <div className="flex flex-col gap-4 p-5 max-md:p-4">
          <SectionHead
            id={appHeadId}
            title={t("settings:notifications.app_title")}
            hint={t("settings:notifications.app_hint")}
          />
          <AppInstallStatusBlock />
        </div>
      </Card>

      {prefsQuery.isError && !prefsQuery.data ? (
        <Card padding="none" data-testid="notifications-prefs-error">
          <ErrorState
            error={prefsQuery.error}
            onRetry={() => void prefsQuery.refetch()}
            retrying={prefsQuery.isFetching}
          />
        </Card>
      ) : (
        <>
          <SwitchCard
            testId="notifications-channels"
            title={t("settings:notifications.channels_title")}
            hint={t("settings:notifications.channels_hint")}
          >
            {PERSONAL_CHANNEL_IDS.map((id) => (
              <li key={id}>
                <SwitchRow
                  title={t(`settings:notifications.channel_${id}`)}
                  hint={t(`settings:notifications.channel_${id}_hint`)}
                  checked={isChannelOn(prefs, id)}
                  disabled={!prefsReady}
                  onToggle={(on) => onChannel(id, on)}
                />
              </li>
            ))}
          </SwitchCard>

          <SwitchCard
            testId="notifications-categories"
            title={t("settings:notifications.categories_title")}
            hint={t("settings:notifications.categories_hint")}
          >
            <li>
              <SwitchRow
                title={t("settings:notifications.critical")}
                hint={t("settings:notifications.critical_hint")}
                checked
                disabled
                onToggle={() => undefined}
                addon={<ShieldAlert size={16} aria-hidden="true" className="text-danger-fg" />}
              />
            </li>
            {SERVICE_CATEGORIES.map((category) => (
              <li key={category}>
                <SwitchRow
                  title={t(`notifications:category.${category}`)}
                  checked={isCategoryOn(prefs, category)}
                  disabled={!prefsReady}
                  onToggle={(receive) => onCategory(category, receive)}
                />
              </li>
            ))}
          </SwitchCard>

          <SwitchCard
            testId="notifications-marketing"
            title={t("settings:notifications.marketing_title")}
            hint={t("settings:notifications.marketing_hint")}
          >
            <li>
              <SwitchRow
                title={t("settings:notifications.marketing_toggle")}
                hint={t("settings:notifications.marketing_toggle_hint")}
                checked={isCategoryOn(prefs, "marketing")}
                disabled={!prefsReady}
                onToggle={(receive) => onCategory("marketing", receive)}
              />
            </li>
          </SwitchCard>
        </>
      )}

      <SwitchCard
        testId="notifications-quiet"
        title={t("settings:notifications.quiet_title")}
        hint={t("settings:notifications.quiet_hint")}
      >
        <li>
          <SwitchRow
            title={t("settings:notifications.quiet_enabled")}
            checked={quiet.enabled}
            onToggle={(enabled) => persist({ notifications: { quiet_hours: { enabled } } })}
          />
        </li>
        <li className="flex flex-wrap items-end gap-4 px-5 py-4 max-md:px-4">
          {(["from", "to"] as const).map((key) => (
            <QuietTimeField
              key={key}
              label={t(`settings:notifications.quiet_${key}`)}
              value={quiet[key]}
              disabled={!quiet.enabled}
              onCommit={(value) => persist({ notifications: { quiet_hours: { [key]: value } } })}
            />
          ))}
          <span className="pb-2.5 text-[13px] font-semibold text-text-muted max-md:w-full max-md:pb-0">
            {t("settings:notifications.quiet_timezone")}
          </span>
        </li>
      </SwitchCard>
    </div>
  );
};
