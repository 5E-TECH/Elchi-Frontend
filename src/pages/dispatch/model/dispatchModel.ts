import type { TFunction } from "i18next";
import {
  dispatchStatusLabel,
  getDispatchStatusBlock,
  type DispatchOrder,
} from "../../../features/dispatch-basket";
import { readBackendRejection } from "../../../shared/lib/backendReason";
import { digitsContain } from "../../../shared/lib/searchMatch";
import { getBackendErrorMessage } from "../../scan/lib/scanResource";
import { formatOrderIdRef, orderNumberFromId } from "../../../shared/lib/orderNumber";

/**
 * «Kuryerga biriktirish» (`/dispatch`) — sof yordamchilar: skanerlangan buyurtma va kuryer javoblarini
 * tozalash, ko'rsatkichlar, kuryer qidiruvi, xato matni. Sahifa holati `../index.tsx` da.
 */

// Savatdagi buyurtma va uni skan javobidan tozalash — `features/dispatch-basket` da (savat qurilmada saqlanadi,
// `/scan/:token` ham ishlatadi); bu yerda eski importlar uchun qayta eksport.
export { normalizeDispatchOrder, readDeliveryKind } from "../../../features/dispatch-basket";
export type { DispatchDeliveryKind, DispatchOrder } from "../../../features/dispatch-basket";

/** `GET /couriers` elementi (identity: `name`, `phone_number`, `region`). */
export type DispatchCourier = {
  id: string;
  name: string;
  phone: string | null;
  region: string | null;
};

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
  value && typeof value === "object" ? (value as UnknownRecord) : {};

const text = (value: unknown): string | null => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
};

/** Ro'yxat javobining turli shakllari (`{ data: { items } }`, `{ data: [] }` …). */
export const extractList = (payload: unknown): unknown[] => {
  const source = asRecord(payload);
  const data = asRecord(source.data);

  if (Array.isArray(payload)) return payload;
  if (Array.isArray(data.data)) return data.data;
  if (Array.isArray(source.data)) return source.data;
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.couriers)) return data.couriers;
  if (Array.isArray(data.rows)) return data.rows;
  if (Array.isArray(data.results)) return data.results;
  if (Array.isArray(source.items)) return source.items;
  if (Array.isArray(source.couriers)) return source.couriers;
  if (Array.isArray(source.rows)) return source.rows;
  if (Array.isArray(source.results)) return source.results;
  return [];
};

export const normalizeCourier = (value: unknown): DispatchCourier | null => {
  const item = asRecord(value);
  const user = asRecord(
    item.user ?? item.employee ?? item.courier ?? item.identity_user ?? item.identityUser ?? item.profile ?? item,
  );
  const id = text(user.id ?? item.user_id ?? item.userId ?? item.courier_id ?? item.courierId ?? item.id);
  const phone = text(user.phone_number ?? user.phone ?? item.phone_number ?? item.phone);
  const name = text(
    user.fullName ?? user.full_name ?? user.name ?? user.username ?? item.fullName ?? item.full_name ?? item.name ?? item.username,
  ) ?? phone;

  if (!id || !name) return null;

  const region = asRecord(user.region ?? item.region);
  return { id, name, phone, region: text(region.name ?? user.region_name ?? item.region_name) };
};

export const extractCouriers = (payload: unknown): DispatchCourier[] =>
  extractList(payload)
    .map(normalizeCourier)
    .filter((courier): courier is DispatchCourier => courier !== null);

export type DispatchStats = {
  total: number;
  selected: number;
  selectedAmount: number;
  home: number;
  homeAmount: number;
  center: number;
  centerAmount: number;
};

/** Ko'rsatkichlar: tanlangan, uygacha, markazgacha (xom `where_deliver` bo'yicha — tarjima matni emas). */
export const getDispatchStats = (
  orders: readonly DispatchOrder[],
  selectedIds: ReadonlySet<string>,
): DispatchStats =>
  orders.reduce<DispatchStats>(
    (stats, order) => {
      stats.total += 1;
      if (selectedIds.has(order.id)) {
        stats.selected += 1;
        stats.selectedAmount += order.amount;
      }
      if (order.deliveryKind === "home") {
        stats.home += 1;
        stats.homeAmount += order.amount;
      } else if (order.deliveryKind === "center") {
        stats.center += 1;
        stats.centerAmount += order.amount;
      }
      return stats;
    },
    { total: 0, selected: 0, selectedAmount: 0, home: 0, homeAmount: 0, center: 0, centerAmount: 0 },
  );

/**
 * Tanlangan buyurtmalar qaysi filialda (SA/admin kuryer tanlovi uchun, staging 2026-12-24): backend kuryerni AYNAN
 * buyurtmalar filialining COURIER a'zosidan qabul qiladi (`holder_branch_id ?? branch_id`, HQ'dagi buyurtma — HQ
 * kuryeri), aralash filial — 400. `unknown` — filiali noma'lum buyurtma bor (eski savat yozuvi): tanlov cheklanmaydi,
 * tekshiruvni server qiladi.
 */
export type DispatchBranchScope =
  | { kind: "none" }
  | { kind: "single"; branchId: string }
  | { kind: "mixed"; branchIds: string[] }
  | { kind: "unknown" };

export const getDispatchBranchScope = (orders: readonly Pick<DispatchOrder, "branchId">[]): DispatchBranchScope => {
  if (orders.length === 0) return { kind: "none" };
  const ids = new Set<string>();
  let unknown = false;
  for (const order of orders) {
    if (order.branchId) ids.add(order.branchId);
    else unknown = true;
  }
  if (ids.size > 1) return { kind: "mixed", branchIds: [...ids] };
  if (unknown || ids.size === 0) return { kind: "unknown" };
  return { kind: "single", branchId: [...ids][0] };
};

