import { describe, expect, it, vi } from "vitest";
import { AxiosError, AxiosHeaders } from "axios";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * DIZAYN BO'SHLIQLARI (backend #843) — sof o'quvchilar va tana quruvchilar: «Yuborilmagan eski» navbat natijasi va
 * 409 sababi, olingan buyurtmalar, 1-xil «Posilkalar», 2-xil oqim / sinov posilkasi / kuryer belgisi manbai,
 * «Sozlamalar» PATCH tanasi (kalit bo'sh — `api_key` yo'q), hamkor sanoqlari (`null` — noma'lum).
 */

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../shared/api/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../shared/api/api")>();
  return { ...original, api: { ...original.api, get: api.get } };
});

import { neverSentConflictOf, normalizeSiteOrders, readNeverSentEnqueue } from "../../entities/integrations/siteSync";
import { readCarrierAccountDetail, readCarrierParcels } from "../../entities/integrations/carriers";
import {
  readDispatchCarrierLinks,
  readDispatchFlow,
  readDispatchTest,
  useDispatchCarrierLinks,
  type DispatchIntegration,
} from "../../entities/integrations/dispatch";
import { readPartnerDetail, readPartnerMarkets, readPartnerParcels } from "../../entities/partners";
import {
  buildTestDraftPayload,
  buildUpdatePayload,
  dispatchTestBlock,
  emptyCarrier2Form,
  formFromDispatchIntegration,
  isSettingsDirty,
  validateCarrier2,
} from "./carrier2/carrier2Model";

const conflict = (status: number, data: unknown) => {
  const error = new AxiosError("Request failed");
  error.response = { status, statusText: "", headers: {}, config: { headers: new AxiosHeaders() }, data };
  return error;
};

describe("sayt — «Yuborilmagan eski»", () => {
  it("navbatga qo'shish natijasi (qobiq bilan va qobiqsiz)", () => {
    const body = { queued: 35, skipped: { action_off: 2, no_stage: 0, already_queued: 1 }, remaining: 120, limit: 1000 };
    expect(readNeverSentEnqueue({ statusCode: 200, message: "35 ta", data: body })).toEqual(body);
    expect(readNeverSentEnqueue({ data: { data: body } })).toEqual(body);
    expect(readNeverSentEnqueue({})).toEqual({ queued: 0, skipped: { action_off: 0, no_stage: 0, already_queued: 0 }, remaining: 0, limit: 1000 });
  });

  it("409 sababi — `data.reason` (yoki ildizda); boshqa holat / kod — `null`", () => {
    expect(neverSentConflictOf(conflict(409, { statusCode: 409, message: "x", data: { reason: "busy" } }))).toBe("busy");
    expect(neverSentConflictOf(conflict(409, { reason: "no_endpoint" }))).toBe("no_endpoint");
    expect(neverSentConflictOf(conflict(409, { data: { reason: "boshqa" } }))).toBeNull();
    expect(neverSentConflictOf(conflict(400, { data: { reason: "busy" } }))).toBeNull();
    expect(neverSentConflictOf(new Error("tarmoq"))).toBeNull();
  });

  it("olingan buyurtmalar: `sync` yo'q — `null`; kutilmagan shakl — xato", () => {
    const page = normalizeSiteOrders({
      statusCode: 200,
      data: {
        items: [
          { order_id: "58420", order_number: "58420", external_order_id: "LS-1", status: "sold", total_price: 250000, created_at: "2026-12-06T09:00:00.000Z", sync: { action: "sold", external_status: "completed", status: "completed", attempts: 1 }, order: { id: "58420", customer_name: "Karimov J." } },
          { order_id: "58180", status: "received", total_price: null, sync: null, order: null },
        ],
        meta: { page: 1, limit: 5, total: 48, totalPages: 10 },
      },
    });
    expect(page.items[0].sync).toMatchObject({ status: "completed", max_attempts: 4 });
    expect(page.items[0].order?.customer_name).toBe("Karimov J.");
    expect(page.items[1]).toMatchObject({ sync: null, order: null, total_price: null, external_order_id: null });
    expect(page.meta).toEqual({ page: 1, limit: 5, total: 48, totalPages: 10 });
    expect(() => normalizeSiteOrders({ data: { rows: [] } })).toThrow();
  });
});

