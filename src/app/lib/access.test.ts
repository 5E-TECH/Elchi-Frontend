import { describe, expect, it } from "vitest";
import type { RootState } from "../config/store";
import {
  canCreateOrders,
  canDispatchPostToBranch,
  canReceiveExternalOrders,
  canViewBatchesPage,
  canViewBranches,
  canViewCourierBulkPage,
  canViewDispatchPage,
  canViewAiAdvisor,
  canViewFinancialBalance,
  canViewLogs,
  canViewMails,
  canViewNotifications,
  canSendNotifications,
  canViewOrders,
  canViewPaymentsPage,
  canViewReturnsPage,
  canViewUsers,
  canViewProducts,
  canCreateProducts,
  canViewAdminDashboard,
  canViewMarketOperators,
} from "./access";
import type { BranchType } from "../../widgets/Sidebar/model/menuConfig";
// IN-1: investor kabineti — o'z describe bloki (pastda), umumiy matritsaga tegilmaydi.
import { canViewInvestorCabinet } from "./access";
// anKpzwxk: «Yangi pochtalar» — o'z describe bloki (pastda).
import { canViewNewPosts } from "./access";
// LG-3: «Hududlar», MO-2: «Daromadim» — o'z describe bloklari (pastda).
import { canViewMyEarnings, canViewRegionStats } from "./access";
// 2026-12-19: header qidiruvi buyurtmalarni ro'yxatdan oladigan rollar (logist ham) — o'z describe bloki (pastda).
import { canSearchOrderList, canViewOrderDetail } from "./access";
// MO-3: market operatori buyurtmalari — o'z describe bloki (pastda).
import { canHandoverCancelledToMarket } from "./access";
// Elchi Pochta №1: xarajat kategoriyalari boshqaruvi — o'z describe bloki (pastda).
import { canManageExpenseCategories } from "./access";
// 47WFHzlx: «Yetkazish tariflari» — o'z describe bloki (pastda).
import { canManageDeliveryTariffs } from "./access";
// T6 N2: to'lovni qaytarish / summasini tuzatish — o'z describe bloki (pastda).
import { canCorrectPayments } from "./access";
// 2026-12-07: «Maosh to'lash» — o'z describe bloki (pastda).
import { canPaySalary, canPaySalaryByBank } from "./access";
// Ega 2026-12-16 («Ha, ruxsat ber»): registrator — o'z filiali omborida kirim va inventarizatsiya.
import { canManageWarehouses, warehouseStockWritable, warehouseStockWriteScope, WAREHOUSE_WRITE_ALL } from "./access";

/**
 * B0 — kirish huquqi sidebar'dan AJRATILDI.
 *
 * Bu testning maqsadi: refaktor hech kimning huquqini kengaytirmagani va
 * toraytirmaganini isbotlash. Quyidagi matritsa refaktordan OLDINGI holatdan
 * o'lchab olingan; ataylab o'zgartirilgan kataklar alohida belgilangan.
 *
 * 2026-10-01: `canViewDispatchPage` · registrator (filial turi noma'lum) ✓ → —.
 * Bu katak avval ham faqat qog'ozda ✓ edi: `routes.tsx` ning o'z guardi
 * noma'lum turni rad etardi. Endi marshrut shu predikatni ishlatadi, shuning
 * uchun matritsa haqiqiy guard bilan moslashtirildi. `canDispatchPostToBranch`
 * qatori yangi (HQ registratori pastdagi alohida blokda).
 *
 * 2026-10-19 (ROL-0): yangi rollar ustunlari — logist (lg), market operatori (mo), investor (in). Hozircha
 * hammasi rad: har rol o'z sahifasi bilan o'z katagini ochadi (LG-1, MO-2, IN-1 …). Logist moliyadan butunlay
 * yopiq (ega LG-S1) — `canViewPaymentsPage`, `canViewFinancialBalance` qatorlarida `lg` hech qachon ✓ bo'lmaydi.
 * Yangi qatorlar: `canViewProducts` (routes.tsx dagi qo'lda nusxa o'rniga) va `canViewAdminDashboard`
 * (admin bosh sahifasi — sizish yopildi, mDfjKeQi).
 *
 * 2026-10-21 (NG-A): `canViewNotifications` · admin — → ✓ (ega NG-S2; backend `/notifications` SUPERADMIN + ADMIN).
 *
 * 2026-10-21 (MH-1): `canViewProducts` · mo — → ✓ (faqat ko'rish, `GET product/my-products`); yangi qator
 * `canCreateProducts` — market ✓ → — (market endi faqat ko'radi, ega qarori 2026-10-15).
 * 2026-10-21 (MO-1): yangi qator `canViewMarketOperators` — faqat market (avval `routes.tsx` da `() => false`).
 * 2026-10-21 (MO-3): `canViewOrders` · mo — → ✓ (o'z marketi, backend `GET /orders` operatorni cheklaydi);
 * `canCreateOrders` · mo — → ✓ (faqat «AI bilan» — `/new-orders/create`, qobiqning boshqa bolalari 403).
 */

