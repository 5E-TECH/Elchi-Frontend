import { describe, expect, it, vi } from "vitest";
import type { OrderListItem } from "../../../entities/order/types/order";
import {
  extractMarketCancelledQrToken,
  formatCountdown,
  formatHandoverPin,
  getOrderProductNames,
  isHandoverPinComplete,
  normalizeCancelledAuthorization,
  normalizeCancelledMarketQr,
  readHandoverPinError,
  spellHandoverPin,
  resolveHandoverQrStage,
  scannerContainsMarketCancelledQr,
  readCancelReceivedAt,
  sortByCancelReceivedDesc,
  splitCountdown,
  toOrderCardData,
  HANDOVER_RETRY_DELAYS_MS,
  isRetryableHandoverError,
  withHandoverRetry,
} from "./cancelledModel";
import uz from "../../../locales/uz/newOrders.json";
import ru from "../../../locales/ru/newOrders.json";
import en from "../../../locales/en/newOrders.json";

/** Bekor qilinganlarni topshirish — sof qoidalar (dizayn v2 gacha `detail.tsx` ichida edi). */

const order = (overrides: Partial<OrderListItem> = {}): OrderListItem =>
  ({
    id: "501",
    market_id: "201",
    customer_id: "c1",
    product_quantity: 1,
    status: "cancelled",
    where_deliver: "center",
    total_price: 100000,
    to_be_paid: 0,
    paid_amount: 0,
    district_id: null,
    region_id: null,
    address: null,
    operator: null,
    comment: null,
    post_id: null,
    createdAt: "2026-10-01T08:00:00.000Z",
    updatedAt: "2026-10-01T08:00:00.000Z",
    deleted: false,
    items: [],
    ...overrides,
  }) as OrderListItem;

describe("market QR bosqichi", () => {
  it("QR o'chirilgan market — `notRequired`, token so'ralmaydi", () => {
    expect(resolveHandoverQrStage({ qrRequired: false, qrScanned: false, authorizationToken: "" })).toBe("notRequired");
  });

  it("QR kerak: skanerlanmaguncha (yoki token yo'q bo'lsa) — `required`, skan topshirmaydi", () => {
    expect(resolveHandoverQrStage({ qrRequired: true, qrScanned: false, authorizationToken: "" })).toBe("required");
    expect(resolveHandoverQrStage({ qrRequired: true, qrScanned: true, authorizationToken: "" })).toBe("required");
    expect(resolveHandoverQrStage({ qrRequired: true, qrScanned: false, authorizationToken: "tok" })).toBe("required");
    expect(resolveHandoverQrStage({ qrRequired: true, qrScanned: true, authorizationToken: "tok" })).toBe("scanned");
  });
});

describe("taymer", () => {
  it("«04:12» va ekran o'quvchi uchun daqiqa/soniya", () => {
    expect(formatCountdown(252)).toBe("04:12");
    expect(formatCountdown(-5)).toBe("00:00");
    expect(splitCountdown(252)).toEqual({ minutes: 4, seconds: 12 });
    expect(splitCountdown(-1)).toEqual({ minutes: 0, seconds: 0 });
  });
});

