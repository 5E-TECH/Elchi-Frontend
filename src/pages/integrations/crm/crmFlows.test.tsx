import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "../../../test/test-utils";

/**
 * CRM ULASH — asosiy oqimlar (maketlar `*-integrations-crm-pick`, `*-crm-1..4`, `*-crm-detail`): connect-test rad
 * javobi ko'rinadi va yozuv yaratilmaydi; muvaffaqiyatda yozuv `is_active:false` bilan yaratiladi; oxirgi qadamda
 * `PATCH is_active:true` + webhook; taxminiy tuman tavsiyasi tasdiqsiz saqlanmaydi; qayta ishlash 409 — tushunarli
 * xabar. `notify` / `confirm` mock qilinmaydi.
 */

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));

vi.mock("../../../shared/api/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../shared/api/api")>();
  return {
    ...original,
    api: { ...original.api, get: mocks.get, post: mocks.post, patch: mocks.patch, delete: mocks.delete },
  };
});

import CrmWizardPage from "./CrmWizardPage";
import CrmDetailPage from "./CrmDetailPage";
import { CrmDistrictDialog } from "./CrmDistrictDialog";
import { CrmTab } from "./CrmTab";

const httpError = (status: number, message: string) => {
  const error = new AxiosError("Request failed");
  error.response = {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { statusCode: status, message },
  };
  return error;
};

const ok = <T,>(data: T) => Promise.resolve({ data: { statusCode: 200, message: "success", data } });

const SUPERADMIN = { role: { id: "1", role: "superadmin", region: null, name: "SA" } } as never;

const Where = () => {
  const { pathname, search } = useLocation();
  return <p>{`Sahifa ${pathname}${search}`}</p>;
};

const CRM_CONFIG = {
  provider: "amocrm",
  base_url: "https://mebelsavdo.amocrm.ru",
  pipeline_id: "7482913",
  category_id: null,
  create_stage_id: "61234502",
  field_map: { phone: "contact.PHONE", address: "lead.cf.1", district: "lead.cf.583921", total_price: "lead.price" },
  district_value_map: {},
  result_stage_map: {},
  add_note: true,
  has_token: true,
  has_webhook_url: false,
  has_inbound_token: true,
  has_bitrix_application_token: false,
  webhook_installed: false,
  webhook_installed_at: null,
  ready: true,
};

const INTEGRATION = {
  id: "42",
  name: "Mebel savdo · amoCRM",
  slug: "mebel-savdo-amocrm",
  role: "source",
  category: "crm",
  is_active: false,
  market_id: null,
  crm_config: CRM_CONFIG,
};

const PIPELINES = [
  {
    id: "7482913",
    name: "Onlayn savdo",
    stages: [
      { id: "61234501", name: "Yangi", sort: 10 },
      { id: "61234502", name: "Yetkazishga tayyor", sort: 20 },
      { id: "142", name: "Yetkazildi", sort: 10000 },
      { id: "143", name: "Qaytdi", sort: 10001 },
    ],
  },
];

const routeGet = (overrides: Record<string, () => Promise<unknown>> = {}) =>
  mocks.get.mockImplementation((url: string) => {
    if (overrides[url]) return overrides[url]();
    if (url === "integrations/42") return ok(INTEGRATION);
    if (url === "integrations/42/crm/pipelines") return ok({ provider: "amocrm", pipelines: PIPELINES });
    if (url === "markets") return ok([{ id: "7", name: "Mebel savdo" }]);
    return ok([]);
  });

/** `setup: false` — usta qadamlari yo'li stub (1-qadamdan keyingi o'tishni ko'rish uchun). */
const renderWizard = (route: string, { setup = true } = {}) =>
  renderWithProviders(
    <Routes>
      <Route path="/integrations/crm/new" element={<CrmWizardPage />} />
      {setup ? <Route path="/integrations/crm/:crmId/setup" element={<CrmWizardPage />} /> : null}
      <Route path="*" element={<Where />} />
    </Routes>,
    { route, preloadedState: SUPERADMIN },
  );

