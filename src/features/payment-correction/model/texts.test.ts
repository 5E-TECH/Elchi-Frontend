import { beforeAll, describe, expect, it } from "vitest";
import i18n from "../../../i18n";
import { buildCorrectionTarget, type CorrectionTarget } from "./target";
import { createCorrectionTexts } from "./texts";

/**
 * T6 N2 — oyna, tasdiq va xabar matnlari maketdan aynan (`superadmin-payments-history-reverse-{dialog,confirm}`,
 * `-correct-amount-{dialog,confirm}`, `-detail-dialog-{correctable,locked}`): to'lov turi × amal × yo'nalish × usul;
 * tomonlar `correctable.transfer` dan, nom yo'q — umumiy so'z, `transfer` yo'q — umumiy jumla. Pul va sana bo'linmaydi
 * (U+00A0) — solishtirishda oddiy bo'shliqqa qaytariladi.
 */

const plain = <T,>(value: T): T =>
  (typeof value === "string"
    ? value.replace(/\u00a0/g, " ")
    : Array.isArray(value)
      ? value.map(plain)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key, plain(child)]))
        : value) as T;

const uz = () => createCorrectionTexts(i18n.getFixedT("uz", "payments"), "uz");

const courierTransfer = {
  kind: "courier_payment",
  payment_method: "cash",
  amount: 1850000,
  receiver: { cashbox_type: "main", branch_id: null, name: null },
  courier: { id: "301", name: "Jasur Tursunov" },
  market: null,
};
const marketTransfer = {
  kind: "market_payment",
  payment_method: "click",
  amount: 2400000,
  receiver: { cashbox_type: "main", branch_id: null, name: null },
  courier: null,
  market: { id: "77", name: "Baraka Shop" },
};

const make = (
  transfer: unknown,
  extra: Partial<{ id: string; amount: number; title: string; createdAt: string; paymentMethod: string }> = {},
): CorrectionTarget =>
  buildCorrectionTarget({
    id: extra.id ?? "4512",
    amount: extra.amount ?? 1850000,
    title: extra.title ?? "Kuryer to'lovi",
    createdAt: extra.createdAt ?? "2026-10-07T09:32:00.000Z",
    paymentMethod: extra.paymentMethod ?? "cash",
    correctable: {
      allowed: true,
      deadline: "2026-11-07T08:05:00.000Z",
      window_days: 30,
      root_history_id: extra.id ?? "4512",
      transfer,
    },
  })!;

describe("«To'lovni qaytarish» — kuryer to'lovi → asosiy kassa, naqd (maketning asosiy holati)", () => {
  it("oyna: sarlavha, tavsif, xulosa, izoh", () => {
    const texts = uz().reverse(make(courierTransfer));
    expect(plain(texts.title)).toBe("To'lovni qaytarish");
    expect(plain(texts.description)).toBe("#4512 · Kuryer to'lovi · 07.10.2026, 14:32");
    expect(texts.description).toContain("07.10.2026,\u00a014:32");
    expect(texts.amountLabel).toBe("Qaytariladigan to'lov");
    expect(texts.methodBadge).toBe("Naqd");
    expect(texts.transfer).toEqual({
      from: { title: "Kuryer kassasi", meta: "Jasur Tursunov" },
      to: { title: "Asosiy kassa" },
    });
    expect(texts.note).toBe(
      "Pul teskari yo'nalishda qaytadi: asosiy kassadan Jasur Tursunov kassasiga. Asl yozuv o'chirilmaydi — teskari yozuv qo'shiladi.",
    );
    expect([texts.cancelLabel, texts.continueLabel]).toEqual(["Bekor qilish", "Davom etish"]);
  });

  it("«Sabab»: bo'sh — «Kamida 5 ta belgi» + «0 / 500»; qisqa (tark etilgach) — xato; to'g'ri — kim ko'radi", () => {
    const texts = uz().reverse(make(courierTransfer));
    expect(texts.reasonField("", false)).toMatchObject({
      label: "Sabab",
      placeholder: "Nima uchun qaytaryapsiz?",
      hint: "Kamida 5 ta belgi",
      error: undefined,
      counter: "0 / 500",
      maxLength: 500,
      valid: false,
    });
    expect(texts.reasonField("Xato", false).error).toBeUndefined();
    expect(texts.reasonField("Xato", true)).toMatchObject({ error: "Kamida 5 ta belgi yozing", counter: "4 / 500" });
    expect(texts.reasonField("Kuryer pulni bermagan — xato bosilgan", true)).toMatchObject({
      hint: "Jurnalga yoziladi; kuryer ilovada ko'radi, Telegram xabariga kirmaydi",
      error: undefined,
      valid: true,
    });
  });

  it("tasdiq: teskari yo'nalish, oqibatlar (maketdagi 4 qator), «qaytarib bo'lmaydi», tugmalar", () => {
    const { confirm } = uz().reverse(make(courierTransfer));
    expect(confirm.title).toBe("To'lovni qaytarishni tasdiqlang");
    expect(plain(confirm.description)).toBe("#4512 · Kuryer to'lovi · 07.10.2026, 14:32");
    expect(confirm.transfer).toEqual({
      from: { title: "Asosiy kassa", label: undefined },
      to: { title: "Kuryer kassasi", meta: "Jasur Tursunov", label: undefined },
    });
    expect(plain(confirm.consequences.map((item) => item.text))).toEqual([
      "Asosiy kassadan 1 850 000 so'm naqd chiqim yoziladi — joriy smenaga",
      "Jasur Tursunov kassasiga 1 850 000 so'm qaytadi — u pulni yana topshirishi kerak bo'ladi",
      "Kuryerga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham. Sabab faqat ilovada ko'rinadi",
      "Asl yozuv o'chirilmaydi — ro'yxatda «Qaytarildi» va «Teskari yozuv» bo'lib qoladi",
    ]);
    expect(confirm.consequences.map((item) => item.icon.displayName)).toEqual(["Wallet", "Truck", "Bell", "History"]);
    expect(confirm.consequences[0].text).toContain("1\u00a0850\u00a0000\u00a0so'm");
    expect(confirm).toMatchObject({
      irreversible: "Qaytarishni bekor qilib bo'lmaydi.",
      cancelLabel: "Orqaga",
      confirmLabel: "Qaytarish",
      loadingLabel: "Qaytarilmoqda…",
      reasonLabel: "Sabab",
    });
  });

  it("xabar: «To'lov qaytarildi» — «1 850 000 so'm Jasur Tursunov kassasiga qaytdi. Kuryerga xabar yuborildi.»", () => {
    expect(plain(uz().reverse(make(courierTransfer)).toast)).toEqual({
      title: "To'lov qaytarildi",
      description: "1 850 000 so'm Jasur Tursunov kassasiga qaytdi. Kuryerga xabar yuborildi.",
    });
  });
});

