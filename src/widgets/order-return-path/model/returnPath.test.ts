import { describe, expect, it } from "vitest";
import type { TrackingEvent } from "../../../entities/order";
import { buildReturnPath } from "./returnPath";

/**
 * «QAYTARISH YO'LI» — backend `GET orders/:id/tracking` shaklidagi hodisalardan (holat + custody; backend
 * `getTrackingByOrderId`), maket `manager-orders-detail-cancelled`: filial → HQ zanjiri 6 qadam.
 */

let seq = 0;
const ev = (at: string, fields: Partial<TrackingEvent> & Record<string, unknown>): TrackingEvent =>
  ({
    id: `e${++seq}`,
    order_id: "10305",
    action: "status_change",
    old_value: null,
    new_value: null,
    changed_by: "1",
    changed_by_role: "system",
    created_at: at,
    ...fields,
  }) as TrackingEvent;

const status = (from: string, to: string) => ({
  from_status: from,
  to_status: to,
  old_value: { status: from },
  new_value: { status: to },
});

const custody = (at: string, from: Record<string, unknown>, to: Record<string, unknown>) =>
  ev(at, { event_type: "custody", action: "custody_changed", old_value: from, new_value: to });

const courier = { name: "Jasur Tursunov", role: "courier" };
const manager = { name: "Ravshan Ortiqov", role: "manager" };
const registrator = { name: "Bobur Xolmatov", role: "registrator" };

/** Kuryer bekor qildi → Urgut filialiga → filial qabul qildi → HQ'ga → HQ qabul qildi. */
const BRANCH_TO_HQ: TrackingEvent[] = [
  ev("2026-10-05T14:20:00+05:00", {
    ...status("waiting", "cancelled"),
    actor: courier,
    changed_by_role: "courier",
  }),
  ev("2026-10-05T18:05:00+05:00", {
    ...status("cancelled", "cancelled (sent)"),
    actor: courier,
    changed_by_role: "courier",
    note: "Canceled post created",
  }),
  custody(
    "2026-10-05T18:05:01+05:00",
    { holder_type: "COURIER", holder_courier: "Jasur Tursunov, role: courier, ID: 5" },
    { holder_type: "BRANCH", holder_branch: "Urgut filiali (UR, ID: 12)" },
  ),
  ev("2026-10-05T19:30:00+05:00", {
    ...status("cancelled (sent)", "cancelled"),
    action: "cancelled_post_received",
    actor: manager,
    metadata: {
      canceled_post_id: "2107",
      destination_branch: "Urgut filiali (UR, ID: 12)",
      received_by_hq: false,
    },
  }),
  ev("2026-10-05T20:10:00+05:00", {
    ...status("cancelled", "cancelled (sent)"),
    actor: manager,
    note: "Branch canceled post sent to HQ",
  }),
  custody(
    "2026-10-05T20:10:00+05:00",
    { holder_type: "BRANCH", holder_branch: "Urgut filiali (UR, ID: 12)" },
    { holder_type: "HQ", holder_branch: null },
  ),
  ev("2026-10-05T23:40:00+05:00", {
    ...status("cancelled (sent)", "cancelled"),
    action: "cancelled_post_received",
    actor: registrator,
    note: "Canceled order received by HQ and held for market handover",
    metadata: { canceled_post_id: "2115", destination_branch: null, received_by_hq: true },
  }),
];

const HQ_ORDER = {
  id: "10305",
  status: "cancelled",
  holder_type: "HQ",
  post_id: "78",
  branch: { id: "1", name: "Toshkent HQ" },
  market: { name: "Nur Elektronika" },
  district: { name: "Urgut tumani" },
  return_reason: "CUSTOMER_REFUSED",
  last_handover_at: "2026-10-05T20:10:00+05:00",
};