describe("market QR va topshirish tokeni", () => {
  it("skaner matnidan `MCR-…` tokeni olinadi; boshqa matn — bo'sh", () => {
    expect(extractMarketCancelledQrToken("MCR-abc123")).toBe("MCR-abc123");
    expect(extractMarketCancelledQrToken("tok-501")).toBe("");
  });

  it("marketning bekor qilinganlar QR kodi taniladi (MCR-, matn, JSON)", () => {
    expect(scannerContainsMarketCancelledQr("MCR-abc123", "201")).toBe(true);
    expect(scannerContainsMarketCancelledQr("cancelled-market-201", "201")).toBe(true);
    expect(scannerContainsMarketCancelledQr(JSON.stringify({ market_id: "201", type: "cancelled" }), "201")).toBe(true);
    expect(scannerContainsMarketCancelledQr(JSON.stringify({ market_id: "999", type: "cancelled" }), "201")).toBe(false);
    expect(scannerContainsMarketCancelledQr("tok-501", "201")).toBe(false);
  });

  it("avtorizatsiya: token majburiy; muddat `expires_at` dan, bo'lmasa `remaining_seconds` (sukut 600 s)", () => {
    expect(() => normalizeCancelledAuthorization({ data: {} })).toThrow();
    const fixed = normalizeCancelledAuthorization({
      data: { authorization_token: "tok", expires_at: "2026-10-17T10:00:00.000Z" },
    });
    expect(fixed).toEqual({ authorizationToken: "tok", expiresAt: Date.parse("2026-10-17T10:00:00.000Z") });

    const before = Date.now();
    const relative = normalizeCancelledAuthorization({ authorizationToken: "tok2", remaining_seconds: 60 });
    expect(relative.authorizationToken).toBe("tok2");
    expect(relative.expiresAt).toBeGreaterThanOrEqual(before + 60_000);
    expect(relative.expiresAt).toBeLessThan(before + 61_000);

    // Skan auditi #41: ikkalasi kelsa — qolgan soniya (qurilma soati 10 daqiqa oldinda bo'lsa ham 5 daqiqa ishlaydi).
    const both = normalizeCancelledAuthorization({
      data: { authorization_token: "tok3", expires_at: new Date(Date.now() - 600_000).toISOString(), remaining_seconds: 300 },
    });
    expect(both.expiresAt).toBeGreaterThanOrEqual(before + 300_000);

    // Ega qarori 2026-12-08: muddat buyurtma soniga qarab (masalan 60 ta → 30 daqiqa) — javobdagi soniya o'qiladi.
    const long = normalizeCancelledAuthorization({ data: { authorization_token: "tok4", remaining_seconds: 1800 } });
    expect(long.expiresAt).toBeGreaterThanOrEqual(before + 1_800_000);
    expect(long.expiresAt).toBeLessThan(Date.now() + 1_801_000);

    // Muddat kelmasa — eng kami 10 daqiqa (ilgari 5).
    const fallback = normalizeCancelledAuthorization({ data: { authorization_token: "tok5" } });
    expect(fallback.expiresAt).toBeGreaterThanOrEqual(before + 600_000);
    expect(fallback.expiresAt).toBeLessThan(Date.now() + 601_000);
  });

  it("QR javobi: rasm (URL / base64 / svg), token va matn", () => {
    expect(normalizeCancelledMarketQr({ data: { qr_image: "https://cdn/qr.png", token: "MCR-1" } })).toEqual({
      image: "https://cdn/qr.png",
      token: "MCR-1",
      payload: "MCR-1",
    });
    const svg = normalizeCancelledMarketQr({ data: { qr: { image: "<svg></svg>" } } });
    expect(svg.image?.startsWith("data:image/svg+xml")).toBe(true);
    expect(normalizeCancelledMarketQr({ token: "MCR-2" })).toEqual({ image: "", token: "MCR-2", payload: "MCR-2" });
  });

  // zkRab9M2 (BG6): QR yonidagi 6 xonali kod.
  it("QR javobidagi kod: `pin` o'qiladi (QR uchun `code` zaxirasi buzilmaydi), muddat — `qr_ttl_seconds` dan", () => {
    const now = 1_000_000;
    const qr = normalizeCancelledMarketQr(
      {
        data: {
          market_id: "201",
          qr_token: "MCR-201-abc",
          qr_expires_at: "2026-10-25T10:02:00.000Z",
          qr_ttl_seconds: 120,
          pin: "042917",
          pin_expires_at: "2026-10-25T10:02:00.000Z",
          pin_max_attempts: 5,
        },
      },
      now,
    );
    expect(qr).toEqual({
      image: "",
      token: "MCR-201-abc",
      payload: "MCR-201-abc",
      pin: "042917",
      pinExpiresAt: now + 120_000,
    });
    // TTL yo'q — server vaqti.
    expect(
      normalizeCancelledMarketQr({ data: { qr_token: "MCR-1", pin: "123456", pin_expires_at: "2026-10-25T10:02:00.000Z" } })
        .pinExpiresAt,
    ).toBe(Date.parse("2026-10-25T10:02:00.000Z"));
    // Son bo'lib kelsa — boshidagi nollar tiklanadi; noto'g'ri qiymat — kod yo'q.
    expect(normalizeCancelledMarketQr({ data: { qr_token: "MCR-1", pin: 42917 } }).pin).toBe("042917");
    expect(normalizeCancelledMarketQr({ data: { qr_token: "MCR-1", pin: "12a456" } }).pin).toBeUndefined();
    expect(normalizeCancelledMarketQr({ data: { qr_token: "MCR-1", pin: "1234567" } }).pin).toBeUndefined();
    // Eski backend — kod yo'q, `code` QR matni bo'lib qoladi.
    expect(normalizeCancelledMarketQr({ data: { code: "MCR-legacy" } })).toEqual({
      image: "",
      token: "",
      payload: "MCR-legacy",
    });
  });

  it("kod ko'rinishi: «042 917», ekran o'quvchiga raqamlar alohida; to'liqlik — aniq 6 raqam", () => {
    expect(formatHandoverPin("042917")).toBe("042 917");
    expect(spellHandoverPin("042917")).toBe("0 4 2 9 1 7");
    expect(isHandoverPinComplete("042917")).toBe(true);
    expect(isHandoverPinComplete("04291")).toBe(false);
    expect(isHandoverPinComplete("0429177")).toBe(false);
    expect(isHandoverPinComplete("04 917")).toBe(false);
  });

  it("kod xatosi: backend `data.reason` + qolgan urinishlar; sababsiz xato — `unknown`", () => {
    const axiosError = (reason: string, remaining?: number) => ({
      response: {
        status: 400,
        data: {
          statusCode: 400,
          message: "Kod noto‘g‘ri",
          data: { reason, ...(remaining === undefined ? {} : { details: { remaining_attempts: remaining, max_attempts: 5 } }) },
        },
      },
    });
    expect(readHandoverPinError(axiosError("market_cancelled_pin_invalid", 3))).toEqual({
      kind: "invalid",
      remainingAttempts: 3,
    });
    expect(readHandoverPinError(axiosError("market_cancelled_pin_invalid", 0)).kind).toBe("blocked");
    expect(readHandoverPinError(axiosError("market_cancelled_pin_blocked", 0))).toEqual({
      kind: "blocked",
      remainingAttempts: 0,
    });
    expect(readHandoverPinError(axiosError("market_cancelled_pin_expired")).kind).toBe("expired");
    expect(readHandoverPinError(axiosError("market_cancelled_pin_not_found")).kind).toBe("notFound");
    expect(readHandoverPinError(axiosError("district_in_use"))).toEqual({ kind: "unknown", remainingAttempts: null });
    expect(readHandoverPinError(new Error("network"))).toEqual({ kind: "unknown", remainingAttempts: null });
  });
});

