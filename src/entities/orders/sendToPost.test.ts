import { describe, expect, it } from "vitest";
import en from "../../locales/en/orders.json";
import ru from "../../locales/ru/orders.json";
import uz from "../../locales/uz/orders.json";
import { readSendRejectionIssues, sendIssueReasonKey, toSendToPostResult } from "./sendToPost";

describe("toSendToPostResult — `POST post/cancel` javobi", () => {
  it("yangi backend: sonlar, pochta, sabablar", () => {
    expect(
      toSendToPostResult({
        statusCode: 200,
        data: {
          post_id: 501,
          order_ids: ["1", "2", "3"],
          sent_count: 2,
          already_sent_count: 1,
          skipped: [
            { order_id: "7", reason: "not_in_branch", message: "Filialda emas" },
            { order_id: "7", reason: "not_in_branch" },
            { reason: "not_found" },
          ],
          failed: [{ order_id: 9, reason: "update_failed" }],
        },
      }),
    ).toEqual({
      postId: "501",
      sentCount: 2,
      alreadySentCount: 1,
      skipped: [{ orderId: "7", reason: "not_in_branch", message: "Filialda emas" }],
      failed: [{ orderId: "9", reason: "update_failed", message: null }],
    });
  });

  it("eski backend (sonlarsiz) va bo'sh javob yiqitmaydi", () => {
    const empty = { postId: null, sentCount: null, alreadySentCount: 0, skipped: [], failed: [] };
    expect(toSendToPostResult({ data: { post_id: "8", order_ids: ["1"] } })).toEqual({ ...empty, postId: "8" });
    expect(toSendToPostResult(undefined)).toEqual(empty);
  });
});

describe("rad javobi va sabab matnlari", () => {
  it("`data.details.skipped` o'qiladi", () => {
    expect(
      readSendRejectionIssues({
        response: {
          status: 400,
          data: { data: { reason: "nothing_eligible", details: { skipped: [{ order_id: "4", reason: "not_found" }] } } },
        },
      }),
    ).toEqual([{ orderId: "4", reason: "not_found", message: null }]);
    expect(readSendRejectionIssues(new Error("x"))).toEqual([]);
  });

  it("ma'lum sabablar uch tilda bor, noma'lumi — `null`", () => {
    const reasons = ["not_found", "not_cancelled", "not_with_courier", "not_in_branch", "sent_by_other", "order_in_return_batch", "changed", "update_failed"];
    for (const locale of [uz, ru, en]) {
      expect(Object.keys(locale.sendToPost.reasons).sort()).toEqual([...reasons].sort());
    }
    expect(sendIssueReasonKey("not_found")).toBe("sendToPost.reasons.not_found");
    expect(sendIssueReasonKey("boshqa")).toBeNull();
    expect(sendIssueReasonKey(null)).toBeNull();
  });
});
