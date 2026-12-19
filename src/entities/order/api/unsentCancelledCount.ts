import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";

/**
 * JO'NATILMAGAN BEKORLAR SONI — «Hammasini Bosh ofisga / filialga jo'natish — N ta» va «hali jo'natilmagan» eslatmasi
 * (2026-12-19).
 *
 * `GET post/cancel/unsent-count` (kuryer va filial menejeri) — `POST post/cancel { all: true }` hozir AYNAN jo'natadigani.
 * Ilgari son `GET /orders?cancel_stage=branch` dan olinardi: unda boshqa filialda turgan va marketga qaytarish
 * partiyasidagilar ham bor edi, jo'natilgani va'da qilinganidan kam chiqardi. «Bekor qilingan» tabi soni ham emas. Sahifa
 * filtrlari va qidiruviga bog'liq emas.
 *
 * Kalit `["orders", …]` ostida — jo'natish, qabul va bekor qilishdan keyin ro'yxat bilan birga yangilanadi. Yordamchi
 * so'rov: xatosi (eski backend — 404) jim.
 */
export const UNSENT_CANCELLED_COUNT_QUERY_KEY = ["orders", "unsent-cancelled-count"] as const;

/** `undefined` — hali kelmadi (yoki so'ralmaydi), `null` — olib bo'lmadi: o'rniga boshqa son yoki hech narsa. */
export type UnsentCancelledCount = number | null | undefined;

const readCount = (body: unknown): number | null => {
  const root = body && typeof body === "object" ? (body as { data?: unknown }) : {};
  const data = root.data && typeof root.data === "object" ? (root.data as { count?: unknown }) : {};
  const count = typeof data.count === "number" || typeof data.count === "string" ? Number(data.count) : Number.NaN;
  return Number.isFinite(count) && count >= 0 ? count : null;
};

type Options = { enabled: boolean; refetchInterval?: number | false; refetchOnWindowFocus?: boolean };

export const useUnsentCancelledCount = ({
  enabled,
  refetchInterval = false,
  refetchOnWindowFocus,
}: Options): UnsentCancelledCount => {
  const query = useQuery({
    queryKey: UNSENT_CANCELLED_COUNT_QUERY_KEY,
    queryFn: () =>
      api.get(API_ENDPOINTS.POSTS.CANCEL_UNSENT_COUNT, { silentNetworkError: true }).then((res) => readCount(res.data)),
    enabled,
    refetchInterval,
    ...(refetchOnWindowFocus === undefined ? {} : { refetchOnWindowFocus }),
    meta: { silentError: true },
  });
  if (!enabled) return undefined;
  return query.data === undefined && query.isError ? null : query.data;
};

/** Jo'natilgach son darhol kamayadi — yangisi kelguncha tugmada eskisi turmasin. */
export const subtractUnsentCancelledCount = (client: QueryClient, sent: number) =>
  client.setQueryData<number | null>(UNSENT_CANCELLED_COUNT_QUERY_KEY, (count) =>
    typeof count === "number" ? Math.max(0, count - sent) : count,
  );
