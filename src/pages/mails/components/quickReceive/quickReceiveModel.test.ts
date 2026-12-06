import { describe, expect, it } from "vitest";
import { isQuickReceiveReason, parseManualCode, parseScannedCode } from "./quickReceiveModel";

const ORIGIN = "https://admin.elchipochta.uz";

describe("CY4FfGex «Universal qabul» — kodni o'qish", () => {
  it("skaner: token, /scan/ havolasi va rus tartibidagi USB skaner — bir xil token", () => {
    expect(parseScannedCode("a1b2c3d4e5f6", ORIGIN)?.payload).toEqual({ qr_token: "a1b2c3d4e5f6" });
    expect(parseScannedCode(`${ORIGIN}/scan/a1b2c3d4e5f6`, ORIGIN)?.payload).toEqual({ qr_token: "a1b2c3d4e5f6" });
    // «ф1и2с3в4у5а6» — rus tartibida yozilgan «a1b2c3d4e5f6».
    expect(parseScannedCode("ф1и2с3в4у5а6", ORIGIN)?.payload).toEqual({ qr_token: "a1b2c3d4e5f6" });
    expect(parseScannedCode("   ", ORIGIN)).toBeNull();
  });

  it("takror kaliti — katta-kichik harfdan qat'i nazar bitta", () => {
    expect(parseScannedCode("ABCDEF12", ORIGIN)?.key).toBe(parseScannedCode("abcdef12", ORIGIN)?.key);
  });

  it.each([
    ["EL-100081", "81"],
    ["el100081", "81"],
    ["№100081", "81"],
    ["100081", "81"],
    ["81", "81"],
    [" EL - 100081 ", "81"],
  ])("qo'lda raqam %s → id %s", (input, id) => {
    const code = parseManualCode(input, ORIGIN);
    expect(code?.payload).toEqual({ order_id: id });
    expect(code?.label).toBe("EL-100081");
    expect(code?.key).toBe(`id:${id}`);
  });

  it("noto'g'ri raqam (EL-81, 0) — null; boshqa matn — QR token", () => {
    expect(parseManualCode("EL-81", ORIGIN)).toBeNull();
    expect(parseManualCode("0", ORIGIN)).toBeNull();
    expect(parseManualCode("", ORIGIN)).toBeNull();
    expect(parseManualCode("f3b1c2d4e5", ORIGIN)?.payload).toEqual({ qr_token: "f3b1c2d4e5" });
  });

  it("backend sabablari ro'yxati", () => {
    expect(isQuickReceiveReason("cancelled_with_courier")).toBe(true);
    expect(isQuickReceiveReason("something_else")).toBe(false);
    expect(isQuickReceiveReason(null)).toBe(false);
  });
});
