import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOutcomeUnknown, LATE_RESULT_REFRESH_MS, refreshAfterAction } from "./unknownOutcome";

const httpError = (status: number) => ({ isAxiosError: true, response: { status, data: {} } });
const timeout = { isAxiosError: true, code: "ECONNABORTED", message: "So'rov vaqti tugadi", request: {} };

describe("isOutcomeUnknown", () => {
  it.each([502, 504, 522, 524])("%i — noma'lum", (status) => {
    expect(isOutcomeUnknown(httpError(status))).toBe(true);
  });

  it.each([400, 403, 404, 409, 500, 503])("%i — server aniq javob bergan", (status) => {
    expect(isOutcomeUnknown(httpError(status))).toBe(false);
  });

  it("javobsiz (vaqt, tarmoq) — noma'lum; oddiy xato — yo'q", () => {
    expect(isOutcomeUnknown(timeout)).toBe(true);
    expect(isOutcomeUnknown({ isAxiosError: true, code: "ERR_NETWORK", request: {} })).toBe(true);
    expect(isOutcomeUnknown(new Error("x"))).toBe(false);
    expect(isOutcomeUnknown(null)).toBe(false);
  });
});

describe("refreshAfterAction", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("muvaffaqiyat va aniq xatoda bir marta, noma'lum natijada 10 s dan keyin yana", () => {
    const refresh = vi.fn();
    refreshAfterAction(null, refresh);
    refreshAfterAction(httpError(409), refresh);
    vi.advanceTimersByTime(LATE_RESULT_REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(2);

    refresh.mockClear();
    refreshAfterAction(httpError(504), refresh);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LATE_RESULT_REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
