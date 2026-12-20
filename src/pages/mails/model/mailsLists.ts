import { useMemo } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import type { RootState } from "../../../app/config/store";
import { canViewNewPosts } from "../../../app/lib/access";
import { useMails, type MailItem } from "../../../entities/mails";
import type { OrderListItem } from "../../../entities/order/types/order";
import { API_ENDPOINTS } from "../../../shared/api";
import { api } from "../../../shared/api/api";
import { getCurrentBranchId } from "../../../shared/lib/currentBranch";
import type { DataTableSort, Tone } from "../../../shared/ui/primitives";

/**
 * «POCHTA» RO'YXATLARI — ma'lumot hooklari va sof yordamchilar (dizayn v2).
 *
 * Qobiq (`pages/mails/index.tsx`) tab sonlarini va tab tanalari (`todaysMails`, `refusedMails`) ro'yxatni
 * SHU hooklardan oladi: queryKey'lar bir xil (`entities/mails`), shuning uchun son uchun qo'shimcha so'rov
 * ketmaydi — React Query bitta so'rovni ikkala joyga beradi.
 */

/* ─── Jadval qatori ───────────────────────────────────────────────────────── */

/** `MailsTable` qatori (pochta yoki paket). Kontrakt — `components/MailsTable.tsx`. */
export type MailsTableRow = {
  id: string;
  /** «№2486» (pochta) yoki «B-129» (paket). */
  displayId: string;
  createdAt: string;
  regionName: string;
  courierName?: string | null;
  /** «Filial» ustuni (superadmin, admin, registrator) — pochta `branch_id` ning nomi. */
  branchName?: string | null;
  orders: number;
  amount: number;
  /** Holat badge'i (ton + matn). `null` — badge chizilmaydi. */
  status: { tone: Tone; label: string } | null;
  /** Holat yonidagi qo'shimcha belgilar: «3 kundan beri kutmoqda», «Filial qabul qilmadi — sizda». */
  marks?: readonly { tone: Tone; label: string }[];
  /** «Kimdan» — bekor pochtani jo'natgan filial va odam. */
  sender?: { branch: string | null; name: string | null } | null;
  /** Qayerga jo'natilgan (filial nomi) — kartada. */
  destination?: string | null;
  /** Ish tugagan (qabul qilingan) — ochiqlaridan keyin turadi. */
  closed?: boolean;
  /** Bosh ofis filialga qaytargan bekor pochta — kuryeri yo'q. */
  returnedByHq?: boolean;
};

/** Pochta qatori: jadval ustunlari + tafsilotga o'tishdagi zaxira viloyat (`fix3` dispatch). */
export type MailListRow = MailsTableRow & { regionId: string };

const toNumber = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Yo'ldagi pochtaning bir qismi qabul qilingan — nechtadan nechtasi qolgani; aks holda — `null`. */
export const getPartlyReceived = (mail: MailItem): { total: number; remaining: number } | null => {
  const total = toNumber(mail.order_quantity);
  const remaining = toNumber(mail.remaining_count);
  return remaining > 0 && remaining < total ? { total, remaining } : null;
};

/**
 * API pochtasi → jadval qatori. Son va summa — yo'ldagi pochtada hali qabul qilinmaganlariniki (`remaining_*`). Viloyat nomi bo'lmasa — `regionFallback(id)` («Viloyat 12»), v1 dagidek.
 * Kuryer — `courier.name` (rad etilganlarda backend beradi; bugungi YANGI pochtada kuryer hali yo'q).
 * Filial — `branchName(branch_id)` (`model/mailBranchNames.ts`; berilmasa yoki pochtada filial yo'q — `null`).
 */
export const toMailListRow = (
  mail: MailItem,
  options: {
    status: MailsTableRow["status"];
    regionFallback: (regionId: string) => string;
    branchName?: (branchId: unknown) => string | null;
  },
): MailListRow => {
  const regionId = String(mail.region?.id ?? mail.region_id ?? "");
  const courierName = mail.courier?.name?.trim();
  return {
    id: String(mail.id),
    displayId: `№${mail.id}`,
    createdAt: mail.createdAt,
    regionId,
    regionName: mail.region?.name?.trim() || options.regionFallback(String(mail.region_id ?? regionId)),
    courierName: courierName || null,
    branchName: options.branchName?.(mail.branch_id) ?? null,
    orders: toNumber(mail.remaining_count ?? mail.order_quantity),
    amount: toNumber(mail.remaining_total_price ?? mail.post_total_price),
    status: options.status,
  };
};

