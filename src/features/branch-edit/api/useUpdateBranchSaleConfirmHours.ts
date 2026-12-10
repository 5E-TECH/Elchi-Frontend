import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../shared/api/instance";
import { API_ENDPOINTS } from "../../../shared/api";
import { queryKeys } from "../../../shared/config/queryKeys";

/**
 * «Market pulini tasdiqlash muddati» — `PATCH /branches/:id { sale_confirm_hours }` (faqat admin/superadmin, HQ ham;
 * 0..720 soat, `null` — sukut 48). Shu filial sotgan buyurtma puli market bosh sahifasida va HQ market kartasida
 * shuncha soatdan keyin «Tasdiqlangan»ga o'tadi.
 */
export const useUpdateBranchSaleConfirmHours = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, sale_confirm_hours }: { id: string; sale_confirm_hours: number | null }) =>
      api.patch(API_ENDPOINTS.BRANCHES.BY_ID(id), { sale_confirm_hours }),
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.branches.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.branches.detail(variables.id) }),
      ]);
    },
  });
};
