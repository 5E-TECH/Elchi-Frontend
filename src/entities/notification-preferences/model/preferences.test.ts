import { describe, expect, it } from "vitest";
import {
  applyPreferenceChanges,
  categoryChange,
  channelChange,
  isCategoryOn,
  isChannelOn,
  normalizePreferences,
} from "./preferences";

describe("notification preferences (backend `/notifications/preferences`)", () => {
  it("javob konverti ochiladi, noto'g'ri qatorlar tashlanadi", () => {
    expect(
      normalizePreferences({
        statusCode: 200,
        data: {
          items: [
            { scope: "*", channel: "sms", enabled: false, updated_at: "2026-12-19" },
            { scope: "order", channel: "all", enabled: "no" },
            null,
          ],
        },
      }),
    ).toEqual({ items: [{ scope: "*", channel: "sms", enabled: false }] });
    expect(normalizePreferences(undefined)).toEqual({ items: [] });
  });

  it("yozuv yo'q — hammasi yoqiq (reklama ham — ilova ichida)", () => {
    const empty = { items: [] };
    expect(isChannelOn(empty, "sms")).toBe(true);
    expect(isCategoryOn(empty, "order")).toBe(true);
    expect(isCategoryOn(empty, "marketing")).toBe(true);
  });

  it("o'chirish — `false`, yoqish — yozuvni olib tashlash (`null`, sukut)", () => {
    expect(channelChange("telegram", false)).toEqual({
      scope: "*",
      channel: "telegram",
      enabled: false,
    });
    expect(channelChange("telegram", true)).toEqual({
      scope: "*",
      channel: "telegram",
      enabled: null,
    });
    expect(categoryChange("finance", false)).toEqual({
      scope: "finance",
      channel: "all",
      enabled: false,
    });
    expect(categoryChange("finance", true)).toEqual({
      scope: "finance",
      channel: "all",
      enabled: null,
    });
  });

  it("optimistik kesh: o'zgarish qo'llanadi, `null` — yozuv yo'qoladi", () => {
    const prefs = applyPreferenceChanges(
      { items: [{ scope: "*", channel: "sms", enabled: false }] },
      [channelChange("sms", true), categoryChange("marketing", false)],
    );
    expect(prefs).toEqual({ items: [{ scope: "marketing", channel: "all", enabled: false }] });
    expect(isChannelOn(prefs, "sms")).toBe(true);
    expect(isCategoryOn(prefs, "marketing")).toBe(false);
  });
});
