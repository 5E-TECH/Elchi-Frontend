import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../shared/api/api";
import { renderWithProviders } from "../../../test/test-utils";
import ScanTrackingCard from "./ScanTrackingCard";

const adminState = {
  role: { id: "superadmin-1", role: "superadmin", region: null, name: "superadmin" },
  user: {
    user: { id: "1", role: "superadmin" },
    isAuthenticated: true,
    accessToken: null,
    loading: false,
    isAppInitializing: false,
    error: null,
  },
} as never;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ScanTrackingCard — skanergacha yashirin hamkor posilkasi (Rizo e2e)", () => {
  it("`intakeHidden`: tarix so'ralmaydi, neytral matn, «Qayta urinish» va «topilmadi» yo'q", async () => {
    const get = vi.spyOn(api, "get");
    renderWithProviders(<ScanTrackingCard orderId="588" intakeHidden />, {
      preloadedState: adminState,
    });

    expect(await screen.findByText("Tarix qabul qilingandan keyin ko'rinadi")).toBeInTheDocument();
    expect(
      screen.getByText(/skaner bilan qabul qilinganda holat tarixi shu yerda paydo bo'ladi/),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Holat tarixi" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Qayta urinish" })).not.toBeInTheDocument();
    expect(screen.queryByText(/topilmadi/)).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it("odatdagi buyurtma: `GET orders/:id/tracking` so'raladi", async () => {
    const get = vi
      .spyOn(api, "get")
      .mockResolvedValue({ data: { statusCode: 200, data: { items: [], total: 0 } } });
    renderWithProviders(<ScanTrackingCard orderId="1251175" />, { preloadedState: adminState });

    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    expect(String(get.mock.calls[0]?.[0])).toContain("orders/1251175/tracking");
  });
});
