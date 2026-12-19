import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import type { RootState } from "../../../app/config/store";
import { ThemeProvider } from "../../../app/providers/theme/ThemeContext";
import {
  MENU_NAVIGATION,
  resetNavigationHistoryForTests,
  useGoBack,
  useNavigationHistoryTracker,
  useReturnNavigate,
} from "../../../shared/lib/navigationHistory";
import { PageHeader } from "../../../shared/ui/primitives";
import { renderWithProviders } from "../../../test/test-utils";
import { APP_WINDOW_QUERY, FULLSCREEN_QUERY } from "../model/useInstalledWindow";
import { DESKTOP_QUERY, PHONE_QUERY } from "../model/useMediaQuery";
import Header from "./Header";

/**
 * O'rnatilgan ilovadagi «Orqaga» / «Oldinga» va sahifadagi «← Ro'yxat» (ega 2026-12-19). Haqiqiy brauzer tarixi
 * (`BrowserRouter`, jsdom `window.history`) bilan: ro'yxat → tafsilot → orqaga.
 */

vi.mock("../../../shared/api/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/api/api")>()),
  api: { get: vi.fn(async () => ({ data: { statusCode: 200, data: { items: [], unread: 0 } } })), patch: vi.fn() },
}));

type Mode = "browser" | "installed" | "fullscreen";
const originalMatchMedia = window.matchMedia;
const setMode = (mode: Mode, phone = false) => {
  window.matchMedia = ((query: string) => ({
    matches:
      (query === APP_WINDOW_QUERY && mode === "installed") ||
      (query === FULLSCREEN_QUERY && mode === "fullscreen") ||
      (query === DESKTOP_QUERY && !phone) ||
      (query === PHONE_QUERY && phone),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};

const Url = () => {
  const location = useLocation();
  return <output data-testid="url">{`${location.pathname}${location.search}`}</output>;
};
const Detail = () => {
  const returnTo = useReturnNavigate();
  const goBack = useGoBack("/all-users");
  return (
    <>
      <PageHeader back="/all-users" backLabel="Foydalanuvchilar" title="Ali" />
      <button type="button" onClick={() => returnTo("/all-users")}>o'chirildi</button>
      <button type="button" onClick={goBack}>bir qadam</button>
      <Link to="/orders" state={MENU_NAVIGATION}>menyu: buyurtmalar</Link>
      <Link to="/all-users/8">keyingi xodim</Link>
    </>
  );
};
const App = () => {
  useNavigationHistoryTracker();
  return (
    <ThemeProvider>
      <Header />
      <Url />
      <Routes>
        <Route path="/all-users" element={<Link to="/all-users/7">Ali</Link>} />
        <Route path="/all-users/:id" element={<Detail />} />
        <Route path="/login" element={<Link to="/all-users">kirish</Link>} />
        <Route path="*" element={<Link to="/all-users/7">Ali</Link>} />
      </Routes>
    </ThemeProvider>
  );
};

const open = (url: string, role = "superadmin") => {
  window.history.replaceState(null, "", url);
  return renderWithProviders(<App />, {
    history: "browser",
    preloadedState: { role: { id: "1", role, region: null, name: role } } as Partial<RootState>,
  });
};
const url = () => screen.getByTestId("url").textContent;
const follow = (name: string) => fireEvent.click(screen.getByRole("link", { name }));
const group = () => screen.getByRole("group", { name: "Sahifalar tarixi" });
const back = () => within(group()).getByRole("button", { name: "Orqaga" });
const forward = () => within(group()).getByRole("button", { name: "Oldinga" });
const LIST = "/all-users?role=courier&search=ali&page=3";

beforeEach(() => {
  window.sessionStorage.clear();
  resetNavigationHistoryForTests();
  setMode("installed");
});
afterEach(() => {
  window.matchMedia = originalMatchMedia;
  vi.restoreAllMocks();
});

describe("«Orqaga» va «Oldinga» (o'rnatilgan ilova)", () => {
  it("⭐ ro'yxat filtri, qidiruvi va sahifasi bilan orqaga, keyin oldinga; boradigan joy yo'q — o'chiq", async () => {
    open(LIST);
    expect(back()).toBeDisabled();
    expect(forward()).toBeDisabled();

    follow("Ali");
    expect(url()).toBe("/all-users/7");
    expect(back()).toBeEnabled();
    expect(forward()).toBeDisabled();

    fireEvent.click(back());
    await waitFor(() => expect(url()).toBe(LIST));
    expect(back()).toBeDisabled();
    expect(forward()).toBeEnabled();

    fireEvent.click(forward());
    await waitFor(() => expect(url()).toBe("/all-users/7"));
    expect(forward()).toBeDisabled();
  });

  it("⭐ F5 dan keyin ham eslab qoladi; yangi hujjat (havola qo'lda ochilgan) — boshidan", () => {
    const first = open(LIST);
    follow("Ali");
    first.unmount();
    resetNavigationHistoryForTests();
    const navigation = vi.spyOn(performance, "getEntriesByType");
    navigation.mockReturnValue([{ type: "reload" } as unknown as PerformanceEntry]);
    const second = renderWithProviders(<App />, { history: "browser" });
    expect(url()).toBe("/all-users/7");
    expect(back()).toBeEnabled();
    expect(screen.getByRole("link", { name: "Foydalanuvchilar" })).toHaveAttribute("href", LIST);

    second.unmount();
    resetNavigationHistoryForTests();
    navigation.mockReturnValue([{ type: "navigate" } as unknown as PerformanceEntry]);
    renderWithProviders(<App />, { history: "browser" });
    expect(back()).toBeDisabled();
  });

  it("⭐ yangi sahifa chizilmasdan F5 bosilgan (sekin internet) — orqaga yo'l uzilmaydi", () => {
    const first = open(LIST);
    // Manzil almashdi, lekin sahifa kodi hali kelmagan: ilova bu yozuvni ko'rmay hujjat qayta ochildi.
    first.unmount();
    window.history.pushState({ idx: 1, key: "sekin" }, "", "/all-users/7");
    resetNavigationHistoryForTests();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "reload" } as unknown as PerformanceEntry]);
    renderWithProviders(<App />, { history: "browser" });
    expect(back()).toBeEnabled();
    expect(screen.getByRole("link", { name: "Foydalanuvchilar" })).toHaveAttribute("href", LIST);
  });

  it("kirish sahifasidan oldingi sessiyaga qaytarmaydi", () => {
    open(LIST);
    act(() => {
      window.history.pushState({ idx: 1, key: "login" }, "", "/login");
      window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
    });
    expect(url()).toBe("/login");
    expect(back()).toBeDisabled();
    follow("kirish");
    expect(url()).toBe("/all-users");
    expect(back()).toBeDisabled();
  });

  it("oddiy brauzer oynasida yo'q; to'liq ekranda faqat o'rnatilgan oyna bo'lgan bo'lsa", () => {
    setMode("browser");
    const inBrowser = open(LIST);
    expect(screen.queryByRole("group", { name: "Sahifalar tarixi" })).toBeNull();
    inBrowser.unmount();

    setMode("fullscreen");
    const browserFullscreen = open(LIST);
    expect(screen.queryByRole("group", { name: "Sahifalar tarixi" })).toBeNull();
    browserFullscreen.unmount();

    setMode("installed");
    open(LIST).unmount();
    setMode("fullscreen");
    open(LIST);
    expect(group()).toBeInTheDocument();
  });

  it("qidiruvi yo'q rolda (investor) ham bor; telefonda (< 768) yashirin", () => {
    open("/", "investor");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(group()).toHaveClass("max-md:hidden");
  });
});

