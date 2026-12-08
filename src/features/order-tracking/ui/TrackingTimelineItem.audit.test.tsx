import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../test/test-utils";
import { TrackingTimelineItem } from "./TrackingTimelineItem";
import type { TrackingEvent } from "../../../entities/order";
import { auditChangeViews, auditClientView, formatAuditValue } from "../model/trackingAudit";

/**
 * Ega 2026-12-07 (BeePost kabi): buyurtma tarixida kim, qachon, eski → yangi qiymat (narx) va admin uchun
 * IP/qurilma. Prod #7175: 820 000 lik sotuv qaytarildi, so'ng 420 000 ga qisman sotildi — narx o'zgarishi oddiy hol.
 */
const ua =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

const base = {
  id: "t1",
  order_id: "7175",
  changed_by: "2907",
  changed_by_role: "manager",
  actor: { name: "Ilhomjon", role: "manager" },
  created_at: "2026-12-03T14:52:38.000Z",
};

const render = (event: Partial<TrackingEvent>) =>
  renderWithProviders(
    <ol>
      <TrackingTimelineItem event={{ ...base, ...event } as TrackingEvent} isLast />
    </ol>,
  );

const t = (key: string, options?: Record<string, unknown>) =>
  key === "tracking.audit.items" ? `${String(options?.count)} ta` : key;

describe("TrackingTimelineItem — audit (ega 2026-12-07, #7175)", () => {
  it("⭐ qisman sotuv: «Umumiy summa: 820 000 so'm → 420 000 so'm», IP va qurilma (admin)", () => {
    render({
      action: "partly_sold",
      from_status: "waiting",
      to_status: "sold",
      old_value: { status: "waiting" },
      new_value: { status: "sold" },
      audit: {
        actions: ["order.partly_sell"],
        changes: [{ field: "total_price", old: 820000, new: 420000 }],
        client: { ip: "2a05:45c2:2148:8b01:dd7d:3a55:dcd:9ee1", user_agent: ua },
      },
    });
    const changes = screen.getByRole("definition").closest("[data-tracking-audit-changes]") as HTMLElement;
    expect(changes).toBeInTheDocument();
    const row = within(changes).getByText("Umumiy summa:").parentElement as HTMLElement;
    expect(row.querySelector("del")).toHaveTextContent("820 000 so'm");
    expect(row).toHaveTextContent("420 000 so'm");

    const client = document.querySelector("[data-tracking-audit-client]") as HTMLElement;
    expect(client).toHaveTextContent("Windows · Chrome · IP 2a05:45c2:2148:8b01:dd7d:3a55:dcd:9ee1");
    expect(client).toHaveAttribute("title", ua);
  });

  it("⭐ qisman sotuv jumlasi — «… buyurtmani qisman sotdi» (oddiy sotuv emas)", () => {
    render({
      action: "partly_sold",
      from_status: "waiting",
      to_status: "sold",
      old_value: { status: "waiting" },
      new_value: { status: "sold" },
      audit: { changes: [{ field: "total_price", old: 1000000, new: 900000 }] },
    });
    expect(screen.getByTestId("tracking-event")).toHaveTextContent("Menejer Ilhomjon buyurtmani qisman sotdi");
  });

  it("⭐ staging #469: tracking «tizim» deydi, jurnalda Super Admin (IP bilan) — ism va rol jurnaldan", () => {
    render({
      action: "paid",
      from_status: "sold",
      to_status: "paid",
      old_value: { status: "sold" },
      new_value: { status: "paid" },
      changed_by: "system",
      changed_by_role: "system",
      actor: { name: "System", role: "system" },
      note: "Buyurtma to'landi",
      audit: {
        user_name: "Super Admin",
        user_role: "superadmin",
        changes: [{ field: "paid_amount", old: null, new: 840000 }],
        client: { ip: "62.164.155.223", device_name: "Kompyuter · Linux · Chrome" },
      },
    });
    const item = screen.getByTestId("tracking-event");
    expect(item).toHaveTextContent("Superadmin Super Admin");
    expect(item).not.toHaveTextContent("Tizim");
  });

  it("tizim hodisasi, jurnalda ham ism yo'q — «Tizim» (avvalgidek)", () => {
    render({
      action: "order.extra_cost_auto_approved",
      event_type: "audit",
      changed_by: "system",
      changed_by_role: "system",
      actor: null,
      audit: { user_name: null, changes: [] },
    });
    expect(screen.getByTestId("tracking-event")).toHaveTextContent("Tizim");
  });

  it("sotuv: eski qiymat yo'q — ustidan chizilmaydi, faqat yangi summa", () => {
    render({
      action: "sold",
      old_value: { status: "waiting" },
      new_value: { status: "sold" },
      audit: { changes: [{ field: "to_be_paid", old: null, new: 765000 }] },
    });
    const changes = document.querySelector("[data-tracking-audit-changes]") as HTMLElement;
    expect(changes).toHaveTextContent("To'lanishi kerak:765 000 so'm");
    expect(changes.querySelector("del")).toBeNull();
  });

  it("xodim (client yo'q) — IP/qurilma qatori chiqmaydi; audit yo'q yozuv — avvalgidek", () => {
    render({
      action: "sold",
      old_value: { status: "waiting" },
      new_value: { status: "sold" },
      audit: { changes: [], client: null },
    });
    expect(document.querySelector("[data-tracking-audit-client]")).toBeNull();
    expect(document.querySelector("[data-tracking-audit-changes]")).toBeNull();
  });

  it("⭐ faqat-jurnal amali (manzil tahriri): «… buyurtmani tahrirladi», «Tahrirlandi» belgisi, eski → yangi", () => {
    render({
      id: "audit:4",
      event_type: "audit",
      action: "updated",
      changed_by: "32",
      changed_by_role: "registrator",
      actor: { name: "Nozim", role: "registrator" },
      old_value: { address: "eski" },
      new_value: { address: "jahon bozori" },
      description: "Buyurtma tahrirlandi",
      note: null,
      audit: { changes: [{ field: "address", old: "eski", new: "jahon bozori" }] },
    });
    const item = screen.getByTestId("tracking-event");
    expect(item).toHaveTextContent("Nozim buyurtmani tahrirladi");
    expect(item).toHaveTextContent("Tahrirlandi");
    // Backend o'zbekcha matni izoh bo'lib, old/new esa «bog'liq ma'lumotlar» qatorida takrorlanmaydi.
    expect(item).not.toHaveTextContent("Izoh:");
    expect(item).not.toHaveTextContent("Address");
    const changes = item.querySelector("[data-tracking-audit-changes]") as HTMLElement;
    expect(changes.querySelector("del")).toHaveTextContent("eski");
    expect(changes).toHaveTextContent("jahon bozori");
  });

  it("faqat-jurnal amali noma'lum fe'l bilan — backend matni izohda", () => {
    render({
      id: "audit:9",
      event_type: "audit",
      action: "order.something_new",
      description: "Yangi turdagi amal",
      audit: { changes: [] },
    });
    expect(screen.getByTestId("tracking-event")).toHaveTextContent("Yangi turdagi amal");
  });
});

