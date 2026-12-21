import { describe, expect, it } from "vitest";
import type { InboxNotification } from "../../../entities/notification-inbox";
import { groupInboxPage, inboxDayLabel, localDayKey } from "./groupInbox";

const row = (id: string, is_read: boolean, created_at: string): InboxNotification => ({
  id,
  type: "order.sold",
  category: "order",
  priority: "normal",
  title: `Xabar ${id}`,
  body: null,
  data: null,
  link: null,
  is_read,
  read_at: null,
  created_at,
});

const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();

describe("groupInboxPage (2026-12-21)", () => {
  it("o'qilmaganlar API tartibida birinchi; o'qilganlar kun chegarasida yangi guruh", () => {
    const sections = groupInboxPage([
      row("1", true, local(2026, 12, 21, 15)),
      row("2", false, local(2026, 12, 21, 14)),
      row("3", true, local(2026, 12, 21, 9)),
      row("4", true, local(2026, 12, 20)),
      row("5", false, local(2026, 12, 19)),
      row("6", true, local(2026, 12, 19)),
    ]);
    expect(sections.unread.map((item) => item.id)).toEqual(["2", "5"]);
    expect(sections.earlier.map((group) => [group.day, group.items.map((item) => item.id)])).toEqual([
      ["2026-12-21", ["1", "3"]],
      ["2026-12-20", ["4"]],
      ["2026-12-19", ["6"]],
    ]);
    expect(sections.showSectionTitles).toBe(true);
  });

  it("bitta guruh bo'lsa «Yangi/Avvalgilar» sarlavhasi kerak emas", () => {
    expect(groupInboxPage([row("1", false, local(2026, 12, 21))]).showSectionTitles).toBe(false);
    expect(groupInboxPage([row("1", true, local(2026, 12, 21))]).showSectionTitles).toBe(false);
    expect(groupInboxPage([])).toEqual({ unread: [], earlier: [], showSectionTitles: false });
  });

  it("sanasi yaroqsiz qator — sarlavhasiz guruh (yo'qolmaydi)", () => {
    const sections = groupInboxPage([row("1", true, ""), row("2", true, "bad")]);
    expect(sections.earlier).toEqual([{ day: "", items: [expect.objectContaining({ id: "1" }), expect.objectContaining({ id: "2" })] }]);
  });
});

describe("inboxDayLabel", () => {
  const now = new Date(2026, 0, 1, 10);
  it("«Bugun», «Kecha» (yil chegarasida ham), eskirog'i — KK.OO.YYYY", () => {
    expect(inboxDayLabel(localDayKey(now), "uz", now)).toBe("Bugun");
    expect(inboxDayLabel("2025-12-31", "uz", now)).toBe("Kecha");
    expect(inboxDayLabel("2025-12-31", "ru", now)).toBe("Вчера");
    expect(inboxDayLabel("2025-12-30", "en", now)).toBe("30.12.2025");
    expect(inboxDayLabel("", "uz", now)).toBe("");
  });
});
