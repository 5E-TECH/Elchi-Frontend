import { describe, expect, it } from "vitest";
import i18n from "../../../i18n";
import ruPayments from "../../../locales/ru/payments.json";
import enPayments from "../../../locales/en/payments.json";
import {
  getCashboxTypeLabel,
  getPaymentMethodLabel,
  getPaymentSourceTitle,
  getPaymentSourceTypeLabel,
  getViewerOperationType,
  showsPaymentMethod,
} from "./paymentSourceType";

describe("getPaymentSourceTypeLabel", () => {
  const translate = (key: string) =>
    ({
      courierToBranchTransfer: "Kuryerdan filialga o'tkazma",
      hqToMarketTransfer: "HQdan marketga o'tkazma",
      branchToMainSource: "Filialdan HQga o'tkazma",
    })[key] ?? key;

  it("known source type uchun tarjima qaytaradi", () => {
    expect(getPaymentSourceTypeLabel("courier_payment", translate)).toBe(
      "Kuryerdan filialga o'tkazma",
    );
    expect(getPaymentSourceTypeLabel("market_payment", translate)).toBe(
      "HQdan marketga o'tkazma",
    );
    expect(getPaymentSourceTypeLabel("branch_to_main", translate)).toBe(
      "Filialdan HQga o'tkazma",
    );
  });

  it("unknown source type ni o'qiladigan formatga o'tkazadi", () => {
    expect(getPaymentSourceTypeLabel("new_backend_source")).toBe(
      "New Backend Source",
    );
  });
});


