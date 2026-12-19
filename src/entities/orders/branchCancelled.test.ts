import { describe, expect, it } from "vitest";
import { canBranchSendCancelled } from "./branchCancelled";

describe("canBranchSendCancelled — filial Bosh ofisga jo'nata oladigan bekor", () => {
  it("o'z filialidagi bekor — ha", () => {
    expect(canBranchSendCancelled({ status: "cancelled", holder_type: "BRANCH", holder_branch_id: "15" }, "15")).toBe(true);
  });

  it("joyi noma'lum (eski yozuv) — ha, serverning o'zi ajratadi", () => {
    expect(canBranchSendCancelled({ status: "cancelled" }, "15")).toBe(true);
    expect(canBranchSendCancelled({ status: "cancelled", holder_type: "BRANCH" }, "15")).toBe(true);
    expect(canBranchSendCancelled({ status: "cancelled", holder_type: "BRANCH", holder_branch_id: "15" }, "")).toBe(true);
  });

  it.each([
    ["kuryer qo'lida", { status: "cancelled", holder_type: "COURIER" }],
    ["Bosh ofisda", { status: "cancelled", holder_type: "HQ" }],
    ["boshqa filialda", { status: "cancelled", holder_type: "BRANCH", holder_branch_id: "16" }],
    ["bekorlar pochtasida", { status: "cancelled", holder_type: "BRANCH", holder_branch_id: "15", canceled_post_id: "9" }],
    ["jo'natilgan", { status: "cancelled (sent)", holder_type: "BRANCH", holder_branch_id: "15" }],
    ["ro'yxat ko'rinishida jo'natilgan", { status: "cancelled", transport_status: "cancelled (sent)" }],
    ["bekor emas", { status: "waiting", holder_type: "BRANCH", holder_branch_id: "15" }],
  ])("%s — yo'q", (_name, order) => {
    expect(canBranchSendCancelled(order, "15")).toBe(false);
  });
});
