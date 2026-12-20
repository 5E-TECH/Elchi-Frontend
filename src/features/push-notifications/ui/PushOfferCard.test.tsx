import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { readPushChoice } from "../lib/deviceChoice";
import { installPushEnv, uninstallPushEnv } from "../test/pushEnv";
import PushOfferCard from "./PushOfferCard";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../../shared/api/api", () => ({ api }));

/**
 * Taklif kartasi (2026-12-20): qobiqning `banner` slotida, barcha rollar; bitta bosishda yoqadi, yopilsa shu
 * qurilmada qaytmaydi, server push'i yoqilmagan bo'lsa umuman ko'rinmaydi.
 */
const TITLE = "Bildirishnomalarni yoqing.";
const renderCard = (role = "market", route = "/", id = "42") =>
  renderWithProviders(<PushOfferCard />, {
    route,
    preloadedState: { role: { id, role, region: null, name: role } } as never,
  });
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));
const turnOn = () => screen.getByRole("button", { name: "Yoqish" });

beforeEach(() => {
  window.localStorage.clear();
  api.get.mockReset().mockResolvedValue({ data: { data: { enabled: true, public_key: "aGk_" } } });
  api.post.mockReset().mockResolvedValue({ data: {} });
  api.patch.mockReset().mockResolvedValue({ data: {} });
  api.delete.mockReset().mockResolvedValue({ data: {} });
});

afterEach(() => {
  onlineManager.setOnline(true);
  uninstallPushEnv();
  window.localStorage.clear();
});

describe("PushOfferCard", () => {
  it.each(["market", "operator", "courier", "manager", "logist"])(
    "⭐ %s: karta chiqadi, «Yoqish» — bitta bosishda serverda obuna; qayta ochilganda karta yo'q",
    async (role) => {
      const env = installPushEnv({ answer: "granted" });
      const { unmount } = renderCard(role);
      expect(await screen.findByText(TITLE)).toBeInTheDocument();
      expect(env.notification.requestPermission).not.toHaveBeenCalled();

      await userEvent.click(turnOn());

      await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith(
          "notifications/push/subscribe",
          expect.objectContaining({ platform: "desktop" }),
        ),
      );
      expect(env.notification.requestPermission).toHaveBeenCalledTimes(1);
      expect(await screen.findByText(/Bildirishnomalar yoqildi/)).toBeInTheDocument();
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument();

      unmount();
      renderCard(role);
      await settle();
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    },
  );

  it("ruxsat bor, obuna yo'q («ruxsat berilgan, xabar kelmayapti») — matni boshqa, bitta bosish kifoya", async () => {
    installPushEnv({ permission: "granted" });
    renderCard();
    expect(await screen.findByText(/Brauzer ruxsati bor — bir marta bosish kifoya/)).toBeInTheDocument();
    await userEvent.click(turnOn());
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  });

  it("⭐ «Kerak emas» — shu qurilmada qaytmaydi va serverga so'rov ham ketmaydi; boshqa foydalanuvchida chiqadi", async () => {
    const env = installPushEnv();
    const { unmount } = renderCard();
    await screen.findByText(TITLE);
    await userEvent.click(screen.getByRole("button", { name: "Kerak emas" }));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(readPushChoice("42")).toBe("off");
    expect(env.notification.requestPermission).not.toHaveBeenCalled();

    unmount();
    api.get.mockClear();
    const again = renderCard();
    await settle();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();

    again.unmount();
    renderCard("courier", "/", "43");
    expect(await screen.findByText(TITLE)).toBeInTheDocument();
  });

  it.each([
    ["server push'i o'chiq (`enabled: false`)", { enabled: false, public_key: null }],
    ["kalit so'rovi yiqildi", null],
  ])("⭐ %s — karta yo'q", async (_name, answer) => {
    installPushEnv({ permission: "granted" });
    if (answer) api.get.mockResolvedValue({ data: { data: answer } });
    else api.get.mockRejectedValue(new Error("network"));
    const { container } = renderCard();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("notifications/push/public-key"));
    await settle();
    expect(container).toBeEmptyDOMElement();
  });

  it.each(["/inbox", "/settings"])("%s — o'z tugmasi bor, karta chiqmaydi", async (route) => {
    installPushEnv();
    const { container } = renderCard("market", route);
    await settle();
    expect(container).toBeEmptyDOMElement();
  });

  it("brauzer bloklagan yoki push'ni bilmaydi (iPhone Safari tabi) — karta yo'q", async () => {
    const plain = renderCard();
    expect(plain.container).toBeEmptyDOMElement();
    plain.unmount();
    installPushEnv({ permission: "denied" });
    const { container } = renderCard();
    await settle();
    expect(container).toBeEmptyDOMElement();
  });

  it("brauzer oynasida rad etildi — qanday yoqish yoziladi, karta yopiladi", async () => {
    installPushEnv({ answer: "denied" });
    renderCard();
    await screen.findByText(TITLE);
    await userEvent.click(turnOn());
    expect(await screen.findByText(/brauzerda bloklangan\. Yoqish uchun/)).toBeInTheDocument();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("serverga yozilmadi — sababi yoziladi; tanlov «on» qoladi, keyingi ochilishda o'zi ulanadi", async () => {
    installPushEnv({ permission: "granted" });
    api.post.mockRejectedValueOnce(new Error("network"));
    renderCard();
    await screen.findByText(TITLE);
    await userEvent.click(turnOn());
    expect(await screen.findByText(/qurilma serverga ulanmadi/)).toBeInTheDocument();
    expect(readPushChoice("42")).toBe("on");
  });

  it("⭐ oflayn: «Yoqish» cheksiz aylanmaydi — sababi darhol yoziladi, internet qaytgach o'zi ulanadi", async () => {
    installPushEnv({ permission: "granted" });
    renderCard();
    await screen.findByText(TITLE);
    onlineManager.setOnline(false);
    api.get.mockRejectedValue(new Error("network"));

    await userEvent.click(turnOn());
    expect(await screen.findByText(/qurilma serverga ulanmadi/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    api.get.mockResolvedValue({ data: { data: { enabled: true, public_key: "aGk_" } } });
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  });

  it("slotda boshqa banner tursa karta yashirin — bir vaqtda bitta banner (`only:block`)", async () => {
    installPushEnv();
    const { container } = renderCard();
    await screen.findByText(TITLE);
    const card = container.querySelector("[data-push-offer]") as HTMLElement;
    expect(card.classList.contains("hidden")).toBe(true);
    expect(card.classList.contains("only:block")).toBe(true);
  });
});
