import { describe, expect, it } from "vitest";
import { readCarrierActivity, type CarrierAccount } from "../../entities/integrations/carriers";
import type { ConnectionMetrics } from "../../entities/integrations/metrics";
import { readPartnerBalance, readPartnerDetail } from "../../entities/partners";
import { parseScope, partnerTabOf, scopeOfConnection, scopePath } from "./connectionMeta";
import { dictDirty, dictErrors, dictPayload, rowsFromMap, newRowId } from "./carrier/carrierDictModel";
import { carrierRows, filterCarrierRows, pullCounts } from "./carrier/carrierRows";
import { requestsParams, statusTone } from "./carrier/CarrierRequests";
import { hubAttention, hubStats, otherConnections } from "./hub/hubModel";
import {
  buildLinkPayload,
  partnerDictErrors,
  partnerDictPayload,
  partnerDictValues,
  sentValue,
} from "./partners/partnerModel";
import type { Connection } from "./useConnections";

/**
 * INTEGRATSIYALAR QAYTA DIZAYNI (2–3-bosqich) — sof qoidalar: tablar va eski `?scope=`, «Umumiy» dagi muammolar,
 * yetkazuvchilar ro'yxati, carrier va hamkor status lug'ati, so'rovlar filtri, marketga bog'lash tanasi.
 */

const partner = (id: string, extra: Record<string, unknown> = {}): Connection => ({
  uid: `partner:${id}`,
  kind: "partner",
  id,
  name: `Hamkor ${id}`,
  role: "source",
  category: "marketplace",
  is_active: true,
  subtitle: "",
  raw: { id, name: `Hamkor ${id}`, webhook_url: "https://x.uz/hook", is_active: true, createdAt: "", ...extra } as never,
});

const integration = (id: string, role: Connection["role"], category: Connection["category"]): Connection => ({
  uid: `integration:${id}`,
  kind: "integration",
  id,
  name: `Ulanish ${id}`,
  role,
  category,
  is_active: true,
  subtitle: "",
  raw: { id, name: `Ulanish ${id}` } as never,
});

const metrics = (uid: string, failed: number, events = 10): ConnectionMetrics => ({
  uid,
  kind: uid.startsWith("partner") ? "partner" : "integration",
  id: uid.split(":")[1],
  events,
  delivered: events - failed,
  failed,
  queued: 0,
  success_rate: null,
  avg_ms: null,
  last_event_at: null,
});

const account = (id: string, extra: Partial<CarrierAccount> = {}): CarrierAccount => ({
  id,
  name: `Kompaniya ${id}`,
  courier_user_id: `5${id}`,
  ip_allowlist: null,
  is_active: true,
  rollback_enabled: false,
  createdAt: "",
  updatedAt: "",
  ...extra,
});

const activity = (qr: number, status: number, alert: boolean) =>
  readCarrierActivity({
    statusCode: 200,
    data: {
      kinds: {
        qr: { count_24h: qr, count_7d: qr, errors_24h: 0, errors_7d: 0, last_request_at: null },
        scan: { count_24h: 1, count_7d: 1, errors_24h: 0, errors_7d: 0, last_request_at: null },
        status: { count_24h: status, count_7d: status, errors_24h: 0, errors_7d: 0, last_request_at: null },
      },
      total: { count_24h: qr + status + 1, count_7d: 0, errors_24h: 2, errors_7d: 4, last_request_at: null },
      no_result_alert: alert,
      no_result_alert_sent_on: alert ? "2026-12-03" : null,
    },
  });

