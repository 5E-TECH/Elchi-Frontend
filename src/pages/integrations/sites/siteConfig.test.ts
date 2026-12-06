import { describe, expect, it } from "vitest";
import type { Integration } from "../../../entities/integrations";
import { ORDER_FILTER_KEYS } from "../../orders/list/orderFilterModel";
import {
  DEFAULT_STATUS_VALUES,
  SITE_FIELDS,
  SITE_PRESETS,
  buildSiteCreatePayload,
  buildSiteUpdatePayload,
  buildStatusRequest,
  detectPreset,
  emptySiteForm,
  formFromIntegration,
  isSyncEnabled,
  previewEventOf,
  qrPreviewText,
  slugify,
  statusPreviewText,
  statusValueOf,
  validateSiteForm,
  type SiteFormState,
} from "./siteConfig";
import { ORDERS_MARKET_PARAM, marketOrdersPath, sitePath } from "./siteLinks";

/**
 * SAYT SOZLAMASI — payload, standartlar va namuna. Backend kontrakti (Elchi-Backend #834) shu testlar bilan qulflanadi:
 * forma nima ko'rsatsa, saytga aynan shu ketishi kerak.
 */

const filled = (patch: Partial<SiteFormState> = {}): SiteFormState => ({
  ...emptySiteForm(),
  name: "Adosh",
  slug: "adosh",
  market_id: "12",
  base_url: "https://adosh.uz/api",
  ...patch,
});

const integration = (patch: Partial<Integration> = {}): Integration =>
  ({
    id: "7",
    name: "Lidershop",
    slug: "lidershop",
    status: "active",
    api_url: "https://api.lidershop.uz",
    base_url: "https://api.lidershop.uz",
    auth_type: "login",
    auth_url: "https://api.lidershop.uz/auth/token",
    username: "elchi",
    credentials: { auth_type: "login", username: "elchi", password: "***" },
    is_active: true,
    market_id: "3949",
    role: "source",
    category: "site",
    total_synced_orders: 0,
    last_sync_at: null,
    createdAt: "2026-11-24T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
    ...patch,
  }) as Integration;

describe("standart forma (Beepost hujjati)", () => {
  it("⭐ yangi sayt — Courier API shakli sukut: POST /orderstatus/update, ID tanada", () => {
    const form = emptySiteForm();
    expect(form.update_endpoint).toBe("/orderstatus/update");
    expect(form.update_method).toBe("POST");
    expect(form.include_order_id_in_body).toBe(true);
    expect(form.order_id_field).toBe("order_id");
    expect(form.status_field).toBe("status");
    expect(form.qr_endpoint).toBe("/qrorder/find");
    expect(form.sync_enabled).toBe(true);
    expect(detectPreset(form)).toBe("courier");
  });

  it("⭐ status qiymatlari: sold→completed, canceled→cancelled, rollback→returned, waiting→pending", () => {
    expect(emptySiteForm().status_values).toEqual({
      sold: "completed",
      canceled: "cancelled",
      rollback: "returned",
      waiting: "pending",
    });
    expect(emptySiteForm().send).toEqual({ sold: true, canceled: true, rollback: true, waiting: true });
  });

  it("⭐ maydon nomlari — Beepost nomlari, 13 ta kalit; majburiylari id, telefon, tuman, summa", () => {
    const form = emptySiteForm();
    expect(form.field_mapping).toEqual({
      id_field: "id",
      qr_code_field: "qrCode",
      customer_name_field: "full_name",
      phone_field: "phone",
      extra_phone_field: "additional_phone",
      region_code_field: "region",
      district_code_field: "district",
      address_field: "address",
      comment_field: "comment",
      total_price_field: "total_price",
      delivery_price_field: "delivery_price",
      total_count_field: "total_count",
      items_field: "items",
    });
    expect(SITE_FIELDS.filter((f) => f.required).map((f) => f.key)).toEqual([
      "id_field",
      "phone_field",
      "district_code_field",
      "total_price_field",
    ]);
  });
});

