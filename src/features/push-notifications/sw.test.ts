import { afterEach, describe, expect, it, vi } from "vitest";
import swSource from "../../../public/sw.js?raw";

/**
 * public/sw.js (QgqO0CdZ, davC9QOX) — soxta Service Worker muhitida bajariladi.
 */
type Listener = (event: Record<string, unknown>) => void;

const loadWorker = (clients: Array<Record<string, unknown>> = [], userAgent?: string) => {
  const listeners = new Map<string, Listener>();
  const self = {
    location: { origin: "https://admin.elchipochta.uz" },
    navigator: userAgent ? { userAgent } : undefined,
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: vi.fn(),
    registration: {
      showNotification: vi.fn(() => Promise.resolve()),
      pushManager: { subscribe: vi.fn(() => Promise.resolve({ endpoint: "https://push/new" })) },
    },
    clients: {
      matchAll: vi.fn(() => Promise.resolve(clients)),
      claim: vi.fn(() => Promise.resolve()),
      openWindow: vi.fn(() => Promise.resolve(null)),
    },
  };
  new Function("self", swSource)(self);

  /** Hodisani yuborib, `waitUntil` ga berilgan va'dani kutadi. */
  const dispatch = async (type: string, event: Record<string, unknown> = {}) => {
    let pending: Promise<unknown> = Promise.resolve();
    listeners.get(type)?.({ ...event, waitUntil: (p: Promise<unknown>) => (pending = p) });
    await pending;
  };
  const pushEvent = (payload: unknown) => ({ data: { json: () => payload, text: () => "" } });

  return { self, listeners, dispatch, pushEvent };
};

const payload = {
  id: "7",
  title: "Yangi buyurtma",
  body: "#EL-100081",
  link: "/orders/7",
  tag: "notification-7",
};

const ORIGIN = "https://admin.elchipochta.uz";
const tab = (over: Record<string, unknown> = {}) => ({
  url: `${ORIGIN}/`,
  visibilityState: "visible",
  focused: true,
  postMessage: vi.fn(),
  ...over,
});
const UA = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36",
  android: "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36",
  firefox: "Mozilla/5.0 (Windows NT 10.0; rv:131.0) Gecko/20100101 Firefox/131.0",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/129.0 Mobile/15E148 Safari/604.1",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
};

