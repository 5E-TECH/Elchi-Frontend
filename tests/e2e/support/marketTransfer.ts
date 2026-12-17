/**
 * (2026-12-17, Dilshod) «Marketga o'tkazma» qarshi tomoni e2e soxta ma'lumotlari: filial → market o'tkazmasining
 * filial kassasidagi va market kassasidagi oyoqlari, `GET finance/history/:id` → `market_transfer` (backend
 * Elchi-Backend 42108199, `cashbox-history-market-transfer.ts`). Faqat o'qish — `setupShellSession` yetadi.
 */

/** Bugungi, lekin o'tgan vaqt (yarim tundan keyin darhol — kun boshiga qisiladi). */
const today = (minutesAgo: number) => {
  const now = Date.now();
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return new Date(Math.max(now - minutesAgo * 60_000, midnight + (600 - minutesAgo) * 1000)).toISOString();
};

const PAID_AT = today(30);
const SUPERADMIN = { id: "1", name: "Shodiyor Ergashev", role: "superadmin", phone_number: "+998900000000" };
const TRANSFER_ID = "e2e0c0de-0000-4000-8000-000000048812";

export const BRANCH_ID = "15";
export const MARKET_ID = "201";

const marketTransfer = (leg: "payer" | "market") => ({
  variant: "branch_click_market",
  leg,
  amount: 1_200_000,
  market: { id: MARKET_ID, name: "Baraka Shop", phone_number: "+998901234567" },
  from: {
    kind: "branch",
    id: BRANCH_ID,
    name: "Buxoro filiali",
    phone_number: null,
    manager: { id: "15001", name: "Akmal Karimov", phone_number: "+998915551234" },
    via_branch: null,
  },
});

const branchLeg = {
  id: "48812",
  amount: 1_200_000,
  operation_type: "expense",
  source_type: "branch_to_main",
  payment_method: "click_to_market",
  cashbox_id: "20",
  cashbox_type: "branch",
  branch_leg: true,
  balance_after: 3_450_000,
  createdByUser: SUPERADMIN,
  payment_date: PAID_AT,
  createdAt: PAID_AT,
  transfer_id: TRANSFER_ID,
};

const marketLeg = {
  id: "48815",
  amount: 1_200_000,
  operation_type: "expense",
  source_type: "market_payment",
  payment_method: "click_to_market",
  cashbox_id: "30",
  cashbox_type: "markets",
  balance_after: 2_300_000,
  createdByUser: SUPERADMIN,
  payment_date: PAID_AT,
  createdAt: PAID_AT,
  transfer_id: TRANSFER_ID,
};

const detail = (row: typeof branchLeg | typeof marketLeg, extra: Record<string, unknown>) => ({
  ...row,
  cashbox: { id: row.cashbox_id, cashbox_type: row.cashbox_type },
  created_by_user: SUPERADMIN,
  correction: null,
  ...extra,
});

/** `setupShellSession` handler'lari: ikki kassa sahifasi va ikki yozuv tafsiloti. */
export const marketTransferHandlers = () => ({
  [`finance/cashbox/user/${BRANCH_ID}`]: {
    cashbox: { id: "20", cashbox_type: "branch", user_id: BRANCH_ID, balance: 3_450_000 },
    history: [branchLeg],
    user: { id: BRANCH_ID, name: "Buxoro filiali", role: "branch" },
    olinishi_kerak: 3_450_000,
  },
  // Filial sahifasi tarixi — `GET finance/history?user_id=15&cashbox_type=branch` (faqat filial qatorlari).
  "finance/history": { items: [branchLeg], meta: { page: 1, limit: 100, total: 1, totalPages: 1 } },
  [`finance/cashbox/user/${MARKET_ID}`]: {
    cashbox: { id: "30", cashbox_type: "markets", user_id: MARKET_ID, balance: 2_300_000 },
    history: [marketLeg],
    user: { id: MARKET_ID, name: "Baraka Shop", role: "market", phone_number: "+998901234567" },
    berilishi_kerak: 2_300_000,
  },
  "finance/history/48812": detail(branchLeg, { market_transfer: marketTransfer("payer") }),
  "finance/history/48815": detail(marketLeg, {
    source_user: { id: MARKET_ID, name: "Baraka Shop", role: "market", phone_number: "+998901234567" },
    market_transfer: marketTransfer("market"),
  }),
});
