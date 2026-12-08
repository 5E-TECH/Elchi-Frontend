import { api } from "../../../shared/api/instance";
import { API_ENDPOINTS } from "../../../shared/api";
import type {
  AdjustSalaryRequest,
  PaySalaryRequest,
  SalaryAccount,
  SalaryActor,
  SalaryBranch,
  SalaryChange,
  SalaryEntry,
  SalaryEntryKind,
  SalaryList,
  SalaryListParams,
  SalaryListRow,
  SalaryPayer,
  SalaryPaymentResult,
} from "../model/types";

/** Javoblar `{ statusCode, message, data }`; konvertsiz shakl ham o'qiladi. */

type Raw = Record<string, unknown>;

const asRecord = (value: unknown): Raw | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Raw) : null;

const unwrap = (value: unknown): unknown => {
  const record = asRecord(value);
  if (record && "data" in record && ("statusCode" in record || "message" in record || Object.keys(record).length === 1))
    return record.data;
  return value;
};

const toNumber = (value: unknown): number => {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
};

const toNullableNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
};

const toText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";

const toNullableText = (value: unknown): string | null => toText(value) || null;

/** `YYYY-MM-DD` (to'liq ISO kelsa — sana qismi). */
const toDay = (value: unknown): string | null => {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(toText(value));
  return match ? match[1] : null;
};

const toPayer = (value: unknown): SalaryPayer | null => (value === "hq" || value === "branch" ? value : null);

const ENTRY_KINDS: readonly SalaryEntryKind[] = ["accrual", "payment", "reversal", "adjustment"];
const toKind = (value: unknown): SalaryEntryKind =>
  ENTRY_KINDS.includes(value as SalaryEntryKind) ? (value as SalaryEntryKind) : "adjustment";

const toActor = (value: unknown): SalaryActor | null => {
  const item = asRecord(value);
  const id = toText(item?.id);
  if (!item || !id) return null;
  return { id, name: toNullableText(item.name), role: toNullableText(item.role) };
};

const toBranch = (value: unknown): SalaryBranch | null => {
  const item = asRecord(value);
  const id = toText(item?.id);
  if (!item || !id) return null;
  return { id, name: toNullableText(item.name), ownership: toNullableText(item.ownership) };
};

export const normalizeSalaryListRow = (value: unknown): SalaryListRow => {
  const item = asRecord(value) ?? {};
  const last = asRecord(item.last_payment);
  return {
    userId: toText(item.user_id),
    name: toText(item.name),
    role: toText(item.role),
    phoneNumber: toNullableText(item.phone_number),
    status: toText(item.status),
    isDeleted: item.is_deleted === true,
    salary: toNumber(item.salary),
    paymentDay: toNullableNumber(item.payment_day),
    hiredAt: toDay(item.hired_at),
    payer: toPayer(item.payer) ?? "hq",
    payerExplicit: toPayer(item.payer_explicit),
    branch: toBranch(item.branch),
    balance: toNumber(item.balance),
    lastAccruedPeriod: toNullableText(item.last_accrued_period),
    nextPaymentDate: toDay(item.next_payment_date),
    lastPayment: last
      ? { amount: toNumber(last.amount), date: toNullableText(last.date), method: toNullableText(last.method) }
      : null,
  };
};

export const normalizeSalaryList = (value: unknown): SalaryList => {
  const data = asRecord(unwrap(value)) ?? {};
  const totals = asRecord(data.totals) ?? {};
  const rows = Array.isArray(data.rows) ? data.rows.map(normalizeSalaryListRow) : [];
  return {
    scope: data.scope === "branch" ? "branch" : "main",
    branchId: toNullableText(data.branch_id),
    rows,
    totals: {
      count: "count" in totals ? toNumber(totals.count) : rows.length,
      balance: toNumber(totals.balance),
      debt: toNumber(totals.debt),
    },
  };
};

export const normalizeSalaryEntry = (value: unknown): SalaryEntry => {
  const item = asRecord(value) ?? {};
  return {
    id: toText(item.id),
    kind: toKind(item.kind),
    amount: toNumber(item.amount),
    balanceAfter: toNumber(item.balance_after),
    period: toNullableText(item.period),
    periodStart: toDay(item.period_start),
    periodEnd: toDay(item.period_end),
    workedDays: toNullableNumber(item.worked_days),
    periodDays: toNullableNumber(item.period_days),
    rate: toNullableNumber(item.rate),
    paymentMethod: toNullableText(item.payment_method),
    cashboxType: toNullableText(item.cashbox_type),
    branchId: toNullableText(item.branch_id),
    reversesEntryId: toNullableText(item.reverses_entry_id),
    reversed: item.reversed === true,
    comment: toNullableText(item.comment),
    createdAt: toNullableText(item.created_at),
    createdBy: toActor(item.created_by),
  };
};