describe("v2 kassa tarixi yorliqlari (maket matnlari)", () => {
  const t = (key: string) => i18n.t(key, { ns: "payments", lng: "uz" });

  it("getPaymentSourceTitle: ko'ruvchiga qarab maketdagi nom", () => {
    expect(getPaymentSourceTitle("courier_payment", t, { role: "superadmin", cashboxType: "main" })).toBe("Kuryer to'lovi");
    expect(getPaymentSourceTitle("courier_payment", t, { role: "admin", cashboxType: "couriers" })).toBe("Kuryer to'lovi");
    // Filial kassasidagi kuryer o'tkazmasi — superadminda ham «Kuryerdan filialga o'tkazma» (cash-detail-branch).
    expect(getPaymentSourceTitle("courier_payment", t, { role: "superadmin", cashboxType: "branch" })).toBe(
      "Kuryerdan filialga o'tkazma",
    );
    expect(getPaymentSourceTitle("courier_payment", t, { role: "manager" })).toBe("Kuryerdan filialga o'tkazma");
    expect(getPaymentSourceTitle("courier_payment", t, { role: "courier" })).toBe("Kuryerdan filialga o'tkazma");
    expect(getPaymentSourceTitle("market_payment", t, { role: "market" })).toBe("Bosh ofisdan marketga o'tkazma");
    expect(getPaymentSourceTitle("market_payment", t, { role: "superadmin" })).toBe("Market to'lovi");
    expect(getPaymentSourceTitle("branch_to_main", t)).toBe("Filialdan bosh ofisga o'tkazma");
    // 2026-11-11: filial pulni HQ'ga bermay marketga o'tkazgan — `branch_to_main` + `click_to_market`.
    expect(getPaymentSourceTitle("branch_to_main", t, { role: "superadmin", paymentMethod: "click_to_market" })).toBe(
      "Filialdan marketga o'tkazma",
    );
    expect(getPaymentSourceTitle("branch_to_main", t, { role: "manager", paymentMethod: "click_to_market" })).toBe(
      "Filialdan marketga o'tkazma",
    );
    expect(getPaymentSourceTitle("branch_to_main", t, { role: "superadmin", paymentMethod: "cash" })).toBe(
      "Filialdan bosh ofisga o'tkazma",
    );
    expect(getPaymentSourceTitle("market_payment", t, { role: "superadmin", paymentMethod: "click_to_market" })).toBe(
      "Market to'lovi",
    );
    expect(getPaymentSourceTitle("correction", t)).toBe("Tuzatish");
    expect(getPaymentSourceTitle("sell", t)).toBe("Sotuv");
    expect(getPaymentSourceTitle("new_backend_source", t)).toBe("New Backend Source");
    expect(getPaymentSourceTitle("", t)).toBe("—");
    expect(getPaymentSourceTitle(null, t)).toBe("—");
  });

  it("T6: teskari yozuv (payment_reversal) — «To'lovni qaytarish», uchala tilda (inglizcha «Payment Reversal» emas)", () => {
    // ru/en to'plamlari testda yuklanmaydi (dangasa) — kalit fayldan to'g'ridan-to'g'ri o'qiladi.
    const fromBundle = (bundle: object) => (key: string) =>
      String(key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], bundle) ?? key);
    expect(getPaymentSourceTitle("payment_reversal", t, { role: "superadmin", cashboxType: "main" })).toBe(
      "To'lovni qaytarish",
    );
    expect(getPaymentSourceTitle("payment_reversal", t, { role: "market" })).toBe("To'lovni qaytarish");
    expect(getPaymentSourceTitle("payment_reversal", fromBundle(ruPayments))).toBe("Отмена платежа");
    expect(getPaymentSourceTitle("payment_reversal", fromBundle(enPayments))).toBe("Payment reversal");
    expect(getPaymentSourceTypeLabel("payment_reversal", t)).toBe("To'lovni qaytarish");
    expect(getPaymentSourceTypeLabel("payment_reversal", fromBundle(ruPayments))).toBe("Отмена платежа");
    // Teskari yozuv o'z yo'nalishida (market ko'ruvchisi uchun faqat `market_payment` almashadi).
    expect(getViewerOperationType({ operation_type: "income", source_type: "payment_reversal" }, "market")).toBe("income");
  });

  it("AI hamyon (backend #842): ai_fee — «AI xizmati», ai_balance_transfer — «AI balansidan o'tkazma», uchala tilda", () => {
    const fromBundle = (bundle: object) => (key: string) =>
      String(key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], bundle) ?? key);
    expect(getPaymentSourceTitle("ai_fee", t, { role: "market" })).toBe("AI xizmati");
    expect(getPaymentSourceTitle("ai_balance_transfer", t, { role: "superadmin" })).toBe("AI balansidan o'tkazma");
    expect(getPaymentSourceTitle("ai_fee", fromBundle(ruPayments))).toBe("Услуга AI");
    expect(getPaymentSourceTitle("ai_balance_transfer", fromBundle(enPayments))).toBe("AI balance transfer");
    expect(getPaymentSourceTypeLabel("ai_fee", t)).toBe("AI xizmati");
    expect(getPaymentSourceTypeLabel("ai_balance_transfer", fromBundle(ruPayments))).toBe("Перевод с баланса AI");
  });

  it("getPaymentMethodLabel: naqd, o'tkazma, marketga o'tkazma, payme, noma'lum", () => {
    expect(getPaymentMethodLabel("cash", t)).toBe("Naqd");
    expect(getPaymentMethodLabel("click", t)).toBe("O'tkazma");
    expect(getPaymentMethodLabel("card", t)).toBe("O'tkazma");
    expect(getPaymentMethodLabel("transfer", t)).toBe("O'tkazma");
    expect(getPaymentMethodLabel("click_to_market", t)).toBe("Marketga o'tkazma");
    expect(getPaymentMethodLabel("payme", t)).toBe("Payme");
    expect(getPaymentMethodLabel("uzcard", t)).toBe("uzcard");
    expect(getPaymentMethodLabel(undefined, t)).toBe("—");
  });

  it("getCashboxTypeLabel: kassa turlari; menejer uchun filial kassasi — «Asosiy kassa»", () => {
    expect(getCashboxTypeLabel("main", t)).toBe("Asosiy kassa");
    expect(getCashboxTypeLabel("couriers", t)).toBe("Kuryer kassasi");
    expect(getCashboxTypeLabel("courier", t)).toBe("Kuryer kassasi");
    expect(getCashboxTypeLabel("markets", t)).toBe("Market kassasi");
    expect(getCashboxTypeLabel("branch", t)).toBe("Filial kassasi");
    expect(getCashboxTypeLabel("branch", t, "manager")).toBe("Asosiy kassa");
    expect(getCashboxTypeLabel("", t)).toBe("—");
  });

  it("getViewerOperationType (D2): market o'z kassasida HQ → market o'tkazmasini chiqim ko'radi", () => {
    expect(getViewerOperationType({ operation_type: "income", source_type: "market_payment" }, "market")).toBe("expense");
    expect(getViewerOperationType({ operation_type: "expense", source_type: "market_payment" }, "market")).toBe("expense");
    expect(getViewerOperationType({ operation_type: "income", source_type: "market_payment" }, "superadmin")).toBe("income");
    expect(getViewerOperationType({ operation_type: "expense", source_type: "market_payment" }, "admin")).toBe("expense");
    expect(getViewerOperationType({ operation_type: "income", source_type: "sell" }, "market")).toBe("income");
    expect(getViewerOperationType({ operation_type: "weird" }, "market")).toBeNull();
    expect(getViewerOperationType(null, "market")).toBeNull();
  });
});

