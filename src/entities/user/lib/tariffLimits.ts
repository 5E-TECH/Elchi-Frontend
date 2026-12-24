export type TariffMode = "home" | "center";

export interface TariffLimit {
  amount: number;
  /** Chegarani belgilagan menejer / kuryer yoki market. */
  name: string | null;
}

type ByMode<T> = Record<TariffMode, T>;

export interface TariffLimits {
  /** Market tarifi kamida. */
  marketMin: ByMode<TariffLimit | null>;
  /** Menejer / kuryer tarifi ko'pi bilan. */
  sellerMax: ByMode<TariffLimit | null>;
  /** Pochta shu market buyurtmasida vaqtincha qoplayotgan summa. */
  coveredLoss: ByMode<number>;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const readLimit = (value: unknown): TariffLimit | null => {
  const row = record(value);
  const amount = Number(row.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return { amount, name: typeof row.name === "string" && row.name.trim() ? row.name.trim() : null };
};

const readLoss = (value: unknown) => Math.max(Number(value) || 0, 0);

/** `{ data: {...} }` yoki o'ramsiz javob → `TariffLimits`. */
export const readTariffLimits = (payload: unknown): TariffLimits => {
  const root = record(payload);
  const data = "data" in root ? record(root.data) : root;
  const min = record(data.market_min);
  const max = record(data.seller_max);
  const loss = record(data.covered_loss);
  return {
    marketMin: { home: readLimit(min.home), center: readLimit(min.center) },
    sellerMax: { home: readLimit(max.home), center: readLimit(max.center) },
    coveredLoss: { home: readLoss(loss.home), center: readLoss(loss.center) },
  };
};

export type TariffIssue = { kind: "min" | "max"; limit: TariffLimit };

/**
 * Backend qoidasi bilan bir xil: market tarifi faqat O'ZGARGANDA, menejer / kuryer tarifi faqat OSHGANDA tekshiriladi
 * (`current` — saqlangan tarif; yangi foydalanuvchida `null`).
 */
export const findTariffIssue = (
  limits: TariffLimits | undefined,
  target: "market" | "seller",
  mode: TariffMode,
  next: number,
  current: number | null,
): TariffIssue | null => {
  if (!limits) return null;
  if (target === "market") {
    const limit = limits.marketMin[mode];
    return limit && next !== current && next < limit.amount ? { kind: "min", limit } : null;
  }
  const limit = limits.sellerMax[mode];
  return limit && next > (current ?? 0) && next > limit.amount ? { kind: "max", limit } : null;
};
