import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "../../test/test-utils";

/**
 * INTEGRATSIYALAR QAYTA DIZAYNI (2–3-bosqich) — ekranlar haqiqiy UI orqali (`notify` / `confirm` mock qilinmaydi):
 * «Umumiy» muammolar ro'yxati, hamkorlar turi bo'yicha tablar va eski `?scope=partner`, «Hamkor qo'shish» (avto
 * sekret bir marta), carrier sahifasi (natija yo'q ogohlantirishi, status lug'ati, so'rovlar filtri), «Yangi kuryer»
 * bilan yaratish, hamkor sahifasi (status lug'ati, hisob-kitob fail-soft, sotuvchini marketga bog'lash).
 */

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("../../shared/api/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../shared/api/api")>();
  return { ...original, api: { ...original.api, get: api.get, post: api.post, patch: api.patch } };
});

import ConnectionsPage from "./ConnectionsPage";
import ConnectionPage from "./ConnectionPage";
import CarrierPage from "./carrier/CarrierPage";

const ok = (data: unknown) => Promise.resolve({ data: { statusCode: 200, message: "ok", data } });

const httpError = (status: number, data: Record<string, unknown>) => {
  const error = new AxiosError("Request failed");
  error.response = { status, statusText: "", headers: {}, config: { headers: new AxiosHeaders() }, data: { statusCode: status, ...data } };
  return error;
};

const SUPERADMIN = { role: { id: "1", role: "superadmin", region: null, name: "SA" } } as never;

const PARTNERS = [
  {
    id: "1",
    name: "Beepost",
    kind: "delivery_service",
    webhook_url: "https://api.beepost.uz/elchi/webhook",
    is_active: true,
    createdAt: "2026-10-02T10:00:00.000Z",
    webhooks: { pending: 0, failed: 2, completed: 410, last_delivered_at: null },
  },
  {
    id: "2",
    name: "Elchi Marketplace",
    kind: "marketplace",
    webhook_url: "https://em.uz/hook",
    is_active: true,
    createdAt: "2026-11-01T10:00:00.000Z",
    webhooks: { pending: 0, failed: 0, completed: 12, last_delivered_at: null },
  },
];

const SITE = { id: "7", name: "Lidershop", slug: "lidershop", type: "api", role: "source", category: "site", is_active: true, market_id: "3" };

const ACCOUNT = {
  id: "1",
  name: "Toshkent Pochta",
  courier_user_id: "51",
  ip_allowlist: null,
  is_active: true,
  rollback_enabled: false,
  createdAt: "2026-11-20T10:00:00.000Z",
  updatedAt: "2026-11-27T10:00:00.000Z",
};

const DEFAULTS = { "12": "sold", "7": "cancelled", "1": "ack", completed: "sold", returned: "rollback" };

const kind = (count: number, last: string | null = null) => ({
  count_24h: count,
  count_7d: count,
  errors_24h: 0,
  errors_7d: 0,
  last_request_at: last,
});

const ACTIVITY = {
  carrier_id: "1",
  kinds: { token: kind(3, "2026-12-03T04:12:00.000Z"), qr: kind(160, "2026-12-03T09:52:00.000Z"), scan: kind(3), status: kind(0) },
  total: { ...kind(166), errors_24h: 1, errors_7d: 4 },
  no_result_alert: true,
  no_result_alert_sent_on: "2026-12-03",
};

const MARKETS = [
  { ref_id: "10", external_seller_id: "seller_1240", seller_name: "Uy jihozlari", elchi_market_id: "900", market_status: "missing", market_name: null },
  { ref_id: "11", external_seller_id: "seller_1182", seller_name: "Moda House", elchi_market_id: "500", market_status: "linked", market_name: "Moda House (EM)" },
];

