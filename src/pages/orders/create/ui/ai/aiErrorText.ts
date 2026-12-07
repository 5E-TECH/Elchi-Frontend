import { isCancel, type AxiosError } from "axios";
import type { TFunction } from "i18next";
import {
  isBlockingCheckCode,
  type AiBlockingCheckCode,
  type AiConfirmFailureCode,
  type AiConfirmResult,
  type AiParseFailureReason,
  type AiWalletInfo,
} from "../../../../../entities/ai-order";
import { getBackendErrorMessage } from "../../../../../shared/lib/backendError";

type Translate = TFunction<"orders">;

/**
 * Server tanasidagi izoh (massiv bo'lsa vergul bilan). ⚠️ Faqat `response`
 * o'qiladi — axios'ning "Request failed with status code 400" matni chiqmaydi.
 */
const serverDetail = (error: unknown): string | undefined =>
  getBackendErrorMessage({ response: (error as AxiosError | undefined)?.response });

/**
 * AI BUYURTMA XATOLARI → OPERATOR MATNI (6LSlbHoi).
 *
 * Har xato `{ title, description, action }` — operator NIMA bo'lganini va
 * NIMA qilishini biladi. Bu yerda faqat i18n KALITLARI: tarjima UI qatlamida.
 *
 * ⚠️ "Qayta urinish" faqat aloqa/server javob bermagan holatda (`retry`)
 * taklif qilinadi — boshqa xatolarda bir xil so'rovni qayta yuborish yana
 * o'sha natijani beradi va har tahlil pul sarflaydi.
 */

export type AiErrorAction = "manual" | "retry" | "editText" | "selectMarket";

export type AiErrorView = {
  /** `block` — AI ni hozir ishlatib bo'lmaydi (sariq); `error` — shu urinish yiqildi (qizil). */
  tone: "block" | "error";
  title: string;
  description: string;
  action: AiErrorAction;
  actionLabel: string;
  /** Serverning tarjima qilinmagan izohi (masalan 400 xabari) — tavsif ostida. */
  detail?: string;
  /** Tavsif matnidagi qiymatlar (AI hamyon: `{{balance}}`, `{{price}}` — formatlangan summa). */
  values?: Record<string, string>;
};

const manual = (title: string, description: string, actionLabel = "aiCreateManually"): AiErrorView => ({
  tone: "block",
  title,
  description,
  action: "manual",
  actionLabel,
});

const editText = (title: string, description: string): AiErrorView => ({
  tone: "error",
  title,
  description,
  action: "editText",
  actionLabel: "aiEditInput",
});

const retry = (title: string, description: string): AiErrorView => ({
  tone: "error",
  title,
  description,
  action: "retry",
  actionLabel: "aiRetryAgain",
});

const PARSE_ERRORS: Record<AiParseFailureReason, AiErrorView> = {
  disabled: manual("aiDisabledTitle", "aiDisabledDescription"),
  ai_off: manual("aiDisabledTitle", "aiDisabledDescription"),
  insufficient: manual("aiInsufficientTitle", "aiInsufficientDescription"),
  // ⚠️ "AI o'chirilgan" EMAS: AI ishlaydi, faqat bugungi xarajat limiti tugagan.
  cap_exceeded: manual("aiCapTitle", "aiCapDescription", "aiEnterManually"),
  refused: manual("aiRefusedTitle", "aiRefusedDescription", "aiEnterManually"),
  no_market: {
    tone: "error",
    title: "aiNoMarketTitle",
    description: "aiNoMarketDescription",
    action: "selectMarket",
    actionLabel: "aiSelectMarket",
  },
  truncated: editText("aiTruncatedTitle", "aiReasonTruncated"),
  network: retry("aiNetworkTitle", "aiReasonNetwork"),
  ai_error: editText("aiNotFoundTitle", "aiNotFoundDescription"),
  // AI hamyon (backend #842) — AI chaqirilmagan, pul yechilmagan; qayta urinish o'sha natijani beradi.
  market_disabled: manual("aiDisabledTitle", "aiDisabledDescription"),
  no_balance: manual("aiNoBalanceTitle", "aiNoBalanceDescription"),
  debt_limit: manual("aiDebtLimitTitle", "aiDebtLimitDescription"),
  daily_limit: manual("aiDailyLimitTitle", "aiDailyLimitDescription", "aiEnterManually"),
};

