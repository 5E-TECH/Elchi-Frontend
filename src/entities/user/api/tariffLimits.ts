import { useQuery } from "@tanstack/react-query";
import { api } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";
import { queryKeys } from "../../../shared/config/queryKeys";
import { readTariffLimits } from "../lib/tariffLimits";

/**
 * Tarif chegaralari (`GET markets/tariff-limits`, faqat superadmin va admin): Pochta hech bir buyurtmada zararga
 * ishlamasin (ega 2026-12-24). Yuklanmasa forma ko'rsatmasiz ishlaydi — zararli tarifni backend baribir qaytaradi.
 */
export const useTariffLimits = ({ marketId, enabled }: { marketId?: string; enabled: boolean }) =>
  useQuery({
    queryKey: queryKeys.tariffLimits.detail(marketId ?? null),
    queryFn: async () => {
      const response = await api.get(API_ENDPOINTS.MARKETS.TARIFF_LIMITS, {
        params: marketId ? { market_id: marketId } : undefined,
      });
      return readTariffLimits(response.data);
    },
    enabled,
    // Chegara boshqa foydalanuvchi tarifidan hisoblanadi — har ochilishda yangisi.
    staleTime: 0,
    retry: false,
  });
