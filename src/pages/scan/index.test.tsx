import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n, { i18nReady } from "../../i18n";
import { renderWithProviders } from "../../test/test-utils";
import { api } from "../../shared/api/api";
import type { CameraErrorKind } from "../../shared/lib/qrScanner";
import { PHONE_QUERY } from "../../shared/ui/primitives/date/useIsPhone";
import ScanPage from "./index";
import { recordScanHistory } from "./model/scanHistory";
import { RECEIVED_RESCAN_COOLDOWN_MS } from "./model/useBranchReceive";

const navigateMock = vi.fn();
const feedbackMock = vi.fn();
const fetchMock = vi.fn();
const assignMock = vi.fn();
const marketsMock = vi.fn();
const sendableMock = vi.fn();
const refusedMock = vi.fn();
const cancelledMock = vi.fn();
const invalidateMock = vi.fn();
const hqLeftoverScanMock = vi.fn();
const hqLeftoverReceiveMock = vi.fn();

const camera = vi.hoisted(() => ({
  onDecode: null as null | ((value: string) => void),
  state: {
    isStarting: false,
    torchEnabled: false,
    hasTorch: false,
    cameraError: "",
    cameraErrorKind: null as CameraErrorKind | null,
    cameraUnavailable: false,
  },
}));

vi.mock("react-router-dom", async () => ({
  ...(await vi.importActual<typeof import("react-router-dom")>("react-router-dom")),
  useNavigate: () => navigateMock,
}));

vi.mock("../../shared/lib/scanner/feedback", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../shared/lib/scanner/feedback")>();
  return {
    ...actual,
    // Kamera natija xabari hodisadan keladi — haqiqiy hodisa ham yuborilsin (ovozsiz).
    playScanFeedback: (...args: Parameters<typeof actual.playScanFeedback>) => {
      feedbackMock(...args);
      window.dispatchEvent(
        new CustomEvent(actual.SCAN_FEEDBACK_EVENT, {
          detail: { type: args[0], message: args[1], source: args[2], text: args[3]?.text, step: args[3]?.step },
        }),
      );
    },
    playScanSignal: vi.fn(),
  };
});

vi.mock("./lib/scanResource", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/scanResource")>()),
  fetchScanDetail: (...args: unknown[]) => fetchMock(...args),
  scanAssignOrder: (...args: unknown[]) => assignMock(...args),
  fetchNewOrderMarkets: () => marketsMock(),
  fetchSendableMails: (...args: unknown[]) => sendableMock(...args),
  fetchRefusedMails: (...args: unknown[]) => refusedMock(...args),
  fetchCancelledMarkets: () => cancelledMock(),
  invalidateAfterScanAction: () => {
    invalidateMock();
    return Promise.resolve();
  },
}));

// ZQ5cb1KC TC8: Bosh ofis qoldig'i so'rovlari (sukut — qoldiq emas, 404).
vi.mock("../../features/hq-leftover", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../features/hq-leftover")>()),
  fetchHqLeftoverScan: (...args: unknown[]) => hqLeftoverScanMock(...args),
  receiveHqLeftover: (...args: unknown[]) => hqLeftoverReceiveMock(...args),
}));

// Kadr yorqinligi o'lchanmaydi (jsdom'da canvas yo'q — «getContext not implemented» shovqini).
vi.mock("../../shared/ui/camera/useLowLight", () => ({ useLowLight: () => false }));

vi.mock("../../shared/lib/useCameraQrScanner", () => ({
  useCameraQrScanner: ({ onDecode }: { onDecode: (value: string) => void }) => {
    camera.onDecode = onDecode;
    return {
      ...camera.state,
      stopScanner: vi.fn(),
      restartScanner: vi.fn(),
      toggleTorch: vi.fn(async () => undefined),
      setCameraError: vi.fn(),
    };
  },
}));

const ORDER = {
  id: "10226",
  status: "new",
  customer: { name: "Zarina Yo'ldosheva" },
  district: { name: "Qibray tumani" },
  items: [],
};
const TOKEN = "a1b2c3d4e5f60718293a4b5c";

/** HID skaner: belgilar juda tez ketma-ket keladi va Enter bilan tugaydi. */
const hidScan = (value: string) =>
  act(() => {
    for (const key of value) window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  });

/** Kamera kadri: sessiya kodni mikrotaskda uzatadi — keyingi soxta vaqt surilishidan oldin yetib borsin. */
const decodeFrame = async (code: string) => {
  await act(async () => {
    camera.onDecode?.(code);
  });
};

const setPhone = (phone: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: phone && query === PHONE_QUERY,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};

type BranchType = "HQ" | "REGIONAL" | "HYBRID" | "PICKUP";

/** `mode` — qurilmada saqlangan rejim (kuryerda sukut «O'zimga olish»; «Ma'lumot» maketlari uchun `"info"`). */
const renderScan = (role = "manager", { branchType, mode }: { branchType?: BranchType; mode?: string } = {}) => {
  if (mode) window.localStorage.setItem("elchi:scan-mode:v1:u-1", mode);
  return renderWithProviders(<ScanPage />, {
    route: "/scan",
    preloadedState: {
      role: { id: "u-1", role, region: null, name: role },
      user: {
        user: { id: "u-1", role, ...(branchType ? { branch: { id: "b-1", type: branchType } } : {}) },
        isAuthenticated: true,
        accessToken: null,
        loading: false,
        isAppInitializing: false,
        error: null,
      },
    } as never,
  });
};

const notFound = () => Object.assign(new Error("Not found"), { response: { status: 404, data: { message: "Order not found" } } });

const originalMatchMedia = window.matchMedia;

beforeAll(async () => {
  await i18nReady;
  await i18n.changeLanguage("uz");
});

