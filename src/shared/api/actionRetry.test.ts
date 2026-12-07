import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTION_NETWORK_RETRY_DELAYS_MS, ACTION_ONLINE_WAIT_MS, withIdempotentActionRetry } from "./actionRetry";

/**
 * Sekin tarmoq tahlili 2-sabab (2026-12-07): `Idempotency-Key` + `retryIdempotent` bilan ketgan amalning javobi
 * umuman kelmasa — o'sha kalit va o'sha tana bilan jim qayta yuboriladi. Vaqt tugashi va server javobi qayta
 * yuborilmaydi.
 */
const ok = (config: InternalAxiosRequestConfig) => ({ data: "ok", status: 200, statusText: "OK", headers: {}, config });

type Result = "ok" | "network" | "timeout" | "500";

const setup = (results: Result[], epoch?: { value: number }) => {
  const seen: InternalAxiosRequestConfig[] = [];
  const base: AxiosAdapter = vi.fn(async (config) => {
    seen.push({ ...config });
    const next = results.shift() ?? "ok";
    if (next === "network") throw new AxiosError("Network Error", AxiosError.ERR_NETWORK, config, {});
    if (next === "timeout") throw new AxiosError("So'rov vaqti tugadi", AxiosError.ECONNABORTED, config, {});
    if (next === "500") {
      throw new AxiosError("fail", AxiosError.ERR_BAD_RESPONSE, config, {}, { ...ok(config), status: 500, data: {} });
    }
    return ok(config);
  });
  const api = axios.create({ baseURL: "http://api.test/", timeout: 20_000 });
  api.defaults.adapter = withIdempotentActionRetry(base, {
    getLoginEpoch: epoch ? () => epoch.value : undefined,
  });
  if (epoch) {
    api.interceptors.request.use((config) => {
      (config as InternalAxiosRequestConfig & { _loginEpoch?: number })._loginEpoch = epoch.value;
      return config;
    });
  }
  return { api, base, seen };
};

const KEYED = { headers: { "Idempotency-Key": "k-1" }, retryIdempotent: true } as const;

const setOnline = (online: boolean) => {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
};

describe("withIdempotentActionRetry", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setOnline(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    setOnline(true);
  });

  it("⭐ javob kelmasa — 2 s va 5 s dan keyin o'sha kalit va tana bilan qayta yuboriladi", async () => {
    const { api, base, seen } = setup(["network", "network", "ok"]);
    const promise = api.post("orders/sell/1", { comment: "x" }, KEYED);

    await vi.advanceTimersByTimeAsync(0);
    expect(base).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(ACTION_NETWORK_RETRY_DELAYS_MS[0]);
    expect(base).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(ACTION_NETWORK_RETRY_DELAYS_MS[1]);

    await expect(promise).resolves.toMatchObject({ data: "ok" });
    expect(base).toHaveBeenCalledTimes(3);
    const keys = seen.map((config) => axios.AxiosHeaders.from(config.headers).get("Idempotency-Key"));
    expect(keys).toEqual(["k-1", "k-1", "k-1"]);
    expect(new Set(seen.map((config) => config.data)).size).toBe(1);
  });

  it("uch marta javobsiz — asl tarmoq xatosi bilan rad etiladi (3 urinish)", async () => {
    const { api, base } = setup(["network", "network", "network", "ok"]);
    const promise = api.post("orders/sell/1", {}, KEYED).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10_000);

    const error = (await promise) as AxiosError;
    expect(error.code).toBe(AxiosError.ERR_NETWORK);
    expect(base).toHaveBeenCalledTimes(3);
  });

  it("vaqt tugashi va server javobi (500) — qayta yuborilmaydi", async () => {
    const timeout = setup(["timeout", "ok"]);
    const timedOut = timeout.api.post("orders/sell/1", {}, KEYED).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(((await timedOut) as AxiosError).code).toBe(AxiosError.ECONNABORTED);
    expect(timeout.base).toHaveBeenCalledTimes(1);

    const server = setup(["500", "ok"]);
    const failed = server.api.post("orders/sell/1", {}, KEYED).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(((await failed) as AxiosError).response?.status).toBe(500);
    expect(server.base).toHaveBeenCalledTimes(1);
  });

  it("kalitsiz, belgisiz yoki o'qish so'rovi — qayta yuborilmaydi", async () => {
    const cases = [
      (api: ReturnType<typeof setup>["api"]) => api.post("orders/sell/1", {}, { retryIdempotent: true }),
      (api: ReturnType<typeof setup>["api"]) => api.post("orders/sell/1", {}, { headers: { "Idempotency-Key": "k" } }),
      (api: ReturnType<typeof setup>["api"]) => api.get("orders/1", KEYED),
    ];
    for (const send of cases) {
      const { api, base } = setup(["network", "ok"]);
      const result = send(api).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(((await result) as AxiosError).code).toBe(AxiosError.ERR_NETWORK);
      expect(base).toHaveBeenCalledTimes(1);
    }
  });

  it("brauzer oflayn — avval `online` kutiladi, keyin qayta yuboriladi", async () => {
    const { api, base } = setup(["network", "ok"]);
    setOnline(false);
    const promise = api.post("orders/cancel/1", {}, KEYED);

    await vi.advanceTimersByTimeAsync(ACTION_NETWORK_RETRY_DELAYS_MS[0] + 1_000);
    expect(base).toHaveBeenCalledTimes(1);

    setOnline(true);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(ACTION_NETWORK_RETRY_DELAYS_MS[0]);

    await expect(promise).resolves.toMatchObject({ data: "ok" });
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("oflayn uzoq qolsa — kutish chegarasidan keyin baribir bir marta urinadi", async () => {
    const { api, base } = setup(["network", "ok"]);
    setOnline(false);
    const promise = api.post("orders/cancel/1", {}, KEYED);

    await vi.advanceTimersByTimeAsync(ACTION_ONLINE_WAIT_MS + ACTION_NETWORK_RETRY_DELAYS_MS[0]);

    await expect(promise).resolves.toMatchObject({ data: "ok" });
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("boshqa kirish (login davri o'zgardi) — qayta yuborilmaydi", async () => {
    const epoch = { value: 1 };
    const { api, base } = setup(["network", "ok"], epoch);
    const promise = api.post("orders/sell/1", {}, KEYED).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(0);
    epoch.value = 2;
    await vi.advanceTimersByTimeAsync(10_000);

    expect(((await promise) as AxiosError).code).toBe(AxiosError.ERR_NETWORK);
    expect(base).toHaveBeenCalledTimes(1);
  });
});