describe("buildReturnPath", () => {
  it("filial → HQ zanjiri: 5 qadam + «Marketga topshirish» kutilmoqda (maket manager-orders-detail-cancelled)", () => {
    const path = buildReturnPath([...BRANCH_TO_HQ].reverse(), HQ_ORDER, {
      hqName: "Toshkent HQ",
      now: Date.parse("2026-10-08T21:00:00+05:00"),
    });
    expect(path).not.toBeNull();
    expect(path!.stage).toBe("hq");
    expect(path!.closed).toBe(false);
    expect(path!.market).toBe("Nur Elektronika");
    expect(path!.steps.map((step) => step.kind)).toEqual([
      "cancelled",
      "sent",
      "received",
      "sent",
      "received",
    ]);

    const [cancelled, sentToBranch, receivedAtBranch, sentToHq, receivedAtHq] = path!.steps;
    expect(cancelled).toMatchObject({
      actor: "Jasur Tursunov",
      role: "courier",
      place: "Urgut tumani",
      reason: "CUSTOMER_REFUSED",
    });
    // Kuryer jo'natishida «qayerdan» yozilmaydi — «Kuryer Jasur Tursunov → Urgut filiali».
    expect(sentToBranch).toMatchObject({
      actor: "Jasur Tursunov",
      place: null,
      to: "Urgut filiali",
      postId: "2107",
    });
    expect(receivedAtBranch).toMatchObject({
      place: "Urgut filiali",
      actor: "Ravshan Ortiqov",
      role: "manager",
    });
    expect(sentToHq).toMatchObject({
      place: "Urgut filiali",
      to: "Toshkent HQ",
      postId: "2115",
      role: "manager",
    });
    expect(receivedAtHq).toMatchObject({
      place: "Toshkent HQ",
      actor: "Bobur Xolmatov",
      role: "registrator",
    });
    expect(path!.pending).toEqual({
      kind: "handover",
      place: "Toshkent HQ",
      days: 3,
      atBranch: false,
    });
    expect(path!.currentPlace).toBe("Toshkent HQ");
  });

  it("topshirilgan: «Marketga topshirildi» — joy (oxirgi qabul), market, usul; kutilayotgan qadam yo'q", () => {
    const events = [
      ...BRANCH_TO_HQ,
      ev("2026-10-19T11:20:00+05:00", {
        ...status("cancelled", "returned_to_market"),
        action: "cancelled_market_handover_manual",
        actor: registrator,
        note: "Bekor qilingan order market 7ga QR buzilgani sabab qo'lda tasdiqlanib topshirildi: QR yirtilgan",
        metadata: { manual_override: true, manual_reason: "QR yirtilgan", market_id: "7" },
      }),
    ];
    const path = buildReturnPath(
      events,
      { ...HQ_ORDER, status: "returned_to_market", holder_type: "MARKET" },
      { hqName: null },
    );
    expect(path!.stage).toBe("market");
    expect(path!.closed).toBe(true);
    expect(path!.pending).toBeNull();
    const handed = path!.steps.at(-1)!;
    expect(handed).toMatchObject({
      kind: "handed",
      // `hqName` berilmagan — HQ'dan topshirilgan buyurtmaning `branch` i (HQ filiali) nomi.
      place: "Toshkent HQ",
      market: "Nur Elektronika",
      handover: { method: "manual", reason: "QR yirtilgan" },
    });
  });

  it("zanjir oxirgi bekor qilishdan boshlanadi (qayta tiklanib, yana bekor qilingan)", () => {
    const events = [
      ev("2026-10-01T10:00:00+05:00", { ...status("waiting", "cancelled"), actor: courier }),
      ev("2026-10-01T11:00:00+05:00", { ...status("cancelled", "waiting"), actor: courier }),
      ev("2026-10-02T10:00:00+05:00", { ...status("waiting", "cancelled"), actor: courier }),
    ];
    const path = buildReturnPath(events, { id: "1", status: "cancelled", holder_type: "COURIER" });
    expect(path!.steps).toHaveLength(1);
    expect(path!.steps[0].at).toBe("2026-10-02T10:00:00+05:00");
    expect(path!.pending?.kind).toBe("send");
  });

  it("yo'lda: «Qabul qilish» kutilmoqda — maqsad `branch` dan, pochta № buyurtmadan", () => {
    const events = BRANCH_TO_HQ.slice(0, 3);
    const path = buildReturnPath(events, {
      id: "1",
      status: "cancelled (sent)",
      holder_type: "BRANCH",
      canceled_post_id: "2107",
      branch: { id: "12", name: "Urgut filiali" },
    });
    expect(path!.stage).toBe("in_transit");
    expect(path!.steps[1]).toMatchObject({ kind: "sent", postId: "2107" });
    expect(path!.pending).toMatchObject({ kind: "receive", place: "Urgut filiali" });
  });

  it("tarix bo'sh bo'lsa ham bosqich va kutilayotgan qadam buyurtmadan", () => {
    const path = buildReturnPath([], {
      id: "1",
      status: "cancelled",
      holder_type: "BRANCH",
      post_id: "78",
      branch: { name: "Samarqand filiali" },
    });
    expect(path!.steps).toEqual([]);
    expect(path!.pending).toMatchObject({
      kind: "handover",
      place: "Samarqand filiali",
      atBranch: true,
    });
  });

  it("ombor e2e G bloki: ombor buyurtmasida `warehouse` (Markaziy ombor — `hq: true`), oddiy buyurtmada `null`", () => {
    const base = { id: "648", status: "cancelled", holder_type: "BRANCH", post_id: "216", branch: { name: "Samarqand filiali" } };
    expect(
      buildReturnPath([], {
        ...base,
        fulfillment_source: "WAREHOUSE",
        warehouse: { id: "1", name: "Markaziy ombor", branch_id: "9", kind: "HQ" },
      })!.warehouse,
    ).toEqual({ name: "Markaziy ombor", hq: true });
    expect(
      buildReturnPath([], {
        ...base,
        fulfillment_source: "WAREHOUSE",
        warehouse: { id: "3", name: "Samarqand filiali ombori", branch_id: "11", kind: "REGIONAL" },
      })!.warehouse,
    ).toEqual({ name: "Samarqand filiali ombori", hq: false });
    expect(buildReturnPath([], base)!.warehouse).toBeNull();
  });

  it("bekor bo'lmagan buyurtma — `null`", () => {
    expect(buildReturnPath(BRANCH_TO_HQ, { id: "1", status: "sold" })).toBeNull();
  });
});