describe("tablar va eski `?scope=`", () => {
  it("⭐ yangi tablar o'zgarmaydi, eski «Hamkorlar» → «Biz yetkazamiz», «Tashqi tizimlar» → «Umumiy»", () => {
    for (const scope of ["site", "carrier", "delivery", "marketplace", "crm"] as const) {
      expect(parseScope(scope)).toEqual({ scope, legacy: false });
    }
    expect(parseScope(null)).toEqual({ scope: "hub", legacy: false });
    expect(parseScope("partner")).toEqual({ scope: "delivery", legacy: true });
    expect(parseScope("external")).toEqual({ scope: "hub", legacy: true });
    // `hub` va noma'lum qiymat — toza manzilga (`?scope=` siz).
    expect(parseScope("hub")).toEqual({ scope: "hub", legacy: true });
    expect(parseScope("yoq")).toEqual({ scope: "hub", legacy: true });
    expect(scopePath("hub")).toBe("/integrations/connections");
    expect(scopePath("delivery")).toBe("/integrations/connections?scope=delivery");
  });

  it("⭐ ulanish qaysi tabda: hamkor — turiga qarab, integratsiya — toifa / rol bo'yicha, qolgani — «Umumiy»", () => {
    expect(scopeOfConnection(partner("1"))).toBe("delivery");
    expect(scopeOfConnection(partner("2", { kind: "marketplace" }))).toBe("marketplace");
    expect(scopeOfConnection(integration("1", "source", "site"))).toBe("site");
    expect(scopeOfConnection(integration("2", "source", "crm"))).toBe("crm");
    expect(scopeOfConnection(integration("3", "carrier", "cargo"))).toBe("carrier");
    expect(scopeOfConnection(integration("4", "payment", "payment"))).toBe("hub");
    expect(scopeOfConnection(integration("5", "mirror", "spreadsheet"))).toBe("hub");
    expect(scopeOfConnection(integration("6", "source", "marketplace"))).toBe("hub");
  });

  it("hamkor sahifasi tabi: eski panel tablari yangisiga, sukut — turiga qarab", () => {
    expect(partnerTabOf(null, false)).toBe("shipments");
    expect(partnerTabOf(null, true)).toBe("markets");
    expect(partnerTabOf("settings", false)).toBe("security");
    expect(partnerTabOf("control", true)).toBe("security");
    expect(partnerTabOf("settlement", false)).toBe("balance");
    expect(partnerTabOf("overview", false)).toBe("shipments");
    expect(partnerTabOf("dictionary", false)).toBe("dictionary");
    expect(partnerTabOf("yoq", false)).toBe("shipments");
  });
});

describe("⭐ «Umumiy» — Diqqat talab qiladi", () => {
  const connections = [
    integration("7", "source", "site"),
    integration("8", "source", "site"),
    integration("9", "carrier", "cargo"),
    partner("1", { webhooks: { pending: 0, failed: 2, completed: 10, last_delivered_at: null } }),
    partner("2", { kind: "marketplace", webhooks: { pending: 0, failed: 0, completed: 3, last_delivered_at: null } }),
    integration("10", "payment", "payment"),
  ];
  const input = {
    connections,
    metrics: new Map([
      ["integration:7", metrics("integration:7", 3)],
      ["integration:8", metrics("integration:8", 0)],
    ]),
    carriers: [account("1"), account("2"), account("3", { is_active: false })],
    activity: new Map([
      ["1", activity(162, 0, true)],
      ["2", activity(40, 12, false)],
      // To'xtatilgan akkaunt — ogohlantirish bo'lsa ham ro'yxatga chiqmaydi.
      ["3", activity(5, 0, true)],
    ]),
  };

  it("sayt (24 soatda yetmagan), carrier (`no_result_alert`, faol), hamkor (yetmagan webhook) — shu tartibda", () => {
    const items = hubAttention(input);
    expect(items).toEqual([
      { kind: "site", key: "integration:7", id: "7", name: "Ulanish 7", failed: 3 },
      { kind: "carrier", key: "carrier:1", id: "1", name: "Kompaniya 1", scans: 163 },
      { kind: "partner", key: "partner:1", uid: "partner:1", name: "Hamkor 1", failed: 2, scope: "delivery" },
    ]);
  });

  it("tur kartalari: soni va muammolisi; yetkazuvchi — akkauntlar + yetkazuvchi integratsiyalari", () => {
    const stats = hubStats(input, hubAttention(input));
    expect(stats.site).toEqual({ total: 2, problems: 1 });
    expect(stats.carrier).toEqual({ total: 4, problems: 1 });
    expect(stats.delivery).toEqual({ total: 1, problems: 1 });
    expect(stats.marketplace).toEqual({ total: 1, problems: 0 });
    expect(stats.crm).toEqual({ total: 0, problems: 0 });
  });

  it("«Boshqa ulanishlar» — hech bir tabga kirmaydiganlar (to'lov)", () => {
    expect(otherConnections(connections).map((c) => c.uid)).toEqual(["integration:10"]);
  });

  it("hech narsa yo'q — bo'sh ro'yxat", () => {
    expect(hubAttention({ connections: [], metrics: new Map(), carriers: [], activity: new Map() })).toEqual([]);
  });
});