describe("«To'lovni qaytarish» — boshqa turlar", () => {
  it("marketga to'lov (#4498 · Baraka Shop, O'tkazma): izoh, yo'nalish, oqibatlar (+ tarix qatori)", () => {
    const texts = uz().reverse(make(marketTransfer, { id: "4498", amount: 2400000, title: "Market to'lovi" }));
    expect(texts.methodBadge).toBe("O'tkazma");
    expect(texts.transfer).toEqual({
      from: { title: "Asosiy kassa" },
      to: { title: "Market kassasi", meta: "Baraka Shop" },
    });
    expect(plain(texts.note)).toBe("Pul asosiy kassaga qaytadi, Baraka Shopga berilishi kerak summa 2 400 000 so'mga ortadi.");
    expect(plain(texts.confirm.consequences.map((item) => item.text))).toEqual([
      "Asosiy kassaga 2 400 000 so'm qaytadi",
      "Baraka Shopga berilishi kerak summa 2 400 000 so'mga ortadi",
      "Oxirgi to'langan buyurtmalar «Qisman to'langan» yoki «Sotilgan» holatiga qaytadi",
      "Market egasiga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham. Sabab faqat ilovada ko'rinadi",
      "Asl yozuv o'chirilmaydi — ro'yxatda «Qaytarildi» va «Teskari yozuv» bo'lib qoladi",
    ]);
    expect(texts.reasonField("Marketga ikki marta to'langan", true).hint).toBe(
      "Jurnalga yoziladi; market ilovada ko'radi, Telegram xabariga kirmaydi",
    );
    expect(plain(texts.toast.description)).toBe(
      "Baraka Shopga berilishi kerak summa 2 400 000 so'mga ortdi. Marketga xabar yuborildi.",
    );
  });

  it("kuryerdan marketga o'tkazma (click_to_market): izoh maketdagidek, asosiy kassa o'zgarmaydi", () => {
    const texts = uz().reverse(
      make(
        {
          ...courierTransfer,
          payment_method: "click_to_market",
          amount: 1200000,
          courier: { id: "302", name: "Rustam Qosimov" },
          market: { id: "77", name: "Baraka Shop" },
        },
        { amount: 1200000 },
      ),
    );
    expect(texts.methodBadge).toBe("O'tkazma");
    expect(texts.transfer).toEqual({
      from: { title: "Kuryer kassasi", meta: "Rustam Qosimov" },
      to: { title: "Market kassasi", meta: "Baraka Shop" },
    });
    expect(plain(texts.note)).toBe(
      "Rustam Qosimov kassasiga 1 200 000 so'm qaytadi, Baraka Shopga berilishi kerak summa ham shuncha ortadi; asosiy kassa o'zgarmaydi.",
    );
    expect(texts.reasonField("Marketga xato o'tkazilgan", true).hint).toBe(
      "Jurnalga yoziladi; kuryer va market ilovada ko'radi, Telegram xabariga kirmaydi",
    );
    expect(texts.confirm.consequences.map((item) => item.icon.displayName)).toEqual(["Truck", "Store", "Wallet", "Bell", "History"]);
  });

  it("filial kuryeri (Urgut filiali): filial kassasidan chiqim, kuryer va filial boshlig'iga xabar", () => {
    const texts = uz().reverse(
      make({ ...courierTransfer, receiver: { cashbox_type: "branch", branch_id: "15", name: "Urgut filiali" } }),
    );
    expect(texts.transfer?.to).toEqual({ title: "Filial kassasi", meta: "Urgut filiali" });
    expect(texts.note).toBe(
      "Pul teskari yo'nalishda qaytadi: Urgut filiali kassasidan Jasur Tursunov kassasiga. Asl yozuv o'chirilmaydi — teskari yozuv qo'shiladi.",
    );
    expect(plain(texts.confirm.consequences.slice(0, 3).map((item) => item.text))).toEqual([
      "Urgut filiali kassasidan chiqim yoziladi",
      "Jasur Tursunov kassasiga 1 850 000 so'm qaytadi — u pulni yana topshirishi kerak bo'ladi",
      "Kuryerga va filial boshlig'iga xabar boradi",
    ]);
    expect(texts.confirm.consequences[0].icon.displayName).toBe("Building2");
  });

  it("nom kelmagan (fail-open): umumiy so'z, gap boshida bosh harf; nom o'ylab topilmaydi", () => {
    const texts = uz().reverse(
      make({
        ...courierTransfer,
        payment_method: "click_to_market",
        courier: { id: "302", name: null },
        market: { id: "77", name: null },
        receiver: { cashbox_type: "main", branch_id: null, name: null },
      }),
    );
    expect(texts.transfer).toEqual({ from: { title: "Kuryer kassasi" }, to: { title: "Market kassasi" } });
    expect(plain(texts.note)).toBe(
      "Kuryer kassasiga 1 850 000 so'm qaytadi, marketga berilishi kerak summa ham shuncha ortadi; asosiy kassa o'zgarmaydi.",
    );
    const branch = uz().reverse(
      make({ ...courierTransfer, courier: { id: "301", name: null }, receiver: { cashbox_type: "branch", branch_id: "15", name: null } }),
    );
    expect(branch.note).toBe(
      "Pul teskari yo'nalishda qaytadi: filial kassasidan kuryer kassasiga. Asl yozuv o'chirilmaydi — teskari yozuv qo'shiladi.",
    );
    expect(branch.confirm.consequences[0].text).toBe("Filial kassasidan chiqim yoziladi");
  });

  it("`transfer` yo'q (eski backend): umumiy matn, qayerdan → qayerga yo'q, sarlavha — tafsilotdagi", () => {
    const texts = uz().reverse(make(undefined, { title: "Kuryerdan filialga o'tkazma" }));
    expect(texts.transfer).toBeUndefined();
    expect(texts.confirm.transfer).toBeUndefined();
    expect(plain(texts.description)).toBe("#4512 · Kuryerdan filialga o'tkazma · 07.10.2026, 14:32");
    expect(texts.note).toBe("Pul teskari yo'nalishda qaytadi. Asl yozuv o'chirilmaydi — teskari yozuv qo'shiladi.");
    expect(texts.methodBadge).toBe("Naqd");
    expect(texts.reasonField("Kuryer pulni bermagan", true).hint).toBe("Jurnalga yoziladi, Telegram xabariga kirmaydi");
    expect(plain(texts.confirm.consequences.map((item) => item.text))).toEqual([
      "Pul kassalarga teskari yo'nalishda qaytadi — joriy smenaga",
      "To'lov tomonlariga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham. Sabab faqat ilovada ko'rinadi",
      "Asl yozuv o'chirilmaydi — ro'yxatda «Qaytarildi» va «Teskari yozuv» bo'lib qoladi",
    ]);
    expect(plain(texts.toast.description)).toBe("#4512: 1 850 000 so'm teskari yo'nalishda qaytdi.");
  });
});

