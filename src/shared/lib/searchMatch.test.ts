import { describe, expect, it } from "vitest";
import { digitsContain, findMatchRanges, searchDigitKeys, splitByMatches } from "./searchMatch";

const marked = (text: string, query: string) =>
  splitByMatches(text, query)
    .filter((part) => part.match)
    .map((part) => part.text);

describe("searchMatch — qidiruv mosligini belgilash (ega 2026-12-19)", () => {
  it("raqam kalitlari: to'liq O'zbekiston raqamida milliy 9 raqam ham, «EL-» dan raqam, matnda — hech narsa", () => {
    expect(searchDigitKeys("+998 90 777 11 04")).toEqual(["998907771104", "907771104"]);
    expect(searchDigitKeys("0907771104")).toEqual(["0907771104", "907771104"]);
    expect(searchDigitKeys("71104")).toEqual(["71104"]);
    expect(searchDigitKeys("77-11-04")).toEqual(["771104"]);
    expect(searchDigitKeys("EL-100653")).toEqual(["100653"]);
    expect(searchDigitKeys("#el 100653")).toEqual(["100653"]);
    expect(searchDigitKeys("Ali")).toEqual([]);
    expect(searchDigitKeys("Ali 90")).toEqual([]);
    expect(searchDigitKeys("")).toEqual([]);
  });

  it("formatlangan telefonda qisman raqam belgilanadi (ichidagi bo'sh joy bilan)", () => {
    expect(marked("+998 90 777 11 04", "71104")).toEqual(["7 11 04"]);
    expect(marked("+998 90 777 11 04", "907771104")).toEqual(["90 777 11 04"]);
    // To'liq raqam (998 bilan) — «998» ham belgilanadi.
    expect(marked("+998 90 777 11 04", "+998907771104")).toEqual(["998 90 777 11 04"]);
    expect(marked("+998 90 777 11 04", "77-11-04")).toEqual(["77 11 04"]);
  });

  it("buyurtma raqami: «EL-» siz ham, «EL-» bilan ham belgilanadi", () => {
    expect(marked("№EL-100653", "100653")).toEqual(["100653"]);
    expect(marked("№EL-100653", "EL-100653")).toEqual(["EL-100653"]);
    expect(marked("№EL-100653", "el 100653")).toEqual(["EL-100653"]);
  });

  it("ism — katta-kichik harf farqsiz, bir necha joyda", () => {
    expect(marked("Ali Aliyev", "ali")).toEqual(["Ali", "Ali"]);
    expect(splitByMatches("Dilnoza", "noz")).toEqual([
      { text: "Dil", match: false },
      { text: "noz", match: true },
      { text: "a", match: false },
    ]);
  });

  it("mos kelmasa / bo'sh qidiruv — belgisiz; ketma-ket mosliklar bitta oraliqqa birlashadi", () => {
    expect(splitByMatches("+998 90 777 11 04", "55555")).toEqual([{ text: "+998 90 777 11 04", match: false }]);
    expect(findMatchRanges("Ali", "")).toEqual([]);
    expect(findMatchRanges("+998 90 777 11 04", "7")).toEqual([{ start: 8, end: 11 }]);
    expect(splitByMatches("", "ali")).toEqual([]);
  });

  it("digitsContain: 4+ raqam, formatdan qat'i nazar", () => {
    expect(digitsContain("+998 90 777 11 04", "71104")).toBe(true);
    expect(digitsContain("90-777-11-04", "+998 90 777 11 04")).toBe(true);
    expect(digitsContain("+998 90 777 11 04", "104")).toBe(false);
    expect(digitsContain("+998 90 777 11 04", "Ali")).toBe(false);
    expect(digitsContain(null, "71104")).toBe(false);
  });
});
