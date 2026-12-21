const SW_VERSION = "2026-12-21.3";

/*
 * Elchi Web Push Service Worker (QgqO0CdZ, davC9QOX).
 *
 * ATAYLAB public/ ichida: Vite uni dist/sw.js ga hash'siz nusxalaydi, scope "/"
 * bo'ladi. src/ ga ko'chirilsa /assets/sw-<hash>.js ga chiqadi va scope
 * /assets/ ga qisqarib, butun sayt uchun push ishlamaydi.
 *
 * FAQAT 3 hodisa (o'rnatilishdan tashqari): push, notificationclick, pushsubscriptionchange.
 * `fetch` handleri va navigatsiya/asset KESHLASH YO'Q — SW ilova fayllariga
 * tegmaydi, eski bundle'da qotib qolish xavfi yo'q.
 *
 * O'zgartirganda SW_VERSION ni oshiring: brauzer sw.js baytlari o'zgarganini
 * ko'rib yangi versiyani o'rnatadi, skipWaiting + clients.claim uni darhol
 * faollashtiradi.
 */

const DEFAULT_LINK = "/inbox";
const DEFAULT_TITLE = "Elchi Pochta";
/** Bosilgan bildirishnomaga ochiq ilova shuncha ichida javob bermasa — sahifani SW o'zi ochadi. */
const OPEN_ACK_MS = 1000;
/** Kunlik bekor xulosasi: guruhi bitta, yangisi eskisini almashtiradi — lekin baribir ovoz bersin. */
const DAILY_DIGEST_TYPE = "order.cancel_daily_digest";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

const parsePayload = (event) => {
  if (!event.data) return null;
  try {
    return event.data.json();
  } catch {
    return { title: event.data.text() };
  }
};

const windowClients = () =>
  self.clients.matchAll({ type: "window", includeUncontrolled: true });

/**
 * Safari (iPhone, iPad, Mac): har push KO'RINADIGAN bildirishnoma berishi shart — bir necha marta jim qolsa brauzer
 * obunani o'zi bekor qiladi va xabarlar butunlay to'xtaydi. Chrome ham WebKit deb yozadi, shuning uchun ayiriladi;
 * iPhone'dagi Chrome (`CriOS`) — aslida Safari, u shu yerda qoladi.
 */
const mustAlwaysShow = () => {
  const agent = (self.navigator && self.navigator.userAgent) || "";
  return /AppleWebKit\//.test(agent) && !/Chrome|Chromium|Android/.test(agent);
};

const isImportant = (payload) => /^(high|critical)$/i.test(payload.priority || "");

self.addEventListener("push", (event) => {
  const payload = parsePayload(event);
  if (!payload) return;
  payload.title = payload.title || DEFAULT_TITLE;

  event.waitUntil(
    windowClients().then((clients) => {
      // IKKI-XABAR TO'SIG'I: odam ilovada ishlab turgan bo'lsa (tab ko'rinadi VA fokusda) oddiy xabar faqat ilova
      // ichida chiqadi. Tab shunchaki ko'rinib turgan bo'lsa (ikkinchi monitor, yonma-yon oyna) yoki xabar muhim
      // bo'lsa — tizim bildirishnomasi; `shown` ilovaga aytadi: toast kerak emas.
      const inUse = clients.some((client) => client.visibilityState === "visible" && client.focused);
      const shown = mustAlwaysShow() || isImportant(payload) || !inUse;

      // Ochiq tablar qo'ng'iroqchani darhol yangilaydi.
      clients.forEach((client) =>
        client.postMessage({ type: "elchi:push", payload, shown, version: SW_VERSION }),
      );
      if (!shown) return;

      return self.registration.showNotification(payload.title, {
        body: payload.body || undefined,
        tag: payload.tag || undefined,
        // Bir xil `tag` eskisini jim almashtiradi — muhim xabar va kunlik xulosa qaytadan ovoz beradi.
        // `tag` siz `renotify` — brauzer xatosi.
        renotify: Boolean(payload.tag) && (isImportant(payload) || payload.type === DAILY_DIGEST_TYPE),
        icon: "/icon-192.png",
        // Android holat satridagi kichik belgi faqat shaffoflikdan chiziladi: rangli to'liq kvadrat (favicon)
        // oq to'rtburchak bo'lib qoladi. Shuning uchun alohida oq belgi, foni shaffof.
        badge: "/push-badge-96.png",
        data: { link: payload.link || DEFAULT_LINK, id: payload.id, priority: payload.priority },
      });
    }),
  );
});

