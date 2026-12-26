import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, BATCH_REQUEST_TIMEOUT_MS, LONG_REQUEST_TIMEOUT_MS } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import { useSelector } from "react-redux";
import type { RootState } from "../../app/config/store";
import { getBackendReason } from "../../shared/lib/backendReason";
import { getCurrentBranchId } from "../../shared/lib/currentBranch";
import { getErrorStatus } from "../../shared/lib/errorKind";
import { silentErrorMeta, type SilentErrorOption } from "../../shared/lib/queryErrorEvents";
import { readOrderIssues, type OrderIssue } from "../../shared/lib/orderIssues";
import { isOutcomeUnknown, refreshAfterAction } from "../../shared/lib/unknownOutcome";
import type { PostOrderMembership } from "./lib/postHistory";
import {
  HQ_DISPATCH_SELECTION_REJECTIONS,
  toHqDispatchSelectionBody,
  type HqDispatchSelection,
  type PostLeftBehindInfo,
  type PostLeftBehindReason,
} from "./lib/postLeftBehind";

export * from "./lib/postLeftBehind";

export {
  getPostOrderLocation,
  isHistoryView,
  isInPostNow,
  type PostOrderLocation,
  type PostOrderLocationKind,
  type PostOrderMembership,
} from "./lib/postHistory";

// ─── Query Keys ───────────────────────────────────────────────────────────────
const MAILS_KEY = "mails";

/** Menejer «Bugungi» ro'yxati bitta so'rovda (`GET post?status=sent`): backend sahifa chegarasi — 100. */
const MANAGER_TODAY_LIMIT = 100;

// ─── Types ────────────────────────────────────────────────────────────────────
export interface Region {
  id: string;
  name: string;
  sato_code: string;
}

/**
 * Pochta detalidagi buyurtma tumani — backend oq ro'yxati (VfgcnxDa, FRONTEND_CHANGELOG 2026-10-14):
 * `id/name/sato_code/region_id/assigned_region/region/assignedToRegion`.
 */
export interface District {
  id: string;
  name: string;
  sato_code: string;
  region_id: string;
  assigned_region: string;
  region?: Region;
  assignedToRegion?: Region;
}

export interface RegionWithDistricts extends Region {
  districts: District[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  id: string;
  product_id: string;
  order_id: string;
  quantity: number;
  createdAt: string;
  updatedAt: string;
  product?: {
    id: string;
    name: string;
    image_url?: string | null;
  };
  /** Hamkor buyurtmasi: katalogda yo'q mahsulot nomi (chekda `product.name` dan keyin). */
  product_name?: string | null;
}

/**
 * Pochta detalidagi market — faqat oq ro'yxat (VfgcnxDa): `id/name/phone_number`. `market_tg_token`,
 * `username`, `salary`, `tariff_*`, `commission_*`, `settings` backenddan hech qachon kelmaydi — UI ham o'qimaydi.
 */
export interface Market {
  id: string;
  name: string;
  phone_number: string;
}

/** Pochta detalidagi mijoz — oq ro'yxat (VfgcnxDa): `id/name/phone_number/extra_number/address/district_id/region_id`. */
export interface Customer {
  id: string;
  name: string;
  phone_number: string;
  extra_number: string | null;
  address?: string | null;
  district_id?: string | null;
  region_id?: string | null;
}

export type OrderStatus =
  | "new"
  | "received"
  | "waiting"
  | "on the road"
  | "delivered"
  | "cancelled"
  | "cancelled (sent)";
export type WhereDeliver = "address" | "center";

export interface PostOrder {
  id: string;
  /** «EL-100081» — BE-1 (HJ5sLHiz) dan keyin pochta qatorlarida ham keladi; yo'q — chek `№{id}` chiqaradi. */
  order_number?: string | null;
  createdAt: string;
  updatedAt: string;
  isDeleted?: boolean;
  market_id: string;
  customer_id: string;
  product_quantity: number;
  where_deliver: WhereDeliver;
  total_price: number;
  /** Sof kuryerning eski pochtasida boshqa kuryerdagi sobiq a'zo qatoridan olib tashlanadi (#618) — yo'q bo'lishi mumkin. */
  to_be_paid?: number;
  paid_amount?: number;
  /** Mijoz onlayn to'lagan qism; kelmasa — 0 (chekdagi summa = `total_price − paid_online_amount`). */
  paid_online_amount?: number | null;
  status: OrderStatus;
  comment: string | null;
  operator: string | null;
  /** T7: chekdagi «Muammo bo'lsa» — viloyat logisti yoki umumiy raqam. */
  problem_contacts?: { name?: string | null; phone?: string | null; source?: string | null }[] | null;
  post_id: string | null;
  canceled_post_id?: string | null;
  sold_at?: string | null;
  district_id: string;
  region_id: string;
  address: string | null;
  qr_code_token: string | null;
  external_id?: string | null;
  deleted: boolean;
  items: OrderItem[];
  market?: Market;
  customer?: Customer;
  district?: District;
  region?: RegionWithDistricts;
  /**
   * Pochta tarixi (#618) — faqat `view=all` qatorlarida: `in_post_now` (`false` — sobiq a'zo), kirgan / chiqqan vaqt,
   * buyurtmaning hozirgi pochtalari. `view=current` javobida yo'q (o'qish — `lib/postHistory`).
   */
  in_post_now?: boolean | null;
  membership?: PostOrderMembership | null;
  current_post_id?: string | null;
  current_canceled_post_id?: string | null;
  /** Bekor pochta tarixi: shu pochtada qabul qilinmagan vaqti (jo'natuvchiga qaytgan). */
  unreceived_at?: string | null;
  /**
   * ZQ5cb1KC: Bosh ofis «Yangi» pochtasida — jo'natishda sabab bilan qoldirilgan (sabab, birinchi qoldirilgan vaqt).
   * Boshqa ko'rinishlarda va eski backendda yo'q.
   */
  left_behind?: PostLeftBehindInfo | null;
  /**
   * Qaytarish so'rovi bor. Jo'natilgan (`sent`) pochtada — kuryer (o'z pochtasida) yoki manzil filial menejeri
   * (o'tkazma pochtasida) «kelmagan» deb bildirgan (yoki qisman qabulda tanlamagan) buyurtma, so'rov «Qaytarish»
   * bo'limida ko'rib chiqiladi. O'tkazma pochtasida holat «yo'lda» qoladi; kuryer pochtasida (2026-12-04) buyurtma
   * kuryerda «Kutilmoqda» (`waiting`) turadi.
   */
  return_requested?: boolean | null;
  /** Marketga qaytarish sababi (initiate-return / bekor) — «topilmagan» so'rovida bo'sh. */
  return_reason?: string | null;
  /** Saqlovchi (custody): kuryer / filial / HQ. */
  holder_type?: "HQ" | "BRANCH" | "COURIER" | "MARKET" | null;
}

export interface HomeOrders {
  homeOrders: number;
  homeOrdersTotalPrice: number;
}

export interface CenterOrders {
  centerOrders: number;
  centerOrdersTotalPrice: number;
}

export interface MailDetailPost {
  id: string;
  status: string;
  courier_id?: string | null;
  /** Faqat shu uch maydon (maxfiy maydonlarsiz); kuryer yo'q / o'chirilgan — `null`. */
  courier?: { id: string; name: string; phone_number?: string | null } | null;
  qr_code_token?: string | null;
  order_quantity?: number;
  createdAt?: string;
  branch_id?: string | null;
  /** Jo'natuvchi filial (BE-2, HJ5sLHiz) — pochta chekidagi «Qayerdan»; hali kelmaydi, kelmasa qator chiqmaydi. */
  branch?: { id: string; name: string } | null;
  /** Ochiq bekor pochtani filial qabul qiladi, Bosh ofis emas (2026-12-20; faqat `true` da keladi, eski backend — yo'q). */
  awaiting_branch_receipt?: boolean;
  /**
   * sZxxo98G — filial o'tkazmasining (kuryersiz `sent` / `received`) QABUL QILUVCHI filiali: chekda «Menejer telefoni»
   * — faol menejer raqami, pastda «Menejer: Ism · Filial» (ega 2026-12-11); menejer raqami yo'q — filialning o'z raqami
   * («Filial telefoni», «Filial: Nomi»). Kuryer pochtasi, ruxsatsiz rol (kuryer, logist, boshqa filial) yoki eski
   * backend — `null` / yo'q: qator chiqmaydi.
   */
  recipient_branch?: {
    id: string;
    name?: string | null;
    phone_number?: string | null;
    manager?: { id?: string; name?: string | null; phone_number?: string | null } | null;
  } | null;
  /** Pochtaning o'z viloyati — sarlavha va manzil filiallari uchun birlamchi manba (router state — zaxira). */
  region_id?: string | null;
  region?: { id: string; name: string } | null;
}

/**
 * `GET post/orders/:id` ko'rinishi (#618): `current` — faqat hozir pochtadagilar; `all` — pochtaga har qachon
 * kirganlar. Berilmasa server qabul qilingan pochtaga (`received`, `canceled_received`) `all` beradi.
 */
export type MailDetailView = "current" | "all";

export interface MailDetailData {
  allOrdersByPostId: PostOrder[];
  homeOrders: HomeOrders;
  centerOrders: CenterOrders;
  /**
   * Pochtaning o'z ma'lumoti (yokjwjXG, 4YZcTTDQ) — sarlavhadagi holat badge'i,
   * raqam va sana shundan; savat faqat `status === "new"` da. Eski backendda yo'q —
   * u holda sahifa router state / buyurtmalardan oladi.
   */
  post?: MailDetailPost | null;
  /** #618: faqat `view=all` javobida `"all"`; kalit yo'q — joriy (`current`) javob. */
  view?: MailDetailView;
  /** #618: faqat `view=all` da; `true` — tarix to'liq olinmadi (ro'yxat to'liq emas). */
  history_incomplete?: boolean;
}

export interface MailDetailResponse {
  statusCode: number;
  message: string;
  data: MailDetailData;
}

export interface RefusedMailDetailResponse {
  statusCode: number;
  message: string;
  data: PostOrder[];
}

export interface PaginatedPostsResponse {
  statusCode: number;
  message: string;
  data: {
    data: MailItem[];
    total: number;
    page: number;
    totalPages: number;
    limit: number;
    /** `GET /post`, `post/courier/old-posts` (kA70Rban): so'ralgan `limit` 100 dan katta bo'lsa `true`. */
    limit_capped?: boolean;
    /** Backend bitta sahifada beradigan eng ko'p qator (100). */
    max_limit?: number;
  };
}

/**
 * Eski pochtalar so'rovi (`GET /post`, kuryerda `GET post/courier/old-posts`). Backend (YfrqN70i) viloyat,
 * kuryer, holat, sana (Toshkent kuni, `YYYY-MM-DD`) va `has_orders` ni o'zi filtrlaydi; `limit` ≤ 100.
 * Kuryer endpointi `courier_id` olmaydi (doim JWT egasi).
 */
export interface GetOldMailsParams {
  page?: number;
  limit?: number;
  region_id?: string;
  courier_id?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  /** `true` — faqat buyurtmasi bor pochtalar (`order_quantity > 0`); `has_orders=true` bo'lib ketadi. */
  has_orders?: boolean;
}

type ManagerPostStatus = "new" | "sent" | "received" | "canceled" | "canceled_received";

export const BRANCH_TRANSFER_BATCH_STATUS = {
  PENDING: "PENDING",
  SENT: "SENT",
  RECEIVED: "RECEIVED",
  CANCELLED: "CANCELLED",
} as const;

export type BranchTransferBatchStatus =
  (typeof BRANCH_TRANSFER_BATCH_STATUS)[keyof typeof BRANCH_TRANSFER_BATCH_STATUS];

// ─── Mail list item (post/new, post/old, post/rejected) ───────────────────────
export interface MailItem {
  id: string;
  request_id?: string;
  order_id?: string;
  post_id?: string;
  createdAt: string;
  updatedAt: string;
  courier_id: string;
  post_total_price: number;
  order_quantity: number;
  /**
   * Yo'ldagi (`sent`) pochtada hali qabul qilinmagan buyurtmalar soni va summasi (2026-12-20): `order_quantity` —
   * jo'natilgandagi jami, qisman qabuldan keyin kamaymaydi. Boshqa holatda, son olinmaganda yoki eski backend — yo'q.
   */
  remaining_count?: number | null;
  remaining_total_price?: number | null;
  /**
   * ZQ5cb1KC (`post/new`): pochtada jo'natishda sabab bilan qoldirilgan buyurtmalar soni va eng eskisi qachon
   * qoldirilgani — kartadagi «M ta qolib ketgan · N kundan beri». Eski backendda yo'q.
   */
  left_behind_count?: number | null;
  left_behind_since?: string | null;
  qr_code_token: string;
  region_id: string;
  region: Region;
  /** Pochta filiali (`GET /post`, `post/new`, `post/rejected`; faqat id, nomi kelmaydi): jo'natilgan — qabul qiluvchi
   * filial, filial kuryerining pochtasi — o'sha filial; YANGI (jo'natilmagan) pochtada `null`. */
  branch_id?: string | null;
  courier?: {
    id?: string;
    name?: string;
    phone_number?: string;
  } | null;
  customer?: {
    id?: string;
    name?: string;
    phone_number?: string;
    extra_number?: string | null;
  } | null;
  district?: {
    id?: string;
    name?: string;
  } | null;
  action?: string;
  status: string;
  /**
   * Faqat «Qaytarish» ro'yxatida (`GET post/return-requests/list`, HQ doirasi): so'rov filial o'tkazmasidan —
   * manzil filial menejeri «kelmagan» degan yoki qisman qabulda qolgan (kuryersiz; ega qarori 2026-11-04).
   * Kuryer so'rovida — yo'q.
   */
  return_source?: "branch_transfer";
  /** Filial o'tkazmasi so'rovida — manzil filial (`groups[].branch_id`; nomi backend bersa, aks holda bo'sh). */
  return_branch?: { id: string; name: string } | null;
  /** Faqat bekor pochtalar ro'yxatlarida (`post/rejected`, `post/courier/rejected`): kim va qaysi filialdan jo'natgan. */
  sender?: {
    id?: string | null;
    name?: string | null;
    role?: string | null;
    branch?: { id?: string | null; name?: string | null } | null;
  } | null;
  /** Bekor pochta qayerga jo'natilgan (filial yoki Bosh ofis). */
  destination_branch?: { id?: string | null; name?: string | null } | null;
  /** Bo'sh emas — qabul qiluvchi olmagan, jo'natuvchiga qaytgan buyurtmalar pochtasi (qaysi pochtadan). */
  returned_from_post_id?: string | null;
  /** Shu bekor pochtada qabul qilinmay jo'natuvchiga qaytgan buyurtmalar (ega 2026-12-20; eski backend — yo'q). */
  unreceived_orders?: { order_id: string | number; at?: string | null }[] | null;
}

const toText = (value: unknown, fallback = ""): string => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return fallback;
};