const UNKNOWN_PARSE_ERROR = editText("aiParseFailedTitle", "aiParseFailed");

/**
 * Gateway'ning rasm chegarasi 400 matnlari (`assertAiParseInput`, WHMAIqyo) → o'z i18n kaliti: ru/en interfeysda
 * ham tushunarli, server matni xom ko'rsatilmaydi. Qiymatlar (`{{max}}`, `{{imageSize}}`, `{{totalSize}}`) —
 * `AiInputPanel` dagi chegaralardan. Multer'ning «Too many files» (21+ fayl) — soni bo'yicha.
 */
const IMAGE_LIMIT_DETAILS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^Ko['ʻ‘’`]?pi bilan \d+ ta rasm/i, "aiServerImageCount"],
  [/^Too many files/i, "aiServerImageCount"],
  [/^Rasmlar jami/i, "aiServerImagesTotal"],
  [/^Rasm [\d.,]+ MB dan katta/i, "aiServerImageSize"],
  [/^Faqat JPEG, PNG yoki WebP/i, "aiServerImageType"],
  [/^Rasm fayli buzilgan/i, "aiServerImageBroken"],
];

const imageLimitView = (detail: string | undefined): AiErrorView | null => {
  const found = detail ? IMAGE_LIMIT_DETAILS.find(([pattern]) => pattern.test(detail.trim())) : undefined;
  return found ? editText("aiHttpImageRejectedTitle", found[1]) : null;
};

/**
 * MO-3: qo'lda yaratish yo'q rol (market operatori — `POST /orders` unga hali yopiq, MO-7). «Qo'lda kiriting»
 * maslahati o'rniga kim hal qilishi aytiladi; «Qo'lda yaratish» tugmasi chiqmaydi (`AiInputPanel`). AI rad etgan
 * matn — «Matnni tahrirlash». 5xx «Qayta urinish» izohi ham «qo'lda kiriting» desiz.
 */
const NO_MANUAL_DESCRIPTION: Record<string, string> = {
  aiDisabledDescription: "operatorCreate.aiDisabled",
  aiInsufficientDescription: "operatorCreate.aiInsufficient",
  aiCapDescription: "operatorCreate.aiCap",
  aiRefusedDescription: "operatorCreate.aiRefused",
  aiHttpForbiddenDescription: "operatorCreate.aiForbidden",
  aiHttpServerDescription: "operatorCreate.aiServer",
  aiNoBalanceAmounts: "operatorCreate.aiNoBalanceAmounts",
  aiNoBalanceDescription: "operatorCreate.aiNoBalance",
  aiDebtLimitDescription: "operatorCreate.aiDebtLimit",
  aiDailyLimitDescription: "operatorCreate.aiDailyLimit",
};

/**
 * Har qanday ko'rinish (faqat `manual` emas): tavsif operator matniga almashtiriladi va xom server izohi
 * (`detail`) HECH QAYSI holatda ko'rsatilmaydi (400/422/404… ham) — sabab i18n matnda.
 */
const withoutManual = (view: AiErrorView): AiErrorView => {
  const description = NO_MANUAL_DESCRIPTION[view.description] ?? view.description;
  if (view.action === "manual" && view.title === "aiRefusedTitle") return editText(view.title, description);
  return {
    tone: view.tone,
    title: view.title,
    description,
    action: view.action,
    actionLabel: view.actionLabel,
    ...(view.values ? { values: view.values } : {}),
  };
};

type ManualOption = {
  /** Qo'lda yaratish bormi (sukut `true`); market operatorida `false` (MO-3). */
  canCreateManually?: boolean;
};

/**
 * `ok:false` javobidagi sabab. `canSelectMarket` — admin/registrator market
 * tanlay oladimi; market rolida `no_market` faqat administrator hal qiladi.
 */
