import { describe, expect, it } from "vitest";
import { normalizeWarehouseProduct, type WarehouseLookupItem } from "../../../../entities/warehouse";
import { rawProduct } from "../../../../test/warehouseFixtures";
import {
  issueLines,
  itemLines,
  largeQtyLines,
  linesFingerprint,
  scanLinesReducer,
  totalQty,
  unresolvedScans,
  type ScanLine,
} from "./scanLines";

const item = (id: string, stock: WarehouseLookupItem["stock"] = null): WarehouseLookupItem => ({
  product: normalizeWarehouseProduct(rawProduct({ id, name: `Mahsulot ${id}` })),
  market: { id: "121", name: "Baraka Shop" },
  stock,
});

const run = (...actions: Parameters<typeof scanLinesReducer>[1][]) =>
  actions.reduce<ScanLine[]>((lines, action) => scanLinesReducer(lines, action), []);

describe("skan ro'yxati (kirim / inventarizatsiya)", () => {
  it("yangi mahsulot — 1 dona, oxirgi skan yuqorida; qayta skan — +1 va «qayta skan» belgisi", () => {
    const lines = run({ type: "item", item: item("1") }, { type: "item", item: item("2") }, { type: "item", item: item("1") });
    expect(lines.map((line) => line.key)).toEqual(["1", "2"]);
    expect(itemLines(lines)[0]).toMatchObject({ qty: 2, badge: "rescan" });
    expect(totalQty(lines)).toBe(3);
  });

  it("muammo qatori — kod bo'yicha bitta, skanlar sanaladi; bog'langach hammasi qo'shiladi, belgi «Kod bog'landi»", () => {
    let lines = run({ type: "issue", kind: "unlinked", code: "4780012345677" }, { type: "issue", kind: "unlinked", code: "4780012345677" });
    expect(issueLines(lines)).toHaveLength(1);
    expect(issueLines(lines)[0].scans).toBe(2);
    // Bog'lashdan keyingi qidiruv — yangi skan emas: ikkala skan ham dona.
    lines = scanLinesReducer(lines, { type: "item", item: item("7"), resolves: "4780012345677", badge: "linked", scan: false });
    expect(issueLines(lines)).toHaveLength(0);
    expect(itemLines(lines)[0]).toMatchObject({ key: "7", qty: 2, badge: "linked" });
  });

  it("ombor auditi №3: «tekshirib bo'lmadi» skanlari yo'qolmaydi — qayta urinishda hammasi, yangi skanda yana +1", () => {
    // Mahsulot avval qo'shilgan (3 dona), keyin shu kod 3 marta 429 / tarmoq xatosi bilan qaytdi.
    let lines = run(
      { type: "item", item: item("1"), resolves: "ELC-P-1" },
      { type: "item", item: item("1"), resolves: "ELC-P-1" },
      { type: "item", item: item("1"), resolves: "ELC-P-1" },
      { type: "issue", kind: "throttled", code: "ELC-P-1", retryInSec: 40 },
      { type: "issue", kind: "throttled", code: "ELC-P-1", retryInSec: 35 },
      { type: "issue", kind: "failed", code: "ELC-P-1" },
    );
    expect(issueLines(lines)[0]).toMatchObject({ kind: "failed", scans: 3, retryInSec: null });
    expect(unresolvedScans(lines)).toBe(3);
    // Qayta urinish ham yiqildi — skanlar soni o'zgarmaydi.
    lines = scanLinesReducer(lines, { type: "issue", kind: "throttled", code: "ELC-P-1", scan: false, retryInSec: 12 });
    expect(issueLines(lines)[0]).toMatchObject({ kind: "throttled", scans: 3, retryInSec: 12 });
    // Qayta urinish o'tdi — 3 + 3 = 6 (avval faqat +1 bo'lardi va 2 dona yo'qolardi).
    lines = scanLinesReducer(lines, { type: "item", item: item("1"), resolves: "ELC-P-1", scan: false });
    expect(issueLines(lines)).toHaveLength(0);
    expect(itemLines(lines)[0].qty).toBe(6);
    // Yangi xato + yangi muvaffaqiyatli skan: 1 + 1.
    lines = scanLinesReducer(lines, { type: "issue", kind: "failed", code: "ELC-P-1" });
    lines = scanLinesReducer(lines, { type: "item", item: item("1"), resolves: "ELC-P-1" });
    expect(itemLines(lines)[0].qty).toBe(8);
  });

  it("market tanlash (bir nechta marketda) — skanlar soni bilan, kamida 1", () => {
    let lines = run(
      { type: "issue", kind: "ambiguous", code: "4780000000007" },
      { type: "issue", kind: "ambiguous", code: "4780000000007" },
    );
    lines = scanLinesReducer(lines, { type: "item", item: item("302"), resolves: "4780000000007", scan: false });
    expect(itemLines(lines)[0].qty).toBe(2);
    expect(scanLinesReducer([], { type: "item", item: item("9"), scan: false })[0]).toMatchObject({ qty: 1 });
  });

  it("shubhali katta miqdor — 10 000 dan (ombor auditi №4)", () => {
    let lines = run({ type: "item", item: item("1") }, { type: "item", item: item("2") });
    lines = scanLinesReducer(lines, { type: "qty", key: "1", qty: 9_999 });
    expect(largeQtyLines(lines)).toHaveLength(0);
    lines = scanLinesReducer(lines, { type: "qty", key: "2", qty: 10_000 });
    expect(largeQtyLines(lines).map((line) => line.key)).toEqual(["2"]);
  });

  it("miqdor 0…100 000 oralig'ida, qo'lda o'zgartirish belgini olib tashlaydi; olib tashlash va tozalash", () => {
    let lines = run({ type: "item", item: item("1") }, { type: "item", item: item("1") });
    lines = scanLinesReducer(lines, { type: "qty", key: "1", qty: 250_000 });
    expect(itemLines(lines)[0]).toMatchObject({ qty: 100_000, badge: null });
    lines = scanLinesReducer(lines, { type: "qty", key: "1", qty: -5 });
    expect(itemLines(lines)[0].qty).toBe(0);
    expect(scanLinesReducer(lines, { type: "remove", key: "1" })).toEqual([]);
    expect(scanLinesReducer(lines, { type: "reset" })).toEqual([]);
  });

  it("barmoq izi skan tartibiga bog'liq emas, tarkib va izohga bog'liq", () => {
    const a = run({ type: "item", item: item("1") }, { type: "item", item: item("2") });
    const b = run({ type: "item", item: item("2") }, { type: "item", item: item("1") });
    expect(linesFingerprint(a, { note: "" })).toBe(linesFingerprint(b, { note: "" }));
    expect(linesFingerprint(a, { note: "x" })).not.toBe(linesFingerprint(a, { note: "" }));
    expect(linesFingerprint(scanLinesReducer(a, { type: "qty", key: "1", qty: 5 }))).not.toBe(linesFingerprint(a));
  });
});
