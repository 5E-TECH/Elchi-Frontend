import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";
import type {
  Batch,
  BatchBranch,
  BatchDetail,
  BatchDirection,
  BatchHistoryItem,
  BatchListParams,
  BatchListResponse,
  BatchListMeta,
  BatchOrder,
  BatchStatus,
} from "../model/types";

export const BATCH_KEY = "batches";
/** HQ «Filial paketlari» (`queryKeys.branches.withSentBatches`): filial kartasi va «Qabul va yaratish» tab soni. */
const WITH_SENT_BATCHES_KEY = ["branches", "with-sent-batches"] as const;

export type ApiBatchStatus = "PENDING" | "SENT" | "RECEIVED" | "CANCELLED";
type ApiBatchDirection = "FORWARD" | "RETURN";

const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toText = (value: unknown, fallback = "—") => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return fallback;
};

/** Bo'sh bo'lmagan matn yoki `undefined` (ixtiyoriy maydonlar uchun — «—» o'rniga maydon yo'q). */
const optionalText = (value: unknown): string | undefined => {
  const text = toText(value, "");
  return text || undefined;
};

const normalizeStatus = (value: unknown): BatchStatus => {
  const normalized = String(value ?? "").trim().toLowerCase();

  if (["new", "created", "yangi", "pending"].includes(normalized)) return "new";
  if (["on_the_way", "on-way", "in_transit", "yo'lda", "yolda", "sent"].includes(normalized)) {
    return "on_the_way";
  }
  if (["received", "accepted", "qabul_qilindi", "received_at_branch"].includes(normalized)) {
    return "received";
  }
  if (["cancelled", "canceled", "bekor_qilindi"].includes(normalized)) return "cancelled";

  return "new";
};

const normalizeDirection = (value: unknown): BatchDirection => {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (["return", "returned", "qaytarish", "backward"].includes(normalized)) return "return";
  return "forward";
};

const normalizeWhereDeliver = (value: unknown): BatchOrder["where_deliver"] => {
  const normalized = String(value ?? "").trim().toLowerCase();

  if (["center", "centre", "branch", "office", "pickup", "markaz", "markazga"].includes(normalized)) {
    return "center";
  }

  if (["home", "house", "door", "door_to_door", "uy", "uyga"].includes(normalized)) {
    return "home";
  }

  if (["address", "manzil", "manzilga", "delivery_address"].includes(normalized)) {
    return "address";
  }

  return undefined;
};

/** Ilova holati → API holati (`GET transfer-batches?status=`): `new` → `PENDING`, `on_the_way` → `SENT` … */
export const toApiBatchStatus = (status: BatchStatus): ApiBatchStatus => {
  const statusMap: Record<BatchStatus, ApiBatchStatus> = {
    new: "PENDING",
    on_the_way: "SENT",
    received: "RECEIVED",
    cancelled: "CANCELLED",
  };

  return statusMap[status];
};

const toApiBatchDirection = (direction: BatchDirection): ApiBatchDirection => {
  const directionMap: Record<BatchDirection, ApiBatchDirection> = {
    forward: "FORWARD",
    return: "RETURN",
  };

  return directionMap[direction];
};

const normalizeBranch = (value: any, fallback = "—"): BatchBranch => {
  const branch = value?.branch ?? value?.branch_data ?? value?.branchData ?? value;
  const id = toText(
    branch?.id ??
      branch?._id ??
      branch?.branch_id ??
      branch?.branchId ??
      value?.branch_id ??
      value?.branchId,
    fallback,
  );
  const name = toText(
    branch?.name ??
      branch?.title ??
      branch?.branch_name ??
      branch?.branchName ??
      value?.branch_name ??
      value?.branchName,
    fallback,
  );

  return {
    id,
    name,
    code: branch?.code ? toText(branch.code, fallback) : undefined,
    region: branch?.region?.name
      ? toText(branch.region.name, fallback)
      : branch?.region
        ? toText(branch.region, fallback)
        : branch?.region_name ?? branch?.regionName
          ? toText(branch.region_name ?? branch.regionName, fallback)
          : undefined,
  };
};