describe("«Tashqi yetkazuvchilar» ro'yxati", () => {
  it("⭐ 1-xil (akkaunt) va 2-xil (yetkazuvchi integratsiyasi) bitta ro'yxatda; filtr turi bo'yicha", () => {
    const rows = carrierRows(
      [account("1")],
      new Map([["1", activity(162, 0, true)]]),
      [integration("9", "carrier", "cargo")],
      new Map([["integration:9", metrics("integration:9", 2, 48)]]),
    );
    expect(rows.map((row) => [row.type, row.key])).toEqual([
      ["pull", "carrier:1"],
      ["push", "integration:9"],
    ]);
    expect(filterCarrierRows(rows, "all")).toHaveLength(2);
    expect(filterCarrierRows(rows, "pull").map((row) => row.key)).toEqual(["carrier:1"]);
    expect(filterCarrierRows(rows, "push").map((row) => row.key)).toEqual(["integration:9"]);
    const pull = rows[0];
    expect(pull.type === "pull" && pull.activity ? pullCounts(pull.activity) : null).toEqual({
      scans: 163,
      results: 0,
      errors: 2,
    });
  });

  it("faollik javobi: yo'q tur — 0 bilan; `no_result_alert` faqat `true` bo'lsa", () => {
    const data = readCarrierActivity({ data: { kinds: {}, total: {}, no_result_alert: "true" } });
    expect(data.kinds.returns).toEqual({ count_24h: 0, count_7d: 0, errors_24h: 0, errors_7d: 0, last_request_at: null });
    expect(data.no_result_alert).toBe(false);
  });
});

describe("⭐ carrier status lug'ati", () => {
  const DEFAULTS = { "12": "sold", "7": "cancelled", "1": "ack", completed: "sold", returned: "rollback" } as const;

  it("standart lug'at jadvalga; o'zgarmasa saqlash — `null` (standartga ergashadi)", () => {
    const rows = rowsFromMap(DEFAULTS);
    expect(rows.map((row) => [row.key, row.action])).toEqual(Object.entries(DEFAULTS));
    expect(dictDirty(rows, DEFAULTS)).toBe(false);
    expect(dictPayload(rows, DEFAULTS)).toBeNull();
  });

  it("qator qo'shish va olib tashlash — butun lug'at, kalit kichik harfga va trim", () => {
    const rows = rowsFromMap(DEFAULTS).filter((row) => row.key !== "returned");
    rows.push({ id: newRowId(), key: "  DELIVERED ", action: "sold" });
    expect(dictDirty(rows, DEFAULTS)).toBe(true);
    expect(dictErrors(rows).size).toBe(0);
    expect(dictPayload(rows, DEFAULTS)).toEqual({ "12": "sold", "7": "cancelled", "1": "ack", completed: "sold", delivered: "sold" });
  });

  it("xatolar: bo'sh, juda uzun, takror (katta-kichik harf farqsiz), amal tanlanmagan", () => {
    const rows = [
      { id: "a", key: "", action: "sold" as const },
      { id: "b", key: "x".repeat(33), action: "sold" as const },
      { id: "c", key: "Completed", action: "sold" as const },
      { id: "d", key: "completed ", action: "cancelled" as const },
      { id: "e", key: "4", action: "" as const },
    ];
    expect(Object.fromEntries(dictErrors(rows))).toEqual({ a: "empty", b: "tooLong", d: "duplicate", e: "noAction" });
  });

  it("hammasi o'chirilsa — `null` (bo'sh lug'at hamma natijani rad etardi; backend ham standartga qaytaradi)", () => {
    expect(dictPayload([], DEFAULTS)).toBeNull();
  });
});

