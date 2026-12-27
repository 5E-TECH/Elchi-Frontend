import { useQuery } from "@tanstack/react-query";
import { api } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import {
  parseHqLeftoverReceive,
  parseHqLeftoverScan,
  parseHqLeftoverSummary,
  type HqLeftoverReceiveResult,
  type HqLeftoverScan,
  type HqLeftoverSummary,
} from "./model";

export const HQ_LEFTOVER_SUMMARY_KEY = ["hq-leftovers", "summary"] as const;

/**
 * Filial skanerida Bosh ofis qoldig'i (TC8). Qoldiq emas — 404 `hq_leftover_not_found` (xato tashlanadi); javob shakli
 * noto'g'ri — `null`.
 */
export const fetchHqLeftoverScan = (token: string): Promise<HqLeftoverScan | null> =>
  api.get(API_ENDPOINTS.HQ_LEFTOVERS.SCAN(token)).then((res) => parseHqLeftoverScan(res.data?.data));

/** «Qabul qilish» (faqat filial menejeri, viloyat mos): jo'natish + darhol qabul + «Bosh ofis skanerlamagan». */
export const receiveHqLeftover = (token: string): Promise<HqLeftoverReceiveResult | null> =>
  api.post(API_ENDPOINTS.HQ_LEFTOVERS.RECEIVE(token)).then((res) => parseHqLeftoverReceive(res.data?.data));

/**
 * Bosh sahifa (TC7): «Bosh ofisda qolib ketganlar» soni — superadmin, admin, Bosh ofis registratori. Boshqa rolga
 * so'rov yuborilmaydi (`enabled`); 403 / xato — jim (karta ko'rinmaydi, sahifa buzilmaydi).
 */
export const useHqLeftoverSummary = (enabled: boolean) =>
  useQuery<HqLeftoverSummary>({
    queryKey: HQ_LEFTOVER_SUMMARY_KEY,
    queryFn: () => api.get(API_ENDPOINTS.HQ_LEFTOVERS.SUMMARY).then((res) => parseHqLeftoverSummary(res.data?.data)),
    enabled,
    staleTime: 60_000,
    retry: false,
    meta: { silentError: true },
  });
