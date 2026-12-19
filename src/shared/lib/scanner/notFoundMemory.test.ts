import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createScanNotFoundMemory, SCAN_NOT_FOUND_TTL_MS } from "./notFoundMemory";

const http = (status: number) => ({ response: { status } });

describe("createScanNotFoundMemory — topilmagan kodni qisqa eslab qolish", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("404 ni o'sha xatosi bilan qaytaradi, boshqa kodga ta'sir qilmaydi", () => {
    const memory = createScanNotFoundMemory();
    const error = http(404);
    memory.remember("a1", error);

    expect(memory.recall("a1")).toEqual({ error });
    expect(memory.recall("A1")).toBeNull();
    expect(memory.recall("b2")).toBeNull();
  });

  it("tarmoq, 5xx, 429, 403 — eslab qolinmaydi", () => {
    const memory = createScanNotFoundMemory();
    for (const error of [new Error("Network Error"), http(500), http(504), http(429), http(403), http(400), null]) {
      memory.remember("a1", error);
      expect(memory.recall("a1")).toBeNull();
    }
  });

  it("muddat birinchi 404 dan — qayta skan uni uzaytirmaydi", () => {
    const memory = createScanNotFoundMemory();
    memory.remember("a1", http(404));
    vi.advanceTimersByTime(SCAN_NOT_FOUND_TTL_MS - 1);
    expect(memory.recall("a1")).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(memory.recall("a1")).toBeNull();
  });

  it("forget — kod yana serverdan so'raladi; hajm chegaralangan (eng eskisi tushadi)", () => {
    const memory = createScanNotFoundMemory();
    memory.remember("a1");
    memory.forget("a1");
    expect(memory.recall("a1")).toBeNull();

    for (let index = 0; index <= 200; index += 1) memory.remember(`code-${index}`);
    expect(memory.recall("code-0")).toBeNull();
    expect(memory.recall("code-200")).not.toBeNull();
  });
});