export type MailRowsSummary = {
  /** Turli viloyatlar soni (viloyatsiz pochta — o'zi alohida). */
  regions: number;
  mails: number;
  orders: number;
  amount: number;
};

/** Xulosa qatori: «8 ta viloyat · 182 ta buyurtma · jami 34 760 000 so'm». */
export const summarizeMailRows = (rows: readonly MailListRow[]): MailRowsSummary => {
  const regions = new Set<string>();
  let orders = 0;
  let amount = 0;
  for (const row of rows) {
    regions.add(row.regionId || `mail:${row.id}`);
    orders += row.orders;
    amount += row.amount;
  }
  return { regions: regions.size, mails: rows.length, orders, amount };
};

const dateValue = (value: string): number => {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
};

/**
 * Mijoz tomonida saralash (kuryer jadvali: Pochta — sana, Buyurtmalar, Summa; eski pochtalarda — Holat).
 * `sort` yo'q — tartib o'zgarmaydi (API tartibi). Teng qatorlar o'z o'rnida qoladi.
 */
export const sortMailsRows = <R extends MailsTableRow>(
  rows: readonly R[],
  sort: DataTableSort | null | undefined,
  language = "uz",
): R[] => {
  if (!sort) return [...rows];
  const factor = sort.direction === "asc" ? 1 : -1;
  const compare = (left: R, right: R): number => {
    switch (sort.key) {
      case "createdAt":
        return dateValue(left.createdAt) - dateValue(right.createdAt);
      case "orders":
        return left.orders - right.orders;
      case "amount":
        return left.amount - right.amount;
      case "status":
        return (left.status?.label ?? "").localeCompare(right.status?.label ?? "", language);
      default:
        return 0;
    }
  };
  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => compare(left.row, right.row) * factor || left.index - right.index)
    .map(({ row }) => row);
};

/* ─── API javobi ──────────────────────────────────────────────────────────── */

/** `post/new`, `post/rejected` …: `{ data: [] }` yoki `{ data: { data: [] } }` — ikkalasi ham (v1 dagidek). */
export const readMailItems = (payload: unknown): MailItem[] => {
  const response = payload as { data?: unknown } | null | undefined;
  const data = response?.data as { data?: unknown } | unknown[] | null | undefined;
  if (Array.isArray(data)) return data as MailItem[];
  if (data && Array.isArray((data as { data?: unknown }).data)) return (data as { data: MailItem[] }).data;
  return [];
};

const extractOrderItems = (payload: unknown): OrderListItem[] => {
  const response = payload as
    | OrderListItem[]
    | {
        data?: OrderListItem[] | { items?: OrderListItem[]; data?: OrderListItem[] };
        items?: OrderListItem[];
      };

  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data)) return response.data;
  if (!Array.isArray(response?.data) && Array.isArray(response?.data?.items)) return response.data.items;
  if (!Array.isArray(response?.data) && Array.isArray(response?.data?.data)) return response.data.data;
  if (Array.isArray(response?.items)) return response.items;

  return [];
};

/**
 * Zaxira kartaning sanasi — pochta ochilgan payt: buyurtma kuryerga biriktirilgan payt (`assigned_at`, pochta shu
 * so'rovda ochiladi); u yo'q bo'lsa buyurtma sanasi. Buyurtma sanasi kunlar oldin bo'lishi mumkin — bugungi pochta
 * eski ko'rinib, ro'yxat oxiriga tushardi.
 */
const fallbackMailDate = (order: OrderListItem): string => order.assigned_at || order.createdAt;

/**
 * Menejer zaxirasi: `post?status=sent&branch_id` bo'sh qaytsa, filialga yo'lda kelayotgan buyurtmalar
 * (`orders?status=on the road&branch_id`) pochta bo'yicha guruhlanadi — v1 (`todaysMails.tsx`) dagi AYNAN.
 */
export const buildFallbackMailsFromOrders = (orders: OrderListItem[]): MailItem[] => {
  const groups = new Map<string, MailItem>();

  orders.forEach((order) => {
    const postId = String(order.post_id ?? "").trim();
    if (!postId || order.status !== "on the road") return;

    const regionId = String(order.region_id ?? order.district?.region?.id ?? order.branch?.id ?? "branch");
    const existing = groups.get(postId);
    const mailDate = fallbackMailDate(order);

    if (existing) {
      existing.order_quantity += 1;
      existing.post_total_price += Number(order.total_price ?? 0);
      if (mailDate && mailDate < existing.createdAt) {
        existing.createdAt = mailDate;
      }
      return;
    }

    groups.set(postId, {
      id: postId,
      createdAt: mailDate,
      updatedAt: order.updatedAt,
      courier_id: "",
      post_total_price: Number(order.total_price ?? 0),
      order_quantity: 1,
      qr_code_token: "",
      region_id: regionId,
      region: {
        id: regionId,
        name: order.district?.region?.name ?? order.branch?.name ?? "Filial",
        sato_code: "",
      },
      status: "sent",
    });
  });

  return Array.from(groups.values());
};