beforeEach(() => {
  navigateMock.mockReset();
  feedbackMock.mockReset();
  fetchMock.mockReset().mockResolvedValue({ type: "order", data: ORDER });
  assignMock.mockReset();
  marketsMock.mockReset();
  sendableMock.mockReset();
  refusedMock.mockReset();
  cancelledMock.mockReset();
  invalidateMock.mockReset();
  hqLeftoverScanMock.mockReset().mockRejectedValue(
    Object.assign(new Error("Not Found"), {
      response: { status: 404, data: { statusCode: 404, data: { reason: "hq_leftover_not_found" } } },
    }),
  );
  hqLeftoverReceiveMock.mockReset();
  camera.onDecode = null;
  camera.state = { ...camera.state, isStarting: false, hasTorch: false, cameraErrorKind: null, cameraUnavailable: false };
  window.localStorage.clear();
  Reflect.deleteProperty(navigator, "permissions");
  setPhone(false);
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("ScanPage — universal skaner (desktop)", () => {
  it("draws the maket blocks: header, USB card with manual entry and the empty recent list", () => {
    renderScan();

    expect(screen.getByRole("heading", { level: 1, name: "QR skaner" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Orqaga/ })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /Skaner ovozi/ })).toHaveAttribute("href", "/settings");
    expect(screen.getByRole("heading", { name: "USB skaner ham tayyor" })).toBeInTheDocument();
    expect(screen.getByText("Tinglanmoqda")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Kodni qo'lda kiriting" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Oxirgi skanerlar" })).toBeInTheDocument();
    expect(screen.getByText("Hali skan yo'q")).toBeInTheDocument();
  });

  it("resolves a USB scan, announces the found order and opens its page", async () => {
    renderScan();

    hidScan(TOKEN.toUpperCase());

    // Ichki (24 hex) token kichik harfga keltiriladi — Caps Lock yoqiq skaner ham topadi.
    expect(fetchMock).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ notFound: expect.any(Object) }));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(`/scan/${TOKEN}`));
    expect(feedbackMock).toHaveBeenCalledWith("success", "№EL-110226 · Buyurtma topildi", "keyboard", { voice: false });
  });

  it("skan auditi #97: birinchi kod ochilayotganda kelgan BOSHQA kod rad etilmaydi — oxirgi skan ochiladi", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise((done) => (resolve = done)));
    renderScan();

    hidScan("PARCEL-A");
    hidScan("PARCEL-B");

    // Ibora (`voice`) 4-argumentda — shu tur va manbadagi hech qanday chaqiruv yo'q.
    expect(feedbackMock.mock.calls.filter(([type, , source]) => type === "error" && source === "keyboard")).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith("PARCEL-B", expect.objectContaining({ fresh: false }));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith("/scan/PARCEL-B"));
    // Almashtirilgan A ning kech javobi hech narsa ochmaydi.
    await act(async () => resolve({ type: "order", data: ORDER }));
    await new Promise((done) => setTimeout(done, 400));
    expect(navigateMock).toHaveBeenCalledTimes(1);
  });

  it("ochilayotgan kodning qo'shaloq o'qishi e'tiborsiz — bitta so'rov, bitta ochilish", async () => {
    renderScan();

    hidScan("PARCEL-A");
    hidScan("PARCEL-A");

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith("/scan/PARCEL-A"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(feedbackMock).not.toHaveBeenCalledWith("duplicate", undefined, "keyboard");
  });

  it("keeps the scanner open on a not-found code and explains it in the result card", async () => {
    fetchMock.mockRejectedValue(notFound());
    renderScan();

    hidScan("PARCEL-404");

    const card = await screen.findByRole("region", { name: "Natija" });
    expect(within(card).getByText("Buyurtma topilmadi")).toBeInTheDocument();
    expect(within(card).getByText("PARCEL-404")).toBeInTheDocument();
    expect(feedbackMock).toHaveBeenCalledWith("missing", "Buyurtma topilmadi", "keyboard", { voice: "notFound" });
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("begona QR (403 order_not_in_your_branch, #620): lokal sarlavha, xato signali, sahifa ochilmaydi, ma'lumot yo'q", async () => {
    fetchMock.mockRejectedValue(
      Object.assign(new Error("Forbidden"), {
        response: {
          status: 403,
          data: { statusCode: 403, message: "Bu buyurtma sizning filialingizda emas", data: { reason: "order_not_in_your_branch" } },
        },
      }),
    );
    renderScan();

    hidScan("ORD-77031");

    const card = await screen.findByRole("region", { name: "Natija" });
    expect(within(card).getByText("Bu buyurtma sizning filialingizda emas")).toBeInTheDocument();
    expect(within(card).queryByText("Kodni tekshirib bo'lmadi")).not.toBeInTheDocument();
    // Raqam noma'lum (javobda ma'lumot yo'q) — faqat o'qilgan matn.
    expect(within(card).getByText("O'qilgan matn")).toBeInTheDocument();
    expect(within(card).getByText("ORD-77031")).toBeInTheDocument();
    expect(within(card).queryByText(/№/)).not.toBeInTheDocument();
    expect(feedbackMock).toHaveBeenCalledWith("error", "Bu buyurtma sizning filialingizda emas", "keyboard");
    expect(navigateMock).not.toHaveBeenCalled();
    // Kulrang qulf (tizim-errors §02, `/scan/:token` dagidek) — qizil emas.
    const alert = within(card).getByTestId("scan-outcome");
    expect(alert).toHaveClass("bg-sunken");
    expect(alert).not.toHaveClass("bg-danger-soft");
  });

  it("503 branch_scope_unavailable: «Filialingizni aniqlab bo'lmadi» va izoh", async () => {
    fetchMock.mockRejectedValue(
      Object.assign(new Error("Unavailable"), {
        response: { status: 503, data: { statusCode: 503, message: "x", data: { reason: "branch_scope_unavailable" } } },
      }),
    );
    renderScan();

    hidScan("ORD-77032");

    const card = await screen.findByRole("region", { name: "Natija" });
    expect(within(card).getByText("Filialingizni aniqlab bo'lmadi")).toBeInTheDocument();
    expect(within(card).getByText("Birozdan so'ng qayta urinib ko'ring.")).toBeInTheDocument();
    expect(feedbackMock).toHaveBeenCalledWith(
      "error",
      "Filialingizni aniqlab bo'lmadi. Birozdan so'ng qayta urinib ko'ring.",
      "keyboard",
    );
    // Vaqtinchalik tizim xatosi — qizil qoladi.
    expect(within(card).getByTestId("scan-outcome")).toHaveClass("bg-danger-soft");
  });

  it("shows the read text of an invalid QR and never asks the server", async () => {
    renderScan();

    hidScan("#!!?#");

    const card = await screen.findByRole("region", { name: "Natija" });
    expect(within(card).getByText("Bu QR kod skaner uchun yaroqsiz")).toBeInTheDocument();
    expect(within(card).getByText("O'qilgan matn")).toBeInTheDocument();
    expect(within(card).getByText("#!!?#")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a foreign site QR (no /scan/) is «yaroqsiz» with its full text — its last path segment is never looked up", async () => {
    const user = userEvent.setup();
    renderScan();

    await user.type(screen.getByRole("textbox", { name: "Kodni qo'lda kiriting" }), "https://barakashop.uz/mahsulot/48213");
    await user.click(screen.getByRole("button", { name: "Ochish" }));

    const card = await screen.findByRole("region", { name: "Natija" });
    expect(within(card).getByText("Bu QR kod skaner uchun yaroqsiz")).toBeInTheDocument();
    expect(within(card).getByText("https://barakashop.uz/mahsulot/48213")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(feedbackMock).toHaveBeenCalledWith("error", "Bu QR kod skaner uchun yaroqsiz", "manual", { voice: "invalid" });
  });

  it("never peeks a market QR (MCR-): it is single-use — points to the Cancelled page instead", async () => {
    renderScan("registrator");

    hidScan("MCR-abcDEF123");

    const card = await screen.findByRole("region", { name: "Natija" });
    expect(within(card).getByText("Bu market QR kodi")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(feedbackMock).toHaveBeenCalledWith("error", "Bu market QR kodi", "keyboard", { voice: "invalid" });
  });

  it("skan auditi #30/#53: «topilmadi»dan keyin darhol qayta skan — «Allaqachon» emas, qayta tekshiriladi", async () => {
    fetchMock.mockRejectedValueOnce(notFound());
    renderScan();

    hidScan("PARCEL-404");
    await screen.findByRole("region", { name: "Natija" });
    feedbackMock.mockClear();
    hidScan("PARCEL-404");

    expect(feedbackMock).not.toHaveBeenCalledWith("duplicate", undefined, "keyboard");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith("/scan/PARCEL-404"));
    // 404 xotirasi (`notFoundMemory`) — bitta, skaner kodi undan o'tadi: serverga qayta bormaydi (`fetchScanDetail`).
    const [first, second] = fetchMock.mock.calls.map(([, options]) => options);
    expect(first).toEqual({ notFound: expect.any(Object), fresh: false });
    expect(second.notFound).toBe(first.notFound);
  });

  it("tarmoq xatosidan keyin qayta skan ham qayta so'raydi; xato «topilmadi» deb ko'rsatilmaydi", async () => {
    fetchMock.mockRejectedValueOnce(
      Object.assign(new Error("Network Error"), { isAxiosError: true, code: "ERR_NETWORK", request: {} }),
    );
    renderScan();

    hidScan("PARCEL-NET");
    const card = await screen.findByRole("region", { name: "Natija" });
    expect(within(card).getByText("Kodni tekshirib bo'lmadi")).toBeInTheDocument();
    expect(within(card).queryByText("Buyurtma topilmadi")).not.toBeInTheDocument();
    hidScan("PARCEL-NET");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith("/scan/PARCEL-NET"));
  });

  it("429 (so'rov cheklovi) — «Juda tez skanerlanmoqda», «topilmadi» emas", async () => {
    fetchMock.mockRejectedValueOnce(
      Object.assign(new Error("Too Many Requests"), {
        isAxiosError: true,
        response: { status: 429, data: { message: "ThrottlerException: Too Many Requests" } },
      }),
    );
    renderScan();

    hidScan("PARCEL-429");

    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith(
        "error",
        "Juda tez skanerlanmoqda — bir soniya kuting va qayta skanerlang",
        "keyboard",
        { voice: "wait" },
      ),
    );
    // Ibora (`voice`) 4-argumentda — shu tur va manbadagi hech qanday chaqiruv yo'q.
    expect(feedbackMock.mock.calls.filter(([type, , source]) => type === "missing" && source === "keyboard")).toEqual([]);
  });

  it("muvaffaqiyatli ochilgan kodning qo'shaloq o'qishi (ochilish oldidan) — takror so'rov yo'q", async () => {
    renderScan();

    hidScan("PARCEL-OK");
    await waitFor(() => expect(feedbackMock).toHaveBeenCalledWith("success", "№EL-110226 · Buyurtma topildi", "keyboard", { voice: false }));
    hidScan("PARCEL-OK");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(navigateMock).toHaveBeenCalledTimes(1));
  });

  it("ignores a 1–3 character Enter in the manual field (human typing, not a scan)", () => {
    renderScan();

    hidScan("ab");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(feedbackMock).not.toHaveBeenCalled();
  });

  it("opens a code or /scan/ link typed into the manual entry form", async () => {
    const user = userEvent.setup();
    renderScan();

    await user.type(screen.getByRole("textbox", { name: "Kodni qo'lda kiriting" }), "https://elchi.uz/scan/BTB-a8c3d4e5");
    await user.click(screen.getByRole("button", { name: "Ochish" }));

    expect(fetchMock).toHaveBeenCalledWith("BTB-a8c3d4e5", expect.objectContaining({ notFound: expect.any(Object) }));
  });

  it("asks for a code when the manual form is submitted empty", async () => {
    const user = userEvent.setup();
    renderScan();

    await user.click(screen.getByRole("button", { name: "Ochish" }));

    expect(await screen.findByText("Kodni kiriting")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists recent scans of this user on this device, each opening its result page", () => {
    recordScanHistory("u-1", {
      token: "BTB-a8c3d4e5",
      kind: "package",
      ref: "B-137",
      name: null,
      place: "Chilonzor qabul punkti",
      count: 8,
      at: Date.now(),
    });
    recordScanHistory("someone-else", {
      token: "tok-other",
      kind: "order",
      ref: "999",
      name: "Boshqa mijoz",
      place: null,
      count: null,
      at: Date.now(),
    });
    renderScan();

    const link = screen.getByRole("link", { name: /Paket B-137/ });
    expect(link).toHaveAttribute("href", "/scan/BTB-a8c3d4e5");
    expect(within(link).getByText("Chilonzor qabul punkti · 8 ta buyurtma")).toBeInTheDocument();
    expect(screen.queryByText(/Boshqa mijoz/)).not.toBeInTheDocument();
  });

  it("rejects a second camera code inside the 700 ms pause with «Juda tez»", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise((done) => (resolve = done)));
    renderScan();
    await waitFor(() => expect(camera.onDecode).not.toBeNull());

    act(() => camera.onDecode!("PARCEL-A"));
    act(() => camera.onDecode!("PARCEL-B"));

    expect(await screen.findByText("Juda tez — skan qabul qilinmadi")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ type: "order", data: ORDER }));
  });
});