/** Javobdagi `regions[]` (`{ id, name }`) → takrorsiz nomlar; bo'sh bo'lsa `undefined`. */
const normalizeRegionNames = (value: any): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const names = Array.from(
    new Set(value.map((region: any) => toText(region?.name ?? region, "").trim()).filter(Boolean)),
  );
  return names.length ? names : undefined;
};

const normalizeOrder = (order: any, index: number): BatchOrder => ({
  // Paket bandi `{ id, order_id, order }`: `id` — bandning o'z id'si. Buyurtma boyitilmasa
  // (branch-service `order: null` qaytaradi) `order_id` olinadi — aks holda qabulga band id'si ketadi.
  id: toText(
    order?.order?.id ??
      order?.order_id ??
      order?.id ??
      order?._id,
    `ORD-${index + 1}`,
  ),
  qr_code_token: toText(
    order?.order?.qr_code_token ??
      order?.qr_code_token ??
      order?.qrCodeToken ??
      order?.token,
    "",
  ) || null,
  where_deliver: normalizeWhereDeliver(
    order?.order?.where_deliver ??
      order?.order?.whereDeliver ??
      order?.order?.delivery_type ??
      order?.order?.deliveryType ??
      order?.where_deliver ??
      order?.whereDeliver ??
      order?.delivery_type ??
      order?.deliveryType,
  ),
  receiver: toText(
    order?.order?.customer?.name ??
      order?.order?.receiver ??
    order?.receiver ??
      order?.customer?.name ??
      order?.customer?.fullName ??
      order?.customer_name,
  ),
  phone: toText(
    order?.order?.customer?.phone_number ??
      order?.phone ??
      order?.customer?.phone_number ??
      order?.customer?.phone,
    "",
  ),
  address: toText(
    order?.order?.address ??
      order?.address ??
      order?.delivery_address ??
      order?.location,
  ),
  price: toNumber(
    order?.order?.total_price ??
      order?.snapshot_price ??
      order?.price ??
      order?.total_price ??
      order?.amount,
  ),
  status: toText(order?.order?.status ?? order?.status),
  display_status: optionalText(order?.order?.display_status ?? order?.display_status),
  returned_to_warehouse_at: optionalText(order?.order?.returned_to_warehouse_at ?? order?.returned_to_warehouse_at),
  // Qo'shimcha (ixtiyoriy): enriched buyurtmaning sanasi, tumani va viloyati; yo'q bo'lsa — maydon yo'q.
  created_at: optionalText(
    order?.order?.createdAt ??
      order?.order?.created_at ??
      order?.createdAt ??
      order?.created_at,
  ),
  district: optionalText(order?.order?.district?.name ?? order?.order?.customer?.district?.name),
  region: optionalText(order?.order?.region?.name ?? order?.order?.customer?.region?.name),
  market: optionalText(order?.order?.market?.name),
});

const normalizeHistoryItem = (
  item: any,
  index: number,
  createdAtFallback: string,
): BatchHistoryItem => ({
  id: toText(item?.id ?? item?._id, `history-${index + 1}`),
  actor: toText(item?.actor?.name ?? item?.actor ?? item?.user?.name ?? item?.user?.fullName),
  action: toText(item?.action ?? item?.message ?? item?.title),
  created_at: toText(item?.created_at ?? item?.createdAt, createdAtFallback),
  label: optionalText(item?.action_label),
});

/**
 * `GET transfer-batches/:id/history` (3HKvAyhm) → `data: [{ id, batch_id, user_id, action, action_label, notes,
 * created_at, user: { id, name } | null }]`, xronologik (eng eskisi birinchi). Bajargan — `user.name` (identity javob
 * bermasa `null` → «—»), matn — `action` (`CREATED | SENT | RECEIVED | CANCELLED`), zaxira — `action_label`.
 */