describe("buyurtma ko'rinishi", () => {
  it("katalogsiz mahsulot soxta `product` olmaydi; tuman va viloyat buyurtmadan", () => {
    const view = toOrderCardData(
      order({
        items: [
          { id: "i1", product_id: null, product_name: "Elektr choynak", order_id: "501", quantity: 1, createdAt: "", updatedAt: "" },
        ],
        district: { id: "d1", name: "Buxoro sh.", region: { id: "r1", name: "Buxoro viloyati" } },
        customer: { id: "c1", name: "Jamshid Karimov", phone_number: "+998938452061" },
      }),
    );
    expect(view.items?.[0]).toEqual({ id: "i1", quantity: 1, product_name: "Elektr choynak", product: null });
    expect(view.district).toEqual({ name: "Buxoro sh." });
    expect(view.region).toEqual({ name: "Buxoro viloyati" });
    expect(view.customer.name).toBe("Jamshid Karimov");
  });

  it("mahsulot nomlari: katalog nomi, bo'lmasa `product_name`", () => {
    expect(
      getOrderProductNames(
        order({
          items: [
            { id: "i1", product_id: "p1", order_id: "501", quantity: 1, createdAt: "", updatedAt: "", product: { id: "p1", name: "Qishki shapka" } },
            { id: "i2", product_id: null, product_name: "Qo'lqop", order_id: "501", quantity: 1, createdAt: "", updatedAt: "" },
          ],
        }),
      ),
    ).toBe("Qishki shapka, Qo'lqop");
  });
});

