import { screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { renderWithProviders } from "../../../test/test-utils";
import RegionOverviewCard from "./RegionOverviewCard";

const apiGet = vi.hoisted(() => vi.fn());
vi.mock("../../../shared/api/api", () => ({
  api: { get: (...args: unknown[]) => apiGet(...args) },
}));

const region = (id: string, name: string, total: number, delivered: number, cancelled: number) => ({
  id,
  name,
  totalOrders: total,
  deliveredOrders: delivered,
  cancelledOrders: cancelled,
  pendingOrders: total - delivered - cancelled,
  revenue: 1_000_000,
  activeCouriers: 2,
  totalCouriers: 3,
  successRate: 0,
});

const REGIONS = [region("1", "Toshkent sh.", 12, 9, 1), region("6", "Samarqand", 10, 3, 3)];

describe("RegionOverviewCard — «Davrda nima bo'ldi» ta'rifi", () => {
  it("⭐ (2026-12-24) «Davrda nima bo'ldi»: jami sotuv = sotilgan ÷ (sotilgan + bekor), qatorlar bilan bir xil", async () => {
    apiGet.mockResolvedValue({
      data: {
        statusCode: 200,
        // Sotilgan 9 + 3 = 12, bekor 1 + 3 = 4 → 12 ÷ 16 = 75%. Eski formula (12 ÷ 22 jami) — 54,5%.
        data: REGIONS,
      },
    });

    renderWithProviders(<RegionOverviewCard startDate="2026-12-01" endDate="2026-12-24" periodText="bu oy" />);

    const totalRow = (await screen.findByText("Jami · 2 hudud")).closest("tr");
    expect(totalRow).not.toBeNull();
    const cells = within(totalRow as HTMLElement);
    expect(cells.getByText("75%")).toBeInTheDocument();
    expect(cells.queryByText("54,5%")).toBeNull();
  });

  it("«Eng past sotuv» izohi foiz bilan bir xil maxrajda: sotilgan / (sotilgan + bekor), qabul qilingan emas", async () => {
    apiGet.mockResolvedValue({ data: { statusCode: 200, data: REGIONS } });

    renderWithProviders(<RegionOverviewCard startDate="2026-12-01" endDate="2026-12-24" periodText="bu oy" />);

    // Samarqand: 3 ÷ (3 + 3) = 50% · 3 / 6 ta (eski izoh «3 / 10 ta» foizga mos kelmasdi).
    expect(await screen.findByText("50% · 3 / 6 ta")).toBeInTheDocument();
    expect(screen.queryByText("50% · 3 / 10 ta")).toBeNull();
  });

  it("registrator: «Eng yuqori bekor ulushi» = bekor ÷ (sotilgan + bekor)", async () => {
    apiGet.mockResolvedValue({ data: { statusCode: 200, data: REGIONS } });

    renderWithProviders(
      <RegionOverviewCard startDate="2026-12-01" endDate="2026-12-24" periodText="bu oy" variant="registrator" />,
    );

    // Eng past sotuv ham, eng yuqori bekor ulushi ham Samarqand: 3 ÷ 6 = 50%. Eski hisob — 30% · 3 / 10 ta.
    expect(await screen.findAllByText("50% · 3 / 6 ta")).toHaveLength(2);
    expect(screen.queryByText("30% · 3 / 10 ta")).toBeNull();
  });
});
