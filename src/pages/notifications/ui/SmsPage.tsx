// dizayn-v2: superadmin-notifications-sms-campaign, superadmin-notifications-sms-campaign-confirm-dialog, superadmin-notifications-sms-templates, superadmin-notifications-sms-report, superadmin-notifications-sms-settings
import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import {
  getPanelId,
  getTabId,
  PageHeader,
  Tabs,
  type TabItem,
} from "../../../shared/ui/primitives";
import { useSearchParams } from "../../../shared/lib/useSearchParams";
import { MessagingTabs } from "../../../widgets/messaging-tabs";
import { useIsPhoneViewport } from "../lib/useIsPhoneViewport";
import CampaignPage from "./CampaignPage";
import SmsTemplatesTab from "./SmsTemplatesTab";
import SmsReportTab from "./SmsReportTab";
import SmsSettingsTab from "./SmsSettingsTab";
import SmsUndeliveredTab from "./SmsUndeliveredTab";

const TABS = ["campaign", "templates", "report", "undelivered", "settings"] as const;
type TabKey = (typeof TABS)[number];

const TABS_ID = "sms-tabs";

const PANELS: Record<TabKey, ComponentType> = {
  campaign: CampaignPage,
  templates: SmsTemplatesTab,
  report: SmsReportTab,
  undelivered: SmsUndeliveredTab,
  settings: SmsSettingsTab,
};

/**
 * SMS (`/notifications/sms`) — superadmin va admin, dizayn v2. 2026-12-19 (FE-2/10): sarlavha «Xabar yuborish» +
 * bo'lim tablari (`MessagingTabs`, «SMS» faol) — yon menyudan ochiladi (avval faqat `/inbox` dagi tugma orqali); ostida
 * SMS tablari «Kampaniya · Shablonlar · Xarajat · Yetkazilmagan · Sozlamalar» (2026-12-19 BE-10: «Yetkazilmagan») (sahifa fonida, telefonda qatorda aylanadi). Faol tab URL'da (`?tab=`, `replace`) — avvalgidek;
 * noma'lum qiymat — «Kampaniya». Faqat faol tab chiziladi (avvalgi `destroyOnHidden` kabi).
 */
const SmsPage = () => {
  const { t } = useTranslation("sms");
  const { t: tHub } = useTranslation("notifications");
  const [params, setParams] = useSearchParams();
  // Telefonda besh tab ekranga sig'maydi — qatorda aylanadi (to'rttasida teng bo'linardi).
  const isPhone = useIsPhoneViewport();
  const active: TabKey = TABS.includes(params.get("tab") as TabKey)
    ? (params.get("tab") as TabKey)
    : "campaign";

  const items: TabItem<TabKey>[] = TABS.map((key) => ({ value: key, label: t(`tabs.${key}`) }));
  const Panel = PANELS[active];

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader title={tHub("hub.title")} description={t("pageDescription")}>
        <MessagingTabs value="sms" />
      </PageHeader>

      <Tabs
        items={items}
        value={active}
        onValueChange={(key) => {
          // Davr, qidiruv va sahifa har tabniki alohida — yangi tab toza ochiladi.
          setParams({ tab: key }, { replace: true });
        }}
        ariaLabel={t("tabsLabel")}
        idPrefix={TABS_ID}
        controlsPanel
        fullWidth={isPhone && TABS.length <= 4}
        background="bg"
      />

      <div
        role="tabpanel"
        id={getPanelId(TABS_ID, active)}
        aria-labelledby={getTabId(TABS_ID, active)}
        className="flex min-w-0 flex-col gap-6 max-md:gap-4"
      >
        <Panel />
      </div>
    </div>
  );
};

export default SmsPage;
