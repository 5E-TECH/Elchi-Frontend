import { vi } from "vitest";

/**
 * jsdom'da Web Push API yo'q — testlar uchun soxta brauzer muhiti:
 * Notification, PushManager, navigator.serviceWorker va obuna.
 */
export interface PushEnvOptions {
  permission?: NotificationPermission;
  /** requestPermission() natijasi. */
  answer?: NotificationPermission;
  /** Qurilmada allaqachon obuna bor. */
  subscribed?: boolean;
  /** SW ro'yxatdan o'tganmi (dev rejimda yo'q). */
  registered?: boolean;
  /** SW allaqachon ishlayaptimi; `false` — hali o'rnatilmoqda, `activate()` chaqirilguncha. */
  active?: boolean;
  /** Mavjud obuna qaysi VAPID kalit (bayt) bilan ochilgan; berilmasa brauzer kalitni aytmaydi. */
  subscribedKey?: Uint8Array<ArrayBuffer>;
}

export const fakeSubscription = (
  endpoint = "https://fcm.googleapis.com/fcm/send/device-1",
  applicationServerKey?: Uint8Array<ArrayBuffer>,
) => ({
  endpoint,
  options: { userVisibleOnly: true, applicationServerKey: applicationServerKey?.buffer ?? null },
  toJSON: () => ({ endpoint, keys: { p256dh: "BNcR-p256dh", auth: "tBHI-auth" } }),
  unsubscribe: vi.fn(() => Promise.resolve(true)),
});

export type FakeSubscription = ReturnType<typeof fakeSubscription>;

export const installPushEnv = ({
  permission = "default",
  answer = "granted",
  subscribed = false,
  registered = true,
  active = true,
  subscribedKey,
}: PushEnvOptions = {}) => {
  let current: FakeSubscription | null = null;
  /** Brauzerdagidek: `unsubscribe()` dan keyin qurilmada obuna qolmaydi. */
  const hold = (subscription: FakeSubscription) => {
    subscription.unsubscribe.mockImplementation(() => {
      if (current === subscription) current = null;
      return Promise.resolve(true);
    });
    current = subscription;
    return subscription;
  };
  if (subscribed || subscribedKey) hold(fakeSubscription(undefined, subscribedKey));
  const listeners = new Map<string, Set<(event: MessageEvent) => void>>();

  const notification = {
    permission,
    requestPermission: vi.fn(() => {
      notification.permission = answer;
      return Promise.resolve(answer);
    }),
  };

  const pushManager = {
    getSubscription: vi.fn(() => Promise.resolve(current)),
    subscribe: vi.fn((options?: { applicationServerKey?: Uint8Array<ArrayBuffer> }) =>
      Promise.resolve(
        hold(fakeSubscription("https://fcm.googleapis.com/fcm/send/new-device", options?.applicationServerKey)),
      ),
    ),
  };
  const registration = { pushManager, active: active ? {} : null };
  let markReady: (value: typeof registration) => void = () => undefined;
  const ready = new Promise<typeof registration>((resolve) => {
    markReady = resolve;
  });
  if (active) markReady(registration);

  const serviceWorker = {
    ready,
    getRegistration: vi.fn(() => Promise.resolve(registered ? registration : undefined)),
    addEventListener: vi.fn((type: string, fn: (event: MessageEvent) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: (event: MessageEvent) => void) => {
      listeners.get(type)?.delete(fn);
    }),
  };

  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("PushManager", function PushManager() {});
  vi.stubGlobal("isSecureContext", true);
  Object.defineProperty(navigator, "serviceWorker", { value: serviceWorker, configurable: true });

  return {
    notification,
    pushManager,
    serviceWorker,
    get subscription() {
      return current;
    },
    /** SW o'rnatilib bo'ldi. */
    activate: () => {
      registration.active = {};
      markReady(registration);
    },
    /** SW'dan ilovaga xabar (postMessage) — `message` tinglovchilariga; `port` — javob kanali. */
    emitMessage: (data: unknown, port?: { postMessage: (message: unknown) => void }) =>
      listeners.get("message")?.forEach((fn) => fn({ data, ports: port ? [port] : [] } as unknown as MessageEvent)),
  };
};

export const uninstallPushEnv = () => {
  vi.unstubAllGlobals();
  // navigator.serviceWorker jsdom'da umuman yo'q — o'chirib, asl holatga qaytaramiz.
  delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
};
