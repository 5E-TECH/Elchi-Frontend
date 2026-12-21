import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toInAppLink, type NotificationPriority } from "../../../entities/notification-inbox";
// Aniq fayldan (barrel emas): bu komponent boshlang'ich faylda.
import { inboxDetailTarget } from "../../../entities/notification-inbox/lib/inboxDetail";
import { markNotificationShown, wasNotificationShown } from "../../../entities/notification-inbox/lib/shownToasts";
import { queryKeys } from "../../../shared/config/queryKeys";
import { notify } from "../../../shared/lib/notify";
import { isPushSupported } from "../lib/pushClient";
import { usePushDevice } from "../model/pushDevice";

/**
 * PushSync — qurilma obunasini foydalanuvchi tanloviga moslab turadi va Service Worker xabarlarini qabul qiladi.
 * UI render qilmaydi (null), provayderlar ichida bir marta turadi.
 *
 * - Ilova ochilganda `usePushDevice` so'rovi tanlovga qarab obunani tekshiradi (qoidalar — `model/pushDevice.ts`);
 *   tanlov yoki brauzer ruxsati o'zgarsa, brauzer obunani almashtirsa — qayta tekshiradi.
 * - `elchi:push` → qo'ng'iroqcha va quti darhol yangilanadi. Tizim bildirishnomasi ko'rsatilmagan bo'lsa
 *   (`shown: false` — foydalanuvchi shu tabda ishlayapti) ilova ichida toast chiqadi; ko'rsatilgan bo'lsa toast yo'q,
 *   bir xabar ikki marta chiqmasin. Jonli kanal (`RealtimeSync`) shu xabarni allaqachon ko'rsatgan bo'lsa ham toast
 *   yo'q (umumiy ro'yxat — `shownToasts`). Past muhimlikdagi (`low`) xabar toast bermaydi.
 * - `elchi:open` → tizim bildirishnomasi bosildi: ilova qayta yuklanmasdan SHU xabarni ochadi (`/inbox/:id` —
 *   to'liq matn; tafsilot uni o'qilgan qiladi, havolaga o'tish — u yerdagi tugma, 2026-12-21). `id` yo'q bo'lsa —
 *   havolaning o'zi. Javob (`ports[0]`) bo'lmasa SW sahifani o'zi ochadi. Toastdagi «Ochish» ham shunday.
 */

interface PushPayload {
  title?: string;
  body?: string | null;
  link?: string | null;
  id?: string;
  tag?: string | null;
  priority?: NotificationPriority | null;
}

type WorkerMessage =
  | { type: "elchi:push"; payload?: PushPayload; shown?: boolean }
  | { type: "elchi:open"; link?: string | null; id?: string; priority?: NotificationPriority | null }
  | { type: "elchi:push-subscription-changed" };

const PushSync = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // Bosilgan paytdagi manzil: quti ro'yxatida bo'lsa tafsilot filtrlarni saqlaydi (`inboxDetailTarget`).
  const location = useLocation();
  const locationRef = useRef(location);
  useEffect(() => {
    locationRef.current = location;
  }, [location]);
  const { t } = useTranslation("notifications");
  const { userId, choice, permission, device, refresh } = usePushDevice();
  const failed = device.isError;

  useEffect(() => {
    if (!isPushSupported()) return;
    const open = ({ link, id }: Pick<PushPayload, "link" | "id">) => {
      const target = id ? inboxDetailTarget(id, locationRef.current) : null;
      if (target) navigate(target.to, { state: target.state });
      else navigate(toInAppLink(link));
    };
    const onMessage = (event: MessageEvent) => {
      const message = event.data as WorkerMessage | null;
      if (message?.type === "elchi:push") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.notificationsInbox.all });
        const payload = message.payload ?? {};
        if (message.shown) {
          markNotificationShown(payload);
        } else if (
          payload.title &&
          payload.priority !== "low" &&
          document.visibilityState === "visible" &&
          !wasNotificationShown(payload)
        ) {
          markNotificationShown(payload);
          // Bir xil `id` — qayta kelgan push yangi xabar qo'shmaydi, borini yangilaydi.
          notify.info(payload.title, {
            id: `elchi-push-${payload.id ?? payload.tag ?? payload.title}`,
            description: payload.body || undefined,
            duration: 6000,
            action: { label: t("push.toastOpen"), onClick: () => open(payload) },
          });
        }
      }
      // Kirilmagan tab javob bermaydi — SW sahifani to'liq ochadi, sessiya o'zi tiklanadi.
      if (message?.type === "elchi:open" && userId) {
        event.ports[0]?.postMessage({ ok: true });
        open(message);
      }
      if (message?.type === "elchi:push-subscription-changed") refresh();
    };
    const container = navigator.serviceWorker;
    container.addEventListener("message", onMessage);
    return () => container.removeEventListener("message", onMessage);
  }, [queryClient, navigate, t, userId, refresh]);

  // Foydalanuvchi brauzer sozlamasidan ruxsat berib qaytdi yoki boshqa tabda yoqdi / o'chirdi.
  const synced = useRef({ choice, permission });
  useEffect(() => {
    if (synced.current.choice === choice && synced.current.permission === permission) return;
    synced.current = { choice, permission };
    refresh();
  }, [choice, permission, refresh]);

  // Sekin internetda `sw.js` kutish chegarasidan keyin o'rnatildi — tekshiruv shu zahoti takrorlanadi.
  useEffect(() => {
    if (!failed || !isPushSupported()) return;
    const container = navigator.serviceWorker;
    container.addEventListener("controllerchange", refresh);
    return () => container.removeEventListener("controllerchange", refresh);
  }, [failed, refresh]);

  return null;
};

export default PushSync;