describe("newOrders:cancelled — uz/ru/en kalitlari", () => {
  /** Ko'plik shakllari (`_one`, `_few`, `_many`, `_other`) bitta kalit hisoblanadi. */
  const keysOf = (block: unknown, prefix = ""): string[] =>
    Object.entries(block as Record<string, unknown>).flatMap(([key, value]) =>
      value && typeof value === "object"
        ? keysOf(value, `${prefix}${key}.`)
        : [`${prefix}${key.replace(/_(zero|one|two|few|many|other)$/, "")}`],
    );
  const baseKeys = (block: unknown) => [...new Set(keysOf(block))].sort();

  it("uch tilda bir xil kalitlar", () => {
    const keys = baseKeys(uz.cancelled);
    expect(baseKeys(ru.cancelled)).toEqual(keys);
    expect(baseKeys(en.cancelled)).toEqual(keys);
  });

  it("o'zbekcha matnlar maketdagidek (fragment — matn manbai)", () => {
    // Ega qarori 2026-11-15 (BeePost naqshi): skan = darhol topshirish — maketdagi «tayyorlash», «tanlanadi» va
    // «Skanerlangach, barcha buyurtmalar avtomatik tanlanadi» endi noto'g'ri; tanlash bosqichi yo'q.
    expect(uz.cancelled.card.title).toBe("Bekor qilingan buyurtmalarni topshirish");
    expect(uz.cancelled.card.hint).toBe(
      "Skanerlangan buyurtma darhol marketga topshiriladi. QR buzilgan bo'lsa, qo'lda topshirish mumkin.",
    );
    expect(uz.cancelled.alert.requiredBody).toBe(
      "Topshirish uchun avval market chiqargan QR kodni skanerlang yoki PIN kodni kiriting. Keyin buyurtmalarni birma-bir skanerlang — har biri darhol marketga topshiriladi.",
    );
    expect(uz.cancelled.manual.note).toBe(
      "Bu amal faoliyat jurnalida qo'lda tasdiqlangan buyurtma sifatida ko'rinadi.",
    );
    // Kod «Label yo'qolgan» (backend enum) — yorliq maketdagidek.
    expect(uz.cancelled.manualReasons.missing).toBe("Yorliq yo'qolgan");
    expect(uz.cancelled.market.handoverHint).toBe(
      "Qabul qilish tugmasini bosing va chiqqan QR kodni pochtada skaner qildiring.",
    );
  });
});