describe("«Summani tahrirlash»", () => {
  const market = () => make(marketTransfer, { id: "4498", amount: 2400000, title: "Market to'lovi", createdAt: "2026-10-07T08:05:00.000Z" });

  it("oyna: tavsif kontragent bilan, joriy summa, «To'g'ri summa», maydon xatolari", () => {
    const texts = uz().correct(market(), null);
    expect(texts.title).toBe("Summani tahrirlash");
    expect(plain(texts.description)).toBe("#4498 · Market to'lovi · Baraka Shop · 07.10.2026, 13:05");
    expect(texts.amountLabel).toBe("Joriy summa");
    expect(texts.newAmountLabel).toBe("To'g'ri summa");
    expect(texts.newAmountHint).toBe("0 dan katta va joriy summadan farqli");
    expect(texts.amountErrors.zero).toBe("0 dan katta summa kiriting");
    expect(texts.amountErrors.same).toBe("Yangi summa joriy summa bilan bir xil");
    expect(plain(texts.amountErrors.exceeds(7220000))).toBe("Ko'pi bilan 7 220 000 so'm");
    expect(texts.amountErrors.exceeds(null)).toBe("Summa chegaradan oshdi");
    expect(texts.diffText).toBeNull();
    expect(texts.reasonField("", false).placeholder).toBe("Nima uchun tahrirlayapsiz?");
    expect(texts.toast).toBeNull();
  });

  it("market, kamaydi 2 400 000 → 2 000 000: «Farq», izoh, tasdiq qatorlari, oqibatlar, eslatma, xabar", () => {
    const texts = uz().correct(market(), 2000000);
    expect(plain(texts.diffText)).toBe("−400 000 so'm");
    expect(plain(texts.diffLine)).toBe(
      "Asosiy kassaga 400 000 so'm qaytadi, Baraka Shopga berilishi kerak summa 400 000 so'mga ortadi",
    );
    expect(texts.confirm.title).toBe("Summani tahrirlashni tasdiqlang");
    expect(texts.confirm.description).toBe("#4498 · Market to'lovi · Baraka Shop");
    expect(plain(texts.confirm.rows)).toEqual({
      currentLabel: "Joriy summa",
      current: "2 400 000 so'm",
      nextLabel: "To'g'ri summa",
      next: "2 000 000 so'm",
      diffLabel: "Farq",
      diff: "−400 000 so'm",
      reasonLabel: "Sabab",
    });
    expect(plain(texts.confirm.consequences.map((item) => item.text))).toEqual([
      "Asosiy kassaga 400 000 so'm qaytadi — joriy smenaga",
      "Baraka Shopga berilishi kerak summa 400 000 so'mga ortadi; oxirgi to'langan buyurtmalar qayta hisoblanadi",
      "Asl yozuv o'chirilmaydi: teskari yozuv (+2 400 000 so'm) va yangi to'lov (−2 000 000 so'm) qo'shiladi",
      "Market egasiga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham. Sabab faqat ilovada ko'rinadi",
    ]);
    expect(texts.confirm.consequences.map((item) => item.icon.displayName)).toEqual(["Wallet", "Store", "History", "Bell"]);
    expect(plain(texts.confirm.note)).toBe("Kerak bo'lsa, yangi to'lovni 07.11.2026, 13:05 gacha yana tuzatish mumkin.");
    expect(texts.confirm).toMatchObject({ cancelLabel: "Orqaga", confirmLabel: "Tahrirlash", loadingLabel: "Saqlanmoqda…" });
    expect(plain(texts.toast)).toEqual({
      title: "Summa tuzatildi",
      description: "#4498: 2 400 000 → 2 000 000 so'm. Marketga xabar yuborildi.",
    });
  });

  it("market, oshdi: «+200 000 so'm», izoh va oqibatlar (maket «Summa oshirilsa»)", () => {
    const texts = uz().correct(market(), 2600000);
    expect(plain(texts.diffText)).toBe("+200 000 so'm");
    expect(plain(texts.diffLine)).toBe(
      "Asosiy kassadan yana 200 000 so'm chiqadi, Baraka Shopga berilishi kerak summa 200 000 so'mga kamayadi",
    );
    const big = uz().correct(market(), 20000000);
    expect(plain(big.confirm.consequences.map((item) => item.text)).slice(0, 3)).toEqual([
      "Asosiy kassadan yana 17 600 000 so'm chiqadi — joriy smenaga",
      "Baraka Shopga berilishi kerak summa 17 600 000 so'mga kamayadi; oxirgi to'langan buyurtmalar qayta hisoblanadi",
      "Asl yozuv o'chirilmaydi: teskari yozuv (+2 400 000 so'm) va yangi to'lov (−20 000 000 so'm) qo'shiladi",
    ]);
  });

  it("kuryer to'lovi 500 000 → 50 000 (maket): izoh, oqibatlar, xabar", () => {
    const texts = uz().correct(make({ ...courierTransfer, amount: 500000 }, { id: "4470", amount: 500000 }), 50000);
    expect(plain(texts.diffLine)).toBe("Jasur Tursunov kassasiga 450 000 so'm qaytadi, asosiy kassadan 450 000 so'm chiqadi");
    expect(plain(texts.confirm.consequences.map((item) => item.text))).toEqual([
      "Jasur Tursunov kassasiga 450 000 so'm qaytadi",
      "Asosiy kassadan 450 000 so'm naqd chiqadi",
      "Asl yozuv o'chirilmaydi: teskari yozuv (−500 000 so'm) va yangi to'lov (+50 000 so'm) qo'shiladi",
      "Kuryerga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham",
    ]);
    expect(plain(texts.toast?.description)).toBe("#4470: 500 000 → 50 000 so'm. Kuryerga xabar yuborildi.");
  });

  it("kuryer to'lovi oshdi (maket yo'q — taklif) va filial qabul qilgan", () => {
    const up = uz().correct(make({ ...courierTransfer, amount: 500000 }, { amount: 500000 }), 600000);
    expect(plain(up.diffLine)).toBe("Jasur Tursunov kassasidan yana 100 000 so'm chiqadi, asosiy kassaga 100 000 so'm kiradi");
    const branch = uz().correct(
      make({ ...courierTransfer, amount: 500000, receiver: { cashbox_type: "branch", branch_id: "15", name: "Urgut filiali" } }, { amount: 500000 }),
      400000,
    );
    expect(plain(branch.diffLine)).toBe("Jasur Tursunov kassasiga 100 000 so'm qaytadi, Urgut filiali kassasidan 100 000 so'm chiqadi");
    expect(plain(branch.confirm.consequences.map((item) => item.text))[1]).toBe("Urgut filiali kassasidan 100 000 so'm chiqadi");
  });

  it("`transfer` yo'q: «Farq» bor, izoh yo'q; oqibatlar umumiy", () => {
    const texts = uz().correct(make(undefined, { title: "Kuryer to'lovi" }), 1500000);
    expect(plain(texts.diffText)).toBe("−350 000 so'm");
    expect(texts.diffLine).toBeNull();
    expect(texts.confirm.consequences.map((item) => item.icon.displayName)).toEqual(["History", "Bell"]);
    expect(plain(texts.toast?.description)).toBe("#4512: 1 850 000 → 1 500 000 so'm.");
  });
});

