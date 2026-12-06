import { describe, expect, it } from "vitest";
import type { Integration } from "../../../entities/integrations";
import { isExternalSite, isSiteIntegration } from "../../../entities/integrations/siteSource";
import { normalizeSyncEvents, readStatusTest, syncEventKey, syncGroupOf } from "../../../entities/integrations/siteSync";
import { readSiteMapping } from "../../new_orders/sites/model/siteOrder";
import { itemsLine, qrStepState, readQrCheck, testOutcome } from "./siteTest";
import { eventOf, siteReadiness, siteSyncSummary } from "./siteStatus";

/** «Ulanishni tekshirish» mantig'i, sayt holati va backend javoblarini o'qish. */

const beepostMapping = readSiteMapping({
  id_field: "id",
  qr_code_field: "qrCode",
  customer_name_field: "full_name",
  phone_field: "phone",
  district_code_field: "district",
  total_price_field: "total_price",
});

const order = {
  id: 104233,
  qrCode: "ADS-104233",
  full_name: "Aliyev Vali",
  phone: "998901234567",
  district: 1726266,
  total_price: 250000,
  delivery_price: 0,
  items: [
    { name: "Futbolka", quantity: 2 },
    { name: "Shapka", quantity: 1 },
  ],
};

describe("⭐ 2-qadam: QR javobini Elchi qanday o'qiydi", () => {
  it("Courier API qobig'i { success, data } — buyurtma topildi, majburiylar to'liq", () => {
    const check = readQrCheck({ success: true, msg: "ok", data: order }, beepostMapping, "ADS-104233");
    expect(check.state).toBe("found");
    if (check.state !== "found") return;
    expect(check.missing).toEqual([]);
    expect(check.preview.externalId).toBe("104233");
    expect(check.preview.name).toBe("Aliyev Vali");
    expect(check.preview.amount).toBe(250000);
    expect(itemsLine(check.preview.items)).toBe("Futbolka × 2, Shapka × 1");
    expect(qrStepState(check)).toBe("ok");
  });

  it("⭐ majburiy maydon o'qilmasa (telefon boshqa nomda) — qizil, qadam yiqiladi", () => {
    const rest: Record<string, unknown> = { ...order, tel: "998901234567", total_price: "" };
    delete rest.phone;
    const check = readQrCheck(rest, beepostMapping, "ADS-104233");
    expect(check.state).toBe("found");
    if (check.state !== "found") return;
    expect(check.missing).toEqual(["phone_field", "total_price_field"]);
    expect(qrStepState(check)).toBe("fail");
  });

  it("topilmadi — success: false, bo'sh massiv yoki null", () => {
    expect(readQrCheck({ success: false, msg: "Buyurtma topilmadi" }, beepostMapping, "X").state).toBe("notFound");
    expect(readQrCheck([], beepostMapping, "X").state).toBe("notFound");
    expect(readQrCheck(null, beepostMapping, "X").state).toBe("notFound");
    expect(qrStepState({ state: "notFound" })).toBe("fail");
    expect(qrStepState(null)).toBe("idle");
  });

  it("bir nechta buyurtma — birinchisi, soni ko'rsatiladi", () => {
    const check = readQrCheck([order, { ...order, id: 2 }], beepostMapping, "ADS-104233");
    expect(check.state === "found" && check.count).toBe(2);
  });
});

describe("⭐ oyna pastki tugmasi", () => {
  it("status yuborish yoqilgan va 3-qadam yiqilgan — «Saqlash (status yuborish o'chiq)»", () => {
    expect(testOutcome({ syncEnabled: true, statusStep: "fail" })).toBe("save-sync-off");
  });

  it("qolgan holatlar — oddiy «Saqlash»", () => {
    expect(testOutcome({ syncEnabled: true, statusStep: "ok" })).toBe("save");
    expect(testOutcome({ syncEnabled: true, statusStep: "idle" })).toBe("save");
    expect(testOutcome({ syncEnabled: false, statusStep: "fail" })).toBe("save");
    expect(testOutcome({ syncEnabled: true, statusStep: "skip" })).toBe("save");
  });
});

const site = (patch: Partial<Integration> = {}) =>
  ({
    id: "1",
    name: "Alion",
    slug: "alion",
    status: "active",
    api_url: "https://alion.uz/api",
    base_url: "https://alion.uz/api",
    auth_type: "api_key",
    is_active: true,
    market_id: "5",
    role: "source",
    category: "site",
    status_sync_config: { external_update: { endpoint: "/orderstatus/update" } },
    total_synced_orders: 0,
    last_sync_at: null,
    createdAt: "",
    updatedAt: "",
    ...patch,
  }) as Integration;

describe("⭐ saytlar ro'yxati — faqat `category = 'site'`", () => {
  it("sayt toifasi — «Saytlar» tabida; marketplace, CRM, yetkazuvchi — yo'q", () => {
    expect(isSiteIntegration(site())).toBe(true);
    expect(isSiteIntegration(site({ category: "marketplace" }))).toBe(false);
    expect(isSiteIntegration(site({ category: "crm" }))).toBe(false);
    expect(isSiteIntegration(site({ category: "cargo", role: "carrier" }))).toBe(false);
  });

  it("skan ro'yxati: sayt + faol + market", () => {
    expect(isExternalSite(site())).toBe(true);
    expect(isExternalSite(site({ is_active: false }))).toBe(false);
    expect(isExternalSite(site({ market_id: null }))).toBe(false);
    // Marketi bor CRM ilgari skan ro'yxatiga tushardi.
    expect(isExternalSite(site({ category: "crm" }))).toBe(false);
  });
});

