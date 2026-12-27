import { describe, expect, it } from "vitest";
import { needsRollbackParcelPlace, readRollbackParcelHolder } from "./rollbackParcelPlace";

describe("readRollbackParcelHolder (BE #1106)", () => {
  it("filial: holder_branch_id va shu id'li `branch` nomi", () => {
    expect(
      readRollbackParcelHolder({
        holder_type: "branch",
        holder_branch_id: 14,
        branch_id: "14",
        branch: { id: "14", name: "Sinov filiali" },
      }),
    ).toEqual({ type: "BRANCH", branchId: "14", courierId: null, branchName: "Sinov filiali", courierName: null });
  });

  it("boshqa filial obyekti nomi olinmaydi (yolg'on nom emas, id qoladi)", () => {
    const holder = readRollbackParcelHolder({
      holder_type: "BRANCH",
      holder_branch_id: "21",
      branch_id: "14",
      branch: { id: "14", name: "Sotgan filial" },
    });
    expect(holder).toMatchObject({ branchId: "21", branchName: null });
  });

  it("kuryer: `'0'` sentineli id emas; courier_id zaxira", () => {
    expect(
      readRollbackParcelHolder({
        holder_type: "COURIER",
        holder_courier_id: "0",
        courier_id: "289",
        courier: { id: "289", name: "Sinov Kuryer" },
      }),
    ).toMatchObject({ type: "COURIER", courierId: "289", courierName: "Sinov Kuryer" });
  });

  it("noma'lum / bo'sh yozuv — type null", () => {
    expect(readRollbackParcelHolder(null)).toEqual({
      type: null,
      branchId: null,
      courierId: null,
      branchName: null,
      courierName: null,
    });
    expect(readRollbackParcelHolder({ holder_type: "SPACE" }).type).toBeNull();
  });
});

describe("needsRollbackParcelPlace", () => {
  const branch = readRollbackParcelHolder({ holder_type: "BRANCH", holder_branch_id: "14" });
  const hq = readRollbackParcelHolder({ holder_type: "HQ" });
  const unknown = readRollbackParcelHolder({});

  it("faqat superadmin + «Bekor qilish» + posilka HQ'da emas", () => {
    expect(needsRollbackParcelPlace({ askParcelPlace: true, target: "cancelled", holder: branch })).toBe(true);
    expect(needsRollbackParcelPlace({ askParcelPlace: true, target: "cancelled", holder: unknown })).toBe(true);
    expect(needsRollbackParcelPlace({ askParcelPlace: true, target: "cancelled", holder: hq })).toBe(false);
    expect(needsRollbackParcelPlace({ askParcelPlace: true, target: "waiting", holder: branch })).toBe(false);
    expect(needsRollbackParcelPlace({ askParcelPlace: false, target: "cancelled", holder: branch })).toBe(false);
  });
});
