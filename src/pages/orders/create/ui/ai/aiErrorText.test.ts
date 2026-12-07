import { describe, expect, it } from "vitest";
import i18n from "../../../../../i18n";
import uz from "../../../../../locales/uz/orders.json";
import ru from "../../../../../locales/ru/orders.json";
import en from "../../../../../locales/en/orders.json";
import type { AiConfirmFailureCode, AiParseFailureReason } from "../../../../../entities/ai-order";
import { confirmFailureText, confirmGateError, parseFailureView, parseHttpErrorView } from "./aiErrorText";

/**
 * AI XATO MATNLARI (6LSlbHoi): har sabab o'z matni va harakati bilan,
 * kalitlar uch tilda ham bor (yo'q bo'lsa i18next kalit NOMINI chiqaradi).
 */

const PARSE_REASONS: AiParseFailureReason[] = [
  "disabled",
  "ai_off",
  "refused",
  "truncated",
  "network",
  "insufficient",
  "no_market",
  "ai_error",
  "cap_exceeded",
  // AI hamyon (backend #842).
  "market_disabled",
  "no_balance",
  "debt_limit",
  "daily_limit",
];

const CONFIRM_CODES: AiConfirmFailureCode[] = [
  "district_not_found",
  "district_mismatch",
  "product_not_found",
  "product_foreign",
  "duplicate_in_batch",
  "duplicate_recent",
  "duplicate_in_progress",
  "validation_unavailable",
  "create_failed",
  "timeout_unknown",
  "not_started",
  // AI hamyon (backend #842).
  "ai_balance_insufficient",
  "ai_disabled",
  "ai_debt_limit",
];

const t = i18n.getFixedT("uz", "orders");

describe("aiErrorText", () => {
  it("har parse sababining sarlavha/tavsif/tugma kalitlari uz, ru, en da bor", () => {
    for (const reason of PARSE_REASONS) {
      for (const canSelectMarket of [true, false]) {
        const view = parseFailureView(reason, { canSelectMarket });
        for (const key of [view.title, view.description, view.actionLabel]) {
          for (const [lang, dict] of Object.entries({ uz, ru, en })) {
            expect(dict, `${lang}: ${reason} → ${key}`).toHaveProperty(key);
          }
        }
      }
    }
  });

  it("qayta urinish FAQAT aloqa uzilganda taklif qilinadi", () => {
    const retrying = PARSE_REASONS.filter(
      (reason) => parseFailureView(reason, { canSelectMarket: true }).action === "retry",
    );
    expect(retrying).toEqual(["network"]);
  });

  it("market rolida no_market → market tanlash emas, qo'lda yaratish", () => {
    expect(parseFailureView("no_market", { canSelectMarket: true }).action).toBe("selectMarket");
    expect(parseFailureView("no_market", { canSelectMarket: false }).action).toBe("manual");
  });

  it("noma'lum sabab — umumiy matn, xato emas", () => {
    expect(parseFailureView(undefined, { canSelectMarket: true }).description).toBe("aiParseFailed");
  });

  it("ai-confirm: har kod tarjima qilinadi, server matni kodsiz javobda zaxira", () => {
    for (const code of CONFIRM_CODES) {
      const text = confirmFailureText({ index: 0, ok: false, code, reason: "x" }, t);
      expect(text, code).not.toMatch(/^aiConfirm|^aiCreate/);
    }
    expect(confirmFailureText({ index: 0, ok: false, reason: "telefon noto'g'ri" }, t)).toBe("telefon noto'g'ri");
    expect(confirmFailureText({ index: 0, ok: false }, t)).toBe("Buyurtma yaratilmadi.");
  });

  it("IR2OHIiN: mahsulotsiz / tumansiz buyurtmaning backend 400 sababi kartada ko'rinadi", () => {
    for (const reason of ["Buyurtmada kamida bitta mahsulot bo‘lishi kerak", "Buyurtma uchun tuman tanlanmagan"]) {
      expect(confirmFailureText({ index: 0, ok: false, code: "create_failed", reason }, t)).toContain(reason);
    }
  });

  it("create_failed: server aniq sabab bersa sarlavhaga ulanadi, umumiy matn takrorlanmaydi", () => {
    expect(
      confirmFailureText(
        { index: 0, ok: false, code: "create_failed", reason: "Bu telefon raqam boshqa rolda allaqachon mavjud" },
        t,
      ),
    ).toBe("Buyurtma yaratilmadi: Bu telefon raqam boshqa rolda allaqachon mavjud");
    expect(confirmFailureText({ index: 0, ok: false, code: "create_failed", reason: "Buyurtma yaratilmadi" }, t)).toBe(
      "Buyurtma yaratilmadi.",
    );
  });

  it("duplicate_recent: mavjud buyurtma raqami ko'rsatiladi; rus tilida ham tarjima", async () => {
    expect(confirmFailureText({ index: 0, ok: false, code: "duplicate_recent", order_id: "512" }, t)).toContain("#512");
    // ru tarjimasi kerak bo'lganda yuklanadi (NIFAnCvf) — avval yuklab olinadi.
    await i18n.loadLanguages("ru");
    const ruT = i18n.getFixedT("ru", "orders");
    expect(confirmFailureText({ index: 0, ok: false, code: "timeout_unknown", reason: "Natija noma’lum" }, ruT)).toMatch(
      /Результат неизвестен/,
    );
  });
});

