import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import type { Socket } from "socket.io-client";
import type { RootState } from "../config/store";
import { isImportantPriority, type InboxNotification } from "../../entities/notification-inbox/model/types";
import { toInAppLink } from "../../entities/notification-inbox/lib/inAppLink";
import { inboxDetailTarget } from "../../entities/notification-inbox/lib/inboxDetail";
import { markNotificationShown, wasNotificationShown } from "../../entities/notification-inbox/lib/shownToasts";
import { useMarkInboxRead } from "../../features/notification-inbox/api/useInboxMutations";
import { queryKeys } from "../../shared/config/queryKeys";
import { BASE_URL } from "../../shared/const";
import { notify, toastStore } from "../../shared/lib/notify";
import { logRealtime, realtimeUrl, setRealtimeConnected } from "../../shared/lib/realtime";
import {
  handleSessionRevokedEvent,
  handleSessionRevokedSocketError,
  isSessionCheckUnavailableSocketError,
  SESSION_REVOKED_EVENT,
} from "../../auth/sessionRevoked";

/**
 * RealtimeSync (uRkw6lk0) — bildirishnomalar 60 s kutmasdan, darhol ko'rinsin.
 *
 * Kontrakt (FRONTEND_CHANGELOG 2026-10-14, m9BOlEbE): socket.io namespace `/realtime` (API hosti),
 * `io(`${API}/realtime`, { auth: { token } })`; ulanishda `connected`, token yo'q/soxta → `error` va server uzadi.
 * Hodisa `notification:new`: aniq qabul qiluvchiga — to'liq inbox qatori (`id`, `title`, `body`, `link` …);
 * rol/broadcast dispatch'da va jim turlarda (oddiy buyurtma holatlari, bekor — 2026-12-20) — `id` va `title` siz
 * signal `{ type, category, priority }`: ro'yxatlar yangilanadi, xabar chiqmaydi.
 *
 * - Kirgan foydalanuvchi uchun ulanadi; logout'da uziladi va qayta urinmaydi; access token yangilansa — yangi
 *   token bilan qayta ulanadi. Server rad etsa (`io server disconnect`) socket.io o'zi qayta ulanmaydi —
 *   cheksiz sikl yo'q; tarmoq uzilsa — o'zi (oraliq bilan) qayta ulanadi.
 * - Hodisalar 400 ms ichida yig'iladi: inbox, sanoq va badge bitta so'rov bilan yangilanadi
 *   (`notificationsInbox.all`); ko'rinib turgan tabda bitta qator — `notify.info` (kaliti push'dagi bilan bir xil,
 *   `elchi-push-<id>`), bir nechta — «N ta yangi bildirishnoma». Past muhimlikdagi (`low`) qator xabar bermaydi.
 *   Bu xabar ochiq turganda kelgan keyingi partiyalar (bitta qator ham) uning soniga QO'SHILADI — xabar u chiqqandan
 *   beri kelgan jami yangi bildirishnomalarni ko'rsatadi (3 + 2 → «5 ta», G6F68ti6 17-band); xabar yopilsa sanoq
 *   boshidan.
 * - Muhim qatorlar (`high` / `critical`) oddiylariga qo'shilib ketmaydi: alohida sariq xabar, bir nechtasi —
 *   «N ta muhim bildirishnoma» (sanash qoidasi o'sha) → qutidagi o'qilmagan muhimlar.
 * - Push bilan takror yo'q: ikkala yo'l ko'rsatilgan xabarlarni umumiy ro'yxatga yozadi (`shownToasts`). Istisno —
 *   pastdagi jiddiy ogohlantirish: yopilguncha turishi shart, shuning uchun push ko'rsatgan bo'lsa ham chiqadi.
 * - Har ulanishda (birinchi ham) inbox yangilanadi — ulanmagan oraliqdagi xabarlar yo'qolmaydi.
 * - Polling zaxira: ulanganda sanoq 5 daqiqada, uzilganda 60 s da (`useUnreadCount`).
 * - Buyurtma hodisasi (`category: "order"`, qatorli yoki signal) — ochiq buyurtma so'rovlari (`["orders"]`: ro'yxat,
 *   holat tablari sonlari va «Qabul va yaratish» badge'i — GaBIPi3Z) shu yig'ish oynasida bir marta yangilanadi.
 * - AI maslahatchining jiddiy ogohlantirishi (`type: "ai.advisor_alert"`, 60PWUbgC; maket `tizim-ai-advisor-messages`
 *   «Jiddiy ogohlantirish · ilova ochiq»): qatorli yoki signal — `overview` va ogohlantirishlar ro'yxatlari shu
 *   oynada bir marta yangilanadi; qatorli hodisa — umumiy «N ta yangi»ga qo'shilmaydi, foydalanuvchi yopguncha
 *   turadigan xabar (`duration: 0`, kalit o'sha `elchi-push-<id>`, «Ochish» → ogohlantirish oynasi); bir oynada bir
 *   nechtasi — bitta «N ta jiddiy ogohlantirish» («Ochish» → faqat jiddiylar ro'yxati). Yashirin
 *   tabda ham chiqadi — u o'zi yopilmaydi, foydalanuvchi qaytganda ko'radi (bu tur uchun push yo'q). Matn va
 *   yangilash — `realtimeAdvisor` (socket bilan birga dinamik). Ogohlantirish o'zgarishi (`ai.advisor.alert_changed`:
 *   ochilish, takror, «Ko'rildi», yopilish, AI izohi tayyor) — inbox'ga tegmaydi: shu oynada yig'ilib, `overview`,
 *   ro'yxatlar va ochiq tafsilot (GET'ning o'z «Ko'rildi»sidan tashqari) bir marta qayta o'qiladi.
 * - Sessiya boshqa qurilmadan yopilsa (Elchi Pochta #3): `auth:session_revoked` `{ session_id, reason }` — joriy
 *   token `sid` iga mos bo'lsa — yoki yopilgan sessiya tokeni bilan ulanish rad etilsa (`error` / `connect_error`
 *   «SESSION_REVOKED») — qurilma joyida chiqadi (`auth/sessionRevoked` → `logoutRevokedSession`, `POST auth/logout`
 *   siz). Socket shu zahoti tinglovchilarsiz uziladi va qayta ulanmaydi (server keyin «io server disconnect» qilsa
 *   ham); boshqa uzilishlar avvalgidek.
 */

