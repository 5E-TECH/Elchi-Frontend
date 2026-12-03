import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  readScannerKey,
  SCANNER_STALL_MS,
  SCANNER_STREAM_MIN_CHARS,
  useKeyboardScanner,
} from "./useKeyboardScanner";

/**
 * USB/Bluetooth skaner (klaviatura kabi): bufer, Enter, pauza/tozalash va rQX8TqRV tuzatishlari —
 * Caps Lock (registr teskari) va lotin bo'lmagan tartib (`event.code` → US belgi).
 */

type KeyInit = KeyboardEventInit & { capsLock?: boolean };

const keyEvent = ({ capsLock = false, ...init }: KeyInit) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  if (capsLock) {
    Object.defineProperty(event, "getModifierState", { value: (key: string) => key === "CapsLock" });
  }
  return event;
};

const press = (init: KeyInit, target: EventTarget = window) => {
  const event = keyEvent(init);
  target.dispatchEvent(event);
  return event;
};

/** Skaner tezligida (pauzasiz) satr + Enter. */
const typeScan = (keys: KeyInit[]) => {
  for (const key of keys) press(key);
  return press({ key: "Enter", code: "Enter" });
};

const latin = (text: string, extra: Partial<KeyInit> = {}): KeyInit[] =>
  [...text].map((char) => ({ key: char, ...extra }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("readScannerKey", () => {
  it("oddiy lotin belgisi o'zgarmaydi; bir belgidan uzun tugma — null", () => {
    expect(readScannerKey(keyEvent({ key: "a", code: "KeyA" }))).toBe("a");
    expect(readScannerKey(keyEvent({ key: "B", code: "KeyB", shiftKey: true }))).toBe("B");
    expect(readScannerKey(keyEvent({ key: "-", code: "Minus" }))).toBe("-");
    expect(readScannerKey(keyEvent({ key: "Shift", code: "ShiftLeft" }))).toBeNull();
  });

  it("Caps Lock o'chiq — Shift'siz kelgan katta harf katta qoladi (skaner sozlamasi, dasturiy kiritish)", () => {
    expect(readScannerKey(keyEvent({ key: "M", code: "KeyM" }))).toBe("M");
    expect(readScannerKey(keyEvent({ key: "Ф", code: "KeyA" }))).toBe("A");
  });

  it("Caps Lock ta'sir qilmaydi: harf `code` dan, registr faqat Shift'dan (raqamga tegmaydi)", () => {
    expect(readScannerKey(keyEvent({ key: "A", code: "KeyA", capsLock: true }))).toBe("a");
    // Windows / Linux: Caps + Shift → kichik «b» keladi; macOS: Caps + Shift → katta «B». Ikkalasi ham «B».
    expect(readScannerKey(keyEvent({ key: "b", code: "KeyB", shiftKey: true, capsLock: true }))).toBe("B");
    expect(readScannerKey(keyEvent({ key: "B", code: "KeyB", shiftKey: true, capsLock: true }))).toBe("B");
    expect(readScannerKey(keyEvent({ key: "7", code: "Digit7", capsLock: true }))).toBe("7");
  });

  it("QWERTZ (nemis) tartibi — y/z almashmaydi (skaner US tugma kodini yuboradi)", () => {
    expect(readScannerKey(keyEvent({ key: "z", code: "KeyY" }))).toBe("y");
    expect(readScannerKey(keyEvent({ key: "Y", code: "KeyZ", shiftKey: true }))).toBe("Z");
  });

  it("kirill tartib — `event.code` bo'yicha US harfi, katta-kichikligi Shift bo'yicha", () => {
    expect(readScannerKey(keyEvent({ key: "ф", code: "KeyA" }))).toBe("a");
    expect(readScannerKey(keyEvent({ key: "Ф", code: "KeyA", shiftKey: true }))).toBe("A");
    // Caps Lock + kirill: belgi kod va Shift'dan olinadi — registr baribir to'g'ri.
    expect(readScannerKey(keyEvent({ key: "Ф", code: "KeyA", capsLock: true }))).toBe("a");
  });

  it("rus tartibidagi tinish belgilari — US belgisiga (URL'dagi «/» va «:» buzilmaydi)", () => {
    expect(readScannerKey(keyEvent({ key: ".", code: "Slash" }))).toBe("/");
    expect(readScannerKey(keyEvent({ key: "ж", code: "Semicolon", shiftKey: true }))).toBe(":");
    expect(readScannerKey(keyEvent({ key: "ю", code: "Period" }))).toBe(".");
    expect(readScannerKey(keyEvent({ key: '"', code: "Digit2", shiftKey: true }))).toBe("@");
    expect(readScannerKey(keyEvent({ key: "№", code: "Digit3", shiftKey: true }))).toBe("#");
  });

  it("`code` yo'q (ekran klaviaturasi) — `event.key` ishlatiladi", () => {
    expect(readScannerKey(keyEvent({ key: "x" }))).toBe("x");
  });
});

describe("useKeyboardScanner", () => {
  it("Enter bilan butun satr yuboriladi; `true` qaytsa hodisa to'xtatiladi", () => {
    const onScan = vi.fn(() => true);
    renderHook(() => useKeyboardScanner({ onScan }));
    const enter = typeScan(latin("abc123"));
    expect(onScan).toHaveBeenCalledWith("abc123");
    expect(enter.defaultPrevented).toBe(true);
  });

  it("Caps Lock yoqiq — token asl registrda (rQX8TqRV)", () => {
    const onScan = vi.fn();
    renderHook(() => useKeyboardScanner({ onScan }));
    // Skaner «BTB-a1B2» ni yuboradi: katta harflar Shift bilan; Caps Lock ularni teskari qilgan.
    typeScan([
      { key: "b", code: "KeyB", shiftKey: true, capsLock: true },
      { key: "t", code: "KeyT", shiftKey: true, capsLock: true },
      { key: "b", code: "KeyB", shiftKey: true, capsLock: true },
      { key: "-", code: "Minus", capsLock: true },
      { key: "A", code: "KeyA", capsLock: true },
      { key: "1", code: "Digit1", capsLock: true },
      { key: "b", code: "KeyB", shiftKey: true, capsLock: true },
      { key: "2", code: "Digit2", capsLock: true },
    ]);
    expect(onScan).toHaveBeenCalledWith("BTB-a1B2");
  });

  it("rus tartibi yoqiq — havola va token to'g'ri tiklanadi", () => {
    const onScan = vi.fn();
    renderHook(() => useKeyboardScanner({ onScan }));
    const ru: Record<string, KeyInit> = {
      h: { key: "р", code: "KeyH" },
      t: { key: "е", code: "KeyT" },
      p: { key: "з", code: "KeyP" },
      s: { key: "ы", code: "KeyS" },
      ":": { key: "Ж", code: "Semicolon", shiftKey: true },
      "/": { key: ".", code: "Slash" },
      x: { key: "ч", code: "KeyX" },
      ".": { key: "ю", code: "Period" },
      u: { key: "г", code: "KeyU" },
      z: { key: "я", code: "KeyZ" },
      c: { key: "с", code: "KeyC" },
      a: { key: "ф", code: "KeyA" },
      n: { key: "т", code: "KeyN" },
      "1": { key: "1", code: "Digit1" },
      f: { key: "а", code: "KeyF" },
    };
    typeScan([..."https://x.uz/scan/1af"].map((char) => ru[char]));
    expect(onScan).toHaveBeenCalledWith("https://x.uz/scan/1af");
  });

  it("tugmalar orasida pauza (> idleMs) — bufer yangidan boshlanadi (qo'lda yozish skan emas)", () => {
    const onScan = vi.fn();
    renderHook(() => useKeyboardScanner({ onScan, idleMs: 80, clearMs: 350 }));
    press({ key: "a" });
    press({ key: "b" });
    vi.advanceTimersByTime(100);
    press({ key: "c" });
    press({ key: "Enter" });
    expect(onScan).toHaveBeenCalledWith("c");
  });

  it("clearMs dan keyin bufer tozalanadi — kechikkan Enter hech narsa yubormaydi", () => {
    const onScan = vi.fn();
    renderHook(() => useKeyboardScanner({ onScan, idleMs: 1000, clearMs: 350 }));
    press({ key: "a" });
    press({ key: "b" });
    vi.advanceTimersByTime(400);
    press({ key: "Enter" });
    expect(onScan).not.toHaveBeenCalled();
  });

  it("sahifa band — tugmalar kechikib ishlansa ham skan bo'linmaydi (oraliq hodisa vaqtidan, 2026-11-07)", () => {
    const onScan = vi.fn();
    renderHook(() => useKeyboardScanner({ onScan, idleMs: 80, clearMs: 350 }));
    const at = (key: string, timeStamp: number) => {
      const event = keyEvent({ key, code: key === "Enter" ? "Enter" : undefined });
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
      window.dispatchEvent(event);
    };
    at("a", 1000);
    at("b", 1005);
    // Asosiy oqim 200 ms band edi: qolgan tugmalar shundan keyin ishlanadi, lekin skaner ularni 5 ms oraliqda yuborgan.
    vi.advanceTimersByTime(200);
    at("c", 1010);
    at("Enter", 1015);
    expect(onScan).toHaveBeenCalledWith("abc");

    // Haqiqiy pauza (hodisa vaqtida ham) — avvalgidek bufer yangidan boshlanadi.
    onScan.mockClear();
    at("x", 5000);
    at("y", 5100);
    at("Enter", 5105);
    expect(onScan).toHaveBeenCalledWith("y");
  });

  describe("skaner oqimi ichidagi to'xtash (Bluetooth, prod o'lchovi 2026-12-03)", () => {
    const at = (key: string, timeStamp: number) => {
      const event = keyEvent({ key, code: key === "Enter" ? "Enter" : undefined });
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
      window.dispatchEvent(event);
    };
    /** Skaner tezligida (5 ms oraliq) belgilar; oxirgi belgi vaqtini qaytaradi. */
    const burst = (text: string, start: number) => {
      [...text].forEach((char, index) => at(char, start + index * 5));
      return start + (text.length - 1) * 5;
    };
    const TOKEN = "3c9d1e0a7b2f4c6d8e0a1b2c";

    it("6+ belgidan keyin to'xtash (300 ms) — kod kesilmaydi, butun token", () => {
      const onScan = vi.fn();
      renderHook(() => useKeyboardScanner({ onScan }));
      const last = burst(TOKEN.slice(0, 10), 1000);
      const end = burst(TOKEN.slice(10), last + 300);
      at("Enter", end + 5);
      expect(onScan).toHaveBeenCalledWith(TOKEN);
    });

    it("Enter oldidan to'xtash (600 ms) — skan tashlanmaydi", () => {
      const onScan = vi.fn();
      renderHook(() => useKeyboardScanner({ onScan }));
      const last = burst(TOKEN, 1000);
      at("Enter", last + 600);
      expect(onScan).toHaveBeenCalledWith(TOKEN);
    });

    it("to'xtash `SCANNER_STALL_MS` dan uzun — avvalgidek yangi oqim, kech Enter skan emas", () => {
      const onScan = vi.fn();
      renderHook(() => useKeyboardScanner({ onScan }));
      const last = burst(TOKEN.slice(0, 10), 1000);
      const end = burst(TOKEN.slice(10), last + SCANNER_STALL_MS + 100);
      at("Enter", end + 5);
      expect(onScan).toHaveBeenLastCalledWith(TOKEN.slice(10));

      onScan.mockClear();
      const tail = burst(TOKEN, 10_000);
      at("Enter", tail + SCANNER_STALL_MS + 100);
      expect(onScan).not.toHaveBeenCalled();
    });

    it("oqim emas (6 tadan kam tez belgi) — pauza buferni avvalgidek tashlaydi, kech Enter skan emas", () => {
      const onScan = vi.fn();
      renderHook(() => useKeyboardScanner({ onScan }));
      const prefix = "a".repeat(SCANNER_STREAM_MIN_CHARS - 1);
      const last = burst(prefix, 1000);
      const end = burst("bcdefgh", last + 200);
      at("Enter", end + 5);
      expect(onScan).toHaveBeenLastCalledWith("bcdefgh");

      onScan.mockClear();
      const short = burst("abc", 10_000);
      at("Enter", short + 500);
      expect(onScan).not.toHaveBeenCalled();
    });

    it("ikki alohida skan (orasida Enter) — qo'shilib ketmaydi", () => {
      const onScan = vi.fn();
      renderHook(() => useKeyboardScanner({ onScan }));
      const first = burst(TOKEN, 1000);
      at("Enter", first + 5);
      const second = burst("ffffffffffffffffffffffff", first + 300);
      at("Enter", second + 5);
      expect(onScan.mock.calls).toEqual([[TOKEN], ["ffffffffffffffffffffffff"]]);
    });
  });

  it("Ctrl/Meta/Alt bilan bosilgan tugma va (sukutda) matn maydonidagi yozuv hisoblanmaydi", () => {
    const onScan = vi.fn();
    renderHook(() => useKeyboardScanner({ onScan }));
    press({ key: "a", ctrlKey: true });
    const input = document.createElement("input");
    document.body.append(input);
    press({ key: "b" }, input);
    press({ key: "c" });
    press({ key: "Enter" });
    expect(onScan).toHaveBeenCalledWith("c");
    input.remove();
  });

  it("captureEditableTargets — maydondagi skan ham ushlanadi; enabled=false — tinglamaydi", () => {
    const onScan = vi.fn();
    const { rerender } = renderHook(({ enabled }) => useKeyboardScanner({ onScan, enabled, captureEditableTargets: true }), {
      initialProps: { enabled: true },
    });
    const input = document.createElement("input");
    document.body.append(input);
    for (const key of ["x", "y", "Enter"]) press({ key }, input);
    expect(onScan).toHaveBeenCalledWith("xy");

    rerender({ enabled: false });
    for (const key of ["q", "Enter"]) press({ key });
    expect(onScan).toHaveBeenCalledTimes(1);
    input.remove();
  });

  it("restoreEditableOnScan — qidiruv maydoniga tushgan skan matni olib tashlanadi (`input` hodisasi bilan), odam yozgani qoladi", () => {
    const onScan = vi.fn((value: string) => value.length >= 6);
    renderHook(() => useKeyboardScanner({ onScan, captureEditableTargets: true, restoreEditableOnScan: true }));
    const input = document.createElement("input");
    input.value = "Ali";
    const onInput = vi.fn();
    input.addEventListener("input", onInput);
    document.body.append(input);
    /** Brauzer kabi: `keydown` dan keyin belgi maydonga yoziladi. */
    const typeInto = (text: string) => {
      for (const key of text) {
        press({ key }, input);
        input.value += key;
      }
    };

    vi.advanceTimersByTime(500);
    typeInto("TOKEN123");
    const enter = press({ key: "Enter", code: "Enter" }, input);

    expect(onScan).toHaveBeenCalledWith("TOKEN123");
    expect(enter.defaultPrevented).toBe(true);
    expect(input.value).toBe("Ali");
    expect(onInput).toHaveBeenCalledTimes(1);

    // Skan qabul qilinmadi (qisqa — odam yozgan) — maydonga tegilmaydi.
    vi.advanceTimersByTime(500);
    typeInto("abc");
    press({ key: "Enter", code: "Enter" }, input);
    expect(input.value).toBe("Aliabc");
    expect(onInput).toHaveBeenCalledTimes(1);
    input.remove();
  });

  it("restoreEditableOnScan sukutda o'chiq — maydon qiymati o'zgarmaydi", () => {
    renderHook(() => useKeyboardScanner({ onScan: () => true, captureEditableTargets: true }));
    const input = document.createElement("input");
    document.body.append(input);
    for (const key of "TOKEN123") {
      press({ key }, input);
      input.value += key;
    }
    press({ key: "Enter", code: "Enter" }, input);
    expect(input.value).toBe("TOKEN123");
    input.remove();
  });

  it("`data-scanner-ignore` ichida (qo'lda kiritish maydoni) — bufer yig'ilmaydi, Enter forma uchun", () => {
    const onScan = vi.fn(() => true);
    renderHook(() => useKeyboardScanner({ onScan, captureEditableTargets: true }));
    const wrapper = document.createElement("div");
    wrapper.setAttribute("data-scanner-ignore", "");
    const input = document.createElement("input");
    wrapper.append(input);
    document.body.append(wrapper);

    for (const key of "P-0412") press({ key }, input);
    const enter = press({ key: "Enter", code: "Enter" }, input);
    expect(onScan).not.toHaveBeenCalled();
    expect(enter.defaultPrevented).toBe(false);
    wrapper.remove();
  });
});
