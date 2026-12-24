import { queryOptions, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";
import { referenceListQueryOptions } from "../../../shared/config/listLimits";
import { useDispatch, useStore } from "react-redux";
import type { RootState } from "../../../app/config/store";
import { setProfile } from "../model/slice";
import { setName, setRole } from "../../../shared/model/roleSlice";
import type {
  CreateAdminRequest,
  CreateCourierRequest,
  CreateInvestorUserRequest,
  CreateLogistRequest,
  CreateManagerRequest,
  CreateMarketRequest,
  CreateRegistratorRequest,
  UpdateUserRequest,
  User,
  UserStatus,
} from "../types/user";
import { unwrapUserResponse } from "../lib/normalizeUser";
import { silentErrorMeta, type SilentErrorOption } from "../../../shared/lib/queryErrorEvents";
import { queryKeys } from "../../../shared/config/queryKeys";
import { myProfileQuery } from "../../../shared/api/myProfile";

export const user = "user";

export interface IUserFilter {
  search?: string;
  status?: string;
  role?: string;
  region_id?: string;
  branch_id?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
  /** yA31z7Rr — `GET /users?telegram_linked=true|false` (server filtri; boshqa qiymat — 400). */
  telegram_linked?: "true" | "false";
  /**
   * Ega 2026-12-17 — `GET /users?extra_cost_approval=required|not_required`: faqat marketlar, qo'shimcha xarajat
   * market tasdig'i bilan / tasdiqsiz (boshqa qiymat — 400).
   */
  extra_cost_approval?: "required" | "not_required";
}

type UserListMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  totalMarket?: number;
  totalEmployees?: number;
  totalUsers?: number;
  /**
   * 2CBnPAeg — rol bo'yicha sonlar: `role` filtridan tashqari barcha filtrlar (qidiruv, holat, `telegram_linked`,
   * menejer ko'lami) bilan, sahifalashdan oldin. Eski javobda yo'q — `undefined`.
   */
  countsByRole?: Record<string, number>;
};

type NormalizedUserListResponse = {
  success: boolean;
  statusCode?: number;
  message?: string;
  data: {
    items: User[];
    meta: UserListMeta;
  };
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const getArray = (...values: unknown[]) =>
  values.find(Array.isArray) as unknown[] | undefined;

const getMetaRecord = (response: Record<string, unknown>, data: Record<string, unknown>) =>
  asRecord(data.meta ?? response.meta ?? data.pagination ?? response.pagination ?? data);

const normalizeUserListResponse = (
  payload: unknown,
  fallbackParams?: IUserFilter,
): NormalizedUserListResponse => {
  const response = asRecord(payload);
  const data = asRecord(response.data);
  const items = (
    getArray(
      data.items,
      data.users,
      data.results,
      response.items,
      response.users,
      response.results,
      response.data,
      payload,
    ) ?? []
  ) as User[];
  const meta = getMetaRecord(response, data);
  const page = toNumber(meta.page ?? fallbackParams?.page, fallbackParams?.page ?? 1);
  const fallbackLimit = fallbackParams?.limit ?? (items.length || 10);
  const limit = toNumber(
    meta.limit ?? meta.perPage ?? meta.per_page ?? fallbackParams?.limit,
    fallbackLimit,
  );
  const total = toNumber(
    meta.total ?? meta.totalUsers ?? meta.total_users ?? meta.count,
    items.length,
  );

  return {
    success: Boolean(response.success ?? true),
    statusCode: response.statusCode === undefined ? undefined : toNumber(response.statusCode),
    message: typeof response.message === "string" ? response.message : undefined,
    data: {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: toNumber(
          meta.totalPages ?? meta.total_pages,
          Math.max(1, Math.ceil(total / Math.max(1, limit))),
        ),
        totalMarket: meta.totalMarket === undefined
          ? undefined
          : toNumber(meta.totalMarket),
        totalEmployees: meta.totalEmployees === undefined
          ? undefined
          : toNumber(meta.totalEmployees),
        totalUsers: meta.totalUsers === undefined
          ? undefined
          : toNumber(meta.totalUsers),
        countsByRole: toCountsByRole(meta.countsByRole),
      },
    },
  };
};