describe("qo'lda yaratish yo'q rol (market operatori, MO-3)", () => {
  const view = (reason: AiParseFailureReason) => parseFailureView(reason, { canSelectMarket: false, canCreateManually: false });

  it("«qo'lda kiriting» o'rniga kimga murojaat qilish aytiladi; har kalit uch tilda bor", () => {
    expect(view("disabled").description).toBe("operatorCreate.aiDisabled");
    expect(view("ai_off").description).toBe("operatorCreate.aiDisabled");
    expect(view("insufficient").description).toBe("operatorCreate.aiInsufficient");
    expect(view("cap_exceeded").description).toBe("operatorCreate.aiCap");
    expect(view("no_market").description).toBe("aiReasonNoMarket");
    for (const reason of PARSE_REASONS) {
      const { description } = view(reason);
      for (const locale of [uz, ru, en]) {
        const value = description.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], locale);
        expect(typeof value, `${reason}: ${description}`).toBe("string");
      }
    }
  });

  it("AI rad etgan matn — «Matnni tahrirlash»; boshqa rollarda o'zgarishsiz", () => {
    expect(view("refused")).toMatchObject({ action: "editText", description: "operatorCreate.aiRefused" });
    expect(parseFailureView("refused", { canSelectMarket: false }).description).toBe("aiRefusedDescription");
    expect(parseFailureView("disabled", { canSelectMarket: true }).description).toBe("aiDisabledDescription");
  });

  it("403 — operator matni, xom server izohisiz", () => {
    const error = { isAxiosError: true, response: { status: 403, data: { message: "Forbidden resource" } } };
    expect(parseHttpErrorView(error)).toMatchObject({ description: "aiHttpForbiddenDescription", detail: "Forbidden resource" });
    const operator = parseHttpErrorView(error, { canCreateManually: false });
    expect(operator).toMatchObject({ description: "operatorCreate.aiForbidden" });
    expect(operator).not.toHaveProperty("detail");
  });

  it.each([400, 422, 404, 409])("%i — xom server izohi operatorga chiqmaydi (boshqa rollarda bor)", (status) => {
    const error = { isAxiosError: true, response: { status, data: { message: "property text should not exist" } } };
    expect(parseHttpErrorView(error)).toHaveProperty("detail", "property text should not exist");
    const operator = parseHttpErrorView(error, { canCreateManually: false });
    expect(operator).not.toBeNull();
    expect(operator).not.toHaveProperty("detail");
  });

  it("5xx — «Qayta urinish», lekin «qo'lda kiriting» maslahatisiz (uch tilda)", () => {
    const error = { isAxiosError: true, response: { status: 502, data: {} } };
    expect(parseHttpErrorView(error)).toMatchObject({ action: "retry", description: "aiHttpServerDescription" });
    const operator = parseHttpErrorView(error, { canCreateManually: false });
    expect(operator).toMatchObject({ action: "retry", description: "operatorCreate.aiServer" });
    for (const locale of [uz, ru, en]) {
      const text = (locale as { operatorCreate: Record<string, string> }).operatorCreate.aiServer;
      expect(text).toBeTruthy();
      expect(text).not.toMatch(/qo'lda|вручную|manual/i);
    }
  });
});

