import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders } from "../../test/test-utils";

/**
 * INTEGRATSIYALAR — DIZAYN BO'SHLIQLARI (backend 5E-TECH/Elchi-Backend#843, 2026-12-06), haqiqiy UI orqali (`notify` /
 * `confirm` mock qilinmaydi):
 *  - sayt: «Yuborilmagan eski buyurtmalar» kartasi (son, navbatga qo'shish natijasi, 409 sabablari), filtr va
 *    «Oxirgi olingan buyurtmalar»;
 *  - 1-xil: «Posilkalar» tabi soni bilan va «Ulardagi posilkalar»;
 *  - 2-xil: sinov posilkasi (sinov rejimi o'chiq — tugma o'chiq; rad etish — xato matni; qabul — kuzatuv raqami),
 *    «Oqim» chizig'i, «Sozlamalar» (kalitsiz PATCH);
 *  - hamkorlar: «Bugun kelgan» / «Yo'lda» — `null` bo'lsa «—».
 */

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("../../shared/api/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../shared/api/api")>();
  return { ...original, api: { ...original.api, get: api.get, post: api.post, patch: api.patch } };
});

import ConnectionsPage from "./ConnectionsPage";
import ConnectionPage from "./ConnectionPage";
import CarrierPage from "./carrier/CarrierPage";
import Carrier2NewPage from "./carrier2/Carrier2NewPage";
import { SiteSyncEvents } from "./sites/SiteSyncEvents";
import { SiteOrdersCard } from "./sites/SiteOrdersCard";

const ok = (data: unknown) => Promise.resolve({ data: { statusCode: 200, message: "ok", data } });

const httpError = (status: number, body: Record<string, unknown>) => {
  const error = new AxiosError("Request failed");
  error.response = { status, statusText: "", headers: {}, config: { headers: new AxiosHeaders() }, data: { statusCode: status, ...body } };
  return error;
};

const SUPERADMIN = { role: { id: "1", role: "superadmin", region: null, name: "SA" } } as never;

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.patch.mockReset();
});

/* ─────────────────────────── Sayt ─────────────────────────── */

const failedRow = (id: string, order: string) => ({
  id,
  order_id: order,
  external_order_id: `LS-${order}`,
  action: "sold",
  external_status: "completed",
  status: "permanently_failed",
  attempts: 4,
  max_attempts: 4,
  last_error: "HTTP 401: kalit eskirgan",
  order: { id: order, order_number: order, customer_name: "Rasulov A.", customer_phone: "+998904122210" },
});

const neverRow = (order: string, extra: Record<string, unknown> = {}) => ({
  id: null,
  order_id: order,
  external_order_id: `LS-${order}`,
  action: "sold",
  new_status: "paid",
  external_status: "completed",
  status: "never_sent",
  attempts: 0,
  max_attempts: 0,
  would_send: true,
  skip_reason: null,
  order: { id: order, order_number: order, customer_name: "Nazarova G.", customer_phone: "+998907771122" },
  ...extra,
});

const syncEvents = (neverSent: number | null) => (url: string, config?: { params?: Record<string, unknown> }) => {
  if (url !== "integrations/7/sync-events") return ok([]);
  const counts = { all: 124, delivered: 118, failed: 3, queued: 3, never_sent: neverSent };
  if (config?.params?.status === "never_sent") {
    return ok({
      items: [neverRow("58011"), neverRow("57990", { action: "canceled", external_status: "cancelled", would_send: false, skip_reason: "action_off" })],
      counts,
      blocked_reason: null,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });
  }
  return ok({ items: [failedRow("12", "58213")], counts, meta: { page: 1, limit: 20, total: 1, totalPages: 1 } });
};

const renderSync = (props: Partial<Parameters<typeof SiteSyncEvents>[0]> = {}) =>
  renderWithProviders(
    <SiteSyncEvents site={{ id: "7", name: "Lidershop", is_active: true }} filter="all" onFilter={vi.fn()} syncOn onOpenSettings={vi.fn()} {...props} />,
    { preloadedState: SUPERADMIN },
  );