describe("so'rovlar jurnali filtri", () => {
  it("⭐ Hammasi · Xatolar (`only_errors`) · Natija (`kind=status`), 50 tadan", () => {
    expect(requestsParams("all", 1)).toEqual({ page: 1, limit: 50 });
    expect(requestsParams("errors", 2)).toEqual({ page: 2, limit: 50, only_errors: true });
    expect(requestsParams("status", 1)).toEqual({ page: 1, limit: 50, kind: "status" });
  });

  it("javob kodi toni", () => {
    expect(statusTone(200)).toBe("success");
    expect(statusTone(400)).toBe("danger");
    expect(statusTone(499)).toBe("warning");
    expect(statusTone(503)).toBe("danger");
  });
});

describe("⭐ hamkor status lug'ati", () => {
  const catalog = readPartnerDetail({
    statusCode: 200,
    data: {
      id: "3",
      name: "Elchi Marketplace",
      kind: "marketplace",
      status_map: { sold: "5" },
      status_map_catalog: [
        { code: "sold", key: "sold", meaning_uz: "Mijoz oldi" },
        { code: "cancelled", key: "cancelled", meaning_uz: "Bekor" },
        { code: "on the road", key: "on_the_road", meaning_uz: "Yo'lda" },
      ],
    },
  });

  it("katalog qatorlari; saqlangan qiymat joyida, qolgani bo'sh; «Yuboriladi» — bo'sh bo'lsa bizning kod", () => {
    expect(catalog.kind).toBe("marketplace");
    const values = partnerDictValues(catalog.status_map_catalog, catalog.status_map);
    expect(values).toEqual({ sold: "5", cancelled: "", "on the road": "" });
    expect(sentValue("sold", "5")).toBe("5");
    expect(sentValue("on the road", "  ")).toBe("on the road");
  });

  it("takroriy qiymat — ikkala qatorda xato; juda uzun — xato", () => {
    const errors = partnerDictErrors({ sold: "5", cancelled: " 5 ", "on the road": "y".repeat(65) });
    expect(Object.fromEntries(errors)).toEqual({ sold: "duplicate", cancelled: "duplicate", "on the road": "tooLong" });
  });

  it("saqlash: faqat to'ldirilgan qatorlar (trim); hammasi bo'sh — `null`", () => {
    expect(partnerDictPayload({ sold: " 5 ", cancelled: "", "on the road": "2" })).toEqual({ sold: "5", "on the road": "2" });
    expect(partnerDictPayload({ sold: " ", cancelled: "" })).toBeNull();
  });
});

describe("hamkor balansi va marketga bog'lash", () => {
  it("⭐ balans — fail-soft: `finance_available: false` da summalar `null`, marketlar baribir bor", () => {
    const data = readPartnerBalance({
      statusCode: 200,
      data: {
        partner_id: "3",
        finance_available: false,
        totals: { markets: 2, we_owe: null, they_owe: null, net: null, last_payment_at: null },
        markets: [
          { ref_id: "1", external_seller_id: "s1", seller_name: "Moda", elchi_market_id: "500", market_name: "Moda (EM)", balance: null },
          { ref_id: "2", external_seller_id: "s2", seller_name: null, elchi_market_id: "501", market_name: null, balance: null },
        ],
      },
    });
    expect(data.finance_available).toBe(false);
    expect(data.totals).toEqual({ markets: 2, we_owe: null, they_owe: null, net: null, last_payment_at: null });
    expect(data.markets.map((m) => [m.ref_id, m.balance])).toEqual([
      ["1", null],
      ["2", null],
    ]);
  });

  it("⭐ bog'lash tanasi: `link` — faqat market id; `create` — nom, telefon, berilgan tariflar", () => {
    const base = { sellerId: " seller_1240 ", marketId: "500", name: " Uy jihozlari ", phone: "+998903001212", tariffHome: "", tariffCenter: "" };
    expect(buildLinkPayload({ ...base, mode: "link" })).toEqual({
      mode: "link",
      external_seller_id: "seller_1240",
      elchi_market_id: "500",
    });
    expect(buildLinkPayload({ ...base, mode: "create" })).toEqual({
      mode: "create",
      external_seller_id: "seller_1240",
      name: "Uy jihozlari",
      phone: "+998903001212",
    });
    expect(buildLinkPayload({ ...base, mode: "create", tariffHome: "25000", tariffCenter: "0" })).toEqual({
      mode: "create",
      external_seller_id: "seller_1240",
      name: "Uy jihozlari",
      phone: "+998903001212",
      tariff_home: 25000,
      tariff_center: 0,
    });
  });
});
