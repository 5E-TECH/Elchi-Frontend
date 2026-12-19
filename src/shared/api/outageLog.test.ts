import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withReadTimeoutRetry } from "./readRetry";
import {
  configureOutageLog,
  FLUSH_DELAY_MS,
  MAX_AGE_MS,
  MAX_EVENTS,
  MIN_FLUSH_INTERVAL_MS,
  MIN_OFFLINE_MS,
  OUTAGE_STORAGE_KEY,
  recordChunkOutage,
  resetOutageLogForTests,
  routeTemplate,
  watchOfflinePeriods,
  withOutageLog,
  withOutageTrace,
  type OutageBatch,
} from "./outageLog";

/**
 * Sekin internet rejasi 0-qadam (2026-12-19) — uzilishlar jurnali: bitta so'rovga bitta yozuv (jim qayta urinishlar
 * ichida), shaxsiy ma'lumotsiz, aloqa qaytgach bitta to'plamda, foydalanuvchiga ko'rinmasdan.
 */
type Step = "network" | "timeout" | "ok" | "500" | "404";

const makeClient = (steps: Step[]) => {
  const transport: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const step = steps.shift() ?? "ok";
    if (step === "network") throw new AxiosError("Network Error", AxiosError.ERR_NETWORK, config, {});
    if (step === "timeout") throw new AxiosError("So'rov vaqti tugadi", AxiosError.ECONNABORTED, config, {});
    const status = step === "ok" ? 200 : Number(step);
    const response = { data: {}, status, statusText: "", headers: {}, config };
    if (status >= 400) throw new AxiosError("xato", AxiosError.ERR_BAD_RESPONSE, config, {}, response);
    return response;
  };
  const client = axios.create({ baseURL: "https://api.test/", timeout: 20_000 });
  client.defaults.adapter = withOutageLog(withReadTimeoutRetry(withOutageTrace(transport), { defaultTimeout: 20_000 }));
  return client;
};

const stored = () => JSON.parse(localStorage.getItem(OUTAGE_STORAGE_KEY) ?? "null") as { events: never[]; dropped: number } | null;
const send = vi.fn<(batch: OutageBatch) => Promise<unknown>>();
let loggedIn = true;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-19T08:00:00Z") });
  vi.stubEnv("DEV", false);
  localStorage.clear();
  loggedIn = true;
  send.mockReset().mockResolvedValue({ status: 204 });
  resetOutageLogForTests();
  configureOutageLog({ send, canSend: () => loggedIn });
});

