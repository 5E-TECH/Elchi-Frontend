import type { TFunction } from "i18next";
import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";
import type { TariffIssue, TariffLimits, TariffMode } from "../../../entities/user/lib/tariffLimits";

/** Tarif maydoni ostidagi ko'rsatma: chegara va (marketda) Pochta vaqtincha qoplayotgan summa. */
export const tariffLimitHint = (
  t: TFunction,
  language: string,
  limits: TariffLimits | undefined,
  target: "market" | "seller",
  mode: TariffMode,
): string | undefined => {
  if (!limits) return undefined;
  const limit = target === "market" ? limits.marketMin[mode] : limits.sellerMax[mode];
  const parts: string[] = [];
  if (limit) {
    parts.push(
      t(target === "market" ? "v2.tariffLimits.minHint" : "v2.tariffLimits.maxHint", {
        amount: formatMoneyLocalized(limit.amount, { language }),
        name: limit.name ?? "—",
      }),
    );
  }
  if (target === "market" && limits.coveredLoss[mode] > 0) {
    parts.push(
      t("v2.tariffLimits.covered", { amount: formatMoneyLocalized(limits.coveredLoss[mode], { language }) }),
    );
  }
  return parts.join(" ") || undefined;
};

export const tariffIssueText = (t: TFunction, language: string, issue: TariffIssue): string =>
  t(issue.kind === "min" ? "v2.tariffLimits.minError" : "v2.tariffLimits.maxError", {
    amount: formatMoneyLocalized(issue.limit.amount, { language }),
    name: issue.limit.name ?? "—",
  });
