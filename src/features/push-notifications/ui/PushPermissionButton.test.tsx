import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { installPushEnv, uninstallPushEnv } from "../test/pushEnv";
import { readPushChoice, writePushChoice } from "../lib/deviceChoice";
import PushPermissionButton from "./PushPermissionButton";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../../shared/api/api", () => ({ api }));

const loggedIn = { role: { id: "42", role: "courier", region: null, name: "Kuryer" } } as never;
const render = (ui: ReactNode) => renderWithProviders(ui, { preloadedState: loggedIn });

/**
 * davC9QOX — ruxsat so'rash oqimi:
 * sahifa yuklanishida oyna YO'Q → tugma → bizning tushuntirish → brauzer oynasi
 * → obuna → POST /notifications/push/subscribe → shu qurilma belgisi «on».
 */
describe("PushPermissionButton", () => {
  beforeEach(() => {
    window.localStorage.clear();
    api.get.mockReset().mockResolvedValue({
      data: { statusCode: 200, data: { enabled: true, public_key: "BPUBLIC-key" } },
    });
    api.post.mockReset().mockResolvedValue({ data: { statusCode: 201, data: { id: "5" } } });
    api.patch.mockReset().mockResolvedValue({ data: {} });
    api.delete.mockReset().mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    uninstallPushEnv();
  });

  it("never asks for permission on page load", async () => {
    const env = installPushEnv();
    render(<PushPermissionButton />);

    expect(
      await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }),
    ).toBeInTheDocument();
    expect(env.notification.requestPermission).not.toHaveBeenCalled();
  });

  it("shows OUR explanation first and only then the browser prompt; then subscribes and saves", async () => {
    const env = installPushEnv({ answer: "granted" });
    const user = userEvent.setup();
    render(<PushPermissionButton />);

    await user.click(await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }));
    expect(screen.getByText("Bildirishnomalarni yoqasizmi?")).toBeInTheDocument();
    expect(env.notification.requestPermission).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Yoqish" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("notifications/push/subscribe", {
        endpoint: "https://fcm.googleapis.com/fcm/send/new-device",
        keys: { p256dh: "BNcR-p256dh", auth: "tBHI-auth" },
        user_agent: expect.any(String),
        platform: "desktop",
        is_standalone: false,
      }),
    );
    expect(env.notification.requestPermission).toHaveBeenCalledTimes(1);
    const [options] = env.pushManager.subscribe.mock.calls[0] as unknown as [
      PushSubscriptionOptionsInit,
    ];
    expect(options.userVisibleOnly).toBe(true);
    expect(options.applicationServerKey).toBeInstanceOf(Uint8Array);
    expect(
      await screen.findByRole("button", { name: "Bildirishnomalarni o'chirish" }),
    ).toBeInTheDocument();
    expect(readPushChoice("42")).toBe("on");
    // Har qurilma alohida: hisob sozlamasi yozilmaydi.
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("closing our explanation with 'Hozir emas' asks nothing", async () => {
    const env = installPushEnv();
    const user = userEvent.setup();
    render(<PushPermissionButton />);

    await user.click(await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }));
    await user.click(screen.getByRole("button", { name: "Hozir emas" }));

    expect(env.notification.requestPermission).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("rad etilsa passiv izoh, qayta so'ralmaydi; ruxsat brauzerda asliga (`default`) qaytsa — tugma qaytadi", async () => {
    const env = installPushEnv({ answer: "denied" });
    const user = userEvent.setup();
    const { unmount } = render(<PushPermissionButton />);

    await user.click(await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }));
    await user.click(screen.getByRole("button", { name: "Yoqish" }));

    expect(await screen.findByText(/brauzerda bloklangan/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    expect(readPushChoice("42")).toBeNull();

    // Qayta yuklash: brauzer hali ham bloklagan — passiv izoh, oyna so'ralmaydi.
    unmount();
    const again = render(<PushPermissionButton />);
    expect(await screen.findByText(/brauzerda bloklangan/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Bildirishnomalarni yoqish" }),
    ).not.toBeInTheDocument();
    expect(env.notification.requestPermission).toHaveBeenCalledTimes(1);

    // Foydalanuvchi ruxsatni brauzer sozlamasida asliga qaytardi — ilgari tugma «bloklangan»da qotib qolardi.
    again.unmount();
    env.notification.permission = "default";
    render(<PushPermissionButton />);
    expect(
      await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }),
    ).toBeInTheDocument();
  });

  it("⭐ brauzer oynasi javobsiz yopildi — sababi yoziladi, yoqilgan deb ko'rsatilmaydi", async () => {
    installPushEnv({ answer: "default" });
    const user = userEvent.setup();
    render(<PushPermissionButton />);
    await user.click(await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }));
    await user.click(screen.getByRole("button", { name: "Yoqish" }));
    expect(
      await screen.findByText("Brauzerga ruxsat berilmadi — bildirishnomalar yoqilmadi."),
    ).toBeInTheDocument();
    expect(readPushChoice("42")).toBeNull();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("⭐ obuna serverga yozilmadi — sababi ko'rinadi, «Qayta urinish» bosilsa ulanadi", async () => {
    installPushEnv({ permission: "granted" });
    api.post.mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup();
    render(<PushPermissionButton />);
    await user.click(await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }));
    await user.click(screen.getByRole("button", { name: "Yoqish" }));

    expect(await screen.findByText("Bu qurilmaga xabarlar hozir kelmaydi")).toBeInTheDocument();
    expect(
      screen.getByText(/Bildirishnomalar yoqilmadi: qurilma serverga ulanmadi/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(
      await screen.findByRole("button", { name: "Bildirishnomalarni o'chirish" }),
    ).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(2);
  });

  it("an already-denied browser shows the passive hint straight away", async () => {
    installPushEnv({ permission: "denied" });
    render(<PushPermissionButton />);
    expect(await screen.findByRole("status")).toHaveTextContent("brauzerda bloklangan");
  });

  it("renders nothing where Web Push is unsupported (e.g. an iOS Safari tab) or the SW is not registered", async () => {
    const { container } = render(<PushPermissionButton />);
    expect(container).toBeEmptyDOMElement();

    const env = installPushEnv({ registered: false });
    const second = render(<PushPermissionButton />);
    await waitFor(() => expect(env.serviceWorker.getRegistration).toHaveBeenCalled());
    expect(second.container).toBeEmptyDOMElement();
    // SW yo'q joyda (dev rejim) serverdan kalit ham so'ralmaydi.
    expect(api.get).not.toHaveBeenCalled();
  });

  it("renders nothing when push is switched off on the server (no VAPID)", async () => {
    installPushEnv();
    api.get.mockResolvedValue({ data: { data: { enabled: false, public_key: null } } });
    const { container } = render(<PushPermissionButton />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("ruxsat allaqachon berilgan — tushuntirishda «brauzer ruxsat so'raydi» deyilmaydi (u so'ramaydi)", async () => {
    installPushEnv({ permission: "granted" });
    const user = userEvent.setup();
    render(<PushPermissionButton />);
    await user.click(await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }));
    expect(screen.getByText("Bildirishnomalarni yoqasizmi?")).toBeInTheDocument();
    expect(screen.queryByText(/Keyingi qadamda brauzer ruxsat so'raydi/)).not.toBeInTheDocument();
  });

  it("⭐ sozlamadan qaytib tab KO'RINGANDA ruxsat qayta o'qiladi (sahifani yangilash shart emas)", async () => {
    const env = installPushEnv({ permission: "denied" });
    render(<PushPermissionButton />);
    expect(await screen.findByRole("status")).toHaveTextContent("brauzerda bloklangan");

    // Foydalanuvchi brauzer sozlamasida "Ruxsat berish" ni tanlab qaytdi.
    env.notification.permission = "granted";
    document.dispatchEvent(new Event("visibilitychange"));

    expect(
      await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }),
    ).toBeInTheDocument();
  });
});

