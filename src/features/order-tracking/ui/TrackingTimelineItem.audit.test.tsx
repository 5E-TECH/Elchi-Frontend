import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/test-utils";
import { TrackingTimelineItem } from "./TrackingTimelineItem";
import type { TrackingEvent } from "../../../entities/order";
import { auditChangeViews, auditClientView, auditRefView, formatAuditValue } from "../model/trackingAudit";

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
  it("⭐ (ega 2026-12-18, BE #975) qaytarish sababi holat yozuvida ham ko'rinadi (jurnal `audit.note`)", () => {
    render({
      action: "rollback",
      from_status: "sold",
      to_status: "waiting",
      old_value: { status: "sold" },
      new_value: { status: "waiting" },
      audit: { actions: ["order.rollback"], note: "Boshqa: Mijoz ertaga oladi" },
    });
    expect(screen.getByText(/Qaytarish sababi — Boshqa: Mijoz ertaga oladi/)).toBeInTheDocument();
  });

  it("boshqa amal jurnal izohi holat yozuviga qo'shilmaydi", () => {
    render({
      action: "sold",
      old_value: { status: "waiting" },
      new_value: { status: "sold" },
      audit: { actions: ["order.sell"], note: "ichki izoh" },
    });
    expect(screen.queryByText(/ichki izoh/)).toBeNull();
  });

  it("⭐ qisman sotuv: «Umumiy summa: 820 000 so'm → 420 000 so'm», IP va qurilma (admin) — «Batafsil» ostida", async () => {
    const user = userEvent.setup();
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

    // Ega 2026-12-16: qurilma va IP sukut bo'yicha yashirin — «Batafsil» bosilganda chiqadi.
    expect(document.querySelector("[data-tracking-audit-client]")).toBeNull();
    const more = screen.getByRole("button", { name: "Batafsil" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    const client = document.querySelector("[data-tracking-audit-client]") as HTMLElement;
    expect(client).toHaveTextContent("Windows · Chrome · IP 2a05:45c2:2148:8b01:dd7d:3a55:dcd:9ee1");
    expect(client).toHaveAttribute("title", ua);
    expect(screen.getByRole("button", { name: "Yopish" })).toHaveAttribute("aria-expanded", "true");
  });

  it("ega 2026-12-16: bajaruvchi telefoni ham «Batafsil» ostida; qo'shimcha ma'lumot yo'q — tugma yo'q", async () => {
    const user = userEvent.setup();
    const { unmount } = render({
      action: "sold",
      old_value: { status: "waiting" },
      new_value: { status: "sold" },
      actor: { name: "Ilhomjon", role: "manager", phone_number: "+998901112233" },
    } as Partial<TrackingEvent>);
    expect(screen.queryByRole("link", { name: /90 111 22 33/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Batafsil" }));
    expect(screen.getByRole("link", { name: /90 111 22 33/ })).toHaveAttribute("href", "tel:+998901112233");
    unmount();

    render({ action: "sold", old_value: { status: "waiting" }, new_value: { status: "sold" } });
    expect(screen.queryByRole("button", { name: "Batafsil" })).toBeNull();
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

  it("⭐ ombor e2e G bloki: «Warehouse: #1», «Warehouse kind: HQ» emas — «Ombor: Markaziy ombor», «Ombor turi: Markaziy ombor»", () => {
    const changes = [
      { field: "fulfillment_source", old: null, new: "WAREHOUSE" },
      { field: "warehouse_id", old: null, new: "1" },
      { field: "warehouse_kind", old: null, new: "HQ" },
    ];
    const created = { action: "created", old_value: null, new_value: { status: "new" }, audit: { changes } };
    const view = renderWithProviders(
      <ol>
        <TrackingTimelineItem
          event={{ ...base, ...created } as TrackingEvent}
          isLast
          context={{ warehouseNamesById: { "1": "Markaziy ombor" } }}
        />
      </ol>,
    );
    let list = document.querySelector("[data-tracking-audit-changes]") as HTMLElement;
    expect(list).toHaveTextContent("Manba:Ombordan");
    expect(list).toHaveTextContent("Ombor:Markaziy ombor");
    expect(list).toHaveTextContent("Ombor turi:Markaziy ombor");
    expect(list).not.toHaveTextContent(/Warehouse|#1|HQ/);
    view.unmount();

    // Ombor nomi noma'lum (kontekstsiz) — yorliq baribir o'zbekcha, qiymat «#1»; viloyat ombori.
    render({ ...created, audit: { changes: [changes[1], { field: "warehouse_kind", old: null, new: "REGIONAL" }] } });
    list = document.querySelector("[data-tracking-audit-changes]") as HTMLElement;
    expect(list).toHaveTextContent("Ombor:#1");
    expect(list).toHaveTextContent("Ombor turi:Viloyat ombori");
    expect(list).not.toHaveTextContent("Warehouse");
  });

  it("xodim (client yo'q) — IP/qurilma qatori chiqmaydi; audit yo'q yozuv — avvalgidek", () => {
    render({
      action: "sold",
      old_value: { status: "waiting" },
      new_value: { status: "sold" },
      audit: { changes: [], client: null },
    });
    expect(document.querySelector("[data-tracking-audit-client]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Batafsil" })).toBeNull();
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

describe("TrackingTimelineItem — ochiladigan id'lar (ega 2026-12-08)", () => {
  const refsEvent: Partial<TrackingEvent> = {
    id: "audit:1",
    event_type: "audit",
    action: "updated",
    audit: {
      actions: ["updated"],
      changes: [
        {
          field: "market_id",
          old: "55",
          new: "56",
          old_ref: { kind: "market", id: "55", name: "Mars Market", phone_number: "+998901112233" },
          new_ref: {
            kind: "market",
            id: "56",
            name: "Venera Shop",
            phone_number: "+998935554433",
            address: "Chilonzor 1",
            district_name: "Chilonzor",
            region_name: "Toshkent sh.",
            status: "active",
          },
        },
        {
          field: "post_id",
          old: null,
          new: "512",
          new_ref: {
            kind: "post",
            id: "512",
            status: "sent",
            order_quantity: 12,
            post_total_price: 1500000,
            courier_name: "Kuryer Vali",
            courier_phone: "+998900000044",
            region_name: "Samarqand",
          },
        },
        { field: "region_id", old: null, new: "1", new_ref: { kind: "region", id: "1", name: "Toshkent sh." } },
        { field: "customer_id", old: null, new: "8" },
      ],
    },
  };

  it("⭐ «#56» o'rniga nom, ustiga olib borilganda maslahat, bosilganda — market kartasi (telefon, manzil, hudud)", async () => {
    const user = userEvent.setup();
    render(refsEvent);
    const row = document.querySelector('[data-tracking-audit-field="market_id"]') as HTMLElement;
    expect(row).toHaveTextContent("Market:");
    expect(row).not.toHaveTextContent("#56");
    const toggle = within(row).getByRole("button", { name: /Venera Shop/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle.getAttribute("title")).toContain("Market: Venera Shop");
    expect(toggle.getAttribute("title")).toContain("Manzil: Chilonzor 1");
    // Eski market — ustidan chizilgan, u ham ochiladi.
    expect(row.querySelector("del")).toHaveTextContent("Mars Market");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const card = row.querySelector('[data-tracking-audit-ref="market"]') as HTMLElement;
    expect(card).toHaveAttribute("id", toggle.getAttribute("aria-controls"));
    expect(card).toHaveTextContent("Venera Shop");
    expect(card).toHaveTextContent("Chilonzor 1");
    expect(card).toHaveTextContent("Chilonzor, Toshkent sh.");
    expect(card).toHaveTextContent("Faol");
    expect(within(card).getByRole("link")).toHaveAttribute("href", "tel:+998935554433");

    // Eski qiymatni bossa — o'sha karta (bir vaqtda bittasi); yana bossa — yopiladi.
    const oldToggle = within(row).getByRole("button", { name: /Mars Market/ });
    await user.click(oldToggle);
    expect(row.querySelector('[data-tracking-audit-ref="market"]')).toHaveTextContent("+998 90 111 22 33");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(oldToggle);
    expect(row.querySelector("[data-tracking-audit-ref]")).toBeNull();
  });

  it("⭐ pochta: «Pochta #512» → holat, soni, summa, kuryer va uning telefoni", async () => {
    const user = userEvent.setup();
    render(refsEvent);
    const row = document.querySelector('[data-tracking-audit-field="post_id"]') as HTMLElement;
    await user.click(within(row).getByRole("button", { name: /Pochta #512/ }));
    const card = row.querySelector('[data-tracking-audit-ref="post"]') as HTMLElement;
    expect(card).toHaveTextContent("Yuborilgan");
    expect(card).toHaveTextContent("12 ta");
    expect(card).toHaveTextContent("1 500 000 so'm");
    expect(card).toHaveTextContent("Kuryer Vali");
    expect(within(card).getByRole("link")).toHaveAttribute("href", "tel:+998900000044");
  });

  it("qo'shimcha qatorsiz karta (viloyat) — oddiy nom; kartasiz id (topilmagan mijoz) — avvalgidek «#8»", () => {
    render(refsEvent);
    const region = document.querySelector('[data-tracking-audit-field="region_id"]') as HTMLElement;
    expect(region).toHaveTextContent("Toshkent sh.");
    expect(within(region).queryByRole("button")).toBeNull();
    const customer = document.querySelector('[data-tracking-audit-field="customer_id"]') as HTMLElement;
    expect(customer).toHaveTextContent("Mijoz:");
    expect(customer).toHaveTextContent("#8");
  });

  it("kuryer/menejerga kelgan market kartasi telefonsiz — telefon qatori ham chiqmaydi", () => {
    const view = auditRefView({ kind: "market", id: "56", name: "Venera Shop", region_name: "Samarqand" }, { t });
    expect(view?.title).toBe("Venera Shop");
    expect(view?.rows.map((r) => r.key)).toEqual(["location"]);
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
    expect(views).toEqual([
      { field: "pickup_slot", label: "Pickup slot", oldText: "a", newText: "b", oldRef: null, newRef: null },
    ]);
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
