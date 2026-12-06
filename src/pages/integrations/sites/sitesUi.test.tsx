import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "../../../test/test-utils";
import ConnectionsPage from "../ConnectionsPage";
import { SiteSyncEvents } from "./SiteSyncEvents";
import { SiteTestDialog } from "./SiteTestDialog";
import SiteCreatePage from "./SiteCreatePage";
import type { Integration } from "../../../entities/integrations";

/**
 * «SAYTLAR» — ekranlar (maket `*-integrations-sites`, `*-site-sync`, `*-site-test`, `*-site-new`): konsol tabi,
 * «Status yuborish» jadvalidagi tanlash va qayta yuborish, tekshiruv oynasi qadamlari va sayt ulash formasi.
 */

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("../../../shared/api/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../shared/api/api")>();
  return { ...original, api: { ...original.api, get: api.get, post: api.post, patch: api.patch } };
});

const ok = (data: unknown) => Promise.resolve({ data: { statusCode: 200, message: "ok", data } });

const SITE = {
  id: "7",
  name: "Lidershop",
  slug: "lidershop",
  type: "api",
  role: "source",
  category: "site",
  status: "active",
  is_active: true,
  base_url: "https://api.lidershop.uz",
  api_url: "https://api.lidershop.uz",
  auth_type: "api_key",
  market_id: "3949",
  field_mapping: { id_field: "id", qr_code_field: "qrCode" },
  status_mapping: { sold: "completed", canceled: "cancelled", rollback: "returned", waiting: "pending" },
  status_sync_config: { enabled: true, external_update: { endpoint: "/orderstatus/update", method: "POST" } },
  total_synced_orders: 90,
  last_sync_at: "2026-12-03T09:00:00.000Z",
  imported_orders: { total: 1208, today: 31, last_at: "2026-12-03T09:32:00.000Z" },
  createdAt: "2026-11-24T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
} as unknown as Integration;

describe("⭐ konsol — «Saytlar» tabi", () => {
  beforeEach(() => {
    api.get.mockReset();
    api.get.mockImplementation((url: string) => {
      if (url === "integrations") {
        return ok({
          items: [
            SITE,
            { ...SITE, id: "8", name: "Uzum", slug: "uzum", category: "marketplace" },
            { ...SITE, id: "9", name: "FCargo", slug: "fcargo", role: "carrier", category: "cargo", market_id: null },
          ],
          markets: [{ id: "3949", name: "Lidershop market" }],
          meta: { total: 3 },
        });
      }
      if (url === "integrations/metrics") {
        return ok({
          window_hours: 24,
          totals: { events: 90, failed: 3, queued: 0 },
          connections: [{ uid: "integration:7", kind: "integration", id: "7", events: 90, delivered: 87, failed: 3, queued: 0, success_rate: 96.7, avg_ms: null, last_event_at: null }],
        });
      }
      return ok([]);
    });
  });

  it("Saytlar tabi; faqat `category: site` — marketplace va yetkazuvchi boshqa tablarda", async () => {
    renderWithProviders(<ConnectionsPage />, { route: "/integrations/connections?scope=site" });

    expect(await screen.findByRole("tab", { name: /Saytlar/ })).toHaveAttribute("aria-selected", "true");
    const table = await screen.findByRole("table", { name: "Saytlar ro'yxati" });
    expect(within(table).getByRole("link", { name: "Lidershop" })).toHaveAttribute("href", "/integrations/sites/7");
    expect(within(table).getByText("Lidershop market")).toBeInTheDocument();
    expect(within(table).queryByText("Uzum")).not.toBeInTheDocument();
    expect(within(table).queryByText("FCargo")).not.toBeInTheDocument();
    // 24 soat: 3 ta yetmadi (danger) + yuborilganlar soni; buyurtmalar: bugun · jami.
    expect(within(table).getByText("3 ta yetmadi")).toBeInTheDocument();
    expect(within(table).getByText("87 ta yuborildi")).toBeInTheDocument();
    expect(within(table).getByText("bugun · jami 1 208")).toBeInTheDocument();
    // Sarlavha amallari: monitor (yetmagan soni bilan), hujjat, asosiy «Sayt ulash».
    expect(screen.getByRole("link", { name: /Status monitori/ })).toHaveAttribute("href", "/integrations/sites/monitor");
    expect(screen.getByRole("button", { name: "Saytlar uchun hujjat" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sayt ulash" })).toBeInTheDocument();
  });

  it("eski marketplace integratsiyasi (sayt emas) — «Umumiy» dagi «Boshqa ulanishlar» da, saytlar u yerda yo'q", async () => {
    renderWithProviders(<ConnectionsPage />, { route: "/integrations/connections" });
    const others = await screen.findByRole("list", { name: "Boshqa ulanishlar" });
    expect(within(others).getByRole("link", { name: "Uzum" })).toBeInTheDocument();
    expect(within(others).queryByRole("link", { name: "Lidershop" })).not.toBeInTheDocument();
  });

  it("«Saytlar uchun hujjat» — ochiq havola va tarkib", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ConnectionsPage />, { route: "/integrations/connections?scope=site" });
    await user.click(await screen.findByRole("button", { name: "Saytlar uchun hujjat" }));
    const dialog = await screen.findByRole("dialog", { name: "Saytlar uchun hujjat" });
    expect(within(dialog).getByText(/\/docs\/sayt-integratsiyasi\.html$/)).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Hujjatni ochish" })).toHaveAttribute(
      "href",
      expect.stringMatching(/\/docs\/sayt-integratsiyasi\.html$/),
    );
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(8);
  });
});