describe("buildReturnPath — HQ nomi buyurtmadan", () => {
  it("HQ'dan topshirilgan: `branch` — HQ filiali, joy «Toshkent HQ» (qabul ham, topshirish ham)", () => {
    const events = [
      ...BRANCH_TO_HQ,
      ev("2026-10-19T11:20:00+05:00", { ...status("cancelled", "returned_to_market"), actor: registrator }),
    ];
    const path = buildReturnPath(events, { ...HQ_ORDER, status: "returned_to_market", holder_type: "MARKET" });
    const places = path!.steps.filter((step) => step.kind !== "cancelled").map((step) => step.to ?? step.place);
    expect(places).toEqual(["Urgut filiali", "Urgut filiali", "Toshkent HQ", "Toshkent HQ", "Toshkent HQ"]);
    expect(path!.steps.at(-1)).toMatchObject({ kind: "handed", place: "Toshkent HQ", handover: { method: "qr" } });
  });

  it("filialdan topshirilgan: HQ nomi taxmin qilinmaydi", () => {
    const events = [
      ...BRANCH_TO_HQ.slice(0, 4),
      ev("2026-10-06T11:20:00+05:00", { ...status("cancelled", "returned_to_market"), actor: manager }),
    ];
    const path = buildReturnPath(events, {
      ...HQ_ORDER,
      status: "returned_to_market",
      holder_type: "MARKET",
      branch: { id: "12", name: "Urgut filiali" },
    });
    expect(path!.steps.at(-1)).toMatchObject({ kind: "handed", place: "Urgut filiali" });
  });
});

