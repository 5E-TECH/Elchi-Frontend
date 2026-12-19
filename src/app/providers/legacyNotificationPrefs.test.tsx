import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type AppSettings } from "../../entities/settings";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  update: vi.fn(),
  updateSettings: vi.fn(),
}));

vi.mock("../../entities/notification-preferences/api/preferencesApi", () => ({
  getNotificationPreferences: mocks.get,
  updateNotificationPreferences: mocks.update,
}));

vi.mock("../../entities/settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../entities/settings")>();
  return { ...actual, useUpdateSettings: () => ({ mutate: mocks.updateSettings }) };
});

import {
  LEGACY_NOTIFICATIONS_RESET,
  hasLegacyNotificationChoices,
  legacyPreferenceChanges,
  useLegacyNotificationPrefsMigration,
} from "./legacyNotificationPrefs";

type Legacy = AppSettings["notifications"];
const legacy = (patch: Partial<Legacy>): Legacy => ({
  ...DEFAULT_SETTINGS.notifications,
  ...patch,
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

beforeEach(() => {
  mocks.get.mockReset().mockResolvedValue({ items: [] });
  mocks.update.mockReset().mockResolvedValue({ items: [] });
  mocks.updateSettings.mockReset();
});

describe("eski panel tanlovini backend sozlamasiga ko'chirish", () => {
  it("o'chirilgan kanal — umumiy kalit, o'chirilgan kategoriya — `kategoriya / all`; «Ilova ichida» ko'chirilmaydi", () => {
    expect(
      legacyPreferenceChanges(
        legacy({
          channels: { in_app: false, realtime: true, telegram: false, sms: false },
          muted_categories: ["finance", "marketing"],
        }),
      ),
    ).toEqual([
      { scope: "*", channel: "telegram", enabled: false },
      { scope: "*", channel: "sms", enabled: false },
      { scope: "finance", channel: "all", enabled: false },
      { scope: "marketing", channel: "all", enabled: false },
    ]);
    expect(hasLegacyNotificationChoices(DEFAULT_SETTINGS.notifications)).toBe(false);
  });

  it("sukut holatida hech narsa so'ralmaydi", async () => {
    renderHook(() => useLegacyNotificationPrefsMigration(DEFAULT_SETTINGS.notifications), {
      wrapper,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });

  it("backendda sozlama yo'q — eski tanlov yoziladi, so'ng eski yozuv sukutga qaytariladi (bir marta)", async () => {
    const value = legacy({ muted_categories: ["logistics"] });
    const { rerender } = renderHook(() => useLegacyNotificationPrefsMigration(value), { wrapper });
    await waitFor(() =>
      expect(mocks.updateSettings).toHaveBeenCalledWith(LEGACY_NOTIFICATIONS_RESET),
    );
    expect(mocks.update).toHaveBeenCalledWith([
      { scope: "logistics", channel: "all", enabled: false },
    ]);
    rerender();
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });

  it("yangi panelda allaqachon tanlagan — backend ustun, faqat eski yozuv tozalanadi", async () => {
    mocks.get.mockResolvedValue({ items: [{ scope: "*", channel: "sms", enabled: false }] });
    renderHook(() => useLegacyNotificationPrefsMigration(legacy({ muted_categories: ["order"] })), {
      wrapper,
    });
    await waitFor(() =>
      expect(mocks.updateSettings).toHaveBeenCalledWith(LEGACY_NOTIFICATIONS_RESET),
    );
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("backend xatosi — jim, eski yozuv o'zgarmaydi (keyingi ochilishda qayta)", async () => {
    mocks.get.mockRejectedValue(new Error("500"));
    renderHook(() => useLegacyNotificationPrefsMigration(legacy({ muted_categories: ["order"] })), {
      wrapper,
    });
    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });
});
