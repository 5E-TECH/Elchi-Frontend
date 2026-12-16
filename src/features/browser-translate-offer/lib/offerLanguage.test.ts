import { afterEach, describe, expect, it } from "vitest";
import { dismissOffer, isOfferDismissed, OFFER_DISMISS_MS, pickOfferLanguage } from "./offerLanguage";

afterEach(() => window.localStorage.clear());

describe("pickOfferLanguage — brauzer tarjimasida qaysi ilova tili taklif qilinadi", () => {
  it.each([
    [["ru-RU", "ru"], "uz", "ru"],
    [["en-US"], "uz", "en"],
    [["kk-KZ", "ru"], "uz", "ru"],
    [["uz-UZ", "ru"], "uz", null],
    [["ru-RU", "ru", "en"], "ru", null],
    [["uz-Latn-UZ"], "ru", "uz"],
    [["ru"], "ru", null],
    [["kk-KZ", "tr"], "uz", null],
    [[], "uz", null],
  ] as const)("%j, joriy %s → %s", (languages, current, expected) => {
    expect(pickOfferLanguage(languages, current)).toBe(expected);
  });
});

describe("«Hozir emas» — 7 kun so'ralmaydi", () => {
  it("bosilgandan keyin 7 kun yashirin, keyin yana taklif qilinadi", () => {
    const now = new Date("2026-12-16T12:00:00").getTime();
    expect(isOfferDismissed(now)).toBe(false);

    dismissOffer(now);
    expect(isOfferDismissed(now + 1)).toBe(true);
    expect(isOfferDismissed(now + OFFER_DISMISS_MS - 1)).toBe(true);
    expect(isOfferDismissed(now + OFFER_DISMISS_MS)).toBe(false);
  });
});