describe("shakllar (presetlar)", () => {
  it("«Yo'lda ID»: PUT /orders/{id}/status, tanada faqat status", () => {
    const form = { ...filled(), ...SITE_PRESETS.path };
    expect(detectPreset(form)).toBe("path");
    expect(buildStatusRequest(form, "sold", "104233")).toEqual({
      method: "PUT",
      url: "https://adosh.uz/api/orders/104233/status",
      body: { status: "completed" },
      auth: true,
    });
  });

  it("maydon o'zgarsa — «Boshqa» (custom), qiymatlar saqlanadi", () => {
    expect(detectPreset({ ...filled(), update_method: "PATCH" })).toBe("custom");
    expect(detectPreset({ ...filled(), update_endpoint: "/api/status" })).toBe("custom");
    // Oxiridagi «/» shaklni o'zgartirmaydi.
    expect(detectPreset({ ...filled(), update_endpoint: "/orderstatus/update/" })).toBe("courier");
  });
});

describe("⭐ yaratish payload (POST /integrations)", () => {
  it("rol, toifa, manzil, xarita, status sozlamasi — backend kontrakti", () => {
    const payload = buildSiteCreatePayload(filled({ api_key: "  secret-key  " }));
    expect(payload).toEqual({
      name: "Adosh",
      slug: "adosh",
      type: "api",
      status: "active",
      credentials: {},
      role: "source",
      category: "site",
      market_id: "12",
      base_url: "https://adosh.uz/api",
      api_url: "https://adosh.uz/api",
      auth_type: "api_key",
      api_key: "secret-key",
      is_active: true,
      field_mapping: emptySiteForm().field_mapping,
      status_mapping: DEFAULT_STATUS_VALUES,
      status_sync_config: {
        enabled: true,
        skip_actions: [],
        external_search: { endpoint: "/qrorder/find" },
        external_update: {
          endpoint: "/orderstatus/update",
          method: "POST",
          status_field: "status",
          order_id_field: "order_id",
          include_order_id_in_body: true,
          use_auth: true,
        },
      },
    });
  });

  it("⭐ «Yuborilsin» o'chiq statuslar → skip_actions; qiymati saqlanadi", () => {
    const payload = buildSiteCreatePayload(
      filled({ send: { sold: true, canceled: true, rollback: false, waiting: false }, status_values: { ...DEFAULT_STATUS_VALUES, waiting: "12" } }),
    );
    expect((payload.status_sync_config as { skip_actions: string[] }).skip_actions).toEqual(["rollback", "waiting"]);
    expect((payload.status_mapping as Record<string, string>).waiting).toBe("12");
  });

  it("nofaol sayt — status «inactive» (backend is_active ni shundan oladi)", () => {
    const payload = buildSiteCreatePayload(filled({ is_active: false }));
    expect(payload.status).toBe("inactive");
    expect(payload.is_active).toBe(false);
  });

  it("login usuli — auth_url, login, parol; api_key yuborilmaydi", () => {
    const payload = buildSiteCreatePayload(
      filled({ auth_type: "login", api_key: "stale", auth_url: "https://adosh.uz/auth/token", username: "elchi", password: "p@ss" }),
    );
    expect(payload).toMatchObject({ auth_type: "login", auth_url: "https://adosh.uz/auth/token", username: "elchi", password: "p@ss" });
    expect(payload).not.toHaveProperty("api_key");
  });

  it("bo'sh maydon nomi va bo'sh status qiymati — standartga qaytadi", () => {
    const form = filled();
    const payload = buildSiteCreatePayload({
      ...form,
      field_mapping: { ...form.field_mapping, phone_field: "  " },
      status_values: { ...form.status_values, sold: " " },
    });
    expect((payload.field_mapping as Record<string, string>).phone_field).toBe("phone");
    expect((payload.status_mapping as Record<string, string>).sold).toBe("completed");
  });

  it("status yuborish o'chiq — enabled: false, yo'l saqlanib qoladi", () => {
    const payload = buildSiteCreatePayload(filled({ sync_enabled: false }));
    expect(payload.status_sync_config).toMatchObject({ enabled: false, external_update: { endpoint: "/orderstatus/update" } });
  });
});