const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

// ─── Pochta → Qaytarish (kuryer qaytarish so'rovlari) ─────────────────────────
// Backend: data = { total, scope: { type: "HQ" | "BRANCH", branch_id }, groups: [
//   { courier, courier_id, orders: [OrderRow + customer/district/market] } ] }.
// HQ doirasida filial o'tkazmasi so'rovlari — manzil filial bo'yicha alohida guruh:
//   { courier: null, courier_id: null, source: "branch_transfer", branch_id, orders } (2026-11-04).
// Har bir so'rov — bitta buyurtma; approve/reject aynan { order_ids } oladi
// (gateway ValidationPipe boshqa kalitni 400 bilan qaytaradi).
export interface ReturnRequestActionPayload {
  order_ids: string[];
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as UnknownRecord) : null;

const mapReturnOrderToMailItem = (
  order: UnknownRecord,
  group: UnknownRecord,
  destination: "branch" | "center",
): MailItem => {
  const courier = asRecord(group.courier);
  const customer = asRecord(order.customer);
  const district = asRecord(order.district);
  const region = asRecord(district?.region) ?? asRecord(order.region);
  const orderId = toText(order.id);
  const regionId = toText(region?.id ?? order.region_id);
  const createdAt = toText(order.createdAt ?? order.created_at, new Date().toISOString());
  // Filial o'tkazmasi guruhi — kuryersiz: `holder_courier_id` ('0' / bo'sh) kuryer deb olinmaydi.
  const isBranchTransfer = toText(group.source).toLowerCase() === "branch_transfer";
  const groupBranch = asRecord(group.branch);

  return {
    id: orderId,
    request_id: orderId,
    order_id: orderId,
    post_id: toText(order.post_id),
    createdAt,
    updatedAt: toText(order.updatedAt ?? order.updated_at, createdAt),
    courier_id: isBranchTransfer ? "" : toText(group.courier_id ?? courier?.id ?? order.holder_courier_id),
    post_total_price: toNumber(order.total_price),
    order_quantity: 1,
    qr_code_token: toText(order.qr_code_token),
    region_id: regionId,
    region: {
      id: regionId,
      name: toText(region?.name),
      sato_code: toText(region?.sato_code),
    },
    courier: courier
      ? {
          id: toText(courier.id),
          name: toText(courier.name ?? courier.full_name ?? courier.username),
          phone_number: toText(courier.phone_number ?? courier.phone),
        }
      : null,
    customer: customer
      ? {
          id: toText(customer.id),
          name: toText(customer.name ?? customer.full_name ?? customer.username),
          phone_number: toText(customer.phone_number ?? customer.phone),
          extra_number: typeof customer.extra_number === "string" ? customer.extra_number : null,
        }
      : null,
    district: district ? { id: toText(district.id), name: toText(district.name) } : null,
    action: destination,
    status: toText(order.status),
    ...(isBranchTransfer
      ? {
          return_source: "branch_transfer" as const,
          return_branch: {
            id: toText(group.branch_id ?? groupBranch?.id),
            name: toText(groupBranch?.name ?? group.branch_name),
          },
        }
      : {}),
  };
};

