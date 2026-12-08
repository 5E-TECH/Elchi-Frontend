import { useQuery } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";

/**
 * «KASSA TARKIBI» (ega 2026-12-07): kassadagi summa qaysi buyurtmalardan iborat. Hisob backendda (daftar FIFO —
 * eng eski buyurtmadan boshlab; `total` kassa invarianti bilan AYNI); FE faqat o'qiydi. Kalit `MY_CASHBOX_QUERY_KEY`
 * (`["cashbox", "my-cashbox"]`) ostida — har kassa harakatidan keyin `refreshCashboxQueries` (`["cashbox"]` prefiksi)
 * uni ham yangilaydi. `./index` dan import qilinmaydi: sahifa testlari u modulni mock qiladi.
 */
const BREAKDOWN_QUERY_KEY = ["cashbox", "my-cashbox", "breakdown"] as const;
export type BreakdownStage = "open" | "partial" | "covered" | "handed" | "nothing_due" | "credit";

export interface BreakdownRow {
  settlementId: string;
  orderId: string;
  orderNumber: string | null;
  kind: string;
  createdAt: string;
  amount: number;
  handed: number;
  open: number;
  stage: BreakdownStage;
}

export interface BreakdownSection {
  rows: BreakdownRow[];
  /** Oldindan topshirilgan qoldiq (musbat) yoki qarz (manfiy). */
  carry: number;
  leftover: number;
  debt: number;
  /** Σ summa − qoldiq. */
  total: number;
}

export interface CourierBreakdown extends BreakdownSection {
  courierId: string;
  cashboxBalance: number | null;
  /** Kassa − total; 0 bo'lmasa — buyurtmaga bog'lanmagan yozuv. `null` — kassa yo'q. */
  difference: number | null;
  truncated: boolean;
}

export interface BranchBreakdown {
  branchId: string;
  couriers: Array<BreakdownSection & { courierId: string; courierName: string | null }>;
  fromCouriersTotal: number;
  atCourier: BreakdownSection;
  atBranch: BreakdownSection;
  branchMarketPrepaid: number;
  toHqTotal: number;
  kassa: number | null;
  olinishiKerak: number;
  berilishiKerak: number;
  hqQarzi: number;
  truncated: boolean;
}

const STAGES = new Set<string>(["open", "partial", "covered", "handed", "nothing_due", "credit"]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const num = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};
const numOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === "" ? null : num(value);
const text = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";
const unwrap = (response: unknown): Record<string, unknown> =>
  isRecord(response) && isRecord(response.data) ? response.data : isRecord(response) ? response : {};

const readRows = (value: unknown): BreakdownRow[] =>
  (Array.isArray(value) ? value : []).filter(isRecord).map((row) => ({
    settlementId: text(row.settlement_id),
    orderId: text(row.order_id),
    orderNumber: text(row.order_number) || null,
    kind: text(row.kind) || "sale",
    createdAt: text(row.created_at),
    amount: num(row.amount),
    handed: num(row.handed),
    open: num(row.open),
    stage: (STAGES.has(text(row.stage)) ? text(row.stage) : "open") as BreakdownStage,
  }));

const readSection = (value: unknown): BreakdownSection => {
  const record = isRecord(value) ? value : {};
  return {
    rows: readRows(record.rows),
    carry: num(record.carry),
    leftover: num(record.leftover),
    debt: num(record.debt),
    total: num(record.total),
  };
};

export const readCourierBreakdown = (response: unknown): CourierBreakdown => {
  const data = unwrap(response);
  return {
    ...readSection(data),
    courierId: text(data.courier_id),
    cashboxBalance: numOrNull(data.cashbox_balance),
    difference: numOrNull(data.difference),
    truncated: data.truncated === true,
  };
};

export const readBranchBreakdown = (response: unknown): BranchBreakdown => {
  const data = unwrap(response);
  const fromCouriers = isRecord(data.from_couriers) ? data.from_couriers : {};
  const toHq = isRecord(data.to_hq) ? data.to_hq : {};
  return {
    branchId: text(data.branch_id),
    couriers: (Array.isArray(fromCouriers.couriers) ? fromCouriers.couriers : [])
      .filter(isRecord)
      .map((item) => ({
        ...readSection(item),
        courierId: text(item.courier_id),
        courierName: text(item.courier_name) || null,
      })),
    fromCouriersTotal: num(fromCouriers.total),
    atCourier: readSection(toHq.at_courier),
    atBranch: readSection(toHq.at_branch),
    branchMarketPrepaid: num(toHq.branch_market_prepaid),
    toHqTotal: num(toHq.total),
    kassa: numOrNull(data.kassa),
    olinishiKerak: num(data.olinishi_kerak),
    berilishiKerak: num(data.berilishi_kerak),
    hqQarzi: num(data.hq_qarzi),
    truncated: data.truncated === true,
  };
};

/** Kuryer kassasi tarkibi (kuryer — o'zi; menejer/superadmin — `courierId`). */
export const useCourierCashBreakdown = (options: { courierId?: string; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: [...BREAKDOWN_QUERY_KEY, "courier", options.courierId ?? "me"],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.CASHBOX.COURIER_BREAKDOWN, {
          params: options.courierId ? { courier_id: options.courierId } : undefined,
        })
        .then((res) => readCourierBreakdown(res.data)),
    enabled: options.enabled ?? true,
    meta: { silentError: true },
  });

/** Filial kassasi tarkibi (menejer — o'z filiali; superadmin — `branchId`). */
export const useBranchCashBreakdown = (options: { branchId?: string; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: [...BREAKDOWN_QUERY_KEY, "branch", options.branchId ?? "me"],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.CASHBOX.MANAGER_BREAKDOWN, {
          params: options.branchId ? { branch_id: options.branchId } : undefined,
        })
        .then((res) => readBranchBreakdown(res.data)),
    enabled: options.enabled ?? true,
    meta: { silentError: true },
  });
