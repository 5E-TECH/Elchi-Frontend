import { describe, expect, it } from "vitest";
import { decideSiteScan, findListDuplicate, parseSiteDuplicateChecks, phoneKey } from "./siteDuplicate";
import type { SiteOrderPreview } from "./siteOrder";

const preview = (over: Partial<SiteOrderPreview> = {}): SiteOrderPreview => ({
  key: "Q1",
  qr: "Q1",
  externalId: "1",
  name: "Ali",
  phone: "+998 90 111-22-33",
  address: "",
  districtCode: "",
  regionCode: "",
  comment: "",
  items: [{ name: "Krem 50 ml", quantity: 1 }],
  amount: 0,
  payload: {},
  ...over,
});

describe("parseSiteDuplicateChecks", () => {
  it("successRes qobig'i bilan ham, usiz ham o'qiydi; noma'lum hukm — ok", () => {
    const body = {
      items: [
        {
          key: "A",
          verdict: "received",
          match: { id: 7, order_number: "EL-7", status: "received", received_by: "Dilshod" },
          phone_matches: [],
        },
        { key: "B", verdict: "something", match: null, phone_matches: [{ id: "9", items: [], same_products: true }] },
        { verdict: "ok" },
      ],
    };
    for (const payload of [body, { statusCode: 200, data: body }]) {
      const checks = parseSiteDuplicateChecks(payload);
      expect([...checks.keys()]).toEqual(["A", "B"]);
      expect(checks.get("A")).toMatchObject({
        verdict: "received",
        match: { id: "7", orderNumber: "EL-7", receivedBy: "Dilshod" },
      });
      expect(checks.get("B")).toMatchObject({
        verdict: "ok",
        phoneMatches: [{ id: "9", orderNumber: "#9", sameProducts: true }],
      });
    }
    expect(parseSiteDuplicateChecks(null).size).toBe(0);
  });
});

describe("decideSiteScan", () => {
  const base = { key: "A", match: null, phoneMatches: [] };
  it("qabul qilingan / bekor / band QR — qo'shilmaydi", () => {
    for (const verdict of ["received", "cancelled", "qr_taken"] as const) {
      expect(decideSiteScan({ ...base, verdict })).toMatchObject({ kind: "block", reason: verdict });
    }
  });
  it("tekshiruv yo'q yoki ok — qo'shiladi; pending — belgisi bilan", () => {
    expect(decideSiteScan(null)).toEqual({ kind: "add", pending: null, possible: null });
    expect(decideSiteScan({ ...base, verdict: "ok" })).toEqual({ kind: "add", pending: null, possible: null });
    const match = { id: "1", orderNumber: "EL-1", status: "new", createdAt: null, receivedAt: null, receivedBy: null };
    expect(decideSiteScan({ ...base, verdict: "pending", match })).toMatchObject({ kind: "add", pending: match });
  });
  it("telefon mosligi faqat mahsulot ham bir xil bo'lsa — ehtimoliy dublikat", () => {
    const other = { id: "2", orderNumber: "EL-2", status: "new", createdAt: null, items: [], sameProducts: false };
    const same = { ...other, id: "3", orderNumber: "EL-3", sameProducts: true };
    expect(decideSiteScan({ ...base, verdict: "ok", phoneMatches: [other] })).toMatchObject({ possible: null });
    expect(decideSiteScan({ ...base, verdict: "ok", phoneMatches: [other, same] })).toMatchObject({
      possible: { orderNumber: "EL-3" },
    });
  });
});

describe("ro'yxat ichidagi dublikat", () => {
  it("telefonning milliy 9 raqami solishtiriladi", () => {
    expect(phoneKey("+998 90 111-22-33")).toBe("901112233");
    expect(phoneKey("0901112233")).toBe("901112233");
    expect(phoneKey("12345")).toBeNull();
  });

  it("shu telefon + bir xil mahsulot (katta-kichik harfga qaramay) — topiladi; boshqa mahsulot — yo'q", () => {
    const first = preview();
    const twin = preview({ key: "Q2", qr: "Q2", phone: "901112233", items: [{ name: " krem  50 ML", quantity: 2 }] });
    const other = preview({ key: "Q3", qr: "Q3", items: [{ name: "Soat", quantity: 1 }] });
    expect(findListDuplicate(twin, [first])).toBe(first);
    expect(findListDuplicate(other, [first])).toBeNull();
    expect(findListDuplicate(first, [first])).toBeNull();
  });
});