describe("buildReturnPath — review tuzatishlari", () => {
  it("aniqlangan HQ nomi `hqName` da (tarix jumlalari ham shuni aytadi); noma'lum bo'lsa — `null`", () => {
    const handed = [
      ...BRANCH_TO_HQ,
      ev("2026-10-19T11:20:00+05:00", { ...status("cancelled", "returned_to_market"), actor: registrator }),
    ];
    expect(
      buildReturnPath(handed, { ...HQ_ORDER, status: "returned_to_market", holder_type: "MARKET" })!.hqName,
    ).toBe("Toshkent HQ");
    expect(buildReturnPath([], { ...HQ_ORDER, branch: null })!.hqName).toBeNull();
  });

  it("HQ nomi noma'lum — «HQ» emas, berilgan tarjima («Bosh ofis»), `hqName` esa `null` (ega 2026-12-11)", () => {
    const path = buildReturnPath([...BRANCH_TO_HQ].reverse(), HQ_ORDER, {
      hqFallback: "Bosh ofis",
      now: Date.parse("2026-10-08T21:00:00+05:00"),
    })!;
    const receivedAtHq = path.steps.at(-1)!;
    expect(receivedAtHq).toMatchObject({ kind: "received", place: "Bosh ofis" });
    const shown = path.steps.flatMap((step) => [step.place, step.to]).concat(path.pending?.place ?? null);
    expect(shown).not.toContain("HQ");
    expect(path.hqName).toBeNull();
  });

  it("bekor qilinib, tiklangan va keyin `/returns` oqimida topshirilgan — eski bekor zanjiri olinmaydi", () => {
    const events = [
      ...BRANCH_TO_HQ.slice(0, 1),
      ev("2026-10-05T15:00:00+05:00", { ...status("cancelled", "waiting"), actor: manager }),
      ev("2026-10-07T10:00:00+05:00", { ...status("waiting", "returned_to_market"), actor: manager }),
    ];
    const path = buildReturnPath(events, { ...HQ_ORDER, status: "returned_to_market", holder_type: "MARKET" });
    expect(path!.steps.map((step) => step.kind)).toEqual(["handed"]);
  });

  it("tiklanib, yana bekor qilingan — zanjir oxirgi bekor qilishdan", () => {
    const events = [
      ...BRANCH_TO_HQ.slice(0, 1),
      ev("2026-10-05T15:00:00+05:00", { ...status("cancelled", "waiting"), actor: manager }),
      ev("2026-10-06T09:00:00+05:00", { ...status("waiting", "cancelled"), actor: courier }),
    ];
    const path = buildReturnPath(events, {
      ...HQ_ORDER,
      holder_type: "COURIER",
      holder_courier_id: "5",
    });
    expect(path!.steps.map((step) => [step.kind, step.at])).toEqual([["cancelled", "2026-10-06T09:00:00+05:00"]]);
  });

  it("jo'natishga ENG yaqin custody hodisasi olinadi (±60 s ichida bir nechta bo'lsa)", () => {
    const events = [
      BRANCH_TO_HQ[0],
      custody(
        "2026-10-05T18:04:10+05:00",
        { holder_type: "COURIER", holder_courier: "Jasur Tursunov, role: courier, ID: 5" },
        { holder_type: "BRANCH", holder_branch: "Samarqand filiali (SM, ID: 3)" },
      ),
      ev("2026-10-05T18:05:00+05:00", {
        ...status("cancelled", "cancelled (sent)"),
        actor: courier,
        changed_by_role: "courier",
      }),
      custody(
        "2026-10-05T18:05:01+05:00",
        { holder_type: "COURIER", holder_courier: "Jasur Tursunov, role: courier, ID: 5" },
        { holder_type: "BRANCH", holder_branch: "Urgut filiali (UR, ID: 12)" },
      ),
    ];
    const path = buildReturnPath(events, {
      ...HQ_ORDER,
      status: "cancelled (sent)",
      holder_type: "BRANCH",
      canceled_post_id: "2107",
    });
    expect(path!.steps[1]).toMatchObject({ kind: "sent", to: "Urgut filiali" });
  });

  it("kuryerda kutilayotgan qadamda kun yo'q (`last_handover_at` — kuryerga biriktirilgan vaqt)", () => {
    const path = buildReturnPath(BRANCH_TO_HQ.slice(0, 1), {
      ...HQ_ORDER,
      holder_type: "COURIER",
      holder_courier_id: "5",
      last_handover_at: "2026-09-30T09:00:00+05:00",
    });
    expect(path!.pending).toMatchObject({ kind: "send", days: null });
  });
});