type RealtimePayload = Partial<
  Pick<InboxNotification, "id" | "title" | "body" | "link" | "category" | "type" | "priority" | "data">
>;

/** AI maslahatchi hodisalari moduli — socket.io bilan birga dinamik yuklanadi (ilova kirish bo'lagiga kirmaydi). */
type AdvisorModule = typeof import("./realtimeAdvisor");

/** Buyurtma so'rovlari kalit prefiksi (`entities/order` `ORDER_KEY`, holat sonlari ham shu ostida). */
const ORDERS_QUERY_PREFIX = "orders";

/** Bir vaqtda kelgan hodisalarni yig'ish oynasi — bitta so'rov va bitta xabar. */
const BATCH_MS = 400;

/**
 * Buyurtma hodisasidan keyin ochiq ro'yxatlarni yangilash — ko'pi bilan shu oraliqda BIR marta (skan auditi #106).
 * HQ skanerlab qabul qilganda har skan market va logist qurilmalariga hodisa yuboradi; ilgari har biri (400 ms
 * yig'ishdan keyin) butun `orders` so'rovlarini qayta yuklardi — 1 skan/s da market ekrani to'xtovsiz yuklanardi.
 */
export const REALTIME_ORDERS_REFRESH_MS = 3_000;

/** Umumiy xabar («N ta …»): oddiy va muhim qatorlar alohida yig'iladi; ochiq bo'lsa yangi partiya unga qo'shiladi. */
const BATCHES = {
  normal: { toastId: "elchi-realtime-batch", tone: "info", text: "realtime.manyNew", link: "/inbox" },
  important: {
    toastId: "elchi-realtime-important",
    tone: "warning",
    text: "realtime.manyImportant",
    link: "/inbox?important=1&unread=1",
  },
} as const;
type BatchKind = keyof typeof BATCHES;