const state = (role: string | null, branchType?: BranchType): RootState =>
  ({
    role: { role },
    user: { user: branchType ? { branch: { type: branchType } } : {} },
  }) as unknown as RootState;

type Case = [name: string, RootState];

const CASES: Case[] = [
  ["superadmin", state("superadmin")],
  ["admin", state("admin")],
  ["market", state("market")],
  ["registrator", state("registrator")],
  ["courier", state("courier")],
  ["manager/HQ", state("manager", "HQ")],
  ["manager/PICKUP", state("manager", "PICKUP")],
  ["manager/REGIONAL", state("manager", "REGIONAL")],
  ["manager/HYBRID", state("manager", "HYBRID")],
  ["manager/noma'lum", state("manager")],
  ["logist", state("logist")],
  ["market_operator", state("market_operator")],
  ["investor", state("investor")],
];

/** `✓` = ruxsat, `—` = rad. Ustunlar CASES tartibida. */
const MATRIX: Record<string, string> = {
  //                sa  ad  mk  rg  cr  HQ  PU  RG  HY  ???  lg  mo  in
  canViewOrders: "  ✓   ✓   ✓   ✓   ✓   ✓   ✓   ✓   ✓   ✓   —   ✓   —",
  canViewMails: "   ✓   ✓   —   ✓   ✓   ✓   —   ✓   ✓   —   —   —   —",
  canViewUsers: "   ✓   ✓   —   —   —   ✓   ✓   ✓   ✓   —   —   —   —",
  canViewFinancialBalance: "✓ ✓   —   —   —   —   —   —   —   —   —   —   —",
  // F7PWp6cK (ega 2026-11-23): AI yordamchi — superadmin va admin (adminda ruxsat serverda, `access/me`).
  canViewAiAdvisor: "✓   ✓   —   —   —   —   —   —   —   —   —   —   —",
  canViewNotifications: "✓   ✓   —   —   —   —   —   —   —   —   —   —   —",
  canSendNotifications: "✓   ✓   —   —   —   —   —   —   —   —   —   —   —",
  canViewBranches: "✓   ✓   —   —   —   —   —   —   —   —   —   —   —",
  canViewLogs: "    ✓   —   —   —   —   —   —   —   —   —   —   —   —",
  // rg = filial turi noma'lum registrator → rad (routes.tsx guardi bilan bir xil).
  canViewDispatchPage: "✓ ✓   —   —   —   —   —   ✓   ✓   —   —   —   —",
  canDispatchPostToBranch: "✓ ✓ —   —   —   —   —   —   —   —   —   —   —",
  canViewCourierBulkPage: "— — —   —   ✓   —   —   ✓   ✓   —   —   —   —",
  canViewBatchesPage: "✓  ✓   —   —   —   ✓   ✓   —   ✓   —   —   —   —",
  canViewReturnsPage: "✓  ✓   —   —   —   ✓   ✓   —   ✓   —   —   —   —",
  canViewPaymentsPage: "✓  ✓   —   —   —   ✓   —   ✓   ✓   —   —   —   —",
  canCreateOrders: "  ✓   ✓   ✓   ✓   —   ✓   ✓   —   ✓   —   —   ✓   —",
  canReceiveExternalOrders: "✓ ✓ — ✓   —   ✓   ✓   —   ✓   —   —   —   —",
  canViewProducts: "✓   ✓   ✓   ✓   —   ✓   ✓   ✓   ✓   ✓   —   ✓   —",
  canCreateProducts: "✓ ✓   —   ✓   —   ✓   ✓   ✓   ✓   ✓   —   —   —",
  // Menejer — o'z bosh sahifasi (`/branch-dashboard`), market — `MarketDashboardPage`.
  canViewAdminDashboard: "✓ ✓ —   ✓   ✓   —   —   —   —   —   —   —   —",
  // MO-1: faqat market (backend `market-operators` — @Roles(MARKET), o'z operatorlari).
  canViewMarketOperators: "— — ✓   —   —   —   —   —   —   —   —   —   —",
};