describe("⭐ «Status yuborish · 24 soat» ustuni", () => {
  const metrics = (patch: Partial<{ delivered: number; failed: number; queued: number; events: number }> = {}) => ({
    delivered: 0,
    failed: 0,
    queued: 0,
    events: 0,
    ...patch,
  });

  it("yetmagan bor — «N ta yetmadi»", () => {
    expect(siteSyncSummary(site(), metrics({ delivered: 87, failed: 3, events: 90 }))).toMatchObject({ kind: "failed", failed: 3, delivered: 87 });
  });

  it("hammasi yetdi", () => {
    expect(siteSyncSummary(site(), metrics({ delivered: 41, events: 41 })).kind).toBe("ok");
    // 24 soatda hodisa yo'q, lekin ilgari yuborilgan — baribir «yetdi».
    expect(siteSyncSummary(site({ total_synced_orders: 5 }), metrics()).kind).toBe("ok");
  });

  it("o'chiq — enabled: false yoki status yo'li yo'q", () => {
    expect(siteSyncSummary(site({ status_sync_config: { enabled: false, external_update: { endpoint: "/x" } } }), metrics({ failed: 2 })).kind).toBe("off");
    expect(siteSyncSummary(site({ status_sync_config: {} }), metrics()).kind).toBe("off");
  });

  it("tekshirilmagan — yoqilgan, lekin hech qachon status yuborilmagan", () => {
    expect(siteSyncSummary(site(), metrics()).kind).toBe("untested");
    expect(siteSyncSummary(site(), undefined).kind).toBe("untested");
  });

  it("«Holat» ustuni", () => {
    expect(siteReadiness(site())).toBe("active");
    expect(siteReadiness(site({ is_active: false }))).toBe("inactive");
    expect(siteReadiness(site({ market_id: null }))).toBe("notReady");
  });
});

describe("backend javoblari", () => {
  it("sync-events — qatorlar, sanoqlar, meta; buyurtma xulosasi", () => {
    const page = normalizeSyncEvents({
      statusCode: 200,
      data: {
        items: [
          {
            id: 12,
            order_id: "58213",
            external_order_id: "LS-99701",
            action: "sold",
            external_status: "completed",
            status: "permanently_failed",
            attempts: 4,
            max_attempts: 4,
            last_error: "HTTP 401: kalit eskirgan",
            order: { id: "58213", order_number: 58213, customer_name: "Rasulov A.", customer_phone: "+998904122210" },
          },
        ],
        counts: { all: 124, delivered: 118, failed: 3, queued: 3 },
        meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
      },
    });
    expect(page.items[0]).toMatchObject({ id: "12", action: "sold", attempts: 4, order: { customer_name: "Rasulov A." } });
    // Eski backend `never_sent` bermaydi — noma'lum (`null`), «0» emas.
    expect(page.counts).toEqual({ all: 124, delivered: 118, failed: 3, queued: 3, never_sent: null });
    expect(page.blocked_reason).toBeNull();
    expect(syncGroupOf(page.items[0].status)).toBe("failed");
    expect(syncGroupOf("completed")).toBe("delivered");
    expect(syncGroupOf("processing")).toBe("queued");
    expect(syncGroupOf("superseded")).toBeNull();
  });

  it("bo'sh / eski javob — xavfsiz sukut", () => {
    expect(normalizeSyncEvents({})).toEqual({
      items: [],
      counts: { all: 0, delivered: 0, failed: 0, queued: 0, never_sent: null },
      blocked_reason: null,
      meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
    });
  });

  it("«Yuborilmagan eski» — `id: null` qatori, `would_send` / `skip_reason`, `counts.never_sent`, `blocked_reason`", () => {
    const page = normalizeSyncEvents({
      statusCode: 200,
      data: {
        items: [
          { id: null, order_id: "58011", external_order_id: "LS-98840", action: "sold", external_status: "completed", status: "never_sent", attempts: 0, max_attempts: 0, would_send: true, skip_reason: null },
          { id: null, order_id: "57990", action: "canceled", status: "never_sent", would_send: false, skip_reason: "action_off" },
          { id: null, order_id: "57980", action: "canceled", status: "never_sent", would_send: false, skip_reason: "boshqa" },
        ],
        counts: { all: 124, delivered: 118, failed: 3, queued: 3, never_sent: 37 },
        blocked_reason: "disabled",
        meta: { page: 1, limit: 20, total: 37, totalPages: 2 },
      },
    });
    expect(page.items.map((row) => [row.id, row.would_send, row.skip_reason])).toEqual([
      ["", true, null],
      ["", false, "action_off"],
      ["", false, null],
    ]);
    // Jadval kaliti — navbat id'si yo'q qatorda buyurtma bo'yicha.
    expect(page.items.map(syncEventKey)).toEqual(["order:58011", "order:57990", "order:57980"]);
    expect(page.counts.never_sent).toBe(37);
    expect(page.blocked_reason).toBe("disabled");
    expect(syncGroupOf("never_sent")).toBeNull();
  });

  it("status-test — nima yuborildi va natija", () => {
    expect(
      readStatusTest({
        data: { ok: false, request: { method: "put", endpoint: "https://a.uz/orders/1/status", body: { status: "pending" } }, error: "HTTP 404: Not Found", response: null },
      }),
    ).toEqual({
      ok: false,
      request: { method: "PUT", endpoint: "https://a.uz/orders/1/status", body: { status: "pending" } },
      error: "HTTP 404: Not Found",
      response: null,
    });
  });

  it("hodisa nomi", () => {
    expect(eventOf("sold")).toBe("sold");
    expect(eventOf("cancelled")).toBe("canceled");
    expect(eventOf("paid")).toBeNull();
  });
});