const isToastOpen = (id: string) => toastStore.getSnapshot().some((toast) => toast.id === id && !toast.closing);

/**
 * NDmZMzCP: ulanish `SESSION_CHECK_UNAVAILABLE` bilan rad etilsa (identity vaqtincha javob bermadi) — chiqish emas,
 * shuncha kutib (+ tasodifiy 0–5 s, hamma qurilma bir soniyada urinmasin) qayta ulanadi.
 */
const SESSION_CHECK_RECONNECT_MS = 15_000;
const SESSION_CHECK_RECONNECT_JITTER_MS = 5_000;

const RealtimeSync = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation("notifications");
  const accessToken = useSelector((state: RootState) => state.user.accessToken);
  const isAuthenticated = useSelector((state: RootState) => state.user.isAuthenticated);
  const { mutate: markRead } = useMarkInboxRead();
  // «Ochish» bosilgan paytdagi manzil: quti ro'yxatida bo'lsa tafsilot filtrlarni saqlaydi (`inboxDetailTarget`).
  const location = useLocation();
  const locationRef = useRef(location);
  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  // Bir vaqtda kelgan hodisalar (masalan bitta buyurtmaning ketma-ket holatlari) BATCH_MS ichida yig'iladi:
  // bitta yangilash so'rovi va bitta xabar (bir nechta bo'lsa — «N ta yangi bildirishnoma»).
  const pendingRef = useRef(new Map<string, RealtimePayload>());
  /** Yig'ish oynasida buyurtma hodisasi keldimi — ro'yxat va sonlar (`["orders"]`) bir marta yangilanadi. */
  const ordersChangedRef = useRef(false);
  /** Yig'ish oynasida AI maslahatchi ogohlantirishi keldimi — `overview` va ro'yxatlar bir marta yangilanadi. */
  const advisorChangedRef = useRef(false);
  /** `realtimeAdvisor` — socket ulanishidan oldin yuklanadi, shuning uchun hodisa kelganda tayyor. */
  const advisorRef = useRef<AdvisorModule | null>(null);
  /** `ai.advisor.alert_changed` yig'ish oynasi: tafsiloti qayta o'qiladigan ogohlantirishlar va taymer. */
  const advisorChangeIdsRef = useRef(new Set<string>());
  const advisorChangeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ordersRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ordersRefreshPendingRef = useRef(false);
  /**
   * Ochiq umumiy xabarda sanalgan qatorlar (`id`): keyingi partiya shu songa qo'shiladi, bir xil `id` ikki marta
   * sanalmaydi. Xabar yopilgan (yoki yopilayotgan) bo'lsa — keyingi partiyada boshidan.
   */
  const batchIdsRef = useRef<Record<BatchKind, Set<string>>>({ normal: new Set(), important: new Set() });

  // Ishlovchi — eng so'nggi `t` / `navigate` bilan; ulanish ular o'zgarganda qayta ochilmaydi.
  const flushRef = useRef<() => void>(() => {});
  useEffect(() => {
    flushRef.current = () => {
      flushTimerRef.current = null;
      const rows = [...pendingRef.current.values()];
      pendingRef.current.clear();
      void queryClient.invalidateQueries({ queryKey: queryKeys.notificationsInbox.all });
      if (ordersChangedRef.current) {
        ordersChangedRef.current = false;
        const refreshOrders = () =>
          void queryClient.invalidateQueries({ queryKey: [ORDERS_QUERY_PREFIX], refetchType: "active" });
        if (ordersRefreshTimerRef.current) {
          // Oraliq ichida — oxirida bitta yangilash (uzluksiz skanda ham har oraliqda bir marta).
          ordersRefreshPendingRef.current = true;
        } else {
          // Birinchi hodisa — darhol (avvalgidek); keyingilari shu oraliqda yig'iladi.
          refreshOrders();
          const closeWindow = () => {
            ordersRefreshTimerRef.current = null;
            if (!ordersRefreshPendingRef.current) return;
            ordersRefreshPendingRef.current = false;
            refreshOrders();
            ordersRefreshTimerRef.current = setTimeout(closeWindow, REALTIME_ORDERS_REFRESH_MS);
          };
          ordersRefreshTimerRef.current = setTimeout(closeWindow, REALTIME_ORDERS_REFRESH_MS);
        }
      }
      const advisor = advisorRef.current;
      if (advisorChangedRef.current) {
        advisorChangedRef.current = false;
        if (advisor) void advisor.refreshAdvisorQueries(queryClient);
      }
      // Jiddiy AI ogohlantirishi — yopilguncha (yashirin tabda ham: o'zi yopilmaydi); bitta — o'zi, bir nechta —
      // bitta umumiy xabar (yopilmaydigan xabarlar `MAX_TOASTS` dan oshib, eskilari jimgina tushib qolmasin).
      let others = rows;
      const open = (row: RealtimePayload, link: string) => {
        markRead({ id: row.id as string, read: true, priority: row.priority });
        navigate(link);
      };
      if (advisor) {
        others = rows.filter((row) => !advisor.isAdvisorAlert(row));
        const alerts = rows.filter((row) => advisor.isAdvisorAlert(row));
        const show = (
          id: string,
          toast: { title: string; description?: string; link: string | null },
          onOpen: (link: string) => void = navigate,
        ) => {
          const link = toInAppLink(toast.link);
          notify.error(toast.title, {
            id,
            description: toast.description,
            duration: 0,
            action: { label: t("push.toastOpen"), onClick: () => onOpen(link) },
          });
        };
        if (alerts.length > 1) {
          const language = i18n.resolvedLanguage ?? i18n.language;
          show(`elchi-advisor-batch-${alerts[0].id}`, advisor.advisorAlertsBatchToast(alerts, t, language));
        } else if (alerts.length === 1) {
          const [alert] = alerts;
          show(`elchi-push-${alert.id}`, advisor.advisorAlertToast(alert, t), (link) => open(alert, link));
        }
        alerts.forEach(markNotificationShown);
      }
      // Yashirin tabda xabar emas (badge baribir yangilanadi).
      if (document.visibilityState !== "visible") return;
      // Push birinchi kelib shu xabarni ko'rsatgan bo'lsa — takror emas (ro'yxat baribir yangilanadi).
      others = others.filter((row) => !wasNotificationShown(row));
      const showRows = (kind: BatchKind, batch: RealtimePayload[]) => {
        if (!batch.length) return;
        const { toastId, tone, text, link } = BATCHES[kind];
        const counted = batchIdsRef.current[kind];
        if (!isToastOpen(toastId)) counted.clear();
        // Bir nechta qator yoki «N ta» xabari hali ochiq (bitta qator ham unga qo'shiladi) — jami son bitta xabarda.
        if (batch.length > 1 || counted.size > 0) {
          for (const row of batch) counted.add(row.id as string);
          notify[tone](t(text, { count: counted.size }), {
            id: toastId,
            action: { label: t("push.toastOpen"), onClick: () => navigate(link) },
          });
        } else {
          const [row] = batch;
          const category = row.category ? t(`category.${row.category}`) : null;
          notify[tone](row.title as string, {
            id: `elchi-push-${row.id}`,
            description: [category, row.body?.trim()].filter(Boolean).join(" · ") || undefined,
            // (2026-12-21) «Ochish» — SHU xabar (`/inbox/:id`: to'liq matn, o'qilgan bo'ladi; havolaga o'tish — u yerda).
            action: {
              label: t("push.toastOpen"),
              onClick: () => {
                const target = row.id ? inboxDetailTarget(String(row.id), locationRef.current) : null;
                if (target) navigate(target.to, { state: target.state });
                else navigate(toInAppLink(row.link));
              },
            },
          });
        }
        batch.forEach(markNotificationShown);
      };
      // Muhimi oxirida: joy yetmasa eng eski xabar yopiladi — u oddiysi bo'lsin.
      showRows("normal", others.filter((row) => !isImportantPriority(row.priority)));
      showRows("important", others.filter((row) => isImportantPriority(row.priority)));
    };
  }, [i18n, markRead, navigate, queryClient, t]);

  // rWdLuoP3: smena va kassa kartasi hodisasi — ochiq kassa sahifalari yangilanadi; avtomatik yopilganda xabar.
  // Ishlovchi modul socket bilan birga dinamik yuklanadi (`realtimeFinance`) — eng so'nggi `t` ref orqali.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const handleNotification = useRef((payload: RealtimePayload) => {
    // Signal (`id` / `title` yo'q) va past muhimlik — faqat yangilash; qolgan qatorlar — xabar uchun (bir xil `id`
    // bir marta).
    if (payload.id && payload.title && payload.priority !== "low") pendingRef.current.set(payload.id, payload);
    if (payload.category === "order") ordersChangedRef.current = true;
    if (advisorRef.current?.isAdvisorAlert(payload)) advisorChangedRef.current = true;
    if (!flushTimerRef.current)
      flushTimerRef.current = setTimeout(() => flushRef.current(), BATCH_MS);
  }).current;

  // Ogohlantirish o'zgarishi — tekshiruvda bir nechtasi birga keladi: `BATCH_MS` ichida bitta yangilash; inbox emas.
  const handleAdvisorChanged = useRef((payload: unknown) => {
    const advisor = advisorRef.current;
    const change = advisor?.readAdvisorAlertChange(payload);
    if (!advisor || !change) return;
    if (change.refetchDetail) advisorChangeIdsRef.current.add(change.alertId);
    if (advisorChangeTimerRef.current) return;
    advisorChangeTimerRef.current = setTimeout(() => {
      advisorChangeTimerRef.current = null;
      const ids = [...advisorChangeIdsRef.current];
      advisorChangeIdsRef.current.clear();
      void advisor.refreshAdvisorQueries(queryClient, ids);
    }, BATCH_MS);
  }).current;

  useEffect(
    () => () => {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      if (ordersRefreshTimerRef.current) {
        clearTimeout(ordersRefreshTimerRef.current);
        ordersRefreshTimerRef.current = null;
      }
      if (advisorChangeTimerRef.current) clearTimeout(advisorChangeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!isAuthenticated || !accessToken) return;
    let socket: Socket | null = null;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    // Kutubxona faqat kirgandan keyin yuklanadi — kirish sahifasi va birinchi yuklanish og'irlashmaydi.
    // Token `auth` da ketadi (cookie kerak emas — `withCredentials` yo'q).
    void Promise.all([import("socket.io-client"), import("./realtimeFinance"), import("./realtimeAdvisor")])
      .then(([{ io }, finance, advisor]) => {
        if (cancelled) return;
        advisorRef.current = advisor;
        // WebSocket birinchi (kam so'rov, Cloudflare qo'llaydi); to'silgan tarmoqda polling'ga o'tadi.
        const client = io(realtimeUrl(BASE_URL), {
          auth: { token: accessToken },
          transports: ["websocket", "polling"],
          tryAllTransports: true,
        });
        socket = client;
        // Shu socketning sessiyasi yopildi — kanal shu zahoti yopiladi (chiqish — `auth/sessionRevoked`):
        // tinglovchilarsiz (keyingi «io server disconnect» yopilgan token bilan sanoq so'rovini yubormaydi) va
        // qayta urinishsiz (`disconnect()` — socket.io qayta ulanmaydi).
        const closeRevoked = () => {
          setRealtimeConnected(false);
          logRealtime("sessiya yopildi — kanal yopiladi");
          client.removeAllListeners();
          client.disconnect();
        };
        // Sessiya tekshiruvi vaqtincha ishlamadi — server rad etib uzadi (socket.io o'zi qayta urinmaydi): kechiktirib
        // qo'lda ulanish. Bir vaqtda faqat bitta taymer.
        let sessionCheckFailed = false;
        const reconnectLater = () => {
          if (reconnectTimer || cancelled) return;
          logRealtime("sessiyani tekshirib bo'lmadi — keyinroq qayta ulanadi");
          reconnectTimer = setTimeout(
            () => {
              reconnectTimer = null;
              if (!cancelled && !client.connected) client.connect();
            },
            SESSION_CHECK_RECONNECT_MS + Math.floor(Math.random() * SESSION_CHECK_RECONNECT_JITTER_MS),
          );
        };
        client.on(SESSION_REVOKED_EVENT, (payload: unknown) => {
          if (handleSessionRevokedEvent(payload)) closeRevoked();
          else logRealtime("boshqa sessiya hodisasi — e'tiborsiz", payload);
        });
        client.on("connect", () => {
          setRealtimeConnected(true);
          logRealtime("ulandi");
          // Har ulanishda (birinchi, token yangilangach, tarmoq qaytgach): ulanmagan oraliqda kelgan xabarlar ro'yxat
          // va badge'ga tushsin; so'rov yangilangach polling oralig'i ham darhol 5 daqiqaga o'tadi.
          void queryClient.invalidateQueries({ queryKey: queryKeys.notificationsInbox.all });
        });
        client.on("connected", (info: unknown) => logRealtime("server tasdiqladi", info));
        client.on("disconnect", (reason) => {
          setRealtimeConnected(false);
          logRealtime("uzildi", reason);
          if (reason === "io server disconnect" && sessionCheckFailed) {
            sessionCheckFailed = false;
            reconnectLater();
          }
          // Uzilish oralig'ida kelgan xabarlar o'tib ketmasin — sanoq darhol so'raladi, keyin 60 s polling.
          void queryClient.invalidateQueries({
            queryKey: queryKeys.notificationsInbox.unreadCount,
          });
        });
        client.on("connect_error", (error) => {
          setRealtimeConnected(false);
          logRealtime(
            client.active ? "ulanib bo'lmadi, qayta urinadi" : "ulanish rad etildi",
            error.message,
          );
          // Yopilgan sessiya tokeni bilan qayta ulanish rad etildi — qayta urinish emas, chiqish.
          if (handleSessionRevokedSocketError(error)) closeRevoked();
          else if (!client.active && isSessionCheckUnavailableSocketError(error)) reconnectLater();
        });
        client.on("error", (error: unknown) => {
          logRealtime("server xatosi", error);
          if (handleSessionRevokedSocketError(error)) closeRevoked();
          else if (isSessionCheckUnavailableSocketError(error)) sessionCheckFailed = true;
        });
        client.on("notification:new", (payload: RealtimePayload) =>
          handleNotification(payload ?? {}),
        );
        client.on(advisor.ADVISOR_CHANGED_EVENT, (payload: unknown) => handleAdvisorChanged(payload));
        for (const event of finance.FINANCE_EVENTS) {
          client.on(event, (payload: unknown) => finance.handleFinanceEvent(queryClient, tRef.current, event, payload));
        }
      })
      // Bo'lak yuklanmasa (tarmoq, eski deploy) — jonli kanal o'chiq qoladi, 60 s polling ishlayveradi.
      .catch((error: unknown) => logRealtime("kutubxona yuklanmadi", error));

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
      }
      setRealtimeConnected(false);
    };
  }, [accessToken, handleAdvisorChanged, handleNotification, isAuthenticated, queryClient]);

  return null;
};

export default RealtimeSync;