/** `meta.countsByRole` → `{ rol: son }` (son bo'lmagan qiymatlar tashlanadi); obyekt bo'lmasa — `undefined`. */
const toCountsByRole = (value: unknown): Record<string, number> | undefined => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const counts: Record<string, number> = {};
  for (const [role, raw] of Object.entries(value as Record<string, unknown>)) {
    const count = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
    if (Number.isFinite(count) && count >= 0) counts[role] = count;
  }
  return counts;
};

/**
 * `GET /users` ro'yxati — bitta so'rov, server sahifalashi (FY-1). Backend `Roles` da `marketing` roli yo'q:
 * avvalgi «market + marketing» ikki so'rovi va klientdagi sahifalash olib tashlandi (`role=market` — oddiy so'rov).
 */
/**
 * `GET users/:id` — bitta foydalanuvchi (xom javob, `unwrapUserResponse` bilan o'qiladi). Kesh kaliti va so'rov
 * bitta joyda: `useGetUserById` va boshqa o'quvchilar (masalan Carrier API konsolining bog'langan kuryerlari) shu
 * fabrikani ishlatadi — bir kalitda ikki xil `queryFn` (va ikki xil shakl) bo'lib qolmasin.
 * `[user, "detail", id]` prefiksi — shu foydalanuvchining barcha tafsilot keshlari (invalidatsiya uchun).
 */
export const userDetailQuery = (id: string, params?: Pick<IUserFilter, "fromDate" | "toDate">) =>
  queryOptions({
    queryKey: [user, "detail", id, params] as const,
    queryFn: () => api.get(API_ENDPOINTS.USERS.BY_ID(id), { params }).then((res) => res.data),
  });

export const fetchUserList = async (params?: IUserFilter) => {
  const response = await api.get(API_ENDPOINTS.USERS.BASE, { params });
  return normalizeUserListResponse(response.data, params);
};

