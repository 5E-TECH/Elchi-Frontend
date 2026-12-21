import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocation } from "react-router-dom";
import { renderWithProviders } from "../../../test/test-utils";
import { tokenStorage } from "../../../auth/tokenStorage";
import {
  installPushEnv,
  uninstallPushEnv,
} from "../../../features/push-notifications/test/pushEnv";
import { readPushChoice, writePushChoice } from "../../../features/push-notifications/lib/deviceChoice";
import {
  IPHONE_UA,
  fireBeforeInstallPrompt,
  resetInstallEnv,
  restoreInstallEnv,
  setDevice,
} from "../../../features/pwa-install/test/installEnv";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../../shared/api/api", () => ({ api }));
vi.mock("../../../shared/api/instance", () => ({ api }));
vi.mock("../../../widgets/notification-inbox", () => ({ NotificationInboxList: () => null, NotificationDetailRoute: () => null }));

import NotificationInboxPage from "./NotificationInboxPage";

/**
 * `/inbox` sarlavhasi va push holat bloki (spec D4): sarlavha hamma rolda «Bildirishnomalar»; «SMS» va
 * «Xabar yuborish» faqat `canSendNotifications`; push — so'ralmagan → sarlavhada «Bildirishnomalarni yoqish»
 * (avval bizning oyna), bloklangan → ogohlantirish + «Qanday yoqiladi», yoqilgan → karta + o'chirish.
 */

const roleState = (role: string) =>
  ({ role: { id: `${role}-1`, role, region: null, name: role } }) as never;

let unread = 3;
let pushEnabled = true;

const Probe = () => {
  const location = useLocation();
  return (
    <span data-testid="location">{`${location.pathname}|${JSON.stringify(location.state)}`}</span>
  );
};

const render = (role = "courier", route = "/inbox") =>
  renderWithProviders(
    <>
      <NotificationInboxPage />
      <Probe />
    </>,
    { route, preloadedState: roleState(role) },
  );

beforeEach(() => {
  unread = 3;
  pushEnabled = true;
  window.localStorage.clear();
  api.get.mockReset().mockImplementation((url: string) => {
    if (url === "notifications/inbox/unread-count")
      return Promise.resolve({ data: { data: { unread } } });
    if (url === "notifications/push/public-key")
      return Promise.resolve({
        data: {
          statusCode: 200,
          data: { enabled: pushEnabled, public_key: pushEnabled ? "BPUBLIC-key" : null },
        },
      });
    if (url === "auth/my-profile")
      return Promise.resolve({ data: { data: { settings: {} } } });
    if (url === "notifications/inbox/counts")
      return Promise.resolve({
        data: {
          data: {
            unread,
            important_unread: 0,
            categories: { order: { total: 4, unread: 2 }, finance: { total: 1, unread: 1 } },
          },
        },
      });
    return Promise.resolve({ data: { data: {} } });
  });
  api.patch.mockReset().mockResolvedValue({ data: {} });
  api.post.mockReset().mockResolvedValue({ data: { statusCode: 201, data: { id: "5" } } });
  api.delete.mockReset().mockResolvedValue({ data: {} });
});

afterEach(() => {
  uninstallPushEnv();
  tokenStorage.setAccessToken(null);
});

describe("NotificationInboxPage — sarlavha amallari", () => {
  // 2026-12-19 (FE-7, ega: «qo'ng'iroqchadan kirib notification yaratsa bo'ladi, yon panelda boshqacha»): quti faqat
  // shaxsiy — sarlavha hamma rolda «Bildirishnomalar», yuborish va SMS havolalari yo'q (ular yon menyudagi
  // «Xabar yuborish» bo'limida).
  it.each(["superadmin", "admin", "market", "courier", "registrator", "manager"])(
    "%s: sarlavha «Bildirishnomalar», yuborish va SMS havolalari yo'q; «Sozlamalar» → shaxsiy sozlamalar",
    (role) => {
      render(role);
      expect(
        screen.getByRole("heading", { level: 1, name: "Bildirishnomalar" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Xabar yuborish" })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "SMS" })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /\/notifications/ })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Sozlamalar" })).toHaveAttribute("href", "/settings");
    },
  );

  it("«Barchasini o'qilgan deb belgilash» → PATCH read-all va xabar", async () => {
    render();
    const button = screen.getByRole("button", { name: "Barchasini o'qilgan deb belgilash" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("notifications/inbox/read-all"));
    expect(
      await screen.findByText("Barcha bildirishnomalar o'qilgan deb belgilandi"),
    ).toBeInTheDocument();
  });

  it("2026-12-19 FE-19: kategoriya tabi tanlangan — faqat shu bo'lim (`?category=order`), boshqalari o'qilmagan qoladi", async () => {
    render("courier", "/inbox?category=order");
    const button = await screen.findByRole("button", { name: "«Buyurtma» bo'limini o'qilgan deb belgilash" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("notifications/inbox/read-all", undefined, {
        params: { category: "order" },
      }),
    );
    expect(await screen.findByText("«Buyurtma» bo'limi o'qilgan deb belgilandi")).toBeInTheDocument();
  });

  it("FE-19: tanlangan bo'limda o'qilmagan yo'q — tugma o'chiq (umumiy son bo'lsa ham)", async () => {
    render("courier", "/inbox?category=branch");
    const button = await screen.findByRole("button", { name: "«Filial» bo'limini o'qilgan deb belgilash" });
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("notifications/inbox/counts", expect.anything()));
    await waitFor(() => expect(button).toBeDisabled());
  });

  it("o'qilmagan yo'q — tugma o'chiq", async () => {
    unread = 0;
    render();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Barchasini o'qilgan deb belgilash" }),
      ).toBeDisabled(),
    );
  });
});