export const normalizeBatchHistory = (payload: any): BatchHistoryItem[] => {
  const source = payload?.data ?? payload;
  const rows = Array.isArray(source) ? source : Array.isArray(source?.data) ? source.data : [];
  return rows.map((item: any, index: number) => normalizeHistoryItem(item, index, ""));
};

const normalizeBatch = (raw: any): Batch => ({
  id: toText(raw?.id ?? raw?._id ?? raw?.batch_id),
  token: toText(raw?.qr_code_token ?? raw?.token ?? raw?.qr_token ?? raw?.qrCodeToken, ""),
  from_branch: normalizeBranch(
      raw?.from_branch ??
      raw?.fromBranch ??
      raw?.source_branch ??
      raw?.sourceBranch ??
      raw?.from ??
      {
        id: raw?.source_branch_id ?? raw?.sourceBranchId ?? raw?.from_branch_id ?? raw?.fromBranchId,
        name: raw?.source_branch_name ?? raw?.sourceBranchName ?? raw?.from_branch_name ?? raw?.fromBranchName,
      },
  ),
  to_branch: normalizeBranch(
    raw?.to_branch ??
      raw?.toBranch ??
      raw?.destination_branch ??
      raw?.destinationBranch ??
      raw?.to ??
      (raw?.destination_branch_id || raw?.destinationBranchId || raw?.destination_branch_name || raw?.destinationBranchName
        ? {
            id: raw?.destination_branch_id ?? raw?.destinationBranchId,
            name: raw?.destination_branch_name ?? raw?.destinationBranchName,
          }
        : null) ??
      {
        id: raw?.target_region_id ?? raw?.region?.id,
        name: raw?.region?.name,
        region: raw?.region?.name,
      },
  ),
  direction: normalizeDirection(raw?.direction),
  orders_count: toNumber(raw?.orders_count ?? raw?.ordersCount ?? raw?.order_count ?? raw?.orders?.length),
  total_price: toNumber(raw?.total_price ?? raw?.totalPrice ?? raw?.amount ?? raw?.total_amount ?? raw?.total),
  status: normalizeStatus(raw?.status),
  driver: raw?.driver?.name
    ? toText(raw.driver.name)
    : raw?.driver_name
      ? toText(raw.driver_name)
      : raw?.driver
        ? toText(raw.driver)
        : undefined,
  driver_phone: raw?.driver_phone ? toText(raw.driver_phone, "") : undefined,
  vehicle_plate: raw?.vehicle_plate ? toText(raw.vehicle_plate, "") : undefined,
  request_key: raw?.request_key ? toText(raw.request_key, "") : undefined,
  created_at: toText(raw?.created_at ?? raw?.createdAt, new Date().toISOString()),
  regions: normalizeRegionNames(raw?.regions),
});

const normalizeBatchWithRegion = (raw: any): Batch => {
  const normalized = normalizeBatch(raw);
  const regionName = toText(raw?.region?.name ?? raw?.target_region_name, "");

  if (!normalized.to_branch.region && regionName) {
    return {
      ...normalized,
      to_branch: {
        ...normalized.to_branch,
        region: regionName,
      },
    };
  }

  return normalized;
};

const normalizeBatchDetail = (raw: any): BatchDetail => {
  const source = raw?.data ?? raw?.item ?? raw;
  // Tafsilot javobida `region` bor (branch-service `findTransferBatchById`) — ro'yxatdagidek `to_branch.region`.
  const batch = normalizeBatchWithRegion(source);
  const orders = Array.isArray(source?.orders)
    ? source.orders
    : Array.isArray(source?.order_list)
      ? source.order_list
      : Array.isArray(source?.items)
        ? source.items
        : [];
  const history = Array.isArray(source?.history) ? source.history : Array.isArray(source?.logs) ? source.logs : [];

  return {
    ...batch,
    orders: orders.map(normalizeOrder),
    history: history.map((item: any, index: number) =>
      normalizeHistoryItem(item, index, batch.created_at),
    ),
  };
};