export const toReturnRequestsMailResponse = (payload: unknown): PaginatedPostsResponse => {
  const body = asRecord(payload);
  const container = Array.isArray(body?.groups) ? body : asRecord(body?.data);
  const groups = Array.isArray(container?.groups) ? container.groups : [];
  // Eski backend `scope` bermaydi — o'shanda markaz (HQ) deb ko'rsatiladi.
  const destination = toText(asRecord(container?.scope)?.type).toUpperCase() === "BRANCH" ? "branch" : "center";

  const items = groups.flatMap((rawGroup) => {
    const group = asRecord(rawGroup);
    if (!group) return [];
    const orders = Array.isArray(group.orders) ? group.orders : [];
    return orders
      .map(asRecord)
      .filter((order): order is UnknownRecord => order !== null)
      .map((order) => mapReturnOrderToMailItem(order, group, destination))
      .filter((item) => item.id);
  });

  return {
    statusCode: 200,
    message: "ok",
    data: {
      data: items,
      total: items.length,
      page: 1,
      totalPages: 1,
      limit: items.length,
    },
  };
};

// ─── So'rovlar (kalit + queryFn bitta joyda) ─────────────────────────────────
type MailsScope = { role: string | null | undefined; branchId: string | null | undefined };

/**
 * «Bugungi» (yangi, jo'natilmagan) pochtalar — `GET post/new`. Kalit `useMails().useGetNewMails` niki bilan bir:
 * universal skaner «Pochtani jo'natish» varag'i (`pages/scan`) va «Bugungi pochtalar» ro'yxati bir kesh yozuvini
 * ulashadi. ⚠️ Menejer uchun emas: menejerda shu kalit ostida `post?status=sent&branch_id` (hook o'zi almashtiradi);
 * jo'natish rejimi menejerda yo'q (`canDispatchPostToBranch`).
 */
export const newMailsQueryOptions = ({ role, branchId }: MailsScope) => ({
  queryKey: [MAILS_KEY, "new", role, branchId] as const,
  queryFn: () => api.get(API_ENDPOINTS.POSTS.NEW).then((res) => res.data),
});

/**
 * «Rad etilgan» pochtalar (kuryerdan boshqa rollar) — `GET post/rejected`. Kalit `useGetRefusedMails` niki bilan
 * bir: universal skaner «Rad etilgan pochta» varag'i va «Rad etilgan pochtalar» ro'yxati keshni ulashadi.
 */
export const refusedMailsQueryOptions = ({ role, branchId }: MailsScope) => ({
  queryKey: [MAILS_KEY, "refused", role, branchId] as const,
  queryFn: () => api.get(API_ENDPOINTS.POSTS.REJECTED).then((res) => res.data),
});

/**
 * Filialim Bosh ofisga jo'natgan bekor pochtalar — `GET post/rejected?direction=outgoing` (2026-12-19): ochiqlari va
 * oxirgi 14 kunda qabul qilinganlari (`status: canceled | canceled_received`). Ilgari menejer jo'natganini hech qayerda
 * ko'ra olmasdi. Kalit `refused` ostida — jo'natish va qabul kelganlar ro'yxati bilan birga yangilaydi.
 */
export const outgoingRefusedMailsQueryOptions = ({ role, branchId }: MailsScope) => ({
  queryKey: [MAILS_KEY, "refused", role, branchId, "outgoing"] as const,
  queryFn: () =>
    api.get(API_ENDPOINTS.POSTS.REJECTED, { params: { direction: "outgoing" } }).then((res) => res.data),
});

/**
 * Filiallar hali qabul qilmagan bekor pochtalar — `GET post/rejected?direction=branches` (2026-12-20), eng ko'p kutgani
 * tepada. Faqat admin/superadmin (boshqaga 403): ilgari filialda yotib qolgan pochta ularning hech qaysi ro'yxatida yo'q edi.
 */
export const branchWaitingRefusedMailsQueryOptions = ({ role, branchId }: MailsScope) => ({
  queryKey: [MAILS_KEY, "refused", role, branchId, "branches"] as const,
  queryFn: () =>
    api.get(API_ENDPOINTS.POSTS.REJECTED, { params: { direction: "branches" } }).then((res) => res.data),
});