const routeGet = (url: string) => {
  if (url === "admin/partners") return ok(PARTNERS);
  if (url === "integrations") return ok({ items: [SITE], markets: [], meta: { total: 1 } });
  if (url === "integrations/metrics")
    return ok({
      window_hours: 24,
      totals: { events: 90, failed: 3, queued: 0 },
      connections: [
        { uid: "integration:7", kind: "integration", id: "7", events: 90, delivered: 87, failed: 3, queued: 0, success_rate: 96.7, avg_ms: null, last_event_at: null },
        { uid: "partner:1", kind: "partner", id: "1", events: 500, delivered: 498, failed: 2, queued: 0, success_rate: 99.6, avg_ms: null, last_event_at: null },
      ],
    });
  if (url === "admin/carriers") return ok([ACCOUNT]);
  if (url === "admin/carriers/1") return ok({ ...ACCOUNT, status_map: null, status_map_defaults: DEFAULTS });
  if (url === "admin/carriers/1/activity") return ok(ACTIVITY);
  if (url === "admin/carriers/1/requests")
    return ok({
      items: [
        { id: "9", kind: "status", method: "POST", path: "/orderstatus/update", status_code: 400, error_code: "UNKNOWN_STATUS", message: "status qiymati noma'lum: delivered", duration_ms: 12, createdAt: "2026-12-03T08:20:17.000Z" },
      ],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
  if (url === "users/51")
    return ok({ id: "51", name: "Toshkent Pochta kuryeri", phone_number: "+998901112233", status: "active", role: "courier", branch: { id: "1", name: "Toshkent HQ" }, tariff_home: 30000, tariff_center: 30000 });
  if (url === "branches/hq") return ok({ id: "1", name: "Toshkent HQ", type: "HQ" });
  if (url === "admin/partners/2")
    return ok({
      id: "2",
      name: "Elchi Marketplace",
      kind: "marketplace",
      is_active: true,
      webhook_url: "https://em.uz/hook",
      status_map: { sold: "5" },
      status_map_catalog: [
        { code: "sold", key: "sold", meaning_uz: "Mijoz oldi" },
        { code: "cancelled", key: "cancelled", meaning_uz: "Bekor qilindi" },
      ],
      created_at: "2026-11-01T10:00:00.000Z",
    });
  if (url === "admin/partners/2/markets") return ok(MARKETS);
  if (url === "admin/partners/2/balance")
    return ok({
      partner_id: "2",
      finance_available: false,
      totals: { markets: 2, we_owe: null, they_owe: null, net: null, last_payment_at: null },
      markets: MARKETS.map((m) => ({ ...m, balance: null, we_owe: null, they_owe: null, last_payment_at: null, last_payment_amount: null })),
    });
  if (url === "markets") return ok({ items: [{ id: "500", name: "Moda House (EM)" }, { id: "501", name: "Texno Plus" }] });
  return ok([]);
};

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{`${pathname}${search}`}</span>;
};

const open = (route: string) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/integrations/connections" element={<ConnectionsPage />} />
        <Route path="/integrations/connections/:connectionId" element={<ConnectionPage />} />
        <Route path="/integrations/carriers/:carrierId" element={<CarrierPage />} />
      </Routes>
      <LocationProbe />
    </>,
    { route, preloadedState: SUPERADMIN },
  );

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.patch.mockReset();
  api.get.mockImplementation((url: string) => routeGet(String(url)));
});

describe("«Umumiy» tab", () => {
  it("⭐ «Diqqat talab qiladi»: sayt, natija yubormayotgan yetkazuvchi, yetmagan xabarli hamkor — har biri muammo joyiga", async () => {
    open("/integrations/connections");
    expect(await screen.findByRole("tab", { name: /Umumiy/, selected: true })).toBeInTheDocument();
    await screen.findByRole("heading", { name: "Diqqat talab qiladi · 3" });
    expect(screen.getByText("Lidershop: 3 ta status saytga yetmadi")).toBeInTheDocument();
    expect(screen.getByText("Toshkent Pochta: natija kelmayapti")).toBeInTheDocument();
    expect(screen.getByText(/24 soatda 163 ta posilka skanerlandi/)).toBeInTheDocument();
    expect(screen.getByText("Beepost: 2 ta xabar yetmadi")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "«Lidershop»: muammoni ko'rish" })).toHaveAttribute(
      "href",
      "/integrations/sites/7?t=sync&f=failed",
    );
    expect(screen.getByRole("link", { name: "«Toshkent Pochta»: muammoni ko'rish" })).toHaveAttribute(
      "href",
      "/integrations/carriers/1",
    );
    expect(screen.getByRole("link", { name: "«Beepost»: muammoni ko'rish" })).toHaveAttribute(
      "href",
      "/integrations/connections/partner-1?t=log",
    );

    const types = screen.getByRole("list", { name: "Integratsiya turlari" });
    expect(within(types).getByRole("link", { name: "Saytlar" })).toHaveAttribute("href", "/integrations/connections?scope=site");
    expect(within(types).getByRole("link", { name: /Marketplace qo'shish/ })).toHaveAttribute(
      "href",
      "/integrations/connections?scope=marketplace&new=1",
    );
    expect(within(types).getByText("1 ta sayt · 1 tasida muammo")).toBeInTheDocument();
    expect(within(types).getByText("Hali ulanmagan")).toBeInTheDocument();
  });
});