describe("buildReturnPath — bir xil vaqtli hodisalar (hfkhYrGk №5)", () => {
  /** Ombor buyurtmasi: ombor filialida qabul + «Omborga qaytdi» — bitta tranzaksiyada, vaqti AYNAN bir xil. */
  const WAREHOUSE_ORDER = {
    id: "10244",
    status: "returned_to_market",
    holder_type: "MARKET",
    fulfillment_source: "WAREHOUSE",
    warehouse: { id: "3", name: "Samarqand filiali ombori", branch_id: "11" },
    branch: { id: "11", name: "Samarqand filiali" },
  };
  const SAME_AT = "2026-10-25T12:30:00+05:00";
  const cancelled = ev("2026-10-25T10:00:00+05:00", { ...status("waiting", "cancelled"), actor: courier });
  const sent = ev("2026-10-25T11:00:00+05:00", {
    ...status("cancelled", "cancelled (sent)"),
    actor: courier,
    changed_by_role: "courier",
  });
  const received = ev(SAME_AT, {
    ...status("cancelled (sent)", "cancelled"),
    action: "cancelled_post_received",
    actor: manager,
    metadata: { destination_branch: "Samarqand filiali (SM, ID: 11)", received_by_hq: false },
  });
  const warehouseReturned = ev(SAME_AT, {
    ...status("cancelled", "returned_to_market"),
    action: "warehouse_returned",
    actor: manager,
    metadata: { warehouse_id: "3" },
  });

  it("«Qabul qilindi» → «Omborga qaytdi» — backend teskari bersa ham (vaqt teng, zanjir tartibi hal qiladi)", () => {
    // Backend eng yangisi tepada beradi: teng vaqtda «Omborga qaytdi» qabuldan OLDIN kelishi mumkin.
    for (const events of [
      [warehouseReturned, received, sent, cancelled],
      [cancelled, sent, received, warehouseReturned],
      [received, warehouseReturned, cancelled, sent],
    ]) {
      const path = buildReturnPath(events, WAREHOUSE_ORDER);
      expect(path!.steps.map((step) => step.kind)).toEqual(["cancelled", "sent", "received", "warehouse"]);
      // Joy qabuldan olinadi — qabul oldin qayta ishlangani uchun «Samarqand filiali».
      expect(path!.steps.at(-1)).toMatchObject({ kind: "warehouse", place: "Samarqand filiali" });
      expect(path!.closedToWarehouse).toBe(true);
    }
  });

  it("teng vaqtli HQ qabuli va marketga topshirish — «Qabul qilindi» oldin, «Marketga topshirildi» keyin", () => {
    const at = "2026-10-06T10:00:00+05:00";
    const events = [
      ev(at, { ...status("cancelled", "returned_to_market"), action: "cancelled_market_handover", actor: registrator }),
      ev(at, {
        ...status("cancelled (sent)", "cancelled"),
        action: "cancelled_post_received",
        actor: registrator,
        metadata: { received_by_hq: true },
      }),
      ...BRANCH_TO_HQ.slice(0, 3),
    ];
    const path = buildReturnPath(events, { ...HQ_ORDER, status: "returned_to_market", holder_type: "MARKET" });
    expect(path!.steps.map((step) => step.kind)).toEqual(["cancelled", "sent", "received", "handed"]);
  });
});

/**
 * HQ rad etilgan pochtani qabul qilmay, buyurtmani jo'natgan filialga qaytardi (`cancelled_post_returned`, holat
 * o'zgarmaydi): zanjirda «Jo'natildi» qadami HQ → filial; filialga yuborilgan pochta № — qaytarish hodisasidagi
 * asl pochta, qaytarish pochtasi emas.
 */