const failedRow = (id: string, order: string, extra: Record<string, unknown> = {}) => ({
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
  ...extra,
});

describe("⭐ «Status yuborish» tabi — tanlash va qayta yuborish", () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    api.get.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === "integrations/7/sync-events") {
        const items =
          config?.params?.status === "delivered"
            ? [failedRow("20", "58300", { status: "completed", last_error: null, synced_at: "2026-12-03T09:40:00.000Z" })]
            : [
                failedRow("12", "58213"),
                failedRow("13", "58190", { action: "canceled", external_status: "cancelled", last_error: "HTTP 404" }),
                failedRow("14", "58100", { status: "pending", action: "waiting", attempts: 1 }),
              ];
        return ok({ items, counts: { all: 124, delivered: 118, failed: 3, queued: 3 }, meta: { page: 1, limit: 20, total: items.length, totalPages: 1 } });
      }
      return ok([]);
    });
    api.post.mockImplementation((url: string) =>
      url === "integrations/7/retry-many" ? ok({ requeued: 2, skipped: 0 }) : ok({ requeued: 1 }),
    );
  });

  const renderTab = (filter: "all" | "failed" | "delivered" = "all", onFilter = vi.fn()) =>
    renderWithProviders(
      <SiteSyncEvents site={{ id: "7", name: "Lidershop" }} filter={filter} onFilter={onFilter} syncOn onOpenSettings={vi.fn()} />,
    );

  it("filtrlar sonlari bilan; navbatdagi qator tanlanmaydi", async () => {
    const onFilter = vi.fn();
    renderTab("all", onFilter);
    const table = await screen.findByRole("table", { name: "Saytga yuborilgan statuslar" });
    expect(within(table).getByText("HTTP 401: kalit eskirgan")).toBeInTheDocument();
    expect(within(table).getByText("HTTP 404")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Yetmadi\s*3/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "№58100: qayta yuborish shart emas" })).toBeDisabled();

    fireEvent.click(screen.getByRole("radio", { name: /Yetdi\s*118/ }));
    expect(onFilter).toHaveBeenCalledWith("delivered");
  });

  it("⭐ tanlanganlar → tasdiq → POST retry-many { queue_ids }", async () => {
    const user = userEvent.setup();
    renderTab();
    await screen.findByRole("table", { name: "Saytga yuborilgan statuslar" });

    const retrySelected = screen.getByRole("button", { name: /Tanlanganlarni qayta yuborish/ });
    expect(retrySelected).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "№58213 ni tanlash" }));
    await user.click(screen.getByRole("checkbox", { name: "№58190 ni tanlash" }));
    expect(retrySelected).toHaveTextContent("Tanlanganlarni qayta yuborish (2)");
    await user.click(retrySelected);

    const confirm = await screen.findByRole("alertdialog", { name: "Yetmagan statuslarni qayta yuborasizmi?" });
    expect(api.post).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Qayta yuborish" }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith("integrations/7/retry-many", { queue_ids: ["12", "13"] }));
    expect(await screen.findByText("2 ta status qayta navbatga qo'yildi")).toBeInTheDocument();
  });

  it("bitta qator «Qayta» — darhol POST retry { queue_id }", async () => {
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole("button", { name: "№58213 statusini qayta yuborish" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("integrations/7/retry", { queue_id: "12" }));
  });

  it("«Hammasini qayta yuborish» — tasdiqdan keyin POST retry {}", async () => {
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole("button", { name: "Hammasini qayta yuborish" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("(3 ta)");
    await user.click(within(confirm).getByRole("button", { name: "Qayta yuborish" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("integrations/7/retry", {}));
  });

  it("filtr so'rovga ketadi (?status=delivered)", async () => {
    renderTab("delivered");
    await screen.findByText(/Yetdi ·/);
    expect(api.get).toHaveBeenCalledWith("integrations/7/sync-events", { params: { status: "delivered", page: 1, limit: 20 } });
  });
});

describe("⭐ «Ulanishni tekshirish» oynasi", () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    api.patch.mockReset();
    api.get.mockImplementation(() => ok([]));
    api.patch.mockImplementation(() => ok({}));
    api.post.mockImplementation((url: string) => {
      if (url === "integrations/7/healthcheck") return ok({ ok: true, status: 200, response_time_ms: 180 });
      if (url === "integrations/lidershop/search-by-qr") {
        return ok({
          integration: {},
          request: {},
          raw: {},
          data: { success: true, data: { id: 104233, qrCode: "ADS-104233", full_name: "Aliyev Vali", phone: "998901234567", district: 1726266, total_price: 250000 } },
        });
      }
      if (url === "integrations/7/status-test") {
        return ok({
          ok: false,
          request: { method: "POST", endpoint: "https://api.lidershop.uz/orderstatus/update", body: { order_id: 104233, status: "pending" } },
          error: "HTTP 404: Not Found",
          response: null,
        });
      }
      return ok({});
    });
  });

  it("kirish avtomatik → QR → ID to'ldiriladi → status yiqiladi → «Saqlash (status yuborish o'chiq)» PATCH enabled=false", async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    renderWithProviders(<SiteTestDialog open site={SITE} mode="create" onClose={vi.fn()} onBack={vi.fn()} onDone={onDone} />);

    const dialog = await screen.findByRole("dialog", { name: "Lidershop: ulanishni tekshirish" });
    await waitFor(() => expect(within(dialog).getByTestId("site-test-auth")).toHaveAttribute("data-state", "ok"));
    expect(within(dialog).getByText("Kalit qabul qilindi · 180 ms")).toBeInTheDocument();

    await user.type(within(dialog).getByRole("textbox", { name: "QR kod" }), "ADS-104233");
    await user.click(within(dialog).getByRole("button", { name: "Qidirish" }));
    await waitFor(() => expect(within(dialog).getByTestId("site-test-qr")).toHaveAttribute("data-state", "ok"));
    expect(api.post).toHaveBeenCalledWith("integrations/lidershop/search-by-qr", { qr_code: "ADS-104233", endpoint: "/qrorder/find" });
    expect(within(dialog).getByText("Aliyev Vali")).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "Saytdagi buyurtma ID" })).toHaveValue("104233");

    await user.click(within(dialog).getByRole("button", { name: "«Kutilmoqda» yuborib ko'rish" }));
    await waitFor(() => expect(within(dialog).getByTestId("site-test-status")).toHaveAttribute("data-state", "fail"));
    expect(api.post).toHaveBeenCalledWith("integrations/7/status-test", { external_order_id: "104233", action: "waiting" });
    expect(within(dialog).getByText("Buyurtma olish ishlaydi, status yuborish ishlamaydi")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Saqlash (status yuborish o'chiq)" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("integrations/7", { status_sync_config: { enabled: false } }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it("status yo'li yo'q — 3-qadam o'tkaziladi, pastda oddiy «Saqlash»", async () => {
    renderWithProviders(
      <SiteTestDialog open site={{ ...SITE, status_sync_config: { enabled: false } } as Integration} mode="create" onClose={vi.fn()} onBack={vi.fn()} onDone={vi.fn()} />,
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("site-test-status")).toHaveAttribute("data-state", "skip");
    expect(within(dialog).getByRole("button", { name: "Saqlash" })).toBeInTheDocument();
  });
});