describe("«← Ro'yxat» (PageHeader)", () => {
  it("⭐ ro'yxatdan kelingan — uning oxirgi holatiga, tarixdagi o'sha yozuvga", async () => {
    open(LIST);
    follow("Ali");
    follow("keyingi xodim");
    const link = screen.getByRole("link", { name: "Foydalanuvchilar" });
    expect(link).toHaveAttribute("href", LIST);
    fireEvent.click(link);
    await waitFor(() => expect(url()).toBe(LIST));
    // Yangi yozuv qo'shilmadi: ro'yxatdan orqada hech narsa yo'q, oldinda — ochilgan sahifalar.
    expect(back()).toBeDisabled();
    expect(forward()).toBeEnabled();
  });

  it("havola bilan to'g'ridan-to'g'ri ochilgan — ota sahifaning o'zi", () => {
    open("/all-users/7");
    const link = screen.getByRole("link", { name: "Foydalanuvchilar" });
    expect(link).toHaveAttribute("href", "/all-users");
    fireEvent.click(link);
    expect(url()).toBe("/all-users");
  });

  it("menyudan ochilgan bo'limdan keyin eski ro'yxat holati olinmaydi", () => {
    open(LIST);
    follow("Ali");
    follow("menyu: buyurtmalar");
    expect(url()).toBe("/orders");
    follow("Ali");
    expect(screen.getByRole("link", { name: "Foydalanuvchilar" })).toHaveAttribute("href", "/all-users");
  });

  it("dasturiy qaytish (`useReturnNavigate`) ham filtrlar bilan; `useGoBack` — bir qadam yoki zaxira", async () => {
    const first = open(LIST);
    follow("Ali");
    follow("keyingi xodim");
    fireEvent.click(screen.getByRole("button", { name: "bir qadam" }));
    await waitFor(() => expect(url()).toBe("/all-users/7"));
    fireEvent.click(screen.getByRole("button", { name: "o'chirildi" }));
    await waitFor(() => expect(url()).toBe(LIST));
    first.unmount();

    resetNavigationHistoryForTests();
    window.sessionStorage.clear();
    open("/all-users/7");
    fireEvent.click(screen.getByRole("button", { name: "bir qadam" }));
    expect(url()).toBe("/all-users");
  });
});
