import type { Page } from "@playwright/test";
import { OVERVIEW_PAGE_DATA } from "./paymentCorrection";

/**
 * T6-FE-2 (N2) e2e soxta ma'lumotlari: superadmin `/payments` tarixida tuzatiladigan to'lovlar (`correctable`, backend
 * #623 `correctable.transfer`) va `POST finance/history/:id/reverse | correct-amount` javoblari (ketma-ket ssenariy).
 * Yozuvlar `setupShellSession` dan KEYIN ro'yxatdan o'tadi — faqat shu ikki POST ushlanadi, qolgani (GET, OPTIONS)
 * `route.fallback()` bilan sessiya ishlovchisiga o'tadi (boshqa yozish so'rovi baribir `leaked`).
 */

const now = Date.now();
const minutesAgo = (minutes: number) => {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return new Date(Math.max(now - minutes * 60_000, midnight + (600 - minutes) * 1000)).toISOString();
};
const daysFromNow = (days: number) => new Date(now + days * 86_400_000).toISOString();

const MAIN = { id: "1", balance: 24_615_000, cashbox_type: "main" };
const COURIER = { id: "263", name: "Jasur Tursunov", phone_number: "+998904121855", role: "courier" };
const MARKET = { id: "101", name: "Baraka Shop", phone_number: "+998903001122", role: "market" };
const MAIN_RECEIVER = { cashbox_type: "main", branch_id: null, name: null };

const leg = (row: Record<string, unknown>) => ({ cashbox_id: "1", cashbox_type: "main", cashbox: MAIN, correction: null, ...row });

const courierPayment = () =>
  leg({
    id: "4512",
    amount: 1_850_000,
    operation_type: "income",
    source_type: "courier_payment",
    payment_method: "cash",
    comment: "Kunlik topshiriq",
    source_user: COURIER,
    payment_date: minutesAgo(30),
    createdAt: minutesAgo(30),
  });

const marketPayment = () =>
  leg({
    id: "4498",
    amount: 2_400_000,
    operation_type: "expense",
    source_type: "market_payment",
    payment_method: "click",
    comment: "Oktabr, 1-hafta hisobi",
    source_user: MARKET,
    payment_date: minutesAgo(90),
    createdAt: minutesAgo(90),
  });

const lockedPayment = () =>
  leg({
    id: "3987",
    amount: 1_275_000,
    operation_type: "expense",
    source_type: "market_payment",
    payment_method: "click",
    comment: "Avgust, 4-hafta hisobi",
    source_user: { id: "102", name: "Nur Elektronika", phone_number: "+998712004545", role: "market" },
    payment_date: "2026-09-02T12:30:00.000Z",
    createdAt: "2026-09-02T12:30:00.000Z",
  });

/** Boshqa filialga o'tgan kuryerdan olingan pul (`COURIER_MOVED` — ega qarori 2026-11-03). */
const movedCourierPayment = () =>
  leg({
    id: "4475",
    amount: 640_000,
    operation_type: "income",
    source_type: "courier_payment",
    payment_method: "cash",
    comment: "Kechagi topshiriq",
    source_user: { id: "271", name: "Sardor Aliyev", phone_number: "+998915550011", role: "courier" },
    payment_date: minutesAgo(240),
    createdAt: minutesAgo(240),
  });

/**
 * (2026-11-26) «Filialdan marketga o'tkazma» — asosiy kassadagi iz oyog'i (`branch_to_main` kirim, click_to_market):
 * faqat QAYTARILADI (`edit_allowed: false`).
 */
const branchToMarketTransfer = () =>
  leg({
    id: "4530",
    amount: 250_000,
    operation_type: "income",
    source_type: "branch_to_main",
    payment_method: "click_to_market",
    comment: "Filial marketga o'zi o'tkazdi",
    source_user_id: "15",
    source_branch: { id: "15", name: "Urgut filiali" },
    payment_date: minutesAgo(20),
    createdAt: minutesAgo(20),
  });