describe("2026-11-26 — filial ishtirokidagi to'lovni qaytarish (A, B, C)", () => {
  const branch = { cashbox_type: "branch", branch_id: "15", name: "Urgut filiali" };
  const market = { id: "77", name: "Baraka Shop" };

  it("B — filial kassasidan marketga: «Filial kassasi → Market», pul filialga qaytadi, menejer ham xabar oladi", () => {
    const texts = uz().reverse(
      make({ kind: "market_payment", variant: "market_branch", payment_method: "cash", amount: 200000, receiver: branch, courier: null, market }),
    );
    expect(texts.transfer).toEqual({
      from: { title: "Filial kassasi", meta: "Urgut filiali" },
      to: { title: "Market kassasi", meta: "Baraka Shop" },
    });
    expect(plain(texts.note)).toBe("Pul Urgut filiali kassasiga qaytadi, Baraka Shopga berilishi kerak summa 200 000 so'mga ortadi.");
    expect(plain(texts.confirm.consequences.map((item) => item.text))).toEqual([
      "Urgut filiali kassasiga 200 000 so'm qaytadi",
      "Baraka Shopga berilishi kerak summa 200 000 so'mga ortadi",
      "Oxirgi to'langan buyurtmalar «Qisman to'langan» yoki «Sotilgan» holatiga qaytadi",
      "Market egasi va filial menejeriga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham. Sabab faqat ilovada ko'rinadi",
      "Asl yozuv o'chirilmaydi — ro'yxatda «Qaytarildi» va «Teskari yozuv» bo'lib qoladi",
    ]);
    expect(texts.confirm.transfer?.to.title).toBe("Filial kassasi");
    expect(plain(texts.toast.description)).toBe("200 000 so'm Urgut filiali kassasiga qaytdi. Market va filial menejeriga xabar yuborildi.");
    expect(texts.reasonField("", false).hint).toBe("Kamida 5 ta belgi");
    expect(texts.reasonField("Xato summa", false).hint).toBe(
      "Jurnalga yoziladi; market va filial menejeri ilovada ko'radi, Telegram xabariga kirmaydi",
    );
  });

  it("A — «Marketga o'tkazma» filial orqali: kuryerga qaytadi, filial kassasi o'zgarmaydi, uchalasiga xabar", () => {
    const texts = uz().reverse(
      make({
        kind: "courier_payment",
        variant: "courier_click_branch",
        payment_method: "click_to_market",
        amount: 300000,
        receiver: branch,
        courier: { id: "209", name: "Jasur Tursunov" },
        market,
      }),
    );
    expect(texts.transfer).toEqual({
      from: { title: "Kuryer kassasi", meta: "Jasur Tursunov" },
      to: { title: "Market kassasi", meta: "Baraka Shop" },
    });
    expect(plain(texts.note)).toBe(
      "Jasur Tursunov kassasiga 300 000 so'm qaytadi, Baraka Shopga berilishi kerak summa ham shuncha ortadi; Urgut filiali kassasi o'zgarmaydi.",
    );
    expect(plain(texts.confirm.consequences.map((item) => item.text)).slice(0, 4)).toEqual([
      "Jasur Tursunov kassasiga 300 000 so'm qaytadi",
      "Baraka Shopga berilishi kerak summa 300 000 so'mga ortadi",
      "Urgut filiali kassasi o'zgarmaydi",
      "Kuryer, market egasi va filial menejeriga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham. Sabab faqat ilovada ko'rinadi",
    ]);
    expect(plain(texts.toast.description)).toBe(
      "300 000 so'm Jasur Tursunov kassasiga qaytdi. Kuryer, market va filial menejeriga xabar yuborildi.",
    );
  });

  it("C — «Filialdan marketga o'tkazma»: sarlavha, «Filial kassasi → Market», filial HQ'ga yana qarzdor", () => {
    const texts = uz().reverse(
      make({
        kind: "market_payment",
        variant: "branch_click_market",
        payment_method: "click_to_market",
        amount: 250000,
        receiver: branch,
        courier: null,
        market,
      }),
    );
    expect(plain(texts.description)).toBe("#4512 · Filialdan marketga o'tkazma · 07.10.2026, 14:32");
    expect(texts.transfer).toEqual({
      from: { title: "Filial kassasi", meta: "Urgut filiali" },
      to: { title: "Market kassasi", meta: "Baraka Shop" },
    });
    expect(plain(texts.note)).toBe(
      "Pul Urgut filiali kassasiga qaytadi va filialning bosh ofisga topshirishi kerak summasi 250 000 so'mga ortadi; Baraka Shopga berilishi kerak summa ham shuncha ortadi. Asosiy kassa o'zgarmaydi.",
    );
    expect(plain(texts.confirm.consequences.map((item) => item.text)).slice(0, 4)).toEqual([
      "Urgut filiali kassasiga 250 000 so'm qaytadi",
      "Urgut filiali bosh ofisga yana 250 000 so'm topshirishi kerak bo'ladi",
      "Baraka Shopga berilishi kerak summa 250 000 so'mga ortadi",
      "Asosiy kassa o'zgarmaydi",
    ]);
    expect(plain(texts.toast.description)).toBe("250 000 so'm Urgut filiali kassasiga qaytdi. Market va filial menejeriga xabar yuborildi.");
  });

  it("eski backend (`variant` yo'q) — avvalgidek: marketga to'lov «Asosiy kassa → Market»", () => {
    const texts = uz().reverse(make(marketTransfer));
    expect(texts.transfer?.from.title).toBe("Asosiy kassa");
  });
});