describe("⭐ tahrir payload (PATCH /integrations/:id)", () => {
  it("slug yuborilmaydi; sirlar bo'sh bo'lsa yuborilmaydi (saqlangani o'zgarmaydi)", () => {
    const site = integration();
    const payload = buildSiteUpdatePayload(formFromIntegration(site), site);
    expect(payload).not.toHaveProperty("slug");
    expect(payload).not.toHaveProperty("password");
    expect(payload).not.toHaveProperty("api_key");
    expect(payload).not.toHaveProperty("role");
    expect(payload).not.toHaveProperty("category");
    expect(payload).toMatchObject({
      name: "Lidershop",
      base_url: "https://api.lidershop.uz",
      api_url: "https://api.lidershop.uz",
      auth_type: "login",
      auth_url: "https://api.lidershop.uz/auth/token",
      username: "elchi",
    });
  });

  it("yangi parol yozilsa — yuboriladi", () => {
    const site = integration();
    const payload = buildSiteUpdatePayload({ ...formFromIntegration(site), password: "yangi" }, site);
    expect(payload.password).toBe("yangi");
  });

  it("status_mapping — eski kalitlar saqlanadi, hodisa kalitlari ustiga yoziladi", () => {
    const site = integration({ status_mapping: { cancelled: "CANCEL", paid: "PAID", sold: "DONE" } });
    const form = formFromIntegration(site);
    // Eski xarita o'qildi: sotildi — DONE, bekor — CANCEL (Elchi holati kodi bo'yicha).
    expect(form.status_values.sold).toBe("DONE");
    expect(form.status_values.canceled).toBe("CANCEL");
    const payload = buildSiteUpdatePayload({ ...form, status_values: { ...form.status_values, canceled: "9" } }, site);
    expect(payload.status_mapping).toEqual({
      cancelled: "CANCEL",
      paid: "PAID",
      sold: "DONE",
      canceled: "9",
      rollback: "returned",
      waiting: "pending",
    });
  });

  it("status_sync_config — enabled, skip_actions, external_search va external_update birga (backend qismlab birlashtiradi)", () => {
    const site = integration({
      status_sync_config: {
        enabled: true,
        skip_actions: ["waiting"],
        external_search: { endpoint: "/find" },
        external_update: { endpoint: "/orders/{id}/status", method: "put", include_order_id_in_body: false },
        auth: { token_path: "data.token" },
      },
    });
    const form = formFromIntegration(site);
    expect(form.send.waiting).toBe(false);
    expect(form.qr_endpoint).toBe("/find");
    expect(detectPreset(form)).toBe("path");
    const payload = buildSiteUpdatePayload(form, site);
    expect(payload.status_sync_config).toEqual({
      enabled: true,
      skip_actions: ["waiting"],
      external_search: { endpoint: "/find" },
      external_update: {
        endpoint: "/orders/{id}/status",
        method: "PUT",
        status_field: "status",
        order_id_field: "order_id",
        include_order_id_in_body: false,
        use_auth: true,
      },
    });
    // `auth` yuborilmaydi — backend uni saqlab qoladi.
    expect(payload.status_sync_config).not.toHaveProperty("auth");
  });

  it("eski yozuv: include_order_id_in_body berilmagan — backend sukuti (true) ko'rsatiladi", () => {
    const form = formFromIntegration(integration({ status_sync_config: { external_update: { endpoint: "/orderstatus/update", method: "POST" } } }));
    expect(form.include_order_id_in_body).toBe(true);
    expect(detectPreset(form)).toBe("courier");
  });
});