describe("confirmGateError (AI ack darvozasi — hech narsa yaratilmagan)", () => {
  const error = (status: number, data: unknown, headers: Record<string, string> = {}) => ({ response: { status, data, headers } });

  it("409 CHECKS_NOT_ACKNOWLEDGED → kartalar va ularning bloklovchi kodlari (noma'lum kod tashlanadi)", () => {
    expect(
      confirmGateError(
        error(409, {
          statusCode: 409,
          code: "CHECKS_NOT_ACKNOWLEDGED",
          missing: ["district_low_confidence", "price_check"],
          orders: [
            { index: 0, missing: ["district_low_confidence"] },
            { index: 2, missing: ["price_check", "qty_check"] },
            { index: "x", missing: ["price_check"] },
            { index: 3, missing: [] },
          ],
        }),
      ),
    ).toEqual({
      kind: "ack",
      orders: [
        { index: 0, missing: ["district_low_confidence"] },
        { index: 2, missing: ["price_check"] },
      ],
    });
  });

  it("503 AI_CHECKS_UNAVAILABLE → soniya tanadan, bo'lmasa `Retry-After` dan, bo'lmasa 5", () => {
    expect(confirmGateError(error(503, { code: "AI_CHECKS_UNAVAILABLE", retry_after_seconds: 7 }))).toEqual({
      kind: "unavailable",
      retryAfterSeconds: 7,
    });
    expect(confirmGateError(error(503, { code: "AI_CHECKS_UNAVAILABLE" }, { "retry-after": "12" }))).toEqual({
      kind: "unavailable",
      retryAfterSeconds: 12,
    });
    expect(confirmGateError(error(503, { code: "AI_CHECKS_UNAVAILABLE" }))).toEqual({ kind: "unavailable", retryAfterSeconds: 5 });
  });

  it("400 AI_DRAFT_* → `indexes`", () => {
    for (const code of ["AI_DRAFT_REQUIRED", "AI_DRAFT_NOT_FOUND", "AI_DRAFT_ITEM_NOT_FOUND"]) {
      expect(confirmGateError(error(400, { code, indexes: [1, -2, 3] }))).toEqual({ kind: "draft", indexes: [1, 3] });
    }
  });

  it("boshqa xato (kodsiz 400, 5xx, javobsiz) — `null`: avvalgi umumiy ishlov", () => {
    expect(confirmGateError(error(400, { message: "x" }))).toBeNull();
    expect(confirmGateError(error(502, "Bad Gateway"))).toBeNull();
    expect(confirmGateError(new Error("Network Error"))).toBeNull();
  });

  it("yangi matnlar uch tilda bor", () => {
    for (const key of [
      "aiAckMissingSummary",
      "aiAckMissingCard",
      "aiChecksUnavailable",
      "aiDraftNotFound",
      "aiAwaitingAck",
      "aiAckDistrict",
      "aiJumpToAck",
    ]) {
      for (const locale of [uz, ru, en] as Record<string, unknown>[]) expect(locale[key], key).toBeTruthy();
    }
  });
});

describe("AI hamyon (backend #842): balans, AI o'chiq, qarz, kunlik limit", () => {
  const wallet = {
    mode: "prepaid" as const,
    effective_mode: "prepaid" as const,
    balance_uzs: 100,
    price_uzs: 300,
    orders_left: 0,
    parses_today: 3,
    parse_limit_today: 30,
    legacy_cutoff_at: null,
  };
  const money = (value: number) => `${value} so'm`;

  it("rad sabablari — qo'lda yaratish taklifi, qayta urinish yo'q", () => {
    for (const reason of ["market_disabled", "no_balance", "debt_limit", "daily_limit"] as const) {
      const view = parseFailureView(reason, { canSelectMarket: true });
      expect(view.action, reason).toBe("manual");
      expect(view.tone, reason).toBe("block");
    }
    expect(parseFailureView("market_disabled", { canSelectMarket: true }).title).toBe("aiDisabledTitle");
  });

  it("no_balance — summalar `values` da, matn uch tilda qiymatlar bilan", async () => {
    const view = parseFailureView("no_balance", { canSelectMarket: true, wallet, formatMoney: money });
    expect(view).toMatchObject({
      description: "aiNoBalanceAmounts",
      values: { balance: "100 so'm", price: "300 so'm" },
    });
    expect(t(view.description, view.values)).toBe(
      "Kerak: 300 so'm, qoldi: 100 so'm. Buyurtmani qo'lda yarating, balansni to'ldirish uchun administrator bilan bog'laning.",
    );
    await i18n.loadLanguages(["ru", "en"]);
    expect(i18n.getFixedT("ru", "orders")(view.description, view.values)).toContain("Нужно: 300 so'm");
    expect(i18n.getFixedT("en", "orders")(view.description, view.values)).toContain("Needed: 300 so'm");
  });

  it("no_balance hamyonsiz (eski javob) — umumiy matn", () => {
    expect(parseFailureView("no_balance", { canSelectMarket: true }).description).toBe("aiNoBalanceDescription");
  });

  it("market operatori — operator matni, summalar saqlanadi", () => {
    const view = parseFailureView("no_balance", {
      canSelectMarket: false,
      canCreateManually: false,
      wallet,
      formatMoney: money,
    });
    expect(view).toMatchObject({
      description: "operatorCreate.aiNoBalanceAmounts",
      values: { balance: "100 so'm", price: "300 so'm" },
    });
    for (const locale of [uz, ru, en]) {
      expect(typeof locale.operatorCreate.aiNoBalanceAmounts).toBe("string");
    }
  });

  it("ai-confirm: balans yetmadi / AI o'chiq / qarz — o'z matni", () => {
    expect(confirmFailureText({ index: 0, ok: false, code: "ai_balance_insufficient", reason: "x" }, t)).toBe(
      "AI balansi yetmadi — buyurtma yaratilmadi. Balans to'ldirilgach qayta yarating.",
    );
    expect(confirmFailureText({ index: 0, ok: false, code: "ai_disabled" }, t)).toContain("AI yoqilmagan");
    expect(confirmFailureText({ index: 0, ok: false, code: "ai_debt_limit" }, t)).toContain("qarzi");
  });
});