describe("⭐ 2026-12-19 — «Filialdan bosh ofisga o'tkazma»: qaytarish va summani tahrirlash", () => {
  const branchPayment = (payment_method: string, name: string | null = "Urgut filiali") => ({
    kind: "branch_payment",
    variant: "branch",
    payment_method,
    amount: 15000000,
    receiver: { cashbox_type: "branch", branch_id: "15", name },
    courier: null,
    market: null,
  });
  const textsOf = (items: Array<{ text: string }>) => plain(items.map((item) => item.text));

  it("qaytarish, naqd: «Filial kassasi → Asosiy kassa», pul filialga qaytadi, filialning qarzi ortadi", () => {
    const texts = uz().reverse(make(branchPayment("cash"), { id: "20444" }));
    expect(plain(texts.description)).toBe("#20444 · Filialdan bosh ofisga o'tkazma · 07.10.2026, 14:32");
    expect(texts.methodBadge).toBe("Naqd");
    expect(texts.transfer).toEqual({
      from: { title: "Filial kassasi", meta: "Urgut filiali" },
      to: { title: "Asosiy kassa" },
    });
    expect(plain(texts.note)).toBe(
      "Pul asosiy kassadan Urgut filiali kassasiga qaytadi, filialning bosh ofisga topshirishi kerak summasi 15 000 000 so'mga ortadi. Asl yozuv o'chirilmaydi — teskari yozuv qo'shiladi.",
    );
    expect(texts.reasonField("Xato summa", false).hint).toBe(
      "Jurnalga yoziladi; filial menejeri ilovada ko'radi, Telegram xabariga kirmaydi",
    );
    expect(texts.confirm.transfer).toEqual({
      from: { title: "Asosiy kassa", label: undefined },
      to: { title: "Filial kassasi", meta: "Urgut filiali", label: undefined },
    });
    expect(textsOf(texts.confirm.consequences)).toEqual([
      "Asosiy kassadan 15 000 000 so'm naqd chiqim yoziladi — joriy smenaga",
      "Urgut filiali kassasiga 15 000 000 so'm qaytadi",
      "Filialning bosh ofisga topshirishi kerak summasi 15 000 000 so'mga ortadi",
      "Filial menejeriga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham. Sabab faqat ilovada ko'rinadi",
      "Asl yozuv o'chirilmaydi — ro'yxatda «Qaytarildi» va «Teskari yozuv» bo'lib qoladi",
    ]);
    expect(plain(texts.toast.description)).toBe(
      "15 000 000 so'm Urgut filiali kassasiga qaytdi. Filial menejeriga xabar yuborildi.",
    );
  });

  it("qaytarish, o'tkazma: «naqd» deyilmaydi; nom yo'q — umumiy so'z", () => {
    const texts = uz().reverse(make(branchPayment("click", null)));
    expect(texts.methodBadge).toBe("O'tkazma");
    expect(textsOf(texts.confirm.consequences).slice(0, 2)).toEqual([
      "Asosiy kassadan 15 000 000 so'm chiqim yoziladi — joriy smenaga",
      "Filial kassasiga 15 000 000 so'm qaytadi",
    ]);
  });

  it("tahrirlash, kamaydi 15 000 000 → 1 500 000: filialga qaytadi, asosiy kassadan chiqadi, qarz ortadi", () => {
    const texts = uz().correct(make(branchPayment("cash"), { id: "20444" }), 1500000);
    expect(plain(texts.diffText)).toBe("−13 500 000 so'm");
    expect(plain(texts.diffLine)).toBe(
      "Urgut filiali kassasiga 13 500 000 so'm qaytadi, asosiy kassadan 13 500 000 so'm chiqadi",
    );
    expect(texts.confirm.description).toBe("#20444 · Filialdan bosh ofisga o'tkazma · Urgut filiali");
    expect(textsOf(texts.confirm.consequences)).toEqual([
      "Urgut filiali kassasiga 13 500 000 so'm qaytadi",
      "Asosiy kassadan 13 500 000 so'm naqd chiqadi",
      "Filialning bosh ofisga topshirishi kerak summasi 13 500 000 so'mga ortadi",
      "Asl yozuv o'chirilmaydi: teskari yozuv (−15 000 000 so'm) va yangi to'lov (+1 500 000 so'm) qo'shiladi",
      "Filial menejeriga xabar boradi: ilovada, Telegram ulangan bo'lsa unda ham. Sabab faqat ilovada ko'rinadi",
    ]);
    expect(plain(texts.toast?.description)).toBe("#20444: 15 000 000 → 1 500 000 so'm. Filial menejeriga xabar yuborildi.");
  });

  it("tahrirlash, oshdi: filialdan yana chiqadi, asosiy kassaga kiradi, qarz kamayadi", () => {
    const texts = uz().correct(make(branchPayment("click")), 16000000);
    expect(plain(texts.diffLine)).toBe(
      "Urgut filiali kassasidan yana 1 000 000 so'm chiqadi, asosiy kassaga 1 000 000 so'm kiradi",
    );
    expect(textsOf(texts.confirm.consequences).slice(0, 3)).toEqual([
      "Urgut filiali kassasidan yana 1 000 000 so'm chiqadi",
      "Asosiy kassaga 1 000 000 so'm kiradi",
      "Filialning bosh ofisga topshirishi kerak summasi 1 000 000 so'mga kamayadi",
    ]);
    expect(
      textsOf(uz().correct(make(branchPayment("click")), 14000000).confirm.consequences)[1],
    ).toBe("Asosiy kassadan 1 000 000 so'm chiqadi");
  });

  it("ru va en: hamma matn tarjima qilingan (kalit yoki o'zbekcha matn chiqmaydi)", async () => {
    await i18n.loadLanguages(["ru", "en"]);
    await i18n.loadNamespaces("payments");
    const ru = createCorrectionTexts(i18n.getFixedT("ru", "payments"), "ru");
    const en = createCorrectionTexts(i18n.getFixedT("en", "payments"), "en");
    expect(plain(ru.reverse(make(branchPayment("cash"))).note)).toBe(
      "Деньги вернутся из основной кассы в кассу филиала «Urgut filiali», сумма, которую филиал должен сдать в головной офис, увеличится на 15 000 000 сум. Исходная запись не удаляется — добавляется сторно.",
    );
    expect(plain(ru.correct(make(branchPayment("cash")), 16000000).diffLine)).toBe(
      "Из кассы филиала «Urgut filiali» уйдёт ещё 1 000 000 сум, в основную кассу поступит 1 000 000 сум",
    );
    expect(plain(en.reverse(make(branchPayment("cash", null))).confirm.consequences[1].text)).toMatch(/goes? back|returns/);
    for (const texts of [ru, en]) {
      const reverse = texts.reverse(make(branchPayment("click")));
      const correct = [14000000, 16000000].map((next) => texts.correct(make(branchPayment("click")), next));
      const all = [
        reverse.description,
        reverse.note,
        reverse.toast.description,
        reverse.reasonField("Sabab matni", false).hint,
        ...reverse.confirm.consequences.map((item) => item.text),
        ...correct.flatMap((item) => [item.diffLine ?? "", item.toast?.description ?? "", ...item.confirm.consequences.map((row) => row.text)]),
      ];
      for (const value of all) {
        expect(value).toBeTruthy();
        expect(value).not.toMatch(/paymentCorrection\.|kassa(ga|dan|si)|the the/);
      }
    }
  });
});

