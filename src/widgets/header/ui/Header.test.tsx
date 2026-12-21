import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import { ThemeProvider } from "../../../app/providers/theme/ThemeContext";
import type { RootState } from "../../../app/config/store";
import { DESKTOP_QUERY, PHONE_QUERY } from "../model/useMediaQuery";
import { RECENT_SEARCHES_KEY } from "../model/recentSearches";
import { isScannerOverlayOpen, resetScannerHost } from "../../../shared/lib/scanner/scannerHost";
import { resetScanTargets, useScanTarget } from "../../../shared/lib/scanner/scanTargets";
import Header from "./Header";
import { SCANNER_KEY_GAP_MS } from "../../../shared/lib/useKeyboardScanner";

/**
 * Yuqori panel (dizayn v2, 2-bosqich): maket `.el-topbar`, taxta `tizim-states-navigation` (02, 06),
 * `common-bell-dropdown`, `courier-dashboard-mobile-search`.
 */

const mocks = vi.hoisted(() => ({
  logout: vi.fn(),
  changeAppLanguage: vi.fn(async () => undefined),
  unread: 0,
  inbox: [] as unknown[],
  search: [] as unknown[],
  /** `GET /orders?search=` — header buyurtmalari rol ro'yxatidan (2026-12-08). */
  orders: [] as unknown[],
  ordersFail: false,
  get: vi.fn(),
  patch: vi.fn(async () => ({ data: {} })),
}));

vi.mock("../../../shared/lib/useLogout", () => ({ useLogout: () => ({ logout: mocks.logout }) }));

vi.mock("../../../i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../i18n")>()),
  changeAppLanguage: mocks.changeAppLanguage,
}));

vi.mock("../../../shared/api/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/api/api")>()),
  api: { get: mocks.get, patch: mocks.patch },
}));

const envelope = (data: unknown) => ({ data: { statusCode: 200, data } });

const notification = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  type: "order.sold",
  category: "order",
  priority: "normal",
  title: `Xabar ${id}`,
  body: `Matn ${id}`,
  data: null,
  link: `/orders/${id}`,
  is_read: false,
  read_at: null,
  created_at: new Date().toISOString(),
  ...overrides,
});

/** Profil tugmasi nomi ko'rinadigan ism bilan boshlanadi (WCAG 2.5.3 «Label in Name»). */
const PROFILE_TRIGGER = "Shodiyor Ergashev, Profil menyusi";

const menuItems = (menu: HTMLElement) => Array.from(menu.querySelectorAll<HTMLElement>('[role^="menuitem"]'));

const LocationProbe = () => <span data-testid="path">{useLocation().pathname}</span>;

type Device = "desktop" | "tablet" | "phone";

