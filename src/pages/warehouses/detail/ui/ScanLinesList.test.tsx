import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/test-utils";
import type { ScanIssueLine } from "../model/scanLines";
import { ScanLinesList } from "./ScanLinesList";

const issue = (extra: Partial<ScanIssueLine>): ScanIssueLine => ({
  kind: "unlinked",
  key: "code:4789912160014",
  code: "4789912160014",
  candidates: [],
  scans: 1,
  retryInSec: null,
  ...extra,
});

const renderList = (line: ScanIssueLine, marketName: string | null) =>
  renderWithProviders(
    <ScanLinesList
      lines={[line]}
      variant="stockIn"
      marketName={marketName}
      onQty={vi.fn()}
      onRemove={vi.fn()}
      onLink={vi.fn()}
      onPickCandidate={vi.fn()}
      onRetry={vi.fn()}
    />,
  );

describe("Skan muammo qatorlari — ombor e2e", () => {
  it("B04: market tanlanmagan — «hech qaysi mahsulotga bog'lanmagan»", () => {
    renderList(issue({}), null);
    expect(screen.getByText("— hech qaysi mahsulotga bog'lanmagan")).toBeInTheDocument();
  });

  it("B04: market tanlangan — «bu marketda hech qaysi mahsulotga bog'lanmagan» (kod boshqa marketda bo'lishi mumkin)", () => {
    renderList(issue({}), "TEST Claude D market");
    expect(screen.getByText("— bu marketda hech qaysi mahsulotga bog'lanmagan")).toBeInTheDocument();
    expect(screen.getByText(/TEST Claude D market mahsulotini tanlang/)).toBeInTheDocument();
  });

  it("№8: `invalid` — backend matni, «Qayta urinish» yo'q", () => {
    renderList(issue({ kind: "invalid", message: "Elchi mahsulot kodi noto'g'ri: X" }), null);
    expect(screen.getByText("— kod noto'g'ri")).toBeInTheDocument();
    expect(screen.getByText("Elchi mahsulot kodi noto'g'ri: X")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Qayta urinish" })).not.toBeInTheDocument();
  });
});