const PREDICATES = {
  canViewOrders,
  canViewMails,
  canViewUsers,
  canViewFinancialBalance,
  canViewAiAdvisor,
  canViewNotifications,
  canSendNotifications,
  canViewBranches,
  canViewLogs,
  canViewDispatchPage,
  canDispatchPostToBranch,
  canViewCourierBulkPage,
  canViewBatchesPage,
  canViewReturnsPage,
  canViewPaymentsPage,
  canCreateOrders,
  canReceiveExternalOrders,
  canViewProducts,
  canCreateProducts,
  canViewAdminDashboard,
  canViewMarketOperators,
};

describe("kirish huquqi matritsasi", () => {
  for (const [name, predicate] of Object.entries(PREDICATES)) {
    const expected = MATRIX[name].trim().split(/\s+/);

    it(`${name} — ${CASES.length} ta rol/filial kombinatsiyasi`, () => {
      expect(expected).toHaveLength(CASES.length);

      CASES.forEach(([caseName, s], index) => {
        const want = expected[index] === "✓";
        expect(
          predicate(s),
          `${name} · ${caseName} kutilgan: ${want ? "ruxsat" : "rad"}`,
        ).toBe(want);
      });
    });
  }
});

describe("ataylab qilingan ikki o'zgarish", () => {
  /**
   * Foydalanuvchi qarori (2026-09-10): hamkordan kelgan posilkani HQ qabul
   * qiladi, shuning uchun HQ menejeri qabul ekranini ko'rishi kerak.
   */
  it("HQ menejeri endi tashqi posilkani qabul qila oladi", () => {
    expect(canReceiveExternalOrders(state("manager", "HQ"))).toBe(true);
  });

  /**
   * Avval HQ menejeri menyuda "Kassa" bandini ko'rardi, lekin bosganda 403
   * olardi — menyu va guard ikki joyda alohida yozilgani uchun. Endi ikkalasi
   * bitta qobiliyatdan kelib chiqadi.
   */
  it("HQ menejerining menyusi va kassa guardi endi mos", () => {
    expect(canViewPaymentsPage(state("manager", "HQ"))).toBe(true);
  });
});

describe("registrator — /dispatch filial turi bo'yicha (2026-10-01)", () => {
  /**
   * HQ registratori HQ kuryerlariga buyurtma beradi (backend
   * POST /orders/assign-to-courier buni qo'llaydi), shuning uchun HQ QO'SHILDI.
   * REGIONAL/HYBRID hozirgidek; noma'lum tur — rad.
   */
  it.each(["HQ", "REGIONAL", "HYBRID"] as BranchType[])(
    "registrator/%s — ruxsat",
    (branchType) => {
      expect(canViewDispatchPage(state("registrator", branchType))).toBe(true);
    },
  );

  /**
   * fix3 CODE-21: PICKUP filialda kuryer bo'lmaydi (backend kuryerni faqat
   * HQ/REGIONAL/HYBRID ga biriktiradi) — sahifa bo'sh kuryer ro'yxati bilan
   * ochilardi. PICKUP menejerida ham `dispatch` qobiliyati yo'q.
   */
  it("registrator/PICKUP — rad (kuryersiz filial)", () => {
    expect(canViewDispatchPage(state("registrator", "PICKUP"))).toBe(false);
  });

  it("filial turi noma'lum registrator — rad (marshrut guardi bilan bir xil)", () => {
    expect(canViewDispatchPage(state("registrator"))).toBe(false);
  });

  it("menejer qoidasi o'zgarmadi: HQ menejeri /dispatch ko'rmaydi", () => {
    expect(canViewDispatchPage(state("manager", "HQ"))).toBe(false);
    expect(canViewDispatchPage(state("manager", "REGIONAL"))).toBe(true);
  });
});

