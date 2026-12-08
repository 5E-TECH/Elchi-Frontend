import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Sekin tarmoq (2026-12-07): global qidiruv yangi harf yozilganda eskirgan so'rovni bekor qiladi (`signal`) va xatosi
 * qidiruv ro'yxatining o'zida ko'rinadi — global «Internet aloqasi yo'q» ochilmaydi (`silentNetworkError`).
 */
const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../../shared/api/api", () => ({ api: { get: mocks.get } }));

import { useGlobalSearch } from "./useGlobalSearch";

const wrapper = (client: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };

afterEach(() => {
  mocks.get.mockReset();
});

describe("useGlobalSearch", () => {
  it("⭐ so'rov `signal` va `silentNetworkError` bilan ketadi; matn almashsa eskisi bekor qilinadi", async () => {
    const signals: AbortSignal[] = [];
    mocks.get.mockImplementation((_url: string, config: { signal: AbortSignal; params: { q: string } }) => {
      signals.push(config.signal);
      if (config.params.q === "eski") return new Promise(() => undefined);
      return Promise.resolve({ data: { data: { items: [], meta: { total: 0 } } } });
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { rerender, result } = renderHook(({ q }) => useGlobalSearch({ q }), {
      wrapper: wrapper(client),
      initialProps: { q: "eski" },
    });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));
    expect(mocks.get.mock.calls[0][1]).toMatchObject({ silentNetworkError: true });
    expect(signals[0].aborted).toBe(false);

    rerender({ q: "yangi" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);

    const query = client.getQueryCache().find({ queryKey: ["global-search", { q: "yangi" }] });
    expect(query?.meta).toMatchObject({ silentError: true });
    client.clear();
  });
});