// ─── Hooks ────────────────────────────────────────────────────────────────────
export const useMails = () => {
  const queryClient = useQueryClient();
  const role = useSelector((state: RootState) => state.role.role);
  const branchId = useSelector(getCurrentBranchId);
  const isManagerRole = role === "manager";

  const getManagerScopedPosts = (
    status?: ManagerPostStatus,
    params?: GetOldMailsParams,
  ) =>
    api
      .get(API_ENDPOINTS.POSTS.BASE, {
        params: {
          page: params?.page ?? 1,
          limit: params?.limit ?? 8,
          ...(status ? { status } : {}),
          ...(branchId ? { branch_id: branchId } : {}),
          ...(params?.region_id ? { region_id: params.region_id } : {}),
          ...(params?.courier_id ? { courier_id: params.courier_id } : {}),
          ...(params?.startDate ? { startDate: params.startDate } : {}),
          ...(params?.endDate ? { endDate: params.endDate } : {}),
          ...(params?.has_orders ? { has_orders: "true" } : {}),
        },
      })
      .then((res) => res.data);

  // Menejer «Bugungi»si — filialga kelayotgan BARCHA ochiq pochtalar (ro'yxat sahifalanmaydi, kartalar to'ri;
  // sukut `limit: 8` 9-pochtadan boshlab jimgina kesardi). 100 — backend sahifa chegarasi (`OLD_MAILS_PAGE_MAX`).
  // Parametrlar doim bir xil, shuning uchun kalit (`newMailsQueryOptions`) o'zgarmaydi.
  // `enabled` — chaqiruvchi rol shartini beradi (`post/new` faqat HQ xodimlariga: `canViewNewPosts`, anKpzwxk);
  // `silentError` — xato ro'yxat joyida chiziladi, global xabar takrorlanmaydi.
  const useGetNewMails = (options?: { enabled?: boolean } & SilentErrorOption) => {
    const query = newMailsQueryOptions({ role, branchId });
    return useQuery({
      queryKey: query.queryKey,
      queryFn: isManagerRole
        ? () => getManagerScopedPosts("sent", { page: 1, limit: MANAGER_TODAY_LIMIT })
        : query.queryFn,
      enabled: options?.enabled ?? true,
      ...silentErrorMeta(options),
    });
  };

  const useGetNewMailsCourier = (options?: { enabled?: boolean }) =>
    useQuery({
      queryKey: [MAILS_KEY, "new"],
      queryFn: () => api.get(API_ENDPOINTS.POSTS.ON_THE_ROAD).then((res) => res.data),
      enabled: options?.enabled ?? true,
    });

  const useGetRefusedMailsCourierByPostId = (id: string) =>
    useQuery({
      queryKey: [MAILS_KEY, "refused-detail", id],
      queryFn: () => api.get(API_ENDPOINTS.POSTS.REJECTED_ORDERS_BY_POST_ID(id)).then((res) => res.data),
      enabled: !!id,
      retry: false,
    });

  const useGetRefusedMails = (options?: { enabled?: boolean }) =>
    useQuery({ ...refusedMailsQueryOptions({ role, branchId }), enabled: options?.enabled ?? true });

  // Qabul boshqa qurilmada (Bosh ofisda) bo'ladi — bo'lim ochilganda va oynaga qaytilganda yangisi so'raladi.
  const useGetOutgoingRefusedMails = (options?: { enabled?: boolean }) =>
    useQuery({
      ...outgoingRefusedMailsQueryOptions({ role, branchId }),
      enabled: options?.enabled ?? true,
      refetchOnMount: "always",
      refetchOnWindowFocus: true,
    });

  const useGetBranchWaitingRefusedMails = (options?: { enabled?: boolean }) =>
    useQuery({
      ...branchWaitingRefusedMailsQueryOptions({ role, branchId }),
      enabled: options?.enabled ?? true,
      refetchOnMount: "always",
      refetchOnWindowFocus: true,
    });

  // Backend sahifalamaydi: doiradagi (filial yoki HQ) barcha so'rovlar
  // kuryer bo'yicha guruhlab qaytadi — page/limit yuborilmaydi.
  const useGetReturnMails = () =>
    useQuery<PaginatedPostsResponse>({
      queryKey: [MAILS_KEY, "return", role, branchId],
      queryFn: () =>
        api
          .get(API_ENDPOINTS.POSTS.RETURN_REQUESTS_LIST)
          .then((res) => toReturnRequestsMailResponse(res.data)),
    });

  // Tasdiqlash buyurtmalarni omborga qaytaradi va kuryer pochtasini yopishi
  // mumkin. Backend buyurtmalarni ketma-ket yozadi (atomik emas) — xato
  // bo'lsa ham bir qismi o'tgan bo'lishi mumkin, shuning uchun ro'yxatlar
  // har holda (onSettled) yangilanadi.
  const invalidateAfterReturnAction = () => {
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "return"] });
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "old"] });
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "new"] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  const approveReturnRequests = useMutation({
    mutationFn: (payload: ReturnRequestActionPayload) =>
      api
        .post(
          API_ENDPOINTS.POSTS.RETURN_REQUESTS_APPROVE,
          { order_ids: payload.order_ids },
          { timeout: LONG_REQUEST_TIMEOUT_MS },
        )
        .then((res) => res.data),
    onSettled: (_data, error) => refreshAfterAction(error, invalidateAfterReturnAction),
  });

  const rejectReturnRequests = useMutation({
    mutationFn: (payload: ReturnRequestActionPayload) =>
      api
        .post(
          API_ENDPOINTS.POSTS.RETURN_REQUESTS_REJECT,
          { order_ids: payload.order_ids },
          { timeout: LONG_REQUEST_TIMEOUT_MS },
        )
        .then((res) => res.data),
    onSettled: (_data, error) => refreshAfterAction(error, invalidateAfterReturnAction),
  });

  // `with_received` (2026-12-19) — filial oxirgi 14 kunda qabul qilganlari ham: pochta qabuldan keyin izohsiz yo'qolib
  // qolmasin. Qabul filialda bo'ladi — bo'lim ochilganda va oynaga qaytilganda yangisi so'raladi.
  const useGetRefusedMailsCourier = (options?: { enabled?: boolean }) =>
    useQuery({
      queryKey: [MAILS_KEY, "refused-courier"],
      queryFn: () =>
        api.get(API_ENDPOINTS.POSTS.COURIER_REJECTED, { params: { with_received: true } }).then((res) => res.data),
      enabled: options?.enabled ?? true,
      refetchOnMount: "always",
      refetchOnWindowFocus: true,
    });

  /**
   * Eski pochtalarning bitta sahifasi (hook emas — Excel barcha sahifalarni shu bilan yig'adi). Menejer — o'z
   * filiali (`branch_id`), kuryer — `post/courier/old-posts`, qolganlar — `GET /post`.
   */
  const fetchOldMails = (isCourier = false, params?: GetOldMailsParams): Promise<PaginatedPostsResponse> =>
    isManagerRole
      ? getManagerScopedPosts(params?.status as ManagerPostStatus | undefined, params)
      : api
          .get(isCourier ? API_ENDPOINTS.POSTS.COURIER_OLD : API_ENDPOINTS.POSTS.BASE, {
            params: {
              page: params?.page ?? 1,
              limit: params?.limit ?? 8,
              ...(params?.region_id ? { region_id: params.region_id } : {}),
              ...(params?.courier_id ? { courier_id: params.courier_id } : {}),
              ...(params?.status ? { status: params.status } : {}),
              ...(params?.startDate ? { startDate: params.startDate } : {}),
              ...(params?.endDate ? { endDate: params.endDate } : {}),
              ...(params?.has_orders ? { has_orders: "true" } : {}),
            },
          })
          .then((res) => res.data);

  const useGetOldMails = (
    isCourier = false,
    params?: GetOldMailsParams,
    options?: {
      enabled?: boolean;
      /** Sahifa yoki filtr almashganda oldingi javob ko'rinib turadi (`isPlaceholderData`). */
      keepPreviousData?: boolean;
      /** Xato umumiy bildirishnoma bermaydi (masalan filtr varaqasidagi yordamchi son). */
      silentError?: boolean;
    },
  ) =>
    useQuery<PaginatedPostsResponse>({
      queryKey: [
        MAILS_KEY,
        "old",
        role,
        branchId,
        isCourier ? "courier" : "default",
        params,
      ],
      queryFn: () => fetchOldMails(isCourier, params),
      enabled: options?.enabled ?? true,
      ...(options?.keepPreviousData ? { placeholderData: keepPreviousData } : {}),
      ...(options?.silentError ? { meta: { silentError: true } } : {}),
    });

  return {
    useGetNewMails,
    useGetRefusedMails,
    useGetOutgoingRefusedMails,
    useGetBranchWaitingRefusedMails,
    useGetReturnMails,
    approveReturnRequests,
    rejectReturnRequests,
    useGetOldMails,
    fetchOldMails,
    useGetNewMailsCourier,
    useGetRefusedMailsCourier,
    useGetRefusedMailsCourierByPostId
  };
};

/**
 * Pochta tafsiloti (`GET post/orders/:id`). `view` berilsa — so'rovda ham, kesh kalitida ham (oxirgi bo'lak);
 * berilmasa — parametrsiz (server sukuti). Amal rejimlari `current` so'raydi, eski pochta (tarix) — sukut.
 * `silentError` — yordamchi so'rov (masalan rad etilgan pochtaning jo'natuvchi ma'lumoti): xato global xabar bermaydi.
 */
export const useMailDetail = (postId: string, options?: { view?: MailDetailView } & SilentErrorOption) => {
  const view = options?.view;
  return useQuery<MailDetailResponse>({
    queryKey: view ? [MAILS_KEY, "detail", postId, view] : [MAILS_KEY, "detail", postId],
    // `signal` (skan auditi #44): bekor qilingan / o'rni bosilgan qayta so'rov tarmoqda ham to'xtaydi — og'ir
    // `GET post/orders/:id` (8 s RPC) serverga behuda yetib bormaydi.
    queryFn: ({ signal }) => {
      const url = API_ENDPOINTS.POSTS.ORDERS_BY_POST_ID(postId);
      return (view ? api.get(url, { params: { view }, signal }) : api.get(url, { signal })).then((res) => res.data);
    },
    enabled: !!postId,
    retry: false,
    ...silentErrorMeta(options),
  });
};

/** `POST /post/delete` javobi. */
export interface DeleteOrdersFromPostResult {
  post_id: string;
  deleted: string[];
  skipped: string[];
  /** Oxirgi buyurtma o'chdi — bo'sh pochta ham o'chirildi. */
  post_deleted: boolean;
  order_quantity?: number;
  post_total_price?: number;
}

/**
 * Buyurtmalarni SHU pochtadan o'chirish (yokjwjXG). Faqat superadmin va
 * jo'natilmagan (NEW) pochta; bitta tranzaksiya — yo hammasi, yo hech biri.
 * ⚠️ `POST /post/cancel` (bekor qilinganlarni qaytarish oqimi) EMAS.
 */