export const parseFailureView = (
  reason: AiParseFailureReason | undefined,
  {
    canSelectMarket,
    canCreateManually = true,
    wallet,
    formatMoney,
  }: {
    canSelectMarket: boolean;
    /** AI hamyon holati (backend #842) — `no_balance` matnidagi summalar. */
    wallet?: AiWalletInfo;
    /** Summa formatlovchisi (`formatMoneyLocalized` — joriy til bilan). */
    formatMoney?: (value: number) => string;
  } & ManualOption,
): AiErrorView => {
  const found = (reason && PARSE_ERRORS[reason]) || UNKNOWN_PARSE_ERROR;
  const base = found.action === "selectMarket" && !canSelectMarket ? manual(found.title, "aiReasonNoMarket") : found;
  const view =
    reason === "no_balance" && wallet && formatMoney
      ? {
          ...base,
          description: "aiNoBalanceAmounts",
          values: { balance: formatMoney(wallet.balance_uzs), price: formatMoney(wallet.price_uzs) },
        }
      : base;
  return canCreateManually ? view : withoutManual(view);
};

/**
 * Tahlil so'rovining HTTP xatosi. `null` — xato ko'rsatilmaydi (operator
 * o'zi bekor qildi); 429 chaqiruvchida (tugma bloklanadi).
 * 401 → mavjud interceptor (sessiya yangilanadi / login).
 */
const httpErrorView = (error: unknown): AiErrorView | null => {
  if (isCancel(error)) return null;
  const status = (error as AxiosError | undefined)?.response?.status;

  if (!status) return retry("aiNetworkTitle", "aiHttpNoResponse");
  if (status === 413) {
    // Rasmlar brauzerda siqiladi — 413 chiqsa server limiti muammosi.
    return editText("aiHttpTooLargeTitle", "aiHttpTooLargeDescription");
  }
  if (status >= 500) return retry("aiHttpServerTitle", "aiHttpServerDescription");
  if (status === 403) {
    return { ...manual("aiHttpForbiddenTitle", "aiHttpForbiddenDescription"), detail: serverDetail(error) };
  }
  if (status === 400 || status === 422) {
    const detail = serverDetail(error);
    return imageLimitView(detail) ?? { ...editText("aiHttpBadRequestTitle", "aiHttpBadRequestDescription"), detail };
  }
  return { ...UNKNOWN_PARSE_ERROR, description: "aiParseRequestFailed", detail: serverDetail(error) };
};

export const parseHttpErrorView = (error: unknown, { canCreateManually = true }: ManualOption = {}): AiErrorView | null => {
  const view = httpErrorView(error);
  return view && !canCreateManually ? withoutManual(view) : view;
};

// ───────────────────────── ai-confirm: har buyurtma natijasi ─────────────────

const CONFIRM_REASON_KEYS: Record<AiConfirmFailureCode, string> = {
  district_not_found: "aiConfirmReasonDistrictNotFound",
  district_mismatch: "aiConfirmReasonDistrictMismatch",
  product_not_found: "aiConfirmReasonProductNotFound",
  product_foreign: "aiConfirmReasonProductForeign",
  duplicate_in_batch: "aiConfirmReasonDuplicateInBatch",
  duplicate_recent: "aiConfirmReasonDuplicateRecent",
  duplicate_in_progress: "aiConfirmReasonDuplicateInProgress",
  validation_unavailable: "aiConfirmReasonValidationUnavailable",
  create_failed: "aiCreateFailed",
  timeout_unknown: "aiConfirmReasonTimeoutUnknown",
  not_started: "aiConfirmReasonNotStarted",
  ai_balance_insufficient: "aiConfirmReasonBalance",
  ai_disabled: "aiConfirmReasonAiDisabled",
  ai_debt_limit: "aiConfirmReasonDebtLimit",
};

/** Backend `create_failed` ning umumiy matni — undan farqli bo'lsa bu aniq sabab (400/telefon). */
const BACKEND_CREATE_FAILED_TEXT = "Buyurtma yaratilmadi";

/**
 * Yiqilgan buyurtma kartasidagi qizil matn. Kod bo'yicha tarjima qilinadi;
 * `create_failed` da server aniq sabab bergan bo'lsa (400 / telefon boshqa
 * rolda) u tarjima qilingan sarlavhaga ulanadi. Kodsiz (eski backend) javobda
 * server matni o'zgarmasdan ko'rsatiladi.
 */