describe("hamkorlar — turi bo'yicha tablar", () => {
  it("⭐ «Biz yetkazamiz» — faqat yetkazish xizmati, «Marketplace'lar» — faqat marketplace (sotuvchilar soni bilan)", async () => {
    const { unmount } = open("/integrations/connections?scope=delivery");
    const delivery = await screen.findByRole("table", { name: "Biz yetkazamiz: hamkorlar" });
    expect(within(delivery).getByRole("link", { name: "Beepost" })).toBeInTheDocument();
    expect(within(delivery).queryByText("Elchi Marketplace")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hamkor qo'shish" })).toBeInTheDocument();
    unmount();

    open("/integrations/connections?scope=marketplace");
    const markets = await screen.findByRole("table", { name: "Marketplace'lar" });
    expect(within(markets).getByRole("link", { name: "Elchi Marketplace" })).toBeInTheDocument();
    expect(within(markets).queryByText("Beepost")).not.toBeInTheDocument();
    expect(await within(markets).findByText("1 tasi bog'lanmagan")).toBeInTheDocument();
  });

  it("⭐ eski `?scope=partner` → «Biz yetkazamiz», `?scope=external` → «Umumiy»", async () => {
    const { unmount } = open("/integrations/connections?scope=partner");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/integrations/connections?scope=delivery"));
    unmount();
    open("/integrations/connections?scope=external");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/integrations\/connections$/));
  });

  it("⭐ «Marketplace qo'shish»: tur tabdan, sekret yuborilmaydi; API kalit va avto sekret bir marta ko'rsatiladi", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue({
      data: {
        statusCode: 201,
        data: { id: "3", name: "Yangi bozor", kind: "marketplace", api_key: "elp_once_key", webhook_secret: "whsec_once_secret", webhook_secret_generated: true, is_active: true },
      },
    });
    open("/integrations/connections?scope=marketplace&new=1");
    const dialog = await screen.findByRole("dialog", { name: "Marketplace qo'shish" });
    expect(within(dialog).getByRole("radio", { name: "Marketplace" })).toHaveAttribute("aria-checked", "true");
    expect(within(dialog).getByText("Avtomatik yaratiladi va yaratilgach bir marta ko'rsatiladi")).toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox", { name: /^Nom/ }), "Yangi bozor");
    await user.click(within(dialog).getByRole("button", { name: "Yaratish" }));
    // Manzilsiz — yuborilmaydi.
    expect(api.post).not.toHaveBeenCalled();
    expect(within(dialog).getByText("Xabar manzilini kiriting — usiz status hamkorga qaytmaydi")).toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox", { name: /Webhook manzili/ }), "https://bozor.uz/hook");
    await user.click(within(dialog).getByRole("button", { name: "Yaratish" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("admin/partners", {
        name: "Yangi bozor",
        kind: "marketplace",
        webhook_url: "https://bozor.uz/hook",
      }),
    );

    const reveal = await screen.findByRole("dialog", { name: "API kalit — bir marta ko'rsatiladi" });
    expect(reveal).toHaveTextContent("elp_once_key");
    expect(reveal).toHaveTextContent("whsec_once_secret");
    const done = within(reveal).getByRole("button", { name: "Yakunlash" });
    expect(done).toBeDisabled();
    await user.click(within(reveal).getByRole("checkbox", { name: "Kalitni ko'chirib oldim va xavfsiz saqladim" }));
    await user.click(done);
    await waitFor(() => expect(screen.queryByText("whsec_once_secret")).not.toBeInTheDocument());
  });
});

