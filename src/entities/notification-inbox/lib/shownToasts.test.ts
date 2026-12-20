import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markNotificationShown, resetShownNotifications, wasNotificationShown } from "./shownToasts";

describe("shownToasts — bitta xabar ikki yo'ldan (jonli kanal va push) bir marta ko'rinadi", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetShownNotifications();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shu `id` va shu matn — ko'rsatilgan; matni yangilangan (guruhlangan) xabar — yangi", () => {
    markNotificationShown({ id: "1", title: "Bekorlar", body: "3 ta" });
    expect(wasNotificationShown({ id: "1", title: "Bekorlar", body: "3 ta" })).toBe(true);
    expect(wasNotificationShown({ id: "1", title: "Bekorlar", body: "5 ta" })).toBe(false);
    expect(wasNotificationShown({ id: "2", title: "Bekorlar", body: "3 ta" })).toBe(false);
  });

  it("matnsiz: `null` va yo'q maydon bir xil; push 1000 belgida kesgan uzun matn ham taniladi", () => {
    markNotificationShown({ id: "1", title: "Qop", body: null });
    expect(wasNotificationShown({ id: "1", title: "Qop" })).toBe(true);
    const body = "a".repeat(3_000);
    markNotificationShown({ id: "2", title: "Uzun", body: body.slice(0, 1_000) });
    expect(wasNotificationShown({ id: "2", title: "Uzun", body })).toBe(true);
  });

  it("`id` siz xabar yozilmaydi; 10 daqiqadan keyin unutiladi", () => {
    markNotificationShown({ title: "Signal" });
    expect(wasNotificationShown({ title: "Signal" })).toBe(false);
    markNotificationShown({ id: "1", title: "Qop" });
    vi.advanceTimersByTime(10 * 60_000);
    expect(wasNotificationShown({ id: "1", title: "Qop" })).toBe(false);
  });
});
