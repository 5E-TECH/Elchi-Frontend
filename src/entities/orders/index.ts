import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import axios from "axios";
import { api, LONG_REQUEST_TIMEOUT_MS } from "../../shared/api/api";
import { API_ENDPOINTS } from "../../shared/api";
import type { CancelOrderPayload } from "./cancelReason";
import type { SellOrderPayload } from "./sellPayment";
import type { ExtraCostRejectReason } from "./extraCostDecision";
import type { ExtraCostItem, ExtraCostMode } from "./extraCostRequest";
import type { RollbackTarget } from "./rollbackTarget";
import { classifyRollbackError } from "./rollbackError";
import { parseMarketConfirmResults, type MarketConfirmDecision } from "./marketConfirm";
import { settleRollbackKey, takeRollbackKey } from "./rollbackIdempotency";
import { compressProofImage } from "../../shared/lib/compressProofImage";
import { refreshAfterAction } from "../../shared/lib/unknownOutcome";
import { subtractUnsentCancelledCount } from "../order/api/unsentCancelledCount";
import { SEND_TO_POST_MUTATION_KEY, toSendToPostResult, type SendToPostTarget } from "./sendToPost";
import type { RollbackReasonPayload } from "./rollbackReason";
import {
  courierActionRequest,
  settleCourierActionKey,
  settleCourierActionKeyAfterError,
  type CourierAction,
  type OrderActionHeaders,
} from "./courierActionIdempotency";
import { EXTRA_COST_APPROVALS_QUERY_KEY, todayOrdersByMarketKey } from "./queryKeys";

export type { OrderActionHeaders } from "./courierActionIdempotency";

export {
  EXTRA_COST_REJECT_REASONS,
  canDecideExtraCost,
  isExtraCostAlreadyDecidedError,
  type ExtraCostRejectReason,
} from "./extraCostDecision";

const orders = "orders";

/**
 * Ro'yxat sahifasining yangilanish sozlamalari (OR-1, `pages/orders/list/useOrdersRefresh`). Ixtiyoriy —
 * berilmasa so'rov avvalgidek (global sukut: ilovaga qaytganda so'ralmaydi, xato global xabar beradi).
 */
export type ListRefreshQueryOptions = {
  /** Ilovaga (brauzer tabiga) qaytganda qayta so'rash — faqat shu so'rovda. */
  refetchOnWindowFocus?: boolean;
  /** Keshda ma'lumot bo'lsa xato global xabar bermaydi — sahifa «Ro'yxat yangilanmadi» ni o'zi chizadi. */
  silentErrorWhenCached?: boolean;
  /**
   * Javobsiz / vaqt tugagan xato global «Internet aloqasi yo'q» xabarini ochmaydi — sahifa uni o'zida ko'rsatadi
   * (`QueryBoundary`: oldingi qatorlar + «Yangi ma'lumot yuklanmadi» yoki `ErrorState`; 2026-12-07, sekin tarmoq).
   * Server xatosi (5xx) xabari bunga bog'liq emas — `silentErrorWhenCached`.
   */
  silentNetworkError?: boolean;
};

/** Kuryer tablari soni — `GET orders/courier/orders/counts` (0d11ewk7; ro'yxat `total` i bilan aynan bir xil). */
export type CourierOrderCounts = { waiting: number; all: number; cancelled: number };

export const COURIER_ORDER_COUNTS_QUERY_KEY = [orders, "courier", "counts"] as const;

const toCount = (value: unknown): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : null;
};

/** `{ data: { waiting, all, cancelled } }` → sonlar; shakl boshqacha bo'lsa `null` (tablar sonsiz chiziladi). */
export const parseCourierOrderCounts = (body: unknown): CourierOrderCounts | null => {
  const root = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const data = root?.data && typeof root.data === "object" && !Array.isArray(root.data)
    ? (root.data as Record<string, unknown>)
    : null;
  if (!data) return null;
  const waiting = toCount(data.waiting);
  const all = toCount(data.all);
  const cancelled = toCount(data.cancelled);
  return waiting === null || all === null || cancelled === null ? null : { waiting, all, cancelled };
};

/**
 * `GET orders/markets/new` (bugun yangi buyurtmasi bor marketlar) so'rovi — kalit va `queryFn` bitta joyda:
 * `useGetTodayOrders` va universal skaner «Qabul qilish» varag'i (`pages/scan`) bir kesh yozuvini ulashadi.
 */
export const todayMarketsQueryOptions = (params?: unknown) => ({
  queryKey: [orders, params] as const,
  // `signal` (skan auditi #100) — bekor qilingan qayta so'rov tarmoqda ham to'xtaydi.
  queryFn: ({ signal }: { signal?: AbortSignal }) =>
    api.get(API_ENDPOINTS.ORDERS.MARKETS_NEW, { params, signal }).then((res) => res.data),
});

/**
 * wTu14ux7 — `GET orders/intake-progress` («Qabul va yaratish» kunlik hisobi: bugun nechta buyurtma bor va nechtasi
 * qabul qilingan; `market_id` — bitta market). Kalit `[orders, …]` ostida: qabul, yaratish va o'chirish
 * (`invalidateQueries([orders])`) hisobni ham yangilaydi. Shartnoma va o'qish — `pages/new_orders/model/intakeProgress`.
 */
export const intakeProgressQueryOptions = (params?: { market_id?: string }) => ({
  queryKey: [orders, "intake-progress", params ?? null] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) =>
    api.get(API_ENDPOINTS.ORDERS.INTAKE_PROGRESS, { params, signal }).then((res) => res.data),
});