/**
 * Dizayn v2 qurilma bloki (`variant="switch"`, maket `common-settings-notifications`): «Shu qurilmaga
 * bildirishnomalar» kaliti + «Brauzer ruxsati» badge'i; oqim tugmadagi bilan bir xil (avval bizning oyna).
 */
describe("PushPermissionButton variant=switch", () => {
  beforeEach(() => {
    window.localStorage.clear();
    api.get.mockReset().mockResolvedValue({
      data: { statusCode: 200, data: { enabled: true, public_key: "BPUBLIC-key" } },
    });
    api.post.mockReset().mockResolvedValue({ data: { statusCode: 201, data: { id: "5" } } });
    api.patch.mockReset().mockResolvedValue({ data: {} });
    api.delete.mockReset().mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    uninstallPushEnv();
  });

  const deviceSwitch = () =>
    screen.findByRole("switch", { name: "Shu qurilmaga bildirishnomalar" });

  it("so'ralmagan: kalit o'chiq, «So'ralmagan»; yoqilsa avval bizning oyna, so'ng obuna va kalit yoqiladi", async () => {
    const env = installPushEnv({ answer: "granted" });
    const user = userEvent.setup();
    render(<PushPermissionButton variant="switch" />);

    const toggle = await deviceSwitch();
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toHaveAccessibleDescription("Hozir o'chiq");
    expect(screen.getByText("So'ralmagan")).toBeInTheDocument();

    await user.click(toggle);
    expect(screen.getByText("Bildirishnomalarni yoqasizmi?")).toBeInTheDocument();
    expect(env.notification.requestPermission).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Yoqish" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("notifications/push/subscribe", expect.any(Object)),
    );
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByText("Ruxsat berilgan")).toBeInTheDocument();
    expect(toggle).toHaveAccessibleDescription(
      "Har bir qurilma (telefon, kompyuter) alohida yoqiladi",
    );
  });

  it("⭐ Android'da yoqilgandan keyin «Xabar ekran tepasida chiqmayaptimi?» yo'riqnomasi; kompyuterda yo'q", async () => {
    installPushEnv({ permission: "granted", answer: "granted" });
    const agent = vi
      .spyOn(window.navigator, "userAgent", "get")
      .mockReturnValue(
        "Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36",
      );
    const user = userEvent.setup();
    try {
      render(<PushPermissionButton variant="switch" />);
      const toggle = await deviceSwitch();
      await waitFor(() => expect(toggle).toBeEnabled());
      expect(screen.queryByText("Xabar ekran tepasida chiqmayaptimi?")).not.toBeInTheDocument();

      await user.click(toggle);
      await user.click(screen.getByRole("button", { name: "Yoqish" }));
      await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));

      const title = screen.getByText("Xabar ekran tepasida chiqmayaptimi?");
      await user.click(title);
      expect(screen.getByText(/«General» so'zini bosing/)).toBeVisible();
    } finally {
      agent.mockRestore();
    }
  });

  it("kompyuterda (Android emas) yoqilgan bo'lsa ham qalqib chiqish yo'riqnomasi chiqmaydi", async () => {
    installPushEnv({ permission: "granted", answer: "granted" });
    const user = userEvent.setup();
    render(<PushPermissionButton variant="switch" />);
    const toggle = await deviceSwitch();
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: "Yoqish" }));
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    expect(screen.queryByText("Xabar ekran tepasida chiqmayaptimi?")).not.toBeInTheDocument();
  });

  it("yoqilgan kalit bosilsa — shu qurilmada o'chiriladi", async () => {
    installPushEnv({ permission: "granted", answer: "granted" });
    const user = userEvent.setup();
    render(<PushPermissionButton variant="switch" />);
    const toggle = await deviceSwitch();
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: "Yoqish" }));
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));

    await user.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith("notifications/push/subscribe", expect.any(Object)),
    );
    expect(readPushChoice("42")).toBe("off");
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("⭐ server push'i o'chiq — kalit o'chirilgan va sababi yozilgan", async () => {
    installPushEnv({ permission: "granted" });
    api.get.mockResolvedValue({ data: { data: { enabled: false, public_key: null } } });
    render(<PushPermissionButton variant="switch" />);
    const toggle = await deviceSwitch();
    await waitFor(() =>
      expect(toggle).toHaveAccessibleDescription(
        "Qurilmaga xabar yuborish serverda hozircha o'chirilgan — xabarlar faqat ilova ichida ko'rinadi.",
      ),
    );
    expect(toggle).toBeDisabled();
  });

  it("yoqilgan, lekin ulanmagan: kalit yoqiq qoladi (o'chirsa bo'ladi), sababi va «Qayta urinish» ko'rinadi", async () => {
    writePushChoice("42", "on");
    installPushEnv({ permission: "granted" });
    api.post.mockRejectedValue(new Error("network"));
    const user = userEvent.setup();
    render(<PushPermissionButton variant="switch" />);
    expect(await screen.findByText("Bu qurilmaga xabarlar hozir kelmaydi")).toBeInTheDocument();
    const toggle = await deviceSwitch();
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(toggle).toHaveAccessibleDescription("Yoqilgan, lekin hozir xabar kelmaydi");
    expect(screen.getByRole("button", { name: "Qayta urinish" })).toBeInTheDocument();
    await user.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
    expect(screen.queryByText("Bu qurilmaga xabarlar hozir kelmaydi")).not.toBeInTheDocument();
  });

  it("brauzerda bloklangan: kalit o'chirilgan, «Brauzerda bloklangan» va 3 qadamli yo'riqnoma", async () => {
    installPushEnv({ permission: "denied" });
    render(<PushPermissionButton variant="switch" />);
    const toggle = await deviceSwitch();
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAccessibleDescription("Brauzer ruxsat bermaguncha yoqib bo'lmaydi");
    expect(screen.getByText("Brauzerda bloklangan")).toBeInTheDocument();
    expect(screen.getByText("Brauzerda bloklangan bo'lsa, qanday yoqiladi")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("Web Push yo'q — kalit o'chirilgan, «Bu brauzerda mavjud emas», ruxsat qatori yo'q", async () => {
    render(<PushPermissionButton variant="switch" />);
    const toggle = await deviceSwitch();
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAccessibleDescription("Bu brauzerda mavjud emas");
    expect(screen.queryByText("Brauzer ruxsati")).not.toBeInTheDocument();
  });
});
