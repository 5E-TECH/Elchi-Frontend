import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import SmsPage from "./SmsPage";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("../../../shared/api/api", () => ({ api }));

const LocationProbe = () => {
  const location = useLocation();
  return <output data-testid="location">{location.search}</output>;
};

describe("SmsPage — tablar URL'da", () => {
  beforeEach(() => {
    api.get.mockReset().mockResolvedValue({ data: { data: [] } });
  });

  it("sarlavha va 5 tab (BE-10 «Yetkazilmagan»); noma'lum ?tab= — «Kampaniya»", async () => {
    renderWithProviders(<SmsPage />, {
      route: "/notifications/sms?tab=xyz",
      preloadedState: { role: { id: "1", role: "superadmin", region: null, name: "SA" } } as never,
    });

    // 2026-12-19 (FE-2/10): sarlavha «Xabar yuborish», bo'lim tablarida «SMS» faol; ostida SMS tablari.
    expect(screen.getByRole("heading", { level: 1, name: "Xabar yuborish" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Xabar yuborish bo'limlari" })).getByRole("link", { name: "SMS" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByText("Kampaniyalar, shablonlar, xarajat, yetkazilmaganlar va provayder sozlamalari"),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Kampaniya",
      "Shablonlar",
      "Xarajat",
      "Yetkazilmagan",
      "Sozlamalar",
    ]);
    expect(screen.getByRole("tab", { name: "Kampaniya" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Kampaniya" })).toBeInTheDocument();
    expect(await screen.findByText("Yangi kampaniya")).toBeInTheDocument();
  });

  it("?tab=templates tiklanadi; tab almashsa URL `replace` bilan yangilanadi", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <SmsPage />
        <LocationProbe />
      </>,
      { route: "/notifications/sms?tab=templates" },
    );

    expect(screen.getByRole("tabpanel", { name: "Shablonlar" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Sozlamalar" }));
    expect(screen.getByTestId("location")).toHaveTextContent("?tab=settings");
    expect(screen.getByRole("tabpanel", { name: "Sozlamalar" })).toBeInTheDocument();
  });
});
