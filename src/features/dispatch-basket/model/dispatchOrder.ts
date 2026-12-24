import {
  humanizeOrderStatus,
  normalizeOrderStatus,
  ORDER_STATUS_REGISTRY,
} from "../../../entities/order/model/statusRegistry";
import type { OrderStatus } from "../../../entities/order/types/order";

/**
 * Biriktirish savatidagi buyurtma — `GET orders/qr-code/:token` (skan) javobidan. `/dispatch` sahifasi va
 * `/scan/:token` dagi «Kuryerga biriktirish» bir xil shaklni savatga qo'yadi (avval `pages/dispatch/model`
 * da edi; savat qurilmada saqlangani uchun ikki sahifa uni shu yerdan oladi).
 */
export type DispatchOrder = {
  id: string;
  /** Skanerlangan token (takrorni aniqlash uchun). */
  token: string;
  market: string | null;
  name: string | null;
  phone: string | null;
  district: string | null;
  region: string | null;
  amount: number;
  /** Xom `where_deliver`: `address` / `home` — uygacha, `center` — markazgacha. */
  deliveryKind: DispatchDeliveryKind | null;
  /** Xom sana (ISO) — `formatDateTimeLocalized` uchun. */
  createdAt: string | null;
  status: string | null;
  /**
   * Buyurtma turgan filial — backend kuryer doirasi bilan AYNAN bir xil: `holder_branch_id ?? branch_id`
   * (logistics `assignOrdersToCourier`). SA/admin kuryer tanlovi shu filial kuryerlari bilan cheklanadi (staging
   * 2026-12-24). Ixtiyoriy: bu maydondan oldin qurilmada saqlangan savat yozuvida yo'q — noma'lum (`null`).
   */
  branchId?: string | null;
};

export type DispatchDeliveryKind = "home" | "center";

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
  value && typeof value === "object" ? (value as UnknownRecord) : {};

const text = (value: unknown): string | null => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
};

const unwrapOrderPayload = (payload: unknown) => {
  const source = asRecord(payload);
  const responseData = asRecord(source.data ?? source);
  const responsePayload = asRecord(responseData.data ?? responseData);
  return asRecord(responsePayload.order ?? responseData.order ?? responsePayload);
};

export const readDeliveryKind = (value: unknown): DispatchDeliveryKind | null => {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (raw === "address" || raw === "home") return "home";
  if (raw === "center") return "center";
  return null;
};

/** Skan javobidan ro'yxat qatori; buyurtma `id` si bo'lmasa — `null`. */
export const normalizeDispatchOrder = (payload: unknown, token: string): DispatchOrder | null => {
  const order = unwrapOrderPayload(payload);
  const id = text(order.id);
  if (!id) return null;

  const market = asRecord(order.market);
  const sender = asRecord(order.sender);
  const customer = asRecord(order.customer);
  const district = asRecord(order.district ?? customer.district);
  const region = asRecord(order.region ?? district.region ?? customer.region);

  return {
    id,
    token,
    market: text(market.name ?? sender.name),
    name: text(customer.fullName ?? customer.full_name ?? customer.name ?? order.customer_name ?? order.name),
    phone: text(customer.phone_number ?? customer.phone ?? order.phone_number ?? order.phone),
    district: text(district.name ?? order.district_name),
    region: text(region.name ?? order.region_name),
    amount: Number(order.total_price ?? 0) || 0,
    deliveryKind: readDeliveryKind(order.where_deliver ?? order.delivery_type ?? order.deliveryType),
    createdAt: text(order.createdAt ?? order.created_at ?? order.updatedAt ?? order.updated_at),
    status: text(order.status),
    branchId: text(order.holder_branch_id ?? asRecord(order.holder_branch).id ?? order.branch_id ?? asRecord(order.branch).id),
  };
};

const nullableText = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

/**
 * Qurilmadan o'qilgan (ishonchsiz) yozuv → buyurtma: majburiy maydonlar (`id`, `token`) bo'lmasa `null`,
 * qolgan maydon noto'g'ri turda bo'lsa — bo'sh qiymat (eski versiya yoki qo'lda o'zgartirilgan `localStorage`).
 */
export const sanitizeDispatchOrder = (value: unknown): DispatchOrder | null => {
  const source = asRecord(value);
  const id = typeof source.id === "string" && source.id.trim() ? source.id : null;
  const token = typeof source.token === "string" && source.token.trim() ? source.token : null;
  if (!id || !token) return null;
  const amount = typeof source.amount === "number" && Number.isFinite(source.amount) ? source.amount : 0;
  return {
    id,
    token,
    market: nullableText(source.market),
    name: nullableText(source.name),
    phone: nullableText(source.phone),
    district: nullableText(source.district),
    region: nullableText(source.region),
    amount,
    deliveryKind: source.deliveryKind === "home" || source.deliveryKind === "center" ? source.deliveryKind : null,
    createdAt: nullableText(source.createdAt),
    status: nullableText(source.status),
    branchId: nullableText(source.branchId),
  };
};

/**
 * KURYERGA BIRIKTIRISH MUMKIN BO'LGAN HOLAT — backend `assignOrdersToCourier` (logistics) bilan AYNAN bir xil: faqat
 * yangi, qabul qilingan yoki kutilayotgan buyurtma. Boshqa holatdagi buyurtma savatga qo'shilmaydi (Rizo e2e,
 * 2026-12-11: sotilgan №588 savatga jimgina tushib, server faqat «Biriktirish» bosilganda rad etardi).
 *
 *  - `sold` — sotilgan / to'langan («Sotilgan buyurtmani kuryerga biriktirib bo'lmaydi»);
 *  - `cancelled` — bekor qilingan / marketga qaytarilgan;
 *  - `other` — qolgani (yaratilgan, yo'lda, mijoz kutilmoqda, yopilgan, noma'lum yangi holat) — matnda holat nomi.
 * Holat kelmagan (bo'sh) javob — `null`: rad etilmaydi, biriktirishda server o'zi aytadi.
 */
export type DispatchStatusBlock = "sold" | "cancelled" | "other";

const DISPATCHABLE_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>(["new", "received", "waiting"]);
const SOLD_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>(["sold", "paid", "partly_paid"]);
const CANCELLED_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  "cancelled",
  "cancelled (sent)",
  "returned_to_market",
]);

export const getDispatchStatusBlock = (status: unknown): DispatchStatusBlock | null => {
  if (status === null || status === undefined || (typeof status === "string" && !status.trim())) return null;
  const normalized = normalizeOrderStatus(status);
  if (normalized && DISPATCHABLE_STATUSES.has(normalized)) return null;
  if (normalized && SOLD_STATUSES.has(normalized)) return "sold";
  if (normalized && CANCELLED_STATUSES.has(normalized)) return "cancelled";
  return "other";
};

/**
 * Rad etish matni uchun holat nomi: ma'lum holat — `status` nomlar fazosidagi kalit (`t(key, { ns: "status" })`),
 * noma'lum — o'qiladigan xom qiymat (`humanizeOrderStatus`).
 */
export const dispatchStatusLabel = (
  status: unknown,
  translateStatus: (labelKey: string) => string,
): string => {
  const normalized = normalizeOrderStatus(status);
  if (normalized) return translateStatus(ORDER_STATUS_REGISTRY[normalized].labelKey);
  return humanizeOrderStatus(status) ?? String(status ?? "");
};
