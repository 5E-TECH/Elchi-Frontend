import { act, screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { onlineManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import type { AppSettings } from "../../../entities/settings";
import { markNotificationShown, resetShownNotifications, wasNotificationShown } from "../../../entities/notification-inbox/lib/shownToasts";
import { readPushChoice, writePushChoice } from "../lib/deviceChoice";
import { installPushEnv, uninstallPushEnv } from "../test/pushEnv";
import PushPermissionButton from "./PushPermissionButton";
import PushSync from "./PushSync";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../../shared/api/api", () => ({ api }));
vi.mock("../../../shared/api/instance", () => ({ api }));

/** Hisob sozlamasi (`notifications.push`) — belgidan oldingi holat; `undefined` — hali kelmagan / yiqilgan. */
const settingsState = vi.hoisted(() => ({ push: false as boolean | undefined }));
vi.mock("../../../entities/settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../entities/settings")>();
  return {
    ...actual,
    useSettings: () => ({
      isLoading: false,
      data:
        settingsState.push === undefined
          ? undefined
          : ({ ...actual.DEFAULT_SETTINGS, notifications: { push: settingsState.push } } as AppSettings),
    }),
  };
});

const LocationProbe = () => <span data-testid="path">{useLocation().pathname}</span>;
const SUBSCRIBE = "notifications/push/subscribe";
/** "hi?" — baytlari 104, 105, 63. */
const SERVER_KEY = "aGk_";
const loggedIn = { role: { id: "42", role: "courier", region: null, name: "Kuryer" } } as never;
const serverKey = (answer: unknown) =>
  api.get.mockImplementation((url: string) =>
    url === "notifications/push/public-key"
      ? answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve({ data: { data: answer } })
      : Promise.resolve({ data: { data: {} } }),
  );
