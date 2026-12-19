import { useQuery } from "@tanstack/react-query";
import { api } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";

/**
 * FILIALDA TURGAN, HALI JO'NATILMAGAN BEKORLAR SONI — «Hammasini Bosh ofisga jo'natish — N ta» (2026-12-19).
 *
 * Son `GET /orders?cancel_stage=branch` ning `total` i: bekor, posilka filialda, bekorlar pochtasiga solinmagan — server
 * `POST post/cancel { all: true }` bilan jo'natadigani. «Bekor qilingan» tabi soni emas: unda kuryerdagi va allaqachon
 * jo'natilganlar ham bor. Sahifa filtrlari va qidiruviga bog'liq emas.
 *
 * Kalit `["orders", …]` ostida — jo'natish, qabul va bekor qilishdan keyin ro'yxat bilan birga yangilanadi. Yordamchi
 * so'rov: xatosi jim, son `null` — tugma chiqmaydi, tanlab jo'natish ishlayveradi.
 */
export const UNSENT_CANCELLED_COUNT_QUERY_KEY = ["orders", "unsent-cancelled-count"] as const;

const readTotal = (body: unknown): number | null => {
  const root = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const nested = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>).total : undefined);
  const total = Number(root.total ?? nested(root.meta) ?? nested(root.pagination) ?? nested(root.data));
  return Number.isFinite(total) && total >= 0 ? total : null;
};

type Options = { enabled: boolean; refetchInterval?: number | false; refetchOnWindowFocus?: boolean };

export const useUnsentCancelledCount = ({ enabled, refetchInterval = false, refetchOnWindowFocus }: Options) => {
  const query = useQuery({
    queryKey: UNSENT_CANCELLED_COUNT_QUERY_KEY,
    queryFn: () =>
      api
        .get(API_ENDPOINTS.ORDERS.BASE, {
          params: { cancel_stage: "branch", page: 1, limit: 1 },
          silentNetworkError: true,
        })
        .then((res) => readTotal(res.data)),
    enabled,
    refetchInterval,
    ...(refetchOnWindowFocus === undefined ? {} : { refetchOnWindowFocus }),
    meta: { silentError: true },
  });
  return enabled ? (query.data ?? null) : null;
};
