import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setBusinessDaySchedule } from "../../../shared/lib/businessDay";
import { intakeHistoryHref, normalizeIntakeRange, useIntakeRange } from "./useIntakeRange";

/** rW9GHdyU — qabul kuni: sukut bugungi ISH KUNI, URL'da `from` / `to`, chegaralar backend bilan bir xil (366 kun). */
const setup = (route: string) =>
  renderHook(() => ({ intake: useIntakeRange(), search: useLocation().search }), {
    wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>,
  });

describe("useIntakeRange", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T10:00:00.000Z") }));
  afterEach(() => {
    setBusinessDaySchedule([]);
    vi.useRealTimers();
  });

  it("⭐ sukut — bugun: so'rovga sana qo'shilmaydi, URL toza", () => {
    const { result } = setup("/new-orders");
    expect(result.current.intake).toMatchObject({
      isToday: true,
      params: {},
      range: { from: "2026-12-01", to: "2026-12-01" },
      min: "2025-12-01",
      max: "2026-12-01",
    });
    expect(result.current.search).toBe("");
  });

  it("⭐ kun tanlansa — URL va so'rovda; sahifa raqami boshiga; bugunga qaytsa — toza", () => {
    const { result } = setup("/new-orders/37?tab=received&page=3");
    act(() => result.current.intake.setRange({ from: "2026-11-30", to: "2026-11-30" }));
    expect(result.current.search).toBe("?tab=received&from=2026-11-30&to=2026-11-30");
    expect(result.current.intake).toMatchObject({
      isToday: false,
      params: { start_day: "2026-11-30", end_day: "2026-11-30" },
    });
    act(() => result.current.intake.setRange({ from: "2026-12-01", to: "2026-12-01" }));
    expect(result.current.search).toBe("?tab=received");
    expect(result.current.intake.isToday).toBe(true);
  });

  it("kun 05:00 da almashsa — 01:30 da «bugun» hali kechagi sana", () => {
    setBusinessDaySchedule([{ from: "2026-11-01", time: "05:00" }]);
    vi.setSystemTime(new Date("2026-11-30T20:30:00.000Z")); // 01.12 01:30 Toshkent
    const { result } = setup("/new-orders");
    expect(result.current.intake.max).toBe("2026-11-30");
    expect(result.current.intake.isToday).toBe(true);
  });
});

describe("normalizeIntakeRange / intakeHistoryHref", () => {
  const normalize = (from: string, to: string) => normalizeIntakeRange({ from, to }, "2026-12-01", "2025-12-01");

  it("bittasi berilsa — o'sha kun; teskari — almashadi; kelajak va bir yildan eski — chegaraga", () => {
    expect(normalize("2026-11-30", "")).toEqual({ from: "2026-11-30", to: "2026-11-30" });
    expect(normalize("", "2026-11-29")).toEqual({ from: "2026-11-29", to: "2026-11-29" });
    expect(normalize("2026-11-30", "2026-11-20")).toEqual({ from: "2026-11-20", to: "2026-11-30" });
    expect(normalize("2020-01-01", "2027-05-05")).toEqual({ from: "2025-12-01", to: "2026-12-01" });
    expect(normalize("", "")).toEqual({ from: "2026-12-01", to: "2026-12-01" });
  });

  it("havola — «Qabul qilingan» shu kunlar bilan", () => {
    expect(intakeHistoryHref("37", { from: "2026-11-29", to: "2026-11-30" })).toBe(
      "/new-orders/37?tab=received&from=2026-11-29&to=2026-11-30",
    );
  });
});
