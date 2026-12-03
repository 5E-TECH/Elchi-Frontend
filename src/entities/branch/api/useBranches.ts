import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../../shared/config/queryKeys";
import { referenceListQueryOptions } from "../../../shared/config/listLimits";
import { getBranches } from "./branchApi";
import type { BranchParams } from "../model/types";

/**
 * `silentError` — sahifa xatoni o'zi ko'rsatadi (`ErrorState`), global xabar takrorlanmaydi.
 * To'liq ro'yxat (`limit: FULL_LIST_LIMIT`) — 5 daqiqa kesh (`referenceListQueryOptions`).
 */
export const useBranches = (params: BranchParams, enabled: boolean = true, options?: { silentError?: boolean }) =>
  useQuery({
    queryKey: queryKeys.branches.list(params),
    queryFn: () => getBranches(params),
    enabled,
    ...referenceListQueryOptions(params),
    ...(options?.silentError ? { meta: { silentError: true } } : {}),
  });