export const normalizeSalaryAccount = (value: unknown): SalaryAccount => {
  const data = asRecord(unwrap(value)) ?? {};
  const user = asRecord(data.user) ?? {};
  return {
    user: {
      id: toText(user.id),
      name: toText(user.name),
      role: toText(user.role),
      status: toText(user.status),
      salary: toNumber(user.salary),
      paymentDay: toNullableNumber(user.payment_day),
      hiredAt: toDay(user.hired_at),
      payer: toPayer(user.payer) ?? "hq",
      payerExplicit: toPayer(user.payer_explicit),
      branch: toBranch(user.branch),
    },
    balance: toNumber(data.balance),
    lastAccruedPeriod: toNullableText(data.last_accrued_period),
    nextPaymentDate: toDay(data.next_payment_date),
    entries: Array.isArray(data.entries) ? data.entries.map(normalizeSalaryEntry) : [],
  };
};

export const normalizeSalaryChange = (value: unknown): SalaryChange => {
  const item = asRecord(value) ?? {};
  return {
    id: toText(item.id),
    kind: item.kind === "initial" ? "initial" : "change",
    oldSalary: toNullableNumber(item.old_salary),
    newSalary: toNullableNumber(item.new_salary),
    oldPaymentDay: toNullableNumber(item.old_payment_day),
    newPaymentDay: toNullableNumber(item.new_payment_day),
    oldPayer: toPayer(item.old_payer),
    newPayer: toPayer(item.new_payer),
    oldHiredAt: toDay(item.old_hired_at),
    newHiredAt: toDay(item.new_hired_at),
    effectiveFrom: toDay(item.effective_from),
    reason: toNullableText(item.reason),
    createdAt: toNullableText(item.created_at),
    changedBy: toActor(item.changed_by),
  };
};

export const normalizeSalaryChanges = (value: unknown): SalaryChange[] => {
  const data = unwrap(value);
  return Array.isArray(data) ? data.map(normalizeSalaryChange) : [];
};

export const normalizeSalaryPaymentResult = (value: unknown): SalaryPaymentResult => {
  const data = asRecord(unwrap(value)) ?? {};
  const entry = asRecord(data.entry) ?? {};
  const balanceAfter = toNumber(data.balance_after ?? entry.balance_after);
  return {
    entryId: toText(entry.id),
    userId: toText(entry.user_id),
    kind: toKind(entry.kind),
    amount: toNumber(entry.amount),
    balanceAfter,
    advance: data.advance === true || balanceAfter < 0,
    idempotent: data.idempotent === true,
  };
};

export const getSalaryList = async ({ scope, branchId }: SalaryListParams): Promise<SalaryList> => {
  const params: Record<string, string> = { scope };
  if (branchId) params.branch_id = branchId;
  const response = await api.get(API_ENDPOINTS.FINANCE.SALARIES, { params });
  return normalizeSalaryList(response.data);
};

export const getMySalaryAccount = async (): Promise<SalaryAccount> => {
  const response = await api.get(API_ENDPOINTS.FINANCE.SALARIES_ME);
  return normalizeSalaryAccount(response.data);
};

export const getSalaryAccount = async (userId: string): Promise<SalaryAccount> => {
  const response = await api.get(API_ENDPOINTS.FINANCE.SALARY_ACCOUNT(userId));
  return normalizeSalaryAccount(response.data);
};

export const getSalaryChanges = async (userId: string): Promise<SalaryChange[]> => {
  const response = await api.get(API_ENDPOINTS.FINANCE.SALARY_CHANGES(userId));
  return normalizeSalaryChanges(response.data);
};

/** `Idempotency-Key` MAJBURIY: natija noma'lum bo'lsa (504, tarmoq) o'sha kalit bilan qayta urinish xavfsiz. */
export const paySalary = async ({
  body,
  idempotencyKey,
}: {
  body: PaySalaryRequest;
  idempotencyKey: string;
}): Promise<SalaryPaymentResult> => {
  const response = await api.post(API_ENDPOINTS.FINANCE.SALARY_PAY, body, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return normalizeSalaryPaymentResult(response.data);
};

export const adjustSalary = async ({
  body,
  idempotencyKey,
}: {
  body: AdjustSalaryRequest;
  idempotencyKey: string;
}): Promise<SalaryPaymentResult> => {
  const response = await api.post(API_ENDPOINTS.FINANCE.SALARY_ADJUST, body, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return normalizeSalaryPaymentResult(response.data);
};

export const reverseSalaryPayment = async ({
  entryId,
  comment,
}: {
  entryId: string;
  comment: string;
}): Promise<SalaryPaymentResult> => {
  const response = await api.post(API_ENDPOINTS.FINANCE.SALARY_REVERSE(entryId), { comment });
  return normalizeSalaryPaymentResult(response.data);
};

export const newSalaryKey = (): string =>
  typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `sal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