export const useDeleteOrdersFromPost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { post_id: string; order_ids: string[]; reason: string }) =>
      api.post(API_ENDPOINTS.POSTS.DELETE_ORDERS, body).then((res) => {
        const raw = (res.data?.data ?? res.data ?? {}) as Partial<DeleteOrdersFromPostResult>;
        return {
          post_id: String(raw.post_id ?? body.post_id),
          deleted: Array.isArray(raw.deleted) ? raw.deleted.map(String) : [],
          skipped: Array.isArray(raw.skipped) ? raw.skipped.map(String) : [],
          post_deleted: raw.post_deleted === true,
          order_quantity: raw.order_quantity,
          post_total_price: raw.post_total_price,
        } satisfies DeleteOrdersFromPostResult;
      }),
    onSuccess: () => {
      // Pochta ro'yxatlari, sonlar ("Markazgacha N ta · summa") va buyurtmalar.
      queryClient.invalidateQueries({ queryKey: [MAILS_KEY] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
};

export const useRefusedMailDetail = (postId: string) =>
  useQuery<RefusedMailDetailResponse>({
    queryKey: [MAILS_KEY, "refused-detail", postId],
    queryFn: () => api.get(API_ENDPOINTS.POSTS.REJECTED_ORDERS_BY_POST_ID(postId)).then((res) => res.data),
    enabled: !!postId,
    retry: false,
  });

// ─── Pochta → HQ kuryeri (ega qarori 2026-11-15) ──────────────────────────────
export interface DispatchPostToBranchPayload {
  destinationBranchId: string;
  orderIds: string[];
  /** ZQ5cb1KC: Bosh ofis jo'natishi — tanlov qanday qilingani va qoldiq sababi. */
  selection?: HqDispatchSelection | null;
}

/**
 * Ega 2026-12-11 («Ikkalasi ham», A): filialga jo'natish javobidagi manzil pochta — pochta cheki ma'lumoti
 * (`GET post/orders/:id` dagi `post` bilan bir xil manba, summasiz). `orders_count` — pochtadagi joriy buyurtmalar
 * (bugun shu filialga jo'natilganlar bitta pochtaga yig'iladi — chek pochtaniki).
 */
export interface DispatchedPostReceipt extends MailDetailPost {
  orders_count?: number | null;
}

/** `POST branches/posts/:id/dispatch` javobi (kerakli qismi). Eski backendda `destination_posts` yo'q. */
export interface DispatchPostToBranchResponse {
  data?: {
    moved_order_ids?: string[];
    moved_orders_count?: number;
    destination_post_ids?: string[];
    destination_posts?: DispatchedPostReceipt[];
    /** Shu filialga avval yo'lga chiqqanlari (qayta bosish) — xato emas. */
    already_sent_order_ids?: string[];
    /** Jo'natilmay qolganlar — pochtada turibdi (`shared/lib/orderIssues`). */
    failed?: unknown;
    /** ZQ5cb1KC: Bosh ofisda (pochtada) sabab bilan qoldirilganlar. Eski backendda yo'q. */
    left_behind_order_ids?: string[];
    left_behind_reason?: PostLeftBehindReason | null;
  } | null;
}

/**
 * Kuryer pochta viloyatiga NIMA uchun xizmat qiladi (`GET branches/posts/:id/courier-destinations`):
 *  - `hq_region` — pochta viloyati HQ viloyatining o'zi (har HQ kuryeri);
 *  - `home` — kuryerning o'z viloyati (`admins.region_id`);
 *  - `listed` — «Xizmat viloyatlari»da belgilangan (`courier_regions`);
 *  - `all_regions` — «Barcha viloyatlar» (`serves_all_regions`).
 */
export type CourierRegionMatch = "hq_region" | "home" | "listed" | "all_regions";

/** Pochta viloyatiga xizmat qiladigan faol HQ kuryeri. `carrier_*` — bog'lanmagan yoki aniqlanmagan bo'lsa `null`. */
export interface CourierDestination {
  courier_user_id: string;
  name: string;
  phone: string;
  region_match: CourierRegionMatch;
  carrier_name: string | null;
  carrier_active: boolean | null;
}

export interface PostCourierDestinations {
  post_id: string;
  region_id: string;
  is_hq_region: boolean;
  /** Faqat faol kuryerlar, nom bo'yicha o'sish tartibida (backend). */
  couriers: CourierDestination[];
  /** Tashqi yetkazuvchi ma'lumoti olinmadi (integratsiya javob bermadi) — `carrier_*` hammasida `null`. */
  carrier_lookup_failed: boolean;
}

export interface DispatchPostToCourierPayload {
  courierId: string;
  orderIds: string[];
  /** ZQ5cb1KC: Bosh ofis jo'natishi — tanlov qanday qilingani va qoldiq sababi. */
  selection?: HqDispatchSelection | null;
}

/** `POST branches/posts/:id/dispatch-to-courier` javobi (`data`). */
export interface DispatchPostToCourierResult {
  post_id: string;
  courier_id: string;
  courier_post_id: string;
  courier_post_created: boolean;
  moved_order_ids: string[];
  moved_orders_count: number;
  skipped_order_ids: string[];
  /** Berilmay qolganlar — pochtada turibdi (`shared/lib/orderIssues`). */
  failed?: unknown;
  post_deleted: boolean;
  /** ZQ5cb1KC: Bosh ofisda (pochtada) sabab bilan qoldirilganlar. Eski backendda yo'q. */
  left_behind_order_ids?: string[];
  left_behind_reason?: PostLeftBehindReason | null;
}

const REGION_MATCHES: readonly CourierRegionMatch[] = ["hq_region", "home", "listed", "all_regions"];

const asText = (value: unknown) =>
  typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";

const toCourierDestination = (raw: unknown): CourierDestination | null => {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = asText(row.courier_user_id);
  if (!id) return null;
  const match = asText(row.region_match) as CourierRegionMatch;
  const carrierName = asText(row.carrier_name);
  return {
    courier_user_id: id,
    name: asText(row.name),
    phone: asText(row.phone),
    region_match: REGION_MATCHES.includes(match) ? match : "home",
    carrier_name: carrierName || null,
    carrier_active: typeof row.carrier_active === "boolean" ? row.carrier_active : null,
  };
};

/**
 * Pochta viloyatiga xizmat qiladigan faol HQ kuryerlari — faqat «Pochtani jo'natish» bosilganda so'raladi
 * (sahifa ochilganda emas). Javob `{ statusCode, data: {…} }`; kutilmagan shakl (eski backend) — bo'sh ro'yxat.
 */
export const getPostCourierDestinations = async (postId: string): Promise<PostCourierDestinations> => {
  const response = await api.get(API_ENDPOINTS.BRANCHES.POST_COURIER_DESTINATIONS(postId));
  const body = (response.data ?? {}) as { data?: unknown };
  const data = (body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : {}) as Record<
    string,
    unknown
  >;
  const couriers = (Array.isArray(data.couriers) ? data.couriers : [])
    .map(toCourierDestination)
    .filter((item): item is CourierDestination => item !== null);
  return {
    post_id: asText(data.post_id) || String(postId),
    region_id: asText(data.region_id),
    is_hq_region: data.is_hq_region === true,
    couriers,
    carrier_lookup_failed: data.carrier_lookup_failed === true,
  };
};

/** Pochta holati o'zgargan (boshqa operator jo'natgan / tanlov eskirgan) — tafsilot qayta so'raladi. */
/**
 * Tanlov eskirgan — pochta tafsiloti qayta o'qiladi. ZQ5cb1KC: tanlov / qoldiq rad etilsa ham (masalan sahifa
 * ochilgandan keyin pochtaga yangi buyurtma tushgan — 409 `post_orders_changed`).
 */
const STALE_POST_REASONS = new Set(["order_not_in_post", "post_not_sendable", ...HQ_DISPATCH_SELECTION_REJECTIONS]);

/**
 * Pochta buyurtmalarini HQ kuryeriga berish: `POST branches/posts/:id/dispatch-to-courier { courier_id, order_ids }`.
 * Buyurtmalar kuryerning bugungi pochtasiga o'tadi, filialga bormaydi — qaytarib bo'lmaydi (oynada tasdiq bosqichi).
 * Muvaffaqiyatda filialga jo'natish bilan bir xil kalitlar eskiradi; 409 `order_not_in_post` / 400
 * `post_not_sendable` da — pochta tafsiloti (tanlov eskirgan). Brauzer gateway'dan (120 s) uzoqroq kutadi
 * (`BATCH_REQUEST_TIMEOUT_MS`): katta pochta 20 s dan oshsa ham natija yo'lda qolmasin.
 */
export const useDispatchPostToCourier = () => {
  const queryClient = useQueryClient();

  const invalidateDispatched = (postId: string) => {
    queryClient.invalidateQueries({
      queryKey: [MAILS_KEY, "detail", postId],
    });
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "new"] });
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "old"] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  return useMutation({
    mutationFn: ({ postId, payload }: { postId: string; payload: DispatchPostToCourierPayload }) =>
      api
        .post(
          API_ENDPOINTS.BRANCHES.POST_DISPATCH_TO_COURIER(postId),
          {
            courier_id: payload.courierId,
            order_ids: payload.orderIds,
            ...toHqDispatchSelectionBody(payload.selection),
          },
          { timeout: BATCH_REQUEST_TIMEOUT_MS },
        )
        .then((res) => res.data as { statusCode?: number; message?: string; data?: DispatchPostToCourierResult }),
    onSuccess: (_data, { postId }) => invalidateDispatched(postId),
    onError: (error, { postId }) => {
      // Javob kelmadi yoki gateway kutishni to'xtatdi (504) — buyurtmalar kuryerga o'tgan bo'lishi mumkin.
      if (isOutcomeUnknown(error)) {
        refreshAfterAction(error, () => invalidateDispatched(postId));
        return;
      }
      const reason = getBackendReason(error);
      if (reason && STALE_POST_REASONS.has(reason)) {
        queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "detail", postId] });
      }
    },
  });
};