describe("sayt — «Yuborilmagan eski buyurtmalar»", () => {
  it("⭐ son kartada va filtrda; «37 tasini navbatga qo'shish» → tasdiq → POST enqueue → natija (qo'yildi, o'tkazildi)", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation(syncEvents(37));
    api.post.mockResolvedValue({
      data: { statusCode: 200, data: { queued: 35, skipped: { action_off: 2, no_stage: 0, already_queued: 0 }, remaining: 0, limit: 1000 } },
    });
    const onFilter = vi.fn();
    renderSync({ onFilter });

    const card = await screen.findByRole("region", { name: "Yuborilmagan eski buyurtmalar" });
    expect(card).toHaveTextContent("37 ta buyurtma sotilgan yoki bekor qilingan, lekin saytga hech qachon yuborilmagan.");
    expect(screen.getByRole("radio", { name: /Yuborilmagan eski\s*37/ })).toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: "Ro'yxatni ko'rish" }));
    expect(onFilter).toHaveBeenCalledWith("never_sent");

    await user.click(within(card).getByRole("button", { name: "37 tasini navbatga qo'shish" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Eski buyurtmalarni navbatga qo'shasizmi?" });
    expect(confirm).toHaveTextContent("«Lidershop»");
    expect(api.post).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Navbatga qo'shish" }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith("integrations/7/sync/never-sent/enqueue", {}));
    expect(await screen.findByText("35 ta buyurtma navbatga qo'shildi")).toBeInTheDocument();
    expect(screen.getByText(/2 tasi o'tkazildi — bu hodisa saytga yuborilmaydi/)).toBeInTheDocument();
  });

  it.each([
    ["busy", "Shu sayt uchun eski buyurtmalar hozir navbatga qo'yilmoqda — biroz kutib qayta urinib ko'ring."],
    ["disabled", "Saytga status yuborish o'chiq — avval Sozlamalarda «Status yuborish»ni yoqing."],
    ["no_endpoint", "Saytning status yo'li sozlanmagan — avval Sozlamalarda status yo'lini kiriting."],
    ["inactive", "Ulanish o'chiq (to'xtatilgan) — avval ulanishni yoqing."],
  ])("409 `%s` — o'zbekcha sabab", async (reason, text) => {
    const user = userEvent.setup();
    api.get.mockImplementation(syncEvents(5));
    api.post.mockRejectedValue(httpError(409, { message: "conflict", data: { reason } }));
    renderSync();
    const card = await screen.findByRole("region", { name: "Yuborilmagan eski buyurtmalar" });
    await user.click(within(card).getByRole("button", { name: "5 tasini navbatga qo'shish" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Navbatga qo'shish" }));
    expect(await screen.findByText("Navbatga qo'shilmadi")).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("status yuborish o'chiq — tugma o'chiq va sababi kartada; so'rov ketmaydi", async () => {
    api.get.mockImplementation(syncEvents(4));
    renderSync({ syncOn: false });
    const card = await screen.findByRole("region", { name: "Yuborilmagan eski buyurtmalar" });
    expect(within(card).getByRole("button", { name: "4 tasini navbatga qo'shish" })).toBeDisabled();
    expect(card).toHaveTextContent("Saytga status yuborish o'chiq");
  });

  it("son noma'lum (`never_sent: null`) yoki 0 — karta yo'q", async () => {
    api.get.mockImplementation(syncEvents(null));
    const { unmount } = renderSync();
    await screen.findByRole("table", { name: "Saytga yuborilgan statuslar" });
    expect(screen.queryByRole("region", { name: "Yuborilmagan eski buyurtmalar" })).not.toBeInTheDocument();
    // Filtr sonsiz.
    expect(screen.getByRole("radio", { name: "Yuborilmagan eski" })).toBeInTheDocument();
    unmount();

    api.get.mockImplementation(syncEvents(0));
    renderSync();
    await screen.findByRole("table", { name: "Saytga yuborilgan statuslar" });
    expect(screen.queryByRole("region", { name: "Yuborilmagan eski buyurtmalar" })).not.toBeInTheDocument();
  });

  it("⭐ «Yuborilmagan eski» filtri: ?status=never_sent, qatorda nima ketishi va sababi, tanlov va «Qayta» yo'q", async () => {
    api.get.mockImplementation(syncEvents(37));
    renderSync({ filter: "never_sent" });
    const table = await screen.findByRole("table", { name: "Saytga yuborilgan statuslar" });
    expect(api.get).toHaveBeenCalledWith("integrations/7/sync-events", { params: { status: "never_sent", page: 1, limit: 20 } });
    expect(within(table).getAllByText("Yuborilmagan")).toHaveLength(2);
    expect(within(table).getByText("Navbatga qo'shilsa saytga ketadi")).toBeInTheDocument();
    expect(within(table).getByText("Bu hodisa saytga yuborilmaydi (Sozlamalarda o'chirilgan)")).toBeInTheDocument();
    expect(within(table).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /statusini qayta yuborish/ })).not.toBeInTheDocument();
    // Shu filtrda «Ro'yxatni ko'rish» kerak emas.
    const card = screen.getByRole("region", { name: "Yuborilmagan eski buyurtmalar" });
    expect(within(card).queryByRole("button", { name: "Ro'yxatni ko'rish" })).not.toBeInTheDocument();
  });
});

describe("sayt — «Oxirgi olingan buyurtmalar»", () => {
  const ORDERS = [
    {
      order_id: "58420",
      order_number: "58420",
      external_order_id: "LS-99812",
      status: "sold",
      total_price: 250000,
      created_at: "2026-12-06T09:00:00.000Z",
      sync: { action: "sold", external_status: "completed", status: "completed", attempts: 1, max_attempts: 4, last_error: null, synced_at: "2026-12-06T09:40:00.000Z" },
      order: { id: "58420", customer_name: "Karimov J.", customer_phone: "+998901234567" },
    },
    {
      order_id: "58213",
      order_number: "58213",
      external_order_id: "LS-99701",
      status: "sold",
      total_price: 320000,
      created_at: "2026-12-06T08:00:00.000Z",
      sync: { action: "sold", external_status: "completed", status: "permanently_failed", attempts: 4, max_attempts: 4, last_error: "HTTP 401", synced_at: null },
      order: null,
    },
    { order_id: "58180", order_number: "58180", external_order_id: "LS-99688", status: "received", total_price: 145000, created_at: null, sync: null, order: null },
  ];

  it("⭐ jadval: buyurtma + saytdagi raqam, mijoz, saytga (yetdi / yetmadi / —); «Hammasi» — 20 tadan sahifa", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) =>
      url === "integrations/7/orders"
        ? ok({ items: ORDERS, meta: { page: config?.params?.page ?? 1, limit: config?.params?.limit, total: 48, totalPages: 3 } })
        : ok([]),
    );
    renderWithProviders(<SiteOrdersCard siteId="7" />, { preloadedState: SUPERADMIN });
    const table = await screen.findByRole("table", { name: "Oxirgi olingan buyurtmalar" });
    expect(api.get).toHaveBeenCalledWith("integrations/7/orders", { params: { page: 1, limit: 5 } });
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("№58420");
    expect(rows[1]).toHaveTextContent("saytda LS-99812");
    expect(rows[1]).toHaveTextContent("Karimov J.");
    expect(rows[1]).toHaveTextContent(/completed ·/);
    expect(rows[2]).toHaveTextContent("yetmadi · 4 / 4");
    expect(rows[3]).toHaveTextContent("—");

    await user.click(screen.getByRole("button", { name: "Hammasi" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("integrations/7/orders", { params: { page: 1, limit: 20 } }));
    expect(await screen.findByRole("navigation", { name: /Sahifalar/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hammasi" })).not.toBeInTheDocument();
  });
});

/* ─────────────────────────── 1-xil yetkazuvchi ─────────────────────────── */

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

const kind = (count: number) => ({ count_24h: count, count_7d: count, errors_24h: 0, errors_7d: 0, last_request_at: null });

const PARCEL = {
  id: "58420",
  order_number: "EL-158420",
  status: "waiting",
  total_price: 250000,
  cod_amount: 200000,
  where_deliver: "address",
  customer: { name: "Karimov J.", phone_number: "+998901234567" },
  region: { id: "1", name: "Toshkent sh." },
  district: { id: "12", name: "Chilonzor" },
  market: { id: "9", name: "Moda House" },
  last_handover_at: "2026-12-05T09:12:00.000Z",
  created_at: "2026-12-04T10:00:00.000Z",
};

const carrierGet = (parcels: unknown) => (url: string) => {
  if (url === "admin/carriers") return ok([ACCOUNT]);
  if (url === "admin/carriers/1") return ok({ ...ACCOUNT, status_map: null, status_map_defaults: {}, parcels });
  if (url === "admin/carriers/1/activity")
    return ok({ kinds: { qr: kind(163), status: kind(0) }, total: kind(163), no_result_alert: true, no_result_alert_sent_on: "2026-12-06" });
  if (url === "admin/carriers/1/parcels") return ok({ items: [PARCEL], total: 167, page: 1, limit: 20, summary: parcels });
  if (url === "users/51")
    return ok({ id: "51", name: "Toshkent Pochta kuryeri", phone_number: "+998901112233", status: "active", role: "courier", branch: { id: "1", name: "Toshkent HQ" }, tariff_home: 30000, tariff_center: 30000 });
  if (url === "branches/hq") return ok({ id: "1", name: "Toshkent HQ", type: "HQ" });
  return ok([]);
};

const openCarrier = (route: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/integrations/carriers/:carrierId" element={<CarrierPage />} />
    </Routes>,
    { route, preloadedState: SUPERADMIN },
  );

describe("1-xil yetkazuvchi — «Posilkalar»", () => {
  const SUMMARY = { active: 163, cancelled_held: 4, total: 167, active_amount: 41200000 };

  it("⭐ tab soni, «Ulardagi posilkalar» qatori va ogohlantirishdagi «Ulardagi N posilka» → jadval", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation(carrierGet(SUMMARY));
    openCarrier("/integrations/carriers/1");

    const tab = await screen.findByRole("tab", { name: /Posilkalar/ });
    await waitFor(() => expect(tab).toHaveTextContent("167"));
    const held = await screen.findByText("Ulardagi posilkalar");
    expect(held.nextElementSibling).toHaveTextContent(/163 ta · 41\s200\s000/);

    await user.click(screen.getByRole("button", { name: "Ulardagi 167 posilka" }));
    const table = await screen.findByRole("table", { name: "Kompaniyadagi posilkalar" });
    expect(api.get).toHaveBeenCalledWith("admin/carriers/1/parcels", { params: { page: 1, limit: 20 } });
    expect(within(table).getByRole("link", { name: "№EL-158420" })).toHaveAttribute("href", "/orders/edit/58420");
    expect(table).toHaveTextContent("Karimov J.");
    expect(table).toHaveTextContent("Toshkent sh. · Chilonzor");
    expect(table).toHaveTextContent(/naqd 200\s000/);
    expect(screen.getByText(/bekor qilingan, qaytarilmagan: 4 ta/)).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Mijoz kutilmoqda" }));
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("admin/carriers/1/parcels", { params: { page: 1, limit: 20, status: "waiting_customer" } }),
    );
  });

  it("sanoq noma'lum (`parcels: null`) — tab sonsiz, qatorda «—», tugma yo'q", async () => {
    api.get.mockImplementation(carrierGet(null));
    openCarrier("/integrations/carriers/1");
    const held = await screen.findByText("Ulardagi posilkalar");
    await waitFor(() => expect(held.nextElementSibling).toHaveTextContent("—"));
    expect(screen.getByRole("tab", { name: "Posilkalar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ulardagi \d+ posilka/ })).not.toBeInTheDocument();
  });
});

/* ─────────────────────────── 2-xil yetkazuvchi ─────────────────────────── */

const FCARGO = {
  id: "20",
  name: "FCargo (LDG)",
  slug: "fcargo",
  role: "carrier",
  category: "cargo",
  type: "api",
  status: "active",
  is_active: true,
  market_id: null,
  base_url: "https://api.fcargo.uz/api/client/v1",
  dispatch_template: "ldg",
  has_api_key: true,
  has_webhook_secret: true,
  courier_user_id: "604",
  inbound_webhook_url: "https://api.elchipochta.uz/webhooks/fcargo",
  dispatch_config: {
    template: "ldg",
    tenant_domain: "elchi",
    sandbox: true,
    sandbox_api_url: "https://sandbox.fcargo.uz/api/client/v1",
    sender: { name: "Elchi Pochta", phone: "+998712000000", region_soato: "1726", district_soato: "1726269", address: "Chilonzor 9" },
    package_defaults: { weight_kg: 1, length_cm: 30, width_cm: 20, height_cm: 10, seats: 1 },
    payer_type: "sender",
    auto_dispatch: true,
    auto_retry: true,
  },
  readiness: [{ key: "api_key", ok: true }],
  linked_courier: { id: "604", name: "FCargo (LDG) kuryeri", tariff_home: 28000, tariff_center: 22000 },
  dispatch_summary: {
    sent_24h: 48,
    open: 131,
    delivered_7d: 212,
    failed: 0,
    queued: 0,
    flow: { days: 30, since: "2026-11-06T12:00:00.000Z", assigned: 124, sent: 120, accepted: 118, delivered: 90, cancelled: 8 },
  },
  total_synced_orders: 0,
  last_sync_at: null,
};

const dispatchGet = (row: Record<string, unknown>) => (url: string) => {
  if (url === "integrations") return ok({ items: [row], markets: [], meta: { total: 1 } });
  if (url === "integrations/20") return ok(row);
  if (url === "admin/partners") return ok([]);
  return ok([]);
};

const openDispatch = (route: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/integrations/connections/:connectionId" element={<ConnectionPage />} />
    </Routes>,
    { route, preloadedState: SUPERADMIN },
  );

describe("2-xil yetkazuvchi — sahifa", () => {
  it("⭐ «Oqim» chizig'i — 30 kun: biriktirildi → yuborildi → LDG qabul qildi → yetkazildi · bekor", async () => {
    api.get.mockImplementation(dispatchGet(FCARGO));
    openDispatch("/integrations/connections/integration-20");
    const flow = (await screen.findByText("Oqim · 30 kun:")).closest("p") as HTMLElement;
    expect(flow).toHaveTextContent("biriktirildi 124");
    expect(flow).toHaveTextContent("yuborildi 120");
    expect(flow).toHaveTextContent("LDG qabul qildi 118");
    expect(flow).toHaveTextContent("yetkazildi 90 · bekor 8");
    // Detal javobida oqim bor — alohida so'rov yo'q.
    expect(api.get).not.toHaveBeenCalledWith("integrations/20/dispatch-flow", expect.anything());
  });

  it("eski backend (`flow` yo'q) — `GET :id/dispatch-flow?days=30` dan", async () => {
    const summary = { ...FCARGO.dispatch_summary, flow: undefined };
    api.get.mockImplementation((url: string) =>
      url === "integrations/20/dispatch-flow"
        ? ok({ days: 30, since: null, assigned: 7, sent: 6, accepted: 5, delivered: 4, cancelled: 1 })
        : dispatchGet({ ...FCARGO, dispatch_summary: summary })(url),
    );
    openDispatch("/integrations/connections/integration-20");
    const flow = (await screen.findByText("Oqim · 30 kun:")).closest("p") as HTMLElement;
    expect(flow).toHaveTextContent("biriktirildi 7");
    expect(api.get).toHaveBeenCalledWith("integrations/20/dispatch-flow", { params: { days: 30 } });
  });

  it("⭐ «Ulanishni tekshirish» — saqlangan ulanish bilan sinov; kompaniya rad etsa (200, ok:false) — xato matni", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation(dispatchGet(FCARGO));
    api.post.mockResolvedValue({
      data: {
        statusCode: 200,
        data: {
          ok: false,
          http_status: 422,
          tracking_number: null,
          external_ref: null,
          provider_status: null,
          response_excerpt: '{"success":false,"message":"receiver.phone invalid"}',
          error: "LDG: receiver.phone noto'g'ri",
          template: "ldg",
          sandbox: true,
          request: { method: "POST", url: "https://sandbox.fcargo.uz/api/client/v1/orders", body: {} },
        },
      },
    });
    openDispatch("/integrations/connections/integration-20");
    await user.click(await screen.findByRole("button", { name: "Ulanishni tekshirish" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("integrations/20/dispatch/test", {}, expect.objectContaining({ timeout: 45_000 })));
    const dialog = await screen.findByRole("dialog", { name: "Sinov posilkasi" });
    expect(await within(dialog).findByText("«FCargo (LDG)» sinov posilkasini rad etdi")).toBeInTheDocument();
    expect(within(dialog).getByText("LDG: receiver.phone noto'g'ri")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("POST https://sandbox.fcargo.uz/api/client/v1/orders");
  });

  it("sinov rejimi o'chiq — «Ulanishni tekshirish» o'chiq va izoh", async () => {
    api.get.mockImplementation(dispatchGet({ ...FCARGO, dispatch_config: { ...FCARGO.dispatch_config, sandbox: false } }));
    openDispatch("/integrations/connections/integration-20");
    const button = await screen.findByRole("button", { name: "Ulanishni tekshirish" });
    expect(button).toBeDisabled();
    expect(screen.getByText("Sinov posilkasi faqat sinov rejimida yuboriladi — «Sinov rejimi»ni yoqing.")).toBeInTheDocument();
  });

  it("⭐ «Tahrirlash» → «Sozlamalar»: kalit bo'sh — PATCH'da `api_key` YO'Q; yangi kalit kiritilsa — yuboriladi", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation(dispatchGet(FCARGO));
    api.patch.mockResolvedValue({ data: { statusCode: 200, data: FCARGO } });
    openDispatch("/integrations/connections/integration-20");

    await user.click(await screen.findByRole("button", { name: "Tahrirlash" }));
    expect(await screen.findByRole("tab", { name: "Sozlamalar", selected: true })).toBeInTheDocument();
    const name = await screen.findByRole("textbox", { name: /^Nomi/ });
    expect(name).toHaveValue("FCargo (LDG)");
    expect(screen.getByRole("textbox", { name: /Tenant domeni/ })).toHaveValue("elchi");
    // Webhook sekreti bu yerda ko'rsatilmaydi.
    expect(screen.queryByText(/whsec_/)).not.toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Saqlash" });
    expect(save).toBeDisabled();

    await user.clear(name);
    await user.type(name, "FCargo");
    await user.click(save);
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    const [url, payload] = api.patch.mock.calls[0];
    expect(url).toBe("integrations/20");
    expect(payload).not.toHaveProperty("api_key");
    expect(payload).toMatchObject({
      name: "FCargo",
      dispatch_config: {
        tenant_domain: "elchi",
        sandbox: true,
        sandbox_api_url: "https://sandbox.fcargo.uz/api/client/v1",
        sender: { name: "Elchi Pochta", phone: "+998712000000", region_soato: "1726", district_soato: "1726269", address: "Chilonzor 9" },
        payer_type: "sender",
      },
    });
    // Avtomatik jo'natish / qayta urinish va shablon bu formadan yuborilmaydi.
    expect(payload.dispatch_config).not.toHaveProperty("auto_dispatch");
    expect(payload.dispatch_config).not.toHaveProperty("template");
    expect(await screen.findByText("Sozlamalar saqlandi")).toBeInTheDocument();

    await user.type(await screen.findByLabelText(/API kalit/), "new-key-2");
    await user.click(screen.getByRole("button", { name: "Saqlash" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(2));
    expect(api.patch.mock.calls[1][1]).toMatchObject({ api_key: "new-key-2" });
  });
});

describe("2-xil yetkazuvchi — yaratish formasida sinov posilkasi", () => {
  const openForm = () =>
    renderWithProviders(
      <Routes>
        <Route path="/integrations/carriers/new" element={<Carrier2NewPage />} />
      </Routes>,
      { route: "/integrations/carriers/new", preloadedState: SUPERADMIN },
    );

  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("button", { name: /Elchi standarti/ }));
    await user.type(screen.getByRole("textbox", { name: /^Nomi/ }), "Shahar Ekspress");
    await user.type(screen.getByRole("textbox", { name: /API manzili/ }), "https://api.shahar.uz");
    await user.type(screen.getByLabelText(/API kalit/), "secret-key-1");
    await user.type(screen.getByRole("textbox", { name: /^Ism/ }), "Elchi Pochta");
    await user.type(screen.getAllByRole("textbox", { name: /^Telefon/ })[0], "712000000");
  };

  beforeEach(() => {
    api.get.mockImplementation((url: string) => (url === "branches/hq" ? ok({ id: "1", name: "Toshkent HQ" }) : ok([])));
  });

  it("⭐ sinov rejimi o'chiq — tugma o'chiq va izoh; yoqilib manzil kiritilgach — formadan sinov (kuryer va lug'atsiz), kuzatuv raqami", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue({
      data: {
        statusCode: 200,
        data: {
          ok: true,
          http_status: 201,
          tracking_number: "FC-778812",
          external_ref: "9912",
          provider_status: "CREATED",
          response_excerpt: '{"success":true}',
          error: null,
          template: "elchi_standard",
          sandbox: true,
          request: { method: "POST", url: "https://test-api.shahar.uz/orders", body: { external_id: "elchi-test-1" } },
        },
      },
    });
    openForm();
    await fill(user);

    const test = screen.getByRole("button", { name: "Sinov posilkasi bilan tekshirish" });
    expect(test).toBeDisabled();
    expect(screen.getByText("Sinov posilkasi faqat sinov rejimida yuboriladi — «Sinov rejimi»ni yoqing.")).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: /Sinov rejimi/ }));
    expect(test).toBeDisabled();
    expect(screen.getByText(/Sinov serveri manzilini kiriting/)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: /Sinov serveri/ }), "https://test-api.shahar.uz");
    expect(test).toBeEnabled();

    await user.click(test);
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const [url, payload, config] = api.post.mock.calls[0];
    expect(url).toBe("integrations/dispatch/test");
    expect(config).toMatchObject({ timeout: 45_000 });
    expect(payload).toMatchObject({
      name: "Shahar Ekspress",
      role: "carrier",
      base_url: "https://api.shahar.uz",
      api_key: "secret-key-1",
      dispatch_config: { template: "elchi_standard", sandbox: true, sandbox_api_url: "https://test-api.shahar.uz" },
    });
    expect(payload).not.toHaveProperty("courier");
    expect(payload).not.toHaveProperty("inbound_status_mapping");

    const dialog = await screen.findByRole("dialog", { name: "Sinov posilkasi" });
    expect(await within(dialog).findByText("«Shahar Ekspress» sinov posilkasini qabul qildi")).toBeInTheDocument();
    expect(within(dialog).getByText("FC-778812")).toBeInTheDocument();
    expect(within(dialog).getByText("CREATED")).toBeInTheDocument();
    // Ulanish yaratilmadi.
    expect(api.post).not.toHaveBeenCalledWith("integrations", expect.anything());
  });

  it("backend 400 (masalan SOATO yo'q) — oynada o'zbekcha matn", async () => {
    const user = userEvent.setup();
    const message = "Jo'natuvchi telefoni va viloyat / tuman SOATO kodi kerak — sinov posilkasi jo'natuvchining o'z manziliga yuboriladi";
    api.post.mockRejectedValue(httpError(400, { message }));
    openForm();
    await fill(user);
    await user.click(screen.getByRole("switch", { name: /Sinov rejimi/ }));
    await user.type(screen.getByRole("textbox", { name: /Sinov serveri/ }), "https://test-api.shahar.uz");
    await user.click(screen.getByRole("button", { name: "Sinov posilkasi bilan tekshirish" }));
    const dialog = await screen.findByRole("dialog", { name: "Sinov posilkasi" });
    expect(await within(dialog).findByText("Sinov posilkasi yuborilmadi")).toBeInTheDocument();
    expect(within(dialog).getByText(message)).toBeInTheDocument();
  });
});

/* ─────────────────────────── Hamkorlar ─────────────────────────── */

describe("hamkorlar — «Bugun kelgan» / «Yo'lda»", () => {
  const PARTNERS = [
    { id: "1", name: "Beepost", kind: "delivery_service", webhook_url: "https://bee.uz/hook", is_active: true, createdAt: "2026-10-02T10:00:00.000Z", webhooks: { pending: 0, failed: 2, completed: 10, last_delivered_at: null }, parcels: { today: 86, in_transit: 412, awaiting_intake: 3 } },
    { id: "3", name: "Tez Yetkaz", kind: "delivery_service", webhook_url: "https://tez.uz/hook", is_active: true, createdAt: "2026-10-02T10:00:00.000Z", webhooks: { pending: 0, failed: 0, completed: 1, last_delivered_at: null }, parcels: null },
    { id: "2", name: "Elchi Marketplace", kind: "marketplace", webhook_url: "https://em.uz/hook", is_active: true, createdAt: "2026-11-01T10:00:00.000Z", webhooks: { pending: 0, failed: 0, completed: 12, last_delivered_at: null }, parcels: { today: 142, in_transit: 388, awaiting_intake: 4 } },
  ];
  const SELLERS = [
    { ref_id: "10", external_seller_id: "seller_1240", seller_name: "Uy jihozlari", elchi_market_id: "900", market_status: "missing", market_name: null, today: null, in_transit: null, awaiting_intake: null },
    { ref_id: "11", external_seller_id: "seller_1182", seller_name: "Moda House", elchi_market_id: "500", market_status: "linked", market_name: "Moda House (EM)", today: 21, in_transit: 64, awaiting_intake: 0 },
  ];
  const partnersGet = (url: string) => {
    if (url === "admin/partners") return ok(PARTNERS);
    if (url === "integrations") return ok({ items: [], markets: [], meta: { total: 0 } });
    if (/^admin\/partners\/\d+\/markets$/.test(url)) return ok(SELLERS);
    if (/^admin\/partners\/\d+\/balance$/.test(url))
      return ok({ finance_available: false, totals: { markets: 2, we_owe: null, they_owe: null, net: null, last_payment_at: null }, markets: [] });
    return ok([]);
  };
  /** KPI kartasining qiymati (`[data-stat-value]`) — yorliq bo'yicha. */
  const kpiValue = (label: string) => {
    const card = screen
      .getAllByText(label)
      .map((el) => el.closest("div, button"))
      .find((root) => root?.querySelector("[data-stat-value]"));
    return card?.querySelector("[data-stat-value]") as HTMLElement;
  };
  const open = (route: string) =>
    renderWithProviders(
      <Routes>
        <Route path="/integrations/connections" element={<ConnectionsPage />} />
        <Route path="/integrations/connections/:connectionId" element={<ConnectionPage />} />
      </Routes>,
      { route, preloadedState: SUPERADMIN },
    );

  it("⭐ ro'yxat: Beepost 86 / 412, sanoq noma'lum hamkorda «—»", async () => {
    api.get.mockImplementation(partnersGet);
    open("/integrations/connections?scope=delivery");
    const table = await screen.findByRole("table", { name: "Biz yetkazamiz: hamkorlar" });
    const headers = within(table).getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual(expect.arrayContaining(["Bugun kelgan", "Yo'lda", "Xabar yetkazildi · 24 soat"]));
    const beepost = within(table).getByRole("link", { name: "Beepost" }).closest("tr") as HTMLElement;
    expect(beepost).toHaveTextContent("86");
    expect(beepost).toHaveTextContent("412");
    const tez = within(table).getByRole("link", { name: "Tez Yetkaz" }).closest("tr") as HTMLElement;
    const cells = within(tez).getAllByRole("cell");
    expect(cells[1]).toHaveTextContent("—");
    expect(cells[2]).toHaveTextContent("—");
  });

  it("⭐ hamkor sahifasi KPI: «Bugun kelgan», «Yo'lda»; null — «—»", async () => {
    api.get.mockImplementation(partnersGet);
    const { unmount } = open("/integrations/connections/partner-1?t=shipments");
    await screen.findAllByText("Bugun kelgan");
    expect(kpiValue("Bugun kelgan")).toHaveTextContent("86");
    expect(kpiValue("Yo'lda")).toHaveTextContent("412");
    expect(screen.getByText("Biz ularga berishimiz kerak")).toBeInTheDocument();
    expect(kpiValue("Yetmagan xabarlar")).toHaveTextContent("2");
    unmount();

    open("/integrations/connections/partner-3?t=shipments");
    await screen.findAllByText("Bugun kelgan");
    expect(kpiValue("Bugun kelgan")).toHaveTextContent("—");
    expect(kpiValue("Yo'lda")).toHaveTextContent("—");
  });

  it("⭐ marketplace: sotuvchilar jadvalida «Bugun» (null — «—»), KPI «Bog'lanmagan sotuvchi»", async () => {
    api.get.mockImplementation(partnersGet);
    open("/integrations/connections/partner-2");
    const table = await screen.findByRole("table", { name: "Sotuvchilar" });
    const rows = within(table).getAllByRole("row");
    expect(within(rows[0]).getByRole("columnheader", { name: "Bugun" })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent("Uy jihozlari");
    expect(rows[1]).toHaveTextContent("—");
    expect(rows[2]).toHaveTextContent("21");
    await waitFor(() => expect(kpiValue("Bog'lanmagan sotuvchi")).toHaveTextContent("1"));
    expect(kpiValue("Bugun kelgan")).toHaveTextContent("142");
    expect(kpiValue("Sotuvchilar")).toHaveTextContent("2");
  });
});