describe("status yuborish yoqilganmi", () => {
  it("enabled: false — o'chiq; berilmagan — yo'l bo'lsa yoqilgan", () => {
    expect(isSyncEnabled({ status_sync_config: { enabled: false, external_update: { endpoint: "/x" } } })).toBe(false);
    expect(isSyncEnabled({ status_sync_config: { external_update: { endpoint: "/x" } } })).toBe(true);
    expect(isSyncEnabled({ status_sync_config: { enabled: true } })).toBe(false);
    expect(isSyncEnabled({ status_sync_config: null })).toBe(false);
  });

  it("qaytarish eski xaritadagi `waiting` qiymatini olmaydi (backend tuzatishi)", () => {
    expect(statusValueOf({ waiting: "WAIT" }, "rollback")).toBe("returned");
    expect(statusValueOf({ waiting: "WAIT" }, "waiting")).toBe("WAIT");
    expect(statusValueOf({ rollback: "R" }, "rollback")).toBe("R");
  });
});

describe("⭐ «Saytga shunday ketadi» namunasi", () => {
  it("Courier API — ID va status tanada, raqamli qiymat son bo'lib ketadi", () => {
    expect(statusPreviewText(filled({ status_values: { ...DEFAULT_STATUS_VALUES, sold: "12" } }), "sold")).toBe(
      [
        "POST https://adosh.uz/api/orderstatus/update",
        "Authorization: Bearer ••••••",
        "Content-Type: application/json",
        "",
        '{ "order_id": 12345, "status": 12 }',
      ].join("\n"),
    );
  });

  it("maydon nomlari, usul va «Authorization» o'zgarsa — namuna ham o'zgaradi", () => {
    const text = statusPreviewText(
      filled({ ...SITE_PRESETS.path, update_method: "PATCH", status_field: "state", use_auth: false }),
      "canceled",
      "ab12",
    );
    expect(text).toBe(
      ["PATCH https://adosh.uz/api/orders/ab12/status", "Content-Type: application/json", "", '{ "state": "cancelled" }'].join("\n"),
    );
    const withId = statusPreviewText(filled({ include_order_id_in_body: true, order_id_field: "id" }), "waiting");
    expect(withId).toContain('{ "id": 12345, "status": "pending" }');
  });

  it("to'liq manzil o'zgarmaydi; {{id}} ham almashtiriladi", () => {
    const request = buildStatusRequest(filled({ update_endpoint: "https://adosh.uz/v2/{{id}}/st" }), "sold", "5");
    expect(request.url).toBe("https://adosh.uz/v2/5/st");
  });

  it("namuna hodisasi — birinchi yuboriladigan", () => {
    expect(previewEventOf({ sold: false, canceled: true, rollback: true, waiting: true })).toBe("canceled");
    expect(previewEventOf({ sold: false, canceled: false, rollback: false, waiting: false })).toBe("sold");
  });

  it("QR so'rovi namunasi", () => {
    expect(qrPreviewText(filled())).toBe('POST https://adosh.uz/api/qrorder/find\n{ "qr_code": "1737123456789123" }');
  });
});

