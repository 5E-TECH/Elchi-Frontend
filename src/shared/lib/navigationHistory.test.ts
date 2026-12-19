import { describe, expect, it } from "vitest";
import { canStepBack, canStepForward, findReturnEntry, recordEntry, type HistoryLog } from "./navigationHistory";

/** Yo'l tarixi — sof qoidalar (router va `sessionStorage` siz). Ega 2026-12-19. */
const EMPTY: HistoryLog = { index: null, entries: [] };

type Step = [action: "PUSH" | "REPLACE" | "POP", index: number, url: string, fromMenu?: boolean];
const walk = (...steps: Step[]) =>
  steps.reduce<HistoryLog>(
    (log, [action, index, url, fromMenu]) => recordEntry(log, { index, url, ...(fromMenu ? { fromMenu } : {}) }, action),
    EMPTY,
  );

describe("recordEntry — orqaga / oldinga", () => {
  it("birinchi sahifada ikkala tomon ham yopiq", () => {
    const log = walk(["POP", 0, "/orders"]);
    expect([canStepBack(log), canStepForward(log)]).toEqual([false, false]);
  });

  it("⭐ ichiga kirib qaytilsa — oldinga ochiq, filtrlangan manzil joyida", () => {
    const log = walk(["POP", 0, "/orders"], ["REPLACE", 0, "/orders?page=3"], ["PUSH", 1, "/orders/edit/7"], ["POP", 0, "/orders?page=3"]);
    expect([canStepBack(log), canStepForward(log)]).toEqual([false, true]);
    expect(log.entries.map((entry) => entry.url)).toEqual(["/orders?page=3", "/orders/edit/7"]);
  });

  it("orqaga qaytib filtr o'zgartirilsa oldindagi sahifa saqlanadi, yangi sahifa ochilsa — o'chadi", () => {
    const back = walk(["POP", 0, "/orders"], ["PUSH", 1, "/orders/edit/7"], ["POP", 0, "/orders"], ["REPLACE", 0, "/orders?page=2"]);
    expect(canStepForward(back)).toBe(true);
    const pushed = recordEntry(back, { index: 1, url: "/orders/edit/9" }, "PUSH");
    expect(canStepForward(pushed)).toBe(false);
    expect(pushed.entries.at(-1)?.url).toBe("/orders/edit/9");
  });

  it("⭐ kirish sahifasidan keyin chiqib ketilgan sessiya sahifasiga qaytilmaydi", () => {
    const log = walk(["POP", 0, "/orders"], ["PUSH", 1, "/orders/edit/7"], ["PUSH", 2, "/login"], ["PUSH", 3, "/"]);
    expect(canStepBack(log)).toBe(false);
    expect(walk(["POP", 4, "/login"], ["REPLACE", 4, "/"]).entries).toHaveLength(1);
  });

  it("ro'yxatda yo'q yoki manzili boshqa yozuvga o'tilsa — tarix shu joydan boshlanadi (taxmin yo'q)", () => {
    expect(canStepBack(walk(["POP", 0, "/a"], ["PUSH", 1, "/b"], ["POP", 7, "/c"]))).toBe(false);
    expect(canStepForward(walk(["POP", 0, "/a"], ["PUSH", 1, "/b"], ["POP", 0, "/boshqa"]))).toBe(false);
  });
});

describe("findReturnEntry — «← ro'yxat» qayerga qaytaradi", () => {
  it("⭐ tafsilotdan — ro'yxatning oxirgi (filtrlangan) holatiga", () => {
    const log = walk(["POP", 0, "/all-users?role=market&page=3"], ["PUSH", 1, "/all-users/15"]);
    expect(findReturnEntry(log, "/all-users")).toEqual({ delta: -1, url: "/all-users?role=market&page=3" });
  });

  it("oradagi sahifalar (tahrirlash) sakrab o'tiladi — eng yaqin ro'yxat", () => {
    const log = walk(["POP", 0, "/branches?search=a"], ["PUSH", 1, "/branches/3"], ["PUSH", 2, "/all-users/5"], ["PUSH", 3, "/branches/3"]);
    expect(findReturnEntry(log, "/branches")).toEqual({ delta: -3, url: "/branches?search=a" });
  });

  it("havoladan to'g'ridan-to'g'ri ochilgan — tarixda ro'yxat yo'q", () => {
    expect(findReturnEntry(walk(["POP", 0, "/all-users/15"]), "/all-users")).toBeNull();
    expect(findReturnEntry(EMPTY, "/all-users")).toBeNull();
  });

  it("⭐ menyudan boshqa bo'limga o'tilgan bo'lsa undan oldingi ro'yxat hisobga olinmaydi", () => {
    const log = walk(["POP", 0, "/orders?page=3"], ["PUSH", 1, "/", true], ["PUSH", 2, "/orders/edit/7"]);
    expect(findReturnEntry(log, "/orders")).toBeNull();
    // Menyudan ochilgan sahifada filtr almashdi (`replace`) — belgi saqlanadi.
    const filtered = walk(["POP", 0, "/orders?page=3"], ["PUSH", 1, "/", true], ["REPLACE", 1, "/?p=1"], ["PUSH", 2, "/orders/edit/7"]);
    expect(findReturnEntry(filtered, "/orders")).toBeNull();
  });

  it("manzildagi parametr ham mos bo'lishi kerak («← Saytlar» boshqa tabga olib bormaydi)", () => {
    const log = walk(
      ["POP", 0, "/integrations/connections?scope=site&q=uz"],
      ["PUSH", 1, "/integrations/connections?scope=carrier"],
      ["PUSH", 2, "/integrations/sites/4"],
    );
    expect(findReturnEntry(log, "/integrations/connections?scope=site")).toEqual({
      delta: -2,
      url: "/integrations/connections?scope=site&q=uz",
    });
    expect(findReturnEntry(log, "/integrations/connections?scope=crm")).toBeNull();
  });
});