afterEach(() => {
  resetOutageLogForTests();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = async <T,>(promise: Promise<T>) => {
  const result = promise.then(
    () => "ok",
    () => "xato",
  );
  await vi.advanceTimersByTimeAsync(70_000);
  return result;
};

describe("routeTemplate — shaxsiy ma'lumot chiqmaydi", () => {
  it.each([
    ["orders/10064/tracking", "orders/:id/tracking"],
    ["orders/courier/orders?search=998901234567&page=2", "orders/courier/orders"],
    ["orders/qr-code/abcdefgh", "orders/qr-code/:id"],
    ["scan/EL-100640", "scan/:id"],
    ["files/proof/2026/ali-valiyev.jpg/content", "files/:id/:id/:id/content"],
    ["https://api.test/auth/login", "auth/login"],
    ["users/Shodiyor", "users/:id"],
    ["*/+998901234567", ":id/:id"],
    ["", ":id"],
  ])("%s → %s", (url, template) => {
    expect(routeTemplate(url)).toBe(template);
  });
});

describe("uzilish yozuvi", () => {
  it("⭐ jim qayta urinishdan keyin tiklangan so'rov — bitta yozuv: urinishlar, davomiylik, shablon", async () => {
    const client = makeClient(["network", "network", "ok"]);
    expect(await settle(client.get("orders/10064?search=Ali", { params: { phone: "901234567" } }))).toBe("ok");

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toEqual({
      events: [
        { kind: "network", method: "get", route: "orders/:id", result: "recovered", attempts: 3, ms: 3000, ago_s: 10 },
      ],
    });
    expect(JSON.stringify(send.mock.calls)).not.toMatch(/Ali|901234567|10064/);
    expect(stored()).toBeNull();
  });

  it("oxirigacha yiqilgan so'rov — `failed`, navbatda qoladi; keyingi javobdan keyin bitta so'rovda ketadi", async () => {
    const client = makeClient(["network", "network", "network", "network", "network", "timeout"]);
    expect(await settle(client.get("orders"))).toBe("xato");
    expect(await settle(client.post("orders/sell/55", {}))).toBe("xato");
    expect(send).not.toHaveBeenCalled();
    expect(stored()?.events).toHaveLength(2);

    await client.get("orders");
    await vi.advanceTimersByTimeAsync(FLUSH_DELAY_MS - 1);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].events).toMatchObject([
      { kind: "network", method: "get", route: "orders", result: "failed", attempts: 5, ms: 15_000 },
      { kind: "timeout", method: "post", route: "orders/sell/:id", result: "failed", attempts: 1 },
    ]);
  });

  it("uzilishsiz so'rov, 404 va 500 — yozilmaydi", async () => {
    const client = makeClient(["ok", "404", "500"]);
    await settle(client.get("orders"));
    await settle(client.post("orders"));
    await settle(client.post("orders"));
    expect(stored()).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("kutilayotganda bekor qilingan (yangi qidiruv) — `cancelled`", async () => {
    const client = makeClient(["network"]);
    const controller = new AbortController();
    const request = client.get("orders", { signal: controller.signal }).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(500);
    controller.abort();
    await request;
    expect(stored()?.events).toMatchObject([{ result: "cancelled", attempts: 1 }]);
  });

  it("brauzer oflayn — `offline`; aloqa turi va ilova yashirinligi (telefon qulfi) yoziladi", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { connection: { effectiveType: "2g" } }));
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const client = makeClient(["network"]);
    await settle(client.post("orders", {}));
    vi.unstubAllGlobals();
    expect(stored()?.events).toMatchObject([{ kind: "offline", conn: "2g", background: true }]);
  });

  it("ishlab chiqishda (DEV) o'chiq", async () => {
    vi.stubEnv("DEV", true);
    await settle(makeClient(["network"]).post("orders"));
    expect(stored()).toBeNull();
  });
});