describe("1-xil yetkazuvchi sahifasi", () => {
  it("⭐ natija kelmayapti — ogohlantirish, faollik KPI (natija 0 — qizil), «Natija yuborish bo'limini nusxalash»", async () => {
    const user = userEvent.setup();
    open("/integrations/carriers/1");
    expect(await screen.findByRole("heading", { level: 1, name: "Toshkent Pochta" })).toBeInTheDocument();
    expect(await screen.findByText("Kompaniya natija yubormayapti")).toBeInTheDocument();
    const activity = screen.getByRole("region", { name: "Faollik · oxirgi 24 soat" });
    expect(activity).toHaveTextContent("163");
    expect(activity).toHaveTextContent("hech qachon kelmagan");
    await user.click(screen.getByRole("button", { name: "Natija yuborish bo'limini nusxalash" }));
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain("/orderstatus/update");
    expect(copied).toContain("12 — kuryer yetkazdi");
    expect(copied).not.toMatch(/rollback/i);
  });

  it("⭐ status lug'ati: standart qiymatlar, «Qaytarildi» — ruxsat o'chiq belgisi; qiymat qo'shib butun lug'at saqlanadi", async () => {
    const user = userEvent.setup();
    api.patch.mockResolvedValue({ data: { statusCode: 200, data: ACCOUNT } });
    open("/integrations/carriers/1?t=dictionary");
    const list = await screen.findByRole("list", { name: "Status lug'ati" });
    expect(screen.getByText("Standart lug'at")).toBeInTheDocument();
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(within(list).getByText("Ruxsat o'chiq")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Saqlash" });
    expect(save).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Qiymat qo'shish" }));
    await user.type(screen.getByRole("textbox", { name: "6-qator: ularning qiymati" }), "Completed");
    expect(screen.getByText("Bu qiymat jadvalda bor (katta-kichik harf farqsiz)")).toBeInTheDocument();
    await user.clear(screen.getByRole("textbox", { name: "6-qator: ularning qiymati" }));
    await user.type(screen.getByRole("textbox", { name: "6-qator: ularning qiymati" }), "4");
    await user.click(screen.getByRole("combobox", { name: "6-qator: bizdagi status" }));
    await user.click(await screen.findByRole("option", { name: "Sotildi" }));
    await user.click(save);
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("admin/carriers/1", { status_map: { ...DEFAULTS, "4": "sold" } }),
    );
    expect(await screen.findByText("Status lug'ati saqlandi — keyingi so'rovdan kuchga kiradi")).toBeInTheDocument();
  });

  it("⭐ so'rovlar: jurnal qatori; «Xatolar» filtri `only_errors`, «Natija» — `kind=status`", async () => {
    const user = userEvent.setup();
    open("/integrations/carriers/1?t=requests");
    const table = await screen.findByRole("table", { name: "So'rovlar" });
    expect(table).toHaveTextContent("POST /orderstatus/update");
    expect(table).toHaveTextContent("status qiymati noma'lum: delivered");
    expect(api.get).toHaveBeenCalledWith("admin/carriers/1/requests", { params: { page: 1, limit: 50 } });

    await user.click(screen.getByRole("radio", { name: "Xatolar 4" }));
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("admin/carriers/1/requests", {
        params: { page: 1, limit: 50, only_errors: "true" },
      }),
    );
    await user.click(screen.getByRole("radio", { name: "Natija (status)" }));
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("admin/carriers/1/requests", {
        params: { page: 1, limit: 50, kind: "status" },
      }),
    );
  });

  it("⭐ «Yangi kuryer yaratish» (sukut): kuryer obyekti bilan; telefon band — maydon ostida, qayta yuborilmaydi", async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValueOnce(httpError(400, { message: "Telefon band", data: { reason: "courier_phone_taken" } }));
    open("/integrations/connections?scope=carrier&new=1");
    const pick = await screen.findByRole("dialog", { name: "Yetkazuvchi qo'shish" });
    await user.click(within(pick).getByRole("button", { name: "Ular bizga ulanadi" }));
    const dialog = await screen.findByRole("dialog", { name: "Yetkazuvchi: ular bizga ulanadi" });
    expect(within(dialog).getByRole("radio", { name: "Yangi kuryer yaratish" })).toHaveAttribute("aria-checked", "true");
    await user.type(within(dialog).getByRole("textbox", { name: /Kompaniya nomi/ }), "Samarqand Ekspress");
    expect(within(dialog).getByRole("textbox", { name: /Kuryer ismi/ })).toHaveAttribute("placeholder", "Samarqand Ekspress kuryeri");
    await user.type(within(dialog).getByRole("textbox", { name: /Telefon/ }), "972140866");
    await user.type(within(dialog).getByRole("textbox", { name: /uyga/ }), "30000");
    await user.type(within(dialog).getByRole("textbox", { name: /markazga/ }), "25000");
    await user.click(within(dialog).getByRole("button", { name: "Yaratish va kalit olish" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "admin/carriers",
        { name: "Samarqand Ekspress", courier: { phone: "+998972140866", tariff_home: 30000, tariff_center: 25000 } },
        expect.objectContaining({ timeout: 30_000 }),
      ),
    );
    expect(await within(dialog).findByText("Bu telefon boshqa foydalanuvchida. Boshqa raqam kiriting.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Yaratish va kalit olish" })).toBeDisabled();
  });
});

