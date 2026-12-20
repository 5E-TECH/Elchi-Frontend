import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({ patch: vi.fn() }));
vi.mock("../../../shared/api/instance", () => ({ api: { patch: mocks.patch } }));

import { useMarkInboxRead } from "./useInboxMutations";
import { queryKeys } from "../../../shared/config/queryKeys";
import type { InboxCounts, InboxListResult, InboxUnread } from "../../../entities/notification-inbox";

const listKey = queryKeys.notificationsInbox.list({ page: 1, limit: 20 });
const countKey = queryKeys.notificationsInbox.unreadCount;

const countsKey = queryKeys.notificationsInbox.counts;

const seededCounts = () =>
  ({
    categories: { order: { total: 9, unread: 3 }, finance: { total: 2, unread: 1 } },
    unread: 4,
    important_unread: 2,
  }) as InboxCounts;

const seededList = (over: Partial<InboxListResult["items"][number]> = {}): InboxListResult => ({
  items: [
    {
      id: "1",
      type: "order.sold",
      category: "order",
      priority: "normal",
      title: "Sold",
      body: null,
      data: null,
      link: null,
      is_read: false,
      read_at: null,
      created_at: "2026-08-12T00:00:00Z",
      ...over,
    },
  ],
  unread: 3,
  page: 1,
  limit: 20,
  total: 1,
  totalPages: 1,
});

const makeClient = (over: Parameters<typeof seededList>[0] = {}, unread: InboxUnread = { unread: 4, important_unread: 2 }) => {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  qc.setQueryData(listKey, seededList(over));
  qc.setQueryData(countKey, unread);
  qc.setQueryData(countsKey, seededCounts());
  return qc;
};

const wrapperFor = (qc: QueryClient) => {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
};

describe("useMarkInboxRead — optimistic update + rollback", () => {
  beforeEach(() => {
    mocks.patch.mockReset();
  });

  it("optimistically marks the item read and decrements the unread counters", async () => {
    const qc = makeClient();
    let resolvePatch!: () => void;
    mocks.patch.mockReturnValue(new Promise<void>((resolve) => (resolvePatch = resolve)));

    const { result } = renderHook(() => useMarkInboxRead(), { wrapper: wrapperFor(qc) });
    act(() => {
      result.current.mutate({ id: "1", read: true });
    });

    await waitFor(() => {
      const list = qc.getQueryData<InboxListResult>(listKey);
      expect(list?.items[0].is_read).toBe(true);
      expect(list?.unread).toBe(2);
      expect(qc.getQueryData(countKey)).toEqual({ unread: 3, important_unread: 2 });
      // Quti sanog'i ham: kategoriya chipi va umumiy son; oddiy xabar muhimlar soniga tegmaydi.
      expect(qc.getQueryData(countsKey)).toEqual({
        categories: { order: { total: 9, unread: 2 }, finance: { total: 2, unread: 1 } },
        unread: 3,
        important_unread: 2,
      });
    });

    resolvePatch();
  });

  it.each(["high", "critical"] as const)("⭐ muhim (%s) o'qilsa ikkala son — o'qilmagan va muhim — darhol kamayadi", async (priority) => {
    const qc = makeClient({ priority });
    mocks.patch.mockReturnValue(new Promise<void>(() => undefined));
    const { result } = renderHook(() => useMarkInboxRead(), { wrapper: wrapperFor(qc) });
    act(() => result.current.mutate({ id: "1", read: true }));
    await waitFor(() => expect(qc.getQueryData(countKey)).toEqual({ unread: 3, important_unread: 1 }));
    expect(qc.getQueryData<InboxCounts>(countsKey)).toMatchObject({ unread: 3, important_unread: 1 });

    act(() => result.current.mutate({ id: "1", read: false }));
    await waitFor(() => expect(qc.getQueryData(countKey)).toEqual({ unread: 4, important_unread: 2 }));
  });

  it("qator keshda yo'q (toastdan ochildi) — muhimligi so'rov bilan keladi; eski backendda `null` qoladi", async () => {
    const qc = makeClient();
    mocks.patch.mockReturnValue(new Promise<void>(() => undefined));
    const { result } = renderHook(() => useMarkInboxRead(), { wrapper: wrapperFor(qc) });
    act(() => result.current.mutate({ id: "77", read: true, priority: "high" }));
    await waitFor(() => expect(qc.getQueryData(countKey)).toEqual({ unread: 3, important_unread: 1 }));

    const old = makeClient({}, { unread: 4, important_unread: null });
    const second = renderHook(() => useMarkInboxRead(), { wrapper: wrapperFor(old) });
    act(() => second.result.current.mutate({ id: "77", read: true, priority: "high" }));
    await waitFor(() => expect(old.getQueryData(countKey)).toEqual({ unread: 3, important_unread: null }));
  });

  it("allaqachon o'qilgan xabar yana ochilsa — sonlar o'zgarmaydi", async () => {
    const qc = makeClient({ is_read: true, priority: "high" });
    mocks.patch.mockReturnValue(new Promise<void>(() => undefined));
    const { result } = renderHook(() => useMarkInboxRead(), { wrapper: wrapperFor(qc) });
    act(() => result.current.mutate({ id: "1", read: true }));
    await waitFor(() => expect(mocks.patch).toHaveBeenCalled());
    expect(qc.getQueryData(countKey)).toEqual({ unread: 4, important_unread: 2 });
  });

  it("rolls back the cache when the request fails", async () => {
    const qc = makeClient();
    mocks.patch.mockRejectedValue(new Error("boom"));

    const { result } = renderHook(() => useMarkInboxRead(), { wrapper: wrapperFor(qc) });
    act(() => {
      result.current.mutate({ id: "1", read: true });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const list = qc.getQueryData<InboxListResult>(listKey);
    expect(list?.items[0].is_read).toBe(false);
    expect(list?.unread).toBe(3);
    expect(qc.getQueryData(countKey)).toEqual({ unread: 4, important_unread: 2 });
    expect(qc.getQueryData(countsKey)).toEqual(seededCounts());
  });
});