/**
 * Pochtani filialga jo'natish: `POST branches/posts/:id/dispatch { destination_branch_id, order_ids }`.
 * Gateway branch-service'ni `BATCH_RPC_TIMEOUT_MS` (120 s) gacha kutadi (har buyurtma ketma-ket yoziladi), so'ng
 * «Pochta cheki» uchun manzil pochtalarni yuklaydi (BE #912) — brauzer ham `BATCH_REQUEST_TIMEOUT_MS` kutadi. Ombor
 * auditi reg-18 (2026-12-12): sukutdagi 20 s da katta pochta «Pochtani jo'natishda xatolik» berardi, holbuki
 * buyurtmalar filialga ketgan bo'lardi; qayta bosish 404 / 409 olardi.
 *
 * Javobsiz xato (vaqt tugadi / tarmoq / gateway 504) — natija noma'lum: jo'natish bajarilgan bo'lishi mumkin, shuning uchun
 * muvaffaqiyatdagi kalitlar ham eskiradi (pochta va buyurtmalar serverdagi holatni ko'rsatadi). 404 (pochta
 * yo'q) yoki eskirgan tanlov (409 `order_not_in_post` / 400 `post_not_sendable`) — pochta tafsiloti qayta o'qiladi.
 */
export const useDispatchPostToBranch = () => {
  const queryClient = useQueryClient();

  const invalidateDispatched = (postId: string) => {
    queryClient.invalidateQueries({
      queryKey: [MAILS_KEY, "detail", postId],
    });
    // Jo'natilgan pochta «Bugungi»dan chiqib «Eski»ga o'tadi, buyurtmalar «yo'lda» bo'ladi — jo'natgach sahifa
    // «Bugungi»ga qaytadi, eski kesh (30 s) ko'rinmasin.
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "new"] });
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "old"] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  return useMutation({
    mutationFn: ({
      postId,
      payload,
    }: {
      postId: string;
      payload: DispatchPostToBranchPayload;
    }) =>
      api
        .post<DispatchPostToBranchResponse>(
          API_ENDPOINTS.BRANCHES.POST_DISPATCH(postId),
          {
            destination_branch_id: payload.destinationBranchId,
            order_ids: payload.orderIds,
            ...toHqDispatchSelectionBody(payload.selection),
          },
          { timeout: BATCH_REQUEST_TIMEOUT_MS },
        )
        .then((res) => res.data),
    onSuccess: (_data, { postId }) => invalidateDispatched(postId),
    onError: (error, { postId }) => {
      if (isOutcomeUnknown(error)) {
        refreshAfterAction(error, () => invalidateDispatched(postId));
        return;
      }
      const reason = getBackendReason(error);
      if (getErrorStatus(error) === 404 || (reason && STALE_POST_REASONS.has(reason))) {
        queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "detail", postId] });
      }
    },
  });
};

/**
 * Jo'natilgan, hali qabul qilinmagan pochtani boshqa filialga o'tkazish (eski pochta → «Filialga o'tkazish»):
 * `POST branches/posts/:id/reassign {destination_branch_id}`. Pochta id'si o'zgarmaydi; pochta va buyurtmalar
 * ro'yxatlari (eski/yangi pochtalar, buyurtmalar) eskiradi.
 */
export const useReassignPostToBranch = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ postId, destinationBranchId }: { postId: string; destinationBranchId: string }) =>
      api
        .post(
          API_ENDPOINTS.BRANCHES.POST_REASSIGN(postId),
          { destination_branch_id: destinationBranchId },
          { timeout: BATCH_REQUEST_TIMEOUT_MS },
        )
        .then((res) => res.data),
    // Xatoda ham: pochta shu orada qabul qilingan yoki amal serverda tugagan bo'lishi mumkin.
    onSettled: (_data, error) =>
      refreshAfterAction(error, () => {
        queryClient.invalidateQueries({ queryKey: [MAILS_KEY] });
        queryClient.invalidateQueries({ queryKey: ["orders"] });
      }),
  });
};

// ─── Receive Post Payload ─────────────────────────────────────────────────────
export interface ReceivePostPayload {
  order_ids: string[];
  /**
   * Skaner bilan qabul (2026-11-07): faqat `order_ids` qabul qilinadi, pochtadagi qolgan yo'ldagi buyurtmalarga tegilmaydi
   * (qaytarish so'rovi belgilanmaydi). Berilmasa — eski «tanlanganlarni qabul qil, qolganini qaytarishga» qoidasi.
   */
  scan?: boolean;
  /**
   * «Kelmagan»lar ANIQ ro'yxati (2026-12-19): berilsa (bo'sh massiv ham) faqat shular «kelmagan» belgilanadi, qolgan
   * belgilanmaganlarga tegilmaydi va pochta ochiq qoladi. Berilmasa — eski qoida (hammasi «kelmagan»).
   */
  not_arrived_order_ids?: string[];
}

/**
 * Bekor pochta qabuli / qaytarishi tanasi. `return_order_ids` — qabul qilinmaganlar: jo'natuvchining (kuryer yoki filial)
 * oddiy bekorlariga qaytadi, qolgan belgilanmaganlar pochtada kutadi. Filialda ham, Bosh ofisda ham (ega 2026-12-20).
 */
export interface CanceledPostPayload {
  order_ids: string[];
  return_order_ids?: string[];
}

/**
 * `PATCH post/receive/:id` javobi. `scan: true` bo'lsa backend qo'shimcha maydonlarni ham qaytaradi
 * (eski backendda yo'q bo'lishi mumkin — hammasi ixtiyoriy).
 */
export interface ReceivePostResponse {
  data?: unknown;
  message?: string;
  not_received_order_ids?: Array<string | number>;
  /** Shu so'rovda yo'ldan «kutilmoqda»ga o'tganlar. */
  received_order_ids?: Array<string | number>;
  /** So'rovdan oldin allaqachon qabul qilingan (yozuv yo'q, xato emas). */
  already_received_order_ids?: Array<string | number>;
  /** Pochtada hamon yo'lda turganlar soni (qaytarish so'ralganlar ham); qayta tekshiruv yiqilsa `null`. */
  remaining_count?: number | null;
  /** Pochtaning yangi holati (`sent` | `received` …). */
  post_status?: string;
  /** Qayta bosilgan: hammasi avval qabul qilingan (xato emas). */
  already_received?: boolean;
}

/**
 * Butun pochtani qabul qilish / qaytarish so'rovi: uzun kutish (gateway 60 s) va javob kelmasa global «Server javob
 * bermadi»siz — sahifaning o'zi «Javob kechikdi — natija tekshirilmoqda» deydi (`pages/mails/detail`).
 */
const receiveRequest = () => ({ timeout: LONG_REQUEST_TIMEOUT_MS, silentNetworkError: true });

/**
 * Skan-qabul navbatlari (kalit — `scope`): so'rovlar ketma-ket, sahifa yashirin bo'lsa ham va sahifadan chiqilsa ham
 * yuboriladi. TanStack `scope` ishlatilmaydi — u navbatdagi mutatsiyani fokus/tarmoq qaytguncha to'xtatib qo'yadi
 * (telefon qulflansa skanlar jo'natilmay qolardi, kuryer esa «qabul qilindi» ni eshitib bo'lgan).
 */
const receiveChains = new Map<string, Promise<unknown>>();

const enqueueReceive = <T,>(key: string, run: () => Promise<T>): Promise<T> => {
  const previous = receiveChains.get(key) ?? Promise.resolve();
  const next = previous.then(run, run);
  const tail = next.then(
    () => undefined,
    () => undefined,
  );
  receiveChains.set(key, tail);
  void tail.then(() => {
    if (receiveChains.get(key) === tail) receiveChains.delete(key);
  });
  return next;
};

/**
 * Skan-qabul navbatidan keyingi yangilash (skan auditi 2026-11-23, #44). Ilgari HAR skan (`PATCH post/receive/:id`)
 * muvaffaqiyatida pochta tafsiloti, «Bugungi» / «Eski» va buyurtmalar ro'yxatlari darhol qayta so'ralardi: tez USB
 * skanda (~1/s) og'ir `GET post/orders/:id` har skanda ketardi (8 s RPC, umumiy 60/daq cheklovi → 429, sahifa
 * «Yuklab bo'lmadi»). Endi skanda faqat «eskirgan» belgisi (tarmoqsiz: boshqa sahifa ochilsa yangisini so'raydi);
 * ochiq ekranlar navbat bo'shagach va skanlar `SCAN_RECEIVE_REFRESH_DELAY_MS` to'xtagach BIR marta yangilanadi.
 * Ochiq sahifa qabul qilinganlarni o'zi yashiradi (optimistik), shuning uchun har skanda yangi ro'yxat kerak emas.
 */
const SCAN_RECEIVE_REFRESH_DELAY_MS = 2000;
const scanReceiveRefresh = new Map<string, { postIds: Set<string>; timer?: ReturnType<typeof setTimeout> }>();

const markScanReceived = (scope: string, postId: string) => {
  const entry = scanReceiveRefresh.get(scope) ?? { postIds: new Set<string>() };
  entry.postIds.add(postId);
  scanReceiveRefresh.set(scope, entry);
};

