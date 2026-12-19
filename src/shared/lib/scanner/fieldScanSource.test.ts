import { describe, expect, it } from "vitest";
import { createFieldScanMeter } from "./fieldScanSource";

/** Kodni `gap` ms oraliq bilan "yozadi" va Enter'dagi manbani qaytaradi. */
const typed = (code: string, gap: number | ((index: number) => number)) => {
  const meter = createFieldScanMeter();
  let at = 1_000;
  [...code].forEach((char, index) => {
    at += typeof gap === "number" ? gap : gap(index);
    meter.key(char, at);
  });
  meter.key("Enter", at + 10);
  return meter.take(code.length);
};

describe("createFieldScanMeter — maydonga skaner yozdimi yoki odam", () => {
  it("skaner tezligi — keyboard (bitta kechikkan belgi ham)", () => {
    expect(typed("a1b2c3d4e5f6", 12)).toBe("keyboard");
    expect(typed("a1b2c3d4e5f6", (index) => (index === 5 ? 200 : 12))).toBe("keyboard");
  });

  it("odam yozgan, nusxa qo'yilgan va juda qisqa kod — manual", () => {
    expect(typed("a1b2c3d4e5f6", 180)).toBe("manual");
    expect(createFieldScanMeter().take(24)).toBe("manual");
    expect(typed("1024", 12)).toBe("manual");
  });

  it("har yuborishdan keyin o'lchov yangidan boshlanadi", () => {
    const meter = createFieldScanMeter();
    [..."a1b2c3d4"].forEach((char, index) => meter.key(char, 1_000 + index * 10));
    expect(meter.take(8)).toBe("keyboard");
    expect(meter.take(8)).toBe("manual");
  });
});