export const useUser = () => {
  const client = useQueryClient();
  const dispatch = useDispatch();
  const reduxStore = useStore<RootState>();

  /**
   * Foydalanuvchi yaratilgani / o'zgargani / o'chirilgandan keyin IKKALA ro'yxat keshi eskiradi (SZTZ4HEU):
   * `[user]` — «Foydalanuvchilar» ro'yxati, tafsilot va o'z profili (`useGetUser`, `useGetUserById`, …);
   * `queryKeys.users` — `useUsers` (filial «Xodim qo'shish» oynasi, «Kim yubordi» filtri). Ikkinchisi faol bo'lmasa
   * ham eskirgan deb belgilanadi — oyna keyin ochilganda yangi xodim darhol ko'rinadi (30 s `staleTime` kutilmaydi).
   * `["couriers"]` / `["managers"]` — shu hookning `useGetCouriers` / `useGetManagers` ro'yxatlari (tarqatish sahifasi,
   * to'lov «kimdan» tanlovi): yangi / o'zgargan / o'chirilgan kuryer yoki menejer ular ichida ham darhol aks etadi.
   */
  // Har amal shu ro'yxatni chaqiradi — undan keyin shu kalitlarni (yoki ularning ichidagisini) qayta yangilamang:
  // TanStack ketayotgan so'rovni bekor qilib qayta yuboradi (bitta amal = ikki xil GET).
  const invalidateUserLists = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: [user], refetchType: "active" }),
      client.invalidateQueries({ queryKey: queryKeys.users.all }),
      client.invalidateQueries({ queryKey: ["couriers"] }),
      client.invalidateQueries({ queryKey: ["managers"] }),
      // Shu foydalanuvchi boshqa ro'yxat va tanlovlarda ham turadi: marketlar (filtr, SMS / kampaniya segmenti,
      // Telegram guruhlari), buyurtma tafsilotidagi kuryer / market aloqasi, filial xodimlari va soni, logistlar,
      // investorlar.
      client.invalidateQueries({ queryKey: ["markets"] }),
      // Tarif chegaralari boshqa foydalanuvchilar tarifidan hisoblanadi.
      client.invalidateQueries({ queryKey: queryKeys.tariffLimits.all }),
      client.invalidateQueries({ queryKey: ["order-meta", "user"] }),
      client.invalidateQueries({ queryKey: queryKeys.branches.all }),
      client.invalidateQueries({ queryKey: ["logists"] }),
      client.invalidateQueries({ queryKey: ["region-logists"] }),
      client.invalidateQueries({ queryKey: ["investors"] }),
      // Maosh keshi (`entities/salary` → `salaryKeys.all`): tahrirda oylik, to'lov kuni yoki «Maoshni kim
      // to'laydi» o'zgarsa xodim sahifasidagi «Maosh hisobi» va «Maosh shartlari o'zgarishi» sahifa
      // yangilanmaguncha eski turardi; holat va yangi xodim «Maosh to'lash» ro'yxatini ham o'zgartiradi.
      client.invalidateQueries({ queryKey: ["salaries"] }),
    ]);

  /**
   * O'z parolini o'zgartirgach: backend boshqa barcha qurilmalarni darhol chiqaradi (shu qurilma qoladi) —
   * profil «Sessiyalar» kartasi (`queryKeys.accountSessions`) qayta so'raladi.
   */
  const invalidateOwnSessions = () => void client.invalidateQueries({ queryKey: queryKeys.accountSessions.all });

  /**
   * `silentError` — sahifa xatoni o'zi ko'rsatadi (`ErrorState`), global xabar takrorlanmaydi.
   * `refetchInterval` (pe71yf8L) — «Marketlar» tablarida «Online / Offline» yangilanib tursin (fon tabida to'xtaydi).
   */
  const useGetUser = (
    params?: IUserFilter,
    enabled: boolean = true,
    options?: { silentError?: boolean; refetchInterval?: number | false },
  ) =>
    useQuery({
      queryKey: [user, params],
      queryFn: () => fetchUserList(params),
      enabled,
      placeholderData: (prev) => prev,
      // To'liq ro'yxat (`limit: FULL_LIST_LIMIT` — tanlash oynalari) — 5 daqiqa kesh; sahifalangan — sukut.
      ...referenceListQueryOptions(params),
      ...(options?.silentError ? { meta: { silentError: true } } : {}),
      ...(options?.refetchInterval ? { refetchInterval: options.refetchInterval } : {}),
    });

  const useGetCouriers = (params?: IUserFilter, enabled: boolean = true) =>
    useQuery({
      queryKey: ["couriers", params],
      queryFn: () => api.get(API_ENDPOINTS.COURIERS.BASE, { params }).then((res) => res.data),
      enabled,
      ...referenceListQueryOptions(params),
    });

  const useGetManagers = (params?: IUserFilter, enabled: boolean = true) =>
    useQuery({
      queryKey: ["managers", params],
      queryFn: () => api.get(API_ENDPOINTS.MANAGERS.BASE, { params }).then((res: any) => res.data),
      enabled,
      ...referenceListQueryOptions(params),
    });

  const createAdmin = useMutation({
    mutationFn: (data: CreateAdminRequest) => api.post(API_ENDPOINTS.ADMINS.BASE, data),
    onSuccess: invalidateUserLists,
  });

  const createRegistrator = useMutation({
    mutationFn: (data: CreateRegistratorRequest) =>
      api.post(API_ENDPOINTS.REGISTRATORS.BASE, data),
    onSuccess: invalidateUserLists,
  });

  const createManager = useMutation({
    mutationFn: (data: CreateManagerRequest) =>
      api.post(API_ENDPOINTS.MANAGERS.BASE, data),
    onSuccess: invalidateUserLists,
  });

  const createMarket = useMutation({
    mutationFn: (data: CreateMarketRequest) => api.post(API_ENDPOINTS.MARKETS.BASE, data),
    onSuccess: invalidateUserLists,
  });

  const createCourier = useMutation({
    mutationFn: (data: CreateCourierRequest) => api.post(API_ENDPOINTS.COURIERS.BASE, data),
    onSuccess: invalidateUserLists,
  });

  /** `POST /logists` (LG-2). Logistlar ro'yxati (`["logists"]`, «Logist biriktirish») ham yangilanadi. */
  const createLogist = useMutation({
    mutationFn: (data: CreateLogistRequest) => api.post(API_ENDPOINTS.LOGISTS.BASE, data),
    onSuccess: () =>
      invalidateUserLists(),
  });

  /** `POST /investor-users` — investor logini; «Investorlar» ro'yxati (`["investors"]`) ham yangilanadi. */
  const createInvestorUser = useMutation({
    mutationFn: (data: CreateInvestorUserRequest) => api.post(API_ENDPOINTS.INVESTOR_USERS.BASE, data),
    onSuccess: () =>
      invalidateUserLists(),
  });

  const useGetRegions = (enabled: boolean = true) =>
    useQuery({
      queryKey: ["regions"],
      queryFn: () => api.get(API_ENDPOINTS.REGIONS.BASE).then((res) => res.data),
      staleTime: 5 * 60 * 1000,
      enabled,
    });

  /**
   * `refetchInterval` (pe71yf8L) — javobga qarab: market / market operatori tafsilotida «Online / Offline» yangilanib
   * tursin (`(data) => ms | false`; fon tabida to'xtaydi).
   */
  const useGetUserById = (
    id: string,
    params?: Pick<IUserFilter, "fromDate" | "toDate">,
    options?: { silentError?: boolean; refetchInterval?: (data: unknown) => number | false; staleTime?: number },
  ) =>
    useQuery({
      ...userDetailQuery(id, params),
      enabled: !!id,
      ...(options?.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
      ...(options?.silentError ? { meta: { silentError: true } } : {}),
      ...(options?.refetchInterval
        ? { refetchInterval: (query: { state: { data?: unknown } }) => options.refetchInterval!(query.state.data) }
        : {}),
    });

  /**
   * O'z profili — yagona profil keshidan (`myProfileQuery`, z87E6tdQ): auth bootstrap olgan javob qayta so'ralmaydi.
   * `silentError` — sahifa xatoni o'zi ko'rsatadi (`QueryBoundary`), global xabar takrorlanmaydi.
   */
  const useGetMyProfile = (options?: SilentErrorOption & { enabled?: boolean }) =>
    useQuery({
      ...myProfileQuery,
      // `enabled` — ixtiyoriy (sukut: so'raladi); buyurtma yaratishda faqat market rolida (CS-B).
      enabled: options?.enabled ?? true,
      ...silentErrorMeta(options),
    });

  const updateUserStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: UserStatus }) =>
      api.patch(API_ENDPOINTS.USERS.STATUS(id), { status }).then((res) => res.data),
    onSuccess: invalidateUserLists,
  });

  const updateUser = useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateUserRequest }) =>
      api.patch(API_ENDPOINTS.USERS.BY_ID(id), data).then((res) => res.data),
    onSuccess: (response, variables) => {
      void invalidateUserLists();

      const currentProfile = reduxStore.getState().user.user;
      if (!currentProfile || currentProfile.id !== variables.id) {
        return;
      }
      // O'z parolini o'zgartirdi — backend boshqa qurilmalarni darhol chiqaradi: profil «Sessiyalar» yangilansin.
      if (variables.data.password) invalidateOwnSessions();

      const updatedProfile =
        unwrapUserResponse(response) ??
        ({
          ...currentProfile,
          ...variables.data,
          name: variables.data.name ?? currentProfile.name,
          role: currentProfile.role,
        } as any);

      dispatch(setProfile(updatedProfile as any));
      dispatch(setName(updatedProfile.name));
      dispatch(setRole(updatedProfile.role));
    },
  });

  const updateMyProfile = useMutation({
    mutationFn: (data: UpdateUserRequest) =>
      api.patch(API_ENDPOINTS.AUTH.MY_PROFILE, data).then((res) => res.data),
    onSuccess: (response, variables) => {
      // `[user]` (`invalidateUserLists`) o'z profilini ham qamraydi.
      void invalidateUserLists();
      // Parol almashdi — backend boshqa qurilmalarni darhol chiqaradi: profil «Sessiyalar» yangilansin.
      if (variables.password) invalidateOwnSessions();

      const currentProfile = reduxStore.getState().user.user;
      if (!currentProfile) {
        return;
      }

      const updatedProfile =
        unwrapUserResponse(response) ??
        ({
          ...currentProfile,
          ...variables,
          name: variables.name ?? currentProfile.name,
          role: currentProfile.role,
        } as any);

      dispatch(setProfile(updatedProfile as any));
      dispatch(setName(updatedProfile.name));
      dispatch(setRole(updatedProfile.role));
    },
  });

  const updateMarketAddOrder = useMutation({
    mutationFn: ({ id, add_order }: { id: string; add_order: boolean }) =>
      api
        .patch(API_ENDPOINTS.MARKETS.ADD_ORDER(id), { add_order })
        .then((res) => res.data),
    onSuccess: () => {
      void invalidateUserLists();
    },
  });

  const updateMarketExpenseProof = useMutation({
    mutationFn: ({
      id,
      expense_proof_conditions,
    }: {
      id: string;
      expense_proof_conditions: string[];
    }) =>
      api
        .patch(API_ENDPOINTS.MARKETS.EXPENSE_PROOF(id), {
          expense_proof_conditions,
        })
        .then((res: any) => res.data),
    onSuccess: () => {
      void invalidateUserLists();
    },
  });

  /** Market kassasi qarzga ishlaydimi (`PATCH /admin/markets/:id`, faqat admin/superadmin). */
  const updateMarketCashboxDebt = useMutation({
    mutationFn: ({ id, cashbox_debt_enabled }: { id: string; cashbox_debt_enabled: boolean }) =>
      api
        .patch(API_ENDPOINTS.MARKETS.EXTRA_COST(id), { cashbox_debt_enabled })
        .then((res: any) => res.data),
    onSuccess: () => {
      void invalidateUserLists();
    },
  });

  /**
   * (2026-12-11) Market «Tasdiqlangan summa» ko'rinadimi (`PATCH /admin/markets/:id { sale_confirm_enabled }`, faqat
   * admin/superadmin; sukut yoqiq). O'chiq — market bosh sahifasida va HQ kartasida «Tasdiqlangan» yashiriladi.
   */
  const updateMarketSaleConfirm = useMutation({
    mutationFn: ({ id, sale_confirm_enabled }: { id: string; sale_confirm_enabled: boolean }) =>
      api
        .patch(API_ENDPOINTS.MARKETS.EXTRA_COST(id), { sale_confirm_enabled })
        .then((res: any) => res.data),
    onSuccess: () => {
      void invalidateUserLists();
    },
  });

  /**
   * (2026-11-12) Market «Qo'shimcha raqam» — chekdagi «Muammo bo'lsa». Yoqish raqam bilan birga
   * (`problem_phone_enabled: true, problem_phone`), o'chirish — faqat `problem_phone_enabled: false`.
   */
  const updateMarketProblemPhone = useMutation({
    mutationFn: ({
      id,
      ...setting
    }: {
      id: string;
      problem_phone_enabled?: boolean;
      problem_phone?: string | null;
    }) =>
      api
        .patch(API_ENDPOINTS.MARKETS.EXTRA_COST(id), setting)
        .then((res: any) => res.data),
    onSuccess: () => {
      void invalidateUserLists();
    },
  });

  /** (w2bDrE3i) Market bo'yicha qo'shimcha xarajat: ochiq yoki yopiq va market tasdig'i. */
  const updateMarketExtraCost = useMutation({
    mutationFn: ({
      id,
      ...policy
    }: {
      id: string;
      extra_cost_enabled?: boolean;
      extra_cost_requires_approval?: boolean;
      extra_cost_paid_by_post?: boolean;
    }) =>
      api
        .patch(API_ENDPOINTS.MARKETS.EXTRA_COST(id), policy)
        .then((res: any) => res.data),
    onSuccess: () => {
      void invalidateUserLists();
    },
  });

  const updateMarketCancelledHandoverQr = useMutation({
    mutationFn: ({
      id,
      cancelled_handover_qr_required,
    }: {
      id: string;
      cancelled_handover_qr_required: boolean;
    }) =>
      api
        .patch(API_ENDPOINTS.MARKETS.CANCELLED_HANDOVER_QR(id), {
          cancelled_handover_qr_required,
        })
        .then((res: any) => res.data),
    onSuccess: (response, variables) => {
      void invalidateUserLists();
      client.invalidateQueries({ queryKey: ["orders", "markets", "cancelled"], refetchType: "active" });

      const currentProfile = reduxStore.getState().user.user;
      if (!currentProfile || currentProfile.id !== variables.id) {
        return;
      }

      const responseProfile = unwrapUserResponse(response);
      const updatedProfile = {
        ...currentProfile,
        ...(responseProfile ?? {}),
        id: currentProfile.id,
        role: currentProfile.role,
        name: responseProfile?.name ?? currentProfile.name,
        cancelled_handover_qr_required: variables.cancelled_handover_qr_required,
      };

      dispatch(setProfile(updatedProfile as any));
    },
  });

  /**
   * (ysBqD9Nx) Market Telegram guruhi kartasida mijoz ismi/telefoni — `PATCH markets/:id/telegram-group-pii`.
   * Superadmin/admin istalgan market uchun, market — faqat o'zi uchun (boshqasi 403).
   */
  const updateMarketTelegramGroupPii = useMutation({
    mutationFn: ({
      id,
      tg_group_show_customer_pii,
    }: {
      id: string;
      tg_group_show_customer_pii: boolean;
    }) =>
      api
        .patch(API_ENDPOINTS.MARKETS.TELEGRAM_GROUP_PII(id), { tg_group_show_customer_pii })
        .then((res) => res.data),
    onSuccess: () => {
      // `[user]` — tafsilot (`[user, "detail", id]`) va o'z profili (`[user, "profile"]`) ham.
      void invalidateUserLists();
    },
  });

  const deleteUser = useMutation({
    mutationFn: (id: string) =>
      api.delete(API_ENDPOINTS.USERS.BY_ID(id)).then((res) => res.data),
    onSuccess: invalidateUserLists,
  });

  return {
    createAdmin,
    createRegistrator,
    createManager,
    createMarket,
    createCourier,
    createLogist,
    createInvestorUser,
    useGetRegions,
    useGetUser,
    useGetCouriers,
    useGetManagers,
    useGetUserById,
    useGetMyProfile,
    updateUserStatus,
    updateUser,
    updateMyProfile,
    updateMarketAddOrder,
    updateMarketExpenseProof,
    updateMarketCancelledHandoverQr,
    updateMarketExtraCost,
    updateMarketCashboxDebt,
    updateMarketSaleConfirm,
    updateMarketProblemPhone,
    updateMarketTelegramGroupPii,
    deleteUser,
  };
};
