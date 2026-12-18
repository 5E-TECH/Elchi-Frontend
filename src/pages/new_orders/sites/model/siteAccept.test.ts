import { describe, expect, it } from "vitest";
import { isEditableState, isWaitingState, siteRowState } from "./siteAccept";
import { applySiteEdit, toSiteDistricts } from "./siteEdit";
import { DEFAULT_SITE_MAPPING, toSitePreview, type SiteOrderPreview } from "./siteOrder";

const raw = (over: Record<string, unknown> = {}) => ({
  id: 501,
  qr_code: "Q-1",
  full_name: "Rustam",
  phone: "901234567",
  district: 1703211,
  total_price: 99000,
  delivery_price: 30000,
  ...over,
});
const row = (over: Record<string, unknown> = {}, extra: Partial<SiteOrderPreview> = {}): SiteOrderPreview => ({
  ...toSitePreview(raw(over), DEFAULT_SITE_MAPPING, "Q-1"),
  ...extra,
});

const DISTRICTS = toSiteDistricts({
  data: [{ id: "30", name: "Jalaquduq", sato_code: "1703211", region_id: "3", region: { id: "3", name: "Andijon" } }],
});

/** SKANERLASH = QABUL (ega 2026-12-18) — qaysi qator o'zi qabulga ketadi. */
describe("siteRowState", () => {
  it("muammosiz qator — darhol qabulga (`ready`)", () => {
    expect(siteRowState(row(), DISTRICTS, false)).toBe("ready");
  });

  it("qabul qilingan / avval qabul qilingan / yuborilmoqda — qayta ketmaydi", () => {
    expect(siteRowState(row({}, { stage: "accepted" }), DISTRICTS, false)).toBe("accepted");
    expect(siteRowState(row({}, { stage: "accepted", alreadyReceived: true }), DISTRICTS, false)).toBe("already");
    expect(siteRowState(row({}, { stage: "sending" }), DISTRICTS, false)).toBe("sending");
  });

  it("server rad etgan — `failed`; telefon/tuman/summa xato — `problem` (tuzatilmaguncha ketmaydi)", () => {
    expect(siteRowState(row({}, { error: "Boshqa filial buyurtmasi" }), DISTRICTS, false)).toBe("failed");
    expect(siteRowState(row({ phone: "" }), DISTRICTS, false)).toBe("problem");
    expect(siteRowState(row({ district: 1799999 }), DISTRICTS, false)).toBe("problem");
    expect(siteRowState(row({ total_price: "abc" }), DISTRICTS, false)).toBe("problem");
  });

  it("⭐ Q2: ehtimoliy dublikat — operator tasdiqlamaguncha ketmaydi", () => {
    expect(siteRowState(row({}, { possibleDuplicate: "EL-55" }), DISTRICTS, false)).toBe("possible");
    expect(siteRowState(row({}, { possibleDuplicate: "EL-55", confirmed: true }), DISTRICTS, false)).toBe("ready");
  });

  it("kun tartibi bo'yicha qabul yopiq — kutadi (`closed`); muammo bo'lsa avval muammo ko'rinadi", () => {
    expect(siteRowState(row(), DISTRICTS, true)).toBe("closed");
    expect(siteRowState(row({ phone: "" }), DISTRICTS, true)).toBe("problem");
  });

  it("kutayotgan va o'zgartirsa bo'ladigan holatlar", () => {
    expect(["failed", "problem", "possible", "closed"].every((state) => isWaitingState(state as never))).toBe(true);
    expect(["accepted", "already", "sending", "ready"].some((state) => isWaitingState(state as never))).toBe(false);
    expect(isEditableState("ready")).toBe(true);
    expect(isEditableState("problem")).toBe(true);
    expect(isEditableState("accepted")).toBe(false);
    expect(isEditableState("sending")).toBe(false);
  });
});

describe("applySiteEdit — dublikat belgilari saqlanadi", () => {
  it("⭐ tuzatish «ehtimoliy dublikat»ni tasdiqlamaydi (aks holda qator o'zi qabul qilinib ketardi)", () => {
    const before = row({ phone: "" }, { possibleDuplicate: "EL-55", pendingOrder: "EL-9", error: "Mijoz telefoni yo'q" });
    const after = applySiteEdit(before, DEFAULT_SITE_MAPPING, { phone: "+998901234567" });
    expect(after).toMatchObject({ possibleDuplicate: "EL-55", pendingOrder: "EL-9", error: undefined, edited: true });
    expect(siteRowState(after, DISTRICTS, false)).toBe("possible");
  });
});