/** (2026-12-19) Oddiy «Filialdan bosh ofisga o'tkazma» — asosiy kassa kirimi: qaytariladi va summasi tahrirlanadi. */
const branchToMainTransfer = () =>
  leg({
    id: "4540",
    amount: 15_000_000,
    operation_type: "income",
    source_type: "branch_to_main",
    payment_method: "cash",
    comment: "Filial kunlik tushumi",
    source_user_id: "15",
    source_branch: { id: "15", name: "Urgut filiali" },
    payment_date: minutesAgo(25),
    createdAt: minutesAgo(25),
  });

export const CORRECTION_DEADLINE = daysFromNow(30);

/** `GET finance/history/:id` — superadmin tafsiloti `correctable` bilan. */
export const correctionDetails = () => ({
  "finance/history/4512": {
    ...courierPayment(),
    correctable: {
      allowed: true,
      deadline: CORRECTION_DEADLINE,
      window_days: 30,
      root_history_id: "4512",
      transfer: {
        kind: "courier_payment",
        payment_method: "cash",
        amount: 1_850_000,
        receiver: MAIN_RECEIVER,
        courier: { id: COURIER.id, name: COURIER.name },
        market: null,
      },
    },
  },
  "finance/history/4498": {
    ...marketPayment(),
    correctable: {
      allowed: true,
      deadline: CORRECTION_DEADLINE,
      window_days: 30,
      root_history_id: "4498",
      transfer: {
        kind: "market_payment",
        payment_method: "click",
        amount: 2_400_000,
        receiver: MAIN_RECEIVER,
        courier: null,
        market: { id: MARKET.id, name: MARKET.name },
      },
    },
  },
  "finance/history/4530": {
    ...branchToMarketTransfer(),
    correctable: {
      allowed: true,
      deadline: CORRECTION_DEADLINE,
      window_days: 30,
      edit_allowed: false,
      root_history_id: "4530",
      transfer: {
        kind: "market_payment",
        variant: "branch_click_market",
        payment_method: "click_to_market",
        amount: 250_000,
        receiver: { cashbox_type: "branch", branch_id: "15", name: "Urgut filiali" },
        courier: null,
        market: { id: MARKET.id, name: MARKET.name },
      },
    },
  },
  "finance/history/4540": {
    ...branchToMainTransfer(),
    correctable: {
      allowed: true,
      deadline: CORRECTION_DEADLINE,
      window_days: 30,
      edit_allowed: true,
      root_history_id: "4540",
      transfer: {
        kind: "branch_payment",
        variant: "branch",
        payment_method: "cash",
        amount: 15_000_000,
        receiver: { cashbox_type: "branch", branch_id: "15", name: "Urgut filiali" },
        courier: null,
        market: null,
      },
    },
  },
  "finance/history/3987": {
    ...lockedPayment(),
    correctable: {
      allowed: false,
      code: "WINDOW_EXPIRED",
      deadline: "2026-10-02T12:30:00.000Z",
      window_days: 30,
      root_history_id: "3987",
      transfer: null,
    },
  },
  "finance/history/4475": {
    ...movedCourierPayment(),
    correctable: {
      allowed: false,
      code: "COURIER_MOVED",
      deadline: daysFromNow(29),
      window_days: 30,
      root_history_id: "4475",
      transfer: null,
    },
  },
});

/** `/payments` sahifasi: KPI, grafik, tarix (olti to'lov) va tafsilotlar. */
export const correctionPageData = () => {
  const items = [
    branchToMarketTransfer(),
    branchToMainTransfer(),
    courierPayment(),
    marketPayment(),
    movedCourierPayment(),
    lockedPayment(),
  ];
  return {
    ...OVERVIEW_PAGE_DATA,
    "finance/history": { items, meta: { page: 1, limit: 10, total: items.length, totalPages: 1 } },
    ...correctionDetails(),
  };
};

export type CorrectionReply = { status: number; body?: Record<string, unknown> } | "abort";

