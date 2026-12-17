/**
 * «PUL HOLATI» (BE `handover` maydoni, ega 2026-12-07).
 *
 * Kuryer va filial menejeri market to'lovi o'rniga O'Z PULINI ko'radi: buyurtma puli keyingi tomonga (kuryer → filial
 * yoki HQ, filial → HQ) yetganmi, qisman yoki hali yo'q. Hisob backendda (FIFO — eng eski buyurtmadan boshlab), FE faqat
 * o'qiydi va chizadi. `handover: null` yoki maydon yo'q — noma'lum (belgi chizilmaydi).
 *
 * ⚠️ «Topshirish / Topshirildi» so'zi UI'da bekor buyurtmani MARKETGA topshirish uchun band — bu yerda kalitlar
 * `cashHandover.*` va matnlar «Pul …».
 */
import type { Tone } from "../../shared/ui/primitives/tone";
import type { CashHandoverFilter } from "../order/types/order";

export type CashHandoverStage = "open" | "partial" | "covered" | "handed" | "nothing_due";
export type BranchCashStage = CashHandoverStage | "at_courier";

export interface CashHandoverLeg {
  stage: CashHandoverStage;
  /** Shu bo'g'indagi summa (so'm). */
  amount: number;
  /** Topshirilgan yoki oldindan topshirilgan puldan qoplangan qism. */
  handed: number;
  /** Hali topshirilishi kerak bo'lgan qism. */
  open: number;
}

export interface OrderCashHandover {
  /** Kuryer → filial (`to: "branch"`) yoki HQ kuryeri → HQ (`to: "hq"`). */
  courier: (CashHandoverLeg & { to: "branch" | "hq" }) | null;
  /** Filial → HQ; pul hali kuryerda bo'lsa — `at_courier`. */
  branch: (Omit<CashHandoverLeg, "stage"> & { stage: BranchCashStage; paid_to_market_by_branch: number }) | null;
}

const STAGES = new Set<string>(["open", "partial", "covered", "handed", "nothing_due"]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asAmount = (value: unknown): number => {
  const amount = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(amount) ? amount : 0;
};

const readLeg = (raw: unknown, extraStage?: string): CashHandoverLeg | null => {
  if (!isRecord(raw)) return null;
  const stage = typeof raw.stage === "string" ? raw.stage : "";
  if (!STAGES.has(stage) && stage !== extraStage) return null;
  return {
    stage: stage as CashHandoverStage,
    amount: asAmount(raw.amount),
    handed: asAmount(raw.handed),
    open: asAmount(raw.open),
  };
};

/** Buyurtmadagi `handover` maydoni; noma'lum / buzuq — `null`. */
export const readOrderCashHandover = (order: unknown): OrderCashHandover | null => {
  if (!isRecord(order) || !isRecord(order.handover)) return null;
  const raw = order.handover;
  const courierLeg = readLeg(raw.courier);
  const branchLeg = readLeg(raw.branch, "at_courier");
  const courier =
    courierLeg && isRecord(raw.courier)
      ? { ...courierLeg, to: raw.courier.to === "hq" ? ("hq" as const) : ("branch" as const) }
      : null;
  const branch =
    branchLeg && isRecord(raw.branch)
      ? {
          ...branchLeg,
          stage: branchLeg.stage as BranchCashStage,
          paid_to_market_by_branch: asAmount(raw.branch.paid_to_market_by_branch),
        }
      : null;
  return courier || branch ? { courier, branch } : null;
};

/** Belgi: matn kaliti (`orders:cashHandover.*`), qiymatlar va rang. */
export interface CashHandoverBadgeView {
  key: string;
  values: { handed: number; amount: number; open: number };
  tone: Tone;
}

const STAGE_TONE: Record<BranchCashStage, Tone> = {
  open: "warning",
  partial: "info",
  covered: "info",
  handed: "success",
  nothing_due: "neutral",
  at_courier: "warning",
};

const viewOf = (prefix: string, leg: Pick<CashHandoverLeg, "handed" | "amount" | "open">, stage: BranchCashStage) => ({
  key: `cashHandover.${prefix}.${stage}`,
  values: { handed: leg.handed, amount: leg.amount, open: leg.open },
  tone: STAGE_TONE[stage],
});

/**
 * Ko'rsatiladigan bitta belgi — so'rovchi roliga qarab:
 *  • kuryer — o'z bo'g'ini (`courier` / `courierHq`: «Pul sizda», «Filialga topshirilgan» …);
 *  • menejer / superadmin — eng ilg'or bo'g'in: filial bo'g'ini (pul kuryerda bo'lsa — kuryer bo'g'ini
 *    «Pul kuryerda» ko'rinishida), HQ kuryeri sotuvida — kuryer bo'g'ini (`courierHqStaff`).
 */
export const cashHandoverBadge = (
  handover: OrderCashHandover | null,
  role: string | null | undefined,
): CashHandoverBadgeView | null => {
  if (!handover) return null;
  const isCourier = (role ?? "").trim().toLowerCase() === "courier";
  const { courier, branch } = handover;
  if (isCourier) {
    if (!courier) return null;
    return viewOf(courier.to === "hq" ? "courierHq" : "courier", courier, courier.stage);
  }
  if (branch) {
    if (branch.stage === "at_courier") {
      return courier ? viewOf("staffCourier", courier, courier.stage) : viewOf("branch", branch, "at_courier");
    }
    return viewOf("branch", branch, branch.stage);
  }
  if (courier) return viewOf(courier.to === "hq" ? "staffCourierHq" : "staffCourier", courier, courier.stage);
  return null;
};

// ── «Pul holati» filtri (ega 2026-12-18, BE #973 / #980) ─────────────────
/** Filtr qiymatlari — belgi rangi bo'yicha guruh: `open` (sariq), `partial` (ko'k), `handed` (yashil). */
export const CASH_HANDOVER_FILTERS: readonly CashHandoverFilter[] = ["open", "partial", "handed"];

export const isCashHandoverFilter = (value: unknown): value is CashHandoverFilter =>
  typeof value === "string" && (CASH_HANDOVER_FILTERS as readonly string[]).includes(value);

/** URL'dagi qiymat → filtr (kichik harf, bo'shliqsiz); noma'lum — bo'sh (backend noma'lumiga 400 beradi). */
export const parseCashHandoverFilter = (value: unknown): CashHandoverFilter | "" => {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  return isCashHandoverFilter(text) ? text : "";
};

/** Backend ruxsati bilan bir xil: kuryer, menejer, filial, superadmin, admin; registrator va market — 403. */
const CASH_HANDOVER_FILTER_ROLES = new Set(["superadmin", "admin", "manager", "branch", "courier"]);

export const canFilterCashHandover = (role: string | null | undefined): boolean =>
  CASH_HANDOVER_FILTER_ROLES.has(String(role ?? "").trim().toLowerCase());
