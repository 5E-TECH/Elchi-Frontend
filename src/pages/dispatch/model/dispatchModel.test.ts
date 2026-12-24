import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import {
  extractCouriers,
  filterCouriers,
  getBranchStem,
  getDispatchBranchScope,
  describeStaleDispatchOrders,
  getDispatchErrorMessage,
  getDispatchStats,
  normalizeDispatchOrder,
  readStaleDispatchOrders,
  readDeliveryKind,
  type DispatchOrder,
} from "./dispatchModel";

const order = (id: string, amount: number, deliveryKind: DispatchOrder["deliveryKind"]): DispatchOrder => ({
  id,
  token: `tok-${id}`,
  market: null,
  name: null,
  phone: null,
  district: null,
  region: null,
  amount,
  deliveryKind,
  createdAt: null,
  status: null,
});

describe("dispatchModel", () => {
  it("skan javobidan qator: ichma-ich `data`, mijoz, tuman/viloyat, xom yetkazish turi va sana", () => {
    const row = normalizeDispatchOrder(
      {
        statusCode: 200,
        data: {
          id: 10285,
          status: "received",
          total_price: "185000",
          where_deliver: "address",
          created_at: "2026-10-06T14:05:00.000Z",
          customer: { name: "Zarina Mirzayeva", phone_number: "+998907421836" },
          district: { name: "Chilonzor tumani", region: { name: "Toshkent sh." } },
          market: { name: "Baraka Shop" },
        },
      },
      "tok-1",
    );

    expect(row).toEqual({
      id: "10285",
      token: "tok-1",
      market: "Baraka Shop",
      name: "Zarina Mirzayeva",
      phone: "+998907421836",
      district: "Chilonzor tumani",
      region: "Toshkent sh.",
      amount: 185000,
      deliveryKind: "home",
      createdAt: "2026-10-06T14:05:00.000Z",
      status: "received",
      branchId: null,
    });
    expect(normalizeDispatchOrder({ data: { status: "new" } }, "tok-2")).toBeNull();
  });

  it("buyurtma filiali — backend kabi `holder_branch_id ?? branch_id` (staging 2026-12-24)", () => {
    const branchOf = (data: Record<string, unknown>) => normalizeDispatchOrder({ data: { id: 1, ...data } }, "t")?.branchId;

    expect(branchOf({ holder_branch_id: 9, branch_id: 14 })).toBe("9");
    expect(branchOf({ holder_branch_id: null, branch_id: 14 })).toBe("14");
    expect(branchOf({ holder_branch: { id: "7" }, branch: { id: "14" } })).toBe("7");
    expect(branchOf({ branch: { id: 14 } })).toBe("14");
    expect(branchOf({})).toBeNull();
  });

  it("tanlangan buyurtmalar filiali: bitta, aralash, noma'lum (eski savat yozuvi), bo'sh", () => {
    expect(getDispatchBranchScope([])).toEqual({ kind: "none" });
    expect(getDispatchBranchScope([{ branchId: "14" }, { branchId: "14" }])).toEqual({ kind: "single", branchId: "14" });
    expect(getDispatchBranchScope([{ branchId: "14" }, { branchId: "9" }, { branchId: null }])).toEqual({
      kind: "mixed",
      branchIds: ["14", "9"],
    });
    expect(getDispatchBranchScope([{ branchId: "14" }, {}])).toEqual({ kind: "unknown" });
    expect(getDispatchBranchScope([{ branchId: null }])).toEqual({ kind: "unknown" });
  });

  it("yetkazish turi xom qiymatdan (tarjima matnidan emas)", () => {
    expect(readDeliveryKind("address")).toBe("home");
    expect(readDeliveryKind("home")).toBe("home");
    expect(readDeliveryKind("CENTER")).toBe("center");
    expect(readDeliveryKind("Uygacha")).toBeNull();
    expect(readDeliveryKind(undefined)).toBeNull();
  });

  it("ko'rsatkichlar: tanlangan, uygacha, markazgacha va summalar", () => {
    const stats = getDispatchStats(
      [order("1", 100, "home"), order("2", 200, "center"), order("3", 300, "home"), order("4", 50, null)],
      new Set(["1", "2"]),
    );

    expect(stats).toEqual({
      total: 4,
      selected: 2,
      selectedAmount: 300,
      home: 2,
      homeAmount: 400,
      center: 1,
      centerAmount: 200,
    });
  });

  it("kuryerlar: `GET /couriers` elementi — ism, telefon, viloyat; ismsiz bo'lsa telefon", () => {
    expect(
      extractCouriers({
        data: {
          items: [
            { id: "263", name: "Jasur Tursunov", phone_number: "+998904121855", region: { id: "1", name: "Toshkent sh." } },
            { id: "264", phone_number: "+998932204710", region: null },
            { name: "id yo'q" },
          ],
        },
      }),
    ).toEqual([
      { id: "263", name: "Jasur Tursunov", phone: "+998904121855", region: "Toshkent sh." },
      { id: "264", name: "+998932204710", phone: "+998932204710", region: null },
    ]);
  });

  it("kuryer qidiruvi: ism (katta-kichik harfsiz) va telefon raqamlari bo'yicha", () => {
    const couriers = [
      { id: "1", name: "Jasur Tursunov", phone: "+998904121855", region: null },
      { id: "2", name: "Sherzod Komilov", phone: "+998932204710", region: null },
    ];

    expect(filterCouriers(couriers, "  ").map((c) => c.id)).toEqual(["1", "2"]);
    expect(filterCouriers(couriers, "sherzod").map((c) => c.id)).toEqual(["2"]);
    expect(filterCouriers(couriers, "90 412").map((c) => c.id)).toEqual(["1"]);
    expect(filterCouriers(couriers, "Ali")).toEqual([]);
  });

  it("kuryer qidiruvi: ismdagi raqam telefonlardan qidirilmaydi", () => {
    const couriers = [
      { id: "1", name: "HQ kuryer 1", phone: "+998903100021", region: null },
      { id: "2", name: "HQ kuryer 2", phone: "+998903100022", region: null },
      { id: "3", name: "Jasur Tursunov", phone: "+998904121855", region: null },
    ];

    expect(filterCouriers(couriers, "HQ kuryer 2").map((c) => c.id)).toEqual(["2"]);
    expect(filterCouriers(couriers, "jasur 2")).toEqual([]);
    expect(filterCouriers(couriers, "+998 (90) 412-18-55").map((c) => c.id)).toEqual(["3"]);
    expect(filterCouriers(couriers, "22").map((c) => c.id)).toEqual(["2"]);
  });

  it("filial nomi: oxiridagi «filiali» olib tashlanadi", () => {
    expect(getBranchStem("Urgut filiali")).toBe("Urgut");
    expect(getBranchStem("Toshkent HQ")).toBe("Toshkent HQ");
    expect(getBranchStem("  ")).toBeNull();
    expect(getBranchStem(null)).toBeNull();
  });

  it("biriktirish xatosi: buyurtmalar bo'yicha ro'yxat yoki backend matni", () => {
    expect(
      getDispatchErrorMessage(
        { response: { data: { errors: [{ order_id: 10241, message: "kuryerda" }, { id: 10242 }] } } },
        "zaxira",
      ),
    ).toBe("10241: kuryerda; 10242: zaxira");
    expect(getDispatchErrorMessage({ response: { data: { message: "Ruxsat yo'q" } } }, "zaxira")).toBe("Ruxsat yo'q");
    expect(getDispatchErrorMessage(null, "zaxira")).toBe("zaxira");
  });
});