describe("canDispatchPostToBranch — pochtani filialga jo'natish (backend bilan bir xil)", () => {
  it("superadmin, admin va HQ registratori — ruxsat", () => {
    expect(canDispatchPostToBranch(state("superadmin"))).toBe(true);
    expect(canDispatchPostToBranch(state("admin"))).toBe(true);
    expect(canDispatchPostToBranch(state("registrator", "HQ"))).toBe(true);
  });

  it.each(["REGIONAL", "HYBRID", "PICKUP"] as BranchType[])(
    "registrator/%s — rad (server doim 403 beradi)",
    (branchType) => {
      expect(canDispatchPostToBranch(state("registrator", branchType))).toBe(false);
    },
  );

  it("menejer (HQ ham), kuryer, market va noma'lum registrator — rad", () => {
    expect(canDispatchPostToBranch(state("manager", "HQ"))).toBe(false);
    expect(canDispatchPostToBranch(state("manager", "REGIONAL"))).toBe(false);
    expect(canDispatchPostToBranch(state("courier"))).toBe(false);
    expect(canDispatchPostToBranch(state("market"))).toBe(false);
    expect(canDispatchPostToBranch(state("registrator"))).toBe(false);
  });
});

describe("canViewNewPosts — «Yangi pochtalar» (GET post/new) faqat HQ xodimlari (anKpzwxk, backend #620)", () => {
  it("superadmin, admin va HQ registratori — ruxsat", () => {
    expect(canViewNewPosts(state("superadmin"))).toBe(true);
    expect(canViewNewPosts(state("admin"))).toBe(true);
    expect(canViewNewPosts(state("registrator", "HQ"))).toBe(true);
  });

  it.each(["REGIONAL", "HYBRID", "PICKUP"] as BranchType[])(
    "registrator/%s — rad (server 403 new_posts_hq_only)",
    (branchType) => {
      expect(canViewNewPosts(state("registrator", branchType))).toBe(false);
    },
  );

  it("filial turi noma'lum registrator — rad (fail-closed)", () => {
    expect(canViewNewPosts(state("registrator"))).toBe(false);
  });

  it("menejer (HQ ham — ega Q2 sukuti: o'z filiali ro'yxati), kuryer, market, logist — rad", () => {
    expect(canViewNewPosts(state("manager", "HQ"))).toBe(false);
    expect(canViewNewPosts(state("manager", "REGIONAL"))).toBe(false);
    expect(canViewNewPosts(state("courier"))).toBe(false);
    expect(canViewNewPosts(state("market"))).toBe(false);
    expect(canViewNewPosts(state("logist"))).toBe(false);
    expect(canViewNewPosts(state(null))).toBe(false);
  });
});

describe("noma'lum filial turi — xavfsiz tomonga yiqiladi", () => {
  it("qo'shimcha huquq bermaydi", () => {
    const unknown = state("manager");
    expect(canViewMails(unknown)).toBe(false);
    expect(canViewUsers(unknown)).toBe(false);
    expect(canViewPaymentsPage(unknown)).toBe(false);
    expect(canCreateOrders(unknown)).toBe(false);
    expect(canReceiveExternalOrders(unknown)).toBe(false);
  });

  it("bazaviy ko'rishni ham yopmaydi", () => {
    expect(canViewOrders(state("manager"))).toBe(true);
  });
});

describe("rol yo'q bo'lsa hech narsa ochilmaydi", () => {
  it("null rol barcha guardlarda rad etiladi", () => {
    const anonymous = state(null);
    for (const [name, predicate] of Object.entries(PREDICATES)) {
      expect(predicate(anonymous), name).toBe(false);
    }
  });
});

describe("logist (LG-1) — bosh sahifa o'zida, moliya yopiq (ega LG-S1)", () => {
  const logist = state("logist");

  it("admin bosh sahifasi predikatiga tushmaydi (`DashboardEntry` logistni o'z sahifasiga beradi)", () => {
    expect(canViewAdminDashboard(logist)).toBe(false);
  });

  it("moliya predikatlari — rad", () => {
    expect(canViewPaymentsPage(logist)).toBe(false);
    expect(canViewFinancialBalance(logist)).toBe(false);
  });
});

describe("canViewInvestorCabinet — investor kabineti (IN-1)", () => {
  it("faqat investor; boshqa har rol/filial va rolsiz holat — rad", () => {
    for (const [caseName, s] of CASES) {
      expect(canViewInvestorCabinet(s), caseName).toBe(caseName === "investor");
    }
    expect(canViewInvestorCabinet(state(null))).toBe(false);
  });

  it("investor admin bosh sahifasini, moliya va buyurtma bo'limlarini ko'rmaydi", () => {
    const investor = state("investor");
    for (const predicate of [canViewAdminDashboard, canViewPaymentsPage, canViewFinancialBalance, canViewOrders, canViewUsers]) {
      expect(predicate(investor)).toBe(false);
    }
  });
});

