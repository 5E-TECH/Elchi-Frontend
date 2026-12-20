import type { TFunction } from "i18next";
import i18n, { i18nReady } from "../../i18n";
import { describeOrderIssues, orderIssueText, readFailedOrders, readOrderIssues } from "./orderIssues";

describe("orderIssues — qisman natija (2026-12-19)", () => {
  beforeAll(async () => {
    await i18nReady;
    await i18n.changeLanguage("uz");
  });
  const t = i18n.t.bind(i18n) as TFunction;

  it("`failed` qatorlari: raqamsizi tashlanadi, takrori bitta; ro'yxat bo'lmasa — bo'sh", () => {
    expect(
      readOrderIssues([{ order_id: 5, reason: "changed" }, { order_id: "5" }, { reason: "x" }, null, { order_id: "6" }]),
    ).toEqual([
      { orderId: "5", reason: "changed", message: null },
      { orderId: "6", reason: null, message: null },
    ]);
    expect(readFailedOrders({ statusCode: 200, data: { failed: [{ order_id: "7" }] } })).toHaveLength(1);
    expect(readFailedOrders({ failed: [{ order_id: "7" }] })).toHaveLength(1);
    expect(readFailedOrders({ data: { moved_order_ids: ["1"] } })).toEqual([]);
    expect(readFailedOrders(undefined)).toEqual([]);
  });

  it("sabab: tarjima → server matni → «aniqlanmadi»; ko'pi qisqartiriladi", () => {
    expect(orderIssueText(t, { orderId: "1", reason: "not_in_post", message: "x" })).toBe("endi bu pochtada emas");
    expect(orderIssueText(t, { orderId: "1", reason: null, message: "Server matni" })).toBe("Server matni");
    expect(orderIssueText(t, { orderId: "1", reason: "boshqa", message: null })).toBe("sababi aniqlanmadi");
    const many = Array.from({ length: 7 }, (_, i) => ({ orderId: String(i + 1), reason: "changed", message: null }));
    expect(describeOrderIssues(t, many)).toMatch(/^№EL-100001 — .+; №EL-100005 — [^;]+; \+2$/);
    // Server ro'yxatni kesgan — qolgani hammasidan sanaladi; sabab matni boshqa joydan ham bo'ladi.
    expect(describeOrderIssues(t, many.slice(0, 2), { total: 9, textOf: () => "sabab" })).toBe("№EL-100001 — sabab; №EL-100002 — sabab; +7");
  });
});
