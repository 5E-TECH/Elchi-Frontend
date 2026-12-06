import { describe, expect, it } from "vitest";
import {
  LDG_API_URL,
  buildCreatePayload,
  checkStatusRows,
  emptyCarrier2Form,
  rowsFromMapping,
  rowsToMapping,
  switchTemplate,
  templateRows,
  validateCarrier2,
  type Carrier2FormState,
} from "./carrier2Model";

/**
 * 2-XIL YETKAZUVCHI FORMASI — sof mantiq: shablon sukutlari backend `defaultInboundStatusMapping` bilan bir xil,
 * shablon almashsa lug'at ham almashadi, maydonlar shablonga qarab majburiy, payload shablonga mos.
 */

const filled = (patch: Partial<Carrier2FormState> = {}): Carrier2FormState => ({
  ...emptyCarrier2Form("ldg"),
  name: "FCargo (LDG)",
  tenantDomain: "elchi",
  apiKey: "ldg-secret-key",
  senderName: "Elchi Pochta",
  senderPhone: "+998712000000",
  senderRegionSoato: "1726",
  senderDistrictSoato: "1726269",
  courierPhone: "+998971234567",
  tariffHome: "28000",
  tariffCenter: "22000",
  ...patch,
});

describe("carrier2Model — status lug'ati", () => {
  it("LDG sukut lug'ati backend sukutiga teng (CREATED/NEW → yo'lda, 8 → kutilmoqda, RETURNED → bekor jo'natilgan)", () => {
    expect(rowsToMapping(templateRows("ldg"))).toEqual({
      CREATED: { status: "on the road" },
      NEW: { status: "on the road" },
      RECEIVED: { status: "waiting", action: "receive" },
      IN_TRANSIT: { status: "waiting", action: "receive" },
      "8": { status: "waiting", action: "receive" },
      OUT_FOR_DELIVERY: { status: "waiting", action: "receive" },
      DELIVERED: { status: "sold", action: "sell" },
      RETURNED: { status: "cancelled (sent)", action: "return_to_sender" },
      CANCELLED: { status: "cancelled", action: "cancel" },
    });
  });

  it("Elchi standarti sukut lug'ati — hujjatdagi 6 qiymat", () => {
    expect(Object.keys(rowsToMapping(templateRows("elchi_standard")))).toEqual([
      "accepted",
      "in_transit",
      "out_for_delivery",
      "delivered",
      "returned",
      "cancelled",
    ]);
  });

  it("shablon almashsa lug'at yangi shablon sukutiga qaytadi, qolgan maydonlar saqlanadi", () => {
    const next = switchTemplate(filled(), "elchi_standard");
    expect(next.template).toBe("elchi_standard");
    expect(next.name).toBe("FCargo (LDG)");
    expect(next.apiKey).toBe("ldg-secret-key");
    expect(next.statusRows.map((row) => row.codes)).toEqual([
      "accepted",
      "in_transit",
      "out_for_delivery",
      "delivered",
      "returned",
      "cancelled",
    ]);
  });

  it("saqlangan lug'at → qatorlar: shablon izohi saqlanadi, noma'lum qiymat alohida qator, qayta yig'ilganda o'zgarmaydi", () => {
    const mapping = {
      DELIVERED: { status: "sold", action: "sell" },
      delivered_ok: { status: "sold", action: "sell" },
      LOST: { status: "paid" },
      CREATED: { status: "on the road" },
    };
    const rows = rowsFromMapping(mapping, "ldg");
    expect(rows.find((row) => row.codes === "CREATED")?.meaning).toBe("ldgCreated");
    expect(rows.find((row) => row.codes === "LOST")).toMatchObject({ target: null, raw: { status: "paid" } });
    expect(rowsToMapping(rows)).toEqual(mapping);
  });

  it("takroriy qiymat (registrsiz) va bo'sh qator — xato", () => {
    const rows = templateRows("ldg");
    rows[1] = { ...rows[1], codes: "received, delivered" };
    rows.push({ id: "x", codes: "", meaning: null, target: "sold" });
    const check = checkStatusRows(rows);
    expect(check.valid).toBe(false);
    expect(check.duplicates).toEqual(["DELIVERED"]);
    expect(check.errors.x).toBe("codes");
  });
});

describe("carrier2Model — forma", () => {
  it("LDG: tenant va SOATO majburiy, API manzili so'ralmaydi", () => {
    expect(validateCarrier2(filled())).toEqual({});
    const errors = validateCarrier2(filled({ tenantDomain: "", senderRegionSoato: "", senderDistrictSoato: "" }));
    expect(errors).toMatchObject({ tenantDomain: "required", senderRegion: "required", senderDistrict: "required" });
    expect(errors.apiUrl).toBeUndefined();
  });

  it("Elchi standarti: kompaniya API manzili majburiy, tenant va SOATO shart emas", () => {
    const state = switchTemplate(filled({ tenantDomain: "", senderRegionSoato: "", senderDistrictSoato: "" }), "elchi_standard");
    expect(validateCarrier2(state)).toEqual({ apiUrl: "required" });
    expect(validateCarrier2({ ...state, apiUrl: "ftp://x" })).toEqual({ apiUrl: "url" });
    expect(validateCarrier2({ ...state, apiUrl: "https://api.kompaniya.uz" })).toEqual({});
  });

  it("LDG sinov rejimi sinov serveri manzilisiz o'tmaydi", () => {
    expect(validateCarrier2(filled({ sandbox: true }))).toEqual({ sandboxUrl: "required" });
  });

  it("LDG payload: manzil yuborilmaydi (backend shablondan), tenant, jo'natuvchi, yangi kuryer va lug'at bilan", () => {
    const payload = buildCreatePayload(filled());
    expect(payload).not.toHaveProperty("base_url");
    expect(payload).toMatchObject({
      name: "FCargo (LDG)",
      role: "carrier",
      category: "cargo",
      api_key: "ldg-secret-key",
      dispatch_config: {
        template: "ldg",
        tenant_domain: "elchi",
        sandbox: false,
        sender: { name: "Elchi Pochta", phone: "+998712000000", region_soato: "1726", district_soato: "1726269" },
        package_defaults: { weight_kg: 1, length_cm: 30, width_cm: 20, height_cm: 10, seats: 1 },
        payer_type: "sender",
        auto_dispatch: true,
      },
      courier: { phone: "+998971234567", tariff_home: 28000, tariff_center: 22000 },
    });
    expect(payload).not.toHaveProperty("courier_user_id");
    expect(payload.inbound_status_mapping?.DELIVERED).toEqual({ status: "sold", action: "sell" });
    expect(LDG_API_URL).toBe("https://api.fcargo.uz/api/client/v1");
  });

  it("Elchi standarti + mavjud HQ kuryeri: base_url bor, tenant yo'q, courier o'rniga courier_user_id", () => {
    const payload = buildCreatePayload({
      ...switchTemplate(filled(), "elchi_standard"),
      apiUrl: "https://api.kompaniya.uz",
      courierMode: "existing",
      courierId: "604",
    });
    expect(payload.base_url).toBe("https://api.kompaniya.uz");
    expect(payload.dispatch_config).not.toHaveProperty("tenant_domain");
    expect(payload.courier_user_id).toBe("604");
    expect(payload).not.toHaveProperty("courier");
  });
});
