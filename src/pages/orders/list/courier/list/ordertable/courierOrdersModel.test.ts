import { isUnsentCancelledOrder, type Order } from "./courierOrdersModel";

/**
 * «Bekor qilingan» tab qatorlari (wtmkmJ8h 65c007) — backend `courier_cancelled_tab` soni bilan bir xil qoida
 * (2026-12-19): kuryer qo'lidagi hamma jo'natilmagan bekor, qisman sotuv qoldig'i ham; filial / Bosh ofisdagisi — yo'q.
 */
const order = (fields: Record<string, unknown>) => ({ id: "1", status: "cancelled", ...fields }) as unknown as Order;

describe("isUnsentCancelledOrder (65c007)", () => {
  it("oddiy bekor (kuryer qo'lida, pochtaga yuborilmagan) — ko'rinadi", () => {
    expect(isUnsentCancelledOrder(order({ holder_type: "COURIER" }))).toBe(true);
    expect(isUnsentCancelledOrder(order({}))).toBe(true);
  });

  it("pochtaga yuborilgan bekor — yashiriladi (backend ham sanamaydi)", () => {
    expect(isUnsentCancelledOrder(order({ transport_status: "cancelled (sent)" }))).toBe(false);
  });

  it.each(["BRANCH", "HQ"])("%s qo'lidagi qisman sotuv qoldig'i — yashiriladi (backend ham sanamaydi)", (holderType) => {
    expect(isUnsentCancelledOrder(order({ holder_type: holderType, parent_order_id: "77", canceled_post_id: null }))).toBe(
      false,
    );
  });

  it("⭐ kuryer qo'lidagi qisman sotuv qoldig'i — ko'rinadi va jo'natiladi", () => {
    expect(isUnsentCancelledOrder(order({ holder_type: "COURIER", parent_order_id: "77" }))).toBe(true);
  });
});