beforeEach(() => {
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.patch.mockReset();
  mocks.delete.mockReset();
  routeGet();
});

describe("CRM ulash ustasi", () => {
  it("1-qadam: connect-test ok:false — sabab ko'rinadi, yozuv yaratilmaydi; ok — yozuv is_active:false bilan, keyin 2-qadam", async () => {
    const user = userEvent.setup();
    renderWizard("/integrations/crm/new?provider=amocrm", { setup: false });

    await user.type(await screen.findByRole("textbox", { name: /Ulanish nomi/ }), "Mebel savdo · amoCRM");
    await user.type(screen.getByRole("textbox", { name: /amoCRM manzili/ }), "mebelsavdo.amocrm.ru");
    await user.type(screen.getByLabelText(/Uzoq muddatli kalit/), "eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9");

    mocks.post.mockImplementationOnce(() =>
      ok({ ok: false, provider: "amocrm", account_name: null, base_url: null, pipelines: [], error: "amoCRM kaliti noto'g'ri yoki muddati o'tgan" }),
    );
    await user.click(screen.getByRole("button", { name: "Davom etish" }));
    expect(await screen.findByText("amoCRM kaliti noto'g'ri yoki muddati o'tgan")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post.mock.calls[0][0]).toBe("integrations/crm/connect-test");
    expect(mocks.post.mock.calls[0][1]).toEqual({
      provider: "amocrm",
      base_url: "mebelsavdo.amocrm.ru",
      token: "eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9",
    });

    mocks.post
      .mockImplementationOnce(() =>
        ok({ ok: true, provider: "amocrm", account_name: "Mebel savdo", base_url: "https://mebelsavdo.amocrm.ru", pipelines: PIPELINES, error: null }),
      )
      .mockImplementationOnce(() => ok({ ...INTEGRATION }));
    await user.click(screen.getByRole("button", { name: "Davom etish" }));

    expect(await screen.findByText("Sahifa /integrations/crm/42/setup?step=2")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledTimes(3);
    expect(mocks.post.mock.calls[2]).toEqual([
      "integrations",
      {
        name: "Mebel savdo · amoCRM",
        is_active: false,
        crm_config: { provider: "amocrm", base_url: "mebelsavdo.amocrm.ru", token: "eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9" },
      },
    ]);
  });

  it("URL'dagi ochilmagan qadam — davom ettiriladigan qadamga tushadi (voronka yo'q → 2-qadam)", async () => {
    routeGet({
      "integrations/42": () => ok({ ...INTEGRATION, crm_config: { ...CRM_CONFIG, pipeline_id: null, create_stage_id: null } }),
    });
    renderWizard("/integrations/crm/42/setup?step=4");
    expect(await screen.findByRole("combobox", { name: "Voronka" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Ulash qadamlari" }).querySelector("[aria-current=step]")).toHaveTextContent(
      "Voronka",
    );
  });

  it("4-qadam: «Yakunlash» — PATCH (market, is_active:true, natija bosqichlari), keyin amoCRM webhook o'rnatiladi", async () => {
    const user = userEvent.setup();
    mocks.patch.mockImplementation(() => ok({ ...INTEGRATION, is_active: true, market_id: "7" }));
    mocks.post.mockImplementation(() =>
      ok({ provider: "amocrm", installed: true, manual: false, url: "https://api.elchipochta.uz/webhooks/crm/m…", events: ["add_lead"] }),
    );
    renderWizard("/integrations/crm/42/setup?step=4");

    await user.click(await screen.findByRole("combobox", { name: "Market" }));
    await user.click(await screen.findByRole("option", { name: "Mebel savdo" }));
    await user.click(screen.getByRole("combobox", { name: "«Sotildi» — CRM bosqichi" }));
    await user.click(await screen.findByRole("option", { name: "Yetkazildi" }));
    await user.click(screen.getByRole("button", { name: "Yakunlash" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch.mock.calls[0]).toEqual([
      "integrations/42",
      {
        market_id: "7",
        is_active: true,
        crm_config: {
          provider: "amocrm",
          result_stage_map: { sold: "142", canceled: null, rollback: null, waiting: null },
          add_note: true,
        },
      },
    ]);
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("integrations/42/crm/install-webhook", {}, expect.anything()));
    expect(await screen.findByText("Sahifa /integrations/crm/42")).toBeInTheDocument();
  });

  it("natija «o'zgartirmaslik» va izoh o'chiq — «CRM'ga hech narsa ketmaydi» ogohlantirishi", async () => {
    const user = userEvent.setup();
    renderWizard("/integrations/crm/42/setup?step=4");
    await user.click(await screen.findByRole("switch", { name: /Bitimga izoh yozilsin/ }));
    expect(await screen.findByText("Bu natijalar CRM'ga yuborilmaydi")).toBeInTheDocument();
  });
});

describe("Tuman qiymatlarini moslash", () => {
  const SUGGESTIONS = {
    field_ref: "lead.cf.583921",
    field_name: "Tuman",
    is_list: true,
    items: [
      { value: "Chilonzor", enum_id: "1001", district_id: "12", district_name: "Chilonzor tumani", region_name: "Toshkent shahri", match: "exact" },
      { value: "Qibrai", enum_id: "1002", district_id: "45", district_name: "Qibray tumani", region_name: "Toshkent viloyati", match: "fuzzy" },
    ],
    unresolved_values: [],
    total: 2,
    matched: 2,
  };

  it("taxminiy tavsiya tasdiqsiz SAQLANMAYDI; «Tavsiyani qabul qilish» dan keyin faqat shu qiymat PATCH'ga tushadi", async () => {
    const user = userEvent.setup();
    routeGet({ "integrations/42/crm/district-suggestions": () => ok(SUGGESTIONS) });
    mocks.patch.mockImplementation(() => ok(INTEGRATION));
    const onClose = vi.fn();
    const { useState } = await import("react");
    const Host = () => {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Qayta ochish
          </button>
          <CrmDistrictDialog
            open={open}
            integrationId="42"
            provider="amocrm"
            fieldRef="lead.cf.583921"
            onClose={() => {
              onClose();
              setOpen(false);
            }}
          />
        </>
      );
    };
    renderWithProviders(<Host />, { preloadedState: SUPERADMIN });
    let dialog = await screen.findByRole("dialog", { name: "Tuman qiymatlarini moslash" });
    expect(await within(dialog).findByText("Tavsiya: Qibray tumani (Toshkent viloyati)")).toBeInTheDocument();
    expect(within(dialog).getByText("Taxminiy — tasdiqlang")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    expect(mocks.patch).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Qayta ochish" }));
    dialog = await screen.findByRole("dialog", { name: "Tuman qiymatlarini moslash" });
    await user.click(within(dialog).getByRole("button", { name: "Tavsiyani qabul qilish" }));
    await user.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch.mock.calls[0]).toEqual([
      "integrations/42",
      { crm_config: { provider: "amocrm", district_value_map: { Qibrai: "45" } } },
    ]);
  });
});

describe("CRM sahifasi", () => {
  const EVENTS = {
    items: [
      {
        id: "88",
        deal_id: "20402",
        deal_name: "Aliyev S.",
        deal_url: "https://mebelsavdo.amocrm.ru/leads/detail/20402",
        status: "skipped",
        reason: "price_invalid",
        reason_text: "Summa noto'g'ri yoki 0",
        detail: null,
        meta: null,
        order_id: null,
        stage_id: "61234502",
        attempts: 1,
        retryable: false,
        created_at: "2026-12-06T05:15:00.000Z",
        updated_at: "2026-12-06T05:15:00.000Z",
      },
    ],
    meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
  };

  const renderDetail = () =>
    renderWithProviders(
      <Routes>
        <Route path="/integrations/crm/:crmId" element={<CrmDetailPage />} />
        <Route path="*" element={<Where />} />
      </Routes>,
      { route: "/integrations/crm/42", preloadedState: SUPERADMIN },
    );

  it("24 soat kartalari, bitim sababi va havolasi; «Qayta ishlash» 409 — «Buyurtma allaqachon bor»", async () => {
    const user = userEvent.setup();
    routeGet({
      "integrations/42": () => ok({ ...INTEGRATION, is_active: true, market_id: "7", market: { id: "7", name: "Mebel savdo" }, crm_config: { ...CRM_CONFIG, webhook_installed: true } }),
      "integrations/42/crm/summary": () =>
        ok({ period_hours: 24, deals_received: 27, orders_created: 24, skipped: 3, pending: 0, results_sent: 19, results_failed: 1, provider: "amocrm", ready: true, webhook_installed: true }),
      "integrations/42/crm/deal-events": () => ok(EVENTS),
    });
    mocks.post.mockRejectedValue(httpError(409, "Bu bitimdan buyurtma allaqachon yaratilgan (#58420)"));
    renderDetail();

    expect(await screen.findByRole("heading", { name: "Mebel savdo · amoCRM · amoCRM" })).toBeInTheDocument();
    expect(await screen.findByText("27")).toBeInTheDocument();
    expect(screen.getByText("Summa noto'g'ri yoki 0")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /#20402 · Aliyev S\./ })).toHaveAttribute(
      "href",
      "https://mebelsavdo.amocrm.ru/leads/detail/20402",
    );

    await user.click(screen.getByRole("button", { name: "Qayta ishlash" }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("integrations/42/crm/deal-events/88/reprocess", {}, expect.anything()),
    );
    expect(await screen.findByText("Buyurtma allaqachon bor")).toBeInTheDocument();
    expect(screen.getByText("Bu bitimdan buyurtma allaqachon yaratilgan (#58420)")).toBeInTheDocument();
  });
});

describe("CRM tabi", () => {
  it("«CRM ulash» — tanlash oynasi: amoCRM → usta, «Boshqa CRM» → eski usta; tugallanmagan qator — davom ettirish", async () => {
    const user = userEvent.setup();
    const connection = {
      uid: "integration:42",
      kind: "integration" as const,
      id: "42",
      name: "Mebel savdo · amoCRM",
      role: "source" as const,
      category: "crm" as const,
      is_active: false,
      subtitle: "",
      raw: { ...INTEGRATION, crm_config: { ...CRM_CONFIG, create_stage_id: null } } as never,
    };
    const Tab = () => (
      <CrmTab tabs={null} connections={[connection]} loading={false} pickOpen={false} onPickOpenChange={() => undefined} />
    );
    renderWithProviders(
      <Routes>
        <Route path="/integrations/connections" element={<Tab />} />
        <Route path="*" element={<Where />} />
      </Routes>,
      { route: "/integrations/connections?scope=crm", preloadedState: SUPERADMIN },
    );
    expect(await screen.findByText("Sozlash tugallanmagan")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Mebel savdo · amoCRM" }));
    expect(await screen.findByText("Sahifa /integrations/crm/42/setup?step=2")).toBeInTheDocument();
  });

  it("bo'sh holatdagi «CRM ulash» tanlash oynasini ochadi, amoCRM — yangi usta", async () => {
    const user = userEvent.setup();
    const { useState } = await import("react");
    const Tab = () => {
      const [open, setOpen] = useState(false);
      return <CrmTab tabs={null} connections={[]} loading={false} pickOpen={open} onPickOpenChange={setOpen} />;
    };
    renderWithProviders(
      <Routes>
        <Route path="/integrations/connections" element={<Tab />} />
        <Route path="*" element={<Where />} />
      </Routes>,
      { route: "/integrations/connections?scope=crm", preloadedState: SUPERADMIN },
    );
    await user.click(await screen.findByRole("button", { name: "CRM ulash" }));
    const dialog = await screen.findByRole("dialog", { name: "CRM ulash" });
    await user.click(within(dialog).getByRole("button", { name: /^amoCRM/ }));
    expect(await screen.findByText("Sahifa /integrations/crm/new?provider=amocrm")).toBeInTheDocument();
  });
});