describe("yuborish — hajm, chastota, jimlik", () => {
  const outage = async (client = makeClient(["network"])) => settle(client.post("orders"));

  it("navbat chegarasi: eng yangi 30 tasi, qolgani `dropped` soni bo'lib", async () => {
    for (let index = 0; index < MAX_EVENTS + 4; index += 1) await outage();
    expect(stored()?.events).toHaveLength(MAX_EVENTS);
    await settle(makeClient(["ok"]).get("orders"));
    expect(send.mock.calls[0][0]).toMatchObject({ dropped: 4 });
    expect(send.mock.calls[0][0].events).toHaveLength(MAX_EVENTS);
  });

  it("ikkinchi to'plam 5 daqiqadan oldin ketmaydi", async () => {
    await outage();
    await settle(makeClient(["ok"]).get("orders"));
    expect(send).toHaveBeenCalledTimes(1);

    await outage();
    await settle(makeClient(["ok"]).get("orders"));
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MIN_FLUSH_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("kirmagan foydalanuvchi — kutadi, kirgach ketadi", async () => {
    loggedIn = false;
    await outage();
    await settle(makeClient(["ok"]).get("orders"));
    expect(send).not.toHaveBeenCalled();
    loggedIn = true;
    await settle(makeClient(["ok"]).get("orders"));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("yuborish javobsiz yiqilsa — yozuvlar navbatga qaytadi; eski backend 404 — tashlanadi", async () => {
    send.mockRejectedValueOnce(new AxiosError("Network Error", AxiosError.ERR_NETWORK));
    await outage();
    await settle(makeClient(["ok"]).get("orders"));
    expect(stored()?.events).toHaveLength(1);

    const config = {} as InternalAxiosRequestConfig;
    send.mockRejectedValueOnce(
      new AxiosError("404", AxiosError.ERR_BAD_REQUEST, config, {}, { data: {}, status: 404, statusText: "", headers: {}, config }),
    );
    await makeClient(["ok"]).get("orders");
    await vi.advanceTimersByTimeAsync(MIN_FLUSH_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(2);
    expect(stored()).toBeNull();
  });

  it("3 kundan eski yozuv yuborilmaydi", async () => {
    await outage();
    await vi.advanceTimersByTimeAsync(MAX_AGE_MS);
    await settle(makeClient(["ok"]).get("orders"));
    expect(send).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
  });

  it("jurnal so'rovining o'zi yozilmaydi", async () => {
    await settle(makeClient(["network"]).post("client-errors/network"));
    expect(stored()).toBeNull();
  });

  it("buzilgan yoki yopiq saqlash joyi — so'rov odatdagidek ishlaydi", async () => {
    localStorage.setItem(OUTAGE_STORAGE_KEY, "{buzuq");
    expect(await settle(makeClient(["network", "ok"]).get("orders"))).toBe("ok");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(await settle(makeClient(["network", "ok"]).get("orders"))).toBe("ok");
  });
});

describe("recordChunkOutage — bo'lim fayli uzilishi", () => {
  beforeEach(() => window.localStorage.clear());

  it("umumiy `assets` yo'li bilan yoziladi (fayl nomi yo'q), urinishlar soni cheklangan", () => {
    recordChunkOutage({ kind: "network", result: "failed", attempts: 99, ms: 10_000.4 });
    const { events } = JSON.parse(window.localStorage.getItem(OUTAGE_STORAGE_KEY) ?? "{}") as { events: unknown[] };
    expect(events).toEqual([
      expect.objectContaining({ kind: "network", method: "get", route: "assets", result: "failed", attempts: 50, ms: 10_000 }),
    ]);
  });
});

describe("watchOfflinePeriods — telefon oflayn bo'lgan davr", () => {
  let stop = () => undefined as void;
  const visibility = vi.fn(() => "visible" as DocumentVisibilityState);
  const go = (type: "offline" | "online") => window.dispatchEvent(new Event(type));
  const show = (state: DocumentVisibilityState) => {
    visibility.mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange"));
  };

  beforeEach(() => {
    visibility.mockReturnValue("visible");
    vi.spyOn(document, "visibilityState", "get").mockImplementation(visibility);
    stop = watchOfflinePeriods();
  });
  afterEach(() => stop());

  it("⭐ so'rov yuborilmagan bo'lsa ham bitta yozuv: davomiyligi bilan, aloqa qaytgach ketadi", async () => {
    go("offline");
    go("offline");
    vi.advanceTimersByTime(45_000);
    expect(stored()).toBeNull();
    go("online");
    expect(stored()?.events).toMatchObject([
      { kind: "offline", method: "get", route: "device", result: "recovered", attempts: 1, ms: 45_000 },
    ]);
    await makeClient(["ok"]).get("orders");
    await vi.advanceTimersByTimeAsync(FLUSH_DELAY_MS);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].events).toMatchObject([{ route: "device", ms: 45_000 }]);
  });

  it("qisqa almashish (Wi-Fi ↔ mobil) va oflaynsiz `online` — yozilmaydi", () => {
    go("online");
    go("offline");
    vi.advanceTimersByTime(MIN_OFFLINE_MS - 1);
    go("online");
    expect(stored()).toBeNull();
  });

  it("faqat ilova ekranda turgan vaqt: telefon qulflangan soatlar qo'shilmaydi", () => {
    go("offline");
    vi.advanceTimersByTime(5_000);
    show("hidden");
    vi.advanceTimersByTime(8 * 60 * 60_000);
    show("visible");
    vi.advanceTimersByTime(3_000);
    go("online");
    expect(stored()?.events).toMatchObject([{ ms: 8_000 }]);
  });

  it("butunlay yashirin paytdagi uzilish — yozilmaydi", () => {
    show("hidden");
    go("offline");
    vi.advanceTimersByTime(60_000);
    go("online");
    expect(stored()).toBeNull();
  });

  it("ilova oflayn ochilgan bo'lsa — ochilganidan sanaladi; bir sutkadan uzuni cheklanadi", () => {
    stop();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    stop = watchOfflinePeriods();
    vi.advanceTimersByTime(30 * 60 * 60_000);
    go("online");
    expect(stored()?.events).toMatchObject([{ ms: 24 * 60 * 60_000 }]);
  });
});