describe("hamkor sahifasi", () => {
  it("⭐ status lug'ati: takroriy qiymat saqlanmaydi; tuzatilgach butun lug'at PATCH bilan", async () => {
    const user = userEvent.setup();
    api.patch.mockResolvedValue({ data: { statusCode: 200, data: {} } });
    open("/integrations/connections/partner-2?t=dictionary");
    const sold = await screen.findByRole("textbox", { name: "«Sotilgan»: ularning qiymati" });
    expect(sold).toHaveValue("5");
    const cancelled = screen.getByRole("textbox", { name: "«Bekor qilingan»: ularning qiymati" });
    await user.type(cancelled, "5");
    expect(screen.getAllByText(/Bu qiymat boshqa statusda ham bor/)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Saqlash" })).toBeDisabled();
    await user.clear(cancelled);
    await user.type(cancelled, "7");
    await user.click(screen.getByRole("button", { name: "Saqlash" }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("admin/partners/2", { status_map: { sold: "5", cancelled: "7" } }),
    );
  });

  it("⭐ hisob-kitob — moliya javob bermasa ogohlantirish, marketlar baribir, summalar «—»", async () => {
    open("/integrations/connections/partner-2?t=balance");
    expect(await screen.findByText("Moliya xizmati javob bermadi")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Marketlar balansi" });
    expect(table).toHaveTextContent("Uy jihozlari");
    expect(table).toHaveTextContent("Moda House (EM)");
  });

  it("⭐ sotuvchilar: bog'lanmagani tepada; «Yangi market yaratish» va «Mavjud marketga» — to'g'ri tana; 409 — o'z matni", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValueOnce({ data: { statusCode: 201, data: {} } });
    open("/integrations/connections/partner-2");
    // Marketplace sahifasi «Sotuvchilar» tabidan ochiladi.
    expect(await screen.findByRole("tab", { name: "Sotuvchilar", selected: true })).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "Sotuvchilar" });
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Uy jihozlari");
    expect(rows[1]).toHaveTextContent("Bog'lanmagan");

    await user.click(within(rows[1]).getByRole("button", { name: "Marketga bog'lash" }));
    let dialog = await screen.findByRole("dialog", { name: "Sotuvchini marketga bog'lash" });
    expect(within(dialog).getByRole("textbox", { name: /Sotuvchi ID/ })).toHaveValue("seller_1240");
    expect(within(dialog).getByRole("textbox", { name: /Market nomi/ })).toHaveValue("Uy jihozlari");
    await user.type(within(dialog).getByRole("textbox", { name: /Telefon/ }), "903001212");
    await user.click(within(dialog).getByRole("button", { name: "Bog'lash" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("admin/partners/2/markets", {
        mode: "create",
        external_seller_id: "seller_1240",
        name: "Uy jihozlari",
        phone: "+998903001212",
      }),
    );
    expect(await screen.findByText("Yangi market yaratildi va sotuvchiga bog'landi")).toBeInTheDocument();

    api.post.mockRejectedValueOnce(httpError(409, { message: "band", code: "PARTNER_MARKET_TAKEN" }));
    await user.click(screen.getByRole("button", { name: "Sotuvchini bog'lash" }));
    dialog = await screen.findByRole("dialog", { name: "Sotuvchini marketga bog'lash" });
    await user.type(within(dialog).getByRole("textbox", { name: /Sotuvchi ID/ }), "seller_77");
    await user.click(within(dialog).getByRole("radio", { name: "Mavjud marketga" }));
    await user.click(within(dialog).getByRole("combobox", { name: /Elchi marketi/ }));
    await user.click(await screen.findByRole("option", { name: "Texno Plus" }));
    await user.click(within(dialog).getByRole("button", { name: "Bog'lash" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenLastCalledWith("admin/partners/2/markets", {
        mode: "link",
        external_seller_id: "seller_77",
        elchi_market_id: "501",
      }),
    );
    expect(await within(dialog).findByText(/Bu market boshqa hamkorning sotuvchisiga bog'langan/)).toBeInTheDocument();
  });
});
