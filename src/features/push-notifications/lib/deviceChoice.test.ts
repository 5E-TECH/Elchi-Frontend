import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPushEnv, uninstallPushEnv } from "../test/pushEnv";
import {
  hasAnyPushChoice,
  PUSH_CHOICE_PREFIX,
  readPushChoice,
  usePushChoice,
  usePushPermission,
  writePushChoice,
} from "./deviceChoice";

describe("deviceChoice — push tanlovi foydalanuvchi VA qurilma bo'yicha", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    uninstallPushEnv();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("umumiy telefon: birining «on»i ikkinchisiga o'tmaydi", () => {
    expect(hasAnyPushChoice()).toBe(false);
    writePushChoice("42", "on");
    expect(readPushChoice("42")).toBe("on");
    expect(readPushChoice("43")).toBeNull();
    expect(readPushChoice(null)).toBeNull();
    expect(hasAnyPushChoice()).toBe(true);
  });

  it("buzilgan qiymat — tanlov yo'q deb o'qiladi", () => {
    window.localStorage.setItem(`${PUSH_CHOICE_PREFIX}42`, "ha");
    expect(readPushChoice("42")).toBeNull();
  });

  it("yozilgan tanlov ochiq ekranlarda darhol yangilanadi; boshqa tabdagi ham", () => {
    const { result } = renderHook(() => usePushChoice("42"));
    expect(result.current).toBeNull();
    act(() => writePushChoice("42", "off"));
    expect(result.current).toBe("off");
    act(() => {
      window.localStorage.setItem(`${PUSH_CHOICE_PREFIX}42`, "on");
      window.dispatchEvent(new Event("storage"));
    });
    expect(result.current).toBe("on");
  });

  it("saqlash bloklangan (xususiy rejim) — tanlov sahifa yopilguncha xotirada ishlaydi, xato chiqmaydi", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    writePushChoice("77", "off");
    expect(readPushChoice("77")).toBe("off");
    setItem.mockRestore();
    writePushChoice("77", "on");
    expect(window.localStorage.getItem(`${PUSH_CHOICE_PREFIX}77`)).toBe("on");
    expect(readPushChoice("77")).toBe("on");
  });

  it("⭐ brauzer sozlamasida ruxsat `default` ga qaytsa — tab ko'ringanda o'qiladi, «bloklangan»da qotmaydi", () => {
    const env = installPushEnv({ permission: "denied" });
    const { result } = renderHook(() => usePushPermission());
    expect(result.current).toBe("denied");
    env.notification.permission = "default";
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(result.current).toBe("default");
  });
});