const setDevice = (device: Device) => {
  window.matchMedia = ((query: string) => ({
    matches: (query === DESKTOP_QUERY && device === "desktop") || (query === PHONE_QUERY && device === "phone"),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};

const originalMatchMedia = window.matchMedia;

const userState = (role: string, extra: Record<string, unknown> = {}) =>
  ({
    user: {
      id: "1",
      username: "user",
      name: "Shodiyor Ergashev",
      phone_number: "+998900000000",
      role,
      status: "active",
      createdAt: "",
      updatedAt: "",
      ...extra,
    },
    isAuthenticated: true,
    accessToken: null,
    loading: false,
    isAppInitializing: false,
    error: null,
  }) as RootState["user"];

const renderHeader = ({
  role = "superadmin",
  device = "desktop",
  user,
  onMenuClick,
  route = "/orders",
}: {
  role?: string;
  device?: Device;
  user?: Record<string, unknown>;
  onMenuClick?: () => void;
  route?: string;
} = {}) => {
  setDevice(device);
  return renderWithProviders(
    <ThemeProvider>
      <Header onMenuClick={onMenuClick} />
      <LocationProbe />
    </ThemeProvider>,
    {
      route,
      preloadedState: {
        role: { id: `${role}-1`, role, region: null, name: role },
        user: userState(role, user),
      } as Partial<RootState>,
    },
  );
};

beforeEach(() => {
  mocks.unread = 0;
  mocks.inbox = [];
  mocks.search = [];
  mocks.orders = [];
  mocks.ordersFail = false;
  mocks.get.mockImplementation(async (url: string) => {
    if (url === "notifications/inbox/unread-count") return envelope({ unread: mocks.unread });
    if (url === "notifications/inbox") {
      return envelope({
        items: mocks.inbox,
        unread: mocks.inbox.filter((item) => !(item as { is_read: boolean }).is_read).length,
        meta: { page: 1, limit: 5, total: mocks.inbox.length, totalPages: 1 },
      });
    }
    if (url === "search") return envelope({ items: mocks.search, meta: { page: 1, limit: 10, total: mocks.search.length, totalPages: 1 } });
    if (url === "orders") {
      if (mocks.ordersFail) throw Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
      return { data: { data: mocks.orders, total: mocks.orders.length, page: 1, limit: 10 } };
    }
    return envelope({});
  });
  try {
    window.localStorage.clear();
  } catch {
    /* saqlash yopiq */
  }
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  document.documentElement.classList.remove("dark", "light");
  // Modul darajasidagi holat (skan maqsadi, ochiq oyna) keyingi testlarga o'tmasin — tekshiruv yiqilsa ham.
  resetScanTargets();
  resetScannerHost();
});

describe("Header bar (.el-topbar)", () => {
  it("is a 64px surface bar with a bottom border and the mockup paddings (32 → 16 below 1024)", () => {
    renderHeader();
    const bar = screen.getByRole("banner");
    expect(bar).toHaveClass("h-16", "bg-surface", "border-b", "border-border", "px-8", "max-lg:px-4");
    // Shell slotida turadi — o'zi yopishmaydi.
    expect(bar.className).not.toMatch(/\b(sticky|fixed)\b/);
  });

  it("gives every icon button the same size (40px, 44px on phones)", () => {
    renderHeader({ device: "tablet" });
    const iconButtons = within(screen.getByRole("banner"))
      .getAllByRole("button")
      // IconButton — `title` bilan (matnli «Skanerlash» tugmasida yo'q).
      .filter((button) => button.hasAttribute("data-size") && button.hasAttribute("title"));
    // menyu, qidiruv, qo'ng'iroqcha
    expect(iconButtons).toHaveLength(3);
    for (const button of iconButtons) {
      expect(button).toHaveAttribute("data-size", "md");
      expect(button).toHaveClass("size-10", "max-md:size-11");
    }
    expect(screen.getByRole("button", { name: PROFILE_TRIGGER })).toHaveClass("h-10", "max-md:h-11");
  });

  it("has no separate logout or settings button — they live in the profile menu", () => {
    renderHeader();
    expect(screen.queryByRole("button", { name: /chiqish/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sozlamalar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /tezkor tugmalar|shortcut/i })).not.toBeInTheDocument();
  });

  it("opens the slide-over menu below 1024px and mirrors its state in aria-expanded", async () => {
    const user = userEvent.setup();
    const onMenuClick = vi.fn();
    renderHeader({ device: "tablet", onMenuClick });
    const menuButton = screen.getByRole("button", { name: "Menyuni ochish" });
    expect(menuButton).toHaveClass("lg:hidden");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    await user.click(menuButton);
    expect(onMenuClick).toHaveBeenCalledTimes(1);
  });

  it("falls back to the shared mobile-menu state when no handler is given", async () => {
    const user = userEvent.setup();
    const { store } = renderHeader({ device: "phone" });
    const menuButton = screen.getByRole("button", { name: "Menyuni ochish" });
    await user.click(menuButton);
    expect(store.getState().sidebar.isMobileMenuOpen).toBe(true);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
  });

  it("shows «Skanerlash» from 768px (phones scan from the bottom menu) and opens the scanner", async () => {
    const user = userEvent.setup();
    renderHeader();
    const scan = screen.getByRole("button", { name: "Skanerlash" });
    expect(scan).toHaveClass("max-md:hidden");
    expect(scan).toHaveAttribute("data-variant", "secondary");
    await user.click(scan);
    expect(screen.getByTestId("path")).toHaveTextContent("/scan");
  });

  it("sahifada skan maqsadi bor — «Skanerlash» kamerani shu sahifa ustida ochadi (o'tish yo'q)", async () => {
    const ScanTargetProbe = () => {
      useScanTarget({ id: "mails:2493", title: "Pochtani qabul qilish", onScan: vi.fn() });
      return null;
    };
    const user = userEvent.setup();
    setDevice("desktop");
    renderWithProviders(
      <ThemeProvider>
        <ScanTargetProbe />
        <Header />
        <LocationProbe />
      </ThemeProvider>,
      {
        route: "/mails/2493",
        preloadedState: {
          role: { id: "manager-1", role: "manager", region: null, name: "manager" },
          user: userState("manager"),
        } as Partial<RootState>,
      },
    );
    const scan = screen.getByRole("button", { name: "Skanerlash — Pochtani qabul qilish" });
    expect(scan).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(scan);
    expect(isScannerOverlayOpen()).toBe(true);
    expect(screen.getByTestId("path")).toHaveTextContent("/mails/2493");
  });

  it("market rolida «Skanerlash» yo'q (maket: persona.scan=false, ega qarori)", () => {
    renderHeader({ role: "market" });
    expect(screen.queryByRole("button", { name: "Skanerlash" })).not.toBeInTheDocument();
  });
});

describe("Header notifications bell", () => {
  it.each([
    [0, null, "Bildirishnomalar"],
    [3, "3", "Bildirishnomalar, 3 ta yangi"],
    [150, "99+", "Bildirishnomalar, 99 dan ortiq yangi"],
  ])("shows %i unread as %s", async (count, dot, name) => {
    mocks.unread = count;
    renderHeader();
    const bell = await screen.findByRole("button", { name });
    const wrapper = bell.parentElement!;
    if (dot === null) {
      expect(wrapper.querySelector("[aria-hidden='true'].bg-danger")).toBeNull();
    } else {
      await waitFor(() => expect(wrapper.querySelector(".bg-danger")).toHaveTextContent(dot));
    }
  });

  it("opens the panel — «Yangi» (o'qilmagan, muhimi birinchi) va «Avvalgilar» (o'qilgan) alohida; Esc yopadi, fokus qaytadi", async () => {
    const user = userEvent.setup();
    mocks.unread = 2;
    mocks.inbox = [
      notification("1"),
      notification("2", { priority: "critical", category: "finance" }),
      notification("3", { is_read: true }),
    ];
    renderHeader();
    const bell = await screen.findByRole("button", { name: "Bildirishnomalar, 2 ta yangi" });
    expect(bell).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(bell);

    const panel = screen.getByRole("dialog", { name: "Bildirishnomalar" });
    expect(bell).toHaveAttribute("aria-expanded", "true");
    const fresh = await within(panel).findByRole("list", { name: "Yangi" });
    const earlier = within(panel).getByRole("list", { name: "Avvalgilar" });
    expect(within(panel).getAllByRole("list")).toEqual([fresh, earlier]);
    // Muhimi (critical) birinchi, keyin eng yangisi; o'qilgani — faqat «Avvalgilar» da.
    expect(within(fresh).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/inbox/2", "/inbox/1"]);
    expect(within(fresh).getByText("Shoshilinch")).toBeInTheDocument();
    expect(within(fresh).getAllByText("O'qilmagan:")).toHaveLength(2);
    expect(within(earlier).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/inbox/3"]);
    expect(within(earlier).queryByText("O'qilmagan:")).not.toBeInTheDocument();
    // Matn 2 qator — to'liq matn tafsilotda.
    expect(within(fresh).getByText("Matn 1")).toHaveClass("line-clamp-2", "whitespace-pre-line");
    expect(within(panel).getByRole("link", { name: /Barchasini ko'rish/ })).toHaveAttribute("href", "/inbox");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Bildirishnomalar" })).not.toBeInTheDocument();
    expect(bell).toHaveFocus();
  });

  it("2026-12-21: «Yangi» va «Avvalgilar» alohida so'raladi (`is_read=false` / `is_read=true`)", async () => {
    mocks.unread = 1;
    mocks.inbox = [notification("1"), notification("2", { is_read: true })];
    renderHeader();
    await userEvent.click(await screen.findByRole("button", { name: "Bildirishnomalar, 1 ta yangi" }));
    const panel = screen.getByRole("dialog", { name: "Bildirishnomalar" });
    await within(panel).findByRole("list", { name: "Yangi" });
    const params = mocks.get.mock.calls
      .filter(([url]) => url === "notifications/inbox")
      .map(([, config]) => (config as { params: Record<string, unknown> }).params);
    expect(params).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ page: 1, limit: 5, is_read: false }),
        expect.objectContaining({ page: 1, limit: 5, is_read: true }),
      ]),
    );
  });

  it("o'qilmagan yo'q — «Barchasini o'qilgan deb belgilash» chiqmaydi, faqat «Avvalgilar»", async () => {
    mocks.unread = 0;
    mocks.inbox = [notification("1", { is_read: true }), notification("2", { is_read: true })];
    renderHeader();
    await userEvent.click(await screen.findByRole("button", { name: "Bildirishnomalar" }));
    const panel = screen.getByRole("dialog", { name: "Bildirishnomalar" });
    const earlier = await within(panel).findByRole("list", { name: "Avvalgilar" });
    expect(within(earlier).getAllByRole("listitem")).toHaveLength(2);
    expect(within(panel).queryByRole("list", { name: "Yangi" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /Barchasini o'qilgan deb belgilash/ })).not.toBeInTheDocument();
  });

  it("bo'sh — «Bildirishnomalar yo'q» holati", async () => {
    renderHeader();
    await userEvent.click(await screen.findByRole("button", { name: "Bildirishnomalar" }));
    const panel = screen.getByRole("dialog", { name: "Bildirishnomalar" });
    expect(await within(panel).findByRole("status")).toBeInTheDocument();
    expect(within(panel).queryByRole("list")).not.toBeInTheDocument();
  });

  describe("2026-12-20: muhimlar tepada", () => {
    const importantCalls = () =>
      mocks.get.mock.calls.filter(
        ([url, config]) => url === "notifications/inbox" && (config as { params?: { important?: boolean } })?.params?.important,
      );
    /** Yangi backend: sanoqda `important_unread`, ro'yxatda `important=true` filtri. */
    const mockImportant = ({ items, count = items.length, fail = false }: { items: unknown[]; count?: number; fail?: boolean }) => {
      const base = mocks.get.getMockImplementation()!;
      mocks.get.mockImplementation(async (url: string, ...rest: unknown[]) => {
        if (url === "notifications/inbox/unread-count") return envelope({ unread: mocks.unread, important_unread: count });
        if (url === "notifications/inbox" && (rest[0] as { params?: { important?: boolean } })?.params?.important) {
          if (fail) throw Object.assign(new Error("400"), { response: { status: 400 } });
          return envelope({ items, unread: mocks.unread, meta: { page: 1, limit: 3, total: count, totalPages: 1 } });
        }
        return base(url, ...(rest as []));
      });
    };
    const openPanel = async (name: string | RegExp) => {
      await userEvent.click(await screen.findByRole("button", { name }));
      return screen.getByRole("dialog", { name: "Bildirishnomalar" });
    };

    it("⭐ 1 ta muhim, 50 ta oddiy — muhimi «Yangi» da birinchi (eski bo'lsa ham), qolgani eng yangisidan", async () => {
      mocks.unread = 51;
      mocks.inbox = ["1", "2", "3", "4", "5"].map((id) => notification(id));
      mockImportant({ items: [notification("old", { priority: "high" })] });
      renderHeader();
      const panel = await openPanel("Bildirishnomalar, 51 ta yangi");
      const fresh = await within(panel).findByRole("list", { name: "Yangi" });
      expect(within(fresh).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
        "/inbox/old",
        "/inbox/1",
        "/inbox/2",
        "/inbox/3",
        "/inbox/4",
      ]);
      expect(importantCalls()[0][1]).toMatchObject({ params: { important: true, is_read: false, page: 1, limit: 3 } });
    });

    it("muhimi o'qilmaganlar orasida ham bo'lsa — takrorlanmaydi", async () => {
      mocks.unread = 2;
      const important = notification("7", { priority: "critical", link: null });
      mocks.inbox = [notification("8"), important];
      mockImportant({ items: [important] });
      renderHeader();
      const panel = await openPanel("Bildirishnomalar, 2 ta yangi");
      const fresh = await within(panel).findByRole("list", { name: "Yangi" });
      await waitFor(() => expect(within(fresh).getAllByRole("link")[0]).toHaveAttribute("href", "/inbox/7"));
      expect(within(panel).getAllByText("Xabar 7")).toHaveLength(1);
    });

    it("eski backend (`important_unread` yo'q) yoki muhimi yo'q — muhimlar uchun so'rov ketmaydi", async () => {
      mocks.unread = 1;
      mocks.inbox = [notification("1", { priority: "high" })];
      renderHeader();
      const panel = await openPanel("Bildirishnomalar, 1 ta yangi");
      expect(await within(panel).findAllByRole("list")).toHaveLength(1);
      expect(within(panel).getByRole("list", { name: "Yangi" })).toHaveTextContent("Xabar 1");
      expect(importantCalls()).toHaveLength(0);
    });

    it("⭐ so'nggi beshtasi jim yozilgan (o'qilgan) holatlar bo'lsa ham o'qilmagan xabar «Yangi» da birinchi", async () => {
      mocks.unread = 2;
      mocks.inbox = ["1", "2", "3", "4", "5"].map((id) => notification(id, { is_read: true }));
      mockImportant({ items: [notification("imp", { priority: "high" })] });
      const base = mocks.get.getMockImplementation()!;
      mocks.get.mockImplementation(async (url: string, ...rest: unknown[]) => {
        const params = (rest[0] as { params?: { important?: boolean; is_read?: boolean } })?.params;
        if (url === "notifications/inbox" && !params?.important) {
          const items = params?.is_read === false ? [notification("digest"), notification("imp", { priority: "high" })] : mocks.inbox;
          // `unread` — butun quti bo'yicha (backend shunday), shu sahifadagilar emas.
          return envelope({ items, unread: 2, meta: { page: 1, limit: 5, total: items.length, totalPages: 1 } });
        }
        return base(url, ...(rest as []));
      });
      renderHeader();
      const panel = await openPanel("Bildirishnomalar, 2 ta yangi");
      const fresh = await within(panel).findByRole("list", { name: "Yangi" });
      expect(within(fresh).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
        "/inbox/imp",
        "/inbox/digest",
      ]);
      // Yangisi bor — «Avvalgilar» dan 3 tasi.
      const earlier = within(panel).getByRole("list", { name: "Avvalgilar" });
      expect(within(earlier).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
        "/inbox/1",
        "/inbox/2",
        "/inbox/3",
      ]);
    });

    it("muhimlar so'rovi yiqilsa — «Yangi» baribir ko'rinadi, xato xabari yo'q", async () => {
      mocks.unread = 2;
      mocks.inbox = [notification("1"), notification("2")];
      mockImportant({ items: [], count: 1, fail: true });
      renderHeader();
      const panel = await openPanel("Bildirishnomalar, 2 ta yangi");
      const list = await within(panel).findByRole("list", { name: "Yangi" });
      expect(within(list).getAllByRole("listitem")).toHaveLength(2);
      expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it("⭐ 2026-12-21: bildirishnoma bosilsa — SHU xabar ochiladi (`/inbox/:id`), havolaga o'tilmaydi; panel yopiladi", async () => {
    const user = userEvent.setup();
    mocks.unread = 1;
    mocks.inbox = [notification("42")];
    renderHeader();
    await user.click(await screen.findByRole("button", { name: /^Bildirishnomalar/ }));
    await user.click(await screen.findByRole("link", { name: /Xabar 42/ }));
    expect(screen.getByTestId("path")).toHaveTextContent("/inbox/42");
    // O'qilgan qilish — tafsilotning o'zida (muhimlik bilan), qo'ng'iroqcha alohida yozmaydi.
    expect(mocks.patch).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Bildirishnomalar" })).not.toBeInTheDocument();
  });

  it("quti ro'yxatida turib ochilsa — filtrlar tafsilot yo'liga qo'shiladi", async () => {
    const user = userEvent.setup();
    mocks.unread = 1;
    mocks.inbox = [notification("42")];
    renderHeader({ route: "/inbox?category=order&page=2" });
    await user.click(await screen.findByRole("button", { name: /^Bildirishnomalar/ }));
    expect(await screen.findByRole("link", { name: /Xabar 42/ })).toHaveAttribute(
      "href",
      "/inbox/42?category=order&page=2",
    );
  });

  it("marks everything read from the panel header", async () => {
    const user = userEvent.setup();
    mocks.unread = 1;
    mocks.inbox = [notification("7")];
    renderHeader();
    await user.click(await screen.findByRole("button", { name: /^Bildirishnomalar/ }));
    const markAll = await screen.findByRole("button", { name: /Barchasini o'qilgan deb belgilash/ });
    await waitFor(() => expect(markAll).toBeEnabled());
    await user.click(markAll);
    expect(mocks.patch).toHaveBeenCalledWith("notifications/inbox/read-all");
  });

  it("reports a failed «mark all» inside the panel, without an antd static message", async () => {
    const user = userEvent.setup();
    mocks.unread = 1;
    mocks.inbox = [notification("7")];
    mocks.patch.mockRejectedValueOnce(new Error("500"));
    renderHeader();
    await user.click(await screen.findByRole("button", { name: /^Bildirishnomalar/ }));
    const panel = screen.getByRole("dialog", { name: "Bildirishnomalar" });
    const markAll = await within(panel).findByRole("button", { name: /Barchasini o'qilgan deb belgilash/ });
    await waitFor(() => expect(markAll).toBeEnabled());
    await user.click(markAll);
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Bildirishnomalarni belgilashda xatolik yuz berdi");
    expect(document.querySelector(".ant-message")).toBeNull();
  });

  it("2026-12-19 FE-18: ro'yxat yuklanmasa — «Qayta urinish» qayta so'raydi", async () => {
    const user = userEvent.setup();
    const base = mocks.get.getMockImplementation()!;
    let failures = 1;
    mocks.get.mockImplementation(async (url: string, ...rest: unknown[]) => {
      const params = (rest[0] as { params?: { is_read?: boolean } } | undefined)?.params;
      if (url === "notifications/inbox" && params?.is_read === false && failures > 0) {
        failures -= 1;
        throw Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
      }
      return base(url, ...(rest as []));
    });
    mocks.inbox = [notification("9")];
    renderHeader();
    await user.click(await screen.findByRole("button", { name: /^Bildirishnomalar/ }));
    const panel = screen.getByRole("dialog", { name: "Bildirishnomalar" });
    await user.click(await within(panel).findByRole("button", { name: "Qayta urinish" }));
    expect(await within(panel).findByRole("link", { name: /Xabar 9/ })).toBeInTheDocument();
  });

  it("fits a short window: the panel height is bounded and only the list scrolls", async () => {
    const user = userEvent.setup();
    mocks.inbox = [notification("1")];
    renderHeader({ device: "tablet" });
    await user.click(screen.getByRole("button", { name: /^Bildirishnomalar/ }));
    const panel = screen.getByRole("dialog", { name: "Bildirishnomalar" });
    expect(panel).toHaveClass("max-h-[calc(100dvh-80px)]", "overflow-hidden");
    const list = await within(panel).findByRole("list");
    expect(list.closest(".overflow-y-auto")).toHaveClass("min-h-0", "flex-1");
  });

  it("closes on an outside click", async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.click(screen.getByRole("button", { name: /^Bildirishnomalar/ }));
    expect(screen.getByRole("dialog", { name: "Bildirishnomalar" })).toBeInTheDocument();
    await user.click(screen.getByTestId("path"));
    expect(screen.queryByRole("dialog", { name: "Bildirishnomalar" })).not.toBeInTheDocument();
  });

  it("uses a modal bottom sheet on phones", async () => {
    const user = userEvent.setup();
    mocks.inbox = [notification("1")];
    renderHeader({ device: "phone" });
    const bell = screen.getByRole("button", { name: /^Bildirishnomalar/ });
    await user.click(bell);
    const sheet = screen.getByRole("dialog", { name: "Bildirishnomalar" });
    expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(sheet.parentElement?.parentElement).toBe(document.body);
    expect(await within(sheet).findByRole("link", { name: /Barchasini ko'rish/ })).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Bildirishnomalarni yopish" }));
    expect(screen.queryByRole("dialog", { name: "Bildirishnomalar" })).not.toBeInTheDocument();
    await waitFor(() => expect(bell).toHaveFocus());
  });
});

describe("Header profile menu (.el-user + .el-menu)", () => {
  const openMenu = async (user: ReturnType<typeof userEvent.setup>) => {
    const trigger = screen.getByRole("button", { name: PROFILE_TRIGGER });
    await user.click(trigger);
    return { trigger, menu: screen.getByRole("menu", { name: "Profil menyusi" }) };
  };

  it("shows initials, name and role on the trigger", () => {
    renderHeader();
    const trigger = screen.getByRole("button", { name: PROFILE_TRIGGER });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(within(trigger).getByText("SE")).toBeInTheDocument();
    expect(within(trigger).getByText("Shodiyor Ergashev")).toBeInTheDocument();
    // Ism va rol planshet/telefonda yashiriladi (maket `.el-user-text` → `el-hide-tablet`).
    expect(within(trigger).getByText("Shodiyor Ergashev").parentElement).toHaveClass("max-lg:hidden");
  });

  it("keeps «Chiqish» reachable in a short window (bounded, scrolling menu)", async () => {
    const user = userEvent.setup();
    renderHeader({ device: "tablet" });
    const { menu } = await openMenu(user);
    expect(menu).toHaveClass("max-h-[calc(100dvh-80px)]", "overflow-y-auto", "[&>*]:shrink-0");
  });

  it("lists profile, settings, shortcuts, theme, language and a red «Chiqish» last", async () => {
    const user = userEvent.setup();
    renderHeader();
    const { trigger, menu } = await openMenu(user);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const items = menuItems(menu);
    expect(items.map((item) => item.textContent?.trim())).toEqual([
      "Profil",
      "Sozlamalar",
      "Tezkor tugmalar?",
      "Kunduzgi",
      "Tungi",
      "TilO'zbekcha",
      "Chiqish",
    ]);
    expect(within(menu).getByRole("menuitem", { name: "Profil" })).toHaveAttribute("href", "/profile");
    expect(within(menu).getByRole("menuitem", { name: "Sozlamalar" })).toHaveAttribute("href", "/settings");
    expect(within(menu).getByRole("menuitem", { name: "Chiqish" })).toHaveClass("text-danger-fg");
    // Birinchi band fokusda.
    expect(items[0]).toHaveFocus();
  });

  it("logs out from the menu with the existing logout behaviour", async () => {
    const user = userEvent.setup();
    renderHeader();
    const { menu } = await openMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Chiqish" }));
    expect(mocks.logout).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("supports arrow keys, Home/End and Esc with focus return", async () => {
    const user = userEvent.setup();
    renderHeader();
    const trigger = screen.getByRole("button", { name: PROFILE_TRIGGER });
    trigger.focus();
    await user.keyboard("{ArrowDown}");
    const menu = screen.getByRole("menu");
    const items = menuItems(menu);
    expect(items[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(items[items.length - 1]).toHaveFocus();
    await user.keyboard("{Home}");
    expect(items[0]).toHaveFocus();
    await user.keyboard("{End}");
    expect(within(menu).getByRole("menuitem", { name: "Chiqish" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("opens on ArrowUp with the last item focused and closes on an outside click", async () => {
    const user = userEvent.setup();
    renderHeader();
    screen.getByRole("button", { name: PROFILE_TRIGGER }).focus();
    await user.keyboard("{ArrowUp}");
    expect(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Chiqish" })).toHaveFocus();
    await user.click(screen.getByTestId("path"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("switches the theme and saves it to the user settings", async () => {
    const user = userEvent.setup();
    renderHeader();
    const { menu } = await openMenu(user);
    const light = within(menu).getByRole("menuitemradio", { name: "Kunduzgi" });
    const dark = within(menu).getByRole("menuitemradio", { name: "Tungi" });
    expect(light).toHaveAttribute("aria-checked", "true");
    await user.click(dark);
    expect(dark).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement).toHaveClass("dark");
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith(
        "auth/my-settings",
        expect.objectContaining({
          settings: expect.objectContaining({ appearance: expect.objectContaining({ theme: "dark", themeChosen: true }) }),
        }),
      ),
    );
    // Menyu ochiq qoladi — tanlov ko'rinib turadi.
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("expands the language list and changes the language", async () => {
    const user = userEvent.setup();
    renderHeader();
    const { menu } = await openMenu(user);
    const language = within(menu).getByRole("menuitem", { name: /^Til/ });
    expect(language).toHaveAttribute("aria-expanded", "false");
    await user.click(language);
    expect(language).toHaveAttribute("aria-expanded", "true");
    const group = within(menu).getByRole("group", { name: "Til" });
    expect(within(group).getByRole("menuitemradio", { name: "O'zbekcha" })).toHaveAttribute("aria-checked", "true");
    await user.click(within(group).getByRole("menuitemradio", { name: "Русский" }));
    expect(mocks.changeAppLanguage).toHaveBeenCalledWith("ru");
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith(
        "auth/my-settings",
        expect.objectContaining({
          settings: expect.objectContaining({ appearance: expect.objectContaining({ language: "ru" }) }),
        }),
      ),
    );
  });

  it("opens the keyboard shortcuts dialog from the menu", async () => {
    const user = userEvent.setup();
    renderHeader();
    const { menu } = await openMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: /Tezkor tugmalar/ }));
    const dialog = screen.getByRole("dialog", { name: /Tezkor tugmalar/ });
    expect(within(dialog).getByText("Qidiruvga o'tish")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /Tezkor tugmalar/ })).not.toBeInTheDocument();
  });

  it.each([
    ["superadmin", {}, "Superadmin", "Superadmin"],
    ["admin", { branch: { name: "Toshkent HQ" } }, "Admin", "Admin · Toshkent HQ"],
    ["manager", { branch: { id: "b1", branch: { id: "b1", name: "Urgut filiali", type: "HYBRID" } } }, "Menejer · Urgut filiali", "Menejer · Urgut filiali"],
    ["registrator", { branch: { id: "b2", name: "Toshkent HQ" } }, "Ro'yxatchi · Toshkent HQ", "Ro'yxatchi · Toshkent HQ"],
    ["market", {}, "Market", "Market"],
    ["courier", { branch: { branch: { name: "Samarqand filiali" } } }, "Kuryer", "Kuryer · Samarqand filiali"],
  ])("shows the %s role line: topbar like the mockup persona, menu header with the branch", async (role, extra, topbar, menuLine) => {
    const user = userEvent.setup();
    renderHeader({ role, user: extra });
    const trigger = screen.getByRole("button", { name: PROFILE_TRIGGER });
    expect(within(trigger).getByText(topbar)).toBeInTheDocument();
    await user.click(trigger);
    expect(within(screen.getByRole("menu")).getByText(menuLine)).toBeInTheDocument();
  });
});

describe("Header global search", () => {
  const ORDERS = [
    { id: "s1", source: "order", type: "order", sourceId: "10241", title: "Order #10241", content: "Dilnoza Karimova", metadata: { status: "new" } },
    { id: "s2", source: "order", type: "order", sourceId: "10198", title: "Order #10198", content: "Dilnoza Yusupova", metadata: { status: "sold" } },
  ];
  const USERS = [
    { id: "s3", source: "identity", type: "courier", sourceId: "77", title: "Dilnoza Rasulova", content: "", metadata: { role: "courier", phone_number: "+998901234567" } },
  ];
  /** `GET /orders?search=` qatorlari — rolning o'z ro'yxatidan (EL-raqam, mijoz). */
  const ORDER_ROWS = [
    { id: "10241", order_number: "EL-110241", status: "new", customer: { id: "c1", name: "Dilnoza Karimova", phone_number: "+998901112233" } },
    { id: "10198", order_number: "EL-110198", status: "sold", customer: { id: "c2", name: "Dilnoza Yusupova", phone_number: "+998907778899" } },
  ];
  const callsTo = (url: string) =>
    mocks.get.mock.calls
      .filter(([called]) => called === url)
      .map(([, config]) => (config as { params?: Record<string, unknown> } | undefined)?.params ?? {});

  it("renders the desktop field as a combobox with the mockup placeholder", () => {
    renderHeader();
    const field = screen.getByRole("combobox", { name: "Global qidiruv" });
    expect(field).toHaveAttribute("placeholder", "Ism, telefon yoki buyurtma raqami");
    expect(field).toHaveAttribute("aria-expanded", "false");
    expect(field).toHaveClass("text-base", "md:text-sm");
    expect(screen.queryByRole("button", { name: "Qidiruvni ochish" })).not.toBeInTheDocument();
  });

  it("groups results, moves with the arrows and opens the chosen order with Enter", async () => {
    const user = userEvent.setup();
    mocks.orders = ORDER_ROWS;
    // Eski servis `exclude_source` ni bilmasa ham indeksdagi «Order #…» ikkinchi marta chiqmaydi.
    mocks.search = [...ORDERS, ...USERS];
    renderHeader();
    const field = screen.getByRole("combobox", { name: "Global qidiruv" });
    await user.click(field);
    await user.keyboard("Dilnoza");

    const listbox = await screen.findByRole("listbox", { name: "Qidiruv natijalari" });
    expect(field).toHaveAttribute("aria-expanded", "true");
    expect(within(listbox).getByRole("group", { name: /Buyurtmalar/ })).toBeInTheDocument();
    expect(within(listbox).getByRole("group", { name: /Foydalanuvchilar/ })).toBeInTheDocument();
    expect(within(listbox).getAllByRole("option")).toHaveLength(3);
    expect(within(listbox).getByText("Buyurtma №EL-110241")).toBeInTheDocument();
    expect(within(listbox).getByText("Kuryer · +998 90 123 45 67")).toBeInTheDocument();

    await user.keyboard("{ArrowDown}");
    const first = within(listbox).getAllByRole("option")[0];
    expect(first).toHaveAttribute("aria-selected", "true");
    expect(field).toHaveAttribute("aria-activedescendant", first.id);

    await user.keyboard("{Enter}");
    expect(screen.getByTestId("path")).toHaveTextContent("/orders/edit/10241");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(RECENT_SEARCHES_KEY) ?? "[]")).toEqual(["Dilnoza"]);
  });

  it("⭐ yangi matn hali qidirilmagan — Enter OLDINGI natijani ochmaydi; natija kelgach Enter yangisini ochadi", async () => {
    const user = userEvent.setup();
    mocks.orders = ORDER_ROWS;
    renderHeader();
    const field = screen.getByRole("combobox", { name: "Global qidiruv" });
    await user.click(field);
    await user.keyboard("Dilnoza");
    expect(await screen.findByText("Buyurtma №EL-110241")).toBeInTheDocument();
    const before = screen.getByTestId("path").textContent;

    // Skaner / qo'yilgan matn: yangi qiymat va darhol Enter (400 ms kechikish tugamagan, ro'yxatda eski natijalar).
    mocks.orders = [];
    mocks.search = USERS;
    await user.keyboard(" Rasulova{Enter}");
    expect(screen.getByTestId("path").textContent).toBe(before);
    expect(screen.getByTestId("path")).not.toHaveTextContent("/orders/edit/10241");

    expect(await screen.findByRole("option", { name: /Dilnoza Rasulova/ })).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("path")).toHaveTextContent("/all-users/77");
  });

  it("opens a user result on click", async () => {
    const user = userEvent.setup();
    mocks.search = USERS;
    renderHeader();
    await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "Dil");
    const [option] = await screen.findAllByRole("option");
    expect(option).toHaveTextContent("Dilnoza Rasulova");
    await user.click(option);
    expect(screen.getByTestId("path")).toHaveTextContent("/all-users/77");
  });

  it("says when nothing was found and closes with Esc", async () => {
    const user = userEvent.setup();
    renderHeader();
    const field = screen.getByRole("combobox", { name: "Global qidiruv" });
    await user.type(field, "№99999");
    expect(await screen.findByText("Natija topilmadi")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Natija topilmadi")).not.toBeInTheDocument();
    expect(field).toHaveValue("№99999");
  });

  it("offers recent searches on an empty focus and can clear them", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(["№10235", "Aziz Rahimov"]));
    renderHeader();
    await user.click(screen.getByRole("combobox", { name: "Global qidiruv" }));
    const recent = screen.getByRole("listbox", { name: "So'nggi qidiruvlar" });
    expect(within(recent).getAllByRole("option").map((option) => option.textContent)).toEqual(["№10235", "Aziz Rahimov"]);
    await user.click(screen.getByRole("button", { name: "Tozalash" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).toBeNull();
  });

  it("focuses the field with Ctrl+K", async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("combobox", { name: "Global qidiruv" })).toHaveFocus();
  });

  it.each(["tablet", "phone"] as const)("opens the full-screen search on %s and closes it with «Yopish»", async (device) => {
    const user = userEvent.setup();
    mocks.orders = ORDER_ROWS;
    renderHeader({ device });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    const open = screen.getByRole("button", { name: "Qidiruvni ochish" });
    expect(open).toHaveClass("lg:hidden");
    await user.click(open);

    const dialog = screen.getByRole("dialog", { name: "Global qidiruv" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const field = within(dialog).getByRole("combobox", { name: "Global qidiruv" });
    expect(field).toHaveFocus();
    await user.keyboard("Dil");
    expect(await within(dialog).findAllByRole("option")).toHaveLength(2);

    await user.click(within(dialog).getByRole("button", { name: "Yopish" }));
    expect(screen.queryByRole("dialog", { name: "Global qidiruv" })).not.toBeInTheDocument();
    await waitFor(() => expect(open).toHaveFocus());
  });

  it("closes the search screen after choosing a result", async () => {
    const user = userEvent.setup();
    mocks.orders = ORDER_ROWS;
    renderHeader({ device: "phone" });
    await user.click(screen.getByRole("button", { name: "Qidiruvni ochish" }));
    await user.keyboard("Dil");
    await user.click((await screen.findAllByRole("option"))[1]);
    expect(screen.getByTestId("path")).toHaveTextContent("/orders/edit/10198");
    expect(screen.queryByRole("dialog", { name: "Global qidiruv" })).not.toBeInTheDocument();
  });

  /**
   * 2026-12-08 shikoyati: «kuryerlarda global qidiruv ishlamaydi». Indeksdagi buyurtma yozuvida EL-raqam, mijoz ismi
   * va telefoni yo'q edi, imtiyozsiz rolga esa faqat `courier_id` = o'zi — natija deyarli doim bo'sh. Endi buyurtmalar
   * rolning o'z ro'yxatidan (`GET /orders?search=`, gateway rolga qarab cheklaydi).
   */
  it("⭐ kuryer: buyurtma EL-raqam bilan o'z ro'yxatidan topiladi; indeks buyurtmasiz so'raladi", async () => {
    const user = userEvent.setup();
    mocks.orders = [ORDER_ROWS[0]];
    renderHeader({ role: "courier" });
    const field = screen.getByRole("combobox", { name: "Global qidiruv" });
    await user.click(field);
    await user.keyboard("#EL-110241");

    // Raqam endi `<mark>` bilan belgilanadi (2026-12-19); jsdom nom hisoblashda `<mark>` oldiga bo'sh joy qo'yadi.
    const option = await screen.findByRole("option", { name: /Buyurtma №\s?EL-110241/ });
    expect(within(option).getByTestId("search-match")).toHaveTextContent("EL-110241");
    expect(option).toHaveTextContent("Dilnoza Karimova · +998 90 111 22 33");
    expect(callsTo("orders").at(-1)).toMatchObject({ search: "EL-110241", page: 1, limit: 10 });
    expect(callsTo("search").at(-1)).toMatchObject({ q: "#EL-110241", exclude_source: "order" });

    await user.click(option);
    expect(screen.getByTestId("path")).toHaveTextContent("/orders/edit/10241");
  });

  it("⭐ ega 2026-12-19: qo'shimcha raqamning bir qismi bilan — natijada o'sha raqam, yorlig'i va belgisi bilan", async () => {
    const user = userEvent.setup();
    mocks.orders = [{ ...ORDER_ROWS[0], customer: { ...ORDER_ROWS[0].customer, extra_number: "+998907771104" } }];
    renderHeader({ role: "manager" });
    await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "71104");

    const [option] = await screen.findAllByRole("option");
    const extra = within(option).getByTestId("search-extra-phone");
    expect(extra).toHaveTextContent("+998 90 777 11 04 · Qo'shimcha raqam");
    expect(within(extra).getByTestId("search-match")).toHaveTextContent("7 11 04");
    expect(option).not.toHaveTextContent("+998 90 111 22 33");
    expect(callsTo("orders").at(-1)).toMatchObject({ search: "71104" });
  });

  it("menejer / market / operator ham buyurtmani o'z ro'yxatidan qidiradi", async () => {
    for (const role of ["manager", "registrator", "market", "market_operator"]) {
      const user = userEvent.setup();
      mocks.get.mockClear();
      mocks.orders = ORDER_ROWS;
      const { unmount } = renderHeader({ role });
      await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "Dilnoza");
      expect(await screen.findAllByRole("option")).toHaveLength(2);
      expect(callsTo("orders").at(-1)).toMatchObject({ search: "Dilnoza" });
      unmount();
    }
  });

  it("«yana yuklash» — buyurtmalar ro'yxati faqat ruxsat etilgan `limit` bilan so'raladi (20 emas, 25)", async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 10 }, (_, index) => ({
      id: String(2000 + index),
      order_number: `EL-10${2000 + index}`,
      status: "new",
      customer: { id: `c${index}`, name: `Dilnoza ${index}`, phone_number: "+998901112233" },
    }));
    mocks.get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === "orders") {
        const limit = Number(config?.params?.limit);
        if (![10, 25, 50, 100].includes(limit)) throw Object.assign(new Error("limit"), { response: { status: 400 } });
        return { data: { data: rows.slice(0, limit), total: 15, page: 1, limit } };
      }
      if (url === "search") return envelope({ items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 1 } });
      return envelope({});
    });
    renderHeader({ role: "courier" });
    await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "Dilnoza");
    const listbox = await screen.findByRole("listbox", { name: "Qidiruv natijalari" });
    expect(await within(listbox).findAllByRole("option")).toHaveLength(10);

    fireEvent.scroll(listbox);
    await waitFor(() => expect(callsTo("orders").at(-1)).toMatchObject({ limit: 25 }));
    // Buyurtmalar yo'qolmaydi (ilgari 20 → 400 → ro'yxat bo'sh / «Qidirib bo'lmadi»).
    expect(within(listbox).getAllByRole("option")).toHaveLength(10);
    expect(callsTo("orders").every((params) => [10, 25, 50, 100].includes(Number(params.limit)))).toBe(true);
  });

  it("⭐ logist (2026-12-19): buyurtma o'z ro'yxatidan (EL-raqam, mijoz); indeks buyurtmasiz; tafsilot ochiladi, mijoz — yo'q", async () => {
    const user = userEvent.setup();
    mocks.orders = ORDER_ROWS;
    // Indeks logistga o'z viloyatidagi mijozni ham beradi — foydalanuvchi sahifasi unga yopiq.
    const CUSTOMER = {
      id: "s4",
      source: "identity",
      type: "customer",
      sourceId: "c1",
      title: "Dilnoza Karimova",
      content: "",
      metadata: {},
    };
    mocks.search = [...ORDERS, CUSTOMER];
    renderHeader({ role: "logist", route: "/" });
    const field = screen.getByRole("combobox", { name: "Global qidiruv" });
    await user.type(field, "Dilnoza");

    const listbox = await screen.findByRole("listbox", { name: "Qidiruv natijalari" });
    await within(listbox).findByText("Buyurtma №EL-110241");
    expect(within(listbox).getByText("Buyurtma №EL-110198")).toBeInTheDocument();
    // Indeksdagi «Order #…» (EL-raqamsiz) ikkinchi marta chiqmaydi.
    expect(within(listbox).queryByText("Buyurtma №10241")).not.toBeInTheDocument();
    expect(within(listbox).getAllByRole("option")).toHaveLength(3);
    expect(callsTo("orders").at(-1)).toMatchObject({ search: "Dilnoza", page: 1, limit: 10 });
    expect(callsTo("search").at(-1)).toMatchObject({ q: "Dilnoza", exclude_source: "order" });

    // Foydalanuvchi sahifasi logistga yopiq — mijoz natijasi o'tishsiz (ilgari /403), ro'yxat yopiladi.
    const customer = within(listbox).getAllByRole("option").at(-1)!;
    expect(customer).toHaveTextContent("Dilnoza Karimova");
    await user.click(customer);
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/$/);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    // Buyurtma — faqat ko'rish uchun tafsilot (ega 2026-12-19 «Ha, ko'ra olsin»).
    await user.keyboard("{ArrowDown}");
    const reopened = await screen.findByRole("listbox", { name: "Qidiruv natijalari" });
    await user.click(within(reopened).getAllByRole("option")[0]);
    expect(screen.getByTestId("path")).toHaveTextContent("/orders/edit/10241");
  });

  it("⭐ logist: qo'shimcha raqamning bir qismi bilan — o'sha raqam, yorlig'i va belgisi bilan", async () => {
    const user = userEvent.setup();
    mocks.orders = [{ ...ORDER_ROWS[0], extra_number: "+998907771104" }];
    renderHeader({ role: "logist", route: "/" });
    await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "71104");

    const [option] = await screen.findAllByRole("option");
    const extra = within(option).getByTestId("search-extra-phone");
    expect(extra).toHaveTextContent("+998 90 777 11 04 · Qo'shimcha raqam");
    expect(within(extra).getByTestId("search-match")).toHaveTextContent("7 11 04");
    expect(callsTo("orders").at(-1)).toMatchObject({ search: "71104" });
  });

  it("logist: «100653» (EL-siz) — ro'yxatga raqam ketadi, sarlavhadagi raqam belgilanadi", async () => {
    const user = userEvent.setup();
    mocks.orders = [{ ...ORDER_ROWS[0], order_number: "EL-100653" }];
    renderHeader({ role: "logist", route: "/" });
    await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "100653");

    const option = await screen.findByRole("option", { name: /Buyurtma №\s?EL-\s?100653/ });
    expect(within(option).getByTestId("search-match")).toHaveTextContent("100653");
    expect(callsTo("orders").at(-1)).toMatchObject({ search: "100653" });
  });

  it("bitta belgi — buyurtmalar ro'yxati so'ralmaydi (butun mijozlar bazasi bo'ylab qidirmaslik uchun)", async () => {
    const user = userEvent.setup();
    renderHeader({ role: "courier" });
    await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "D");
    expect(await screen.findByText("Natija topilmadi")).toBeInTheDocument();
    expect(callsTo("search").length).toBeGreaterThan(0);
    expect(callsTo("orders")).toHaveLength(0);
  });

  it("buyurtmalar so'rovi yiqilsa va boshqa natija yo'q — «Natija topilmadi» emas, xato ko'rsatiladi", async () => {
    const user = userEvent.setup();
    mocks.ordersFail = true;
    renderHeader({ role: "courier" });
    await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "Dilnoza");
    expect(await screen.findByText("Qidirib bo'lmadi. Birozdan keyin qayta urinib ko'ring.")).toBeInTheDocument();
    expect(screen.queryByText("Natija topilmadi")).not.toBeInTheDocument();
  });

  it("opens the search screen with Ctrl+K below 1024px", async () => {
    const user = userEvent.setup();
    renderHeader({ device: "tablet" });
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("dialog", { name: "Global qidiruv" })).toBeInTheDocument();
  });
});

/**
 * Harfli tezkor tugmalar skaner tezligidagi belgilarga javob bermaydi (`model/headerShortcuts.ts`): testda
 * odam kabi bosiladi — tugmalar orasida `SCANNER_KEY_GAP_MS` dan ko'p.
 */
const HUMAN_KEY_MS = SCANNER_KEY_GAP_MS + 40;
const humanUser = () => userEvent.setup({ delay: HUMAN_KEY_MS });
const pause = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, HUMAN_KEY_MS)));