describe("trackingAudit — qiymat formatlash", () => {
  it("pul, id, mantiqiy, ro'yxat va bo'sh qiymatlar", () => {
    const opts = { t, language: "uz" };
    expect(formatAuditValue("total_price", "820000.00", opts)).toBe("820 000 so'm");
    expect(formatAuditValue("district_id", 14, opts)).toBe("#14");
    expect(formatAuditValue("is_active", true, opts)).toBe("common:yes");
    expect(formatAuditValue("items", [{}, {}], opts)).toBe("2 ta");
    expect(formatAuditValue("comment", "  ", opts)).toBeNull();
    expect(formatAuditValue("status", "sold", { ...opts, statusLabel: () => "Sotildi" })).toBe("Sotildi");
  });

  it("o'zgarmagan va ikkala tomoni bo'sh qatorlar tashlanadi; noma'lum maydon nomi o'qiladigan", () => {
    const views = auditChangeViews(
      [
        { field: "total_price", old: "420000", new: 420000 },
        { field: "comment", old: null, new: "" },
        { field: "pickup_slot", old: "a", new: "b" },
      ],
      { t: (key, o) => String(o?.defaultValue ?? key) },
    );
    expect(views).toEqual([{ field: "pickup_slot", label: "Pickup slot", oldText: "a", newText: "b" }]);
  });

  it("qurilma: device_name ustun, bo'lmasa user_agent'dan; ikkalasi ham bo'lmasa — null", () => {
    expect(auditClientView({ client: { device_name: "Kompyuter", ip: "1.2.3.4" } })).toEqual({
      device: "Kompyuter",
      ip: "1.2.3.4",
      title: undefined,
    });
    expect(auditClientView({ client: { user_agent: ua } })?.device).toBe("Windows · Chrome");
    expect(auditClientView({ client: { ip: "", user_agent: "" } })).toBeNull();
    expect(auditClientView(null)).toBeNull();
  });
});
