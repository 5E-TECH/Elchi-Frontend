import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import ExternalSitesPage from "./index";
import SiteScanPage from "./scan";

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();

vi.mock("../../../shared/api/api", () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
    post: (...args: unknown[]) => apiPostMock(...args),
  },
}));

const adminState = { role: { id: "admin-1", role: "admin", region: null, name: "Admin" } } as never;

const adosh = {
  id: "7",
  name: "Adosh",
  slug: "adosh",
  status: "active",
  api_url: "https://adosh.uz/api",
  is_active: true,
  role: "source",
  // Backend 2026-12-03: saytlar `category = 'site'` (migratsiya 262).
  category: "site",
  market_id: "12",
  total_synced_orders: 4,
  last_sync_at: null,
  field_mapping: {},
};

const intakeSettings = (receiveOpen: boolean) => ({
  cutoff_time: null,
  is_open: true,
  closes_at: null,
  reopens_at: null,
  receive_cutoff_time: "16:00",
  receive_is_open: receiveOpen,
  receive_closes_at: receiveOpen ? "2099-11-10T11:00:00.000Z" : null,
  receive_reopens_at: receiveOpen ? null : "2099-11-10T19:00:00.000Z",
  day_change_time: "00:00",
});

describe("«Tashqi saytlar» — sayt tanlash", () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
  });

  const renderList = () =>
    renderWithProviders(
      <Routes>
        <Route path="/new-orders/sites" element={<ExternalSitesPage />} />
      </Routes>,
      { route: "/new-orders/sites", preloadedState: adminState },
    );

  it("⭐ «Olingan buyurtmalar» — buyurtmalarning o'zidan (`imported_orders`), chiquvchi sinxron sonidan EMAS", async () => {
    apiGetMock.mockResolvedValue({
      data: {
        data: {
          items: [{ ...adosh, total_synced_orders: 4, imported_orders: { total: 49, today: 1, last_at: null } }],
          markets: [],
        },
      },
    });
    renderList();
    expect((await screen.findAllByText(/49 ta/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^4 ta/)).toBeNull();
  });

  it("⭐ faol, marketga bog'langan saytlar — market nomi bilan; to'lov tizimi, CRM va marketsizi chiqmaydi", async () => {
    apiGetMock.mockImplementation((url: string) => {
      if (url === "integrations") {
        return Promise.resolve({
          data: {
            statusCode: 200,
            data: {
              items: [
                adosh,
                { ...adosh, id: "8", name: "Donoxon", slug: "donoxon", market_id: "13", market: { id: "13", name: "Donoxon market" } },
                { ...adosh, id: "9", name: "Click", slug: "click", role: "payment", category: "payment" },
                { ...adosh, id: "10", name: "Marketsiz", slug: "nomarket", market_id: null },
                // Marketi bor CRM ilgari skan ro'yxatiga tushib qolardi — endi faqat «sayt» toifasi.
                { ...adosh, id: "11", name: "amoCRM", slug: "amocrm", category: "crm" },
              ],
              markets: [{ id: "12", name: "Adosh market" }],
              market: null,
              meta: {},
            },
          },
        });
      }
      return Promise.resolve({ data: [] });
    });

    renderList();

    const table = await screen.findByRole("table", { name: "Ulangan saytlar" });
    expect(within(table).getByRole("link", { name: "Adosh" })).toHaveAttribute("href", "/new-orders/sites/7");
    expect(within(table).getByText("Adosh market")).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: "Donoxon" })).toHaveAttribute("href", "/new-orders/sites/8");
    expect(within(table).getByText("Donoxon market")).toBeInTheDocument();
    expect(within(table).queryByText("Click")).not.toBeInTheDocument();
    expect(within(table).queryByText("Marketsiz")).not.toBeInTheDocument();
    expect(within(table).queryByText("amoCRM")).not.toBeInTheDocument();
    expect(apiGetMock).toHaveBeenCalledWith("integrations", { params: { is_active: "true", page: 1, limit: 100 } });
    // Qobiq tablari ichida — «Tashqi saytlar» tabi bor.
    expect(screen.getAllByText("Tashqi saytlar").length).toBeGreaterThan(0);
  });

  it("ulangan sayt yo'q — bo'sh holat va «Integratsiyalarga o'tish»", async () => {
    apiGetMock.mockImplementation((url: string) =>
      url === "integrations"
        ? Promise.resolve({ data: { statusCode: 200, data: { items: [], markets: [], market: null, meta: {} } } })
        : Promise.resolve({ data: [] }),
    );

    renderList();

    expect(await screen.findByText("Ulangan sayt yo'q")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Integratsiyalarga o'tish" })).toBeInTheDocument();
  });
});