/** Skaner: belgilar bir zumda (bir xil millisekund), oxirida Enter — `fireEvent` bilan. */
const scannerTypes = (value: string) => {
  for (const key of value) fireEvent.keyDown(window, { key, code: /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : "" });
  fireEvent.keyDown(window, { key: "Enter", code: "Enter" });
};

describe("Header keyboard shortcuts", () => {
  it("opens the shortcuts list with «?» outside of fields", async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.keyboard("?");
    expect(screen.getByRole("dialog", { name: /Tezkor tugmalar/ })).toBeInTheDocument();
  });

  it("ignores «?» while typing in a field", async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.type(screen.getByRole("combobox", { name: "Global qidiruv" }), "?");
    expect(screen.queryByRole("dialog", { name: /Tezkor tugmalar/ })).not.toBeInTheDocument();
  });

  it("goes to orders with G → O", async () => {
    const user = humanUser();
    renderHeader({ route: "/" });
    await user.keyboard("go");
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/orders$/);
    await act(async () => undefined);
  });

  it("G ni bosib turib (avtotakror), keyin O — buyurtmalar", async () => {
    renderHeader({ route: "/" });
    fireEvent.keyDown(window, { key: "g", code: "KeyG" });
    for (let index = 0; index < 5; index += 1) fireEvent.keyDown(window, { key: "g", code: "KeyG", repeat: true });
    await pause();
    fireEvent.keyDown(window, { key: "o", code: "KeyO" });
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/orders$/);
    await act(async () => undefined);
  });

  it.each([
    ["manager", "/batches", true],
    ["courier", "/", false],
  ])("G → B for %s goes to %s (batches shortcut listed: %s)", async (role, path, listed) => {
    const user = humanUser();
    renderHeader({ role, route: "/" });
    await user.keyboard("gb");
    expect(screen.getByTestId("path")).toHaveTextContent(new RegExp(`^${path}$`));
    await pause();
    await user.keyboard("?");
    const dialog = screen.getByRole("dialog", { name: /Tezkor tugmalar/ });
    expect(within(dialog).queryByText("Paketlarga o'tish") !== null).toBe(listed);
  });

  it("⭐ skaner yozgan market QR («…g…o…», «…g…b…») — sahifa o'zgarmaydi, ro'yxat ochilmaydi", async () => {
    renderHeader({ role: "manager", route: "/new-orders/cancelled/5" });
    scannerTypes("MCR-Jx3gQo9_kGb2Vt-ogG7oq4Lw0zgOaY1sNcE8hRuFb5d");
    scannerTypes("https://admin.elchipochta.uz/scan?token=go");
    await act(async () => undefined);
    expect(screen.getByTestId("path")).toHaveTextContent("/new-orders/cancelled/5");
    expect(screen.queryByRole("dialog", { name: /Tezkor tugmalar/ })).not.toBeInTheDocument();
  });

  it("G dan keyin boshqa harf — G → O emas (ketma-ketlik uziladi)", async () => {
    const user = humanUser();
    renderHeader({ route: "/" });
    await user.keyboard("gxo");
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/$/);
  });

  it("skandan keyin odam bosgan G → O ishlaydi", async () => {
    const user = humanUser();
    renderHeader({ route: "/new-orders/cancelled/5" });
    scannerTypes("MCR-abcgo");
    await pause();
    await user.keyboard("go");
    expect(screen.getByTestId("path")).toHaveTextContent("/orders");
    await act(async () => undefined);
  });
});