const created = (path: string) => ({
  statusCode: 201,
  message: "ok",
  data: {
    correction: { id: "12", action: path.endsWith("/reverse") ? "reverse" : "edit" },
    cashboxes: [],
    idempotent: false,
  },
});

/**
 * Tuzatish POST'lari: har so'rov tana va `Idempotency-Key` bilan yoziladi; javob — `replies` navbatidan (tugasa 201).
 * `"abort"` — javobsiz (tarmoq uzildi).
 */
export const mockCorrectionPosts = async (page: Page, replies: CorrectionReply[] = []) => {
  const posts: Array<{ path: string; body: unknown; key: string | undefined }> = [];
  await page.context().route(/\/finance\/history\/\d+\/(reverse|correct-amount)(\?.*)?$/, async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.fallback();
    const path = new URL(request.url()).pathname.replace(/^\//, "");
    posts.push({ path, body: request.postDataJSON(), key: (await request.allHeaders())["idempotency-key"] });
    const reply = replies.shift() ?? { status: 201 };
    if (reply === "abort") return route.abort("failed");
    const origin = (await request.headerValue("origin")) ?? "http://127.0.0.1:4173";
    return route.fulfill({
      status: reply.status,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": "*",
      },
      body: JSON.stringify(reply.body ?? created(path)),
    });
  });
  return { posts };
};

/**
 * `SHIFT_REQUIRED` → «Smenani ochish»: asosiy kassa smenasi yopiq (`GET finance/shift/current` — `shift: null`)
 * `POST finance/shift/open` gacha; ochish tanasi `opens` ga yoziladi, keyin smena ochiq.
 */
export const mockCorrectionShift = async (page: Page) => {
  const state = { shift: null as Record<string, unknown> | null, opens: [] as unknown[] };
  await page.context().route(/\/finance\/shift\/(current|open)(\?.*)?$/, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    const origin = (await request.headerValue("origin")) ?? "http://127.0.0.1:4173";
    const fulfill = (status: number, data: unknown) =>
      route.fulfill({
        status,
        contentType: "application/json",
        headers: {
          "access-control-allow-origin": origin,
          "access-control-allow-credentials": "true",
          "access-control-allow-headers": "*",
        },
        body: JSON.stringify({ statusCode: status, message: "ok", data }),
      });
    if (request.method() === "POST" && request.url().includes("/finance/shift/open")) {
      state.opens.push(request.postDataJSON());
      state.shift = { id: "92", status: "open", opened_by: "42", opened_at: new Date().toISOString() };
      return fulfill(201, state.shift);
    }
    if (request.method() === "GET" && request.url().includes("/finance/shift/current")) {
      return fulfill(200, { shift: state.shift, required: true });
    }
    return route.fallback();
  });
  return state;
};

/**
 * `GET finance/**` ustidan boshqaruv (sessiya ishlovchisidan keyin ro'yxatdan o'tadi, boshqa so'rovlar — `fallback`):
 *  - `down = true` — server javob bermaydi (brauzer «onlayn», so'rov javobsiz: «Wi-Fi bor, server yo'q»);
 *  - `override[path]` — yo'l javobini almashtirish (masalan POST hukmidan keyin tafsilot `correctable` i qulfga o'tadi).
 */
export const controlFinanceGets = async (page: Page) => {
  const control = { down: false, override: {} as Record<string, unknown> };
  await page.context().route(/\/finance\//, async (route) => {
    const request = route.request();
    if (request.method() !== "GET") return route.fallback();
    if (control.down) return route.abort("failed");
    const path = new URL(request.url()).pathname.replace(/^\//, "");
    if (!(path in control.override)) return route.fallback();
    const origin = (await request.headerValue("origin")) ?? "http://127.0.0.1:4173";
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": "*",
      },
      body: JSON.stringify({ statusCode: 200, message: "ok", data: control.override[path] }),
    });
  });
  return control;
};