describe("ScanPage — telefon (to'liq ekran kamera)", () => {
  it("shows the maket bottom: empty «last» row, manual entry and close", () => {
    setPhone(true);
    renderScan("courier", { mode: "info" });

    expect(screen.getByRole("heading", { name: "QR skaner" })).toBeInTheDocument();
    expect(screen.getByText("Kod topilishi bilan kerakli sahifa o'zi ochiladi")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Qo'lda kiritish" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skanerni yopish" })).toBeInTheDocument();
    // Universal skanerda «Yopish» tepada — pastda ikkinchi «Yopish» yo'q.
    expect(screen.queryByRole("button", { name: "Yopish" })).not.toBeInTheDocument();
  });

  it("puts the torch next to manual entry when the device has one", async () => {
    setPhone(true);
    camera.state = { ...camera.state, hasTorch: true };
    renderScan("courier", { mode: "info" });

    const video = document.querySelector("video");
    act(() => {
      video?.dispatchEvent(new Event("playing"));
    });

    expect(await screen.findByRole("button", { name: "Chiroq", pressed: false })).toBeInTheDocument();
  });

  it("links the last scan row to its result page", () => {
    setPhone(true);
    recordScanHistory("u-1", {
      token: TOKEN,
      kind: "order",
      ref: "10241",
      name: "Dilnoza Karimova",
      place: "Chilonzor tumani",
      count: null,
      at: Date.now(),
    });
    renderScan("courier", { mode: "info" });

    const link = screen.getByRole("link", { name: /Oxirgi: №EL-110241 · Buyurtma/ });
    expect(link).toHaveAttribute("href", `/scan/${TOKEN}`);
    expect(within(link).getByText(/Dilnoza Karimova · Bugun/)).toBeInTheDocument();
  });

  it("opens manual entry as a sheet with «Ochish»", async () => {
    const user = userEvent.setup();
    setPhone(true);
    renderScan("courier", { mode: "info" });

    await user.click(screen.getByRole("button", { name: "Qo'lda kiritish" }));
    const dialog = await screen.findByRole("dialog", { name: "Kodni qo'lda kiriting" });
    await user.type(within(dialog).getByRole("textbox"), "POST-k1x2-ab");
    await user.click(within(dialog).getByRole("button", { name: "Ochish" }));

    expect(fetchMock).toHaveBeenCalledWith("POST-k1x2-ab", expect.objectContaining({ notFound: expect.any(Object) }));
  });
});

describe("ScanPage — market roli", () => {
  it("is not a scanner for the market role", () => {
    renderScan("market");

    expect(screen.getByRole("heading", { level: 1, name: "Skaner market roli uchun emas" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Bosh sahifaga/ })).toHaveAttribute("href", "/");
    expect(document.querySelector("video")).toBeNull();
  });
});

/* ─── 3-bosqich: rejimlar ──────────────────────────────────────────────── */

const MODE_GROUP = { name: "Skaner rejimi" } as const;
const OTHER_TOKEN = "b1b2c3d4e5f60718293a4b5c";

const assignOk = (id: string, name: string, idempotent = false) => ({
  statusCode: 200,
  data: {
    idempotent,
    order_id: id,
    post_id: "p-1",
    post_created: false,
    order: { id, order_number: id, customer: { name }, district: "Yunusobod tumani" },
  },
});

const otherCourier = () =>
  Object.assign(new Error("Bad request"), {
    isAxiosError: true,
    response: { status: 400, data: { message: "Buyurtma allaqachon boshqa kuryerga biriktirilgan" } },
  });

/** Telefonda «Qo'lda kiritish» varag'i orqali kod (kamera skani bilan bitta handler). */
const enterManual = async (user: ReturnType<typeof userEvent.setup>, code: string, submit: string) => {
  await user.click(screen.getAllByRole("button", { name: "Qo'lda kiritish" })[0]);
  const dialog = await screen.findByRole("dialog", { name: "Kodni qo'lda kiriting" });
  await user.type(within(dialog).getByRole("textbox"), code);
  await user.click(within(dialog).getByRole("button", { name: submit }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Kodni qo'lda kiriting" })).not.toBeInTheDocument());
};

describe("ScanPage — rejimlar (3-bosqich)", () => {
  it("superadmin: 5 ta rejim — ochiladigan ro'yxat (segmentga sig'maydi), «Kuryerga biriktirish» yo'q (backend 403)", async () => {
    const user = userEvent.setup();
    renderScan("superadmin");

    expect(screen.queryByRole("radiogroup", MODE_GROUP)).not.toBeInTheDocument();
    const select = screen.getByRole("combobox", MODE_GROUP);
    expect(select).toHaveTextContent("Ma'lumot");
    await user.click(select);
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "Ma'lumot",
      "Qabul qilish",
      "Pochtani jo'natish",
      "Rad etilgan pochta",
      "Marketga topshirish",
    ]);
  });

  it("filial turi aniqlanmagan menejer — bitta rejim, segment chizilmaydi", () => {
    renderScan("manager");
    expect(screen.queryByRole("radiogroup", MODE_GROUP)).not.toBeInTheDocument();
  });

  it("menejer REGIONAL: «Biriktirish» → /dispatch, kamera ochiq holda; tanlov qurilmada eslab qolinadi", async () => {
    const user = userEvent.setup();
    renderScan("manager", { branchType: "REGIONAL" });

    // 4 ta rejim («Pochtadan qabul» 2026-11-07) — segmentga sig'maydi, ochiladigan ro'yxat.
    expect(screen.queryByRole("radiogroup", MODE_GROUP)).not.toBeInTheDocument();
    await user.click(screen.getByRole("combobox", MODE_GROUP));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "Ma'lumot",
      "Pochtadan qabul",
      "Biriktirish",
      "Rad etilgan pochta",
    ]);
    await user.click(screen.getByRole("option", { name: "Biriktirish" }));

    expect(navigateMock).toHaveBeenCalledWith("/dispatch", { state: { openScanner: { targetId: "dispatch" } } });
    expect(window.localStorage.getItem("elchi:scan-mode:v1:u-1")).toBe("dispatch");
  });

  it("«Kuryerga biriktirish» rejimida o'qilgan buyurtma kodi /dispatch ga olib o'tiladi (savat — o'sha sahifa handler'i)", () => {
    renderScan("registrator", { branchType: "REGIONAL", mode: "dispatch" });

    hidScan(TOKEN.toUpperCase());

    expect(navigateMock).toHaveBeenCalledWith("/dispatch", {
      state: { openScanner: { targetId: "dispatch", pendingScan: { raw: TOKEN, source: "keyboard" } } },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("«Kuryerga biriktirish» rejimida paket kodi rad etiladi, sahifa almashmaydi", () => {
    renderScan("manager", { branchType: "REGIONAL", mode: "dispatch" });

    hidScan("BTB-00042");

    expect(navigateMock).not.toHaveBeenCalled();
    expect(feedbackMock).toHaveBeenCalledWith(
      "error",
      "Bu buyurtma QR kodi emas — savatga faqat buyurtma qo'shiladi",
      "keyboard",
      { voice: "invalid" },
    );
  });

  it("«Qabul qilish» → market varag'i (son, qidiruv) → /new-orders/<id>, kamera ochiq holda", async () => {
    const user = userEvent.setup();
    marketsMock.mockResolvedValue({
      data: [
        { market_id: "7", orders_count: 6, total_price_sum: 1, market: { name: "Urgut Savdo", phone_number: "" } },
        { market_id: "8", orders_count: 2, total_price_sum: 1, market: { name: "Baraka Shop", phone_number: "" } },
      ],
    });
    renderScan("manager", { branchType: "HQ" });

    await user.click(within(screen.getByRole("radiogroup", MODE_GROUP)).getByRole("radio", { name: "Qabul qilish" }));
    const sheet = await screen.findByRole("dialog", { name: "Marketni tanlang" });
    expect(await within(sheet).findByText("6 ta yangi buyurtma")).toBeInTheDocument();
    await user.type(within(sheet).getByRole("searchbox"), "baraka");
    expect(within(sheet).queryByText("Urgut Savdo")).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: /Baraka Shop/ }));

    expect(navigateMock).toHaveBeenCalledWith("/new-orders/8", {
      state: { openScanner: { targetId: "new-orders:market:8" } },
    });
  });

  it("«Qabul qilish»da market tanlanmay skanerlansa — «Avval marketni tanlang» va varaq ochiladi", async () => {
    marketsMock.mockResolvedValue({ data: [] });
    renderScan("superadmin", { mode: "receive" });

    expect(screen.getByRole("button", { name: "Marketni tanlang" })).toBeInTheDocument();
    hidScan(TOKEN);

    expect(feedbackMock).toHaveBeenCalledWith("error", "Avval marketni tanlang", "keyboard");
    expect(await screen.findByRole("dialog", { name: "Marketni tanlang" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("ruxsatdan tushgan rejim (menejer HQ da saqlangan «Biriktirish») — sukutga qaytadi", () => {
    renderScan("manager", { branchType: "HQ", mode: "dispatch" });
    expect(within(screen.getByRole("radiogroup", MODE_GROUP)).getByRole("radio", { name: "Ma'lumot" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});

/* ─── vNcGDnNh 2-band: pochta va marketga topshirish rejimlari ───────────── */

const MAIL_TOKEN = "POST-mh2k9x-a1b2";
const postScan = (post: Record<string, unknown>) => ({ type: "post", data: { statusCode: 200, data: post } });

/** Ochiladigan ro'yxatda (yon panel, 3 tadan ko'p rejim) rejim tanlash. */
const pickMode = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  await user.click(screen.getByRole("combobox", MODE_GROUP));
  await user.click(await screen.findByRole("option", { name: label }));
};

describe("ScanPage — «Pochtani jo'natish», «Rad etilgan pochta», «Marketga topshirish» (vNcGDnNh)", () => {
  it("«Pochtani jo'natish» → yangi pochtalar varag'i → /mails/:id, kamera jo'natish maqsadida (ro'yxatdagi holat bilan)", async () => {
    const user = userEvent.setup();
    sendableMock.mockResolvedValue({
      statusCode: 200,
      data: [
        { id: "2486", order_quantity: 6, region_id: "14", region: { id: "14", name: "Samarqand" } },
        { id: "2490", order_quantity: 2, region_id: "3", region: { id: "3", name: "Buxoro" } },
      ],
    });
    renderScan("superadmin");

    await pickMode(user, "Pochtani jo'natish");
    const sheet = await screen.findByRole("dialog", { name: "Pochtani tanlang" });
    expect(await within(sheet).findByText("Samarqand · 6 ta buyurtma")).toBeInTheDocument();
    expect(sendableMock).toHaveBeenCalledWith(expect.anything(), { role: "superadmin", branchId: "" });
    // Yon panel: rejim izohi va amal.
    expect(screen.getByRole("heading", { level: 1, name: "QR skaner" })).toBeInTheDocument();
    await user.type(within(sheet).getByRole("searchbox"), "buxoro");
    expect(within(sheet).queryByText("Pochta №2486")).not.toBeInTheDocument();
    await user.clear(within(sheet).getByRole("searchbox"));
    await user.click(within(sheet).getByRole("button", { name: /Pochta №2486/ }));

    expect(navigateMock).toHaveBeenCalledWith("/mails/2486", {
      state: {
        fromTab: "today",
        fallbackRegionId: "14",
        fallbackRegionName: "Samarqand",
        openScanner: { targetId: "mail:2486:send" },
      },
    });
    expect(window.localStorage.getItem("elchi:scan-mode:v1:u-1")).toBe("sendMail");
  });

  it("«Pochtani jo'natish»: ro'yxat bo'sh — «Jo'natiladigan yangi pochta yo'q»", async () => {
    sendableMock.mockResolvedValue({ statusCode: 200, data: [] });
    const user = userEvent.setup();
    renderScan("superadmin", { mode: "sendMail" });

    await user.click(screen.getByRole("button", { name: "Pochtani tanlang" }));
    const sheet = await screen.findByRole("dialog", { name: "Pochtani tanlang" });
    expect(await within(sheet).findByText("Jo'natiladigan yangi pochta yo'q")).toBeInTheDocument();
  });

  it("«Pochtani jo'natish»: pochta QR'i (yangi pochta) → o'sha pochta, kamera ochiq; varaqsiz", async () => {
    fetchMock.mockResolvedValue(postScan({ id: "2486", status: "new", region_id: "14", order_quantity: 6 }));
    renderScan("superadmin", { mode: "sendMail" });

    hidScan(MAIL_TOKEN);

    expect(fetchMock).toHaveBeenCalledWith(MAIL_TOKEN, expect.objectContaining({ notFound: expect.any(Object) }));
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith("/mails/2486", {
        state: {
          fromTab: "today",
          fallbackRegionId: "14",
          openScanner: { targetId: "mail:2486:send" },
        },
      }),
    );
    expect(feedbackMock).toHaveBeenCalledWith("success", "Pochta №2486 topildi", "keyboard", { voice: false });
    expect(sendableMock).not.toHaveBeenCalled();
  });

  it("«Pochtani jo'natish»: jo'natilgan pochta QR'i — sababi bilan, sahifa ochilmaydi", async () => {
    fetchMock.mockResolvedValue(postScan({ id: "2471", status: "sent" }));
    renderScan("admin", { mode: "sendMail" });

    hidScan(MAIL_TOKEN);

    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith(
        "error",
        "Bu pochta jo'natishga tayyor emas — faqat yangi pochta jo'natiladi",
        "keyboard",
      ),
    );
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("pochta rejimida buyurtma kodi — «Bu pochta QR kodi emas», so'rov yo'q; topilmagan pochta — «Pochta topilmadi»", async () => {
    renderScan("superadmin", { mode: "sendMail" });

    hidScan(TOKEN);
    expect(feedbackMock).toHaveBeenCalledWith(
      "error",
      "Bu pochta QR kodi emas — pochta QR kodini o'qing yoki ro'yxatdan tanlang",
      "keyboard",
      { voice: "invalid" },
    );
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockRejectedValue(notFound());
    hidScan(MAIL_TOKEN);
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("missing", "Pochta topilmadi", "keyboard", { voice: "notFound" }),
    );
    expect(navigateMock).not.toHaveBeenCalled();

    // Skan auditi #30: topilmagan pochtaning darhol qayta skani — «takror» emas, qayta tekshiriladi.
    feedbackMock.mockClear();
    hidScan(MAIL_TOKEN);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(feedbackMock).not.toHaveBeenCalledWith("duplicate", undefined, "keyboard");
  });

  it("menejer HQ: segmentda «Rad etilgan» → rad etilgan pochtalar (kuryer bilan) → /mails/:id `type: refused`", async () => {
    const user = userEvent.setup();
    refusedMock.mockResolvedValue({
      data: [
        {
          id: "2476",
          order_quantity: 3,
          region_id: "14",
          region: { id: "14", name: "Samarqand" },
          courier: { name: "Akmal Karimov" },
        },
      ],
    });
    renderScan("manager", { branchType: "HQ" });

    const group = screen.getByRole("radiogroup", MODE_GROUP);
    expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Ma'lumot",
      "Qabul qilish",
      "Rad etilgan",
    ]);
    await user.click(within(group).getByRole("radio", { name: "Rad etilgan" }));
    const sheet = await screen.findByRole("dialog", { name: "Pochtani tanlang" });
    expect(await within(sheet).findByText("Samarqand · Akmal Karimov · 3 ta buyurtma")).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: /Pochta №2476/ }));

    expect(navigateMock).toHaveBeenCalledWith("/mails/2476", {
      state: {
        fromTab: "refused",
        type: "refused",
        fallbackRegionId: "14",
        fallbackRegionName: "Samarqand",
        openScanner: { targetId: "mail:2476:refused" },
      },
    });
  });

  it("«Rad etilgan pochta»: rad etilgan pochta QR'i → o'sha pochta; yangi pochta QR'i — «rad etilgan emas»", async () => {
    fetchMock.mockResolvedValueOnce(postScan({ id: "2490", status: "new" }));
    renderScan("superadmin", { mode: "refusedMail" });

    hidScan(MAIL_TOKEN);
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("error", "Bu pochta rad etilgan emas — uni «Ma'lumot» rejimida oching", "keyboard"),
    );
    expect(navigateMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(postScan({ id: "2476", status: "canceled", region_id: "14" }));
    hidScan("PST-2476-qr");
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith("/mails/2476", {
        state: {
          fromTab: "refused",
          type: "refused",
          fallbackRegionId: "14",
          openScanner: { targetId: "mail:2476:refused" },
        },
      }),
    );
  });

  it("⭐ filial menejeri: Bosh ofis qaytargan pochta — `returnedByHq`; o'z filiali jo'natgani — faqat ko'rish, kamerasiz", async () => {
    const returned = { status: "canceled", returned_from_post_id: "2400", courier: null };
    fetchMock.mockResolvedValueOnce(postScan({ id: "2476", branch_id: "b-1", ...returned }));
    const first = renderScan("manager", { branchType: "REGIONAL", mode: "refusedMail" });
    hidScan(MAIL_TOKEN);
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith("/mails/2476", {
        state: {
          fromTab: "refused",
          type: "refused",
          returnedByHq: true,
          openScanner: { targetId: "mail:2476:refused" },
        },
      }),
    );
    first.unmount();
    navigateMock.mockReset();

    fetchMock.mockResolvedValueOnce(postScan({ id: "2490", status: "canceled", branch_id: "hq", courier: null }));
    renderScan("manager", { branchType: "REGIONAL", mode: "refusedMail" });
    hidScan("PST-2490-qr");
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith("/mails/2490", {
        state: { fromTab: "refused", type: "refused", direction: "outgoing" },
      }),
    );
  });

  it("«Marketga topshirish» → bekorlari bor marketlar → /new-orders/cancelled/:id, kamera topshirish maqsadida", async () => {
    const user = userEvent.setup();
    cancelledMock.mockResolvedValue({
      data: [
        { market_id: "201", orders_count: 3, total_price_sum: 761000, market: { id: "201", name: "Baraka Shop" } },
        { market_id: "202", orders_count: 1, total_price_sum: 96000, market: { id: "202", name: "Nur Elektronika" } },
      ],
    });
    renderScan("registrator", { branchType: "HQ" });

    await pickMode(user, "Marketga topshirish");
    const sheet = await screen.findByRole("dialog", { name: "Marketni tanlang" });
    expect(await within(sheet).findByText("3 ta bekor qilingan buyurtma")).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: /Baraka Shop/ }));

    expect(navigateMock).toHaveBeenCalledWith("/new-orders/cancelled/201", {
      state: { openScanner: { targetId: "cancelled-handover:201" } },
    });
  });

  it("«Marketga topshirish»: market tanlanmay skanerlansa (market QR ham) — «Avval marketni tanlang» va varaq", async () => {
    cancelledMock.mockResolvedValue({ data: [] });
    renderScan("admin", { mode: "handover" });

    hidScan("MCR-201-e2e-0001");

    expect(feedbackMock).toHaveBeenCalledWith("error", "Avval marketni tanlang", "keyboard");
    const sheet = await screen.findByRole("dialog", { name: "Marketni tanlang" });
    expect(await within(sheet).findByText("Topshiriladigan bekor qilingan buyurtma yo'q")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("telefon: 5 ta rejim — «Rejim: Ma'lumot» → rejimlar varag'i → «Marketga topshirish» → market varag'i", async () => {
    const user = userEvent.setup();
    setPhone(true);
    cancelledMock.mockResolvedValue({
      data: [{ market_id: "201", orders_count: 3, total_price_sum: 1, market: { id: "201", name: "Baraka Shop" } }],
    });
    renderScan("superadmin");

    expect(screen.queryByRole("radiogroup", { name: "QR skaner" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Rejim: Ma'lumot" }));
    const modesSheet = await screen.findByRole("dialog", { name: "Skaner rejimi" });
    const group = within(modesSheet).getByRole("radiogroup", MODE_GROUP);
    expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Ma'lumot",
      "Qabul qilish",
      "Pochtani jo'natish",
      "Rad etilgan pochta",
      "Marketga topshirish",
    ]);
    expect(within(group).getByRole("radio", { name: "Ma'lumot" })).toHaveAttribute("aria-checked", "true");
    await user.click(within(group).getByRole("radio", { name: "Marketga topshirish" }));

    const sheet = await screen.findByRole("dialog", { name: "Marketni tanlang" });
    expect(await within(sheet).findByText("3 ta bekor qilingan buyurtma")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Marketga topshirish" })).toBeInTheDocument();
    expect(window.localStorage.getItem("elchi:scan-mode:v1:u-1")).toBe("handover");
  });
});

describe("ScanPage — kuryer «O'zimga olish» (telefon)", () => {
  it("sukut rejim: ketma-ket skan → har biri `scan-assign`, ro'yxatda natija; kamera yopilmaydi", async () => {
    const user = userEvent.setup();
    setPhone(true);
    assignMock
      .mockResolvedValueOnce(assignOk("10191", "Lobar Yusupova"))
      .mockResolvedValueOnce(assignOk("10172", "Sardor Qodirov", true));
    renderScan("courier");

    expect(screen.getByRole("heading", { name: "O'zimga olish" })).toBeInTheDocument();
    expect(within(screen.getByRole("radiogroup", { name: "O'zimga olish" })).getByRole("radio", { name: "O'zimga olish" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await enterManual(user, TOKEN, "Olish");
    await waitFor(() => expect(assignMock).toHaveBeenCalledWith(TOKEN));
    expect(await screen.findByText("№EL-110191 · Lobar Yusupova")).toBeInTheDocument();
    expect(screen.getByText("Sizga biriktirildi · Yunusobod tumani")).toBeInTheDocument();
    // «Ovozli xabar»: kuryer o'ziga oldi — «Biriktirildi».
    expect(feedbackMock).toHaveBeenCalledWith("success", "№EL-110191 sizga biriktirildi", undefined, { voice: "assigned" });

    await enterManual(user, OTHER_TOKEN, "Olish");
    await waitFor(() => expect(assignMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("№EL-110172 · Sardor Qodirov")).toBeInTheDocument();
    expect(screen.getByText("Allaqachon sizda · Yunusobod tumani")).toBeInTheDocument();
    // Hisoblagich faqat yangi biriktirilganlarni sanaydi («Allaqachon sizda» — yo'q).
    expect(screen.getByText("ta biriktirildi").parentElement).toHaveTextContent(/^1\s*ta biriktirildi$/);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("boshqa kuryerniki — «Boshqa kuryerda: <ism>» (buyurtma bir marta o'qiladi), so'rov takrorlanmaydi", async () => {
    const user = userEvent.setup();
    setPhone(true);
    assignMock
      .mockRejectedValueOnce(otherCourier())
      .mockResolvedValueOnce(assignOk("10191", "Lobar Yusupova"))
      .mockRejectedValueOnce(otherCourier());
    fetchMock.mockResolvedValue({
      type: "order",
      data: { ...ORDER, id: "10251", customer: { name: "Gulnora Tojiboyeva" }, courier: { name: "Sherzod Nazarov" } },
    });
    renderScan("courier");

    await enterManual(user, TOKEN, "Olish");

    expect(await screen.findByText("Boshqa kuryerda: Sherzod Nazarov")).toBeInTheDocument();
    expect(screen.getByText("№EL-110251 · Gulnora Tojiboyeva")).toBeInTheDocument();
    // Maket `courier-scan-other-courier`: sarlavha + izoh; raqam va kuryer aniqlangach izoh ovozsiz yangilanadi.
    expect(feedbackMock).toHaveBeenCalledWith("error", "Boshqa kuryerga biriktirilgan", undefined, {
      text: "Menejerga xabar bering.",
    });
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("error", "Boshqa kuryerga biriktirilgan", undefined, {
        text: "№EL-110251 · Sherzod Nazarov. Menejerga xabar bering.",
        silent: true,
      }),
    );
    expect(await screen.findByText("№EL-110251 · Sherzod Nazarov. Menejerga xabar bering.")).toBeInTheDocument();

    // Boshqa kod, keyin yana o'sha kod — buyurtma qayta o'qilmaydi, izoh darhol to'liq.
    await enterManual(user, OTHER_TOKEN, "Olish");
    await screen.findByText("№EL-110191 · Lobar Yusupova");
    feedbackMock.mockClear();
    await enterManual(user, TOKEN, "Olish");
    await waitFor(() => expect(assignMock).toHaveBeenCalledTimes(3));
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("error", "Boshqa kuryerga biriktirilgan", undefined, {
        text: "№EL-110251 · Sherzod Nazarov. Menejerga xabar bering.",
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("xato sababi qatorda; paket kodi so'rovsiz rad etiladi", async () => {
    const user = userEvent.setup();
    setPhone(true);
    assignMock.mockRejectedValueOnce(
      Object.assign(new Error("Bad request"), {
        isAxiosError: true,
        response: { status: 400, data: { message: "Buyurtma paketga joylangan" } },
      }),
    );
    renderScan("courier");

    await enterManual(user, TOKEN, "Olish");
    // Kamera xabari va ro'yxat qatori — ikkalasida ham backend sababi.
    expect((await screen.findAllByText("Buyurtma paketga joylangan")).length).toBeGreaterThan(0);

    await enterManual(user, "BTB-00042", "Olish");
    expect(feedbackMock).toHaveBeenCalledWith("error", "Bu buyurtma QR kodi emas — uni «Ma'lumot» rejimida oching", "manual", { voice: "invalid" });
    expect(assignMock).toHaveBeenCalledTimes(1);
  });

  it("⭐ 100 tadan ko'p «O'zimga olish» — xulosa hammasini sanaydi (ro'yxat oxirgi 100 tasini saqlasa ham)", async () => {
    const user = userEvent.setup();
    setPhone(true);
    const COUNT = 103;
    const tokenOf = (index: number) => `beef00${String(index).padStart(18, "0")}`;
    let assigned = 0;
    assignMock.mockImplementation(() => {
      assigned += 1;
      return Promise.resolve(assignOk(String(30000 + assigned), `Mijoz ${assigned}`));
    });
    renderScan("courier");

    for (let index = 1; index <= COUNT; index += 1) {
      hidScan(tokenOf(index));
      await waitFor(() => expect(assignMock).toHaveBeenCalledTimes(index));
    }
    await screen.findByText(`№EL-${130000 + COUNT} · Mijoz ${COUNT}`);

    await user.click(screen.getByRole("button", { name: "Tugatish" }));
    const summary = await screen.findByRole("dialog", { name: "Skanerlash yakunlandi" });
    // Ilgari xulosa ro'yxatdan (`slice(0, 100)`) sanalardi — «100 ta».
    expect(within(summary).getByText(`${COUNT} ta buyurtma sizga biriktirildi`)).toBeInTheDocument();
  });

  it("«Tugatish» — kesh yangilanadi va xulosa: N ta biriktirildi", async () => {
    const user = userEvent.setup();
    setPhone(true);
    assignMock.mockResolvedValueOnce(assignOk("10191", "Lobar Yusupova")).mockRejectedValueOnce(otherCourier());
    fetchMock.mockRejectedValue(notFound());
    renderScan("courier");

    await enterManual(user, TOKEN, "Olish");
    await screen.findByText("№EL-110191 · Lobar Yusupova");
    await enterManual(user, OTHER_TOKEN, "Olish");
    await screen.findAllByText("Boshqa kuryerga biriktirilgan");
    // Raqam aniqlanmadi (404) — xom token emas, «Buyurtma».
    expect(screen.getByText("Buyurtma")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tugatish" }));

    const summary = await screen.findByRole("dialog", { name: "Skanerlash yakunlandi" });
    expect(within(summary).getByText("1 ta buyurtma sizga biriktirildi")).toBeInTheDocument();
    // Xulosa ochiq — kamera to'xtatilgan («Skanerlash faol» yolg'on bo'lardi, skanlar jim yo'qolardi).
    expect(screen.getByText("Kamera to'xtatildi")).toBeInTheDocument();
    expect(within(summary).getByText("Biriktirilmadi").nextSibling).toHaveTextContent("1");
    expect(invalidateMock).toHaveBeenCalledTimes(1);
    // Kamera sahifasi yopilmaydi (xulosa uning ustida).
    expect(navigateMock).not.toHaveBeenCalledWith("/");

    await user.click(within(summary).getByRole("button", { name: "Buyurtmalarimga o'tish" }));
    expect(navigateMock).toHaveBeenCalledWith("/orders");
  });

  it("«Ma'lumot» rejimiga o'tilsa — avvalgi universal skaner (bitta kod → natija sahifasi)", async () => {
    const user = userEvent.setup();
    setPhone(true);
    renderScan("courier");

    await user.click(screen.getByRole("radio", { name: "Ma'lumot" }));
    expect(screen.getByRole("heading", { name: "QR skaner" })).toBeInTheDocument();
    hidScan(TOKEN);
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(`/scan/${TOKEN}`));
    expect(assignMock).not.toHaveBeenCalled();
  });
});

// COURIER-SCAN (ega, 2026-11-17): kuryerning «Qabul qilish» rejimi olib tashlandi (skan = qabul — «O'zimga olish»).
// Skan-qabul sikli (hisoblagich, takror / kamera jimligi, ro'yxat) endi faqat menejer «Pochtadan qabul» rejimida —
// shu yerda o'sha rejim bilan tekshiriladi.
describe("ScanPage — skan-qabul sikli («Pochtadan qabul», telefon)", () => {
  /** HQ → filial o'tkazma pochtasidagi yo'ldagi buyurtma (kuryersiz, menejer filialiga). */
  const ROAD = {
    ...ORDER,
    id: "10191",
    order_number: "10191",
    status: "on_the_road",
    courier_id: null,
    holder_courier_id: null,
    branch_id: "b-1",
    post_id: "p-7",
    customer: { name: "Lobar Yusupova" },
    district: { name: "Yunusobod tumani" },
  };
  const renderReceive = () => renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });
  let patchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    setPhone(true);
    patchSpy = vi.spyOn(api, "patch").mockResolvedValue({
      data: { received_order_ids: ["10191"], already_received_order_ids: [], not_received_order_ids: [], failures: [] },
    } as never);
    fetchMock.mockResolvedValue({ type: "order", data: ROAD });
  });

  afterEach(() => {
    patchSpy.mockRestore();
  });

  it("COURIER-SCAN: kuryerda 2 ta rejim — «O'zimga olish» (sukut) va «Ma'lumot»; «Qabul qilish» yo'q", () => {
    renderScan("courier");

    expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["O'zimga olish", "Ma'lumot"]);
    expect(screen.getByRole("radio", { name: "O'zimga olish" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("radio", { name: "Qabul qilish" })).not.toBeInTheDocument();
  });

  it("COURIER-SCAN: qurilmada qolgan eski «courierReceive» rejimi — kuryer «O'zimga olish» da ochiladi", () => {
    renderScan("courier", { mode: "courierReceive" });

    expect(screen.getByRole("radio", { name: "O'zimga olish" })).toHaveAttribute("aria-checked", "true");
  });

  it("yo'ldagi buyurtma → `PATCH post/receive/:post_id { order_ids: [id], scan: true }`, ro'yxatda «Qabul qilindi»", async () => {
    const user = userEvent.setup();
    renderReceive();

    await enterManual(user, TOKEN, "Qabul qilish");

    await waitFor(() => expect(patchSpy).toHaveBeenCalledWith("post/receive/p-7", { order_ids: ["10191"], scan: true }));
    // Faqat buyurtma (#68): 404 da qop zaxirasi so'ralmaydi.
    expect(fetchMock).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ orderOnly: true }));
    expect(await screen.findByText("№EL-110191 · Lobar Yusupova")).toBeInTheDocument();
    expect(screen.getByText("Qabul qilindi · Yunusobod tumani")).toBeInTheDocument();
    expect(feedbackMock).toHaveBeenCalledWith("success", "№EL-110191 qabul qilindi", "manual", { voice: "received" });
    expect(screen.getByText("ta qabul qilindi").parentElement).toHaveTextContent(/^1\s*ta qabul qilindi$/);
    // Kamera sahifasi yopilmaydi — natija sahifasiga o'tilmaydi.
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("qabuldan keyin 3 s ichida o'sha kod yana o'qilsa — «allaqachon qabul qilindi», so'rov va o'tish yo'q", async () => {
    const user = userEvent.setup();
    renderReceive();

    await enterManual(user, TOKEN, "Qabul qilish");
    await screen.findByText("№EL-110191 · Lobar Yusupova");
    await enterManual(user, TOKEN, "Qabul qilish");

    expect(feedbackMock).toHaveBeenCalledWith("duplicate", "№EL-110191 allaqachon qabul qilindi", "manual");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(patchSpy).toHaveBeenCalledTimes(1);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("qabul qilingan kod 3 s dan keyin yana skanerlansa — natija sahifasi (sotish / bekor), qayta qabul so'rovi yo'q", async () => {
    const user = userEvent.setup();
    const realNow = Date.now.bind(Date);
    let shift = 0;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => realNow() + shift);
    try {
      renderReceive();

      await enterManual(user, TOKEN, "Qabul qilish");
      await screen.findByText("№EL-110191 · Lobar Yusupova");
      // Server holati endi «kutilmoqda» (qabul qilingan).
      fetchMock.mockResolvedValue({ type: "order", data: { ...ROAD, status: "waiting" } });
      shift = RECEIVED_RESCAN_COOLDOWN_MS + 500;
      await enterManual(user, TOKEN, "Qabul qilish");

      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(`/scan/${TOKEN}`));
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(patchSpy).toHaveBeenCalledTimes(1);
      expect(feedbackMock).not.toHaveBeenCalledWith("duplicate", "№EL-110191 allaqachon qabul qilindi", "manual");
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("kamerada turib qolgan qabul qilingan kod — ko'rinib turgan ekan jim; 6 s ko'rinmay turib o'qilsa — natija sahifasi", async () => {
    const realNow = Date.now.bind(Date);
    let shift = 0;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => realNow() + shift);
    try {
      renderReceive();

      await decodeFrame(TOKEN);
      await screen.findByText("№EL-110191 · Lobar Yusupova");
      feedbackMock.mockClear();
      // Darhol keyingi kadr — kamera darvozasi (1,8 s) o'zi jim qiladi.
      await decodeFrame(TOKEN);
      fetchMock.mockResolvedValue({ type: "order", data: { ...ROAD, status: "waiting" } });
      // Darvozadan o'tgan (2,5 s), lekin hook'ning 6 s jimligi ichida; jimlik surildi.
      shift = 2_500;
      await decodeFrame(TOKEN);
      // Oxirgi ko'ringanidan 4 s — hali ham jim (surma jimlik, qabuldan 6,5 s o'tgan bo'lsa ham).
      shift = 6_500;
      await decodeFrame(TOKEN);
      await act(async () => undefined);

      expect(feedbackMock).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(patchSpy).toHaveBeenCalledTimes(1);
      expect(navigateMock).not.toHaveBeenCalled();

      // 6 s dan ortiq ko'rinmadi — ataylab qayta skan: natija sahifasi (sotish / bekor), qayta qabul yo'q.
      shift = 13_000;
      await decodeFrame(TOKEN);

      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(`/scan/${TOKEN}`));
      expect(patchSpy).toHaveBeenCalledTimes(1);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("qabul qilingan posilka keyingisi bilan bir kadrda — navbatma-navbat o'qilsa ham skan seansidan chiqarilmaydi", async () => {
    const realNow = Date.now.bind(Date);
    let shift = 0;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => realNow() + shift);
    const SECOND = { ...ROAD, id: "10192", order_number: "10192", customer: { name: "Aziz Rahimov" } };
    const states = new Map<string, unknown>([
      [TOKEN, ROAD],
      [OTHER_TOKEN, SECOND],
    ]);
    fetchMock.mockImplementation(async (token: string) => ({ type: "order", data: states.get(token) }));
    try {
      renderReceive();

      await decodeFrame(TOKEN);
      await screen.findByText("№EL-110191 · Lobar Yusupova");
      states.set(TOKEN, { ...ROAD, status: "waiting" });
      shift = 1_000;
      await decodeFrame(OTHER_TOKEN);
      await screen.findByText("№EL-110192 · Aziz Rahimov");
      states.set(OTHER_TOKEN, { ...SECOND, status: "waiting" });
      // Kamera darvozasi faqat oxirgi kodni eslaydi — ikkala yorliq navbatma-navbat o'qiladi.
      for (const [at, code] of [
        [3_500, TOKEN],
        [5_000, OTHER_TOKEN],
        [8_000, TOKEN],
        [9_500, OTHER_TOKEN],
      ] as const) {
        shift = at;
        await decodeFrame(code);
      }
      await act(async () => undefined);

      expect(navigateMock).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(patchSpy).toHaveBeenCalledTimes(2);

      // Birinchi posilka 6 s dan ortiq ko'rinmadi, keyin ataylab skanerlandi — natija sahifasi.
      shift = 15_000;
      await decodeFrame(TOKEN);
      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(`/scan/${TOKEN}`));
      expect(patchSpy).toHaveBeenCalledTimes(2);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("⭐ 100 tadan ko'p qabul — hisoblagich hammasini sanaydi (ro'yxat oxirgi 100 tasini ko'rsatsa ham)", async () => {
    const COUNT = 105;
    const tokenOf = (index: number) => `c0ffee${String(index).padStart(18, "0")}`;
    const idOf = (token: string) => String(20000 + Number(token.slice(6)));
    fetchMock.mockImplementation((token: string) =>
      Promise.resolve({ type: "order", data: { ...ROAD, id: idOf(token), order_number: idOf(token) } }),
    );
    patchSpy.mockImplementation((_url: string, body: { order_ids: string[] }) =>
      Promise.resolve({
        data: { received_order_ids: body.order_ids, already_received_order_ids: [], not_received_order_ids: [], failures: [] },
      } as never),
    );
    renderReceive();

    for (let index = 1; index <= COUNT; index += 1) {
      hidScan(tokenOf(index));
      await waitFor(() => expect(patchSpy).toHaveBeenCalledTimes(index));
    }

    await waitFor(() => expect(patchSpy).toHaveBeenCalledTimes(COUNT));
    // Ilgari hisob ro'yxatdan (`slice(0, 100)`) sanalardi — 100 da to'xtab qolardi.
    await waitFor(() =>
      expect(screen.getByText("ta qabul qilindi").parentElement).toHaveTextContent(new RegExp(`^${COUNT}\\s*ta qabul qilindi$`)),
    );
  });

  it("«kutilmoqda» (qabul qilingan) buyurtma → natija sahifasi (sotish / bekor), qabul so'rovi yo'q", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ type: "order", data: { ...ROAD, status: "waiting" } });
    renderReceive();

    await enterManual(user, TOKEN, "Qabul qilish");

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(`/scan/${TOKEN}`));
    expect(feedbackMock).toHaveBeenCalledWith(
      "success",
      "№EL-110191 qabul qilingan — sotish yoki bekor qilish",
      "manual",
      { voice: false },
    );
    expect(patchSpy).not.toHaveBeenCalled();
  });

  it("backend qabul qilmasa — sababi xato sifatida; keyingi skan qayta urinadi", async () => {
    const user = userEvent.setup();
    patchSpy.mockResolvedValueOnce({
      data: {
        received_order_ids: [],
        already_received_order_ids: [],
        not_received_order_ids: ["10191"],
        failures: [{ order_id: "10191", error: "Pochta hali jo'natilmagan" }],
      },
    } as never);
    renderReceive();

    await enterManual(user, TOKEN, "Qabul qilish");
    await waitFor(() => expect(feedbackMock).toHaveBeenCalledWith("error", "Pochta hali jo'natilmagan", "manual"));

    await enterManual(user, TOKEN, "Qabul qilish");
    await waitFor(() => expect(patchSpy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Qabul qilindi · Yunusobod tumani")).toBeInTheDocument();
  });

  it("skan auditi #68: qabul so'rovi vaqti tugasa, server esa qabul qilgan bo'lsa — «Qabul qilindi», xato emas", async () => {
    const user = userEvent.setup();
    patchSpy.mockRejectedValueOnce(
      Object.assign(new Error("timeout of 20000ms exceeded"), { isAxiosError: true, code: "ECONNABORTED", request: {} }),
    );
    // Qayta o'qishda buyurtma allaqachon «kutilmoqda» (kuryersiz) — qabul bo'lgan.
    fetchMock.mockResolvedValueOnce({ type: "order", data: ROAD }).mockResolvedValueOnce({
      type: "order",
      data: { ...ROAD, status: "waiting" },
    });
    renderReceive();

    await enterManual(user, TOKEN, "Qabul qilish");

    expect(await screen.findByText("Qabul qilindi · Yunusobod tumani")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(feedbackMock).toHaveBeenCalledWith("success", "№EL-110191 qabul qilindi", "manual", { voice: "received" });
    // Ibora (`voice`) 4-argumentda — shu tur va manbadagi hech qanday chaqiruv yo'q.
    expect(feedbackMock.mock.calls.filter(([type, , source]) => type === "error" && source === "manual")).toEqual([]);
  });

  it("qabul so'rovi 5xx va buyurtma hali yo'lda — xato (qabul bo'lmagan)", async () => {
    const user = userEvent.setup();
    patchSpy.mockRejectedValueOnce(
      Object.assign(new Error("Server"), { isAxiosError: true, response: { status: 502, data: {} } }),
    );
    renderReceive();

    await enterManual(user, TOKEN, "Qabul qilish");

    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("error", "№EL-110191 qabul qilinmadi — qayta skanerlang", "manual"),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Qabul qilindi · Yunusobod tumani")).not.toBeInTheDocument();
  });

  it("paket kodi so'rovsiz rad etiladi", async () => {
    const user = userEvent.setup();
    renderReceive();

    await enterManual(user, "BTB-00042", "Qabul qilish");

    expect(feedbackMock).toHaveBeenCalledWith(
      "error",
      "Bu buyurtma QR kodi emas — uni «Ma'lumot» rejimida oching",
      "manual",
      { voice: "invalid" },
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("COURIER-SCAN: «O'zimga olish» rejimida o'zidagi yo'ldagi buyurtma — qabul: «№… sizga biriktirildi»", async () => {
    const user = userEvent.setup();
    assignMock.mockResolvedValueOnce({
      statusCode: 200,
      data: {
        idempotent: false,
        accepted: true,
        order_id: "10172",
        post_id: "p-1",
        post_created: false,
        status: "waiting",
        order: { id: "10172", order_number: "10172", status: "waiting", customer: { name: "Sardor Qodirov" } },
      },
    });
    renderScan("courier");

    await enterManual(user, TOKEN, "Olish");

    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("success", "№EL-110172 sizga biriktirildi", undefined, { voice: "assigned" }),
    );
    expect(await screen.findByText("№EL-110172 · Sardor Qodirov")).toBeInTheDocument();
    expect(screen.queryByText(/«Qabul qilish» rejimida/)).not.toBeInTheDocument();
    expect(patchSpy).not.toHaveBeenCalled();
  });
});

describe("ScanPage — menejer «Pochtadan qabul» (telefon, 2026-11-07)", () => {
  /** HQ → filial o'tkazma pochtasidagi yo'ldagi buyurtma (kuryersiz, `branch_id` — menejer filiali). */
  const TRANSFER = {
    ...ORDER,
    id: "405",
    order_number: "405",
    status: "on the road",
    courier_id: null,
    holder_courier_id: null,
    branch_id: "b-1",
    post_id: "74",
    customer: { name: "Dilnoza Karimova" },
    district: { name: "Chilonzor tumani" },
  };
  let patchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    setPhone(true);
    patchSpy = vi.spyOn(api, "patch").mockResolvedValue({
      data: { received_order_ids: ["405"], already_received_order_ids: [], not_received_order_ids: [], failures: [] },
    } as never);
    fetchMock.mockResolvedValue({ type: "order", data: TRANSFER });
  });

  afterEach(() => {
    patchSpy.mockRestore();
  });

  it("HYBRID menejerda «Pochtadan qabul» rejimi bor; tanlov qurilmada eslab qolinadi", async () => {
    const user = userEvent.setup();
    // Yon paneldagi ochiladigan ro'yxat (kompyuter; telefonda — kamera ichidagi «Rejim» varag'i).
    setPhone(false);
    renderScan("manager", { branchType: "HYBRID" });
    await user.click(screen.getByRole("combobox", MODE_GROUP));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toContain("Pochtadan qabul");
    await user.click(screen.getByRole("option", { name: "Pochtadan qabul" }));
    expect(window.localStorage.getItem("elchi:scan-mode:v1:u-1")).toBe("branchReceive");
    expect(screen.getAllByText("Filialga kelgan buyurtma darhol qabul qilinadi").length).toBeGreaterThan(0);
  });

  it("yo'ldagi buyurtma skanerlansa → `PATCH post/receive/:post_id { order_ids: [id], scan: true }`, keyingi skan — sotish / bekor", async () => {
    const user = userEvent.setup();
    const realNow = Date.now.bind(Date);
    let shift = 0;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => realNow() + shift);
    try {
      renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

      await enterManual(user, TOKEN, "Qabul qilish");

      await waitFor(() => expect(patchSpy).toHaveBeenCalledWith("post/receive/74", { order_ids: ["405"], scan: true }));
      expect(await screen.findByText("№EL-100405 · Dilnoza Karimova")).toBeInTheDocument();
      expect(screen.getByText("Qabul qilindi · Chilonzor tumani")).toBeInTheDocument();
      expect(feedbackMock).toHaveBeenCalledWith("success", "№EL-100405 qabul qilindi", "manual", { voice: "received" });
      expect(navigateMock).not.toHaveBeenCalled();

      // Yana o'sha posilka: endi «kutilmoqda» — natija sahifasi (sotish / bekor), qayta qabul yo'q.
      fetchMock.mockResolvedValue({ type: "order", data: { ...TRANSFER, status: "waiting" } });
      shift = RECEIVED_RESCAN_COOLDOWN_MS + 500;
      await enterManual(user, TOKEN, "Qabul qilish");

      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(`/scan/${TOKEN}`));
      expect(feedbackMock).toHaveBeenCalledWith(
        "success",
        "№EL-100405 qabul qilingan — sotish yoki bekor qilish",
        "manual",
        { voice: false },
      );
      expect(patchSpy).toHaveBeenCalledTimes(1);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("kuryerdagi, boshqa filialniki, pochtasiz va yo'lda bo'lmagan — sababi bilan, qabul so'rovi yo'q", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce({
        type: "order",
        data: { ...TRANSFER, courier_id: "c-5", courier: { name: "Sherzod Nazarov" } },
      })
      .mockResolvedValueOnce({ type: "order", data: { ...TRANSFER, branch_id: "b-9" } })
      .mockResolvedValueOnce({ type: "order", data: { ...TRANSFER, post_id: null } })
      .mockResolvedValueOnce({ type: "order", data: { ...TRANSFER, status: "sold" } })
      .mockResolvedValueOnce({
        type: "order",
        data: { ...TRANSFER, status: "waiting", courier_id: "c-5", courier: { name: "Sherzod Nazarov" } },
      });
    renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

    await enterManual(user, TOKEN, "Qabul qilish");
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith(
        "error",
        "Buyurtma kuryerda: Sherzod Nazarov — skan bilan olingan",
        "manual",
      ),
    );
    await enterManual(user, OTHER_TOKEN, "Qabul qilish");
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith(
        "error",
        "Bu buyurtma sizning filialingizga kelmayapti — qabul qilib bo'lmaydi",
        "manual",
      ),
    );
    await enterManual(user, "c1b2c3d4e5f60718293a4b5c", "Qabul qilish");
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("error", "Buyurtma pochtada emas — qabul qilib bo'lmaydi", "manual"),
    );
    await enterManual(user, "d1b2c3d4e5f60718293a4b5c", "Qabul qilish");
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("error", "Buyurtma yo'lda emas — qabul qilib bo'lmaydi", "manual"),
    );
    await enterManual(user, "e1b2c3d4e5f60718293a4b5c", "Qabul qilish");
    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith(
        "error",
        "Buyurtma kuryerda: Sherzod Nazarov — skan bilan olingan",
        "manual",
      ),
    );

    expect(patchSpy).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("skan javobi kelguncha rejim almashsa ham — skan «Pochtadan qabul» qoidasi bilan tugaydi (qabul qilinadi)", async () => {
    const user = userEvent.setup();
    setPhone(false);
    let release: (value: unknown) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

    hidScan(TOKEN);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await pickMode(user, "Ma'lumot");
    await act(async () => release({ type: "order", data: TRANSFER }));

    await waitFor(() => expect(patchSpy).toHaveBeenCalledWith("post/receive/74", { order_ids: ["405"], scan: true }));
    expect(feedbackMock).not.toHaveBeenCalledWith(
      "error",
      "Bu buyurtma sizda emas — uni «O'zimga olish» rejimida oling",
      "keyboard",
    );
  });

  it("backend rad etsa (boshqa filial pochtasi — 403) — sababi xato sifatida", async () => {
    const user = userEvent.setup();
    patchSpy.mockRejectedValueOnce(
      Object.assign(new Error("Forbidden"), {
        response: { status: 403, data: { message: "Siz bu branch pochtasini qabul qila olmaysiz" } },
      }),
    );
    renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

    await enterManual(user, TOKEN, "Qabul qilish");

    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("error", "Siz bu branch pochtasini qabul qila olmaysiz", "manual"),
    );
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("begona QR (403 order_not_in_your_branch, #620) — lokal sabab, ma'lumotsiz qator, qabul so'rovi yo'q", async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValueOnce(
      Object.assign(new Error("Forbidden"), {
        response: {
          status: 403,
          data: { statusCode: 403, message: "backend matni", data: { reason: "order_not_in_your_branch" } },
        },
      }),
    );
    renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

    await enterManual(user, TOKEN, "Qabul qilish");

    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith("error", "Bu buyurtma sizning filialingizda emas", "manual"),
    );
    expect(screen.queryByText("backend matni")).not.toBeInTheDocument();
    expect(screen.queryByText(/№EL-100405/)).not.toBeInTheDocument();
    expect(patchSpy).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  describe("Bosh ofisda skanerlanmay qolgan (ZQ5cb1KC TC8)", () => {
    const FOREIGN = () =>
      Object.assign(new Error("Forbidden"), {
        response: {
          status: 403,
          data: { statusCode: 403, message: "backend matni", data: { reason: "order_not_in_your_branch" } },
        },
      });
    const LEFTOVER = {
      orderId: "417",
      orderNumber: "EL-100417",
      hqPostId: "73",
      regionName: "Xorazm",
      regionMatch: true,
      canReceive: true,
    };

    it("viloyat mos — «Bosh ofisda skanerlanmay qolgan (Pochta №73)» va «Qabul qilish» tugmasi; bosilsa qabul", async () => {
      const user = userEvent.setup();
      fetchMock.mockRejectedValueOnce(FOREIGN());
      hqLeftoverScanMock.mockResolvedValueOnce(LEFTOVER);
      hqLeftoverReceiveMock.mockResolvedValueOnce({ ...LEFTOVER, received: true, receiveError: null });
      renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

      await enterManual(user, TOKEN, "Qabul qilish");

      // Qatorda ham, skan natijasi xabarida ham.
      expect(await screen.findAllByText("Bu buyurtma Bosh ofisda skanerlanmay qolgan (Pochta №73)")).not.toHaveLength(0);
      expect(screen.getByText("№EL-100417 · Bosh ofisda skanerlanmay qolgan")).toBeInTheDocument();
      expect(hqLeftoverScanMock).toHaveBeenCalledWith(TOKEN);
      // Avtomatik qabul yo'q — xodim posilkani ko'rib tasdiqlaydi.
      expect(hqLeftoverReceiveMock).not.toHaveBeenCalled();
      expect(screen.queryByText("Bu buyurtma sizning filialingizda emas")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Qabul qilish" }));

      await waitFor(() => expect(hqLeftoverReceiveMock).toHaveBeenCalledWith(TOKEN));
      await waitFor(() =>
        expect(feedbackMock).toHaveBeenCalledWith("success", "№EL-100417 filialga qabul qilindi", "manual", {
          voice: "received",
        }),
      );
      expect(screen.queryByRole("button", { name: "Qabul qilish" })).not.toBeInTheDocument();
    });

    it("boshqa viloyat — qaysi viloyatga tegishli ekani, «Qabul qilish» yo'q", async () => {
      const user = userEvent.setup();
      fetchMock.mockRejectedValueOnce(FOREIGN());
      hqLeftoverScanMock.mockResolvedValueOnce({ ...LEFTOVER, regionMatch: false, canReceive: false });
      renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

      await enterManual(user, TOKEN, "Qabul qilish");

      expect(
        await screen.findAllByText(
          "Bu buyurtma Bosh ofisda skanerlanmay qolgan (Pochta №73). Tegishli viloyat: Xorazm — bu filial qabul qila olmaydi",
        ),
      ).not.toHaveLength(0);
      expect(screen.queryByRole("button", { name: "Qabul qilish" })).not.toBeInTheDocument();
      expect(hqLeftoverReceiveMock).not.toHaveBeenCalled();
    });

    it("«Qabul qilish» rad etilsa (boshqa viloyat 409) — lokal matn bilan xato qatori", async () => {
      const user = userEvent.setup();
      fetchMock.mockRejectedValueOnce(FOREIGN());
      hqLeftoverScanMock.mockResolvedValueOnce(LEFTOVER);
      hqLeftoverReceiveMock.mockRejectedValueOnce(
        Object.assign(new Error("Conflict"), {
          response: {
            status: 409,
            data: {
              statusCode: 409,
              message: "backend matni",
              data: { reason: "hq_leftover_other_region", details: { region: { id: "13", name: "Navoiy" } } },
            },
          },
        }),
      );
      renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

      await enterManual(user, TOKEN, "Qabul qilish");
      await user.click(await screen.findByRole("button", { name: "Qabul qilish" }));

      await waitFor(() =>
        expect(feedbackMock).toHaveBeenCalledWith(
          "error",
          "Tegishli viloyat: Navoiy — bu filial qabul qila olmaydi",
          "manual",
        ),
      );
      expect(screen.queryByText("backend matni")).not.toBeInTheDocument();
    });
  });

  it("qabul 403 post_receive_manager_only (#621) — lokal matn, backend matni emas", async () => {
    const user = userEvent.setup();
    patchSpy.mockRejectedValueOnce(
      Object.assign(new Error("Forbidden"), {
        response: {
          status: 403,
          data: {
            statusCode: 403,
            message: "backend matni",
            data: { reason: "post_receive_manager_only", details: { post_id: "74" } },
          },
        },
      }),
    );
    renderScan("manager", { branchType: "REGIONAL", mode: "branchReceive" });

    await enterManual(user, TOKEN, "Qabul qilish");

    await waitFor(() =>
      expect(feedbackMock).toHaveBeenCalledWith(
        "error",
        "Pochta qabul qilinmadi. Bu pochtani faqat manzil filial menejeri qabul qila oladi.",
        "manual",
      ),
    );
    expect(screen.queryByText("backend matni")).not.toBeInTheDocument();
  });
});