describe("Header — rol personasi (ROL-0, maket roles.json → persona)", () => {
  it.each(["market", "market_operator", "logist", "investor"])("%s: «Skanerlash» yo'q", (role) => {
    renderHeader({ role });
    expect(screen.queryByRole("button", { name: /Skanerlash/ })).not.toBeInTheDocument();
  });

  it.each(["superadmin", "admin", "manager", "registrator", "courier"])("%s: «Skanerlash» bor", (role) => {
    renderHeader({ role });
    expect(screen.getByRole("button", { name: "Skanerlash" })).toBeInTheDocument();
  });

  it.each(["logist", "market_operator"])("%s: global qidiruv bor (desktop maydon, telefonda tugma)", (role) => {
    const view = renderHeader({ role });
    expect(screen.getByRole("combobox", { name: "Global qidiruv" })).toBeInTheDocument();
    view.unmount();
    renderHeader({ role, device: "phone" });
    expect(screen.getByRole("button", { name: "Qidiruvni ochish" })).toBeInTheDocument();
  });

  it("investor: qidiruv maydoni ham, telefondagi qidiruv tugmasi ham yo'q", () => {
    const view = renderHeader({ role: "investor" });
    expect(screen.queryByRole("combobox", { name: "Global qidiruv" })).not.toBeInTheDocument();
    view.unmount();
    renderHeader({ role: "investor", device: "phone" });
    expect(screen.queryByRole("button", { name: "Qidiruvni ochish" })).not.toBeInTheDocument();
    // Bildirishnomalar va profil menyusi joyida.
    expect(screen.getByRole("button", { name: PROFILE_TRIGGER })).toBeInTheDocument();
  });

  it("investor: Ctrl K qidiruv ekranini ochmaydi, G → O buyurtmalarga o'tkazmaydi; tezkor tugmalarda ikkalasi yo'q", async () => {
    const user = humanUser();
    renderHeader({ role: "investor", device: "tablet", route: "/" });
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("dialog", { name: "Global qidiruv" })).not.toBeInTheDocument();
    await user.keyboard("go");
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/$/);
    await pause();
    await user.keyboard("?");
    const dialog = screen.getByRole("dialog", { name: /Tezkor tugmalar/ });
    expect(within(dialog).queryByText("Qidiruvga o'tish")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Buyurtmalarga o'tish")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Tezkor tugmalar ro'yxati")).toBeInTheDocument();
  });

  it("G → O faqat buyurtmalar ochiladigan rolda (logist — LG-4 gacha yo'q), kuryerda bor", async () => {
    const user = humanUser();
    const view = renderHeader({ role: "logist", route: "/" });
    await user.keyboard("go");
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/$/);
    view.unmount();

    renderHeader({ role: "courier", route: "/" });
    await user.keyboard("go");
    expect(screen.getByTestId("path")).toHaveTextContent("/orders");
    await act(async () => undefined);
  });

  it.each([
    ["logist", "Logist"],
    ["market_operator", "Market operatori"],
    ["investor", "Investor"],
  ])("%s: rol qatori «%s» («Noma'lum» emas)", (role, label) => {
    renderHeader({ role });
    expect(screen.getByRole("button", { name: PROFILE_TRIGGER })).toHaveTextContent(label);
    expect(screen.queryByText("Noma'lum")).not.toBeInTheDocument();
  });
});
