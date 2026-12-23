import { describe, expect, it } from "vitest";
import {
  ORDER_OVERDUE_DEFAULT_HOURS,
  canViewOrderOverdue,
  orderOverdueHold,
  parseOrderOverdueHolder,
  parseOrderOverdueHours,
} from "./orderOverdue";

/** Ega 2026-12-23 — «Limitdan oshganlar»: URL qiymatlari, rollar va qatordagi «turgan vaqti» (backend bilan bir xil). */
describe("orderOverdue", () => {
  it("limit — kuryer muddati 48 soat; soat faqat 24 · 48 · 72", () => {
    expect(ORDER_OVERDUE_DEFAULT_HOURS).toBe(48);
    expect(parseOrderOverdueHours("24")).toBe(24);
    expect(parseOrderOverdueHours(" 72 ")).toBe(72);
    expect(parseOrderOverdueHours(48)).toBe(48);
    for (const bad of ["", "36", "48h", "-48", "1e2", null, undefined, ["48"]]) {
      expect(parseOrderOverdueHours(bad)).toBeNull();
    }
  });

  it("joy: COURIER · BRANCH · HQ (registr farqisiz); boshqasi — hammasi", () => {
    expect(parseOrderOverdueHolder("branch")).toBe("BRANCH");
    expect(parseOrderOverdueHolder(" HQ ")).toBe("HQ");
    expect(parseOrderOverdueHolder("COURIER")).toBe("COURIER");
    for (const bad of ["", "MARKET", "COURIER,BRANCH", null, 1]) expect(parseOrderOverdueHolder(bad)).toBe("");
  });

  it("rollar: superadmin, admin, menejer, market — ha; registrator, operator, market operatori, kuryer — yo'q", () => {
    for (const role of ["superadmin", "admin", "manager", "market", "Admin"]) expect(canViewOrderOverdue(role)).toBe(true);
    for (const role of ["registrator", "operator", "market_operator", "courier", "logist", "", null, undefined]) {
      expect(canViewOrderOverdue(role)).toBe(false);
    }
  });

  it("turgan vaqti: `last_handover_at` dan, bo'sh bo'lsa yaratilgan paytdan; to'liq soat", () => {
    const now = Date.parse("2026-12-23T12:00:00.000Z");
    expect(
      orderOverdueHold({ holder_type: "BRANCH", last_handover_at: "2026-12-21T09:30:00.000Z", createdAt: "2026-12-01T00:00:00.000Z" }, now),
    ).toEqual({ holder: "BRANCH", hours: 50 });
    expect(orderOverdueHold({ holder_type: "HQ", last_handover_at: null, createdAt: "2026-12-22T12:00:00.000Z" }, now)).toEqual({
      holder: "HQ",
      hours: 24,
    });
    expect(orderOverdueHold({ holder_type: "MARKET", last_handover_at: undefined, createdAt: "" }, now)).toEqual({
      holder: null,
      hours: null,
    });
    // Soat kelajakda bo'lsa (soat farqi) — 0, manfiy emas.
    expect(orderOverdueHold({ holder_type: "COURIER", last_handover_at: "2026-12-23T13:00:00.000Z", createdAt: "" }, now).hours).toBe(0);
  });
});
