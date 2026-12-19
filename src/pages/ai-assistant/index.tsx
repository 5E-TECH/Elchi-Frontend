// dizayn-v2: superadmin-ai-assistant, superadmin-ai-assistant-access-dialog, superadmin-ai-assistant-empty, superadmin-ai-assistant-answering, superadmin-ai-assistant-limit-reached, superadmin-ai-assistant-unavailable, superadmin-ai-assistant-offline, superadmin-ai-assistant-tab-select, superadmin-ai-assistant-alerts, superadmin-ai-assistant-alerts-filters-mobile, superadmin-ai-assistant-alert-dialog, superadmin-ai-assistant-alert-dialog-receipt, superadmin-ai-assistant-alert-dialog-courier-debt, superadmin-ai-assistant-alert-dialog-expense, superadmin-ai-assistant-alert-dialog-market-payout, superadmin-ai-assistant-alert-dialog-hq-transfer, superadmin-ai-assistant-alert-dialog-loss, superadmin-ai-assistant-alert-dialog-corrections, superadmin-ai-assistant-alert-resolve-confirm, superadmin-ai-assistant-settings-rules-dialog, superadmin-ai-assistant-settings-confirm, superadmin-ai-assistant-conversations-sheet, superadmin-ai-assistant-daily-cap
import { Suspense, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { KeyRound, MessageSquarePlus, Settings } from "lucide-react";
import { useSearchParams } from "../../shared/lib/useSearchParams";
import type { RootState } from "../../app/config/store";
import { useAdvisorAvailability, useAdvisorSettings } from "../../entities/ai-advisor";
import { Button, Card, PageHeader, SkeletonLines } from "../../shared/ui/primitives";
import { useIsPhone } from "../../shared/ui/primitives/date/useIsPhone";
import { ALERT_ID_PARAM } from "./model/alertFilters";
import { readTab, tabPanelProps, tabSearch, type AiTab } from "./model/tabs";
import { AssistantTabs } from "./ui/AssistantTabs";
import { ChatPanel, type NewChatAction } from "./ui/ChatPanel";
import { lazy } from "../../shared/lib/lazy";
import LazyOverlay from "../../shared/ui/LazyOverlay";

/** Faqat maslahatchi backend'i bor muhitda va «Ogohlantirishlar» ochilganda yuklanadi (faqat suhbatli prod — yo'q). */
const AlertsPanel = lazy(() => import("./ui/alerts/AlertsPanel"));
/** Ogohlantirish oynasi — birinchi `?alert` da yuklanadi, keyin o'rnatilgan qoladi (yopilish harakati). */
const AlertDialog = lazy(() => import("./ui/alerts/AlertDialog"));
/** Qoidalar sozlamasi — birinchi «Sozlamalar» bosilganda yuklanadi, keyin o'rnatilgan qoladi (yopilish harakati). */
const RulesSettingsDialog = lazy(() =>
  import("../../features/ai-alerts").then((module) => ({ default: module.RulesSettingsDialog })),
);
/** «Kirish huquqi» (faqat superadmin) — birinchi bosilganda yuklanadi, keyin o'rnatilgan qoladi (yopilish harakati). */
const AccessDialog = lazy(() => import("./ui/access/AccessDialog"));

/**
 * ────────────────────────────────────────────────────────────────────────────
 *  AI MOLIYAVIY YORDAMCHI — `/ai-assistant` qobig'i (F7PWp6cK suhbat; T2 6gKt64FN; 60PWUbgC ogohlantirishlar)
 * ────────────────────────────────────────────────────────────────────────────
 *
 *  Superadmin va ruxsat berilgan admin (`canViewAiAdvisor`; ruxsatsiz admin — `ChatPanel` dagi «ruxsat berilmagan»).
 *  Sarlavha + (backend bo'lsa) tablar + panellar. Maslahatchi (`ai/advisor/*`) va «Kirish huquqi» — faqat superadmin:
 *  adminda zond yuborilmaydi (backend 403), sahifa faqat suhbat.
 *
 *  Mavjudlik (D2): bitta zond — `GET ai/advisor/overview` (`useAdvisorAvailability`, natija keshlanadi). Faqat 2xx va
 *  to'g'ri shakl — `available`; 404/405/501, boshqa shakl, 401/403, tarmoq / 5xx / 429 — `unavailable`. Unda sahifa
 *  avvalgidek FAQAT suhbat: tablar, «Sozlamalar», xato yo'q; `?tab`, `?alert` va filtrlar e'tiborga olinmaydi
 *  (URL'dan o'chirilmaydi ham). Zond kutilayotganda: `?tab=chat` (sukut) — suhbat darhol, tablar keyin chiqadi;
 *  `?tab=alerts` — sarlavha + skelet, suhbat ko'rinmaydi.
 *
 *  Tablar (D1, `AssistantTabs`): «Suhbat · Ogohlantirishlar» (nishon — `overview.alerts.new`); «Hisobotlar»,
 *  «Tavsiyalar», «Sarf» — backend yo'q. URL (D4): `?tab=alerts`; `chat` — sukut, yozilmaydi; tab almashinuvi —
 *  tarixga yoziladi (`push`), «Ogohlantirishlar» dan chiqishda ochiq oyna (`alert`) olinadi, filtrlar qoladi.
 *
 *  Panellar (D5): suhbat doim o'rnatilgan — boshqa tabda `hidden` (qoralama, jonli SSE oqimi, fokus mantig'i
 *  saqlanadi). «Ogohlantirishlar» — `React.lazy`, birinchi kerak bo'lganda. Ogohlantirish oynasi (`?alert=:id`,
 *  `ui/alerts/AlertDialog.tsx`) — faqat «Ogohlantirishlar» tabida, birinchi `?alert` da yuklanadi.
 *
 *  Sarlavha (D12, D13): izoh — tablar bo'lsa `subtitleAdvisor` («…savol va ogohlantirishlar…», maketdagi «hisobot» va
 *  «tavsiyalar» olib tashlangan), aks holda avvalgisi. Amallar: «Sozlamalar» (secondary, Settings) — ikkala tabda,
 *  faqat sozlamalar zondi ham muvaffaqiyatli bo'lsa (D3: `GET ai/advisor/settings` faqat `overview` mavjud bo'lgach
 *  so'raladi; #644 yolg'iz deploy qilinsa ham sahifa o'zgarmaydi); «Suhbat» tabida yonida «Yangi suhbat» (ghost,
 *  MessageSquarePlus; suhbat holati yuklangach). «Sozlamalar» — qoidalar oynasi (`features/ai-alerts` →
 *  `RulesSettingsDialog`, `React.lazy`, birinchi ochilishda yuklanadi).
 */
const AiAssistantPage = () => {
  const { t } = useTranslation("aiAdvisor");
  const [searchParams, setSearchParams] = useSearchParams();
  const isPhone = useIsPhone();
  // Marshrut faqat superadmin va adminga ochiq (`canViewAiAdvisor`) — admin bo'lmasa superadmin.
  const isSuperadmin = useSelector((state: RootState) => state.role.role !== "admin");
  const availability = useAdvisorAvailability({ enabled: isSuperadmin });
  const probe = isSuperadmin ? availability.data : undefined;
  const available = probe?.kind === "available";
  const probing = isSuperadmin && probe === undefined;
  const overview = probe?.kind === "available" ? probe.data : null;
  // D3: sozlamalar zondi — faqat maslahatchi mavjud bo'lsa; «Sozlamalar» tugmasi faqat u ham muvaffaqiyatli bo'lsa.
  const settingsProbe = useAdvisorSettings({ enabled: available });
  const settingsAvailable = available && settingsProbe.data?.kind === "available";
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsMounted, setSettingsMounted] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const [accessMounted, setAccessMounted] = useState(false);
  const openAccess = () => {
    setAccessMounted(true);
    setAccessOpen(true);
  };
  const openSettings = () => {
    setSettingsMounted(true);
    setSettingsOpen(true);
  };

  // Backend yo'q — faqat suhbat (URL'dagi tab e'tiborga olinmaydi).
  const tab: AiTab = available || probing ? readTab(searchParams) : "chat";

  // Oyna birinchi `?alert` da yuklanadi va keyin o'rnatilgan qoladi (yopilish harakati, ma'lumot keshda).
  const alertParam = available && tab === "alerts" ? searchParams.get(ALERT_ID_PARAM) : null;
  const [alertDialogMounted, setAlertDialogMounted] = useState(false);
  if (alertParam !== null && !alertDialogMounted) setAlertDialogMounted(true);

  const [newChat, setNewChat] = useState<NewChatAction | null>(null);
  const registerNewChat = useCallback((action: NewChatAction | null) => setNewChat(() => action), []);

  const selectTab = (next: AiTab) => {
    if (next === tab) return;
    setSearchParams((current) => tabSearch(current, next));
  };

  const panelProps = (value: AiTab) => (available ? tabPanelProps(value, { phone: isPhone }) : undefined);

  const alertsLoading = (
    <Card padding="none" title={t("alerts.list.title")} description={t("alerts.list.description")}>
      <div role="status" aria-label={t("alerts.list.loading")} className="px-5 py-4">
        <SkeletonLines lines={4} />
      </div>
    </Card>
  );

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      <PageHeader
        title={t("title")}
        description={available ? t("subtitleAdvisor") : t("subtitle")}
        actions={
          isSuperadmin || settingsAvailable || (tab === "chat" && newChat) ? (
            <>
              {isSuperadmin ? (
                <Button variant="secondary" leftIcon={KeyRound} aria-haspopup="dialog" onClick={openAccess}>
                  {t("accessButton")}
                </Button>
              ) : null}
              {settingsAvailable ? (
                <Button variant="secondary" leftIcon={Settings} aria-haspopup="dialog" onClick={openSettings}>
                  {t("settingsButton")}
                </Button>
              ) : null}
              {tab === "chat" && newChat ? (
                <Button variant="ghost" leftIcon={MessageSquarePlus} onClick={() => newChat()}>
                  {t("newChat")}
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      />

      {overview ? <AssistantTabs tab={tab} onChange={selectTab} newAlerts={overview.alerts.new} /> : null}

      <ChatPanel
        hidden={tab !== "chat"}
        panelProps={panelProps("chat")}
        onNewChatChange={registerNewChat}
        advisorAvailable={available}
      />

      {tab === "alerts" ? (
        available ? (
          <div {...panelProps("alerts")} className="flex min-w-0 flex-col">
            <Suspense fallback={alertsLoading}>
              <AlertsPanel />
            </Suspense>
          </div>
        ) : (
          alertsLoading
        )
      ) : null}

      {available && alertDialogMounted ? (
        <LazyOverlay open={tab === "alerts"}>
          <AlertDialog active={tab === "alerts"} />
        </LazyOverlay>
      ) : null}

      {settingsAvailable && settingsMounted ? (
        <LazyOverlay open={settingsOpen} onFail={() => setSettingsOpen(false)}>
          <RulesSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </LazyOverlay>
      ) : null}

      {isSuperadmin && accessMounted ? (
        <LazyOverlay open={accessOpen} onFail={() => setAccessOpen(false)}>
          <AccessDialog open={accessOpen} onClose={() => setAccessOpen(false)} />
        </LazyOverlay>
      ) : null}
    </div>
  );
};

export default AiAssistantPage;
