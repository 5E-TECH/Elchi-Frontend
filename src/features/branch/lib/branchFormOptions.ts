import { useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { queryKeys } from "../../../shared/config/queryKeys";
import { getBranches } from "../../../entities/branch/api/branchApi";
import type { Branch } from "../../../entities/branch";
import { FULL_LIST_LIMIT, REFERENCE_LIST_STALE_MS } from "../../../shared/config/listLimits";

export const useParentBranchOptions = (enabled: boolean) =>
  useQuery({
    // To'liq ro'yxat (ilgari `limit: 200`, backend 100 ga kesardi — 101-filial «Yuqori filial» tanlovida yo'q edi).
    queryKey: queryKeys.branches.list({ page: 1, limit: FULL_LIST_LIMIT, status: "active" }),
    queryFn: () => getBranches({ page: 1, limit: FULL_LIST_LIMIT, status: "active" }),
    enabled,
    staleTime: REFERENCE_LIST_STALE_MS,
  });

/**
 * Yuqori filial bo'la oladigan filiallar (yaratish va tahrirlash oynalari uchun).
 * PICKUP boshqa filialdan kelgan qopni qabul qila olmaydi (backend: "PICKUP
 * filial boshqa filialdan kelgan batchni qabul qila olmaydi"), shuning uchun u
 * hech kimning yuqori filiali bo'lmasligi kerak — aks holda bola filialning
 * qoplari jo'natiladi, lekin hech qachon qabul qilinmaydi.
 */
export const filterParentCandidates = (branches: Branch[] | undefined): Branch[] =>
  (branches ?? []).filter((branch) => String(branch.type ?? "").toUpperCase() !== "PICKUP");

export const getBranchTypeOptions = (t: TFunction) => [
  { value: "HQ", label: t("branchTypes.HQ"), disabled: true },
  { value: "PICKUP", label: t("branchTypes.pickup") },
  { value: "REGIONAL", label: t("branchTypes.regional") },
  { value: "HYBRID", label: t("branchTypes.hybrid") },
];

const getIndent = (level?: number) => {
  const depth = Math.max((level ?? 1) - 1, 0);
  return depth > 0 ? `${"— ".repeat(depth)}` : "";
};

const getTypeLabel = (branch: Branch, t: TFunction) => {
  if (!branch.type) return t("branchTypes.unknown");
  if (branch.type === "HQ") return t("branchTypes.HQ");

  const branchTypeKey = branch.type.toLowerCase();
  return t(`branchTypes.${branchTypeKey}`);
};

export const getParentBranchOptions = (
  branches: Branch[] | undefined,
  t: TFunction,
  excludeBranchId?: string,
) =>
  (branches ?? [])
    .filter((branch) => branch.id !== excludeBranchId && Number(branch.level ?? 0) < 2)
    .sort((left, right) => {
      const leftLevel = left.level ?? 0;
      const rightLevel = right.level ?? 0;

      if (leftLevel !== rightLevel) {
        return leftLevel - rightLevel;
      }

      return left.name.localeCompare(right.name);
    })
    .map((branch) => {
      const indent = getIndent(branch.level);
      const codeLabel = branch.code ? ` (${branch.code})` : "";
      const typeLabel = getTypeLabel(branch, t);
      const areaLabel = [branch.region?.name, branch.district?.name]
        .filter((part) => part && part !== "—")
        .join(" • ");

      return {
        value: String(branch.id),
        label: `${indent}${branch.name}${codeLabel} · ${typeLabel}${areaLabel ? ` · ${areaLabel}` : ""}`,
      };
    });
