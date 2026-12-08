import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ENDPOINTS } from "../../../shared/api";
import { api } from "../../../shared/api/api";
import { silentErrorMeta, type SilentErrorOption } from "../../../shared/lib/queryErrorEvents";
import {
  toInvestorDashboard,
  toInvestorInvestmentsPage,
  toInvestorMe,
  toInvestorProfitsPage,
  type InvestorDashboard,
  type InvestorProfitBasis,
  type InvestorInvestmentsPage,
  type InvestorMe,
  type InvestorProfitsPage,
} from "../model/me";

/**
 * INVESTOR KABINETI so'rovlari (IN-1). Faqat investor roli (`@Roles(INVESTOR)`); doira JWT'dan — `investor_id`
 * yuborilmaydi. Sahifa xatoni o'zi chizadi (403 / 404 / 409 holat ekranlari, `ErrorState`) — `silentError` bilan
 * global xabar takrorlanmaydi. 4xx qayta so'ralmaydi (`shouldRetryQuery`, ilova sukuti).
 */

export const investorMeKeys = {
  all: ["investors", "me"] as const,
  profile: () => ["investors", "me", "profile"] as const,
  dashboard: (months: number) => ["investors", "me", "dashboard", months] as const,
  investments: (params: InvestorListParams) => ["investors", "me", "investments", params] as const,
  profits: (params: InvestorProfitParams) => ["investors", "me", "profits", params] as const,
};

/** Grafik oynasi: backend 1..36 qabul qiladi, maketda 6 · 12 · 24. */
export type InvestorMonthsWindow = 6 | 12 | 24;

export type InvestorListParams = { page?: number; limit?: number; from_date?: string; to_date?: string };
export type InvestorProfitParams = { page?: number; limit?: number; is_paid?: boolean };

type Options = SilentErrorOption & { enabled?: boolean };

/** Profil va yig'indi (`GET investors/me`) — grafiksiz; holat ekranlari bilan bir xil 403 / 404 / 409. */
export const useInvestorMe = (options?: Options) =>
  useQuery<InvestorMe>({
    queryKey: investorMeKeys.profile(),
    queryFn: ({ signal }) =>
      api.get(API_ENDPOINTS.INVESTORS.ME, { signal }).then((response) => toInvestorMe(response.data)),
    enabled: options?.enabled ?? true,
    ...silentErrorMeta(options),
  });

/**
 * Superadmin nazorati (vpKijXce): boshqa investorning KPI va oylik foydasi — `GET investors/:id/dashboard?months=`.
 * Backend javobi investorning o'z ko'rinishi bilan AYNAN bir xil (spec TC7), shuning uchun o'sha normalizatsiya.
 */
export const useInvestorDashboardOf = (investorId: string, months: InvestorMonthsWindow, options?: Options) =>
  useQuery<InvestorDashboard>({
    queryKey: ["investors", investorId, "dashboard", months] as const,
    queryFn: ({ signal }) =>
      api
        .get(API_ENDPOINTS.INVESTORS.DASHBOARD(investorId), { params: { months }, signal })
        .then((response) => toInvestorDashboard(response.data)),
    placeholderData: keepPreviousData,
    enabled: (options?.enabled ?? true) && investorId !== "",
    ...silentErrorMeta(options),
  });

/** KPI + oylik foyda (`GET investors/me/dashboard?months=`). Oyna almashganda eski grafik turib turadi. */
export const useInvestorDashboard = (months: InvestorMonthsWindow, options?: Options) =>
  useQuery<InvestorDashboard>({
    queryKey: investorMeKeys.dashboard(months),
    queryFn: ({ signal }) =>
      api
        .get(API_ENDPOINTS.INVESTORS.ME_DASHBOARD, { params: { months }, signal })
        .then((response) => toInvestorDashboard(response.data)),
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
    ...silentErrorMeta(options),
  });

/**
 * O'z investitsiyalari (`invested_at` DESC — tartib serverda). Sahifa yoki oraliq almashganda eski ro'yxat turib
 * turadi (`/investments`, IN-2) — `isPlaceholderData` paytida sahifa URL'ni ham, «bo'sh» holatni ham chizmaydi.
 */
export const useInvestorInvestments = (params: InvestorListParams, options?: Options) =>
  useQuery<InvestorInvestmentsPage>({
    queryKey: investorMeKeys.investments(params),
    queryFn: ({ signal }) =>
      api
        .get(API_ENDPOINTS.INVESTORS.ME_INVESTMENTS, { params, signal })
        .then((response) => toInvestorInvestmentsPage(response.data)),
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
    ...silentErrorMeta(options),
  });

/** O'z foyda tarixi (`period_start` DESC — tartib serverda). Filtr/sahifa almashganda eski ro'yxat turadi (IN-2). */
export const useInvestorProfits = (params: InvestorProfitParams, options?: Options) =>
  useQuery<InvestorProfitsPage>({
    queryKey: investorMeKeys.profits(params),
    queryFn: ({ signal }) =>
      api
        .get(API_ENDPOINTS.INVESTORS.ME_PROFITS, { params, signal })
        .then((response) => toInvestorProfitsPage(response.data)),
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
    ...silentErrorMeta(options),
  });