describe("buildReturnPath — HQ filialga qaytardi", () => {
  /** Filial → HQ yo'li (HQ hali qabul qilmagan). */
  const TO_HQ = BRANCH_TO_HQ.slice(0, 6);
  const returned = ev("2026-10-06T10:00:00+05:00", {
    ...status("cancelled (sent)", "cancelled (sent)"),
    action: "cancelled_post_returned",
    actor: registrator,
    changed_by_role: "registrator",
    description: "HQ bekor qilingan buyurtmani Urgut filialiga qaytardi",
    metadata: {
      post_id: "2115",
      return_post_id: "2140",
      from_branch: "HQ",
      to_branch_id: "12",
      to_branch_name: "Urgut filiali (UR, ID: 12)",
    },
  });
  const IN_TRANSIT_ORDER = {
    id: "10305",
    status: "cancelled (sent)",
    holder_type: "BRANCH",
    canceled_post_id: "2140",
    branch: { id: "12", name: "Urgut filiali" },
    market: { name: "Nur Elektronika" },
    district: { name: "Urgut tumani" },
  };

  it("custody'siz ham: «Jo'natildi» HQ → Urgut filiali, pochta №2140; oldingi jo'natish — №2115; filial qabuli kutilmoqda", () => {
    const path = buildReturnPath([...TO_HQ, returned], IN_TRANSIT_ORDER, { hqName: "Toshkent HQ" });
    expect(path!.stage).toBe("in_transit");
    expect(path!.steps.map((step) => step.kind)).toEqual(["cancelled", "sent", "received", "sent", "sent"]);
    const [, , , sentToHq, returnedToBranch] = path!.steps;
    expect(sentToHq).toMatchObject({ place: "Urgut filiali", to: "Toshkent HQ", postId: "2115" });
    expect(returnedToBranch).toMatchObject({
      place: "Toshkent HQ",
      to: "Urgut filiali",
      postId: "2140",
      actor: "Bobur Xolmatov",
      role: "registrator",
    });
    expect(path!.pending).toMatchObject({ kind: "receive", place: "Urgut filiali" });
  });

  it("filial qaytgan buyurtmani qabul qildi — «Qabul qilindi» Urgut filialida", () => {
    const receivedBack = ev("2026-10-06T15:00:00+05:00", {
      ...status("cancelled (sent)", "cancelled"),
      action: "cancelled_post_received",
      actor: manager,
      metadata: { canceled_post_id: "2140", destination_branch: "Urgut filiali (UR, ID: 12)", received_by_hq: false },
    });
    const order = { ...IN_TRANSIT_ORDER, status: "cancelled", canceled_post_id: null, post_id: "2140" };
    const path = buildReturnPath([...TO_HQ, returned, receivedBack], order, { hqName: "Toshkent HQ" });
    expect(path!.stage).toBe("branch");
    expect(path!.steps.map((step) => step.kind)).toEqual(["cancelled", "sent", "received", "sent", "sent", "received"]);
    expect(path!.steps[3]).toMatchObject({ to: "Toshkent HQ", postId: "2115" });
    expect(path!.steps[4]).toMatchObject({ to: "Urgut filiali", postId: "2140" });
    expect(path!.steps[5]).toMatchObject({ place: "Urgut filiali", actor: "Ravshan Ortiqov" });
  });
});

/**
 * Kuryer jo'natilgan pochtadagi buyurtma kelmaganini bildirdi (`courier_return_requested`, holat o'zgarmaydi — `on the
 * road`): bu bekor zanjirining qadami emas — qaytarish yo'lida soxta qadam chizilmaydi.
 */