describe("public/sw.js", () => {
  it("declares SW_VERSION on the first line and has NO fetch handler (nothing is cached)", () => {
    expect(swSource.split("\n")[0]).toMatch(/^const SW_VERSION = "[^"]+";$/);
    const { listeners } = loadWorker();
    expect([...listeners.keys()].sort()).toEqual(
      ["activate", "install", "notificationclick", "push", "pushsubscriptionchange"].sort(),
    );
    expect(listeners.has("fetch")).toBe(false);
  });

  it("activates the new version at once (skipWaiting + clients.claim)", async () => {
    const { self, dispatch } = loadWorker();
    await dispatch("install");
    await dispatch("activate");
    expect(self.skipWaiting).toHaveBeenCalled();
    expect(self.clients.claim).toHaveBeenCalled();
  });

  it("shows a system notification when no tab is visible", async () => {
    const hidden = { visibilityState: "hidden", postMessage: vi.fn(), url: "https://admin.elchipochta.uz/" };
    const { self, dispatch, pushEvent } = loadWorker([hidden]);

    await dispatch("push", pushEvent(payload));

    expect(self.registration.showNotification).toHaveBeenCalledWith("Yangi buyurtma", {
      body: "#EL-100081",
      tag: "notification-7",
      renotify: false,
      icon: "/icon-192.png",
      badge: "/push-badge-96.png",
      data: { link: "/orders/7", id: "7" },
    });
    expect(hidden.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "elchi:push", shown: true }));
  });

  it("two-message barrier: a visible AND focused tab gets a NORMAL message in-app, no system notification", async () => {
    const visible = tab();
    const { self, dispatch, pushEvent } = loadWorker([visible], UA.chrome);

    await dispatch("push", pushEvent({ ...payload, priority: "NORMAL" }));

    expect(self.registration.showNotification).not.toHaveBeenCalled();
    expect(visible.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "elchi:push", payload: { ...payload, priority: "NORMAL" }, shown: false }),
    );
  });

  it("⭐ tab ko'rinib turibdi, lekin odam boshqa oynada (fokus yo'q) — tizim bildirishnomasi chiqadi", async () => {
    const aside = tab({ focused: false });
    const { self, dispatch, pushEvent } = loadWorker([aside], UA.chrome);
    await dispatch("push", pushEvent(payload));
    expect(self.registration.showNotification).toHaveBeenCalledTimes(1);
    expect(aside.postMessage).toHaveBeenCalledWith(expect.objectContaining({ shown: true }));
  });

  it.each(["HIGH", "high", "CRITICAL"])(
    "⭐ %s — fokusdagi tabda ham tizim bildirishnomasi (ovoz bilan), ilovaga «toast kerak emas»",
    async (priority) => {
      const visible = tab();
      const { self, dispatch, pushEvent } = loadWorker([visible], UA.chrome);
      await dispatch("push", pushEvent({ ...payload, priority }));
      expect(self.registration.showNotification).toHaveBeenCalledWith(
        "Yangi buyurtma",
        expect.objectContaining({ renotify: true, data: { link: "/orders/7", id: "7", priority } }),
      );
      expect(visible.postMessage).toHaveBeenCalledWith(expect.objectContaining({ shown: true }));
    },
  );

  it.each([
    ["iphone", true],
    ["iphoneChrome", true],
    ["macSafari", true],
    ["android", false],
    ["chrome", false],
    ["firefox", false],
  ] as const)("%s, fokusdagi tab, oddiy xabar → tizim bildirishnomasi: %s (Safari jim push uchun obunani uzadi)", async (agent, shown) => {
    const { self, dispatch, pushEvent } = loadWorker([tab()], UA[agent]);
    await dispatch("push", pushEvent(payload));
    expect(self.registration.showNotification).toHaveBeenCalledTimes(shown ? 1 : 0);
  });

  it("kunlik bekor xulosasi eskisini almashtirganda ham ovoz beradi; `tag` yo'q bo'lsa `renotify` yo'q (brauzer xatosi)", async () => {
    const { self, dispatch, pushEvent } = loadWorker([]);
    await dispatch("push", pushEvent({ ...payload, type: "order.cancel_daily_digest", tag: "cancel_daily:5:2026-12-20" }));
    await dispatch("push", pushEvent({ ...payload, priority: "HIGH", tag: null }));
    const options = self.registration.showNotification.mock.calls.map((call) => (call as unknown[])[1]);
    expect(options[0]).toMatchObject({ tag: "cancel_daily:5:2026-12-20", renotify: true });
    expect(options[1]).toMatchObject({ tag: undefined, renotify: false });
  });

  it("sarlavhasiz push ham ko'rinadi — jim qolmaydi", async () => {
    const { self, dispatch, pushEvent } = loadWorker([]);
    await dispatch("push", pushEvent({ id: "8", body: "Matn" }));
    expect(self.registration.showNotification).toHaveBeenCalledWith("Elchi Pochta", expect.objectContaining({ body: "Matn" }));
  });

  describe("bosilganda", () => {
    afterEach(() => vi.useRealTimers());
    type Posted = { message: Record<string, unknown>; ports: MessagePort[] };
    /** Ochiq tab: `answers` — ilova `elchi:open` ga javob beradimi. */
    const openTab = (answers: boolean, over: Record<string, unknown> = {}) => {
      const posted: Posted[] = [];
      const client: Record<string, unknown> = tab({
        navigate: vi.fn(() => Promise.resolve(null)),
        postMessage: vi.fn((message: Record<string, unknown>, ports: MessagePort[]) => {
          posted.push({ message, ports });
          if (answers) ports[0].postMessage({ ok: true });
        }),
        ...over,
      });
      client.focus = vi.fn(() => Promise.resolve(client));
      return { client, posted };
    };
    const click = (data: unknown) => ({ notification: { close: vi.fn(), data } });

    it("⭐ ochiq ilova sahifani o'zi ochadi — to'liq qayta yuklash (`navigate`) yo'q", async () => {
      const { client, posted } = openTab(true);
      const { self, dispatch } = loadWorker([client]);
      const event = click({ link: "/orders/7?tab=log", id: "7", priority: "high" });

      await dispatch("notificationclick", event);

      expect(event.notification.close).toHaveBeenCalled();
      expect(client.focus).toHaveBeenCalled();
      // Ilova `id` bo'yicha xabarni ochadi (`/inbox/7`); `link` — xabarning o'z havolasi (eski versiyadagi ilova uchun).
      expect(posted[0].message).toEqual({ type: "elchi:open", link: "/orders/7?tab=log", id: "7", priority: "high" });
      expect(client.navigate).not.toHaveBeenCalled();
      expect(self.clients.openWindow).not.toHaveBeenCalled();
    });

    it("ilova 1 soniyada javob bermasa (eski versiyadagi tab) — o'sha tab xabarning o'ziga (`/inbox/:id`) yuklanadi", async () => {
      vi.useFakeTimers();
      const { client } = openTab(false);
      const { self, dispatch } = loadWorker([client]);
      const done = dispatch("notificationclick", click({ link: "/orders/7", id: "7" }));
      await vi.advanceTimersByTimeAsync(999);
      expect(client.navigate).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await done;
      expect(client.navigate).toHaveBeenCalledWith(`${ORIGIN}/inbox/7`);
      expect(self.clients.openWindow).not.toHaveBeenCalled();
    });

    it("2026-12-21: ilova yopiq — yangi oyna xabarning o'zida (`/inbox/:id`), havolada emas; `id` kodlanadi", async () => {
      const { self, dispatch } = loadWorker([]);
      await dispatch("notificationclick", click({ link: "/orders/7", id: "a/b 7" }));
      expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/inbox/a%2Fb%207`);
    });

    it("2026-12-21: `id` siz xabar — havolaning o'zi (tashqi havola baribir `/inbox`)", async () => {
      const { self, dispatch } = loadWorker([]);
      await dispatch("notificationclick", click({ link: "/orders/7", id: "" }));
      expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/orders/7`);
    });

    it("bir nechta tab — odam ishlayotgani (fokusdagi) tanlanadi", async () => {
      const behind = openTab(true, { visibilityState: "hidden", focused: false });
      const current = openTab(true);
      const { dispatch } = loadWorker([behind.client, current.client]);
      await dispatch("notificationclick", click({ link: "/orders/7" }));
      expect(current.posted).toHaveLength(1);
      expect(behind.posted).toHaveLength(0);
    });

    it("tabni boshqarib bo'lmasa — yangi oyna", async () => {
      const { client } = openTab(false);
      client.focus = vi.fn(() => Promise.reject(new Error("not allowed")));
      const { self, dispatch } = loadWorker([client]);
      await dispatch("notificationclick", click({ link: "/orders/7", id: "7" }));
      expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/inbox/7`);
    });
  });

  it("click opens a new window (default /inbox) when the app is closed", async () => {
    const { self, dispatch } = loadWorker([]);
    await dispatch("notificationclick", { notification: { close: vi.fn(), data: {} } });
    expect(self.clients.openWindow).toHaveBeenCalledWith("https://admin.elchipochta.uz/inbox");
  });

  it.each([
    "https://evil.example/phish",
    "//evil.example/phish",
    "javascript:alert(1)",
    "https://admin.elchipochta.uz.evil.example/orders/7",
  ])("click on a foreign link %s opens /inbox of our origin instead (KwodkKWY P2)", async (link) => {
    const { self, dispatch } = loadWorker([]);
    await dispatch("notificationclick", { notification: { close: vi.fn(), data: { link } } });
    expect(self.clients.openWindow).toHaveBeenCalledWith("https://admin.elchipochta.uz/inbox");
  });

  it("an absolute link to our own origin is kept", async () => {
    const { self, dispatch } = loadWorker([]);
    await dispatch("notificationclick", {
      notification: { close: vi.fn(), data: { link: "https://admin.elchipochta.uz/orders/7?tab=log" } },
    });
    expect(self.clients.openWindow).toHaveBeenCalledWith("https://admin.elchipochta.uz/orders/7?tab=log");
  });

  it("a tab of a look-alike origin is not reused — a new window of our origin is opened", async () => {
    const navigate = vi.fn(() => Promise.resolve(null));
    const lookAlike = { url: "https://admin.elchipochta.uz.evil.example/", focus: vi.fn(), navigate };
    const { self, dispatch } = loadWorker([lookAlike]);
    await dispatch("notificationclick", { notification: { close: vi.fn(), data: { link: "/orders/7" } } });
    expect(navigate).not.toHaveBeenCalled();
    expect(self.clients.openWindow).toHaveBeenCalledWith("https://admin.elchipochta.uz/orders/7");
  });

  it("pushsubscriptionchange re-subscribes with the old key and tells open tabs to sync", async () => {
    const tab = { postMessage: vi.fn(), url: "https://admin.elchipochta.uz/" };
    const { self, dispatch } = loadWorker([tab]);
    const key = new Uint8Array([1, 2, 3]);

    await dispatch("pushsubscriptionchange", { oldSubscription: { options: { applicationServerKey: key } } });

    expect(self.registration.pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    expect(tab.postMessage).toHaveBeenCalledWith({ type: "elchi:push-subscription-changed" });
  });
});
