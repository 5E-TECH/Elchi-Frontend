import { describe, expect, it } from "vitest";
import {
  EMPTY_HISTORY_FILTERS,
  hasHistoryFilters,
  historyRequestParams,
  normalizeOrderQuery,
  readHistoryFilters,
  writeHistoryFilters,
} from "./historyFilters";

describe("«Tarix» filtrlari — URL va backend so'rovi", () => {
  it("URL'dan o'qiladi; noto'g'ri qiymatlar e'tiborsiz", () => {
    expect(
      readHistoryFilters(
        new URLSearchParams("tab=movements&from=2026-12-01&to=2026-12-15&kind=return&product=201&productName=Kir&order=%E2%84%9610241"),
      ),
    ).toEqual({ from: "2026-12-01", to: "2026-12-15", kind: "return", productId: "201", productName: "Kir", order: "10241" });
    expect(readHistoryFilters(new URLSearchParams("from=01.12.2026&kind=RESERVE&productName=Kir&order=abc"))).toEqual(
      EMPTY_HISTORY_FILTERS,
    );
  });

  it("URL'ga yoziladi: boshqa kalitlar (`tab`) saqlanadi, bo'shlari o'chiriladi", () => {
    const previous = new URLSearchParams("tab=movements&kind=in&order=5");
    const next = writeHistoryFilters(previous, { ...EMPTY_HISTORY_FILTERS, productId: "201", productName: "Kir" });
    expect(next.toString()).toBe("tab=movements&product=201&productName=Kir");
    expect(writeHistoryFilters(next, EMPTY_HISTORY_FILTERS).toString()).toBe("tab=movements");
    expect(hasHistoryFilters(EMPTY_HISTORY_FILTERS)).toBe(false);
    expect(hasHistoryFilters({ ...EMPTY_HISTORY_FILTERS, order: "1" })).toBe(true);
  });

  it("buyurtma raqami — faqat raqamlar", () => {
    expect(normalizeOrderQuery(" №10 241# ")).toBe("10241");
    expect(normalizeOrderQuery("abc")).toBe("");
  });

  it("so'rov: sukut — band yozuvlarisiz; «Band harakatlari» — RESERVE + RELEASE", () => {
    expect(historyRequestParams(EMPTY_HISTORY_FILTERS, 1, 20)).toEqual({
      page: 1,
      limit: 20,
      type: "IN,OUT,RETURN,ADJUST,MOVE_IN,MOVE_OUT",
    });
    expect(historyRequestParams({ ...EMPTY_HISTORY_FILTERS, kind: "reserve" }, 2, 50)).toEqual({
      page: 2,
      limit: 50,
      type: "RESERVE,RELEASE",
    });
  });

  it("so'rov: davr — Toshkent ish kuni, `to` keyingi kun boshi (backend `<`); mahsulot; buyurtma", () => {
    expect(
      historyRequestParams(
        { from: "2026-12-31", to: "2026-12-31", kind: "adjust", productId: "201", productName: "Kir", order: "10241" },
        1,
        20,
      ),
    ).toEqual({
      page: 1,
      limit: 20,
      type: "ADJUST",
      from: "2026-12-30T19:00:00.000Z",
      to: "2026-12-31T19:00:00.000Z",
      product_id: "201",
      ref_type: "order",
      ref_id: "10241",
    });
  });
});