describe("buildReturnPath — kuryer «kelmagan» qaytarish so'rovi", () => {
  const requested = ev("2026-10-04T09:00:00+05:00", {
    ...status("on the road", "on the road"),
    action: "courier_return_requested",
    actor: courier,
    changed_by_role: "courier",
    description: "Kuryer buyurtma kelmaganini bildirdi — qaytarish so'rovi yuborildi",
    metadata: { post_id: "96" },
  });

  it("bekor qilinmagan buyurtma (yo'lda, so'rov bilan) — qaytarish yo'li yo'q", () => {
    expect(buildReturnPath([requested], { id: "10305", status: "on the road", return_requested: true })).toBeNull();
  });

  it("keyin bekor qilingan buyurtmada qadamlar o'zgarmaydi (so'rov qadami yo'q)", () => {
    const path = buildReturnPath([requested, ...BRANCH_TO_HQ], HQ_ORDER, { hqName: "Toshkent HQ" });
    expect(path!.steps.map((step) => step.kind)).toEqual(["cancelled", "sent", "received", "sent", "received"]);
    expect(path!.steps.some((step) => step.id === requested.id)).toBe(false);
  });
});

/** Ega 2026-12-20: Bosh ofis pochtada qabul qilmadi — buyurtma jo'natuvchining bekorlariga qaytdi, u yana jo'natdi. */
describe("buildReturnPath — bekor pochtada qabul qilinmadi", () => {
  const unreceived = ev("2026-10-06T10:00:00+05:00", {
    ...status("cancelled (sent)", "cancelled"),
    action: "cancelled_post_unreceived",
    actor: registrator,
    changed_by_role: "registrator",
    metadata: { canceled_post_id: "2098", by_hq: true, returned_to: "COURIER" },
  });
  const ORDER = { id: "10305", status: "cancelled", holder_type: "COURIER", market: { name: "Nur Elektronika" } };

  it("⭐ «Qabul qilinmadi» qadami, qayta bekor qilish emas; keyingi jo'natish kutilmoqda", () => {
    const path = buildReturnPath([...BRANCH_TO_HQ.slice(0, 2), unreceived], ORDER, { hqName: "Toshkent HQ" });
    expect(path!.steps.map((step) => step.kind)).toEqual(["cancelled", "sent", "unreceived"]);
    expect(path!.steps[1]).toMatchObject({ kind: "sent", postId: "2098" });
    expect(path!.steps[2]).toMatchObject({ place: "Toshkent HQ", postId: "2098", actor: "Bobur Xolmatov" });
    expect(path!.pending).toMatchObject({ kind: "send" });
  });

  it("qayta jo'natilgach — zanjir davom etadi", () => {
    const resent = ev("2026-10-07T18:05:00+05:00", {
      ...status("cancelled", "cancelled (sent)"),
      actor: courier,
      changed_by_role: "courier",
    });
    const path = buildReturnPath([...BRANCH_TO_HQ.slice(0, 2), unreceived, resent], {
      ...ORDER,
      status: "cancelled (sent)",
      canceled_post_id: "2101",
    });
    expect(path!.steps.map((step) => step.kind)).toEqual(["cancelled", "sent", "unreceived", "sent"]);
    expect(path!.steps[3]).toMatchObject({ postId: "2101" });
  });
});

/** Universal qabul: bosh ofis kuryerdagi (yoki filialdagi) bekorni pochtasiz, skaner bilan oldi — «Qabul qilindi» HQ'da. */
describe("buildReturnPath — universal qabul (skaner, pochtasiz)", () => {
  const scanned = ev("2026-10-06T10:00:00+05:00", {
    ...status("cancelled", "cancelled"),
    action: "cancelled_hq_scan_received",
    actor: registrator,
    changed_by_role: "registrator",
    metadata: { source_type: "COURIER", source_courier: "Alisher", received_by_hq: true, via: "hq_scan" },
  });
  const ORDER = HQ_ORDER; // yetkazish pochtasi (`post_id`) buyurtmada qoladi — bosqich «hq»

  it("⭐ «Bekor qilindi» → «Qabul qilindi» (Bosh ofis, pochta № yo'q); keyingi qadam — marketga topshirish", () => {
    const path = buildReturnPath([BRANCH_TO_HQ[0], scanned], ORDER, { hqName: "Toshkent HQ" });
    expect(path!.steps.map((step) => step.kind)).toEqual(["cancelled", "received"]);
    expect(path!.steps[1]).toMatchObject({ place: "Toshkent HQ", postId: null, actor: "Bobur Xolmatov" });
    expect(path!.pending).toMatchObject({ kind: "handover" });
  });
});
