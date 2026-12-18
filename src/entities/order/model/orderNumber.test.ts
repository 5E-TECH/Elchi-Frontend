import { describe, expect, it } from "vitest";
import {
  exactOrderIdFromSearch,
  formatOrderRef,
  orderIdFromSearch,
  orderNumberFromId,
  orderNumberOf,
  toOrderSearchTerm,
} from "./orderNumber";

describe("buyurtma raqami — order_number (rwAy8Qyk)", () => {
  it("order_number bor — «№EL-100081», nusxa «EL-100081»", () => {
    expect(formatOrderRef({ id: "81", order_number: "EL-100081" })).toBe("№EL-100081");
    expect(orderNumberOf({ id: "81", order_number: "EL-100081" })).toBe("EL-100081");
  });

  it("oldidagi «#» / «№» va bo'shliq ikki marta qo'shilmaydi", () => {
    expect(formatOrderRef({ id: "81", order_number: "#EL-100081" })).toBe("№EL-100081");
    expect(formatOrderRef({ id: "81", order_number: " № EL-100081 " })).toBe("№EL-100081");
  });

  it("order_number yo'q, bo'sh yoki matn emas — zaxira ichki id", () => {
    expect(formatOrderRef({ id: "81" })).toBe("№81");
    expect(formatOrderRef({ id: 81, order_number: "" })).toBe("№81");
    expect(formatOrderRef({ id: "81", order_number: null })).toBe("№81");
    expect(formatOrderRef({ id: "81", order_number: 100081 })).toBe("№81");
  });

  it("faqat id ma'lum bog'liq buyurtma (qisman sotuv asosi) — «EL-» + (id + 100000)", () => {
    expect(orderNumberFromId("95")).toBe("EL-100095");
    expect(orderNumberFromId(81)).toBe("EL-100081");
    expect(orderNumberFromId(" 7175 ")).toBe("EL-107175");
    expect(orderNumberFromId("abc")).toBe("abc");
    expect(orderNumberFromId("0")).toBe("0");
  });

  it("buyurtma hali yuklanmagan — URL'dagi id", () => {
    expect(formatOrderRef(null, "1251138")).toBe("№1251138");
    expect(orderNumberOf(undefined, "1251138")).toBe("1251138");
  });
});

describe("qidiruv — «EL-…» faqat ID bo'yicha (ega qarori 2026-10-25, FoCaUF10)", () => {
  it("ro'yxatga kanonik «EL-N» o'zgarmay ketadi (backend uni id'ga aylantiradi, mijoz qidiruvisiz)", () => {
    expect(toOrderSearchTerm("EL-100081")).toBe("EL-100081");
    expect(toOrderSearchTerm(" #EL-1351138 ")).toBe("EL-1351138");
    expect(toOrderSearchTerm("№EL-100081")).toBe("EL-100081");
    expect(toOrderSearchTerm("el100081")).toBe("EL-100081");
    expect(toOrderSearchTerm("el 100081")).toBe("EL-100081");
  });

  it("qadaladigan aniq buyurtma uchun ichki id (`GET orders/:id`)", () => {
    expect(orderIdFromSearch("EL-100081")).toBe("81");
    expect(orderIdFromSearch(" #EL-1351138 ")).toBe("1251138");
    expect(orderIdFromSearch("№EL-100081")).toBe("81");
    expect(orderIdFromSearch("Ali")).toBeNull();
    expect(orderIdFromSearch("EL-100000")).toBeNull();
  });

  it("boshqa matn o'zgarmaydi: ism, telefon, oddiy raqam, noto'g'ri raqam", () => {
    expect(toOrderSearchTerm("Ali")).toBe("Ali");
    expect(toOrderSearchTerm("901234567")).toBe("901234567");
    expect(toOrderSearchTerm("1251138")).toBe("1251138");
    expect(toOrderSearchTerm("EL-100000")).toBe("EL-100000");
    expect(toOrderSearchTerm("EL-12")).toBe("EL-12");
  });
});

describe("exactOrderIdFromSearch — «Aniq» qadaladigan buyurtma (ega 2026-12-19: «EL-» shart emas)", () => {
  it("«EL-» siz ko'rinadigan raqam — o'sha buyurtma (id = raqam − 100000), ichki id emas", () => {
    expect(exactOrderIdFromSearch("100653")).toBe("653");
    expect(exactOrderIdFromSearch(" 1251138 ")).toBe("1151138");
  });

  it("«EL-» bilan — o'sha", () => {
    expect(exactOrderIdFromSearch("EL-100653")).toBe("653");
    expect(exactOrderIdFromSearch("#el 100653")).toBe("653");
  });

  it("ko'rinadigan raqam shaklida bo'lmagan sof raqam — ichki id", () => {
    expect(exactOrderIdFromSearch("653")).toBe("653");
    expect(exactOrderIdFromSearch("99999")).toBe("99999");
  });

  it("matn / bo'sh / telefon shakli — null", () => {
    expect(exactOrderIdFromSearch("Ali")).toBeNull();
    expect(exactOrderIdFromSearch("")).toBeNull();
    expect(exactOrderIdFromSearch("+998 90 777 11 04")).toBeNull();
  });
});