describe("canViewRegionStats — «Hududlar» (/regions; LG-3: logist)", () => {
  it("superadmin, admin, menejer (har filial turi), kuryer va logist — ha; market, registrator, market operatori, investor — yo'q", () => {
    const allowed = new Set(["superadmin", "admin", "courier", "logist"]);
    for (const [caseName, s] of CASES) {
      const want = allowed.has(caseName) || caseName.startsWith("manager/");
      expect(canViewRegionStats(s), caseName).toBe(want);
    }
    expect(canViewRegionStats(state(null))).toBe(false);
  });

  it("logist uchun «Hududlar» ochilsa ham moliya predikatlari yopiq qoladi (ega LG-S1)", () => {
    const logist = state("logist");
    expect(canViewRegionStats(logist)).toBe(true);
    for (const predicate of [canViewPaymentsPage, canViewFinancialBalance, canViewAdminDashboard]) {
      expect(predicate(logist)).toBe(false);
    }
  });
});

describe("canSearchOrderList — header qidiruvidagi buyurtmalar `GET /orders` dan (2026-12-19: logist ham)", () => {
  it("buyurtmalar sahifasi ochiq har rol va logist — ha; investor — yo'q", () => {
    for (const [caseName, s] of CASES) {
      expect(canSearchOrderList(s), caseName).toBe(canViewOrders(s) || caseName === "logist");
    }
    expect(canSearchOrderList(state("investor"))).toBe(false);
    expect(canSearchOrderList(state(null))).toBe(false);
  });

  it("logist qidiradi va tafsilotni ochadi (ega 2026-12-19, faqat ko'rish), ro'yxat unga yopiq (LG-4)", () => {
    const logist = state("logist");
    expect(canSearchOrderList(logist)).toBe(true);
    expect(canViewOrderDetail(logist)).toBe(true);
    expect(canViewOrders(logist)).toBe(false);
  });

  it("canViewOrderDetail — buyurtmalar sahifasi ochiq har rol va logist; investor va rolsiz — yo'q", () => {
    for (const [caseName, s] of CASES) {
      expect(canViewOrderDetail(s), caseName).toBe(canViewOrders(s) || caseName === "logist");
    }
    expect(canViewOrderDetail(state("investor"))).toBe(false);
    expect(canViewOrderDetail(state(null))).toBe(false);
  });
});

describe("market operatori (MO-2) — «Daromadim», moliya yopiq", () => {
  it("canViewMyEarnings — faqat market_operator; boshqa har rol/filial va rolsiz holat — rad", () => {
    for (const [caseName, s] of CASES) {
      expect(canViewMyEarnings(s), caseName).toBe(caseName === "market_operator");
    }
    expect(canViewMyEarnings(state(null))).toBe(false);
  });

  it("admin bosh sahifasiga tushmaydi (`DashboardEntry` — market bosh sahifasi operator rejimida); moliya va operatorlar yopiq", () => {
    const operator = state("market_operator");
    for (const predicate of [canViewAdminDashboard, canViewPaymentsPage, canViewFinancialBalance, canViewMarketOperators]) {
      expect(predicate(operator)).toBe(false);
    }
  });
});

describe("market operatori (MO-3) — o'z marketi buyurtmalari va «AI bilan» yaratish", () => {
  const operator = state("market_operator");

  it("buyurtmalar ro'yxati/tafsiloti va yaratish ochiq", () => {
    expect(canViewOrders(operator)).toBe(true);
    expect(canCreateOrders(operator)).toBe(true);
  });

  it("qabul, bekorlarni topshirish, pochta, jo'natish va paketlar — yopiq (operator faqat o'z marketi nomidan yaratadi)", () => {
    for (const predicate of [
      canReceiveExternalOrders,
      canHandoverCancelledToMarket,
      canViewMails,
      canViewDispatchPage,
      canViewBatchesPage,
      canViewReturnsPage,
      canViewCourierBulkPage,
    ]) {
      expect(predicate(operator)).toBe(false);
    }
  });
});

describe("canManageExpenseCategories — kassa xarajati kategoriyalari (Elchi Pochta №1)", () => {
  it("faqat superadmin (backend POST|PATCH|DELETE @Roles(SUPERADMIN)); admin va menejer — faqat tanlaydi", () => {
    for (const [caseName, s] of CASES) {
      expect(canManageExpenseCategories(s), caseName).toBe(caseName === "superadmin");
    }
    expect(canManageExpenseCategories(state(null))).toBe(false);
  });
});

