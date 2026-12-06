import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import ConnectionPage from "./ConnectionPage";
import ConnectionsPage from "./ConnectionsPage";
import { connectionPath, legacyConnectionPath, uidFromParam } from "./connectionMeta";
import { legacyCarrierPath } from "./carrier/carrierLinks";
import { renderWithProviders } from "../../test/test-utils";

/** Sayt ulanishi o'z sahifasida (ega qarori 2026-11-25). */
const apiGetMock = vi.fn();

vi.mock("../../shared/api/api", () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
    post: (...args: unknown[]) => apiGetMock(...args),
    patch: (...args: unknown[]) => apiGetMock(...args),
  },
}));

const SITE = {
  id: "3",
  name: "Lidershop",
  slug: "lidershop",
  type: "api",
  role: "source",
  category: "marketplace",
  is_active: true,
  base_url: "https://api.lidershop.uz",
  auth_type: "login",
  market_id: "3949",
  imported_orders: { total: 49, today: 1, last_at: "2026-11-24T18:57:57.000Z" },
};

const open = (route: string, site: Record<string, unknown> = SITE) => {
  apiGetMock.mockImplementation((url: string) => {
    if (url === "integrations") {
      return Promise.resolve({ data: { data: { items: [site], meta: { total: 1 } } } });
    }
    if (url === "integrations/3") {
      return Promise.resolve({ data: { data: { ...site, market: { id: "3949", name: "Lidershop market" } } } });
    }
    return Promise.resolve({ data: { data: [] } });
  });
  return renderWithProviders(
    <Routes>
      <Route path="/integrations/connections" element={<ConnectionsPage />} />
      <Route path="/integrations/connections/:connectionId" element={<ConnectionPage />} />
      <Route path="/integrations/sites/:siteId" element={<SitePageProbe />} />
    </Routes>,
    { route },
  );
};

/** Sayt sahifasi o'rnida — faqat manzilni ko'rsatadi (yo'naltirish tekshiruvi). */
const SitePageProbe = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="site-page">{`${pathname}${search}`}</span>;
};

const tabLabels = () => Array.from(document.querySelectorAll('[role="tab"]')).map((el) => el.textContent);

describe("Sayt ulanishi sahifasi", () => {
  beforeEach(() => apiGetMock.mockReset());

  it("⭐ sayt (`category: site`) — eski ulanish havolasi sayt sahifasiga yo'naltiriladi, tab moslanadi", async () => {
    const { unmount } = open("/integrations/connections/integration-3?t=log", { ...SITE, category: "site" });
    expect(await screen.findByTestId("site-page")).toHaveTextContent("/integrations/sites/3?t=sync");
    unmount();

    open("/integrations/connections/integration-3", { ...SITE, category: "site" });
    expect(await screen.findByTestId("site-page")).toHaveTextContent(/^\/integrations\/sites\/3$/);
  });

  it("marketplace manbasi (sayt emas) — umumiy sahifada: «Skanerlash» yo'q, keraksiz tablar yo'q, market nomi ko'rinadi", async () => {
    open("/integrations/connections/integration-3");

    await waitFor(() => expect(document.querySelector("h1")).toHaveTextContent("Lidershop"));
    expect(screen.queryByText("Skanerlash")).toBeNull();
    // Eski marketplace manbasi hech bir tabga kirmaydi — «← Integratsiyalar» «Umumiy» ga (u yerda «Boshqa ulanishlar»).
    expect(document.querySelector('a[href="/integrations/connections"]')).not.toBeNull();
    expect(tabLabels()).toEqual(["Umumiy holat", "Sozlamalar", "Hodisalar", "Ish rejimi", "Xavfsizlik"]);
    const block = await screen.findByTestId("ovw-imports");
    await waitFor(() => expect(within(block).getByText("Lidershop market")).toBeInTheDocument());
  });

  it("market biriktirilmagan yoki nofaol — «Skanerlash» yo'q, market majburiy deb ko'rsatiladi", async () => {
    open("/integrations/connections/integration-3", { ...SITE, market_id: null });

    const checklist = await screen.findByTestId("ovw-checklist");
    expect(within(checklist).getByText("Biriktirilmagan — buyurtma olib bo'lmaydi")).toBeInTheDocument();
    expect(within(checklist).getByText("Marketni biriktirish")).toBeInTheDocument();
    expect(screen.queryByText("Skanerlash")).toBeNull();
  });

  it("⭐ eski marketplace manbasi «Umumiy» tabidagi «Boshqa ulanishlar» ro'yxatida — o'z sahifasiga havola", async () => {
    open("/integrations/connections");
    const others = await screen.findByRole("list", { name: "Boshqa ulanishlar" });
    expect(within(others).getByRole("link", { name: "Lidershop" })).toHaveAttribute(
      "href",
      "/integrations/connections/integration-3",
    );
  });
});

describe("ulanish manzili", () => {
  it("uid ↔ manzil; noma'lum shakl rad etiladi", () => {
    expect(connectionPath("integration:3")).toBe("/integrations/connections/integration-3");
    expect(connectionPath("partner:7", "log")).toBe("/integrations/connections/partner-7?t=log");
    expect(uidFromParam("integration-3")).toBe("integration:3");
    expect(uidFromParam("carrier-3")).toBeNull();
    expect(uidFromParam(undefined)).toBeNull();
  });

  it("carrier akkaunti — o'z sahifasiga (ulanish sahifasiga emas)", () => {
    expect(legacyConnectionPath(new URLSearchParams("scope=carrier&c=carrier:9"))).toBeNull();
    expect(legacyCarrierPath(new URLSearchParams("scope=carrier&c=carrier:9"))).toBe("/integrations/carriers/9");
    expect(legacyCarrierPath(new URLSearchParams("scope=carrier"))).toBeNull();
    expect(legacyConnectionPath(new URLSearchParams("scope=partner"))).toBeNull();
    expect(legacyConnectionPath(new URLSearchParams("c=integration:7&t=log"))).toBe(
      "/integrations/connections/integration-7?t=log",
    );
  });
});