const extractBatchList = (payload: any): Batch[] => {
  const source =
    payload?.data?.items ??
    payload?.data?.data ??
    payload?.data ??
    payload?.items ??
    payload;

  if (!Array.isArray(source)) return [];

  return source.map(normalizeBatchWithRegion);
};

const extractTotal = (payload: any, fallback: number) =>
  toNumber(
    payload?.data?.meta?.total ??
      payload?.data?.total ??
      payload?.meta?.total ??
      payload?.total,
    fallback,
  );

const extractMeta = (payload: any, fallbackTotal: number): BatchListMeta => ({
  page: toNumber(payload?.data?.meta?.page ?? payload?.meta?.page, 1),
  limit: toNumber(payload?.data?.meta?.limit ?? payload?.meta?.limit, 20),
  total: extractTotal(payload, fallbackTotal),
  totalPages: toNumber(payload?.data?.meta?.totalPages ?? payload?.meta?.totalPages, 1),
});

const buildListParams = (params?: BatchListParams) => {
  if (!params) return undefined;

  const requestParams: Record<string, string> = {};

  if (params.status) requestParams.status = toApiBatchStatus(params.status);
  if (params.direction) requestParams.direction = toApiBatchDirection(params.direction);
  if (params.statusRaw) requestParams.status = params.statusRaw;

  if (params.directionRaw) requestParams.direction = params.directionRaw;

  if (params.sourceBranchId) requestParams.source_branch_id = params.sourceBranchId;
  if (params.destinationBranchId) requestParams.destination_branch_id = params.destinationBranchId;
  if (params.from) requestParams.from = params.from;
  if (params.to) requestParams.to = params.to;
  if (params.page) requestParams.page = String(params.page);
  if (params.limit) requestParams.limit = String(params.limit);

  return requestParams;
};

/** Bitta sahifa (`GET transfer-batches`) — `useBatches` queryFn bilan bir xil normallashtirish. */
export const fetchTransferBatchesPage = async (params?: BatchListParams): Promise<BatchListResponse> => {
  const response = await api.get(API_ENDPOINTS.BATCHES.BASE, {
    params: buildListParams(params),
  });
  const data = extractBatchList(response.data);
  const meta = extractMeta(response.data, data.length);

  return {
    data,
    total: meta.total,
    meta,
  };
};

/** `GET transfer-batches` bitta sahifada ko'pi bilan 100 ta beradi (order-service `limit ≤ 100`). */
export const TRANSFER_BATCHES_PAGE_MAX = 100;
const TRANSFER_BATCHES_MAX_PAGES = 50;

/**
 * Hamma sahifalar (masalan «Eski pochtalar» → «Filial paketlari»: mijoz tomonidagi filtrlar butun ro'yxat ustida).
 * Sahifalar ketma-ket, `limit` = 100 (yoki kichikroq `pageSize`), filtrlar har sahifada bir xil.
 *
 * To'xtash qoidasi: bo'sh sahifa. Holat bo'sh yoki `PENDING` bo'lsa backend `PENDING` paketlarni sahifa ichida
 * yo'nalish bo'yicha bittaga yig'adi va `meta.total` ni shu sahifadagi qatorlar soni qilib qaytaradi — `total` /
 * `totalPages` ishonchsiz (bo'sh bo'lmagan xom sahifa yig'ilgandan keyin ham kamida 1 qator beradi, shuning uchun
 * bo'sh sahifa — haqiqiy oxir). Holat berilgan va `PENDING` emas — `meta.totalPages` da ham to'xtaydi (ishonchli).
 * `maxPages` (sukut 50) ga yetsa — `capped: true`. Bir paket ikki sahifada kelsa (so'rovlar orasida yangi paket
 * qo'shilib, siljish bo'lsa) — bir marta olinadi. Birinchi xatoda butun so'rov rad etiladi.
 */