/* ─── Hooklar ─────────────────────────────────────────────────────────────── */

/** Ro'yxat so'rovi holati (`QueryBoundary` ga to'g'ridan-to'g'ri beriladi). */
export type MailsListQuery = {
  data: MailItem[] | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
};

/** Pochta ishi tugaganmi: kuryer va «Bosh ofisga jo'natilgan» ro'yxatlarida qabul qilinganlari ham keladi (14 kun). */
export const isClosedMail = (mail: Pick<MailItem, "status">): boolean =>
  /^cancell?ed[_ ]received$/i.test(String(mail.status ?? "").trim());

export type MailsListResult = {
  isCourier: boolean;
  /**
   * Ro'yxat bu rol uchun bormi. «Bugungi»: `false` — HQ bo'lmagan (yoki filial turi noma'lum) registrator
   * (`GET post/new` faqat HQ xodimlariga, backend 403 `new_posts_hq_only`; anKpzwxk, ega Q1 sukuti) — tab
   * ko'rsatilmaydi, so'rov ketmaydi. Boshqa ro'yxatlarda doim `true`.
   */
  available: boolean;
  /** Yuklangan pochtalar (yuklanmagan — bo'sh massiv). */
  mails: MailItem[];
  /** Yuklanganmi (son ko'rsatish uchun: yuklanmaguncha son chizilmaydi). */
  isLoaded: boolean;
  /** «Rad etilgan»: hali qabul qilinmaganlari (tab soni). Boshqa ro'yxatlarda — hammasi. */
  openCount: number;
  query: MailsListQuery;
};

/**
 * «Bugungi» pochtalar — v1 (`todaysMails.tsx`) mantig'i so'zma-so'z:
 *  - kuryer — `post/on-the-road` (`useGetNewMailsCourier`), qolganlar — `useGetNewMails`
 *    (menejerda `post?status=sent&branch_id`, boshqalarda `post/new` — faqat `canViewNewPosts`: superadmin, admin,
 *    HQ registratori; HQ bo'lmagan registratorda so'rov ketmaydi, `available: false`);
 *  - menejerda zaxira: API bo'sh bo'lsa `orders?status=on the road&branch_id` dan guruhlangan pochtalar.
 */
/**
 * «Bugungi» tabi bu rol uchun bormi: kuryer (`post/on-the-road`), menejer (o'z filiali ro'yxati, `post/new` emas —
 * HQ menejerida ham, ega Q2 sukuti) va `canViewNewPosts` (superadmin, admin, HQ registratori). HQ bo'lmagan yoki
 * filial turi noma'lum registrator — yo'q (backend 403 `new_posts_hq_only`, anKpzwxk; ega Q1 sukuti).
 */
export const useTodayMailsAvailable = (): boolean => {
  const role = useSelector((state: RootState) => state.role.role);
  const mayViewNewPosts = useSelector(canViewNewPosts);
  return role === "courier" || role === "manager" || mayViewNewPosts;
};

