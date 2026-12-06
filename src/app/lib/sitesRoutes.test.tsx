import { Suspense } from "react";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/test-utils";
import type { RootState } from "../config/store";
import AppRouter from "./routes";

/**
 * «SAYTLAR» (ega 2026-12-03): `/integrations` — «Saytlar» tabi (sukut); eski «Tashqi manbalar» yo'llari
 * (`/integrations/sources*`, `/new-orders/external*`, `/new-orders/integrations*`) — saytlarga; usta
 * `/integrations/new/marketplace_outbound` — sayt ulash formasiga. Guard — boshqa integratsiya yo'llari bilan bir xil.
 */

vi.mock("../../widgets/layout/dashboardLayout", async () => {
  const { Outlet } = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    default: () => (
      <div data-testid="shell">
        <main>
          <Outlet />
        </main>
      </div>
    ),
  };
});

/** Sahifa o'rnida — nomi va manzili (`vi.mock` ko'tariladi, shuning uchun `vi.hoisted`). */
const { where } = vi.hoisted(() => ({
  where: (label: string) => async () => {
    const { useLocation } = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
    const Stub = () => {
      const { pathname, search } = useLocation();
      return <p>{`${label} ${pathname}${search}`}</p>;
    };
    return { default: Stub };
  },
}));

vi.mock("../../pages/integrations/ConnectionsPage", where("Konsol"));
vi.mock("../../pages/integrations/sites/SitePage", where("Sayt sahifasi"));
vi.mock("../../pages/integrations/sites/SiteCreatePage", where("Sayt ulash"));
vi.mock("../../pages/integrations/sites/SitesMonitorPage", where("Monitor"));
vi.mock("../../pages/integrations/carrier/CarrierPage", where("Yetkazuvchi"));

const signedInAs = (role: string): Partial<RootState> => ({
  user: {
    user: null,
    isAuthenticated: true,
    accessToken: "test.token",
    loading: false,
    isAppInitializing: false,
    error: null,
  },
  role: { id: "1", role, region: null, name: null },
});

const renderAt = (route: string, role = "superadmin") =>
  renderWithProviders(
    <Suspense fallback={null}>
      <AppRouter />
    </Suspense>,
    { route, preloadedState: signedInAs(role) },
  );

const CASES: Array<[string, string]> = [
  // Ega tasdiqlagan qayta dizayn (2026-12-03): kirish sahifasi — «Umumiy» tab.
  ["/integrations", "Konsol /integrations/connections"],
  ["/integrations/sites", "Konsol /integrations/connections?scope=site"],
  ["/integrations/sites/new", "Sayt ulash /integrations/sites/new"],
  ["/integrations/sites/monitor", "Monitor /integrations/sites/monitor"],
  ["/integrations/sites/12", "Sayt sahifasi /integrations/sites/12"],
  // Eski «Tashqi manbalar» — o'rnini bosuvchi ekranlarga (id saqlanadi).
  ["/integrations/sources", "Konsol /integrations/connections?scope=site"],
  ["/integrations/sources/create", "Sayt ulash /integrations/sites/new"],
  ["/integrations/sources/7", "Sayt sahifasi /integrations/sites/7"],
  ["/new-orders/external", "Konsol /integrations/connections?scope=site"],
  ["/new-orders/integrations", "Konsol /integrations/connections?scope=site"],
  ["/new-orders/integrations/create", "Sayt ulash /integrations/sites/new"],
  ["/new-orders/integrations/9", "Sayt sahifasi /integrations/sites/9"],
  // «Marketplace (biz ulanamiz)» o'rnini «Saytlar» formasi egalladi.
  ["/integrations/new/marketplace_outbound", "Sayt ulash /integrations/sites/new"],
  // 1-xil yetkazuvchi — o'z sahifasi; ro'yxat — «Tashqi yetkazuvchilar» tabi.
  ["/integrations/carriers/3", "Yetkazuvchi /integrations/carriers/3"],
  ["/integrations/carriers", "Konsol /integrations/connections?scope=carrier"],
];

describe("«Saytlar» yo'llari va eski havolalar", () => {
  it.each(CASES)("superadmin: %s → %s", async (path, text) => {
    renderAt(path);
    expect(await screen.findByText(text, undefined, { timeout: 5000 })).toBeInTheDocument();
  });

  it("admin ham ochadi", async () => {
    renderAt("/integrations/sites/12", "admin");
    expect(await screen.findByText("Sayt sahifasi /integrations/sites/12", undefined, { timeout: 5000 })).toBeInTheDocument();
  });

  it("admin yetkazuvchi sahifasini ochadi, registrator — 403 (Carrier API faqat superadmin va admin)", async () => {
    const { unmount } = renderAt("/integrations/carriers/3", "admin");
    expect(await screen.findByText("Yetkazuvchi /integrations/carriers/3", undefined, { timeout: 5000 })).toBeInTheDocument();
    unmount();
    renderAt("/integrations/carriers/3", "registrator");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Bu sahifaga ruxsatingiz yo'q" }, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it("kuryer — 403 (integratsiyalar guardi)", async () => {
    renderAt("/integrations/sites/12", "courier");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Bu sahifaga ruxsatingiz yo'q" }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Sayt sahifasi/)).not.toBeInTheDocument();
  });
});
