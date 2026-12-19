import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import IncomingOrdersPage from "./index";
import { renderWithProviders } from "../../test/test-utils";
import { getActiveScanTarget, resetScanTargets } from "../../shared/lib/scanner/scanTargets";

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();

vi.mock("../../shared/api/api", () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
    post: (...args: unknown[]) => apiPostMock(...args),
  },
}));

/** Skan signali kuzatiladi (tur va ibora), asli chaqiriladi: hodisa va ekrandagi xabar o'zgarmaydi. */
const feedbackSpy = vi.hoisted(() => ({ play: vi.fn() }));
vi.mock("../../shared/lib/scanner/feedback", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../shared/lib/scanner/feedback")>();
  feedbackSpy.play.mockImplementation(actual.playScanFeedback);
  return { ...actual, playScanFeedback: feedbackSpy.play };
});

const stateFor = (role: string, branchType?: string) =>
  ({
    role: { id: `${role}-1`, role, region: null, name: role },
    user: {
      user: { id: `${role}-1`, role, ...(branchType ? { branch: { id: "1", type: branchType } } : {}) },
      isAuthenticated: true,
      accessToken: null,
      loading: false,
      isAppInitializing: false,
      error: null,
    },
  }) as never;
const adminState = stateFor("admin");

const RECEIVE_URL = "orders/external/receive-by-scan";
const ordersCalls = () => apiGetMock.mock.calls.filter(([url]) => url === "orders/external");
const receiveCalls = () => apiPostMock.mock.calls.filter(([url]) => url === RECEIVE_URL);

const renderPage = (state: never = adminState) =>
  renderWithProviders(
    <Routes>
      <Route path="/new-orders/incoming/:marketId" element={<IncomingOrdersPage />} />
    </Routes>,
    { route: "/new-orders/incoming/121", preloadedState: state },
  );

const field = () => screen.getByPlaceholderText("QR kodni skanerlang yoki kiriting...");
const scan = (value: string) => {
  fireEvent.change(field(), { target: { value } });
  fireEvent.submit(field().closest("form")!);
};
/** Skaner: harflar pauzasiz + Enter. */
const usbScan = (value: string, target: Element = document.activeElement ?? document.body) => {
  for (const key of value) fireEvent.keyDown(target, { key });
  return fireEvent.keyDown(target, { key: "Enter", code: "Enter" });
};
const receivedCount = () => screen.getByTestId("incoming-received-count").textContent;
const session = () => screen.getByTestId("incoming-scan-session");
/** Sessiya ro'yxati birinchi skandan keyin paydo bo'ladi — avval ro'yxat, keyin undagi matn kutiladi. */
const findInSession = async (text: string) => within(await screen.findByTestId("incoming-scan-session")).findByText(text);

/** `POST receive-by-scan` javobi (backend `{ data: {...} }` o'rami bilan). */
const receiveReply = (data: Record<string, unknown>) => ({ data: { data: { received: 0, unmatched: [], ...data } } });

const serverError = {
  response: { status: 500, data: { statusCode: 500, message: "Buyurtma xizmati javob bermadi" } },
};

const ITEMS = [
  { id: "o-1", order_number: 10263, qr_code_token: "tok-1", total_price: 175000, customer: { name: "Rustam Jo'rayev", district: { name: "Olmazor tumani" } } },
  { id: "o-2", order_number: 10264, qr_code_token: "tok-2", total_price: 520000, customer: { name: "Gulchehra Saidova" } },
];
const SOURCES = [{ market_id: "121", orders_count: 2, total_price_sum: 695000, oldest_at: null, market: { name: "BeePost" } }];

let items: unknown[] = ITEMS;
const mockApi = (extra: (url: string) => unknown = () => undefined) =>
  apiGetMock.mockImplementation((url: string) => {
    const custom = extra(url);
    if (custom) return custom;
    if (url === "orders/external") return Promise.resolve({ data: { data: items, total: items.length } });
    if (url === "orders/external/sources") return Promise.resolve({ data: SOURCES });
    return Promise.resolve({ data: [] });
  });