const scheduleScanReceiveRefresh = (scope: string, refresh: (postIds: string[]) => void) => {
  const entry = scanReceiveRefresh.get(scope);
  if (!entry || entry.postIds.size === 0) return;
  if (entry.timer !== undefined) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    entry.timer = undefined;
    // Navbatda hali so'rov bor — uning o'zi tugaganda qayta rejalashtiradi.
    if (receiveChains.has(scope)) return;
    scanReceiveRefresh.delete(scope);
    refresh([...entry.postIds]);
  }, SCAN_RECEIVE_REFRESH_DELAY_MS);
};

// ─── PATCH: Courier tomonidan pochtani qabul qilish ──────────────────────────
export const useReceivePost = (options?: {
  /**
   * Berilsa so'rovlar shu kalit bo'yicha ketma-ket (bitta navbat; sahifa yashirin bo'lsa yoki sahifadan chiqilsa ham
   * yuboriladi) va `mutationKey: ["post-receive", scope]` (useIsMutating / useMutationState uchun — navbatdagilar ham
   * darhol `pending`). Skan-qabulda: `post-receive:<postId>`; menejer /scan «Pochtadan qabul»: `branch-scan-receive`.
   */
  scope?: string;
}) => {
  const queryClient = useQueryClient();
  const scope = options?.scope;

  const refreshReceived = (postId: string, refetchType: "none" | "active") => {
    queryClient.invalidateQueries({
      queryKey: [MAILS_KEY, "detail", postId],
      refetchType,
    });
    // Qabul qilingan pochta «Bugungi»dan chiqib «Eski»ga o'tadi — orqaga qaytganda eski kesh (30 s) ko'rinmasin:
    // kuryer / menejer «Bugungi»si (`post/on-the-road`, `post?status=sent`), menejer zaxirasi (yo'ldagi buyurtmalar)
    // va eski pochtalar.
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "new"], refetchType });
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "today-fallback-orders"], refetchType });
    queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "old"], refetchType });
    // Qabul qilingan buyurtmalar «kutilmoqda»ga o'tadi — buyurtmalar ro'yxati va sonlari.
    queryClient.invalidateQueries({ queryKey: ["orders"], refetchType });
  };

  return useMutation({
    ...(scope ? { mutationKey: ["post-receive", scope] } : {}),
    mutationFn: ({
      postId,
      payload,
    }: {
      postId: string;
      payload: ReceivePostPayload;
    }): Promise<ReceivePostResponse> => {
      // Skan — bitta buyurtma, sukut vaqt; tanlab qabul — butun pochta (gateway 60 s kutadi).
      const send = () =>
        api
          .patch(API_ENDPOINTS.POSTS.RECEIVE(postId), payload, ...(scope ? [] : [receiveRequest()]))
          .then((res) => res.data as ReceivePostResponse);
      return scope ? enqueueReceive(scope, send) : send();
    },
    onSuccess: (_data, { postId }) => {
      // Skan navbati: faqat «eskirgan» belgisi, yangilash — navbat bo'shagach bir marta (`onSettled`).
      refreshReceived(postId, scope ? "none" : "active");
      if (scope) markScanReceived(scope, postId);
    },
    onSettled: (_data, error, { postId }) => {
      if (!scope) {
        // Xatoda ham yangilanadi: javob kechiksa qabul serverda tugagan bo'ladi, sahifa esa eski holatda qolardi.
        if (error) refreshAfterAction(error, () => refreshReceived(postId, "active"));
        return;
      }
      // Xato bilan tugagan oxirgi skan ham navbatni yopadi — oldingi muvaffaqiyatlar uchun yangilash shu yerda.
      scheduleScanReceiveRefresh(scope, (postIds) => {
        postIds.forEach((id) => {
          void queryClient.refetchQueries({ queryKey: [MAILS_KEY, "detail", id], type: "active" });
        });
        void queryClient.refetchQueries({ queryKey: [MAILS_KEY, "new"], type: "active" });
        void queryClient.refetchQueries({ queryKey: [MAILS_KEY, "today-fallback-orders"], type: "active" });
        void queryClient.refetchQueries({ queryKey: [MAILS_KEY, "old"], type: "active" });
        void queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
      });
    },
  });
};

/**
 * Kuryer / filial menejeri: «Bu buyurtma kelmagan» — qaytarish so'rovi natijasi (`POST post/:postId/orders/:orderId/return-request`
 * javobining `data` qismi, bir shaklga keltirilgan).
 *
 *  - `alreadyRequested` — so'rov avval yuborilgan edi (boshqa oyna / qurilmadan), qayta yozilmadi;
 *  - `remainingReceivable` — pochtada hali qabul qilinadigan (yo'ldagi, so'rovsiz) buyurtmalar soni;
 *    `null` — backend bermadi (sahifa o'z ro'yxatidan sanaydi).
 */
export interface RequestOrderReturnResult {
  orderId: string;
  postId: string;
  returnRequested: boolean;
  alreadyRequested: boolean;
  remainingReceivable: number | null;
}

/** Javob (`{ statusCode, message, data }` yoki to'g'ridan-to'g'ri `data`) → `RequestOrderReturnResult`. */
export const toRequestOrderReturnResult = (
  payload: unknown,
  fallback: { postId: string; orderId: string },
): RequestOrderReturnResult => {
  const body = asRecord(payload);
  const data = asRecord(body?.data) ?? body ?? {};
  const remaining = Number(data.remaining_receivable);
  return {
    orderId: toText(data.order_id) || fallback.orderId,
    postId: toText(data.post_id) || fallback.postId,
    returnRequested: data.return_requested !== false,
    alreadyRequested: data.already_requested === true,
    remainingReceivable:
      data.remaining_receivable != null && Number.isFinite(remaining) ? Math.max(0, remaining) : null,
  };
};

/**
 * Kuryer o'z jo'natilgan (`sent`) pochtasidagi yoki filial menejeri o'z filialiga jo'natilgan o'tkazma pochtasidagi
 * (kuryersiz; ega qarori 2026-11-04) yo'ldagi buyurtmani «kelmagan» deb bildiradi —
 * `POST post/:postId/orders/:orderId/return-request` (tanasiz, ikkalasiga bitta endpoint). Buyurtma «yo'lda» qoladi
 * (`return_requested: true`), so'rov xodimning «Qaytarish» bo'limiga tushadi; pochta bu amal bilan yopilmaydi.
 * Rad javoblari (matn backenddan): 403 — boshqa filial menejeri yoki boshqa rol; 404 — pochta kuryerniki emas;
 * 400 — pochta jo'natilmagan, buyurtma qabul qilingan yoki yo'lda emas; 409 — buyurtma shu orada boshqa pochtaga
 * o'tgan yoki o'zgargan.
 */
export const useRequestOrderReturn = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ postId, orderId }: { postId: string; orderId: string }) =>
      api
        .post(API_ENDPOINTS.POSTS.ORDER_RETURN_REQUEST(postId, orderId))
        .then((res) => toRequestOrderReturnResult(res.data, { postId, orderId })),
    // Xatoda ham (409 — shu orada qabul qilingan / boshqa pochtaga o'tgan) qatorlar yangilansin.
    onSettled: (_data, _error, { postId }) => {
      queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "detail", postId] });
      // Kuryer / menejerning «Bugungi» pochtalari (`post/on-the-road`, `post?status=sent`) va «Qaytarish» ro'yxati.
      queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "new"] });
      queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "return"] });
      // Buyurtma ro'yxati va tafsilotidagi «Qaytarish so'ralgan» belgisi.
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
};

/** Rad etilgan (bekor qilingan) pochta holati: `canceled` — ochiq, `canceled_received` — yopilgan. */
export type CanceledPostStatus = "canceled" | "canceled_received";

/**
 * Rad etilgan pochtadagi amal natijasi — `POST post/cancel/receive/:id` (qabul) va `POST post/cancel/return/:id`
 * (HQ: filialga qaytarish) javobining `data` qismi, bir shaklga keltirilgan.
 *
 *  - `orderIds` — shu amal bajarilgan buyurtmalar (qabul qilingan / qaytarilgan);
 *  - `remainingOrderIds` — pochtada hali turganlari (`null` — eski backend bermadi);
 *  - `postClosed` — pochtada buyurtma qolmadi, pochta yopildi (`null` — eski backend: `post_closed` ham,
 *    `post_status` ham yo'q; bunda sahifa avvalgi matn bilan qoladi);
 *  - `requeuedPostIds` — qaytarish pochtalari (HQ qabulida endi doim bo'sh — hech narsa o'zi qaytmaydi);
 *  - `branchId` — qabul joyi (qabul), `returnBranchId` — buyurtmalar qaytgan filial (qaytarish);
 *  - `alreadyReceivedOrderIds` — avval qabul qilinganlar (qayta bosish), `returnedOrderIds` — qabul qilinmay
 *    jo'natuvchiga qaytganlar (`returnedTo` — kimga; eski backend — `null`), `failed` — bajarilmay qolganlar sababi
 *    bilan (2026-12-19; eski backend — bo'sh);
 *  - `hasDetails` — javobda shu uch maydondan bittasi bor: sonlarga to'liq ishonsa bo'ladi. `false` — eski backend,
 *    tanlangani bo'yicha hisoblanadi.
 */
