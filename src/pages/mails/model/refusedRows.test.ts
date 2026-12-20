import type { TFunction } from "i18next";
import type { MailItem } from "../../../entities/mails";
import { getWaitingDays, toRefusedRow, waitingTone } from "./refusedRows";

const NOW = Date.parse("2026-12-20T10:00:00.000Z");
const t = ((key: string, values?: { value?: string; orders?: string }) =>
  [key, values?.value, values?.orders].filter(Boolean).join(":")) as unknown as TFunction;
const mail = (over: Partial<MailItem> = {}) =>
  ({
    id: "7",
    createdAt: "2026-12-15T09:00:00.000Z",
    region_id: "1",
    region: { id: "1", name: "Navoiy", sato_code: "" },
    order_quantity: 3,
    post_total_price: 1000,
    status: "canceled",
    ...over,
  }) as MailItem;
const row = (audience: "courier" | "incoming" | "outgoing" | "branches", over: Partial<MailItem> = {}) =>
  toRefusedRow(mail(over), { audience, t, language: "uz", now: NOW });
const labels = (marks: ReturnType<typeof row>["marks"]) => (marks ?? []).map((mark) => mark.label);

describe("refusedRows", () => {
  it("kutish kuni — to'liq sutka; bugungi va noto'g'ri sana — yo'q; ton kunga qarab", () => {
    expect(getWaitingDays("2026-12-20T00:00:00.000Z", NOW)).toBeNull();
    expect(getWaitingDays("xato", NOW)).toBeNull();
    expect(getWaitingDays("2026-12-19T09:59:00.000Z", NOW)).toBe(1);
    expect([1, 2, 3, 4, 30].map(waitingTone)).toEqual(["neutral", "warning", "warning", "danger", "danger"]);
  });

  it("admin «Filiallarda kutmoqda»: qaysi filialda kutayotgani va kim jo'natgani, «Qabul kutilmoqda»", () => {
    const waiting = row("branches", {
      sender: { id: "1", name: "Aziz", role: "registrator", branch: { id: "1", name: "Bosh ofis" } },
      destination_branch: { id: "16", name: "Navoiy filiali" },
      returned_from_post_id: "5",
    } as Partial<MailItem>);
    expect(waiting.sender).toEqual({ branch: "Navoiy filiali", name: "Aziz" });
    expect(waiting.status).toEqual({ tone: "warning", label: "mailsShell:refused.status.hqWaiting" });
    expect(labels(waiting.marks)).toEqual(["mailsShell:refused.marks.returnedByHq", "mailsShell:refused.marks.waiting:5"]);
  });

  it("holat va qaytganlik izohi ko'ruvchiga mos", () => {
    const returned = { returned_from_post_id: "5" };
    const courier = row("courier", { ...returned, destination_branch: { id: "16", name: "Navoiy filiali" } });
    expect(labels(courier.marks)).toEqual(["mailsShell:refused.marks.returnedToYou", "mailsShell:refused.marks.waiting:5"]);
    expect(courier.destination).toBe("Navoiy filiali");
    expect(labels(row("incoming", { ...returned, sender: { role: "courier" } }).marks)[0]).toBe(
      "mailsShell:refused.marks.returnedToCourier",
    );
    expect(labels(row("incoming", { ...returned, sender: { role: "manager" } }).marks)[0]).toBe(
      "mailsShell:refused.marks.returnedByHq",
    );
    expect(row("outgoing").status).toEqual({ tone: "warning", label: "mailsShell:refused.status.hqWaiting" });
  });

  it("Bosh ofis kuryeri (`toHq`): qabulni filial emas, Bosh ofis qiladi", () => {
    const hqRow = (over: Partial<MailItem>) =>
      toRefusedRow(mail(over), { audience: "courier", toHq: true, t, language: "uz", now: NOW });
    expect(hqRow({ status: "canceled_received" }).status?.label).toBe("mailsShell:refused.status.hqReceived");
    expect(labels(hqRow({ returned_from_post_id: "5" }).marks)[0]).toBe("mailsShell:refused.marks.returnedToYouHq");
  });

  it("qabul qilingani: yopiq, kutish va qaytganlik belgisisiz", () => {
    const received = row("courier", { status: "canceled_received", returned_from_post_id: "5" });
    expect(received).toMatchObject({ closed: true, marks: [], status: { tone: "success" } });
    expect(row("outgoing", { status: "canceled_received" }).status?.label).toBe("mailsShell:refused.status.hqReceived");
    expect(row("incoming").closed).toBe(false);
  });

  it("⭐ qabul qilinmaganlari — soni va raqamlari bilan; hech biri olinmagan bo'lsa «qabul qildi» deyilmaydi", () => {
    const unreceived_orders = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ order_id: String(100 + id), at: "2026-12-20T09:00:00Z" }));
    const partly = row("courier", { status: "canceled_received", unreceived_orders: unreceived_orders.slice(0, 2) });
    expect(labels(partly.marks)).toEqual(["mailsShell:refused.marks.unreceived:2:№EL-100101, №EL-100102"]);
    expect(partly.status?.label).toBe("mailsShell:refused.status.branchReceived");

    const none = row("outgoing", { status: "canceled_received", order_quantity: 0, unreceived_orders });
    expect(labels(none.marks)).toEqual(["mailsShell:refused.marks.unreceived:7:№EL-100101, №EL-100102, №EL-100103, №EL-100104, №EL-100105 +2"]);
    expect(none.status).toEqual({ tone: "warning", label: "mailsShell:refused.status.noneReceived" });

    // Hammasi «Filialga qaytarish» bilan qaytgan (boshqa pochtada) — «Bosh ofis qabul qildi · 0 ta» emas.
    for (const audience of ["outgoing", "courier"] as const) {
      expect(row(audience, { status: "canceled_received", order_quantity: 0 }).status).toEqual({
        tone: "warning",
        label: "mailsShell:refused.status.allReturned",
      });
    }

    // Bir qismi qaytgan, qolgani hali pochtada — ikkala belgi ham.
    expect(labels(row("outgoing", { unreceived_orders: unreceived_orders.slice(0, 1) }).marks)).toEqual([
      "mailsShell:refused.marks.unreceived:1:№EL-100101",
      "mailsShell:refused.marks.waiting:5",
    ]);
  });
});