export const confirmFailureText = (result: AiConfirmResult, t: Translate): string => {
  const reason = result.reason?.trim() ?? "";
  const key = result.code ? CONFIRM_REASON_KEYS[result.code] : undefined;
  if (!key) return reason || t("aiCreateFailed");

  if (result.code === "create_failed") {
    const detail = reason.replace(/\.$/, "");
    return detail && detail !== BACKEND_CREATE_FAILED_TEXT
      ? t("aiCreateFailedWith", { detail })
      : t("aiCreateFailed");
  }
  if (result.code === "duplicate_recent" && result.order_id) {
    return t("aiConfirmReasonDuplicateRecentId", { id: result.order_id });
  }
  return t(key);
};

/** Butun tasdiqlash so'rovi yiqildi (natijalar kelmadi). */
export const confirmHttpErrorText = (error: unknown, t: Translate): string => {
  const status = (error as AxiosError | undefined)?.response?.status;
  // Javob kelmadi / 5xx — buyurtmalar YARATILGAN bo'lishi mumkin: qayta yuborilmasin.
  if (!status || status >= 500) return t("aiConfirmUnknown");
  if (status === 413) return t("aiHttpTooLargeTitle");
  if (status === 429) return t("aiThrottled");
  const detail = serverDetail(error);
  return detail ? t("aiCreateFailedWith", { detail }) : t("aiCreateFailed");
};

// ───────────────────────── ai-confirm: darvoza xatolari (AI ack, backend #658) ─────────────────

/**
 * Butun so'rov rad etilgan, HECH QAYSI buyurtma yaratilmagan holatlar (gateway xato konverti `{ statusCode, message,
 * code, … }`, maydonlar `public-error-fields.ts` ro'yxatidan):
 * - 409 `CHECKS_NOT_ACKNOWLEDGED` — `orders[{ index, missing }]` (`index` — so'rovdagi `orders[]` o'rni);
 * - 503 `AI_CHECKS_UNAVAILABLE` — `retry_after_seconds` (+ `Retry-After`), qayta yuborish xavfsiz;
 * - 400 `AI_DRAFT_REQUIRED` / `AI_DRAFT_NOT_FOUND` / `AI_DRAFT_ITEM_NOT_FOUND` — `indexes`.
 * Boshqa xato — `null` (avvalgi umumiy ishlov, `confirmHttpErrorText`).
 */
export type AiConfirmGate =
  | { kind: "ack"; orders: { index: number; missing: AiBlockingCheckCode[] }[] }
  | { kind: "unavailable"; retryAfterSeconds: number }
  | { kind: "draft"; indexes: number[] };

const AI_DRAFT_GATE_CODES = new Set(["AI_DRAFT_REQUIRED", "AI_DRAFT_NOT_FOUND", "AI_DRAFT_ITEM_NOT_FOUND"]);
const DEFAULT_RETRY_AFTER_SECONDS = 5;

const toIndexes = (value: unknown): number[] =>
  Array.isArray(value) ? value.filter((item): item is number => Number.isInteger(item) && item >= 0) : [];

export const confirmGateError = (error: unknown): AiConfirmGate | null => {
  const response = (error as AxiosError | undefined)?.response;
  const body = response?.data;
  if (!body || typeof body !== "object") return null;
  const { code, orders, indexes, retry_after_seconds: retryAfter } = body as Record<string, unknown>;

  if (code === "CHECKS_NOT_ACKNOWLEDGED") {
    const list = Array.isArray(orders) ? orders : [];
    return {
      kind: "ack",
      orders: list.flatMap((entry) => {
        const { index, missing } = (entry ?? {}) as { index?: unknown; missing?: unknown };
        const codes = Array.isArray(missing) ? missing.filter(isBlockingCheckCode) : [];
        return Number.isInteger(index) && (index as number) >= 0 && codes.length > 0
          ? [{ index: index as number, missing: codes }]
          : [];
      }),
    };
  }
  if (code === "AI_CHECKS_UNAVAILABLE") {
    const fromBody = Number(retryAfter);
    const fromHeader = Number(response?.headers?.["retry-after"]);
    const seconds = [fromBody, fromHeader].find((value) => Number.isFinite(value) && value > 0);
    return { kind: "unavailable", retryAfterSeconds: Math.ceil(seconds ?? DEFAULT_RETRY_AFTER_SECONDS) };
  }
  if (typeof code === "string" && AI_DRAFT_GATE_CODES.has(code)) return { kind: "draft", indexes: toIndexes(indexes) };
  return null;
};
