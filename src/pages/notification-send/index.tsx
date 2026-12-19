// dizayn-v2: superadmin-notifications-send, superadmin-notifications-send-confirm-dialog, superadmin-notifications-send-result, superadmin-notifications-send-unknown, superadmin-notifications-send-audience, superadmin-notifications-send-states, superadmin-notifications-send-schedule, superadmin-notifications-send-confirm-scheduled-dialog, superadmin-notifications-campaign-cancel-dialog, superadmin-notifications-campaign-report-dialog
import { useTranslation } from "react-i18next";
import { CampaignHistoryCard, NotificationDispatchForm } from "../../features/notification-dispatch";
import { PageHeader } from "../../shared/ui/primitives";
import { MessagingTabs } from "../../widgets/messaging-tabs";
import { NotificationInboxItem } from "../../widgets/notification-inbox";

/**
 * Xabar yuborish → «Yangi xabar» (`/notifications/send`; `/notifications` shu yerga) — superadmin va admin, dizayn v2
 * (maket `superadmin-notifications-send`). 2026-12-19 (FE-1/2/10): yon menyudagi «Xabar yuborish» bandi va
 * `MessagingTabs` («Yangi xabar · Yuborilganlar · SMS · Telegram guruhlari») — maketdagi «← Bildirishnomalar»
 * (`/inbox`) va sarlavhadagi «Yuborilganlar» tugmasi o'rniga (shaxsiy quti endi yuborishga olib bormaydi).
 * Oldindan ko'rish — inbox kartasining o'zi (`NotificationInboxItem preview`). KM-2: «Auditoriya» rejimi (kampaniya) —
 * formaning o'zida (maketlar `-send-audience`, `-send-states`). KM-3: «Yuborish vaqti» (formada) va pastda
 * «Kampaniyalar tarixi» — bekor qilish va hisobot oynalari bilan (maketlar `-send-schedule`, `-campaign-*-dialog`).
 */
const NotificationSendPage = () => {
  const { t } = useTranslation("notifications");

  return (
    <div className="flex min-w-0 flex-col gap-6 max-md:gap-4">
      <PageHeader title={t("hub.title")} description={t("dispatch.pageDescription")}>
        <MessagingTabs value="send" />
      </PageHeader>
      <NotificationDispatchForm
        renderPreview={(notification) => (
          <NotificationInboxItem notification={notification} preview />
        )}
      />
      <CampaignHistoryCard />
    </div>
  );
};

export default NotificationSendPage;