describe("withHandoverRetry — darhol natija so'rovining fondagi qayta urinishi", () => {
  const http = (status: number) => ({ response: { status, data: { statusCode: status } } });

  it("qayta urinadigan xato: javobsiz, 5xx, 429; qolgan 4xx — yo'q", () => {
    expect(isRetryableHandoverError(new TypeError("Network Error"))).toBe(true);
    expect(isRetryableHandoverError({ code: "ECONNABORTED" })).toBe(true);
    expect(isRetryableHandoverError(http(500))).toBe(true);
    expect(isRetryableHandoverError(http(503))).toBe(true);
    expect(isRetryableHandoverError(http(429))).toBe(true);
    for (const status of [400, 403, 404, 409]) expect(isRetryableHandoverError(http(status))).toBe(false);
  });

  it("sukut — 2 marta qayta urinish (0,7 s va 2 s)", () => {
    expect(HANDOVER_RETRY_DELAYS_MS).toEqual([700, 2_000]);
  });

  it("5xx dan keyin muvaffaqiyat — natija qaytadi, kutish oraliqlari tartib bilan", async () => {
    const slept: number[] = [];
    const run = vi.fn().mockRejectedValueOnce(http(502)).mockRejectedValueOnce(http(503)).mockResolvedValueOnce("ok");
    await expect(withHandoverRetry(run, [10, 20], async (ms) => void slept.push(ms))).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(3);
    expect(slept).toEqual([10, 20]);
  });

  it("4xx — darhol tashlanadi, qayta urinilmaydi", async () => {
    const run = vi.fn().mockRejectedValue(http(409));
    await expect(withHandoverRetry(run, [10, 20], async () => undefined)).rejects.toEqual(http(409));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("urinishlar tugasa — oxirgi xato tashlanadi", async () => {
    const run = vi.fn().mockRejectedValue(http(503));
    await expect(withHandoverRetry(run, [10, 20], async () => undefined)).rejects.toEqual(http(503));
    expect(run).toHaveBeenCalledTimes(3);
  });
});

describe("ega 2026-12-18: topshirish jadvalidagi sana — bekor tovar qabul qilingan vaqt", () => {
  const cancelReturn = (receivedAt: string | null) => ({
    stage: "hq" as const,
    place_type: "HQ" as const,
    place_id: "1",
    place_name: "Bosh ofis (Toshkent)",
    received_at: receivedAt,
    sent_at: null,
    handed_over_at: null,
    handover_method: null,
  });

  it("`cancel_return.received_at` o'qiladi; yo'q, bo'sh yoki buzuq bo'lsa `null` (yaratilgan vaqt qo'yilmaydi)", () => {
    expect(readCancelReceivedAt({ cancel_return: cancelReturn("2026-12-17T14:38:52.940Z") })).toBe(
      "2026-12-17T14:38:52.940Z",
    );
    expect(readCancelReceivedAt({ cancel_return: cancelReturn(null) })).toBeNull();
    expect(readCancelReceivedAt({ cancel_return: cancelReturn("  ") })).toBeNull();
    expect(readCancelReceivedAt({ cancel_return: cancelReturn("buzuq") })).toBeNull();
    expect(readCancelReceivedAt({ cancel_return: null })).toBeNull();
    expect(readCancelReceivedAt({})).toBeNull();
  });

  it("`toOrderCardData` `cancel_return` ni jadvalga uzatadi", () => {
    const view = toOrderCardData(order({ cancel_return: cancelReturn("2026-12-17T14:38:52.940Z") }));
    expect(readCancelReceivedAt(view)).toBe("2026-12-17T14:38:52.940Z");
    expect(toOrderCardData(order()).cancel_return).toBeNull();
  });

  it("tartib: qabul vaqti bo'yicha yangisi tepada; teng bo'lsa server tartibi; noma'lumlar oxirida", () => {
    const row = (id: string, receivedAt: string | null) => ({ id, cancel_return: cancelReturn(receivedAt) });
    const rows = [
      row("17576", "2026-12-15T09:00:00.000Z"), // yangi yaratilgan, lekin ertaroq qabul qilingan
      row("16196", "2026-12-16T14:02:50.602Z"),
      row("x1", null),
      row("16045", "2026-12-17T13:18:35.634Z"),
      row("x2", null),
      row("17571", "2026-12-16T14:02:50.602Z"),
    ];
    expect(sortByCancelReceivedDesc(rows).map((r) => r.id)).toEqual(["16045", "16196", "17571", "17576", "x1", "x2"]);
    // Kirish massivi o'zgarmaydi.
    expect(rows.map((r) => r.id)).toEqual(["17576", "16196", "x1", "16045", "x2", "17571"]);
  });
});
