import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../shared/api/api";
import { subtractUnsentCancelledCount, useUnsentCancelledCount } from "./unsentCancelledCount";

/** «Hammasini jo'natish — N ta» soni — `GET post/cancel/unsent-count` (2026-12-20). */
const setup = (enabled = true) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(() => useUnsentCancelledCount({ enabled }), { wrapper }) };
};

describe("useUnsentCancelledCount", () => {
  let get: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.restoreAllMocks();
    get = vi.spyOn(api, "get");
  });

  it("⭐ server aynan jo'natadigani (`data.count`), yo'li `post/cancel/unsent-count`; kelguncha — `undefined`", async () => {
    get.mockResolvedValue({ data: { statusCode: 200, data: { count: "83", total_price: 12_500_000 } } });
    const { result } = setup();
    expect(result.current).toBeUndefined();
    await waitFor(() => expect(result.current).toBe(83));
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("post/cancel/unsent-count", { silentNetworkError: true });
  });

  it("eski backend (404) yoki tushunarsiz javob — `null`; nol — nol (noma'lum emas)", async () => {
    get.mockRejectedValueOnce({ response: { status: 404 } });
    const failed = setup();
    await waitFor(() => expect(failed.result.current).toBeNull());

    get.mockResolvedValueOnce({ data: { data: [] } });
    const odd = setup();
    await waitFor(() => expect(odd.result.current).toBeNull());

    get.mockResolvedValueOnce({ data: { data: { count: 0 } } });
    const empty = setup();
    await waitFor(() => expect(empty.result.current).toBe(0));
  });

  it("o'chiq bo'lsa so'ralmaydi", () => {
    const { result } = setup(false);
    expect(result.current).toBeUndefined();
    expect(get).not.toHaveBeenCalled();
  });

  it("jo'natilgach darhol kamayadi; noma'lum son noma'lumligicha qoladi", async () => {
    get.mockResolvedValue({ data: { data: { count: 30 } } });
    const { client, result } = setup();
    await waitFor(() => expect(result.current).toBe(30));
    act(() => void subtractUnsentCancelledCount(client, 27));
    await waitFor(() => expect(result.current).toBe(3));

    const other = new QueryClient();
    subtractUnsentCancelledCount(other, 5);
    expect(other.getQueryData(["orders", "unsent-cancelled-count"])).toBeUndefined();
  });
});