/** Fon tekshiruvi tugadi — kechikkan so'rov ham ko'rinsin. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));

beforeEach(() => {
  settingsState.push = false;
  resetShownNotifications();
  window.localStorage.clear();
  api.get.mockReset();
  serverKey({ enabled: true, public_key: SERVER_KEY });
  api.post.mockReset().mockResolvedValue({ data: {} });
  api.patch.mockReset().mockResolvedValue({ data: {} });
  api.delete.mockReset().mockResolvedValue({ data: {} });
});

afterEach(() => {
  onlineManager.setOnline(true);
  uninstallPushEnv();
  window.localStorage.clear();
});

describe("PushSync — qurilma obunasi foydalanuvchining shu qurilmadagi tanloviga ergashadi", () => {
  it("«on» + ruxsat bor: obuna serverga qayta yoziladi (idempotent)", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "granted", subscribed: true });

    renderWithProviders(<PushSync />, { preloadedState: loggedIn });

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(SUBSCRIBE, expect.objectContaining({ endpoint: env.subscription?.endpoint })),
    );
    expect(env.notification.requestPermission).not.toHaveBeenCalled();
  });

  it("⭐ «on» qurilmada hisob sozlamasi `push: false` bo'lsa ham obuna o'chmaydi", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "granted", subscribed: true });
    const subscription = env.subscription!;

    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    await settle();

    expect(subscription.unsubscribe).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("«on», lekin obuna yo'q (chiqib qayta kirgan) — o'zi qayta ulanadi", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "granted" });
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(env.pushManager.subscribe).toHaveBeenCalledTimes(1);
  });

  it("⭐ «off»: obuna serverdan va brauzerdan o'chadi, hisobda push yoqilgan bo'lsa ham qayta ochilmaydi", async () => {
    settingsState.push = true;
    writePushChoice("42", "off");
    const env = installPushEnv({ permission: "granted", subscribed: true });
    const subscription = env.subscription!;

    renderWithProviders(<PushSync />, { preloadedState: loggedIn });

    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith(SUBSCRIBE, { data: { endpoint: subscription.endpoint } }),
    );
    expect(subscription.unsubscribe).toHaveBeenCalled();
    await settle();
    expect(env.pushManager.subscribe).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("⭐ server kaliti almashgan — keyingi ochilishda yangi kalit bilan yangi obuna", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "granted", subscribedKey: new Uint8Array([1, 2, 3]) });
    const old = env.subscription!;

    renderWithProviders(<PushSync />, { preloadedState: loggedIn });

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(SUBSCRIBE, expect.objectContaining({ endpoint: expect.stringContaining("new-device") })),
    );
    expect(old.unsubscribe).toHaveBeenCalled();
  });

  it("⭐ kalit so'rovi yiqildi — eski obuna tirik qoladi", async () => {
    writePushChoice("42", "on");
    serverKey(new Error("network"));
    const env = installPushEnv({ permission: "granted", subscribedKey: new Uint8Array([1, 2, 3]) });
    const old = env.subscription!;

    renderWithProviders(<PushSync />, { preloadedState: loggedIn });

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(SUBSCRIBE, expect.objectContaining({ endpoint: old.endpoint })),
    );
    expect(old.unsubscribe).not.toHaveBeenCalled();
    expect(env.pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("server push'i o'chiq (`enabled: false`) — obunaga tegilmaydi, hech narsa yozilmaydi", async () => {
    writePushChoice("42", "on");
    serverKey({ enabled: false, public_key: null });
    const env = installPushEnv({ permission: "granted", subscribed: true });
    const subscription = env.subscription!;

    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("notifications/push/public-key"));
    await settle();

    expect(subscription.unsubscribe).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("⭐ jim avto-obuna yo'q: ruxsat bor, tanlov yo'q — obuna ochilmaydi", async () => {
    settingsState.push = true;
    const env = installPushEnv({ permission: "granted" });
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    await waitFor(() => expect(env.pushManager.getSubscription).toHaveBeenCalled());
    await settle();
    expect(env.pushManager.subscribe).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("⭐ umumiy telefon: oldingi odamdan qolgan obuna yangi odamga o'tmaydi — o'chiriladi", async () => {
    settingsState.push = true;
    writePushChoice("7", "on");
    const env = installPushEnv({ permission: "granted", subscribed: true });
    const left = env.subscription!;

    renderWithProviders(<PushSync />, { preloadedState: loggedIn });

    await waitFor(() => expect(left.unsubscribe).toHaveBeenCalled());
    await settle();
    expect(api.post).not.toHaveBeenCalled();
    expect(readPushChoice("42")).toBeNull();
    expect(readPushChoice("7")).toBe("on");
  });

  it("belgidan oldin yoqqan odam (hisobda push yoqilgan, obuna bor) — uzilmaydi, belgisi «on» bo'ladi", async () => {
    settingsState.push = true;
    const env = installPushEnv({ permission: "granted", subscribed: true });
    const subscription = env.subscription!;
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(readPushChoice("42")).toBe("on");
    expect(subscription.unsubscribe).not.toHaveBeenCalled();
  });

  it("tanlov yo'q va hisob sozlamasi kelmadi — obunaga tegilmaydi", async () => {
    settingsState.push = undefined;
    const env = installPushEnv({ permission: "granted", subscribed: true });
    const subscription = env.subscription!;
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    await waitFor(() => expect(env.pushManager.getSubscription).toHaveBeenCalled());
    await settle();
    expect(subscription.unsubscribe).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("brauzer obunani almashtirdi (SW xabari) — serverga qayta yoziladi", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "granted", subscribed: true });
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    act(() => env.emitMessage({ type: "elchi:push-subscription-changed" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
  });

  it("ruxsat brauzer sozlamasidan qaytarildi — tab ko'ringanda o'zi ulanadi", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "denied" });
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    await settle();
    expect(api.post).not.toHaveBeenCalled();
    env.notification.permission = "granted";
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(env.notification.requestPermission).not.toHaveBeenCalled();
  });

  it("never prompts on load when permission was not granted yet", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "default" });

    renderWithProviders(<PushSync />, { preloadedState: loggedIn });

    await waitFor(() => expect(env.pushManager.getSubscription).toHaveBeenCalled());
    expect(env.notification.requestPermission).not.toHaveBeenCalled();
    expect(env.pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("refreshes the inbox when the SW reports a push (open tab gets it in-app)", async () => {
    const env = installPushEnv();
    const { queryClient } = renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    env.emitMessage({ type: "elchi:push", payload: { title: "Yangi buyurtma" } });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["notifications-inbox"] });
  });

  it("⭐ o'chirish faqat SHU qurilmada: obuna o'chadi, hisob sozlamasi yozilmaydi (boshqa qurilmalar ishlayveradi)", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "granted", subscribed: true });
    const subscription = env.subscription!;
    const user = userEvent.setup();

    renderWithProviders(
      <>
        <PushSync />
        <PushPermissionButton />
      </>,
      { preloadedState: loggedIn },
    );
    await user.click(await screen.findByRole("button", { name: "Bildirishnomalarni o'chirish" }));

    expect(await screen.findByText("Bildirishnomalar shu qurilmada o'chirildi.")).toBeInTheDocument();
    expect(api.delete).toHaveBeenCalledWith(SUBSCRIBE, { data: { endpoint: subscription.endpoint } });
    expect(subscription.unsubscribe).toHaveBeenCalled();
    expect(readPushChoice("42")).toBe("off");
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("oflayn: o'chirish ham kutib qolmaydi — brauzer obunasi darhol o'chadi", async () => {
    writePushChoice("42", "on");
    const env = installPushEnv({ permission: "granted", subscribed: true });
    const subscription = env.subscription!;
    renderWithProviders(
      <>
        <PushSync />
        <PushPermissionButton />
      </>,
      { preloadedState: loggedIn },
    );
    const off = await screen.findByRole("button", { name: "Bildirishnomalarni o'chirish" });
    onlineManager.setOnline(false);
    api.delete.mockRejectedValue(new Error("network"));

    await userEvent.click(off);

    expect(await screen.findByText("Bildirishnomalar shu qurilmada o'chirildi.")).toBeInTheDocument();
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });
});

describe("PushSync — Service Worker xabarlari", () => {
  /**
   * IKKI-XABAR TO'SIG'I: odam shu tabda ishlab turgan bo'lsa SW oddiy xabarga tizim bildirishnomasi KO'RSATMAYDI
   * (`shown: false`) — hodisa ilova ichida toast bo'lib chiqishi shart; ko'rsatgan bo'lsa (`shown: true`) toast yo'q.
   */
  it("⭐ ko'rinib turgan tabda push ilova ichida TOAST bo'lib chiqadi, \"Ochish\" SHU xabarni ochadi (`/inbox/:id`)", async () => {
    const env = installPushEnv();
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <PushSync />
        <LocationProbe />
      </>,
      { preloadedState: loggedIn, route: "/" },
    );

    act(() =>
      env.emitMessage({
        type: "elchi:push",
        payload: { id: "n1", title: "Yangi buyurtma #1001", body: "Chilonzor, 150 000 so'm", link: "/orders/1001" },
      }),
    );

    expect(await screen.findByText("Yangi buyurtma #1001")).toBeInTheDocument();
    expect(screen.getByText("Chilonzor, 150 000 so'm")).toBeInTheDocument();
    await user.click(screen.getByText("Ochish").closest("button")!);
    // 2026-12-21: havolaga emas — xabarning o'ziga (to'liq matn; o'qilgan qilish va havola tugmasi — tafsilotda).
    await waitFor(() => expect(screen.getByTestId("path")).toHaveTextContent("/inbox/n1"));
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("⭐ tizim bildirishnomasi ko'rsatilgan (`shown: true`) — ikkinchi toast yo'q, quti baribir yangilanadi", async () => {
    const env = installPushEnv();
    const { queryClient } = renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    act(() => env.emitMessage({ type: "elchi:push", shown: true, payload: { id: "n9", title: "Muhim xabar" } }));
    await settle();
    expect(screen.queryByText("Muhim xabar")).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["notifications-inbox"] });
  });

  it("⭐ bitta xabar ikki yo'ldan: jonli kanal ko'rsatgan bo'lsa push toast bermaydi; push ko'rsatgani umumiy ro'yxatga yoziladi", async () => {
    const env = installPushEnv();
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    const seen = { id: "s1", title: "Kassa topshirildi", body: "500 000 so'm" };
    markNotificationShown(seen);
    act(() => env.emitMessage({ type: "elchi:push", payload: seen }));
    await settle();
    expect(screen.queryByText("Kassa topshirildi")).not.toBeInTheDocument();

    const toast = { id: "s2", title: "Qop keldi", body: null };
    const system = { id: "s3", title: "Muhim xabar" };
    act(() => {
      env.emitMessage({ type: "elchi:push", payload: toast });
      env.emitMessage({ type: "elchi:push", shown: true, payload: system });
    });
    expect(await screen.findByText("Qop keldi")).toBeInTheDocument();
    expect(wasNotificationShown(toast)).toBe(true);
    expect(wasNotificationShown(system)).toBe(true);
  });

  it("past muhimlikdagi (`low`) push — toast yo'q", async () => {
    const env = installPushEnv();
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });
    act(() => env.emitMessage({ type: "elchi:push", payload: { id: "l1", title: "Mayda xabar", priority: "low" } }));
    await settle();
    expect(screen.queryByText("Mayda xabar")).not.toBeInTheDocument();
  });

  it("⭐ bosilgan bildirishnoma: ilova javob beradi va SHU xabarni o'zi ochadi (`/inbox/:id`, qayta yuklashsiz)", async () => {
    const env = installPushEnv();
    renderWithProviders(
      <>
        <PushSync />
        <LocationProbe />
      </>,
      { preloadedState: loggedIn, route: "/" },
    );
    const port = { postMessage: vi.fn() };
    act(() => env.emitMessage({ type: "elchi:open", link: "/orders/7", id: "7", priority: "high" }, port));
    expect(port.postMessage).toHaveBeenCalledWith({ ok: true });
    await waitFor(() => expect(screen.getByTestId("path")).toHaveTextContent("/inbox/7"));
    // O'qilgan qilish (muhimlik bilan, sanoqlar darhol) — tafsilotning o'zida, bu yerda ikkinchi marta emas.
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("2026-12-21: quti ro'yxatida turganda bosildi — tafsilot joriy filtrlar va «ro'yxatdan» belgisi bilan", async () => {
    const env = installPushEnv();
    const Probe = () => {
      const { pathname, search, state } = useLocation();
      const fromList = (state as { fromInboxList?: boolean } | null)?.fromInboxList === true;
      return <span data-testid="path">{`${pathname}${search}${fromList ? " ro'yxatdan" : ""}`}</span>;
    };
    renderWithProviders(
      <>
        <PushSync />
        <Probe />
      </>,
      { preloadedState: loggedIn, route: "/inbox?unread=1" },
    );
    act(() => env.emitMessage({ type: "elchi:open", link: "/orders/7", id: "7" }, { postMessage: vi.fn() }));
    await waitFor(() => expect(screen.getByTestId("path")).toHaveTextContent("/inbox/7?unread=1 ro'yxatdan"));
  });

  it("`id` siz bildirishnoma bosildi — havolaning o'zi ochiladi", async () => {
    const env = installPushEnv();
    renderWithProviders(
      <>
        <PushSync />
        <LocationProbe />
      </>,
      { preloadedState: loggedIn, route: "/" },
    );
    act(() => env.emitMessage({ type: "elchi:open", link: "/orders/7" }, { postMessage: vi.fn() }));
    await waitFor(() => expect(screen.getByTestId("path")).toHaveTextContent("/orders/7"));
  });

  it("kirilmagan tab bosishga javob bermaydi — sahifani SW o'zi ochadi", () => {
    const env = installPushEnv();
    renderWithProviders(
      <>
        <PushSync />
        <LocationProbe />
      </>,
      { route: "/" },
    );
    const port = { postMessage: vi.fn() };
    act(() => env.emitMessage({ type: "elchi:open", link: "/orders/7", id: "7" }, port));
    expect(port.postMessage).not.toHaveBeenCalled();
    expect(screen.getByTestId("path").textContent).toBe("/");
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("yashirin tab toast KO'RSATMAYDI (u holda SW tizim bildirishnomasini o'zi chiqargan)", async () => {
    const env = installPushEnv();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    renderWithProviders(<PushSync />, { preloadedState: loggedIn });

    act(() => env.emitMessage({ type: "elchi:push", payload: { id: "n2", title: "Yashirin xabar" } }));

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Yashirin xabar")).not.toBeInTheDocument();
    visibility.mockRestore();
  });

  it("tashqi havola toastdan ochilmaydi — o'rniga /inbox", async () => {
    const env = installPushEnv();
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <PushSync />
        <LocationProbe />
      </>,
      { preloadedState: loggedIn, route: "/" },
    );

    act(() =>
      env.emitMessage({ type: "elchi:push", payload: { id: "n3", title: "Havola", link: "https://evil.example/x" } }),
    );
    await user.click((await screen.findByText("Ochish")).closest("button")!);
    await waitFor(() => expect(screen.getByTestId("path")).toHaveTextContent("/inbox"));
  });
});