export const useTodayMails = (): MailsListResult => {
  const role = useSelector((state: RootState) => state.role.role);
  const branchId = useSelector(getCurrentBranchId);
  const isCourier = role === "courier";
  const isManager = role === "manager";
  const available = useTodayMailsAvailable();
  const { useGetNewMails, useGetNewMailsCourier } = useMails();

  const courierQuery = useGetNewMailsCourier({ enabled: isCourier });
  const defaultQuery = useGetNewMails({ enabled: !isCourier && available, silentError: true });
  const main = isCourier ? courierQuery : defaultQuery;
  const apiMails = useMemo(() => readMailItems(main.data), [main.data]);

  // Zaxira faqat asosiy ro'yxat BO'SH kelganda kerak: ilgari menejerning har «Pochta» tashrifida (tab soni uchun
  // ham) 100 ta to'liq buyurtma yuklanib, ro'yxat bo'sh bo'lmasa tashlab yuborilardi.
  const fallbackOrdersQuery = useQuery({
    queryKey: ["mails", "today-fallback-orders", role, branchId],
    queryFn: () =>
      api
        .get(API_ENDPOINTS.ORDERS.BASE, {
          params: {
            page: 1,
            limit: 100,
            status: "on the road",
            ...(branchId ? { branch_id: branchId } : {}),
          },
        })
        .then((res) => res.data),
    enabled: isManager && main.data !== undefined && apiMails.length === 0,
    staleTime: 10_000,
  });

  const fallbackMails = useMemo(
    () => buildFallbackMailsFromOrders(extractOrderItems(fallbackOrdersQuery.data)),
    [fallbackOrdersQuery.data],
  );
  const mails = apiMails.length > 0 ? apiMails : fallbackMails;
  // Menejerda API bo'sh, zaxira hali kelmagan bo'lsa — «bo'sh» deb ko'rsatmaymiz (miltillamasin).
  const waitingFallback = isManager && apiMails.length === 0 && fallbackOrdersQuery.isLoading;
  const isLoaded = main.data !== undefined && !waitingFallback;

  return {
    isCourier,
    available,
    mails: isLoaded ? mails : [],
    isLoaded,
    openCount: isLoaded ? mails.length : 0,
    query: {
      data: isLoaded ? mails : undefined,
      isLoading: main.isLoading || (main.data !== undefined && waitingFallback),
      isError: main.isError,
      error: main.error,
      refetch: main.refetch,
    },
  };
};

/**
 * «Rad etilgan» pochtalar: kuryer — `post/courier/rejected` (oxirgi 14 kunda qabul qilinganlari bilan), qolganlar —
 * `post/rejected` (menga kelgan ochiqlari).
 */
export const useRefusedMails = (): MailsListResult => {
  const role = useSelector((state: RootState) => state.role.role);
  const isCourier = role === "courier";
  const { useGetRefusedMails, useGetRefusedMailsCourier } = useMails();

  const courierQuery = useGetRefusedMailsCourier({ enabled: isCourier });
  const defaultQuery = useGetRefusedMails({ enabled: !isCourier });
  const main = isCourier ? courierQuery : defaultQuery;
  const mails = useMemo(() => readMailItems(main.data), [main.data]);
  const isLoaded = main.data !== undefined;

  return {
    isCourier,
    available: true,
    mails,
    isLoaded,
    openCount: mails.reduce((open, mail) => (isClosedMail(mail) ? open : open + 1), 0),
    query: {
      data: isLoaded ? mails : undefined,
      isLoading: main.isLoading,
      isError: main.isError,
      error: main.error,
      refetch: main.refetch,
    },
  };
};

type RefusedGroupResult = Pick<MailsListResult, "mails" | "isLoaded" | "openCount" | "query">;

/**
 * «Bosh ofisga jo'natilgan» — filial menejeri jo'natgan bekor pochtalar (`post/rejected?direction=outgoing`): ochiqlari
 * va oxirgi 14 kunda qabul qilinganlari. Faqat ko'rish uchun.
 */
export const useOutgoingRefusedMails = (enabled: boolean): RefusedGroupResult => {
  const { useGetOutgoingRefusedMails } = useMails();
  return useRefusedGroup(useGetOutgoingRefusedMails({ enabled }));
};

/** «Filiallarda kutmoqda» — filiallar hali qabul qilmagan bekor pochtalar (admin/superadmin, faqat ko'rish). */
export const useBranchWaitingRefusedMails = (enabled: boolean): RefusedGroupResult => {
  const { useGetBranchWaitingRefusedMails } = useMails();
  return useRefusedGroup(useGetBranchWaitingRefusedMails({ enabled }));
};

const useRefusedGroup = (main: UseQueryResult<unknown>): RefusedGroupResult => {
  const mails = useMemo(() => readMailItems(main.data), [main.data]);
  const isLoaded = main.data !== undefined;
  return {
    mails,
    isLoaded,
    openCount: mails.reduce((open, mail) => (isClosedMail(mail) ? open : open + 1), 0),
    query: {
      data: isLoaded ? mails : undefined,
      isLoading: main.isLoading,
      isError: main.isError,
      error: main.error,
      refetch: main.refetch,
    },
  };
};

/**
 * Qaytarish so'rovlari soni (har so'rov — bitta buyurtma). Faqat xodim qobig'ida chaqiriladi — kuryerda
 * «Qaytarish» tabi yo'q, so'rov ham ketmaydi. Yuklanmaguncha `undefined` (tabda son chizilmaydi).
 */
export const useReturnRequestsCount = (): number | undefined => {
  const { useGetReturnMails } = useMails();
  const { data } = useGetReturnMails();
  return data?.data?.data?.length;
};
