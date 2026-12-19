import { describe, expect, it } from "vitest";
import { isInAppLink, toInAppLink } from "./inAppLink";

describe("toInAppLink (FE-8)", () => {
  it("ilova ichidagi yo'l — o'zi", () => {
    expect(toInAppLink("/orders/1")).toBe("/orders/1");
    expect(toInAppLink("/inbox?tab=unread#x")).toBe("/inbox?tab=unread#x");
  });

  it.each([
    ["https://evil.example/orders"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["orders/1"],
    ["javascript:alert(1)"],
    ["/orders/ 1"],
    [""],
    [null],
    [undefined],
  ])("%s — quti", (link) => {
    expect(toInAppLink(link)).toBe("/inbox");
    expect(isInAppLink(link)).toBe(false);
  });

  it("fallback berilsa — o'sha", () => {
    expect(toInAppLink("orders/1", null)).toBeNull();
  });
});