describe("«Tashqi saytlar» — QR skan va qabul", () => {
  const siteOrder = (id: number, overrides: Record<string, unknown> = {}) => ({
    id,
    qr_code: `ADQ-${id}`,
    full_name: id === 501 ? "Rustam Jo'rayev" : "Dilnoza Karimova",
    // Har posilka — boshqa mijoz (bir xil telefon + mahsulot «ehtimoliy dublikat» bo'lardi).
    phone: `+998901234${id}`,
    address: "Toshkent, Chilonzor 9",
    total_price: 150000,
    delivery_price: 20000,
    items: [{ name: "Ko'ylak", quantity: 2 }],
    ...overrides,
  });
  /** Saytning javobi backend `search-by-qr` qobig'ida; sayt o'zi ham `{ success, data }` bilan o'raydi. */
  const found = (order: unknown) => ({
    data: { statusCode: 200, message: "ok", data: { integration: {}, request: {}, raw: {}, data: { success: true, data: order } } },
  });

  let receiveOpen = true;
  let siteOrders: Record<string, unknown> = {};
  /** `orders/external/receive` javobi; `null` — yuborilgan har buyurtma yaratildi (`external_id` = sayt id). */
  let importResult: { created: unknown[]; skipped: unknown[] } | null = null;
  /** `receive-by-scan` javobi; `null` — yuborilgan har token qabul qilindi. */
  let receiveResult: { received: number; unmatched: unknown[]; already_received?: unknown[] } | null = null;
  /** Berilsa — `orders/external/receive` shu va'dani kutadi (navbatni tekshirish uchun). */
  let importGate: Promise<void> | null = null;
  /** `orders/external/check-duplicates` javobi (`null` — so'rov yiqiladi, eski backend kabi). */
  let duplicates: unknown[] | null = [];

  const postCalls = (url: string) => apiPostMock.mock.calls.filter(([called]) => called === url);
  /** Qabulga yuborilgan hamma tokenlar (bo'laklar bo'yicha). */
  const receivedTokens = () => postCalls("orders/external/receive-by-scan").flatMap(([, body]) => body.tokens as string[]);

  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    receiveOpen = true;
    siteOrders = { "ADQ-501": siteOrder(501), "ADQ-502": siteOrder(502) };
    importResult = null;
    receiveResult = null;
    importGate = null;
    duplicates = [];
    apiGetMock.mockImplementation((url: string) => {
      if (url === "integrations/7") {
        return Promise.resolve({
          data: { statusCode: 200, data: { ...adosh, market: { id: "12", name: "Adosh market" } } },
        });
      }
      if (url === "orders/intake-settings") return Promise.resolve({ data: { data: intakeSettings(receiveOpen) } });
      return Promise.resolve({ data: [] });
    });
    apiPostMock.mockImplementation(
      async (url: string, body: { qr_code?: string; orders?: Array<{ id: number }>; tokens?: string[] }) => {
        if (url === "integrations/adosh/search-by-qr") {
          const order = siteOrders[String(body.qr_code)];
          return order ? found(order) : { data: { statusCode: 200, data: { data: null } } };
        }
        if (url === "orders/external/receive") {
          if (importGate) await importGate;
          const result = importResult ?? {
            created: (body.orders ?? []).map((order) => ({ id: `o-${order.id}`, external_id: String(order.id), status: "new" })),
            skipped: [],
          };
          return { data: { statusCode: 200, data: { integration: {}, ...result } } };
        }
        if (url === "orders/external/receive-by-scan") {
          return { data: { data: receiveResult ?? { received: body.tokens?.length ?? 0, unmatched: [] } } };
        }
        if (url === "orders/external/check-duplicates") {
          if (duplicates === null) throw { response: { status: 404 } };
          return { data: { statusCode: 200, message: "ok", data: { items: duplicates } } };
        }
        throw new Error(`unexpected ${url}`);
      },
    );
  });

  const renderScan = () =>
    renderWithProviders(
      <Routes>
        <Route path="/new-orders/sites/:integrationId" element={<SiteScanPage />} />
      </Routes>,
      { route: "/new-orders/sites/7", preloadedState: adminState },
    );

  const scan = (value: string) => {
    const input = screen.getByPlaceholderText("QR kodni skanerlang yoki kiriting…");
    fireEvent.change(input, { target: { value } });
    fireEvent.submit(input.closest("form")!);
  };

  const table = () => screen.getByRole("table", { name: "Skanerlangan buyurtmalar" });
  /** Jadvaldagi mijoz qatori (`<tr>`). */
  const rowOf = (name: string) => within(table()).getByText(name).closest("tr") as HTMLElement;
  const acceptedStat = () => screen.getByTestId("sites-stat-accepted");

  /** SKANERLASH = QABUL (ega 2026-12-18): «Qabul qilish» tugmasi esdan chiqib, posilka qabul qilinmay qolardi. */
  it("⭐ skan = qabul: saytdan olinadi, yaratiladi va QR bo'yicha darhol qabul qilinadi — «Qabul qilish» tugmasi yo'q", async () => {
    renderScan();
    expect(await screen.findByRole("heading", { level: 1, name: "Adosh" })).toBeInTheDocument();
    expect(screen.getByText(/Market: Adosh market · .*darhol qabul qilinadi/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Qabul qilish/ })).toBeNull();

    scan("ADQ-501");

    expect(await screen.findByText("Rustam Jo'rayev — qabul qilindi")).toBeInTheDocument();
    expect(postCalls("integrations/adosh/search-by-qr")[0][1]).toEqual({ qr_code: "ADQ-501", endpoint: "/qrorder/find" });
    expect(postCalls("orders/external/receive")[0][1]).toEqual({ integration_id: "7", orders: [siteOrder(501)] });
    expect(postCalls("orders/external/receive-by-scan")[0][1]).toEqual({ tokens: ["ADQ-501"] });
    // Qabul qilingan qator ro'yxatda qoladi — belgisi bilan, olib tashlab bo'lmaydi.
    expect(within(rowOf("Rustam Jo'rayev")).getByText("Qabul qilindi")).toBeInTheDocument();
    expect(within(rowOf("Rustam Jo'rayev")).queryByRole("button")).toBeNull();
    expect(acceptedStat()).toHaveTextContent("1");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("qabul qilingan QR qayta skanerlansa — «allaqachon qabul qilingan», saytga qayta so'ralmaydi; topilmagan QR — xato", async () => {
    renderScan();
    await screen.findByRole("heading", { level: 1, name: "Adosh" });

    scan("ADQ-501");
    await screen.findByText("Rustam Jo'rayev — qabul qilindi");
    scan("ADQ-501");
    expect(await screen.findByText("Rustam Jo'rayev — allaqachon qabul qilingan")).toBeInTheDocument();
    expect(postCalls("integrations/adosh/search-by-qr")).toHaveLength(1);
    expect(postCalls("orders/external/receive")).toHaveLength(1);

    scan("ADQ-404");
    expect(await screen.findByText("Saytda bu QR bo'yicha buyurtma topilmadi")).toBeInTheDocument();
    expect(within(table()).getAllByRole("row")).toHaveLength(2);
  });

  it("sayt «yo'q» degan QR qayta skanlansa — saytga so'rovsiz o'sha natija; maydonga qo'lda yozilsa yana so'raladi", async () => {
    renderScan();
    await screen.findByRole("heading", { level: 1, name: "Adosh" });
    /** USB skaner fokusdagi maydonga yozadi: harflar pauzasiz, oxirida Enter. */
    const usb = (value: string) => {
      const input = screen.getByPlaceholderText("QR kodni skanerlang yoki kiriting…");
      for (const key of value) fireEvent.keyDown(input, { key });
      scan(value);
    };

    usb("ADQ-404");
    expect(await screen.findByText("Saytda bu QR bo'yicha buyurtma topilmadi")).toBeInTheDocument();
    usb("ADQ-404");
    expect(postCalls("integrations/adosh/search-by-qr")).toHaveLength(1);
    expect(screen.getByText("Saytda bu QR bo'yicha buyurtma topilmadi")).toBeInTheDocument();

    scan("ADQ-404");
    await waitFor(() => expect(postCalls("integrations/adosh/search-by-qr")).toHaveLength(2));
  });

  /** XATO MA'LUMOT SHU YERDA TUZATILADI (ega 2026-11-25). */
  it("⭐ telefon xato — qator qabulga ketmaydi, boshqasi o'zi qabul qilinadi; tuzatilgach o'zi qabul qilinadi", async () => {
    siteOrders = { "ADQ-501": siteOrder(501, { phone: "+99890123456" }), "ADQ-502": siteOrder(502) };
    renderScan();
    await screen.findByRole("heading", { level: 1, name: "Adosh" });
    scan("ADQ-501");
    expect(await screen.findByText("Rustam Jo'rayev — qabul qilinmadi, avval tuzating")).toBeInTheDocument();
    expect(within(rowOf("Rustam Jo'rayev")).getByText("Mijoz telefoni noto'g'ri")).toBeInTheDocument();
    expect(screen.getByTestId("sites-stat-waiting")).toHaveTextContent("1");

    // Muammosiz qator — o'zi qabul qilinadi, xatosi kutib turadi.
    scan("ADQ-502");
    await screen.findByText("Dilnoza Karimova — qabul qilindi");
    expect(postCalls("orders/external/receive")).toHaveLength(1);
    expect(postCalls("orders/external/receive")[0][1]).toEqual({ integration_id: "7", orders: [siteOrder(502)] });

    // Tuzatish — saqlangach shu qator o'zi qabulga ketadi.
    fireEvent.click(screen.getAllByRole("button", { name: "Rustam Jo'rayev ma'lumotini tuzatish" })[0]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Saytdan kelgan: +99890123456")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    expect(await within(dialog).findByText("Telefon raqamini to'liq kiriting")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Telefon/), { target: { value: "90 123 45 67" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await waitFor(() => expect(postCalls("orders/external/receive")).toHaveLength(2));
    expect(postCalls("orders/external/receive")[1][1]).toEqual({
      integration_id: "7",
      orders: [siteOrder(501, { phone: "+998901234567" })],
    });
    await waitFor(() => expect(within(rowOf("Rustam Jo'rayev")).getByText("Qabul qilindi")).toBeInTheDocument());
    expect(screen.queryByText("Mijoz telefoni noto'g'ri")).toBeNull();
    expect(screen.queryByTestId("sites-stat-waiting")).toBeNull();
    expect(acceptedStat()).toHaveTextContent("2");
  });

  it("⭐ tuman kodi topilmasa — qo'lda tanlanadi; topilgani qabuldan oldin nomi bilan ko'rinadi", async () => {
    const base = apiGetMock.getMockImplementation()!;
    apiGetMock.mockImplementation((url: string) =>
      url === "district"
        ? Promise.resolve({
            data: {
              data: [
                { id: "30", name: "Jalaquduq", sato_code: "1703211", region: { id: "3", name: "Andijon" } },
                { id: "5", name: "Olmazor", sato_code: "1726280", region: { id: "1", name: "Toshkent shahri" } },
              ],
            },
          })
        : base(url),
    );
    siteOrders = {
      "ADQ-501": siteOrder(501, { district: 1703211 }),
      "ADQ-502": siteOrder(502, { district: 1799999 }),
    };
    renderScan();
    await screen.findByRole("heading", { level: 1, name: "Adosh" });
    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith("district"));
    scan("ADQ-501");
    expect((await screen.findAllByText("Jalaquduq, Andijon")).length).toBeGreaterThan(0);
    scan("ADQ-502");
    expect((await screen.findAllByText("Tuman aniqlanmadi")).length).toBeGreaterThan(0);
    // Tumani topilmagan qator qabulga ketmaydi.
    await waitFor(() => expect(receivedTokens()).toEqual(["ADQ-501"]));

    fireEvent.click(screen.getAllByRole("button", { name: "Dilnoza Karimova ma'lumotini tuzatish" })[0]);
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Saytdagi tuman kodi (1799999) topilmadi — qo'lda tanlang"),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Saqlash" }));
    expect(await within(dialog).findByText("Viloyatni tanlang")).toBeInTheDocument();
  });

  it("tuzatish kerak qatorni olib tashlash — ro'yxatdan chiqadi, serverga hech narsa ketmaydi", async () => {
    const user = userEvent.setup();
    siteOrders = { "ADQ-501": siteOrder(501, { phone: "" }) };
    renderScan();
    await screen.findByRole("heading", { level: 1, name: "Adosh" });
    scan("ADQ-501");
    await screen.findByText("Rustam Jo'rayev — qabul qilinmadi, avval tuzating");

    await user.click(screen.getAllByRole("button", { name: "Rustam Jo'rayev ni ro'yxatdan olib tashlash" })[0]);

    expect(await screen.findByText("Skanerlangan buyurtmalar yo'q")).toBeInTheDocument();
    expect(postCalls("orders/external/receive")).toHaveLength(0);
  });

  it("⭐ qabul navbati: yuborish ketayotganda skanerlanganlar kutadi va keyingi bo'lakda birga ketadi", async () => {
    siteOrders["ADQ-503"] = siteOrder(503, { full_name: "Aziz Rahimov" });
    let open!: () => void;
    importGate = new Promise((resolve) => {
      open = resolve;
    });
    renderScan();
    await screen.findByRole("heading", { level: 1, name: "Adosh" });
    scan("ADQ-501");
    await waitFor(() => expect(postCalls("orders/external/receive")).toHaveLength(1));
    expect(within(rowOf("Rustam Jo'rayev")).getByText("Qabul qilinmoqda…")).toBeInTheDocument();

    scan("ADQ-502");
    await screen.findByText("Dilnoza Karimova — qabul qilinmoqda…");
    scan("ADQ-503");
    await screen.findByText("Aziz Rahimov — qabul qilinmoqda…");
    // Bir vaqtda bitta yuborish.
    expect(postCalls("orders/external/receive")).toHaveLength(1);

    importGate = null;
    open();
    await waitFor(() => expect(postCalls("orders/external/receive")).toHaveLength(2));
    expect(postCalls("orders/external/receive")[1][1]).toEqual({
      integration_id: "7",
      orders: [siteOrders["ADQ-503"], siteOrder(502)],
    });
    expect(await screen.findByText("2 ta buyurtma qabul qilindi")).toBeInTheDocument();
    expect(acceptedStat()).toHaveTextContent("3");
  });

  it("⭐ yaratilmagan buyurtma sababi bilan qoladi va qabulga yuborilmaydi; «allaqachon bor» — qabul qilinadi", async () => {
    siteOrders["ADQ-503"] = siteOrder(503, { full_name: "Aziz Rahimov" });
    importResult = {
      created: [{ id: "o-1", external_id: "501", status: "new" }],
      skipped: [
        { external_id: "502", reason: "phone_missing" },
        { external_id: "503", reason: "already_exists" },
      ],
    };
    renderScan();
    await screen.findByRole("heading", { level: 1, name: "Adosh" });
    scan("ADQ-501");
    await screen.findByText("Rustam Jo'rayev — qabul qilindi");
    scan("ADQ-502");
    expect(await screen.findByText("0 ta qabul qilindi, 1 tasi o'tmadi")).toBeInTheDocument();
    scan("ADQ-503");
    await screen.findByText("Aziz Rahimov — qabul qilindi");

    expect(receivedTokens()).toEqual(["ADQ-501", "ADQ-503"]);
    expect(within(rowOf("Dilnoza Karimova")).getByText("Mijoz telefoni yo'q")).toBeInTheDocument();
    expect(within(rowOf("Dilnoza Karimova")).getByRole("button", { name: "Dilnoza Karimova uchun qayta urinish" })).toBeInTheDocument();
    expect(within(rowOf("Rustam Jo'rayev")).getByText("Qabul qilindi")).toBeInTheDocument();
    expect(within(rowOf("Aziz Rahimov")).getByText("Qabul qilindi")).toBeInTheDocument();
  });

  it("qabul serverda o'tmasa — qator sababi bilan qoladi, «Qayta urinish» bilan qayta yuboriladi", async () => {
    const user = userEvent.setup();
    receiveResult = { received: 0, unmatched: [{ token: "ADQ-501", reason: "Boshqa filial buyurtmasi" }] };
    renderScan();
    await screen.findByRole("heading", { level: 1, name: "Adosh" });
    scan("ADQ-501");

    expect(await screen.findByText("0 ta qabul qilindi, 1 tasi o'tmadi")).toBeInTheDocument();
    expect(within(rowOf("Rustam Jo'rayev")).getByText("Boshqa filial buyurtmasi")).toBeInTheDocument();
    expect(screen.getByTestId("sites-stat-waiting")).toHaveTextContent("1");

    receiveResult = null;
    await user.click(within(rowOf("Rustam Jo'rayev")).getByRole("button", { name: "Rustam Jo'rayev uchun qayta urinish" }));

    expect(await screen.findByText("Rustam Jo'rayev — qabul qilindi")).toBeInTheDocument();
    expect(postCalls("orders/external/receive-by-scan")).toHaveLength(2);
    expect(within(rowOf("Rustam Jo'rayev")).getByText("Qabul qilindi")).toBeInTheDocument();
  });

  it("kun tartibi bo'yicha qabul yopiq — ogohlantirish, skan ro'yxatga qo'shadi, qabulga yubormaydi", async () => {
    receiveOpen = false;
    renderScan();
    expect(await screen.findByTestId("sites-receive-closed")).toBeInTheDocument();

    scan("ADQ-501");
    expect(await screen.findByText("Rustam Jo'rayev — ro'yxatga qo'shildi, qabul hozir yopiq")).toBeInTheDocument();
    expect(within(rowOf("Rustam Jo'rayev")).getByText("Qabul yopiq — kutmoqda")).toBeInTheDocument();
    expect(screen.getByTestId("sites-stat-waiting")).toHaveTextContent("1");
    expect(postCalls("orders/external/receive")).toHaveLength(0);
  });

  describe("dublikat tekshiruvi (2026-12-17)", () => {
    const listTable = () => screen.queryByRole("table", { name: "Skanerlangan buyurtmalar" });
    const match = (over: Record<string, unknown> = {}) => ({
      id: "123",
      order_number: "EL-123",
      status: "received",
      created_at: "2026-12-17T09:00:00.000Z",
      same_source: true,
      ...over,
    });
    const check = (verdict: string, over: Record<string, unknown> = {}) => ({
      key: "ADQ-501",
      verdict,
      match: verdict === "ok" ? null : match(),
      phone_matches: [],
      ...over,
    });
    const phoneMatch = {
      id: "55",
      order_number: "EL-55",
      status: "on the road",
      created_at: "2026-12-16T08:00:00.000Z",
      items: [{ name: "Ko'ylak", quantity: 2 }],
      same_products: true,
    };

    it("⭐ Q1: qabul qilingan QR qayta skanerlansa — ro'yxatga qo'shilmaydi, kim va qachon ko'rinadi", async () => {
      duplicates = [check("received", { match: match({ received_at: "2026-12-16T09:05:00.000Z", received_by: "Dilshod" }) })];
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");

      expect(await screen.findByText("Rustam Jo'rayev — allaqachon qabul qilingan")).toBeInTheDocument();
      expect(screen.getByText(/EL-123 · .* · Dilshod/)).toBeInTheDocument();
      expect(screen.getByText("Skanerlangan buyurtmalar yo'q")).toBeInTheDocument();
      expect(postCalls("orders/external/receive")).toHaveLength(0);
      expect(postCalls("orders/external/check-duplicates")[0][1]).toEqual({
        integration_id: "7",
        items: [
          {
            key: "ADQ-501",
            qr_code: "ADQ-501",
            external_id: "501",
            phone: "+998901234501",
            product_names: ["Ko'ylak"],
          },
        ],
      });
    });

    it("QR boshqa buyurtmaga band — qizil xabar, qo'shilmaydi", async () => {
      duplicates = [check("qr_taken", { match: match({ status: "new", same_source: false }) })];
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");

      expect(await screen.findByText("Rustam Jo'rayev — bu QR boshqa buyurtmaga band")).toBeInTheDocument();
      expect(screen.getByText("Skanerlangan buyurtmalar yo'q")).toBeInTheDocument();
    });

    it("Q3: bekor qilingan buyurtma QR'i — ogohlantirish, qo'shilmaydi", async () => {
      duplicates = [check("cancelled", { match: match({ status: "cancelled (sent)" }) })];
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");

      expect(await screen.findByText("Rustam Jo'rayev — bu QR avval bekor qilingan buyurtmada")).toBeInTheDocument();
      expect(screen.getByText(/bekor qilingan buyurtma qayta qabul qilinmaydi/)).toBeInTheDocument();
      expect(screen.getByText("Skanerlangan buyurtmalar yo'q")).toBeInTheDocument();
      expect(postCalls("orders/external/receive")).toHaveLength(0);
    });

    it("avval yaratilgan, qabul qilinmagan — o'zi qabul qilinadi", async () => {
      duplicates = [check("pending", { match: match({ status: "new" }) })];
      importResult = { created: [], skipped: [{ external_id: "501", reason: "already_exists" }] };
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");

      expect(await screen.findByText("Rustam Jo'rayev — qabul qilindi")).toBeInTheDocument();
      expect(receivedTokens()).toEqual(["ADQ-501"]);
      expect(within(rowOf("Rustam Jo'rayev")).getByText("Qabul qilindi")).toBeInTheDocument();
    });

    it("⭐ Q2: shu mijozda shu mahsulot bor — «ehtimoliy dublikat», o'zi qabul qilinmaydi; olib tashlash mumkin", async () => {
      const user = userEvent.setup();
      duplicates = [check("ok", { phone_matches: [phoneMatch] })];
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");

      expect(await screen.findByText("Rustam Jo'rayev — ehtimoliy dublikat")).toBeInTheDocument();
      expect(screen.getByText(/Shu mijozda EL-55 bor: Ko'ylak ×2/)).toBeInTheDocument();
      expect(within(listTable()!).getByText("Ehtimoliy dublikat · EL-55")).toBeInTheDocument();
      expect(postCalls("orders/external/receive")).toHaveLength(0);

      await user.click(screen.getAllByRole("button", { name: /olib tashlash/i })[0]);
      expect(await screen.findByText("Skanerlangan buyurtmalar yo'q")).toBeInTheDocument();
      expect(postCalls("orders/external/receive")).toHaveLength(0);
    });

    it("⭐ Q2: «Baribir qabul qilish» — operator tasdig'idan keyin qabul qilinadi", async () => {
      const user = userEvent.setup();
      duplicates = [check("ok", { phone_matches: [phoneMatch] })];
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");
      await screen.findByText("Rustam Jo'rayev — ehtimoliy dublikat");

      await user.click(within(rowOf("Rustam Jo'rayev")).getByRole("button", { name: "Rustam Jo'rayev ni baribir qabul qilish" }));

      expect(await screen.findByText("Rustam Jo'rayev — qabul qilindi")).toBeInTheDocument();
      expect(receivedTokens()).toEqual(["ADQ-501"]);
      expect(within(rowOf("Rustam Jo'rayev")).getByText("Qabul qilindi")).toBeInTheDocument();
    });

    it("ro'yxatning o'zida shu mijoz va shu mahsulot — ikkinchisi «ehtimoliy dublikat», o'zi ketmaydi", async () => {
      siteOrders["ADQ-502"] = siteOrder(502, { phone: "+998901234501" });
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");
      await screen.findByText("Rustam Jo'rayev — qabul qilindi");
      scan("ADQ-502");

      expect(await screen.findByText("Dilnoza Karimova — ehtimoliy dublikat")).toBeInTheDocument();
      expect(within(listTable()!).getByText("Ehtimoliy dublikat · Rustam Jo'rayev")).toBeInTheDocument();
      expect(receivedTokens()).toEqual(["ADQ-501"]);
    });

    it("tekshiruv ishlamasa — skan avvalgidek qabul qilinadi", async () => {
      duplicates = null;
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");
      expect(await screen.findByText("Rustam Jo'rayev — qabul qilindi")).toBeInTheDocument();
    });

    it("⭐ avval qabul qilingani jim o'tib ketmaydi", async () => {
      importResult = { created: [], skipped: [{ external_id: "501", reason: "already_exists" }] };
      receiveResult = { received: 0, unmatched: [], already_received: [{ token: "ADQ-501", order_id: "123" }] };
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");

      expect(await screen.findByText("Yangi qabul yo'q: 1 tasi avval qabul qilingan edi")).toBeInTheDocument();
      expect(screen.queryByText("Rustam Jo'rayev — qabul qilindi")).not.toBeInTheDocument();
      expect(within(rowOf("Rustam Jo'rayev")).getByText("Avval qabul qilingan")).toBeInTheDocument();
      expect(acceptedStat()).toHaveTextContent("0");
    });

    it("⭐ band QR (qr_code_conflict) — qatorda xato, qabulga yuborilmaydi", async () => {
      importResult = { created: [], skipped: [{ external_id: "501", reason: "qr_code_conflict" }] };
      renderScan();
      await screen.findByRole("heading", { level: 1, name: "Adosh" });
      scan("ADQ-501");

      expect(await screen.findByText("0 ta qabul qilindi, 1 tasi o'tmadi")).toBeInTheDocument();
      expect(postCalls("orders/external/receive-by-scan")).toHaveLength(0);
      expect(within(listTable()!).getByText("QR boshqa buyurtmaga band — qabul qilinmadi")).toBeInTheDocument();
    });
  });

  it("sayt topilmadi (404) — xato holati", async () => {
    apiGetMock.mockImplementation((url: string) =>
      url === "integrations/7"
        ? Promise.reject({ response: { status: 404, data: { statusCode: 404, message: "Integration not found" } } })
        : Promise.resolve({ data: { data: intakeSettings(true) } }),
    );
    renderScan();

    expect(await screen.findByText("Sayt topilmadi")).toBeInTheDocument();
  });
});