describe("showsPaymentMethod — P0 63HO6cBU (filial kassasi bitta jami; ega Q2 — usul menejerga ham ko'rinadi)", () => {
  it("superadmin/admin: har doim ko'rsatiladi (filial qatorida ham)", () => {
    for (const role of ["superadmin", "admin", "SUPERADMIN"]) {
      expect(showsPaymentMethod("branch", role)).toBe(true);
      expect(showsPaymentMethod("main", role)).toBe(true);
      expect(showsPaymentMethod(undefined, role)).toBe(true);
    }
  });

  it("menejer va registrator (ega Q2): filial kassasi qatorida ham ko'rinadi", () => {
    for (const role of ["manager", "registrator"]) {
      expect(showsPaymentMethod("branch", role)).toBe(true);
      expect(showsPaymentMethod("branches", role)).toBe(true);
      expect(showsPaymentMethod(null, role)).toBe(true);
      expect(showsPaymentMethod("couriers", role)).toBe(true);
    }
  });

  it("kuryer: filial qatorida yo'q (backend ham yashiradi), o'z kassasida bor", () => {
    expect(showsPaymentMethod("branch", "courier")).toBe(false);
    expect(showsPaymentMethod("couriers", "courier")).toBe(true);
    expect(showsPaymentMethod(undefined, "courier")).toBe(true);
  });
});

describe("getPaymentSourceTitle — P0 63HO6cBU: filial oyog'ida usul yashirilgan (A-2)", () => {
  const t = (key: string) => i18n.t(key, { ns: "payments", lng: "uz" });

  it("menejer / kuryer / registrator: branch_leg + usul null — umumiy «Filialdan o'tkazma» (HQ'ga deb aytilmaydi)", () => {
    for (const role of ["manager", "courier", "registrator"]) {
      expect(
        getPaymentSourceTitle("branch_to_main", t, { role, cashboxType: "branch", paymentMethod: null, branchLeg: true }),
      ).toBe("Filialdan o'tkazma");
    }
  });

  it("usul kelgan (eski backend yoki SA/A) — manzil aniq: «Filialdan marketga» / «Filialdan HQ'ga»", () => {
    expect(
      getPaymentSourceTitle("branch_to_main", t, { role: "manager", paymentMethod: "click_to_market", branchLeg: true }),
    ).toBe("Filialdan marketga o'tkazma");
    expect(getPaymentSourceTitle("branch_to_main", t, { role: "manager", paymentMethod: "cash", branchLeg: true })).toBe(
      "Filialdan bosh ofisga o'tkazma",
    );
    expect(getPaymentSourceTitle("branch_to_main", t, { role: "superadmin", paymentMethod: null, branchLeg: true })).toBe(
      "Filialdan bosh ofisga o'tkazma",
    );
    // branch_leg belgisi yo'q (eski backend) — avvalgidek.
    expect(getPaymentSourceTitle("branch_to_main", t, { role: "manager", paymentMethod: null })).toBe(
      "Filialdan bosh ofisga o'tkazma",
    );
  });
});