describe("⭐ sayt ulash formasi", () => {
  const Probe = () => {
    const { pathname, search } = useLocation();
    return <p data-testid="where">{`${pathname}${search}`}</p>;
  };

  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    api.get.mockImplementation((url: string) => (url === "markets" ? ok({ items: [{ id: 12, name: "Adosh market" }] }) : ok([])));
    api.post.mockImplementation((url: string) => {
      if (url === "integrations") return Promise.resolve({ data: { statusCode: 201, data: { ...SITE, id: "21", name: "Adosh", slug: "adosh" } } });
      if (url === "integrations/21/healthcheck") return ok({ ok: true, status: 200, response_time_ms: 90 });
      return ok({});
    });
  });

  it("majburiy maydonlarsiz saqlanmaydi; to'ldirilgach POST /integrations va tekshiruv oynasi", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/integrations/sites/new" element={<SiteCreatePage />} />
        <Route path="/integrations/sites/:id" element={<Probe />} />
      </Routes>,
      { route: "/integrations/sites/new" },
    );

    await user.click(await screen.findByRole("button", { name: "Tekshirish va saqlash" }));
    expect(await screen.findByText("Formada xato bor: qizil bilan belgilangan kataklarni tuzating.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalledWith("integrations", expect.anything());

    await user.type(screen.getByRole("textbox", { name: /Sayt nomi/ }), "Adosh");
    expect(screen.getByRole("textbox", { name: /Texnik nom/ })).toHaveValue("adosh");
    await user.type(screen.getByRole("textbox", { name: /Sayt API manzili/ }), "https://adosh.uz/api");
    await user.click(screen.getByRole("combobox", { name: /Market/ }));
    await user.click(await screen.findByRole("option", { name: "Adosh market" }));

    // Namuna maydonlar bilan birga yangilanadi.
    expect(screen.getByText(/POST https:\/\/adosh\.uz\/api\/orderstatus\/update/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tekshirish va saqlash" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "integrations",
        expect.objectContaining({ name: "Adosh", slug: "adosh", role: "source", category: "site", market_id: "12", base_url: "https://adosh.uz/api" }),
      ),
    );
    expect(await screen.findByRole("dialog", { name: "Adosh: ulanishni tekshirish" })).toBeInTheDocument();
  });
});
