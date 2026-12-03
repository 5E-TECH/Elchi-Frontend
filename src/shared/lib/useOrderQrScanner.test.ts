import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getActiveScanTarget, resetScanTargets } from "./scanner/scanTargets";
import { findPartialTokenMatch, useOrderQrScanner } from "./useOrderQrScanner";

/** Ro'yxatdagi buyurtmani QR bilan topish: USB va (1-bosqich) kamera maqsadi — bitta moslash funksiyasi. */

const ORDERS = [
  { id: 10254, qr_code_token: "65f0c1aa22bb33cc44dd55ee" },
  { id: 10253, qr_code_token: null },
];

const scan = (value: string) => {
  for (const key of value) window.dispatchEvent(new KeyboardEvent("keydown", { key }));
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
};

afterEach(() => {
  resetScanTargets();
});

describe("useOrderQrScanner", () => {
  it("USB: token yoki id (registrsiz) bo'yicha topadi, aks holda onMissing", () => {
    const onMatch = vi.fn();
    const onMissing = vi.fn();
    renderHook(() => useOrderQrScanner({ orders: ORDERS, onMatch, onMissing }));

    scan("65F0C1AA22BB33CC44DD55EE");
    expect(onMatch).toHaveBeenCalledWith(ORDERS[0], "65F0C1AA22BB33CC44DD55EE", "keyboard");

    scan("https://elchi.uz/scan/unknown-token");
    expect(onMissing).toHaveBeenCalledWith("https://elchi.uz/scan/unknown-token", "keyboard");
  });

  it("`camera` berilmasa — skan maqsadi yo'q (markaziy tugma universal /scan ni ochadi)", () => {
    renderHook(() => useOrderQrScanner({ orders: ORDERS, onMatch: vi.fn(), onMissing: vi.fn() }));
    expect(getActiveScanTarget()).toBeNull();
  });

  it("`camera` — maqsad ro'yxatdan o'tadi; kamera skani USB bilan bir xil moslashdan o'tadi", async () => {
    const onMatch = vi.fn();
    const onMissing = vi.fn();
    renderHook(() =>
      useOrderQrScanner({
        orders: ORDERS,
        onMatch,
        onMissing,
        camera: { id: "new-orders:market:7", title: "Qabul qilish", context: "Urgut Savdo · 6 ta buyurtma", progress: { done: 3, total: 6 } },
      }),
    );

    const target = getActiveScanTarget();
    expect(target).toMatchObject({ id: "new-orders:market:7", title: "Qabul qilish", progress: { done: 3, total: 6 } });

    await target?.onScan("10254", "camera");
    expect(onMatch).toHaveBeenCalledWith(ORDERS[0], "10254", "camera");

    await target?.onScan("deadbeefdeadbeef", "manual");
    expect(onMissing).toHaveBeenCalledWith("deadbeefdeadbeef", "manual");

    // Kamera o'qigan qisqa begona kod jim qolmaydi — «topilmadi» (USB'da esa qisqa matn jim).
    await target?.onScan("ab", "camera");
    expect(onMissing).toHaveBeenLastCalledWith("ab", "camera");
    scan("abc");
    expect(onMissing).toHaveBeenCalledTimes(2);
  });

  it("faqat enabled=false maqsadni oladi; bo'sh ro'yxat (yuklanmoqda, hammasi qabul qilindi) — maqsad turadi", () => {
    const camera = { id: "x", title: "Qabul qilish" };
    const { rerender } = renderHook(
      ({ enabled, orders }) => useOrderQrScanner({ orders, enabled, onMatch: vi.fn(), onMissing: vi.fn(), camera }),
      { initialProps: { enabled: true, orders: ORDERS } },
    );
    expect(getActiveScanTarget()?.id).toBe("x");
    rerender({ enabled: true, orders: [] });
    expect(getActiveScanTarget()?.id).toBe("x");
    rerender({ enabled: false, orders: ORDERS });
    expect(getActiveScanTarget()).toBeNull();
  });

  it("paused — USB ham, kamera ham skanni e'tiborsiz qoldiradi, lekin maqsad turadi (kamera yopilmaydi)", async () => {
    const onMatch = vi.fn();
    const onMissing = vi.fn();
    const camera = { id: "x", title: "Qabul qilish" };
    const { rerender } = renderHook(
      ({ paused }) => useOrderQrScanner({ orders: ORDERS, paused, onMatch, onMissing, camera }),
      { initialProps: { paused: true } },
    );
    expect(getActiveScanTarget()?.id).toBe("x");
    await getActiveScanTarget()?.onScan("10254", "camera");
    scan("65f0c1aa22bb33cc44dd55ee");
    expect(onMatch).not.toHaveBeenCalled();
    expect(onMissing).not.toHaveBeenCalled();

    rerender({ paused: false });
    await getActiveScanTarget()?.onScan("10254", "camera");
    expect(onMatch).toHaveBeenCalledWith(ORDERS[0], "10254", "camera");
  });

  it("skan auditi #33/#42: `onPausedScan` — pauzadagi skan (USB ham, kamera ham) jim yo'qolmaydi", async () => {
    const onMatch = vi.fn();
    const onPausedScan = vi.fn();
    renderHook(() =>
      useOrderQrScanner({ orders: ORDERS, paused: true, onMatch, onMissing: vi.fn(), onPausedScan, camera: { id: "x", title: "T" } }),
    );

    scan("65f0c1aa22bb33cc44dd55ee");
    await getActiveScanTarget()?.onScan("10254", "camera");

    expect(onMatch).not.toHaveBeenCalled();
    expect(onPausedScan).toHaveBeenNthCalledWith(1, "65f0c1aa22bb33cc44dd55ee", "keyboard");
    expect(onPausedScan).toHaveBeenNthCalledWith(2, "10254", "camera");
  });

  describe("kesilgan kod — `onPartial` (prod o'lchovi 2026-12-03)", () => {
    const TWO = [
      { id: 1, qr_code_token: "11112222333344445555aaaa" },
      // Ikkalasining oxiri bir xil («5555aaaa») — shu bo'lak aniq emas.
      { id: 2, qr_code_token: "66667777888899995555aaaa" },
    ];

    it("kod bitta tokenning oxiri yoki boshi — `onPartial`, `onMissing` emas", () => {
      const onPartial = vi.fn();
      const onMissing = vi.fn();
      renderHook(() => useOrderQrScanner({ orders: TWO, onMatch: vi.fn(), onMissing, onPartial }));

      scan("333344445555aaaa");
      expect(onPartial).toHaveBeenLastCalledWith(TWO[0], "333344445555aaaa", "keyboard");
      scan("6666777788");
      expect(onPartial).toHaveBeenLastCalledWith(TWO[1], "6666777788", "keyboard");
      expect(onMissing).not.toHaveBeenCalled();
    });

    it("ikki tokenga to'g'ri keladi (aniq emas) yoki hech biriga — `onMissing`", () => {
      const onPartial = vi.fn();
      const onMissing = vi.fn();
      renderHook(() => useOrderQrScanner({ orders: TWO, onMatch: vi.fn(), onMissing, onPartial }));

      scan("5555aaaa");
      scan("45555aaaa");
      scan("abcdefabcdef");
      expect(onPartial).toHaveBeenCalledTimes(1);
      expect(onPartial).toHaveBeenCalledWith(TWO[0], "45555aaaa", "keyboard");
      expect(onMissing.mock.calls.map(([value]) => value)).toEqual(["5555aaaa", "abcdefabcdef"]);
    });

    it("`onPartial` berilmasa — avvalgidek `onMissing`; to'liq token — `onMatch`", () => {
      const onMatch = vi.fn();
      const onMissing = vi.fn();
      renderHook(() => useOrderQrScanner({ orders: TWO, onMatch, onMissing }));

      scan("333344445555aaaa");
      scan("11112222333344445555AAAA");
      expect(onMissing).toHaveBeenCalledWith("333344445555aaaa", "keyboard");
      expect(onMatch).toHaveBeenCalledWith(TWO[0], "11112222333344445555AAAA", "keyboard");
    });

    it("`findPartialTokenMatch`: `minLength` dan qisqa bo'lak hisoblanmaydi; aniq emas yoki to'liq token — `null`", () => {
      const tokens = TWO.map((order) => [order.qr_code_token, order] as const);
      expect(findPartialTokenMatch(["22223"], tokens, 6)).toBeNull();
      expect(findPartialTokenMatch(["222233"], tokens, 6)).toBe(TWO[0]);
      expect(findPartialTokenMatch(["55aaaa"], tokens, 6)).toBeNull();
      expect(findPartialTokenMatch(["11112222333344445555aaaa"], tokens, 6)).toBeNull();
    });
  });
});