describe("eskirgan savat — biriktirib bo'lmaydigan buyurtmalar", () => {
  const rejection = (data: unknown) => ({ response: { status: 400, data: { message: "Buyurtma №EL-100588 …", data } } });
  const t = ((key: string, options?: { count?: number }) =>
    options?.count === undefined ? key : `${key}:${options.count}`) as unknown as TFunction;

  it("faqat `orders_not_assignable` va `details.order_ids` — holat shu tartibda", () => {
    expect(
      readStaleDispatchOrders(
        rejection({ reason: "orders_not_assignable", details: { order_ids: ["588", 589], statuses: ["sold"] } }),
      ),
    ).toEqual([
      { id: "588", status: "sold" },
      { id: "589", status: "" },
    ]);
  });

  it("boshqa sabab, eski backend (sababsiz) yoki tarmoq xatosi — savatga tegilmaydi (matndagi raqamdan olinmaydi)", () => {
    expect(readStaleDispatchOrders(rejection({ reason: "orders_mixed_branch", details: { order_ids: ["588"] } }))).toEqual([]);
    expect(readStaleDispatchOrders(rejection(null))).toEqual([]);
    expect(readStaleDispatchOrders(rejection({ reason: "orders_not_assignable" }))).toEqual([]);
    expect(readStaleDispatchOrders(new Error("Network Error"))).toEqual([]);
  });

  it("izoh: holat nomi, topilmadi, boshqa filialda; 5 tadan ortig'i — «yana N ta»", () => {
    const orders = ["sold", "deleted", "other_branch", "", "closed", "sold", "sold"].map((status, index) => ({
      id: String(index + 1),
      status,
    }));
    const text = describeStaleDispatchOrders(t, orders);
    expect(text).toContain("№EL-100002 — dispatch:assign.droppedDeleted; №EL-100003 — dispatch:assign.droppedOtherBranch; №EL-100004; №EL-100005 — ");
    expect(text).not.toContain("№EL-100006");
    expect(text.endsWith("dispatch:assign.droppedMore:2")).toBe(true);
  });
});
