import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/test-utils";
import { resetShownNotifications } from "../../entities/notification-inbox/lib/shownToasts";
import PushSync from "../../features/push-notifications/ui/PushSync";
import { installPushEnv, uninstallPushEnv } from "../../features/push-notifications/test/pushEnv";
import { setRealtimeConnected } from "../../shared/lib/realtime";
import { notify, toastStore } from "../../shared/lib/notify";
import RealtimeSync from "./RealtimeSync";

/** Bitta bildirishnoma ilovaga ikki yo'ldan keladi — jonli kanal va push. Ikkalasi birga o'rnatilganda xabar BITTA. */

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../shared/api/api", () => ({ api }));
vi.mock("../../shared/api/instance", () => ({ api }));

type Handler = (payload: unknown) => void;
const socket = vi.hoisted(() => ({ handlers: new Map<string, Handler>() }));
vi.mock("socket.io-client", () => ({
  io: () => ({
    on: (event: string, handler: Handler) => socket.handlers.set(event, handler),
    removeAllListeners: () => socket.handlers.clear(),
    disconnect: () => undefined,
    connect: () => undefined,
    io: { on: () => undefined, off: () => undefined },
  }),
}));

const NOTE = { id: "n-1", title: "Kassa topshirildi", body: "Samarqand filiali · 500 000 so'm" };
const flushed = () => act(() => new Promise((resolve) => setTimeout(resolve, 450)));
const openToasts = () => toastStore.getSnapshot().filter((toast) => !toast.closing);

const open = async () => {
  const env = installPushEnv();
  renderWithProviders(
    <>
      <RealtimeSync />
      <PushSync />
    </>,
    {
      preloadedState: {
        role: { id: "42", role: "manager", region: null, name: "Menejer" },
        user: { user: null, isAuthenticated: true, accessToken: "tok-1", loading: false, isAppInitializing: false, error: null },
      } as never,
    },
  );
  await waitFor(() => expect(socket.handlers.has("notification:new")).toBe(true));
  return {
    viaSocket: (over: object = {}) =>
      act(() => socket.handlers.get("notification:new")!({ ...NOTE, category: "finance", priority: "normal", ...over })),
    viaPush: (over: object = {}, shown = false) =>
      act(() => env.emitMessage({ type: "elchi:push", shown, payload: { ...NOTE, priority: "normal", ...over } })),
  };
};

beforeEach(() => {
  resetShownNotifications();
  window.localStorage.clear();
  for (const method of Object.values(api)) method.mockReset().mockResolvedValue({ data: { data: {} } });
});
afterEach(() => {
  uninstallPushEnv();
  setRealtimeConnected(false);
});

describe("bitta xabar — bitta toast (jonli kanal + push)", () => {
  it("⭐ avval jonli kanal: toast yopilgach kelgan push uni qayta chiqarmaydi", async () => {
    const { viaSocket, viaPush } = await open();
    viaSocket();
    expect(await screen.findByText(NOTE.title)).toBeInTheDocument();
    act(() => notify.dismiss(`elchi-push-${NOTE.id}`));
    viaPush();
    expect(openToasts()).toEqual([]);
  });

  it("⭐ avval push: jonli kanaldagi shu qator yangi toast qo'shmaydi", async () => {
    const { viaSocket, viaPush } = await open();
    viaPush();
    expect(await screen.findByText(NOTE.title)).toBeInTheDocument();
    viaSocket();
    await flushed();
    expect(openToasts()).toHaveLength(1);
  });

  it("«N ta yangi» ichida sanalgan xabarlar push bilan alohida chiqmaydi", async () => {
    const { viaSocket, viaPush } = await open();
    viaSocket();
    viaSocket({ id: "n-2", title: "Qop keldi" });
    expect(await screen.findByText("2 ta yangi bildirishnoma")).toBeInTheDocument();
    viaPush();
    viaPush({ id: "n-2", title: "Qop keldi" });
    expect(openToasts().map((toast) => toast.id)).toEqual(["elchi-realtime-batch"]);
  });

  it("tizim bildirishnomasi ko'rsatilgan muhim xabar — ilova ichida takrorlanmaydi", async () => {
    const { viaSocket, viaPush } = await open();
    viaPush({ priority: "high" }, true);
    viaSocket({ priority: "high" });
    await flushed();
    expect(openToasts()).toEqual([]);
  });
});