describe("canManageDeliveryTariffs — «Yetkazish tariflari» (/delivery-tariffs, 47WFHzlx)", () => {
  it("faqat superadmin va admin; menejer (har filial turi), registrator va boshqa rollar — yo'q", () => {
    for (const [caseName, s] of CASES) {
      expect(canManageDeliveryTariffs(s), caseName).toBe(caseName === "superadmin" || caseName === "admin");
    }
    expect(canManageDeliveryTariffs(state(null))).toBe(false);
  });
});

describe("canCorrectPayments — to'lovni qaytarish va summasini tuzatish (T6 N2)", () => {
  it("faqat superadmin (backend reverse / correct-amount @Roles(SUPERADMIN)); admin, menejer, registrator — yo'q", () => {
    for (const [caseName, s] of CASES) {
      expect(canCorrectPayments(s), caseName).toBe(caseName === "superadmin");
    }
    expect(canCorrectPayments(state(null))).toBe(false);
  });
});

describe("canPaySalary / canPaySalaryByBank — «Maosh to'lash» (ega 2026-12-07)", () => {
  it("to'lash: superadmin, admin va menejer (har filial turi) — backend @Roles(SUPERADMIN, ADMIN, MANAGER)", () => {
    for (const [caseName, s] of CASES) {
      expect(canPaySalary(s), caseName).toBe(
        caseName === "superadmin" || caseName === "admin" || caseName.startsWith("manager/"),
      );
    }
    expect(canPaySalary(state(null))).toBe(false);
  });

  it("bank (kassasiz): faqat superadmin", () => {
    for (const [caseName, s] of CASES) {
      expect(canPaySalaryByBank(s), caseName).toBe(caseName === "superadmin");
    }
    expect(canPaySalaryByBank(state(null))).toBe(false);
  });
});


describe("warehouseStockWritable — ombor kirimi va inventarizatsiyasi (ega 2026-12-16)", () => {
  const withBranch = (role: string, user: Record<string, unknown>): RootState =>
    ({ role: { role }, user: { user } }) as unknown as RootState;
  const samarqand = { branchId: "11" };
  const hq = { branchId: "1" };

  it("superadmin va admin — hamma omborlar", () => {
    for (const role of ["superadmin", "admin"]) {
      expect(warehouseStockWriteScope(state(role)), role).toBe(WAREHOUSE_WRITE_ALL);
      expect(warehouseStockWritable(samarqand)(state(role)), role).toBe(true);
      expect(warehouseStockWritable(hq)(state(role)), role).toBe(true);
    }
  });

  it("registrator — faqat o'z filiali ombori (branch_id ham, branch.id ham)", () => {
    const hqRegistrator = withBranch("registrator", { branch: { id: 1, type: "HQ" } });
    expect(warehouseStockWriteScope(hqRegistrator)).toBe("1");
    expect(warehouseStockWritable(hq)(hqRegistrator)).toBe(true);
    expect(warehouseStockWritable(samarqand)(hqRegistrator)).toBe(false);

    const regional = withBranch("registrator", { branch_id: "11" });
    expect(warehouseStockWritable(samarqand)(regional)).toBe(true);
    expect(warehouseStockWritable(hq)(regional)).toBe(false);
  });

  it("filiali noma'lum registrator, ombor yuklanmagan yoki boshqa rollar — yozish yo'q", () => {
    expect(warehouseStockWriteScope(state("registrator"))).toBeNull();
    expect(warehouseStockWritable(samarqand)(state("registrator"))).toBe(false);
    expect(warehouseStockWritable(undefined)(withBranch("registrator", { branch_id: "11" }))).toBe(false);
    for (const [caseName, s] of CASES) {
      if (caseName === "superadmin" || caseName === "admin") continue;
      expect(warehouseStockWritable(samarqand)(s), caseName).toBe(false);
    }
    // Menejer o'z filiali omborini ham faqat ko'radi (ega qarori 10).
    expect(warehouseStockWritable(samarqand)(withBranch("manager", { branch_id: "11", branch: { type: "REGIONAL" } }))).toBe(false);
  });

  it("ombor ochish, to'xtatish, chegara — registratorga ochilmaydi", () => {
    expect(canManageWarehouses(withBranch("registrator", { branch_id: "11" }))).toBe(false);
  });
});