/**
 * `GET orders/markets/cancelled` (bekor qilingan buyurtmasi bor marketlar) — kalit va `queryFn` bitta joyda:
 * `useCancelledMarkets` («Bekor qilinganlar» ro'yxati, tab soni) va universal skaner «Marketga topshirish» varag'i
 * (`pages/scan`) bir kesh yozuvini ulashadi.
 */
export const cancelledMarketsQueryOptions = (params?: { search?: string }) => ({
  queryKey: [orders, "markets", "cancelled", params] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) =>
    api.get(API_ENDPOINTS.ORDERS.MARKETS_CANCELLED, { params, signal }).then((res) => res.data),
});

/**
 * `GET /orders/:id` so'rovi — kalit va `queryFn` bitta joyda: tafsilot sahifasi (`useGetOrderById`) va qaytarish
 * oynasidagi «Qayta urinish» (`STATE_CHANGED` — avval buyurtma qayta o'qiladi, `rollback` maydoni yangilanadi) bir
 * kesh yozuvini ulashadi.
 */
export const orderByIdQueryOptions = (orderId: string) => ({
  queryKey: [orders, orderId] as const,
  queryFn: () => api.get(API_ENDPOINTS.ORDERS.BY_ID(orderId)).then((res) => res.data),
});

export type ExtraCostApproval = {
  id: string;
  order_id: string;
  /** (0Ngp09FG) mijozga ko'rinadigan raqam («EL-100076»), ichki `order_id` emas — `extraCostOrderNumber`. */
  order_number?: string | null;
  market_id: string;
  requested_by_user_id: string;
  requested_by_role?: string | null;
  /** (0Ngp09FG) so'rovchi: `name` identity'dan, olinmasa `null` — `extraCostRequesterName`. */
  requested_by?: { id?: string | null; name?: string | null } | null;
  requester_branch_id?: string | null;
  action: "sell" | "cancel" | "partly_sell";
  amount: number;
  proof_file_keys?: string[];
  /**
   * `void` — so'rov o'zi yopildi (yangi so'rov, boshqa yo'l bilan bajarildi, ortga qaytarish; sababi `closed_reason`);
   * `reversed` — tasdiqlangan xarajat buyurtma ortga qaytarilganda teskari yozildi (hwTkXsGi).
   */
  status: ExtraCostApprovalStatus;
  decided_by_user_id?: string | null;
  decided_at?: string | null;
  decision_comment?: string | null;
  /** (1tnpaIqd) muddat o'tib avtomatik tasdiqlangan. */
  auto_approved?: boolean;
  /**
   * (1tnpaIqd) muddat: kutilayotgan so'rov shu vaqtgacha javobsiz qolsa avtomatik tasdiqlanadi
   * (`EXTRA_COST_AUTO_APPROVE_MINUTES`). Avtomatik tasdiq o'chiq yoki so'rov yopilgan — `null`.
   */
  auto_approve_at?: string | null;
  /** (DuST9k8j) rad etish sababi — yopiq ro'yxat. */
  reject_reason?: ExtraCostRejectReason | null;
  /** (hwTkXsGi) `void` / `reversed` sababi va vaqti (boshqa holatlarda `null`). */
  closed_reason?: string | null;
  closed_at?: string | null;
  createdAt?: string;
  updatedAt?: string;
  // ─── GykuOz8f: «Qo'shimcha xarajatli buyurtmalar» ro'yxati (`GET orders/extra-costs`) qo'shimcha maydonlari ───
  /** Market tasdig'isiz darhol yozilgan xarajat (market tasdig'i o'chiq) — `approved` qator, qarorchisiz. */
  immediate?: boolean;
  /** Buyurtmaning hozirgi holati. */
  order_status?: string | null;
  /** Buyurtma mijozi (ism va telefon). */
  customer?: { name: string | null; phone: string | null } | null;
  /** Market — faqat nomi (telefon kuryer/menejerga berilmaydi). */
  market?: { id: string; name: string | null } | null;
  /** Isbot fayllari soni (`proof_file_keys.length` bilan bir xil). */
  proof_count?: number;
  /** Rad etish sababining o'qiladigan nomi (backend). */
  reject_reason_label?: string | null;
  // ─── SPEC v2: qo'shimcha xarajat — alohida tranzaksiya ───
  /**
   * `deferred` — buyurtma allaqachon sotilgan / bekor qilingan, tasdiq faqat xarajatni yozadi; `replay` — eski so'rov:
   * tasdiqlansa amal bajariladi. Eski javobda maydon yo'q — `replay` deb hisoblanadi.
   */
  mode?: ExtraCostMode | null;
  /** Qaysi tovar uchun (xom; `readExtraCostItems` bilan o'qiladi). */
  items?: ExtraCostItem[] | null;
  /**
   * Yozuvchining izohi — xarajat sababi (ega 2026-12-17: majburiy, marketga ko'rinadi; 300 belgigacha). Eski yozuvda
   * yoki izohsiz yozilganda `null`. O'qish — `readExtraCostRequesterComment`.
   */
  requester_comment?: string | null;
};

/** So'rov holati (hwTkXsGi: `void`, `reversed` ham). */
export type ExtraCostApprovalStatus = "pending" | "approved" | "rejected" | "void" | "reversed";

export type ExtraCostApprovalsResponse = {
  data?: ExtraCostApproval[];
  statusCode?: number;
  message?: string;
};

export type UpdateNewOrderPayload = Partial<{
  region_id: string;
  district_id: string;
  address: string;
  where_deliver: string;
  total_price: number;
  comment: string;
  items: { product_id: string; quantity: number }[];
}>;