export const fetchAllTransferBatches = async (
  params?: Omit<BatchListParams, "page" | "limit">,
  options?: { pageSize?: number; maxPages?: number },
): Promise<{ data: Batch[]; capped: boolean }> => {
  const pageSize = Math.min(
    TRANSFER_BATCHES_PAGE_MAX,
    Math.max(1, Math.floor(options?.pageSize ?? TRANSFER_BATCHES_PAGE_MAX)),
  );
  const maxPages = Math.max(1, Math.floor(options?.maxPages ?? TRANSFER_BATCHES_MAX_PAGES));
  const apiStatus = buildListParams({ ...params })?.status;
  const totalIsReliable = Boolean(apiStatus) && apiStatus !== "PENDING";

  const seen = new Set<string>();
  const data: Batch[] = [];

  for (let page = 1; page <= maxPages; page += 1) {
    const response = await fetchTransferBatchesPage({ ...params, page, limit: pageSize });
    if (response.data.length === 0) return { data, capped: false };

    for (const batch of response.data) {
      if (seen.has(batch.id)) continue;
      seen.add(batch.id);
      data.push(batch);
    }

    if (totalIsReliable && page >= response.meta.totalPages) return { data, capped: false };
  }

  return { data, capped: true };
};

export const useBatches = (
  params?: BatchListParams,
  options?: { enabled?: boolean; refetchInterval?: number | false },
) =>
  useQuery<BatchListResponse>({
    queryKey: [BATCH_KEY, params],
    queryFn: () => fetchTransferBatchesPage(params),
    enabled: options?.enabled ?? true,
    // Skan auditi #19: ochiq skaner sahifasida ro'yxat o'zi yangilanib tursin (sahifa ochilgandan keyin kelgan paket).
    refetchInterval: options?.refetchInterval,
  });

/**
 * Barcha sahifalar (`fetchAllTransferBatches`) — ro'yxat ichida qidiruv/skan qiladigan sahifalar uchun (masalan filialdan
 * kelgan «Jo'natilgan» paketlar). Qidiruv limitlari (2026-11-27): ilgari bitta sahifa (`limit=100`) — 101-paket
 * qidiruvda ham, skanda ham topilmasdi. Javob shakli `useBatches` bilan bir xil (`data`), kalit `BATCH_KEY` ostida.
 */
export const useAllBatches = (
  params?: Omit<BatchListParams, "page" | "limit">,
  options?: { enabled?: boolean; refetchInterval?: number | false },
) =>
  useQuery<{ data: Batch[]; capped: boolean }>({
    queryKey: [BATCH_KEY, "all-pages", params],
    queryFn: () => fetchAllTransferBatches(params),
    enabled: options?.enabled ?? true,
    refetchInterval: options?.refetchInterval,
  });

/**
 * `silentError` — ixtiyoriy so'rov (masalan skaner natijasida paket nomlarini to'ldirish): xato global xabar
 * bermaydi, sahifa skan javobi bilan chizilaveradi. Sukut bo'yicha xulq o'zgarmagan (`/batches/:id` xatoni ko'radi).
 */
export const useBatchDetail = (id?: string, options?: { silentError?: boolean }) =>
  useQuery<BatchDetail>({
    queryKey: [BATCH_KEY, id],
    enabled: Boolean(id),
    ...(options?.silentError ? { meta: { silentError: true } } : {}),
    queryFn: async () => {
      const response = await api.get(API_ENDPOINTS.BATCHES.BY_ID(id || ""));
      return normalizeBatchDetail(response.data);
    },
  });

/**
 * Paket tarixi (3HKvAyhm) — «Tarix» kartasi. Rollar `GET transfer-batches/:id` bilan bir xil (logist — yo'q, 403):
 * `enabled` ni sahifa rol bo'yicha beradi. Xato kartaning o'zida (`ErrorState`), global xabar yo'q.
 * Kalit `[BATCH_KEY, "history", id]` — jo'natish/qabuldan keyingi `[BATCH_KEY]` yangilanishi tarixni ham oladi.
 */
export const useBatchHistory = (id?: string, options?: { enabled?: boolean }) =>
  useQuery<BatchHistoryItem[]>({
    queryKey: [BATCH_KEY, "history", id],
    enabled: Boolean(id) && (options?.enabled ?? true),
    meta: { silentError: true },
    queryFn: async () => {
      const response = await api.get(API_ENDPOINTS.BATCHES.HISTORY(id || ""));
      return normalizeBatchHistory(response.data);
    },
  });