/**
 * Kuryer qidiruvi (yuklangan ≤ 100 ta ichida): ism yoki telefon (raqamlar bo'yicha ham). Telefon raqamlari
 * faqat so'rovning o'zi raqam bo'lsa solishtiriladi: aks holda «Kuryer 2» dagi «2» deyarli hamma telefonga
 * to'g'ri kelib, ro'yxat toraymasdi.
 */
export const filterCouriers = (couriers: readonly DispatchCourier[], query: string): DispatchCourier[] => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...couriers];
  return couriers.filter((courier) => {
    if (courier.name.toLocaleLowerCase().includes(needle)) return true;
    if (!courier.phone) return false;
    if (courier.phone.toLocaleLowerCase().includes(needle)) return true;
    return digitsContain(courier.phone, needle, 1);
  });
};

/**
 * «{filial} filialining …» uchun filial nomi: oxiridagi «filiali» / «filial» so'zi olib tashlanadi
 * («Urgut filiali» → «Urgut», «Toshkent HQ» → o'zgarmaydi). Bo'sh — `null`.
 */
export const getBranchStem = (branchName: string | null | undefined): string | null => {
  const stem = String(branchName ?? "")
    .trim()
    .replace(/\s+filial(i)?$/i, "")
    .trim();
  return stem || null;
};

type BackendOrderError = {
  order_id?: string | number;
  orderId?: string | number;
  id?: string | number;
  token?: string;
  message?: string;
  error?: string;
};

/** Biriktirish xatosi: buyurtmalar bo'yicha xatolar ro'yxati («10241: …; 10242: …») yoki backend matni. */
export const getDispatchErrorMessage = (error: unknown, fallback: string) => {
  const responseData = asRecord((error as { response?: { data?: unknown } } | null)?.response?.data);
  const errors = responseData.errors ?? responseData.failed ?? responseData.items;

  if (Array.isArray(errors) && errors.length) {
    return errors
      .map((item: BackendOrderError) => {
        const orderLabel = item.order_id ?? item.orderId ?? item.id ?? item.token ?? "—";
        const message = item.message ?? item.error ?? fallback;
        return `${orderLabel}: ${message}`;
      })
      .join("; ");
  }

  return getBackendErrorMessage(error) ?? fallback;
};

/** Endi biriktirib bo'lmaydigan savat buyurtmasi: holati, `deleted` (topilmadi) yoki `other_branch`. */
export type StaleDispatchOrder = { id: string; status: string };

/**
 * ESKIRGAN SAVAT: savat qurilmada 12 soat turadi — shu orada buyurtma sotilgan, yopilgan yoki boshqa filialga ketgan
 * bo'lishi mumkin. Backend ularning hammasini bitta rad javobida aytadi (`orders_not_assignable`, `details.order_ids`
 * va shu tartibda `details.statuses`) — sahifa ularni savatdan o'zi chiqaradi. Boshqa xato yoki eski backend — `[]`.
 */
export const readStaleDispatchOrders = (error: unknown): StaleDispatchOrder[] => {
  const { reason, details } = readBackendRejection(error);
  if (reason !== "orders_not_assignable" || !Array.isArray(details.order_ids)) return [];
  const statuses: unknown[] = Array.isArray(details.statuses) ? details.statuses : [];
  return details.order_ids.map((id, index) => ({ id: String(id), status: String(statuses[index] ?? "") }));
};

/** Izohda ko'pi bilan shuncha buyurtma sababi bilan sanaladi, qolgani — «yana N ta». */
const STALE_ORDERS_SHOWN = 5;

/** «№588 — Sotildi; №589 — Yopilgan; yana 3 ta» (`t` — `dispatch` va `status` yuklangan tarjimachi). */
export const describeStaleDispatchOrders = (t: TFunction, orders: readonly StaleDispatchOrder[]): string => {
  const parts = orders.slice(0, STALE_ORDERS_SHOWN).map(({ id, status }) => {
    const label =
      status === "deleted"
        ? t("dispatch:assign.droppedDeleted")
        : status === "other_branch"
          ? t("dispatch:assign.droppedOtherBranch")
          : dispatchStatusLabel(status, (labelKey) => t(labelKey, { ns: "status" }));
    return label ? `${formatOrderIdRef(id)} — ${label}` : formatOrderIdRef(id);
  });
  const rest = orders.length - parts.length;
  return [...parts, ...(rest > 0 ? [t("dispatch:assign.droppedMore", { count: rest })] : [])].join("; ");
};

/**
 * Skan paytidagi holat tekshiruvi (Rizo e2e, 2026-12-11): kuryerga biriktirib bo'lmaydigan buyurtma (sotilgan,
 * bekor qilingan, yo'lda …) savatga qo'shilmaydi — sababi aniq o'zbekcha matn bilan («№588 — sotilgan buyurtmani
 * kuryerga biriktirib bo'lmaydi»). Qoida — backend bilan bir xil (`getDispatchStatusBlock`). `null` — qo'shsa bo'ladi.
 * `t` — `dispatch` va `status` nomlar fazolari yuklangan tarjimachi.
 */
export const getDispatchStatusRejection = (
  t: TFunction,
  order: Pick<DispatchOrder, "id" | "status">,
): string | null => {
  const block = getDispatchStatusBlock(order.status);
  if (!block) return null;
  if (block === "sold") return t("dispatch:scanErrors.statusSold", { id: orderNumberFromId(order.id) });
  if (block === "cancelled") return t("dispatch:scanErrors.statusCancelled", { id: orderNumberFromId(order.id) });
  return t("dispatch:scanErrors.statusOther", {
    id: orderNumberFromId(order.id),
    status: dispatchStatusLabel(order.status, (labelKey) => t(labelKey, { ns: "status" })),
  });
};