beforeEach(() => {
  items = ITEMS;
  apiGetMock.mockReset();
  apiPostMock.mockReset();
  feedbackSpy.play.mockClear();
  // «USB skaner tayyor» belgisi faqat brauzer oynasi faol bo'lganda chiqadi; jsdom da `document.hasFocus()` doim `false`.
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  act(() => resetScanTargets());
});

describe("IncomingOrdersPage — ro'yxat holatlari", () => {
  it("ro'yxat so'rovi yiqilsa — «hali kelmagan» emas, xato; «Kutilmoqda» soni «—»", async () => {
    mockApi((url) => (url === "orders/external" ? Promise.reject(serverError) : undefined));
    renderPage();

    expect(await screen.findByText("Buyurtma xizmati javob bermadi")).toBeInTheDocument();
    expect(screen.queryByText("Hozircha kelgan buyurtma yo'q")).not.toBeInTheDocument();
    expect(screen.getByTestId("incoming-waiting-count")).toHaveTextContent("—");
  });

  it("server yetib bo'lmasa — axios'ning xom «Network Error» o'rniga tushunarli matn", async () => {
    mockApi((url) =>
      url === "orders/external" ? Promise.reject(Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" })) : undefined,
    );
    renderPage();

    expect(await screen.findByText("Buyurtmalar ro'yxatini yuklab bo'lmadi")).toBeInTheDocument();
    expect(screen.queryByText("Network Error")).not.toBeInTheDocument();
  });

  it("«Qayta urinish» ro'yxatni qayta so'raydi", async () => {
    const user = userEvent.setup();
    mockApi((url) => (url === "orders/external" ? Promise.reject(serverError) : undefined));
    renderPage();
    await screen.findByText("Buyurtma xizmati javob bermadi");
    const before = ordersCalls().length;

    await user.click(screen.getByRole("button", { name: /Qayta urinish/ }));

    await waitFor(() => expect(ordersCalls().length).toBe(before + 1));
  });

  it("faqat yangilash yiqilsa — yuklangan ro'yxat qoladi, ogohlantirish chiqadi", async () => {
    const user = userEvent.setup();
    let fail = false;
    mockApi((url) => (url === "orders/external" && fail ? Promise.reject(serverError) : undefined));
    renderPage();
    expect(await screen.findByText("Rustam Jo'rayev")).toBeInTheDocument();

    fail = true;
    await user.click(screen.getByRole("button", { name: "Yangilash" }));

    expect(await screen.findByText(/Ro'yxat yangilanmadi/)).toBeInTheDocument();
    expect(screen.getByText("Rustam Jo'rayev")).toBeInTheDocument();
  });

  it("katta manba: backend qabul qiladigan `limit` bilan hamma sahifa yuklanadi", async () => {
    const page = (n: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: `o-${n}-${i}`,
        order_number: n * 1000 + i,
        qr_code_token: `token-${n}-${i}`,
        customer: { name: `Mijoz ${n}-${i}` },
      }));
    apiGetMock.mockImplementation((url: string, config?: { params?: { page?: number; limit?: number } }) => {
      if (url !== "orders/external") return Promise.resolve({ data: [] });
      if (config?.params?.limit !== 100) return Promise.reject({ response: { status: 400, data: { message: "limit" } } });
      const n = config.params.page ?? 1;
      return Promise.resolve({ data: { data: page(n, n === 1 ? 100 : 30), total: 130, page: n, limit: 100 } });
    });
    renderPage();

    expect(await screen.findByText("Mijoz 2-29")).toBeInTheDocument();
    expect(screen.getByTestId("incoming-waiting-count")).toHaveTextContent("130");
    expect(ordersCalls().map(([, config]) => config.params)).toEqual([
      expect.objectContaining({ page: 1, limit: 100, market_id: "121", status: "new" }),
      expect.objectContaining({ page: 2, limit: 100, market_id: "121", status: "new" }),
    ]);
  });

  it("bo'sh holat faqat so'rov muvaffaqiyatli va posilka yo'q bo'lsa — skanerlash maslahati bilan", async () => {
    items = [];
    mockApi();
    renderPage();

    expect(await screen.findByText("Hozircha kelgan buyurtma yo'q")).toBeInTheDocument();
    expect(screen.getByText(/skanerlanmaguncha bu yerda ko'rinmasligi mumkin/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

/** Ega 2026-12-09: «btn bilan emas» — skan darhol qabul qiladi, server pochtaga taqsimlaydi. */
describe("IncomingOrdersPage — skanerlash = qabul", () => {
  it("⭐ sarlavha — manba nomi, skaner fokusda; «Qabul qilish» tugmasi va belgilash yo'q", async () => {
    mockApi();
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "BeePost" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Kiruvchi posilkalar" })).toHaveAttribute("href", "/new-orders/incoming");
    expect(screen.getByRole("textbox", { name: "QR kod yoki posilka kodi" })).toHaveFocus();
    expect(await screen.findByText("Rustam Jo'rayev")).toBeInTheDocument();
    expect(screen.getByText("USB skaner tayyor")).toHaveAttribute("role", "status");
    expect(screen.getByTestId("incoming-waiting-count")).toHaveTextContent("2");
    expect(receivedCount()).toBe("0");
    expect(screen.getByRole("region", { name: "Kelgan posilkalar" })).toHaveTextContent("2 ta · jami 695 000 so'm");
    expect(screen.queryByRole("button", { name: /Qabul qilish/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Olib tashlash/ })).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("⭐ ro'yxatdagi posilka skanerlanadi — darhol qabul so'rovi, №/mijoz/tuman bilan xabar, ro'yxat yangilanadi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(receiveReply({ received: 1 }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");
    const before = ordersCalls().length;

    scan("tok-1");

    expect(await findInSession("№10263 — qabul qilindi")).toBeInTheDocument();
    expect(receiveCalls()).toEqual([[RECEIVE_URL, { tokens: ["tok-1"] }]]);
    expect(screen.getAllByText(/Rustam Jo'rayev, Olmazor tumani/).length).toBeGreaterThan(0);
    expect(receivedCount()).toBe("1");
    await waitFor(() => expect(ordersCalls().length).toBeGreaterThan(before));
    expect(feedbackSpy.play).toHaveBeenCalledWith("success", "№10263 — qabul qilindi", undefined, { voice: "received" });
  });

  it("⭐ ro'yxatda yo'q kod ham serverga ketadi (hamkor posilkasi skanergacha yashirin) — nomi javobdagi `received_orders` dan", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(
      receiveReply({
        received: 1,
        received_orders: [{ id: 555, token: "hidden-777", order_number: "555", customer_name: "Ali Valiyev", district_name: "Chilonzor" }],
      }),
    );
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("hidden-777");

    expect(await findInSession("№555 — qabul qilindi")).toBeInTheDocument();
    expect(receiveCalls()).toEqual([[RECEIVE_URL, { tokens: ["hidden-777"] }]]);
    expect(screen.getAllByText(/Ali Valiyev, Chilonzor/).length).toBeGreaterThan(0);
  });

  it("⭐ to'liq qop QR'i — qopdagi hamma posilka bitta skanda, yashil", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(
      receiveReply({
        received: 3,
        batch_tokens: ["qop-1"],
        batches: [{ external_batch_token: "qop-1", size: 3, received_count: 3, pending_count: 0 }],
      }),
    );
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("qop-1");

    expect(await findInSession("Qop: 3 ta posilka qabul qilindi")).toBeInTheDocument();
    expect(receivedCount()).toBe("3");
    expect(session().querySelector("li")).toHaveAttribute("data-tone", "success");
  });

  it("⭐ chala qop QR'i — qabul qilinadi, lekin sariq: «2/3 — 1 tasi yetishmaydi» va ogohlantirish ohangi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(
      receiveReply({
        received: 2,
        batch_tokens: ["qop-1"],
        batches: [{ external_batch_token: "qop-1", size: 3, received_count: 2, pending_count: 0 }],
      }),
    );
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("qop-1");

    const text = "Qop qop-1: 2/3 qabul qilindi — 1 tasi yetishmaydi";
    expect(await findInSession(text)).toBeInTheDocument();
    expect(receivedCount()).toBe("2");
    expect(session().querySelector("li")).toHaveAttribute("data-tone", "warning");
    expect(feedbackSpy.play).toHaveBeenCalledWith("error", text, undefined, { voice: "received" });
  });

  it("server «allaqachon qabul qilingan» desa — xato emas, ogohlantirish; hisob o'zgarmaydi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(receiveReply({ already_received: [{ token: "tok-1", order_id: "o-1" }] }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("tok-1");

    expect(await findInSession("№10263 — allaqachon qabul qilingan")).toBeInTheDocument();
    expect(receivedCount()).toBe("0");
    expect(feedbackSpy.play).toHaveBeenCalledWith("duplicate", "№10263 — allaqachon qabul qilingan", undefined, { voice: "duplicate" });
  });

  it("server topmasa — «qabul qilinmadi» va sababi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(receiveReply({ unmatched: [{ token: "begona-kod", reason: "Buyurtma topilmadi" }] }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("begona-kod");

    expect(await findInSession("begona-kod — qabul qilinmadi")).toBeInTheDocument();
    expect(screen.getAllByText(/Buyurtma topilmadi/).length).toBeGreaterThan(0);
    expect(receivedCount()).toBe("0");
  });

  it("⭐ server «tizimda yo'q» degan kod qayta skanlansa — so'rovsiz o'sha natija; qo'lda kiritilsa yana so'raladi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(
      receiveReply({ unmatched: [{ token: "begona-kod", reason: "tizimda topilmadi", code: "not_found" }] }),
    );
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    usbScan("begona-kod", document.body);
    expect(await findInSession("begona-kod — qabul qilinmadi")).toBeInTheDocument();
    expect(screen.getAllByText(/Tizimda topilmadi/).length).toBeGreaterThan(0);

    feedbackSpy.play.mockClear();
    usbScan("begona-kod", document.body);
    expect(feedbackSpy.play).toHaveBeenLastCalledWith("missing", "begona-kod — qabul qilinmadi", undefined, { voice: "notFound" });
    expect(receiveCalls()).toHaveLength(1);

    scan("begona-kod");
    await waitFor(() => expect(receiveCalls()).toHaveLength(2));
  });

  it("boshqa sabab (tashqi posilka emas) eslab qolinmaydi — qayta skan yana so'raydi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(
      receiveReply({ unmatched: [{ token: "ichki-kod", reason: "tashqi posilka emas", code: "not_external" }] }),
    );
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    usbScan("ichki-kod", document.body);
    await findInSession("ichki-kod — qabul qilinmadi");
    usbScan("ichki-kod", document.body);
    await waitFor(() => expect(receiveCalls()).toHaveLength(2));
  });

  it("qabul qilingan kod qayta skanerlansa — ikkinchi so'rov yo'q, «allaqachon»", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(receiveReply({ received: 1 }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("tok-1");
    await findInSession("№10263 — qabul qilindi");
    scan("tok-1");

    expect(await screen.findByText("№10263 — allaqachon qabul qilingan")).toBeInTheDocument();
    expect(receiveCalls()).toHaveLength(1);
    expect(receivedCount()).toBe("1");
  });

  it("⭐ tez skanlar navbatda: keyingisi oldingisi tugagach ketadi; navbatdagi kod ikki marta yuborilmaydi", async () => {
    mockApi();
    let release!: () => void;
    apiPostMock.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve(receiveReply({ received: 1 })))));
    apiPostMock.mockResolvedValue(receiveReply({ received: 1 }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("tok-1");
    scan("tok-2");
    scan("tok-2");

    await waitFor(() => expect(receiveCalls()).toHaveLength(1));
    expect(screen.getByText("Qabul qilinmoqda...")).toBeInTheDocument();
    await act(async () => release());

    expect(await findInSession("№10264 — qabul qilindi")).toBeInTheDocument();
    expect(receiveCalls().map(([, body]) => body)).toEqual([{ tokens: ["tok-1"] }, { tokens: ["tok-2"] }]);
    expect(receivedCount()).toBe("2");
  });

  it("⭐ javob kelmasa (5xx) — «natija noma'lum», kod qabul qilingan deb belgilanmaydi: qayta skan yana yuboradi", async () => {
    mockApi();
    apiPostMock
      .mockRejectedValueOnce(serverError)
      .mockResolvedValue(receiveReply({ already_received: [{ token: "tok-1", order_id: "o-1" }] }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("tok-1");
    expect((await screen.findAllByText(/№10263 — javob kelmadi, natija noma'lum/)).length).toBeGreaterThan(0);

    scan("tok-1");
    expect(await findInSession("№10263 — allaqachon qabul qilingan")).toBeInTheDocument();
    expect(receiveCalls()).toHaveLength(2);
  });

  it("server rad etsa (4xx) — backend matni ko'rsatiladi", async () => {
    mockApi();
    apiPostMock.mockRejectedValue({
      response: { status: 403, data: { statusCode: 403, message: "Bu buyurtma boshqa filialga tegishli" } },
    });
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("tok-2");

    expect(await findInSession("№10264 — qabul qilinmadi")).toBeInTheDocument();
    expect(screen.getAllByText(/Bu buyurtma boshqa filialga tegishli/).length).toBeGreaterThan(0);
  });

  it("⭐ rQX8TqRV: KATTA harfli va kirill tartibida o'qilgan kod — serverga ro'yxatdagi asl token ketadi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(receiveReply({ received: 1 }));
    items = [
      { id: "o-1", order_number: 10263, qr_code_token: "2afcc394ca289bf23aee44d1", customer: { name: "Rustam Jo'rayev" } },
      { id: "o-2", order_number: 10264, qr_code_token: "2afcc394ca289bf23aee44d2", customer: { name: "Gulchehra Saidova" } },
    ];
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("2AFCC394CA289BF23AEE44D1");
    await findInSession("№10263 — qabul qilindi");
    // Rus tartibida: a → ф, b → и, c → с, d → в, e → у, f → а.
    scan("2afcc394ca289bf23aee44d2".replace(/[a-f]/g, (char) => "фисвуа"["abcdef".indexOf(char)]));
    await findInSession("№10264 — qabul qilindi");

    expect(receiveCalls().map(([, body]) => body)).toEqual([
      { tokens: ["2afcc394ca289bf23aee44d1"] },
      { tokens: ["2afcc394ca289bf23aee44d2"] },
    ]);
  });

  it("ro'yxatda yo'q KATTA harfli kod topilmasa — kichik harf bilan bir marta qayta so'raladi", async () => {
    mockApi();
    apiPostMock.mockImplementation((_url: string, body: { tokens: string[] }) =>
      Promise.resolve(
        body.tokens[0] === "abcdef123456"
          ? receiveReply({ received: 1 })
          : receiveReply({ unmatched: [{ token: body.tokens[0], reason: "topilmadi" }] }),
      ),
    );
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    scan("ABCDEF123456");

    expect(await findInSession("abcdef123456 — qabul qilindi")).toBeInTheDocument();
    expect(receiveCalls().map(([, body]) => body)).toEqual([{ tokens: ["ABCDEF123456"] }, { tokens: ["abcdef123456"] }]);
    // Qayta skan — «allaqachon», so'rov yo'q.
    scan("ABCDEF123456");
    expect(await screen.findByText("ABCDEF123456 — allaqachon qabul qilingan")).toBeInTheDocument();
    expect(receiveCalls()).toHaveLength(2);
  });

  it("skaner kodni harf-harf yozib Enter bossa ham — bir marta qabul, maydon tozalanadi", async () => {
    const user = userEvent.setup();
    mockApi();
    apiPostMock.mockResolvedValue(receiveReply({ received: 1 }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");

    await user.type(field(), "tok-1{Enter}");

    expect(await findInSession("№10263 — qabul qilindi")).toBeInTheDocument();
    expect(receiveCalls()).toHaveLength(1);
    expect(field()).toHaveValue("");
  });
});

describe("IncomingOrdersPage — USB skaner fokussiz", () => {
  it("⭐ fokus bo'sh joyda: skan tutiladi va darhol qabul qilinadi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(receiveReply({ received: 1 }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");
    act(() => field().blur());
    expect(document.activeElement).toBe(document.body);

    act(() => void usbScan("tok-22-long"));

    await waitFor(() => expect(receiveCalls()).toEqual([[RECEIVE_URL, { tokens: ["tok-22-long"] }]]));
  });

  it("qisqa qiymat skan emas: so'rov yo'q", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rustam Jo'rayev");
    act(() => field().blur());

    act(() => void usbScan("ab"));

    await act(async () => Promise.resolve());
    expect(apiPostMock).not.toHaveBeenCalled();
  });
});

describe("IncomingOrdersPage — kamera", () => {
  it("maqsad «Posilkalarni qabul qilish · BeePost · 2 ta kelgan»; kamera skani ham darhol qabul qiladi", async () => {
    mockApi();
    apiPostMock.mockResolvedValue(receiveReply({ received: 1 }));
    renderPage();
    await screen.findByText("Rustam Jo'rayev");
    await screen.findByRole("heading", { level: 1, name: "BeePost" });
    const target = () => getActiveScanTarget()!;

    expect(target()).toMatchObject({
      id: "incoming:121",
      title: "Posilkalarni qabul qilish",
      context: "BeePost · 2 ta kelgan",
      finish: { label: "Tugatish" },
    });

    await act(async () => {
      await target().onScan("tok-1", "camera");
    });

    expect(await findInSession("№10263 — qabul qilindi")).toBeInTheDocument();
    expect(receiveCalls()).toHaveLength(1);
    await waitFor(() => expect(target().list?.[0]).toMatchObject({ title: "№10263 — qabul qilindi", tone: "success" }));
    expect(target().stats).toEqual([{ key: "received", label: "Qabul qilindi", value: 1, tone: "success" }]);
  });
});

describe("IncomingOrdersPage — chala qop ro'yxatda", () => {
  const BAG = "3733ff7bd1e2c4a5b6c7d8e9";
  const partialBag = { external_batch_token: BAG, external_batch_ref: "BP-24817", external_batch_size: 3 };
  const parcel = (n: number) => ({
    id: `o-${n}`,
    order_number: 10260 + n,
    qr_code_token: `tok-${n}`,
    total_price: 100000,
    customer: { name: `Mijoz ${n}` },
    ...partialBag,
  });

  it("hamkor 3 ta dedi, 2 tasi keldi — ogohlantirishda qop nomi va sonlar, qatorda «2/3»", async () => {
    apiGetMock.mockImplementation((url: string) =>
      url === "orders/external"
        ? Promise.resolve({
            data: { data: [parcel(1), parcel(2)], total: 2, meta: { batches: [{ ...partialBag, received_count: 0, pending_count: 2 }] } },
          })
        : Promise.resolve({ data: [] }),
    );
    renderPage();

    const alert = await screen.findByRole("region", { name: "1 ta qop chala keldi" });
    expect(alert).toHaveTextContent("Qop BP-24817 — hamkor 3 ta dedi, 2 tasi keldi");
    expect(screen.getAllByText("2/3", { exact: false })[0]).toHaveTextContent("Chala qop: hamkor 3 ta dedi, 2 tasi keldi — 2/3");
  });
});

describe("IncomingOrdersPage — «Kun tartibi» (qabul vaqti tugagan)", () => {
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
  let receiveOpen = true;
  const intakeCalls = () => apiGetMock.mock.calls.filter(([url]) => url === "orders/intake-settings").length;
  const mockIntake = () =>
    mockApi((url) => (url === "orders/intake-settings" ? Promise.resolve({ data: { data: intakeSettings(receiveOpen) } }) : undefined));

  beforeEach(() => {
    receiveOpen = true;
  });

  it("⭐ yopiq: ogohlantirish chegara, istisno va ochilish vaqti bilan; skan baribir yuboriladi (server hal qiladi)", async () => {
    receiveOpen = false;
    mockIntake();
    apiPostMock.mockResolvedValue(receiveReply({ received: 1 }));
    renderPage();

    const alert = await screen.findByTestId("incoming-receive-closed");
    expect(alert).toHaveAttribute("role", "status");
    expect(alert).toHaveTextContent("Bugungi qabul vaqti tugadi (16:00)");
    expect(alert).toHaveTextContent("Kunlik chegaraga bo'ysunmaydigan hamkor qoplari baribir qabul qilinadi");
    expect(alert).toHaveTextContent(/Yangi buyurtmalarni qabul qilish \d\d:\d\d da, kun almashganda ochiladi\./);
    await screen.findByText("Rustam Jo'rayev");

    scan("tok-1");

    expect(await findInSession("№10263 — qabul qilindi")).toBeInTheDocument();
    expect(receiveCalls()).toHaveLength(1);
  });

  it("ochiq — ogohlantirish yo'q", async () => {
    mockIntake();
    renderPage();
    await screen.findByText("Rustam Jo'rayev");
    await waitFor(() => expect(intakeCalls()).toBeGreaterThan(0));
    expect(screen.queryByTestId("incoming-receive-closed")).toBeNull();
  });

  it("server shu orada yopgan (409 `ORDER_RECEIVE_CLOSED`) — backend matni, holat qayta o'qiladi", async () => {
    const message = "Bugungi qabul vaqti tugadi (16:00). Qabul 00:00 da ochiladi.";
    mockIntake();
    apiPostMock.mockImplementation(() => {
      receiveOpen = false;
      return Promise.reject({ response: { status: 409, data: { statusCode: 409, code: "ORDER_RECEIVE_CLOSED", message } } });
    });
    renderPage();
    await screen.findByText("Rustam Jo'rayev");
    await waitFor(() => expect(intakeCalls()).toBeGreaterThan(0));
    const before = intakeCalls();

    scan("tok-1");

    expect(await findInSession("№10263 — qabul qilinmadi")).toBeInTheDocument();
    expect(screen.getAllByText(/Qabul 00:00 da ochiladi\./).length).toBeGreaterThan(0);
    expect(await screen.findByTestId("incoming-receive-closed")).toBeInTheDocument();
    expect(intakeCalls()).toBeGreaterThan(before);
  });
});

describe("IncomingOrdersPage — kirish", () => {
  it.each([
    ["manager", "HQ"],
    ["registrator", "REGIONAL"],
  ])("%s (%s) — skanerlash sahifasi ochiladi", async (role, branchType) => {
    mockApi();
    renderPage(stateFor(role, branchType));
    expect(await screen.findByRole("heading", { level: 1, name: "BeePost" })).toBeInTheDocument();
  });

  it("qabul qilmaydigan menejer (REGIONAL) — ruxsat yo'q, so'rov ham yo'q", async () => {
    mockApi();
    renderPage(stateFor("manager", "REGIONAL"));
    expect(await screen.findByText("Bu sahifaga kirish huquqingiz yo'q")).toBeInTheDocument();
    expect(apiPostMock).not.toHaveBeenCalled();
  });
});