describe("tafsilot pastki qismi: muddat izohi va qulf", () => {
  it("muddat: «Qaytarish yoki tahrirlash mumkin: 07.11.2026, 14:32 gacha · muddat 30 kun»; zanjir davomi", () => {
    const texts = uz();
    const hint = texts.deadlineHint({
      kind: "actions",
      deadline: "2026-11-07T09:32:00.000Z",
      windowDays: 30,
      rootHistoryId: "4512",
      chained: false,
      editAllowed: true,
    });
    expect(plain(hint)).toEqual({
      lead: "Qaytarish yoki tahrirlash mumkin:",
      until: "07.11.2026, 14:32 gacha",
      window: "muddat 30 kun",
    });
    expect(hint.until).toBe("07.11.2026,\u00a014:32\u00a0gacha");
    const chained = texts.deadlineHint({
      kind: "actions",
      deadline: "2026-11-07T08:05:00.000Z",
      windowDays: 30,
      rootHistoryId: "4498",
      chained: true,
      editAllowed: true,
    });
    expect(plain(chained.window)).toBe("muddat birinchi to'lovdan (#4498)");
    // 2026-11-26: faqat qaytariladigan to'lov.
    const reverseOnly = texts.deadlineHint({
      kind: "actions",
      deadline: "2026-11-07T09:32:00.000Z",
      windowDays: 30,
      rootHistoryId: "4512",
      chained: false,
      editAllowed: false,
    });
    expect(reverseOnly.lead).toBe("Faqat qaytarish mumkin:");
    expect(texts.actions).toEqual({
      reverse: "Qaytarish",
      correct: "Summani tahrirlash",
      reverseOnly: "Summa xato bo'lsa — qaytaring va to'g'ri summani qayta kiriting.",
    });
  });

  it("qulf: muddat tugagan (+ «Muddatni o'zgartirish»), eski yozuv, kuryer ko'chgan (ega qarori), teskari yozuv, kassa o'chirilgan", () => {
    const texts = uz();
    expect(
      plain(texts.lock({ allowed: false, code: "WINDOW_EXPIRED", deadline: "2026-10-02T12:30:00.000Z", window_days: 30, root_history_id: null })),
    ).toEqual({
      title: "Muddat tugagan: 02.10.2026, 17:30",
      body: "To'lovni 30 kun ichida qaytarish yoki summasini tahrirlash mumkin edi.",
      changeWindow: "Muddatni o'zgartirish",
    });
    expect(texts.lock({ allowed: false, code: "LEGACY_UNLINKED", deadline: null, window_days: 30, root_history_id: null })).toEqual({
      title: "Eski yozuv",
      body: "Bu to'lov tuzatish imkoniyati qo'shilishidan oldin yozilgan va kassalardagi juft yozuvlari aniqlanmagan — uni qaytarib ham, tahrirlab ham bo'lmaydi.",
      changeWindow: null,
    });
    expect(texts.lock({ allowed: false, code: "COURIER_MOVED", deadline: null, window_days: 30, root_history_id: null })).toEqual({
      title: null,
      body: "Tuzatib bo'lmaydi — kuryer boshqa filialga o'tgan.",
      changeWindow: null,
    });
    const notCorrectable = (
      reason: "reversal_row" | "cashbox_deleted" | "unsupported_type" | "reverse_only",
      kind?: "courier_payment" | "market_payment",
      options: { method?: "cash" | "click" | "click_to_market"; receiver?: "main" | "branch" } = {},
    ) =>
      texts.lock({
        allowed: false,
        code: "NOT_CORRECTABLE",
        reason,
        deadline: null,
        window_days: 30,
        edit_allowed: true,
        root_history_id: null,
        transfer: kind
          ? {
              kind,
              payment_method: options.method ?? "cash",
              amount: 1,
              receiver:
                options.receiver === "branch"
                  ? { cashbox_type: "branch", branch_id: "15", name: "Urgut filiali" }
                  : { cashbox_type: "main", branch_id: null, name: null },
              courier: null,
              market: null,
            }
          : null,
      })?.body;
    expect(notCorrectable("reversal_row")).toBe("Teskari yozuvni qaytarib ham, tahrirlab ham bo'lmaydi.");
    // Backend qaysi oyoq kassasi o'chirilganini aytmaydi — kassa faqat boshqasi bo'lishi mumkin bo'lmaganda nomlanadi.
    expect(notCorrectable("cashbox_deleted", "courier_payment")).toBe("Kuryer kassasi o'chirilgan.");
    expect(notCorrectable("cashbox_deleted", "courier_payment", { method: "click" })).toBe("Kuryer kassasi o'chirilgan.");
    expect(notCorrectable("cashbox_deleted", "market_payment", { method: "click" })).toBe("Market kassasi o'chirilgan.");
    // Filial qabul qilgan (filial kassasi ham oyoq) va click_to_market (market kassasi ham oyoq) — umumiy.
    expect(notCorrectable("cashbox_deleted", "courier_payment", { receiver: "branch" })).toBe("Kassa o'chirilgan.");
    expect(notCorrectable("cashbox_deleted", "courier_payment", { method: "click_to_market" })).toBe("Kassa o'chirilgan.");
    expect(notCorrectable("cashbox_deleted")).toBe("Kassa o'chirilgan.");
    expect(notCorrectable("unsupported_type")).toBe("Bu turdagi yozuvni qaytarib ham, tahrirlab ham bo'lmaydi.");
    expect(notCorrectable("reverse_only")).toBe(
      "Bu to'lovni faqat qaytarish mumkin — summasini tahrirlab bo'lmaydi. Qaytaring va to'g'ri summani qayta kiriting.",
    );
    expect(
      texts.lock({
        allowed: false,
        code: "ALREADY_CORRECTED",
        deadline: null,
        window_days: 30,
        edit_allowed: true,
        root_history_id: null,
      }),
    ).toBeNull();
  });
});