/**
 * Bekorlarni marketga topshirish (skan = topshirish): ochiq ro'yxatlar ko'pi bilan shuncha vaqtda bir marta
 * yangilanadi — bitta qurilma ≤ 12 GET/daqiqa har route'ga, bir necha xodim bitta IP'dan 60 limitga sig'adi.
 */
const HANDOVER_REFRESH_INTERVAL_MS = 5000;
let handoverRefreshTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Skan-qabuldan keyin ochiq buyurtma ro'yxatlarini qayta so'rash kechikishi (oxirgi qabuldan keyin).
 *
 * ⚠️ Skan auditi 2026-11-23: har bir skan-qabul butun `orders` prefiksini darhol qayta so'rardi — marketning to'liq
 * (boyitilgan, ≤5000 qator) ro'yxati, status sonlari va h.k. Ketma-ket skanlarda bu so'rovlar bir-birini quvlar,
 * sahifa har skanda 4–5 marta qayta chizilar, server yuklamasi va 60/daq limiti oshardi. Qabul ekrani qabul
 * qilinganlarni o'zi ro'yxatdan chiqaradi (`receivedOrderIds`), shuning uchun yangilash skanlar to'xtagach BIR marta.
 */
export const RECEIVE_LIST_REFRESH_DELAY_MS = 2_000;

const receiveRefreshTimers = new WeakMap<QueryClient, ReturnType<typeof setTimeout>>();

/**
 * Qabuldan keyin: barcha `orders` so'rovlari darhol ESKIRGAN deb belgilanadi (boshqa sahifaga o'tilsa — yangidan
 * so'raladi), ochiq ro'yxatlar esa skanlar tingach bitta so'rov bilan yangilanadi.
 */
/**
 * Marketning yangi buyurtmalari ro'yxati kalitimi (`todayOrdersByMarketKey` — `["orders", <marketId>, params?]`).
 * Market id raqam yoki raqamli satr; boshqa `orders` kalitlari (`["orders", "markets", …]`, `["orders", params]`) emas.
 */
const isMarketNewOrdersKey = (key: readonly unknown[]): boolean =>
  key[0] === orders &&
  (typeof key[1] === "number" || (typeof key[1] === "string" && /^\d+$/.test(key[1])));

const refreshOrdersAfterReceive = (client: QueryClient) => {
  void client.invalidateQueries({ queryKey: [orders], refetchType: "none" });
  const previous = receiveRefreshTimers.get(client);
  if (previous) clearTimeout(previous);
  receiveRefreshTimers.set(
    client,
    setTimeout(() => {
      receiveRefreshTimers.delete(client);
      /**
       * ⚠️ Ochiq market ro'yxati (skan qilinayotgan sahifa) bu yerda QAYTA YUKLANMAYDI (skan auditi 2026-11-28).
       * U to'liq boyitilgan (≤5000 qator, har qatorga identity/logistics RPC) so'rov va qabul bilan BIR navbatda
       * (order-service, prefetch 20) turadi: har skandan 2 s keyin uni qayta yuklash navbatni to'ldirib, keyingi
       * qabulni gateway'ning 8 s chegarasidan oshirardi (1-skan xato, 2-skan «allaqachon»). Sahifa qabul
       * qilinganlarni o'zi ro'yxatdan chiqaradi; ro'yxat «eskirgan» belgisi bilan qayta ochilganda yangilanadi.
       */
      void client.invalidateQueries({
        queryKey: [orders],
        predicate: (query) => !isMarketNewOrdersKey(query.queryKey),
      });
    }, RECEIVE_LIST_REFRESH_DELAY_MS),
  );
};

/** Yuklangan isbot fayllarining kalitlari (fayl obyekti bo'yicha; sahifalar o'rtasida umumiy). */
const uploadedProofKeys = new WeakMap<File, Promise<string>>();

