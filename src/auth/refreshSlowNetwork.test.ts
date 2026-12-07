import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Sekin tarmoq tahlili 3-sabab (2026-12-07): soatlik token yangilash.
 *  - sessiya ichidagi yangilash uzilishda ham qayta so'raydi (ilgari bitta 15 s lik urinish edi);
 *  - muddat tugashiga 5 daqiqa qolganda yangilash fonda boshlanadi — so'rov uni kutmaydi;
 *  - fon so'rovi (`silentNetworkError`) sababli yangilash yiqilsa — global «Internet aloqasi yo'q» ochilmaydi.
 */
const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn<() => string | null>(),
  getSessionMetadata: vi.fn(),
  refreshAccessToken: vi.fn<(options?: { retryNetwork?: boolean }) => Promise<string>>(),
  logoutAndRedirect: vi.fn(),
  emitNetworkError: vi.fn(),
  classifyNetworkFailure: vi.fn(async () => undefined),
}));

vi.mock("./tokenStorage", () => ({
  default: {
    getAccessToken: mocks.getAccessToken,
    getSessionMetadata: mocks.getSessionMetadata,
  },
}));

vi.mock("./authService", () => ({
  refreshAccessToken: mocks.refreshAccessToken,
  logoutAndRedirect: mocks.logoutAndRedirect,
}));

vi.mock("./networkError", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./networkError")>()),
  emitNetworkError: mocks.emitNetworkError,
  classifyNetworkFailure: mocks.classifyNetworkFailure,
}));

import {
  PROACTIVE_REFRESH_COOLDOWN_MS,
  PROACTIVE_REFRESH_WINDOW_MS,
  prepareAccessToken,
  refreshInBackgroundIfDue,
  resetProactiveRefreshForTests,
  setupAuthInterceptors,
} from "./setupInterceptors";

const NOW = 1_800_000_000_000;

const expiresIn = (ms: number) =>
  mocks.getSessionMetadata.mockReturnValue({
    accessTokenExpiresAt: NOW + ms,
    refreshTokenExpiresAt: NOW + 24 * 60 * 60_000,
    refreshTokenWarnAt: null,
  });

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("token yangilash — sekin internet", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    vi.clearAllMocks();
    resetProactiveRefreshForTests();
    mocks.getAccessToken.mockReturnValue("old-token");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sessiya ichidagi yangilash `retryNetwork` bilan so'raladi", async () => {
    expiresIn(-1_000);
    mocks.refreshAccessToken.mockResolvedValue("new-token");

    await expect(prepareAccessToken()).resolves.toBe("new-token");
    expect(mocks.refreshAccessToken).toHaveBeenCalledWith({ retryNetwork: true });
  });

  it("⭐ muddatga 5 daqiqadan kam qolsa — joriy token darhol qaytadi, yangilash fonda", async () => {
    expiresIn(2 * 60_000);
    let resolveRefresh: (token: string) => void = () => undefined;
    mocks.refreshAccessToken.mockReturnValue(new Promise((resolve) => (resolveRefresh = resolve)));

    await expect(prepareAccessToken()).resolves.toBe("old-token");
    expect(mocks.refreshAccessToken).toHaveBeenCalledTimes(1);

    // Fondagi yangilash davom etayotganda keyingi so'rovlar yana refresh boshlamaydi.
    await expect(prepareAccessToken()).resolves.toBe("old-token");
    expect(mocks.refreshAccessToken).toHaveBeenCalledTimes(1);
    resolveRefresh("new-token");
    await flush();
  });

  it("muddatga ko'p qolgan bo'lsa — fonda yangilanmaydi", async () => {
    expiresIn(PROACTIVE_REFRESH_WINDOW_MS + 60_000);

    await expect(prepareAccessToken()).resolves.toBe("old-token");
    expect(mocks.refreshAccessToken).not.toHaveBeenCalled();
  });

  it("fondagi yangilash yiqilsa — hech narsa ko'rsatilmaydi va 30 s davomida qayta urinilmaydi", async () => {
    expiresIn(60_000);
    mocks.refreshAccessToken.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"));

    refreshInBackgroundIfDue(NOW);
    await flush();
    expect(mocks.refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(mocks.emitNetworkError).not.toHaveBeenCalled();
    expect(mocks.logoutAndRedirect).not.toHaveBeenCalled();

    vi.setSystemTime(NOW + PROACTIVE_REFRESH_COOLDOWN_MS - 1_000);
    refreshInBackgroundIfDue();
    expect(mocks.refreshAccessToken).toHaveBeenCalledTimes(1);

    vi.setSystemTime(NOW + PROACTIVE_REFRESH_COOLDOWN_MS + 1_000);
    refreshInBackgroundIfDue();
    expect(mocks.refreshAccessToken).toHaveBeenCalledTimes(2);
    await flush();
  });

  it("token yoki muddat ma'lumoti yo'q — fon yangilash yo'q", () => {
    mocks.getAccessToken.mockReturnValue(null);
    expiresIn(60_000);
    refreshInBackgroundIfDue(NOW);
    mocks.getAccessToken.mockReturnValue("old-token");
    mocks.getSessionMetadata.mockReturnValue({
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
      refreshTokenWarnAt: null,
    });
    refreshInBackgroundIfDue(NOW);
    expect(mocks.refreshAccessToken).not.toHaveBeenCalled();
  });

  it("⭐ fon so'rovi (`silentNetworkError`) yangilash yiqilsa — xabar jim; oddiy so'rov — xabar chiqadi", async () => {
    expiresIn(-1_000);
    const networkError = new AxiosError("Network Error", "ERR_NETWORK");
    mocks.refreshAccessToken.mockRejectedValue(networkError);

    let requestHandler: (config: unknown) => Promise<unknown> = async (config) => config;
    const api = {
      interceptors: {
        request: { use: (fn: typeof requestHandler) => (requestHandler = fn) },
        response: { use: () => undefined },
      },
    };
    setupAuthInterceptors(api as never);

    await expect(requestHandler({ headers: {}, silentNetworkError: true })).rejects.toBe(networkError);
    expect(mocks.emitNetworkError).toHaveBeenLastCalledWith(networkError, { silent: true });

    await expect(requestHandler({ headers: {} })).rejects.toBe(networkError);
    expect(mocks.emitNetworkError).toHaveBeenLastCalledWith(networkError, { silent: false });
    expect(mocks.logoutAndRedirect).not.toHaveBeenCalled();
  });
});