describe("ru / en", () => {
  beforeAll(async () => {
    await i18n.loadLanguages(["ru", "en"]);
    await i18n.loadNamespaces("payments");
  });

  it("ru: izoh, ko'plik (1 / 3 / 5 kun), xabar", () => {
    const ru = createCorrectionTexts(i18n.getFixedT("ru", "payments"), "ru");
    const texts = ru.reverse(make(courierTransfer));
    expect(texts.note).toBe(
      "Деньги вернутся обратно: из основной кассы в кассу курьера Jasur Tursunov. Исходная запись не удаляется — добавляется сторно.",
    );
    expect(plain(texts.toast)).toEqual({ title: "Платёж отменён", description: "1 850 000 сум вернулось в кассу курьера Jasur Tursunov. Курьер уведомлён." });
    const windowOf = (count: number) =>
      ru.deadlineHint({ kind: "actions", deadline: null, windowDays: count, rootHistoryId: null, chained: false, editAllowed: true }).window;
    expect([windowOf(1), windowOf(3), windowOf(5)]).toEqual(["срок 1 день", "срок 3 дня", "срок 5 дней"]);
  });

  it("en: umumiy so'z (nomsiz) va ko'plik", () => {
    const en = createCorrectionTexts(i18n.getFixedT("en", "payments"), "en");
    const texts = en.reverse(make({ ...courierTransfer, courier: { id: "301", name: null } }));
    expect(texts.note).toBe(
      "The money goes back the other way: from the main cashbox to the cashbox of the courier. The original entry is kept — a reversal entry is added.",
    );
    const windowOf = (count: number) =>
      en.deadlineHint({ kind: "actions", deadline: null, windowDays: count, rootHistoryId: null, chained: false, editAllowed: true }).window;
    expect([windowOf(1), windowOf(30)]).toEqual(["window 1 day", "window 30 days"]);
  });
});
