import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { refreshCashboxQueries } from "../../payments";
import type { SalaryListParams } from "../model/types";
import {
  adjustSalary,
  getMySalaryAccount,
  getSalaryAccount,
  getSalaryChanges,
  getSalaryList,
  paySalary,
  reverseSalaryPayment,
} from "./salaryApi";

/** Maosh keshi — bitta ildiz (`salaries`): to'lov, qaytarish, tuzatish hammasini eskirtiradi. */
export const salaryKeys = {
  all: ["salaries"] as const,
  lists: ["salaries", "list"] as const,
  list: (params: SalaryListParams) => ["salaries", "list", params.scope, params.branchId ?? null] as const,
  me: ["salaries", "me"] as const,
  account: (userId: string) => ["salaries", "account", userId] as const,
  changes: (userId: string) => ["salaries", "changes", userId] as const,
};

/** `GET finance/salaries` — `scope=branch` da superadmin/admin `branchId` bermaguncha so'rov ketmaydi. */
export const useSalaryList = (params: SalaryListParams, options: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: salaryKeys.list(params),
    queryFn: () => getSalaryList(params),
    enabled: options.enabled ?? true,
    staleTime: 0,
    meta: { silentError: true },
  });

/** `GET finance/salaries/me` — o'z maosh hisobi. */
export const useMySalaryAccount = (options: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: salaryKeys.me,
    queryFn: getMySalaryAccount,
    enabled: options.enabled ?? true,
    meta: { silentError: true },
  });

/** `GET finance/salaries/:user_id` — hisob, qoldiq, yozuvlar (403 — ruxsat yo'q: bo'lim chizilmaydi). */
export const useSalaryAccount = (userId: string, options: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: salaryKeys.account(userId),
    queryFn: () => getSalaryAccount(userId),
    enabled: (options.enabled ?? true) && Boolean(userId),
    retry: false,
    meta: { silentError: true },
  });

/** `GET finance/salaries/:user_id/changes` — maosh shartlari o'zgarishi tarixi. */
export const useSalaryChanges = (userId: string, options: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: salaryKeys.changes(userId),
    queryFn: () => getSalaryChanges(userId),
    enabled: (options.enabled ?? true) && Boolean(userId),
    retry: false,
    meta: { silentError: true },
  });

/**
 * To'lov va qaytarish kassa / daftarni o'zgartiradi — maosh keshi bilan birga kassa so'rovlari ham
 * (`refreshCashboxQueries`). Natija noma'lum bo'lsa ham (`onSettled`) qayta o'qiladi.
 */
const useRefreshAfterMoney = () => {
  const client = useQueryClient();
  return () =>
    Promise.all([client.invalidateQueries({ queryKey: salaryKeys.all }), refreshCashboxQueries(client)]);
};

export const usePaySalary = () => {
  const refresh = useRefreshAfterMoney();
  return useMutation({ mutationFn: paySalary, onSettled: refresh });
};

export const useReverseSalaryPayment = () => {
  const refresh = useRefreshAfterMoney();
  return useMutation({ mutationFn: reverseSalaryPayment, onSettled: refresh });
};

/** Tuzatish pul harakatisiz — faqat maosh keshi. */
export const useAdjustSalary = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: adjustSalary,
    onSettled: () => client.invalidateQueries({ queryKey: salaryKeys.all }),
  });
};