export const useOrders = () => {
  const client = useQueryClient();

  const uploadProofFile = async (proof: File) => {
    const formData = new FormData();
    // Telefon surati (30 MB gacha) yuklashdan oldin ~300–450 KB ga siqiladi; video va PDF — asl holida.
    formData.append("file", await compressProofImage(proof));
    formData.append("folder", "proof");

    // Video (10 MB gacha) va siqilgan rasm ham sekin tarmoqda 20 s dan oshishi mumkin.
    const response = await api.post(API_ENDPOINTS.FILES.UPLOAD, formData, { timeout: LONG_REQUEST_TIMEOUT_MS });
    const key = response.data?.data?.key ?? response.data?.key;

    if (!key) {
      throw new Error("Proof file upload did not return a key");
    }

    return String(key);
  };

  /**
   * Bitta fayl — bitta yuklash: amal javobsiz qolib qayta yuborilsa (yoki kuryer qayta bossa) isbot qayta
   * yuklanmaydi va tana o'zgarmaydi — backend o'sha `Idempotency-Key` bilan saqlangan natijani qaytaradi (boshqa
   * fayl kaliti bilan tana boshqacha bo'lib 422 bo'lardi). Yuklash yiqilsa — keyingi urinish qaytadan yuklaydi.
   */
  const uploadProofOnce = (proof: File): Promise<string> => {
    const cached = uploadedProofKeys.get(proof);
    if (cached) return cached;
    const pending = uploadProofFile(proof);
    uploadedProofKeys.set(proof, pending);
    pending.catch(() => {
      if (uploadedProofKeys.get(proof) === pending) uploadedProofKeys.delete(proof);
    });
    return pending;
  };

  const toOrderActionBody = async (data: Record<string, unknown>) => {
    if (!(data.proof instanceof File)) return data;

    const { proof, proofFileKeys, ...rest } = data;
    const uploadedKey = await uploadProofOnce(proof);
    const existingKeys = Array.isArray(proofFileKeys)
      ? proofFileKeys.map(String).filter(Boolean)
      : [];

    return {
      ...rest,
      proofFileKeys: Array.from(new Set([...existingKeys, uploadedKey])),
    };
  };

  /**
   * Kuryer amali (sotish, bekor qilish, qisman sotish): barqaror `Idempotency-Key`, 65 s kutish, javob kelmasa jim
   * qayta yuborish va oynada «natija noma'lum» xabari (`courierActionIdempotency.ts`). Kalit muvaffaqiyatda yoki
   * serverning aniq rad javobida tashlanadi; natija noma'lum bo'lsa qoladi — qayta bosish ikki marta yozmaydi.
   */
  const postCourierAction = async (
    orderId: string,
    action: CourierAction,
    url: string,
    body: unknown,
    headers?: OrderActionHeaders,
  ) => {
    const { ownsKey, config } = courierActionRequest(orderId, action, headers);
    try {
      const response = await api.post(url, body, config);
      if (ownsKey) settleCourierActionKey(orderId, action);
      return response.data;
    } catch (error) {
      if (ownsKey) settleCourierActionKeyAfterError(orderId, action, error);
      throw error;
    }
  };

  // A sell/cancel/rollback/partly-sell moves COD cash across cashboxes, so the
  // finance/cashbox caches (separate key space, 30s staleTime) must be refreshed
  // too — otherwise balances shown right after the action are stale. (Audit P1-3.)
  const invalidateMoney = () => {
    client.invalidateQueries({ queryKey: [orders] });
    client.invalidateQueries({ queryKey: ["finance-cov"] });
    client.invalidateQueries({ queryKey: ["cashbox"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
    // `entities/payments` `refreshCashboxQueries` dagi qolgan pul keshlari (entity'lar bir-birini import qilmaydi):
    // bosh sahifa KPI va «Moliyaviy tahlil», `/payments` dagi kuryer / market / menejer / filial summalari.
    for (const key of ["kpi", "revenue", "couriers", "markets", "managers", "branches"]) {
      client.invalidateQueries({ queryKey: [key] });
    }
  };

  /**
   * Kuryer amalining natijasi noma'lum (javob kelmadi yoki vaqt tugadi): server amalni bajargan bo'lishi mumkin —
   * buyurtmalar keshi eskirtiriladi, oyna yopilgach ro'yxat haqiqiy holatni ko'rsatadi.
   */
  const refreshAfterUnknownOutcome = (error: unknown) => {
    if (axios.isAxiosError(error) && !error.response && error.code !== "ERR_CANCELED") {
      void client.invalidateQueries({ queryKey: [orders] });
    }
  };

  const useExtraCostApprovals = (
    status: "pending" | "approved" | "rejected" = "pending",
    enabled = true,
  ) =>
    useQuery<ExtraCostApprovalsResponse>({
      queryKey: [...EXTRA_COST_APPROVALS_QUERY_KEY, status],
      queryFn: () =>
        // Karta xatoni o'zi chizadi (`meta.silentError`) — javobsizlikda ham global xabar yo'q (2026-11-20).
        api
          .get(API_ENDPOINTS.ORDERS.EXTRA_COST_APPROVALS, { params: { status }, silentNetworkError: true })
          .then((res) => res.data),
      enabled,
      // Kutilayotgan so'rov Telegram'da ham (✅/❌) hal qilinishi mumkin — oynaga qaytilganda va
      // har 30 s da yangilanadi (global sukut `refetchOnWindowFocus: false`). Xato holatida 30 s lik
      // yangilanish EMAS — aks holda xato kartasi har 30 s da skeletga aylanib qaytadi.
      refetchInterval: (query) => (status === "pending" && query.state.status !== "error" ? 30000 : false),
      refetchOnWindowFocus: status === "pending" ? "always" : false,
      // Karta xatoni o'zi chizadi (`ErrorState`) — global xabar takrorlanmasin va har fokusda qaytmasin
      // (G6F68ti6, 15-band).
      meta: { silentError: true },
    });

  /**
   * (1tnpaIqd) Avtomatik tasdiqlangan qo'shimcha xarajatlar — alohida filtr
   * (`?status=approved&auto_approved=true`), market e'tiroz bildirishi uchun. Kamdan-kam o'zgaradi —
   * davriy yangilanishsiz.
   */
  const useAutoApprovedExtraCostApprovals = (enabled = true) =>
    useQuery<ExtraCostApprovalsResponse>({
      queryKey: [...EXTRA_COST_APPROVALS_QUERY_KEY, "approved", "auto"],
      queryFn: () =>
        api
          .get(API_ENDPOINTS.ORDERS.EXTRA_COST_APPROVALS, { params: { status: "approved", auto_approved: true } })
          .then((res) => res.data),
      enabled,
    });

  const approveExtraCostApproval = useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      api
        .post(API_ENDPOINTS.ORDERS.EXTRA_COST_APPROVAL_APPROVE(id), { comment })
        .then((res) => res.data),
    onSuccess: invalidateMoney,
  });

  const rejectExtraCostApproval = useMutation({
    mutationFn: ({ id, reason, comment }: { id: string; reason?: ExtraCostRejectReason; comment?: string }) =>
      api
        .post(API_ENDPOINTS.ORDERS.EXTRA_COST_APPROVAL_REJECT(id), {
          ...(reason ? { reason } : {}),
          ...(comment?.trim() ? { comment: comment.trim() } : {}),
        })
        .then((res) => res.data),
    onSuccess: invalidateMoney,
  });

  const createReceiveOrder = useMutation({
    mutationFn: (data: { orderIds?: string[]; order_ids?: string[] }) => {
      const normalizedOrderIds = Array.isArray(data?.order_ids)
        ? data.order_ids
        : Array.isArray(data?.orderIds)
          ? data.orderIds
          : [];

      return api
        .post(API_ENDPOINTS.ORDERS.RECEIVE, { order_ids: normalizedOrderIds })
        .then((res) => res.data);
    },
    onSuccess: () => {
      // Barcha orders keshi — eskirgan, ochiq ro'yxatlar skanlar tingach bir marta (yuqoriga qarang).
      refreshOrdersAfterReceive(client);
      // HQ qabuli buyurtmani viloyat pochtasiga qo'shadi — «Bugungi» pochtalar va bosh sahifa soni.
      client.invalidateQueries({ queryKey: ["mails", "new"] });
      // Skan auditi #47: qabul buyurtmani pochtaga qo'shadi — ochiq pochta tafsiloti «eskirgan» (tarmoqsiz; jo'natish
      // skani topilmasa sahifa o'zi bir marta yangilaydi, qayta ochilsa yangisi so'raladi).
      client.invalidateQueries({ queryKey: ["mails", "detail"], refetchType: "none" });
      client.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const createTransferBatch = useMutation({
    mutationFn: (data: { orderIds: string[] }) =>
      api.post(API_ENDPOINTS.BRANCHES.TRANSFER_BATCHES, data).then((res) => res.data),
    onSuccess: () => {
      refreshOrdersAfterReceive(client);
      // Yangi (yoki kattalashgan) o'tkazma paketi — `/batches` «Yangi» ro'yxati va tab sonlari.
      client.invalidateQueries({ queryKey: ["batches"] });
    },
  });

  const useGetTodayOrders = (params?: any, enabled: boolean = true) =>
    useQuery({ ...todayMarketsQueryOptions(params), enabled });

  /**
   * «Qabul va yaratish» kunlik hisobi. Xato — sahifa hisobsiz (eski ko'rinish) ishlaydi, global xabar yo'q: noma'lum
   * son yolg'on «0» bo'lib chiqmaydi.
   */
  const useIntakeProgress = (params?: { market_id?: string }, enabled: boolean = true) =>
    useQuery({ ...intakeProgressQueryOptions(params), enabled, meta: { silentError: true } });

  const useGetTodayOrdersByMarket = (
    marketId: string | number,
    params?: unknown,
    enabled: boolean = true,
  ) =>
    useQuery({
      queryKey: [...todayOrdersByMarketKey(marketId), params],
      // `signal` — yangi so'rov eskisini bekor qilsa (qayta so'rash), eski HTTP so'rov ham to'xtaydi.
      queryFn: ({ signal }) =>
        api.get(API_ENDPOINTS.ORDERS.MARKET_NEW(marketId), { params, signal }).then((res) => res.data),
      enabled: enabled && Boolean(marketId),
    });

  const useGetOrderById = (
    orderId: string,
    enabled: boolean = true,
    refetchInterval?: (data: unknown) => number | false,
  ) =>
    useQuery({
      ...orderByIdQueryOptions(orderId),
      enabled: enabled && Boolean(orderId),
      refetchInterval: refetchInterval ? (query) => refetchInterval(query.state.data) : undefined,
      // Tafsilot sahifasi xatoni o'zi ko'rsatadi (D-13: 404 — «Buyurtma topilmadi», boshqasi — «Qayta urinish»),
      // global xabar takrorlanmaydi. 404 qayta so'ralmaydi — ilova sukuti (`shared/lib/queryRetry.ts`).
      meta: { silentError: true },
    });

  // `GET orders/courier/orders`: holat, sahifa, qidiruv (ism, telefon, raqam), sana oralig'i
  // (`startDate` / `endDate`, YYYY-MM-DD) — openapi `findCourierOrdersLegacy`; yetkazish turi `where_deliver`.
  const useGetOrderCourier = (
    params?: {
      status?: string;
      page?: number;
      limit?: number;
      search?: string;
      startDate?: string;
      endDate?: string;
      where_deliver?: "center" | "address";
      /** Ega 2026-12-18 (BE #980): «Pul holati» — kuryerning o'z bo'g'ini. */
      cash_handover?: "open" | "partial" | "handed";
    },
    refetchInterval?: (data: unknown) => number | false,
    options?: ListRefreshQueryOptions,
  ) => {
    const queryKey = [orders, "courier", params];
    const silentError = Boolean(options?.silentErrorWhenCached) && client.getQueryData(queryKey) !== undefined;
    const silentNetwork = silentError || Boolean(options?.silentNetworkError);
    return useQuery({
      queryKey,
      // `entities/order` `useGetOrders` dagidek (2026-11-20): keshdagi ro'yxatning har daqiqalik yangilanishi
      // javobsizlikda global tarmoq xabarini ochmaydi — sahifa eskirgan ro'yxatni o'zi ko'rsatadi.
      // `signal` (2026-12-07): qidiruv/sahifa almashsa eskirgan so'rov bekor qilinadi — sekin liniyada navbatda
      // turmaydi va kech kelgan xatosi ko'rinmaydi.
      queryFn: ({ signal }) =>
        api
          .get(API_ENDPOINTS.ORDERS.COURIER_ORDERS, {
            params,
            signal,
            ...(silentNetwork ? { silentNetworkError: true } : {}),
          })
          .then((res) => res.data),
      refetchInterval: refetchInterval ? (query) => refetchInterval(query.state.data) : undefined,
      // Berilgan bo'lsa aniq (to'xtatilganda `false`) — global sukutga tayanmaydi.
      ...(options?.refetchOnWindowFocus !== undefined ? { refetchOnWindowFocus: options.refetchOnWindowFocus } : {}),
      ...(silentError ? { meta: { silentError: true } } : {}),
    });
  };

  /**
   * Kuryer tablari soni (`GET orders/courier/orders/counts`, faqat COURIER). Yordamchi so'rov: xato global
   * xabar bermaydi — sonlar chizilmaydi yoki eskisi qoladi. Sotish/bekor/qaytarish `[orders]` ni yangilaydi —
   * sonlar ham shu bilan qayta so'raladi.
   */
  const useGetCourierOrderCounts = (
    options?: {
      enabled?: boolean;
      refetchInterval?: number | false;
      refetchOnWindowFocus?: boolean;
    },
  ) =>
    useQuery({
      queryKey: COURIER_ORDER_COUNTS_QUERY_KEY,
      queryFn: () =>
        api
          .get(API_ENDPOINTS.ORDERS.COURIER_ORDER_COUNTS, { silentNetworkError: true })
          .then((res) => parseCourierOrderCounts(res.data)),
      enabled: options?.enabled ?? true,
      refetchInterval: options?.refetchInterval ?? false,
      // Berilgan bo'lsa aniq (to'xtatilganda `false`) — global sukutga tayanmaydi.
      ...(options?.refetchOnWindowFocus !== undefined ? { refetchOnWindowFocus: options.refetchOnWindowFocus } : {}),
      meta: { silentError: true },
    });

  // `options.enabled` — ixtiyoriy (sukut `true`): «Qabul va yaratish» tablaridagi son faqat tab ko'rinsa so'raladi.
  const useCancelledMarkets = (params?: { search?: string }, options?: { enabled?: boolean }) =>
    useQuery({ ...cancelledMarketsQueryOptions(params), enabled: options?.enabled ?? true });

  /**
   * `GET /orders/markets/:marketId/cancelled`. Parametrsiz — HQ'da turganlar (topshirish ro'yxati; kalit «Bekor
   * qilinganlar» tab soni bilan umumiy). BG3 (vOczoOUE 2-bosqich, faqat MARKET roli): `stage` — `courier,in_transit,
   * branch,hq,market` (vergul bilan), `start_day`/`end_day` — faqat `market` bosqichiga (topshirish vaqti); javob
   * `{ data, total, truncated? }`.
   */
  const useCancelledOrdersByMarket = (
    marketId: string | number,
    options?: {
      enabled?: boolean;
      stage?: string;
      start_day?: string;
      end_day?: string;
      /** Ochiq topshirish sahifasida ro'yxat o'zi yangilanib tursin (skan auditi #94) — ms yoki `false`. */
      refetchInterval?: number | false;
    },
  ) => {
    const params: Record<string, string> = {};
    if (options?.stage) params.stage = options.stage;
    if (options?.start_day) params.start_day = options.start_day;
    if (options?.end_day) params.end_day = options.end_day;
    const hasParams = Object.keys(params).length > 0;
    return useQuery({
      queryKey: hasParams
        ? [orders, "markets", marketId, "cancelled", params]
        : [orders, "markets", marketId, "cancelled"],
      queryFn: ({ signal }) =>
        (hasParams
          ? api.get(API_ENDPOINTS.ORDERS.MARKET_CANCELLED(marketId), { params, signal })
          : api.get(API_ENDPOINTS.ORDERS.MARKET_CANCELLED(marketId), { signal })
        ).then((res) => res.data),
      enabled: (options?.enabled ?? true) && Boolean(marketId),
      refetchInterval: options?.refetchInterval,
    });
  };

  const updateNewOrder = useMutation({
    mutationFn: ({ orderId, data }: { orderId: string; data: UpdateNewOrderPayload }) =>
      api.patch(API_ENDPOINTS.ORDERS.FULL(orderId), data).then((res) => res.data),
    onSuccess: () => {
      // Barcha orders cache ni yangilash
      client.invalidateQueries({ queryKey: [orders] });
    },
  });

  const SellOrder = useMutation({
    mutationFn: ({
      orderId,
      data,
      headers,
    }: {
      orderId: string;
      data: SellOrderPayload;
      /** Qo'shimcha sarlavhalar (ommaviy yopish — `X-Request-Source`); berilmasa so'rov avvalgidek. */
      headers?: OrderActionHeaders;
    }) =>
      toOrderActionBody(data).then((body) =>
        postCourierAction(orderId, "sell", API_ENDPOINTS.ORDERS.SELL(orderId), body, headers),
      ),
    onSuccess: invalidateMoney,
    onError: refreshAfterUnknownOutcome,
  });

  /**
   * «Tezkor amal» — kunni yakunlash (BE `POST /orders/bulk/sell|cancel`): bitta so'rovda bir nechta buyurtma, server
   * ularni KETMA-KET bajaradi va har biri natijasini qaytaradi (`{ succeeded, failed }`). `Idempotency-Key` —
   * yakunlash kaliti (bitta yakunlashning barcha bo'laklariga AYNI): bo'lak qayta yuborilsa amal ikki marta bajarilmaydi.
   * Server bo'lakni ketma-ket bajaradi — brauzer uzoqroq kutadi (`LONG_REQUEST_TIMEOUT_MS`).
   */
  const BulkOrderAction = useMutation({
    mutationFn: ({
      action,
      orderIds,
      comment,
      headers,
    }: {
      action: "sold" | "cancel";
      orderIds: readonly string[];
      comment?: string;
      headers?: OrderActionHeaders;
    }) =>
      api
        .post(
          action === "cancel" ? API_ENDPOINTS.ORDERS.BULK_CANCEL : API_ENDPOINTS.ORDERS.BULK_SELL,
          { order_ids: orderIds, ...(comment ? { comment } : {}) },
          { ...(headers ? { headers } : {}), timeout: LONG_REQUEST_TIMEOUT_MS },
        )
        .then((res) => res.data),
    onSuccess: invalidateMoney,
  });

  const PartlySellOrder = useMutation({
    mutationFn: ({
      orderId,
      data,
    }: {
      orderId: string;
      data: {
        order_item_info: { order_item_id: string; product_id?: string; quantity: number }[];
        totalPrice: number;
        extraCost: number;
        comment: string;
        proof?: File;
        /** Almashtirish buyurtmasi: «Eski mahsulotni oldim» (lQjt6sKP) — `SellOrderPayload.oldItemCollected` dagidek. */
        oldItemCollected?: boolean;
      };
    }) =>
      toOrderActionBody(data).then((body) =>
        postCourierAction(orderId, "partly-sell", API_ENDPOINTS.ORDERS.PARTLY_SELL(orderId), body),
      ),
    onSuccess: invalidateMoney,
    onError: refreshAfterUnknownOutcome,
  });

  /**
   * Ortga qaytarish (y2RarzlT): `target_status` — «Kutilmoqda» (sukut), «Bekor qilish», kuryerda «Bekor — jo'natilgan».
   * BE #738: har so'rovda `Idempotency-Key` (buyurtma + maqsad uchun bitta, qayta urinishda o'sha — `rollbackIdempotency`)
   * va 60 s dan uzun kutish. Muvaffaqiyat ham, xato ham buyurtmalar keshini eskirtiradi — ro'yxat / tafsilotdagi
   * `rollback` maydoni yangilanadi (xatoda pul ko'chmagan — pul keshlari tegilmaydi).
   */
  const RollbackOrder = useMutation({
    mutationFn: ({
      orderId,
      targetStatus,
      reason,
    }: {
      orderId: string;
      targetStatus: RollbackTarget;
      /** Ega 2026-12-18 (BE #975): sabab majburiy — oyna tanlovi (`toRollbackReasonPayload`). */
      reason: RollbackReasonPayload;
    }) =>
      api
        .post(
          API_ENDPOINTS.ORDERS.ROLLBACK(orderId),
          { target_status: targetStatus, ...reason },
          {
            headers: { "Idempotency-Key": takeRollbackKey(orderId, targetStatus, reason) },
            // Gateway rollback'ni 60 s kutadi (BE #738) — brauzer undan oldin uzmasin, aks holda server javobi
            // (natija yoki aniq xato) o'rniga «javob kelmadi» bo'lardi.
            timeout: LONG_REQUEST_TIMEOUT_MS,
          },
        )
        .then((res) => res.data),
    onSuccess: (_data, { orderId, targetStatus, reason }) => {
      settleRollbackKey(orderId, targetStatus, reason);
      invalidateMoney();
    },
    onError: (error, { orderId, targetStatus, reason }) => {
      // 422 — kalit boshqa tanaga bog'langan: keyingi urinish yangi kalit bilan.
      if (classifyRollbackError(error).kind === "key_mismatch") settleRollbackKey(orderId, targetStatus, reason);
      void client.invalidateQueries({ queryKey: [orders] });
    },
  });

  /**
   * Bekorlarni jo'natish (kuryer → filial, filial menejeri → Bosh ofis): id'lar yoki `{ all: true }` — qo'lidagi hammasi
   * (`./sendToPost`). 2026-12-19 hodisasi: 50 tadan ko'p buyurtma gateway chegarasidan oshib «xato» berardi, server esa
   * ishni davom ettirardi, ro'yxat esa faqat muvaffaqiyatda yangilanardi. Endi brauzer gateway'dan (60 s) uzoqroq
   * kutadi, ro'yxatlar xatoda ham yangilanadi (natija noma'lum bo'lsa — 10 s dan keyin yana). Javobsizlikda umumiy
   * «Internet aloqasi yo'q» xabari o'rniga sahifa o'zi «natija tekshirilmoqda» deydi (`useSendToPostFlow`).
   */
  const SendToPost = useMutation({
    mutationKey: SEND_TO_POST_MUTATION_KEY,
    mutationFn: (target: SendToPostTarget) =>
      api
        .post(API_ENDPOINTS.POSTS.CANCEL, "all" in target ? { all: true } : { order_ids: target }, {
          timeout: LONG_REQUEST_TIMEOUT_MS,
          silentNetworkError: true,
        })
        .then((res) => toSendToPostResult(res.data)),
    onSuccess: ({ sentCount }) => void subtractUnsentCancelledCount(client, sentCount ?? 0),
    onSettled: (_data, error) =>
      refreshAfterAction(error, () => {
        void client.invalidateQueries({ queryKey: [orders] });
        // Rad etilgan (bekor) pochta yaratildi — «Pochta → Rad etilgan» ro'yxati va tab soni.
        void client.invalidateQueries({ queryKey: ["mails"] });
      }),
  });

  // Ega 2026-12-09: «Tasdiqlanmagan» tabi — bot buyurtmasini tasdiqlash (Elchi qabuliga) yoki bekor qilish.
  const MarketConfirmOrders = useMutation({
    mutationFn: (body: { order_ids: string[]; decision: MarketConfirmDecision }) =>
      api.post(API_ENDPOINTS.ORDERS.MARKET_CONFIRM, body).then((res) => parseMarketConfirmResults(res.data)),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: [orders] });
    },
  });

  const handoverCancelledOrders = useMutation({
    mutationFn: ({
      marketId,
      orderIds,
      authorizationToken,
      manualOverrides,
      selected,
      adminOverride,
    }: {
      marketId: string | number;
      orderIds: string[];
      authorizationToken?: string;
      manualOverrides?: Array<{ order_id: string; reason: string }>;
      /** Ro'yxatdan belgilab topshirildi (skan emas) — faqat iz (2026-12-08). */
      selected?: boolean;
      /** Faqat superadmin: market QR/PIN'isiz, yopiq ro'yxatdagi sabab bilan (2026-12-08). */
      adminOverride?: { reason: string; comment?: string };
    }) =>
      api
        .post(API_ENDPOINTS.ORDERS.MARKET_CANCELLED_HANDOVER(marketId), {
          order_ids: orderIds,
          ...(authorizationToken ? { authorization_token: authorizationToken } : {}),
          ...(manualOverrides?.length ? { manual_overrides: manualOverrides } : {}),
          ...(selected ? { selected: true } : {}),
          ...(adminOverride
            ? {
                admin_override: {
                  reason: adminOverride.reason,
                  ...(adminOverride.comment?.trim() ? { comment: adminOverride.comment.trim() } : {}),
                },
              }
            : {}),
        })
        .then((res) => res.data),
    onSuccess: () => {
      // `[orders]` bekor qilinganlar ro'yxati va tab sonini ham qamraydi (prefiks) — alohida yangilash ularni 2–3
      // marta so'rardi. SKAN = TOPSHIRISH: har skan alohida POST. Darhol — faqat «eskirgan» belgisi (tarmoqsiz:
      // boshqa sahifa ochilsa, yangisini so'raydi); ochiq ro'yxatlar esa ko'pi bilan `HANDOVER_REFRESH_INTERVAL_MS`
      // da bir marta va oxirgi skandan keyin albatta yangilanadi (sahifa topshirilganini o'zi ro'yxatdan
      // chiqaradi). Har skanda GET bo'lsa, backend'ning global per-IP limiti (60/daqiqa, HQ bitta IP) 429 berardi.
      void client.invalidateQueries({ queryKey: [orders], refetchType: "none" });
      if (handoverRefreshTimer !== undefined) return;
      handoverRefreshTimer = setTimeout(() => {
        handoverRefreshTimer = undefined;
        void client.refetchQueries({ queryKey: [orders], type: "active" });
      }, HANDOVER_REFRESH_INTERVAL_MS);
    },
  });

  const generateCancelledMarketQr = useMutation({
    mutationFn: (marketId: string | number) =>
      api.post(API_ENDPOINTS.ORDERS.MARKET_CANCELLED_QR(marketId)).then((res) => res.data),
  });

  const scanMarketCancelledQr = useMutation({
    mutationFn: (qrToken: string) =>
      api.post(API_ENDPOINTS.SCAN.MARKET_CANCELLED, { qr_token: qrToken }).then((res) => res.data),
  });

  // zkRab9M2 (BG6): QR o'rniga market ekranidagi 6 xonali kod — javob QR skani bilan bir xil (topshirish ruxsati).
  const verifyMarketCancelledPin = useMutation({
    mutationFn: ({ marketId, pin }: { marketId: string | number; pin: string }) =>
      api
        .post(API_ENDPOINTS.SCAN.MARKET_CANCELLED, { market_id: String(marketId), pin })
        .then((res) => res.data),
  });

  const CancelOrder = useMutation({
    mutationFn: ({
      orderId,
      data,
      headers,
    }: {
      orderId: string;
      data: CancelOrderPayload;
      /** Qo'shimcha sarlavhalar (ommaviy yopish — `X-Request-Source`); berilmasa so'rov avvalgidek. */
      headers?: OrderActionHeaders;
    }) =>
      toOrderActionBody(data).then((body) =>
        postCourierAction(orderId, "cancel", API_ENDPOINTS.ORDERS.CANCEL(orderId), body, headers),
      ),
    onSuccess: invalidateMoney,
    onError: refreshAfterUnknownOutcome,
  });

  const deleteOrder = useMutation({
    mutationFn: (orderId: string) =>
      api.delete(API_ENDPOINTS.ORDERS.BY_ID(orderId)).then((res) => res.data),
    onSuccess: () => {
      // Barcha orders cache ni yangilash
      client.invalidateQueries({ queryKey: [orders] });
    },
  });

  return {
    createReceiveOrder,
    createTransferBatch,
    useGetTodayOrders,
    useGetTodayOrdersByMarket,
    useIntakeProgress,
    useGetOrderById,
    useGetOrderCourier,
    useGetCourierOrderCounts,
    useCancelledMarkets,
    useCancelledOrdersByMarket,
    SendToPost,
    MarketConfirmOrders,
    generateCancelledMarketQr,
    scanMarketCancelledQr,
    verifyMarketCancelledPin,
    handoverCancelledOrders,
    RollbackOrder,
    updateNewOrder,
    deleteOrder,
    SellOrder,
    PartlySellOrder,
    CancelOrder,
    BulkOrderAction,
    useExtraCostApprovals,
    useAutoApprovedExtraCostApprovals,
    approveExtraCostApproval,
    rejectExtraCostApproval,
  };
};
