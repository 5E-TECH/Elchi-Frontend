import { describe, expect, it } from "vitest";
import type { CrmConfigView, CrmDistrictItem } from "../../../entities/integrations/crm";
import {
  crmRowState,
  dealEventAction,
  districtMapPatch,
  fieldMapPatch,
  initialDistrictChoices,
  initialFieldMap,
  missingRequiredFields,
  resultStagePatch,
  resumeStep,
  silentResults,
  unresolvedCount,
} from "./crmModel";

/** CRM USTASI — sof mantiq: davom ettirish qadami, ro'yxat holati, tuman mosligi (taxminiy — faqat tasdiq bilan). */

const cfg = (patch: Partial<CrmConfigView> = {}): CrmConfigView => ({
  provider: "amocrm",
  base_url: "https://mebelsavdo.amocrm.ru",
  pipeline_id: "7482913",
  category_id: null,
  create_stage_id: "61234502",
  field_map: { phone: "contact.PHONE", address: "lead.cf.1", district: "lead.cf.2", total_price: "lead.price" },
  district_value_map: {},
  result_stage_map: {},
  add_note: true,
  has_token: true,
  has_webhook_url: false,
  has_inbound_token: true,
  has_bitrix_application_token: false,
  webhook_installed: true,
  webhook_installed_at: "2026-12-06T06:00:00.000Z",
  ready: true,
  ...patch,
});

const item = (value: string, match: CrmDistrictItem["match"], districtId: string | null): CrmDistrictItem => ({
  value,
  enum_id: null,
  district_id: districtId,
  district_name: districtId ? `Tuman ${districtId}` : null,
  region_name: districtId ? "Toshkent viloyati" : null,
  match,
});

describe("crmModel — usta qadami va holat", () => {
  it("davom ettiriladigan qadam: voronka → maydonlar → natija", () => {
    expect(resumeStep(null)).toBe(1);
    expect(resumeStep(cfg({ pipeline_id: null, create_stage_id: null }))).toBe(2);
    expect(resumeStep(cfg({ field_map: { phone: "contact.PHONE" } }))).toBe(3);
    expect(resumeStep(cfg())).toBe(4);
    // Bitrix24 — yo'nalish ixtiyoriy (umumiy = 0), bosqich majburiy.
    expect(resumeStep(cfg({ provider: "bitrix24", pipeline_id: null, category_id: null }))).toBe(4);
  });

  it("ro'yxat holati: tugallanmagan / o'chirilgan / webhook yo'q / tayyor", () => {
    expect(crmRowState({ is_active: false, market_id: null, crm_config: cfg() })).toBe("incomplete");
    expect(crmRowState({ is_active: false, market_id: "12", crm_config: cfg({ ready: false }) })).toBe("incomplete");
    expect(crmRowState({ is_active: false, market_id: "12", crm_config: cfg() })).toBe("off");
    expect(crmRowState({ is_active: true, market_id: "12", crm_config: cfg({ webhook_installed: false }) })).toBe("noWebhook");
    expect(crmRowState({ is_active: true, market_id: "12", crm_config: cfg() })).toBe("ready");
  });

  it("maydonlar: saqlangan xarita tavsiyadan ustun, tanlanmagan maydon PATCH'da null", () => {
    const map = initialFieldMap({ phone: "contact.PHONE_2" }, { phone: "contact.PHONE", total_price: "lead.price" });
    expect(map).toEqual({ phone: "contact.PHONE_2", total_price: "lead.price" });
    expect(missingRequiredFields(map)).toEqual(["address", "district"]);
    expect(fieldMapPatch(map)).toMatchObject({ phone: "contact.PHONE_2", district: null, items: null });
  });

  it("natija: «o'zgartirmaslik» — null; izoh o'chiq bo'lsa shu natijalar CRM'ga ketmaydi", () => {
    const state = { sold: "142", canceled: "143", rollback: "", waiting: "" };
    expect(resultStagePatch(state)).toEqual({ sold: "142", canceled: "143", rollback: null, waiting: null });
    expect(silentResults(state, true)).toEqual([]);
    expect(silentResults(state, false)).toEqual(["rollback", "waiting"]);
  });

  it("bitim amali: tuman moslanmagan — moslash, qolgan o'tkazilganlar — qayta ishlash, yaratilgan — yo'q", () => {
    expect(dealEventAction({ status: "skipped", reason: "district_unresolved" })).toBe("map");
    expect(dealEventAction({ status: "skipped", reason: "phone_missing" })).toBe("reprocess");
    expect(dealEventAction({ status: "skipped", reason: "district_missing" })).toBe("reprocess");
    expect(dealEventAction({ status: "created", reason: null })).toBeNull();
    expect(dealEventAction({ status: "ignored", reason: "wrong_stage" })).toBeNull();
  });
});

describe("crmModel — tuman mosligi", () => {
  const items = [
    item("Chilonzor", "exact", "12"),
    item("Qibray", "fuzzy", "45"),
    item("Yunusobod", "saved", "13"),
    item("Noma'lum", null, null),
  ];

  it("taxminiy tavsiya oldindan TANLANMAYDI; aniq va saqlangan — tanlangan", () => {
    expect(initialDistrictChoices(items)).toEqual({ Chilonzor: "12", Qibray: null, Yunusobod: "13", "Noma'lum": null });
    expect(unresolvedCount(items)).toBe(2);
  });

  it("tegilmagan forma hech narsa saqlamaydi — taxminiy moslik tasdiqsiz yozilmaydi", () => {
    expect(districtMapPatch(items, initialDistrictChoices(items))).toEqual({});
  });

  it("faqat tasdiqlangan / tanlangan / o'chirilgan qiymatlar PATCH'ga tushadi", () => {
    const choices = { ...initialDistrictChoices(items), Qibray: "45", "Noma'lum": "77", Yunusobod: null };
    expect(districtMapPatch(items, choices)).toEqual({ Qibray: "45", "Noma'lum": "77", Yunusobod: null });
  });

  it("aniq moslik boshqa tumanga almashtirilsa — yoziladi", () => {
    const choices = { ...initialDistrictChoices(items), Chilonzor: "99" };
    expect(districtMapPatch(items, choices)).toEqual({ Chilonzor: "99" });
  });
});
