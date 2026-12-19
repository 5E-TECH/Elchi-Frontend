// dizayn-v2: (maket yo'q) superadmin-notifications-sms-campaign
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { canSendNotifications, canViewNotifications } from "../../../app/lib/access";
import { Tabs, type TabItem } from "../../../shared/ui/primitives";

export type MessagingTab = "send" | "sent" | "sms" | "telegram";

/**
 * «XABAR YUBORISH» BO'LIMI TABLARI (2026-12-19 bildirishnoma tekshiruvi, FE-1/2/3/10). Yon menyudagi yagona
 * «Xabar yuborish» bandi (`/notifications` → `/notifications/send`) to'rt sahifani birlashtiradi: «Yangi xabar» ·
 * «Yuborilganlar» · «SMS» · «Telegram guruhlari». Avval yuborish, tarix va SMS faqat qo'ng'iroqcha → quti → tugma
 * orqali ochilardi, yon menyudagi «Bildirishnoma sozlamalari» esa aslida marketlarning Telegram guruhlari edi
 * (ega: «ikkalasi 2 xil, mano yo'q»). Qo'ng'iroqcha va `/inbox` — faqat shaxsiy bildirishnomalar.
 *
 * Havola tablar: har tab o'z route'i, ko'rinishi route himoyasi bilan bir xil (`canSendNotifications`,
 * `canViewNotifications`). Maket yo'q — eng yaqini SMS sahifasi tablari (`superadmin-notifications-sms-campaign`).
 */
export const MessagingTabs = ({ value }: { value: MessagingTab }) => {
  const { t } = useTranslation("notifications");
  const canSend = useSelector(canSendNotifications);
  const canGroups = useSelector(canViewNotifications);

  const items: TabItem<MessagingTab>[] = [
    ...(canSend
      ? [
          { value: "send" as const, label: t("hub.tabs.send"), to: "/notifications/send" },
          { value: "sent" as const, label: t("hub.tabs.sent"), to: "/notifications/sent" },
          { value: "sms" as const, label: t("hub.tabs.sms"), to: "/notifications/sms" },
        ]
      : []),
    ...(canGroups
      ? [{ value: "telegram" as const, label: t("hub.tabs.telegram"), to: "/notifications/telegram-groups" }]
      : []),
  ];

  // Ruxsatsiz rol (route himoyasi ortida bunday bo'lmaydi) — bo'sh tab qatori chizilmaydi.
  if (items.length === 0) return null;
  return <Tabs ariaLabel={t("hub.tabsLabel")} background="bg" value={value} items={items} />;
};
