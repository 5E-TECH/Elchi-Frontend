import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestStore } from "../../test/test-utils";
import { FULL_LIST_LIMIT, REFERENCE_LIST_STALE_MS, referenceListQueryOptions } from "./listLimits";
import { queryKeys } from "./queryKeys";
import { useMarkets } from "../../entities/markets";
import { useBranches } from "../../entities/branch/api/useBranches";
import { useUser } from "../../entities/user/api/userApi";

/**
 * To'liq tanlash ro'yxatlari keshi (prod Worker loglari, 2026-12-03): `limit: FULL_LIST_LIMIT` bilan so'raladigan
 * marketlar / filiallar / kuryerlar / menejerlar / foydalanuvchilar 5 daqiqa yangi hisoblanadi; sahifalangan
 * boshqaruv ro'yxatlari — QueryClient sukuti (30 s). O'zgartiruvchi amal esa uzoq keshni ham darhol eskirtiradi.
 */
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../api/api", () => ({ api }));
vi.mock("../api/instance", () => ({ api }));

const APP_DEFAULT_STALE_MS = 30_000; // app/lib/provider.tsx bilan bir xil
const FULL = { status: "active", limit: FULL_LIST_LIMIT } as const;
const PAGED = { status: "active", page: 1, limit: 10 } as const;

const setup = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: APP_DEFAULT_STALE_MS }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={createTestStore()}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </Provider>
  );
  return { queryClient, wrapper };
};

/** Shu kalitdagi so'rovning amaldagi `staleTime` i (QueryClient sukuti bilan birlashtirilgan). */
const staleTimeOf = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
  (queryClient.getQueryCache().find({ queryKey, exact: true })?.options as { staleTime?: unknown } | undefined)?.staleTime;

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue({ data: { data: [] } });
  api.post.mockResolvedValue({ data: { data: {} } });
});

describe("referenceListQueryOptions", () => {
  it("to'liq ro'yxat (limit ≥ FULL_LIST_LIMIT) — 5 daqiqa", () => {
    expect(REFERENCE_LIST_STALE_MS).toBe(5 * 60_000);
    expect(referenceListQueryOptions({ limit: FULL_LIST_LIMIT })).toEqual({ staleTime: REFERENCE_LIST_STALE_MS });
    expect(referenceListQueryOptions({ limit: String(FULL_LIST_LIMIT), status: "active" })).toEqual({
      staleTime: REFERENCE_LIST_STALE_MS,
    });
  });

  it("⭐ sahifalangan / limitsiz so'rov — BO'SH obyekt (staleTime: undefined sukutni 0 ga tushirardi)", () => {
    for (const params of [{ limit: 10 }, { page: 2, limit: 100 }, {}, undefined, null, { limit: "abc" }]) {
      const options = referenceListQueryOptions(params);
      expect(options).toEqual({});
      expect("staleTime" in options).toBe(false);
    }
  });
});

describe("hooklar: to'liq ro'yxat — 5 daqiqa, sahifalangan — sukut (30 s)", () => {
  it("marketlar (useGetMarkets)", async () => {
    const { queryClient, wrapper } = setup();
    renderHook(
      () => {
        const { useGetMarkets } = useMarkets();
        useGetMarkets(FULL);
        useGetMarkets(PAGED);
      },
      { wrapper },
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(staleTimeOf(queryClient, ["markets", FULL])).toBe(REFERENCE_LIST_STALE_MS);
    expect(staleTimeOf(queryClient, ["markets", PAGED])).toBe(APP_DEFAULT_STALE_MS);
  });

  it("filiallar (useBranches)", async () => {
    const { queryClient, wrapper } = setup();
    const full = { page: 1, status: "active", limit: FULL_LIST_LIMIT } as const;
    renderHook(
      () => {
        useBranches(full);
        useBranches(PAGED);
      },
      { wrapper },
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(staleTimeOf(queryClient, queryKeys.branches.list(full))).toBe(REFERENCE_LIST_STALE_MS);
    expect(staleTimeOf(queryClient, queryKeys.branches.list(PAGED))).toBe(APP_DEFAULT_STALE_MS);
  });

  it("kuryerlar, menejerlar, foydalanuvchilar (useUser)", async () => {
    const { queryClient, wrapper } = setup();
    renderHook(
      () => {
        const { useGetCouriers, useGetManagers } = useUser();
        useGetCouriers(FULL);
        useGetCouriers(PAGED);
        useGetManagers(FULL);
      },
      { wrapper },
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
    expect(staleTimeOf(queryClient, ["couriers", FULL])).toBe(REFERENCE_LIST_STALE_MS);
    expect(staleTimeOf(queryClient, ["couriers", PAGED])).toBe(APP_DEFAULT_STALE_MS);
    expect(staleTimeOf(queryClient, ["managers", FULL])).toBe(REFERENCE_LIST_STALE_MS);
  });

  it("⭐ uzoq kesh ham o'zgartiruvchi amaldan keyin DARHOL eskiradi (yangi kuryer kutilmaydi)", async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(["couriers", FULL], { data: [] });
    const { result } = renderHook(() => useUser(), { wrapper });
    expect(queryClient.getQueryState(["couriers", FULL])?.isInvalidated).toBe(false);
    await act(async () => {
      await result.current.createCourier.mutateAsync({ name: "K", phone_number: "+998901112233", password: "1234" });
    });
    expect(queryClient.getQueryState(["couriers", FULL])?.isInvalidated).toBe(true);
  });
});