/**
 * `PUT investors/:id/share-terms` tanasi: «shu sanadan boshlab» investor turi va sharti — `net` / `gross` da ulush
 * foizi, `fixed` da oylik summa YOKI kapital foizi (aynan bittasi); ixtiyoriy tugash sanasi.
 */
export type InvestorShareTermsInput = {
  profit_basis: InvestorProfitBasis;
  share_percent?: number;
  monthly_amount?: number;
  monthly_percent?: number;
  /** `YYYY-MM-DD`; joriy shart boshidan keyin — yangi versiya, teng yoki oldin — joriy shart tuzatiladi. */
  effective_from: string;
  /** Kelishuv tugash kuni (`YYYY-MM-DD`, kelajak mumkin); `null` — muddatsiz. */
  ends_at: string | null;
};

/**
 * Superadmin/admin: investor ulush sharti (ega 2026-11-28). Muvaffaqiyatda investorning nazorat dashboardi va
 * ro'yxatlar yangilanadi (ulush o'tgan kunlar uchun qayta hisoblanmaydi — faqat sanadan keyingi kunlar).
 */
export const useSetInvestorShareTerms = (investorId: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: InvestorShareTermsInput) =>
      api.put(API_ENDPOINTS.INVESTORS.SHARE_TERMS(investorId), input).then((response) => response.data),
    onSuccess: () => client.invalidateQueries({ queryKey: ["investors"] }),
  });
};

/** «Investorlik sanasi»ni tuzatish — birinchi ulush shartining boshi (`PATCH investors/:id {share_started_at}`). */
export const useSetInvestorStartDate = (investorId: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (day: string) =>
      api.patch(API_ENDPOINTS.INVESTORS.BY_ID(investorId), { share_started_at: day }).then((response) => response.data),
    onSuccess: () => client.invalidateQueries({ queryKey: ["investors"] }),
  });
};

/** Investorga to'lov (`POST investors/:id/payouts`) — Asosiy kassadan chiqim, «To'langan»ga qo'shiladi. */
export type InvestorPayoutInput = { amount: number; comment?: string };

export const usePayInvestor = (investorId: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: InvestorPayoutInput) =>
      api.post(API_ENDPOINTS.INVESTORS.PAYOUTS(investorId), input).then((response) => response.data),
    // Dashboard («To'langan», «Kutilayotgan»), to'lovlar ro'yxati va kassa.
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["investors"] }),
        client.invalidateQueries({ queryKey: ["cashbox"] }),
      ]),
  });
};

/** Nazorat: investorning so'nggi to'lovlari (`GET investors/:id/profits?is_paid=true`). */
export const useInvestorPayouts = (investorId: string, limit = 5, options?: Options) =>
  useQuery<InvestorProfitsPage>({
    queryKey: ["investors", investorId, "payouts", limit] as const,
    queryFn: ({ signal }) =>
      api
        .get(API_ENDPOINTS.INVESTORS.PROFITS(investorId), { params: { is_paid: true, limit }, signal })
        .then((response) => toInvestorProfitsPage(response.data)),
    enabled: (options?.enabled ?? true) && investorId !== "",
    ...silentErrorMeta(options),
  });

/** Nazorat: investorning investitsiyalari (`GET investors/:id/investments`, yangi tepada) — superadmin. */
export const useInvestorInvestmentsOf = (investorId: string, limit = 10, options?: Options) =>
  useQuery<InvestorInvestmentsPage>({
    queryKey: ["investors", investorId, "investments", limit] as const,
    queryFn: ({ signal }) =>
      api
        .get(API_ENDPOINTS.INVESTORS.INVESTMENTS(investorId), { params: { page: 1, limit }, signal })
        .then((response) => toInvestorInvestmentsPage(response.data)),
    enabled: (options?.enabled ?? true) && investorId !== "",
    ...silentErrorMeta(options),
  });

/** `POST investors/:id/investments` tanasi (ega 2026-12-07: kabinetdan «Investitsiya qo'shish»). */
export type InvestorInvestmentInput = {
  amount: number;
  /** `YYYY-MM-DD` — kiritilgan sana. */
  invested_at: string;
  description?: string;
};

/**
 * Investorga investitsiya (kapital) yozish — faqat investor hisobiga; kassaga kirim qilinmaydi (yaratish formasidagi
 * «Boshlang'ich kapital» bilan bir xil). Dashboard («Mening investitsiyam», kapital foizidagi oylik) yangilanadi.
 */
export const useAddInvestorInvestment = (investorId: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: InvestorInvestmentInput) =>
      api.post(API_ENDPOINTS.INVESTORS.INVESTMENTS(investorId), input).then((response) => response.data),
    onSuccess: () => client.invalidateQueries({ queryKey: ["investors"] }),
  });
};