const isSameOrigin = (url) => {
  try {
    return new URL(url).origin === self.location.origin;
  } catch {
    return false;
  }
};

/**
 * Bildirishnoma havolasi FAQAT o'z origin'imizda ochiladi (KwodkKWY P2): payload'dagi absolyut tashqi URL
 * (`https://boshqa-sayt/...`, `//boshqa-sayt`, `javascript:`) — fishing/ochiq yo'naltirish o'rniga `/inbox`.
 */
const resolveLink = (link) => {
  try {
    const target = new URL(typeof link === "string" && link ? link : DEFAULT_LINK, self.location.origin);
    if (target.origin === self.location.origin) return target.href;
  } catch {
    // Buzilgan havola — sukut.
  }
  return new URL(DEFAULT_LINK, self.location.origin).href;
};

/**
 * Bosilganda ochiladigan sahifa (2026-12-21, ega: «bosib o'zini to'liq o'qib bo'lmayapti»): `id` bo'lsa — SHU xabar
 * (`/inbox/:id`: to'liq matn, o'qilgan bo'ladi, havolaga o'tish — u yerdagi tugma); bo'lmasa — havola (o'z origin'imiz),
 * u ham bo'lmasa — `/inbox`.
 */
const clickTarget = (data) =>
  data.id != null && data.id !== ""
    ? new URL(`${DEFAULT_LINK}/${encodeURIComponent(String(data.id))}`, self.location.origin).href
    : resolveLink(data.link);

/**
 * Ochiq ilovadan sahifani O'ZI ochishini so'raydi (`PushSync`): to'liq qayta yuklash yo'q — yozilayotgan forma
 * yo'qolmaydi. Ilova `id` bo'yicha xabarni ochadi; `link` — xabarning o'z havolasi (`id` siz xabar va eski versiyadagi
 * ilova uchun). Javob `MessageChannel` orqali; jim qolsa (eski versiyadagi tab, kirish sahifasi) — `false`.
 */
const openInApp = (client, link, { id, priority }) =>
  new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), OPEN_ACK_MS);
    channel.port1.onmessage = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const { pathname, search, hash } = new URL(link);
    client.postMessage({ type: "elchi:open", link: pathname + search + hash, id, priority }, [channel.port2]);
  });

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = clickTarget(data);

  event.waitUntil(
    windowClients().then((clients) => {
      const tabs = clients.filter((client) => isSameOrigin(client.url));
      // Bir nechta tab bo'lsa — odam ishlayotgani.
      const tab =
        tabs.find((client) => client.focused) ||
        tabs.find((client) => client.visibilityState === "visible") ||
        tabs[0];
      if (!tab) return self.clients.openWindow(target);
      return tab
        .focus()
        .then((focused) => {
          const client = focused || tab;
          // navigate() faqat shu SW boshqarayotgan tabda ishlaydi — bo'lmasa yangi oyna.
          return openInApp(client, resolveLink(data.link), data).then((opened) => opened || client.navigate(target));
        })
        .catch(() => self.clients.openWindow(target));
    }),
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  // Brauzer obunani almashtirdi (muddati tugadi / kalit yangilandi). SW'da
  // token yo'q, shuning uchun serverga ilova yuboradi: qayta obuna bo'lamiz
  // va ochiq tablarga aytamiz; tab yo'q bo'lsa ilova keyingi ochilishda
  // joriy obunani serverga sinxronlaydi (subscribe idempotent).
  const options = event.oldSubscription && event.oldSubscription.options;
  event.waitUntil(
    (options && options.applicationServerKey
      ? self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: options.applicationServerKey,
        })
      : Promise.resolve(null)
    )
      .catch(() => null)
      .then(() => windowClients())
      .then((clients) =>
        clients.forEach((client) => client.postMessage({ type: "elchi:push-subscription-changed" })),
      ),
  );
});