export interface CanceledPostActionResult {
  orderIds: string[];
  remainingOrderIds: string[] | null;
  requeuedPostIds: string[];
  groupedPostIds: string[];
  postStatus: CanceledPostStatus | null;
  postClosed: boolean | null;
  branchId: string | null;
  returnBranchId: string | null;
  alreadyReceivedOrderIds: string[];
  returnedOrderIds: string[];
  returnedTo?: "courier" | "branch" | null;
  failed: OrderIssue[];
  hasDetails: boolean;
}

const toIdList = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.map((item) => toText(item)).filter(Boolean))] : [];

/** Javob (`{ statusCode, message, data }` yoki to'g'ridan-to'g'ri `data`) → `CanceledPostActionResult`. */
export const toCanceledPostActionResult = (payload: unknown): CanceledPostActionResult => {
  const body = asRecord(payload);
  const data = asRecord(body?.data) ?? body ?? {};
  const rawStatus = toText(data.post_status).toLowerCase();
  const returnedTo = toText(data.returned_to).toLowerCase();
  const postStatus: CanceledPostStatus | null =
    rawStatus === "canceled" || rawStatus === "canceled_received" ? rawStatus : null;
  return {
    orderIds: toIdList(data.order_ids),
    remainingOrderIds: Array.isArray(data.remaining_order_ids) ? toIdList(data.remaining_order_ids) : null,
    requeuedPostIds: toIdList(data.requeued_post_ids),
    groupedPostIds: toIdList(data.grouped_post_ids),
    postStatus,
    postClosed:
      typeof data.post_closed === "boolean"
        ? data.post_closed
        : postStatus === "canceled_received"
          ? true
          : postStatus === "canceled"
            ? false
            : null,
    branchId: toText(data.branch_id) || null,
    returnBranchId: toText(data.return_branch_id) || null,
    alreadyReceivedOrderIds: toIdList(data.already_received_order_ids),
    returnedOrderIds: toIdList(data.returned_order_ids),
    returnedTo: returnedTo === "courier" || returnedTo === "branch" ? returnedTo : null,
    failed: readOrderIssues(data.failed),
    hasDetails: [data.already_received_order_ids, data.returned_order_ids, data.failed].some(Array.isArray),
  };
};

/**
 * Rad etilgan pochtadagi amaldan keyin eskiradigan so'rovlar: pochta qatorlari (rad etilgan va oddiy tafsilot —
 * yordamchi `current` so'rovi ham), «Rad etilgan» / «Eski pochtalar» ro'yxatlari va buyurtmalar.
 */
const invalidateAfterCanceledPostAction = (queryClient: ReturnType<typeof useQueryClient>, postId: string) => {
  queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "refused-detail", postId] });
  queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "detail", postId] });
  queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "refused"] });
  queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "refused-courier"] });
  queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "old"] });
  queryClient.invalidateQueries({ queryKey: ["orders"] });
  queryClient.invalidateQueries({ queryKey: ["orders", "markets", "cancelled"] });
};

/**
 * Rad etilgan pochtani (tanlangan buyurtmalarni) qabul qilish — `POST post/cancel/receive/:id { order_ids }`.
 * `return_order_ids` dagilar jo'natuvchining bekorlariga qaytadi (`returnedOrderIds`), na unda, na `order_ids` da bo'lgani
 * shu pochtada kutadi (`remainingOrderIds`).
 */
export const useReceiveCanceledPost = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      postId,
      payload,
    }: {
      postId: string;
      payload: CanceledPostPayload;
    }) =>
      api
        .post(API_ENDPOINTS.POSTS.CANCEL_RECEIVE(postId), payload, receiveRequest())
        .then((res) => toCanceledPostActionResult(res.data)),
    // Xatoda ham (409 — boshqa xodim shu orada qabul qilgan / qaytargan) qatorlar yangilansin.
    onSettled: (_data, error, { postId }) =>
      refreshAfterAction(error, () => invalidateAfterCanceledPostAction(queryClient, postId)),
  });
};

/** «Universal qabul» so'rovi: skanerlangan QR token yoki qo'lda kiritilgan buyurtma id'si. */
export type HqQuickReceivePayload = { qr_token: string } | { order_id: string };

/** Javobdagi yengil buyurtma (`order.find_by_qr_light`): skaner qatori uchun. */
export type HqQuickReceiveOrder = {
  id: string;
  orderNumber: string | null;
  customerName: string | null;
  marketName: string | null;
  place: string | null;
};

export type HqQuickReceiveResult = {
  orderId: string;
  result: "received" | "already_received";
  /** Ega 2026-12-21: `courier` — kuryer qo'lidagi bekor to'g'ridan-to'g'ri olindi. */
  source: "branch" | "courier" | "post" | null;
  fromBranchName: string | null;
  /** Faqat `source: "courier"` — kuryer ismi (backend topa olmasa — null). */
  fromCourierName: string | null;
  postId: string | null;
  postClosed: boolean | null;
  order: HqQuickReceiveOrder | null;
};

const recordOf = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const textOf = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : typeof value === "number" ? String(value) : null;
const nameOf = (value: unknown) => textOf(recordOf(value)?.name);

/** `POST post/cancel/hq-receive` javobi (`{ data: { result, source, from_branch, order … } }`) → UI shakli. */
export const toHqQuickReceiveResult = (payload: unknown): HqQuickReceiveResult => {
  const data = recordOf(recordOf(payload)?.data) ?? {};
  const order = recordOf(data.order);
  const source = data.source === "branch" || data.source === "courier" || data.source === "post" ? data.source : null;
  return {
    orderId: textOf(data.order_id) ?? textOf(order?.id) ?? "",
    result: data.result === "already_received" ? "already_received" : "received",
    source,
    fromBranchName: nameOf(data.from_branch),
    fromCourierName: source === "courier" ? nameOf(data.from_courier) : null,
    postId: textOf(data.post_id),
    postClosed: typeof data.post_closed === "boolean" ? data.post_closed : null,
    order: order
      ? {
          id: textOf(order.id) ?? "",
          orderNumber: textOf(order.order_number),
          customerName: nameOf(order.customer),
          marketName: nameOf(order.market),
          place: nameOf(order.district) ?? nameOf(order.region),
        }
      : null,
  };
};

/**
 * «Rad etilgan → Universal qabul» (CY4FfGex): bekor qilingan, filialda turgan buyurtma HQ ga qabul qilinadi
 * (viloyat va qaytish pochtasidan qat'i nazar) — `POST post/cancel/hq-receive`. Ikkinchi skan — `already_received`
 * (xato emas). Rad javoblari (`data.reason`) sahifada o'qiladi. Natijadan keyin rad etilgan pochtalar, eski
 * pochtalar va bekor buyurtmalar ro'yxatlari eskirgan deb belgilanadi (xatoda ham: shu orada o'zgargan bo'lishi
 * mumkin).
 */
export const useHqQuickReceiveCancelled = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: HqQuickReceivePayload) =>
      api.post(API_ENDPOINTS.POSTS.CANCEL_HQ_RECEIVE, payload).then((res) => toHqQuickReceiveResult(res.data)),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "refused"] });
      queryClient.invalidateQueries({ queryKey: [MAILS_KEY, "old"] });
      queryClient.invalidateQueries({ queryKey: ["orders", "markets", "cancelled"] });
      queryClient.invalidateQueries({ queryKey: ["orders"], refetchType: "none" });
    },
  });
};

/**
 * HQ: rad etilgan pochtadagi TANLANGAN buyurtmalarni jo'natgan filialga qaytarish —
 * `POST post/cancel/return/:id { order_ids }` (bo'sh ro'yxat yuborilmaydi). Filial ularni «Rad etilgan
 * pochtalar»dan qabul qiladi. Rad javoblari: 400 (pochtani HQ kuryeri olib kelgan, jo'natuvchi filial noma'lum,
 * buyurtma bu pochtada yo'q, pochta yopilgan) va 409 (buyurtma shu orada qabul qilingan / qaytarilgan) — matn
 * backenddan.
 */
export const useReturnCanceledOrders = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ postId, payload }: { postId: string; payload: CanceledPostPayload }) =>
      api
        .post(API_ENDPOINTS.POSTS.CANCEL_RETURN(postId), payload, receiveRequest())
        .then((res) => toCanceledPostActionResult(res.data)),
    // Xatoda ham (409 — boshqa xodim shu orada qabul qilgan / qaytargan) qatorlar yangilansin.
    onSettled: (_data, error, { postId }) =>
      refreshAfterAction(error, () => invalidateAfterCanceledPostAction(queryClient, postId)),
  });
};