describe("NotificationInboxPage — push holatlari", () => {
  it("push qo'llanmasa (iOS Safari tabi) — tugma ham, blok ham yo'q", () => {
    render();
    expect(
      screen.queryByRole("button", { name: "Bildirishnomalarni yoqish" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Bildirishnomalar brauzerda bloklangan")).not.toBeInTheDocument();
  });

  it("so'ralmagan — sarlavhada «Bildirishnomalarni yoqish», bosilsa AVVAL bizning oyna", async () => {
    const env = installPushEnv();
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }));
    const dialog = await screen.findByRole("dialog", { name: "Bildirishnomalarni yoqasizmi?" });
    expect(within(dialog).getByText(/Keyingi qadamda brauzer ruxsat so'raydi/)).toBeInTheDocument();
    expect(env.notification.requestPermission).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Hozir emas" }));
    expect(env.notification.requestPermission).not.toHaveBeenCalled();
  });

  it("bloklangan — ogohlantirish va «Qanday yoqiladi» → Sozlamalarning Bildirishnomalar bo'limi", async () => {
    installPushEnv({ permission: "denied" });
    render();
    expect(await screen.findByText("Bildirishnomalar brauzerda bloklangan")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Bildirishnomalarni yoqish" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Qanday yoqiladi" }));
    expect(screen.getByTestId("location").textContent).toBe('/settings|{"tab":"notifications"}');
  });

  it("yoqilgan — karta «Bildirishnomalar yoqilgan», «O'chirib qo'yish» (nomi «Bildirishnomalarni o'chirish») o'chiradi", async () => {
    writePushChoice("courier-1", "on");
    installPushEnv({ permission: "granted", subscribed: true });
    render();
    expect(await screen.findByText("Bildirishnomalar yoqilgan")).toBeInTheDocument();
    const off = screen.getByRole("button", { name: "Bildirishnomalarni o'chirish" });
    expect(off).toHaveTextContent("O'chirib qo'yish");
    await userEvent.click(off);
    expect(
      await screen.findByRole("button", { name: "Bildirishnomalarni yoqish" }),
    ).toBeInTheDocument();
    expect(api.delete).toHaveBeenCalledWith("notifications/push/subscribe", expect.any(Object));
    expect(readPushChoice("courier-1")).toBe("off");
  });

  it("⭐ server push'i o'chiq — sababi yoziladi, yoqish tugmasi yo'q", async () => {
    pushEnabled = false;
    installPushEnv({ permission: "granted" });
    render();
    expect(
      await screen.findByText("Qurilmaga xabar yuborish serverda hozircha o'chirilgan — xabarlar faqat ilova ichida ko'rinadi."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Bildirishnomalarni yoqish" }),
    ).not.toBeInTheDocument();
  });

  it("⭐ yoqilgan, lekin serverga yozilmagan — sababi va «Qayta urinish»; ulansa karta chiqadi", async () => {
    writePushChoice("courier-1", "on");
    installPushEnv({ permission: "granted" });
    api.post.mockRejectedValueOnce(new Error("network"));
    render();
    expect(await screen.findByText("Bu qurilmaga xabarlar hozir kelmaydi")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(await screen.findByText("Bildirishnomalar yoqilgan")).toBeInTheDocument();
  });
});

describe("NotificationInboxPage — «Ilovani o'rnatish» (KI-2)", () => {
  beforeEach(resetInstallEnv);
  afterEach(restoreInstallEnv);

  it.each(["courier", "admin", "market"])(
    "%s: o'rnatish mumkin — karta «O'rnatish» bilan, yopish tugmasisiz (doim)",
    (role) => {
      fireBeforeInstallPrompt();
      render(role);
      const card = screen.getByTestId("pwa-install-card-inbox");
      expect(within(card).getByRole("heading", { name: "Elchi'ni ilova sifatida o'rnating" })).toBeInTheDocument();
      expect(within(card).getByRole("button", { name: "O'rnatish" })).toBeInTheDocument();
      expect(within(card).queryByRole("button", { name: "Taklifni yopish" })).not.toBeInTheDocument();
    },
  );

  it("iPhone — «Qanday qo'shiladi» → «Bosh ekranga qo'shing» oynasi", async () => {
    setDevice(IPHONE_UA, 5);
    render();
    await userEvent.click(screen.getByRole("button", { name: "Qanday qo'shiladi" }));
    expect(await screen.findByRole("dialog", { name: "Bosh ekranga qo'shing" })).toBeInTheDocument();
  });

  it("o'rnatib bo'lmaydigan brauzerda karta yo'q", () => {
    render();
    expect(screen.queryByTestId("pwa-install-card-inbox")).not.toBeInTheDocument();
  });
});