describe("⭐ tekshiruv (o'zbekcha xato kalitlari)", () => {
  it("bo'sh forma — majburiy maydonlar", () => {
    expect(validateSiteForm(emptySiteForm(), "create")).toEqual({
      name: "required",
      slug: "required",
      market_id: "required",
      base_url: "required",
    });
  });

  it("to'ldirilgan forma — xato yo'q", () => {
    expect(validateSiteForm(filled(), "create")).toEqual({});
  });

  it("slug, manzil va login maydonlari", () => {
    expect(validateSiteForm(filled({ slug: "Adosh Shop" }), "create").slug).toBe("slugPattern");
    expect(validateSiteForm(filled({ base_url: "adosh.uz" }), "create").base_url).toBe("url");
    expect(validateSiteForm(filled({ auth_type: "login" }), "create")).toEqual({
      auth_url: "required",
      username: "required",
      password: "required",
    });
    // Tahrirda parol saqlangan bo'lishi mumkin — majburiy emas; slug tekshirilmaydi.
    expect(validateSiteForm(filled({ auth_type: "login", auth_url: "https://a.uz/t", username: "u", slug: "" }), "edit")).toEqual({});
  });

  it("⭐ QR va status yo'li boshqa hostda bo'lmaydi (kalit begona serverga ketmasin)", () => {
    expect(validateSiteForm(filled({ qr_endpoint: "https://evil.uz/qrorder/find" }), "create").qr_endpoint).toBe("sameHost");
    expect(validateSiteForm(filled({ qr_endpoint: "https://adosh.uz/x/qrorder/find" }), "create").qr_endpoint).toBeUndefined();
    expect(validateSiteForm(filled({ update_endpoint: "https://evil.uz/status" }), "create").update_endpoint).toBe("sameHost");
  });

  it("⭐ buyurtma ID na yo'lda, na tanada — xato", () => {
    expect(
      validateSiteForm(filled({ include_order_id_in_body: false, update_endpoint: "/orderstatus/update" }), "create").update_endpoint,
    ).toBe("idNowhere");
    expect(validateSiteForm(filled({ ...SITE_PRESETS.path }), "create")).toEqual({});
  });

  it("«Yuborilsin» yoqilgan status qiymati bo'sh bo'lmaydi; o'chiq bo'lsa bo'sh mumkin", () => {
    const values = { ...DEFAULT_STATUS_VALUES, waiting: "" };
    expect(validateSiteForm(filled({ status_values: values }), "create").status_waiting).toBe("valueRequired");
    expect(
      validateSiteForm(filled({ status_values: values, send: { sold: true, canceled: true, rollback: true, waiting: false } }), "create"),
    ).toEqual({});
    // Status yuborish o'chiq — status maydonlari tekshirilmaydi.
    expect(validateSiteForm(filled({ sync_enabled: false, update_endpoint: "" }), "create")).toEqual({});
  });
});

describe("texnik nom (slug)", () => {
  it("lotin harf, raqam va «-»; o'zbek apostrofi tashlanadi, kirill lotinga", () => {
    expect(slugify("Adosh")).toBe("adosh");
    expect(slugify("  Lider Shop 24! ")).toBe("lider-shop-24");
    expect(slugify("O'zbekiston bozori")).toBe("ozbekiston-bozori");
    expect(slugify("Ғалаба Савдо")).toBe("galaba-savdo");
    expect(slugify("---")).toBe("");
  });
});

describe("manzillar", () => {
  it("sayt sahifasi tab va filtr bilan", () => {
    expect(sitePath(7)).toBe("/integrations/sites/7");
    expect(sitePath("7", "overview")).toBe("/integrations/sites/7");
    expect(sitePath(7, "sync", "failed")).toBe("/integrations/sites/7?t=sync&f=failed");
    expect(sitePath(7, "settings")).toBe("/integrations/sites/7?t=settings");
  });

  it("market buyurtmalari — «Buyurtmalar» ro'yxatidagi market filtri kaliti bilan bir xil", () => {
    expect(ORDERS_MARKET_PARAM).toBe(ORDER_FILTER_KEYS.marketId);
    expect(marketOrdersPath("3949")).toBe("/orders?orderMarketId=3949");
  });
});

describe("login manzili", () => {
  it("to'liq URL bo'lishi shart (backend unga to'g'ridan-to'g'ri so'rov yuboradi)", () => {
    const base = filled({ auth_type: "login", username: "u", password: "p" });
    expect(validateSiteForm({ ...base, auth_url: "/auth/token" }, "create").auth_url).toBe("url");
    expect(validateSiteForm({ ...base, auth_url: "https://adosh.uz/auth/token" }, "create")).toEqual({});
  });
});
