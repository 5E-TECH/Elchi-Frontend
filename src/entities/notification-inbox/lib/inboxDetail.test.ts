import { describe, expect, it } from "vitest";
import {
  INBOX_LIST_ORIGIN,
  inboxDetailPath,
  inboxDetailTarget,
  isFromInboxList,
  isInboxLink,
  isInboxPath,
  mergedEventCount,
  notificationOpenKind,
} from "./inboxDetail";
import { keepsShellScroll } from "../../../shared/lib/shellScrollState";

describe("bildirishnoma tafsiloti yo'li (2026-12-21)", () => {
  it("`/inbox/:id` + quti filtrlari; `id` kodlanadi", () => {
    expect(inboxDetailPath("7")).toBe("/inbox/7");
    expect(inboxDetailPath("7", "?category=order&page=2")).toBe("/inbox/7?category=order&page=2");
    expect(inboxDetailPath("a/b 7")).toBe("/inbox/a%2Fb%207");
  });

  it("quti yo'llari", () => {
    expect(isInboxPath("/inbox")).toBe(true);
    expect(isInboxPath("/inbox/7")).toBe(true);
    expect(isInboxPath("/inboxes")).toBe(false);
    expect(isInboxPath("/orders")).toBe(false);
  });

  it("tafsilot manzili: quti ro'yxatida — filtrlar va «ro'yxatdan» belgisi bilan; boshqa sahifada (va tafsilot ustida) — belgisiz", () => {
    expect(inboxDetailTarget("7", { pathname: "/inbox", search: "?unread=1&page=2" })).toEqual({
      to: "/inbox/7?unread=1&page=2",
      state: INBOX_LIST_ORIGIN,
    });
    expect(inboxDetailTarget("7", { pathname: "/orders", search: "?status=new" })).toEqual({ to: "/inbox/7", state: undefined });
    expect(inboxDetailTarget("8", { pathname: "/inbox/7", search: "?page=2" })).toEqual({ to: "/inbox/8", state: undefined });
  });

  it("havola qutining o'ziga — tafsilotda «Ochish» tugmasi yo'q", () => {
    for (const link of ["/inbox", "/inbox?unread=1", "/inbox#x", "/inbox/7"]) expect(isInboxLink(link)).toBe(true);
    for (const link of ["/inboxes", "/orders/edit/7", "/settings?tab=inbox"]) expect(isInboxLink(link)).toBe(false);
  });

  it("ro'yxatdan ochilgan belgisi skrollni ham saqlaydi", () => {
    expect(isFromInboxList(INBOX_LIST_ORIGIN)).toBe(true);
    expect(keepsShellScroll(INBOX_LIST_ORIGIN)).toBe(true);
    expect(isFromInboxList(null)).toBe(false);
    expect(isFromInboxList({ keepShellScroll: true })).toBe(false);
  });
});

describe("notificationOpenKind — asosiy tugma matni havola turiga qarab", () => {
  it.each([
    ["/orders/edit/7", "order"],
    ["/orders/7", "order"],
    ["/orders/edit/7?tab=log", "order"],
    ["/orders", "default"],
    ["/orders?status=new", "default"],
    ["/cash-box", "cashbox"],
    ["/cash-box/main?tab=history", "cashbox"],
    ["/payments", "cashbox"],
    ["/extra-costs?status=pending", "extraCosts"],
    ["/mails/12", "mail"],
    ["/courier-hold", "courierHold"],
    ["/new-orders/cancelled/5", "cancelled"],
    ["/new-orders/cancelled", "cancelled"],
    ["/ai-assistant?tab=alerts&alert=1045", "default"],
    ["/cash-boxes", "default"],
  ])("%s → %s", (link, kind) => {
    expect(notificationOpenKind(link)).toBe(kind);
  });
});

describe("mergedEventCount — «Shu turdagi N ta hodisa birlashtirildi»", () => {
  it("2 va undan ko'p bo'lsa son; aks holda null", () => {
    expect(mergedEventCount({ count: 3 })).toBe(3);
    expect(mergedEventCount({ count: "4" })).toBe(4);
    expect(mergedEventCount({ count: 1 })).toBeNull();
    expect(mergedEventCount({ count: 2.5 })).toBeNull();
    expect(mergedEventCount({ count: "" })).toBeNull();
    expect(mergedEventCount({})).toBeNull();
    expect(mergedEventCount(null)).toBeNull();
  });
});
