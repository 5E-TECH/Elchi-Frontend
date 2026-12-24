import { afterEach, describe, expect, it, vi } from "vitest";
import { installPushEnv, uninstallPushEnv } from "../test/pushEnv";
import { getReadyRegistration, SW_READY_TIMEOUT_MS } from "./pushClient";
import {
  registerServiceWorker,
  resetServiceWorkerRegistrationState,
  serviceWorkerFailure,
  SW_URL,
} from "./swRegistration";

/** `register()` — brauzer skriptni ololmadi (ichki brauzer oynasi, shaxsiy rejim, siyosat). */
const failingContainer = (message = "An unknown error occurred when fetching the script.") =>
  ({
    register: vi.fn(() => Promise.reject(new TypeError(message))),
  }) as unknown as ServiceWorkerContainer;

describe("swRegistration — SW ro'yxatdan o'tmasa push 20 s kutmaydi", () => {
  afterEach(() => {
    resetServiceWorkerRegistrationState();
    uninstallPushEnv();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("muvaffaqiyat: /sw.js butun sayt doirasida, xato yo'q", async () => {
    const registration = { scope: "/" } as unknown as ServiceWorkerRegistration;
    const container = { register: vi.fn(() => Promise.resolve(registration)) } as unknown as ServiceWorkerContainer;
    await expect(registerServiceWorker(container)).resolves.toBe(registration);
    expect(container.register).toHaveBeenCalledWith(SW_URL, { scope: "/" });
    expect(serviceWorkerFailure()).toBeNull();
  });

  it("⭐ yiqilish: sabab saqlanadi va konsolda tushunarli ogohlantirish (xato emas)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(registerServiceWorker(failingContainer())).resolves.toBeNull();

    expect(serviceWorkerFailure()?.message).toContain("fetching the script");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("push bildirishnomalar ishlamaydi");
    expect(String(warn.mock.calls[0][0])).toContain("TypeError: An unknown error occurred");
    expect(error).not.toHaveBeenCalled();
  });

  it("⭐ PROD: ro'yxatdan o'tish yiqilgan — push sozlanishi DARHOL `null` («Bu brauzerda mavjud emas»), 20 s emas", async () => {
    vi.stubEnv("PROD", true);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.useFakeTimers();
    installPushEnv({ registered: false, active: false });
    await registerServiceWorker(failingContainer());

    await expect(getReadyRegistration()).resolves.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("⭐ PROD: SW kutilayotganda ro'yxatdan o'tish yiqilsa — kutish shu zahoti tugaydi", async () => {
    vi.stubEnv("PROD", true);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.useFakeTimers();
    installPushEnv({ registered: false, active: false });

    const pending = getReadyRegistration();
    await vi.advanceTimersByTimeAsync(1_000);
    await registerServiceWorker(failingContainer());

    await expect(pending).resolves.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("PROD: yiqilish bo'lmasa — avvalgidek kutiladi va vaqtida tayyor bo'lmasa xato", async () => {
    vi.stubEnv("PROD", true);
    vi.useFakeTimers();
    installPushEnv({ registered: false, active: false });

    const failure = expect(getReadyRegistration()).rejects.toThrow("service-worker-not-ready");
    await vi.advanceTimersByTimeAsync(SW_READY_TIMEOUT_MS);
    await failure;
  });

  it("oldingi ochilishdan ishlayotgan SW bor — yangilanish yiqilsa ham push u bilan ishlaydi", async () => {
    vi.stubEnv("PROD", true);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    installPushEnv({ registered: true, active: true });
    await registerServiceWorker(failingContainer());

    await expect(getReadyRegistration()).resolves.not.toBeNull();
  });
});