describe("1-xil — «Posilkalar»", () => {
  it("detal `parcels` — sanoq; yo'q / `null` / eski backend — `null` (0 emas)", () => {
    const base = { id: "1", name: "TP", courier_user_id: "51", is_active: true, status_map: null, status_map_defaults: {} };
    expect(readCarrierAccountDetail({ data: { ...base, parcels: { active: 163, cancelled_held: 4, total: 167, active_amount: 41200000 } } }).parcels).toEqual({
      active: 163,
      cancelled_held: 4,
      total: 167,
      active_amount: 41200000,
    });
    expect(readCarrierAccountDetail({ data: { ...base, parcels: null } }).parcels).toBeNull();
    expect(readCarrierAccountDetail({ data: base }).parcels).toBeNull();
  });

  it("ro'yxat: qatorlar, `summary`; kutilmagan shakl — xato", () => {
    const page = readCarrierParcels({
      data: {
        items: [{ id: "58420", order_number: "EL-1", status: "waiting", total_price: 250000, cod_amount: 200000, customer: { name: "K", phone_number: "+998901234567" }, region: { id: "1", name: "Toshkent" }, district: null, market: { id: "9", name: "Moda" }, last_handover_at: "2026-12-05T09:12:00.000Z" }],
        total: 167,
        page: 1,
        limit: 20,
        summary: null,
      },
    });
    expect(page.items[0]).toMatchObject({ id: "58420", cod_amount: 200000, district: null, market: { name: "Moda" } });
    expect(page).toMatchObject({ total: 167, summary: null });
    expect(() => readCarrierParcels({ data: [] })).toThrow();
  });
});