export const useBatchRemainingDetail = (id?: string) =>
  useQuery<BatchDetail>({
    queryKey: [BATCH_KEY, "remaining", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const response = await api.get(API_ENDPOINTS.BATCHES.REMAINING(id || ""));
      return normalizeBatchDetail(response.data);
    },
  });

export const useSendTransferBatch = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      batchId,
      orderIds,
    }: {
      batchId: string;
      orderIds: string[];
    }) =>
      api.patch(API_ENDPOINTS.BATCHES.SEND(batchId), {
        orderIds,
      }),
    onSuccess: () => {
      // `[BATCH_KEY]` paket tafsiloti va «qolganlar» ni ham qamraydi (prefiks): ularni alohida yangilash shu
      // so'rovlarni bekor qilib qayta yuborardi — bitta amal = 2–3 ta bir xil GET.
      void queryClient.invalidateQueries({ queryKey: [BATCH_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["mails"] });
      // Jo'natilgan buyurtmalar holati va HQ «Filial paketlari» (filial kartasi, tab soni).
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: [...WITH_SENT_BATCHES_KEY] });
    },
  });
};

export const useReceiveTransferBatch = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (batchId: string) => api.post(API_ENDPOINTS.BATCHES.RECEIVE(batchId)),
    onSuccess: () => {
      // `[BATCH_KEY]` paket tafsiloti va «qolganlar» ni ham qamraydi (prefiks): ularni alohida yangilash shu
      // so'rovlarni bekor qilib qayta yuborardi — bitta amal = 2–3 ta bir xil GET.
      void queryClient.invalidateQueries({ queryKey: [BATCH_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["mails"] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      // HQ «Filial paketlari»: filial kartasidagi paketlar soni va tab soni (skaner yo'li ham shuni yangilaydi).
      void queryClient.invalidateQueries({ queryKey: [...WITH_SENT_BATCHES_KEY] });
    },
  });
};

/**
 * Paketni bekor qilish (oP02jE2P) — `POST transfer-batches/:id/cancel { reason }`, faqat `PENDING` paket (`SENT` —
 * 409 `batch_in_transit`). Muvaffaqiyatda paket buyurtmalari paketdan yechiladi: paketlar (tafsilot, tarix, tab
 * sonlari), buyurtmalar, «Yangi buyurtmali filiallar» (`branch-cov`) va HQ «Filial paketlari» yangilanadi.
 * Rad etilsa ham `[BATCH_KEY]` qayta o'qiladi: paket holati shu orada o'zgargan bo'lishi mumkin (jo'natilgan, qabul
 * qilingan, bekor qilingan) — sahifa yangi holatni ko'rsatadi, tugma yo'qoladi.
 */
export const useCancelTransferBatch = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ batchId, reason }: { batchId: string; reason: string }) =>
      api.post(API_ENDPOINTS.BATCHES.CANCEL(batchId), { reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [BATCH_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["branch-cov"] });
      void queryClient.invalidateQueries({ queryKey: [...WITH_SENT_BATCHES_KEY] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: [BATCH_KEY] });
    },
  });
};

export const useReceiveTransferBatchOrders = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      batchId,
      orderIds,
    }: {
      batchId: string;
      orderIds: string[];
    }) =>
      api.post(API_ENDPOINTS.BATCHES.RECEIVE_ORDERS(batchId), {
        orderIds,
      }),
    onSuccess: () => {
      // `[BATCH_KEY]` paket tafsiloti va «qolganlar» ni ham qamraydi (prefiks): ularni alohida yangilash shu
      // so'rovlarni bekor qilib qayta yuborardi — bitta amal = 2–3 ta bir xil GET.
      void queryClient.invalidateQueries({ queryKey: [BATCH_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["mails"] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: [...WITH_SENT_BATCHES_KEY] });
    },
  });
};
