import { describe, expect, it } from "vitest";
import { customerCallPhones, orderSearchPhone } from "./searchPhone";

const order = {
  extra_number: "+998 33 111 22 33",
  customer: { phone_number: "+998958285220", extra_number: "+998907771104" },
};

describe("orderSearchPhone — natijada qaysi telefon ko'rinadi (ega 2026-12-19)", () => {
  it("asosiy raqam mos — asosiy", () => {
    expect(orderSearchPhone(order, "8285220")).toEqual({ phone: "+998958285220", extra: false });
  });

  it("mijozning qo'shimcha raqami mos (qisman ham) — o'sha, `extra`", () => {
    expect(orderSearchPhone(order, "71104")).toEqual({ phone: "+998907771104", extra: true });
    expect(orderSearchPhone(order, "+998 90 777 11 04")).toEqual({ phone: "+998907771104", extra: true });
  });

  it("buyurtmaning o'z qo'shimcha raqami (chekdagi) mos — o'sha, `extra`", () => {
    expect(orderSearchPhone(order, "1112233")).toEqual({ phone: "+998 33 111 22 33", extra: true });
  });

  it("ism / buyurtma raqami / qisqa raqam bo'yicha — asosiy", () => {
    expect(orderSearchPhone(order, "Ali")).toEqual({ phone: "+998958285220", extra: false });
    expect(orderSearchPhone(order, "104")).toEqual({ phone: "+998958285220", extra: false });
    expect(orderSearchPhone(order, "")).toEqual({ phone: "+998958285220", extra: false });
  });

  it("hech biri mos kelmasa yoki telefon yo'q — asosiy / null", () => {
    expect(orderSearchPhone(order, "5555555")).toEqual({ phone: "+998958285220", extra: false });
    expect(orderSearchPhone({ customer: null }, "71104")).toEqual({ phone: null, extra: false });
    expect(orderSearchPhone({ customer: { phone_number: " ", extra_number: "+998907771104" } }, "71104")).toEqual({
      phone: "+998907771104",
      extra: true,
    });
  });
});

describe("customerCallPhones — qo'ng'iroq uchun raqamlar (ega 2026-12-19)", () => {
  it("tartib: asosiy, buyurtmaning o'z qo'shimchasi (chekdagi), mijoz yozuvidagisi", () => {
    expect(customerCallPhones(order)).toEqual([
      { phone: "+998958285220", extra: false },
      { phone: "+998 33 111 22 33", extra: true },
      { phone: "+998907771104", extra: true },
    ]);
  });

  it("bir xil raqam (yozilishi boshqacha bo'lsa ham) bir marta", () => {
    expect(
      customerCallPhones({
        extra_number: "90 777 11 04",
        customer: { phone_number: "+998958285220", extra_number: "+998 90 777 11 04" },
      }),
    ).toEqual([
      { phone: "+998958285220", extra: false },
      { phone: "90 777 11 04", extra: true },
    ]);
    expect(customerCallPhones({ customer: { phone_number: "+998958285220", extra_number: "958285220" } })).toEqual([
      { phone: "+998958285220", extra: false },
    ]);
  });

  it("bo'sh / matn bo'lmagan qiymatlar tashlanadi; asosiy yo'q bo'lsa — faqat qo'shimcha", () => {
    expect(customerCallPhones({ extra_number: null, customer: { phone_number: " ", extra_number: 42 } })).toEqual([]);
    expect(customerCallPhones({ customer: null })).toEqual([]);
    expect(customerCallPhones({ customer: { phone_number: "", extra_number: "+998907771104" } })).toEqual([
      { phone: "+998907771104", extra: true },
    ]);
  });
});