describe("2-xil — oqim, sinov posilkasi, kuryer belgisi", () => {
  it("oqim: `assigned` yo'q — `null`", () => {
    expect(readDispatchFlow({ days: 30, since: null, assigned: 1240, sent: 1238, accepted: 1236, delivered: 1090, cancelled: 98 })).toMatchObject({ assigned: 1240, cancelled: 98 });
    expect(readDispatchFlow(null)).toBeNull();
    expect(readDispatchFlow({ sent: 1 })).toBeNull();
  });

  it("sinov natijasi: qabul / rad (200, ok:false) / so'rov", () => {
    expect(
      readDispatchTest({ statusCode: 200, data: { ok: true, http_status: 201, tracking_number: "FC-1", external_ref: 9912, provider_status: "CREATED", template: "ldg", sandbox: true, request: { method: "post", url: "https://s.uz/o", body: { a: 1 } } } }),
    ).toMatchObject({ ok: true, http_status: 201, tracking_number: "FC-1", external_ref: "9912", request: { method: "POST", url: "https://s.uz/o" } });
    expect(readDispatchTest({ data: { ok: false, http_status: null, error: "javob bermadi", request: null } })).toMatchObject({
      ok: false,
      http_status: null,
      error: "javob bermadi",
      request: null,
    });
  });

  it("kuryer belgisi manbai — `integrations/dispatch-carriers` (eski `?role=carrier` emas)", async () => {
    api.get.mockResolvedValue({
      data: { statusCode: 200, data: { items: [{ courier_user_id: 604, integration_id: 21, name: "FCargo (LDG)", template: "ldg", auto_dispatch: false }] } },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
    const { result } = renderHook(() => useDispatchCarrierLinks(true), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(api.get).toHaveBeenCalledWith("integrations/dispatch-carriers");
    expect(api.get).not.toHaveBeenCalledWith("integrations", expect.anything());
    expect(result.current.data?.get("604")).toEqual({ integrationId: "21", name: "FCargo (LDG)", auto: false, template: "ldg" });
    expect(() => readDispatchCarrierLinks({ data: { rows: [] } })).toThrow();
  });
});

describe("2-xil — «Sozlamalar» (tahrirlash) va sinov tanasi", () => {
  const ROW = {
    id: "20",
    name: "FCargo (LDG)",
    base_url: "https://api.fcargo.uz/api/client/v1",
    dispatch_template: "ldg",
    has_api_key: true,
    dispatch_config: {
      template: "ldg",
      tenant_domain: "elchi",
      sandbox: false,
      sandbox_api_url: "https://sandbox.fcargo.uz",
      sender: { name: "Elchi Pochta", phone: "+998712000000", region_soato: "1726", district_soato: "1726269", address: "Chilonzor 9" },
      package_defaults: { weight_kg: 2, length_cm: 40, width_cm: 30, height_cm: 20 },
      payer_type: "receiver",
      auto_dispatch: false,
    },
  } as unknown as DispatchIntegration;

  it("⭐ kalit bo'sh — `api_key` YUBORILMAYDI; yangi kalit — yuboriladi; avto jo'natish va shablon yo'q", () => {
    const form = formFromDispatchIntegration(ROW);
    expect(form).toMatchObject({ template: "ldg", apiKey: "", tenantDomain: "elchi", weightKg: "2", payer: "receiver" });
    expect(isSettingsDirty(form, form)).toBe(false);
    const payload = buildUpdatePayload(form);
    expect(payload).not.toHaveProperty("api_key");
    expect(payload).not.toHaveProperty("base_url");
    expect(payload.dispatch_config).not.toHaveProperty("auto_dispatch");
    expect(payload.dispatch_config).not.toHaveProperty("template");
    // Sinov rejimi o'chiq — saqlangan sinov manziliga tegilmaydi.
    expect(payload.dispatch_config).not.toHaveProperty("sandbox_api_url");
    expect(payload.dispatch_config?.sender).toEqual({ name: "Elchi Pochta", phone: "+998712000000", region_soato: "1726", district_soato: "1726269", address: "Chilonzor 9" });

    const withKey = { ...form, apiKey: "  new-key  " };
    expect(isSettingsDirty(withKey, form)).toBe(true);
    expect(buildUpdatePayload(withKey).api_key).toBe("new-key");
    // Tahrirda kalit majburiy emas, kuryer / lug'at tekshirilmaydi.
    expect(validateCarrier2(form, "edit")).toEqual({});
  });

  it("sinov yoqiq, manzil bo'sh — `null` (tozalanadi); manzil (jo'natuvchi) bo'sh — `''`", () => {
    const form = { ...formFromDispatchIntegration(ROW), sandbox: true, sandboxUrl: "  ", senderAddress: "" };
    const payload = buildUpdatePayload(form);
    expect(payload.dispatch_config?.sandbox_api_url).toBeNull();
    expect(payload.dispatch_config?.sender?.address).toBe("");
  });

  it("sinovga tayyorlik va formadan sinov tanasi (kuryer, lug'atsiz)", () => {
    expect(dispatchTestBlock({ sandbox: false, sandboxUrl: "https://s.uz" })).toBe("sandboxOff");
    expect(dispatchTestBlock({ sandbox: true, sandboxUrl: " " })).toBe("sandboxUrl");
    expect(dispatchTestBlock({ sandbox: true, sandboxUrl: "https://s.uz" })).toBeNull();
    const draft = buildTestDraftPayload({ ...emptyCarrier2Form("ldg"), name: "X", apiKey: "k", courierPhone: "+998901234567", tariffHome: "1", tariffCenter: "1" });
    expect(draft).not.toHaveProperty("courier");
    expect(draft).not.toHaveProperty("courier_user_id");
    expect(draft).not.toHaveProperty("inbound_status_mapping");
    expect(draft).toMatchObject({ name: "X", role: "carrier", api_key: "k", dispatch_config: { template: "ldg" } });
  });
});

describe("hamkorlar — sanoqlar", () => {
  it("`parcels` — son; yo'q / `null` / chala — `null`", () => {
    expect(readPartnerParcels({ today: 86, in_transit: 412, awaiting_intake: 3 })).toEqual({ today: 86, in_transit: 412, awaiting_intake: 3 });
    expect(readPartnerParcels({ today: 0, in_transit: 0 })).toEqual({ today: 0, in_transit: 0, awaiting_intake: 0 });
    expect(readPartnerParcels(null)).toBeNull();
    expect(readPartnerParcels({ today: null, in_transit: 3 })).toBeNull();
    expect(readPartnerDetail({ statusCode: 200, data: { id: "1", name: "B", status_map: {}, status_map_catalog: [] } }).parcels).toBeNull();
    expect(
      readPartnerDetail({ statusCode: 200, data: { id: "1", name: "B", parcels: { today: 5, in_transit: 9, awaiting_intake: 1 } } }).parcels,
    ).toEqual({ today: 5, in_transit: 9, awaiting_intake: 1 });
  });

  it("sotuvchi qatori: `today` / `in_transit` (null — noma'lum)", () => {
    const [linked, unknown] = readPartnerMarkets({
      data: [
        { ref_id: "1", external_seller_id: "s1", elchi_market_id: "5", market_status: "linked", today: 21, in_transit: 64, awaiting_intake: 0 },
        { ref_id: "2", external_seller_id: "s2", elchi_market_id: "6", market_status: "missing", today: null },
      ],
    });
    expect(linked).toMatchObject({ today: 21, in_transit: 64, awaiting_intake: 0 });
    expect(unknown).toMatchObject({ today: null, in_transit: null, awaiting_intake: null });
  });
});
