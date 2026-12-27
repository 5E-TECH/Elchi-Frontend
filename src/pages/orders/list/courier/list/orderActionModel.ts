import i18n from "../../../../../i18n";
import { ORDER_STATUS_NS, ORDER_STATUS_REGISTRY } from "../../../../../entities/order";
import { ROLLBACK_TARGET_STATUS, type RollbackTarget } from "../../../../../entities/orders/rollbackTarget";
import { notify } from "../../../../../shared/lib/notify";
import { orderNumberFromId } from "../../../../../shared/lib/orderNumber";

/**
 * BUYURTMA AMALLARI OYNALARI (sotish, qisman sotish, bekor qilish, qaytarish) — umumiy model.
 *
 * Oynalar uch joyda ochiladi: kuryer ro'yxati, menejer ro'yxati va buyurtma tafsiloti. Har joy
 * buyurtmani o'z shaklida beradi (kuryer qatorida `product` obyekti bor, admin qatorida faqat
 * `product_id`, hamkor posilkasida ikkalasi ham `null`), shuning uchun tur — faqat oyna o'qiydigan
 * maydonlar, hammasi ixtiyoriy (kelmasa «—»).
 */

/**
 * Maket varianti: `courier` — `courier-orders-*-dialog` (bosh harfli avatar, yashil «Sotish»,
 * qisman sotishda ikki ustun 780 px); `manager` — `manager-orders-*-dialog` (ikonkali mijoz bloki,
 * ko'k «Sotish», bitta ustun 560 px, sarlavha «Buyurtmani sotish»).
 */
export type OrderActionVariant = "courier" | "manager";

export type ActionOrderItem = {
  id: string;
  quantity: number;
  /**
   * Katalogdagi mahsulot. Ro'yxat javoblari har xil keladi: kuryer ro'yxatida
   * `product` obyekti bor, admin ro'yxatida faqat `product_id`, hamkor
   * (BeePost) posilkalarida esa ikkalasi ham `null` — nom `product_name` da.
   */
  product?: { name?: string | null; image_url?: string | null; id?: string | null } | null;
  product_id?: string | null;
  product_name?: string | null;
};

export type ActionOrder = {
  id: string;
  status?: string | null;
  total_price?: number | string | null;
  where_deliver?: string | null;
  /**
   * `extra_cost_requires_approval: false` — tasdiqsiz market (2KisY7DL, QoYyRl6S): xarajat darhol yoziladi, «market
   * tasdig'idan o'tadi» yozuvi yo'q. `extra_cost_enabled: false` — market xarajatni yopgan: maydon yo'q, so'rovda 0.
   */
  market?: {
    name?: string | null;
    expense_proof_conditions?: string[] | null;
    extra_cost_requires_approval?: boolean | null;
    extra_cost_enabled?: boolean | null;
    /** `true` — xarajatni Pochta qoplaydi (ega 2026-12-24): market tasdig'i so'ralmaydi. */
    extra_cost_paid_by_post?: boolean | null;
  } | null;
  customer?: { name?: string | null; phone_number?: string | null } | null;
  district?: { name?: string | null } | null;
  /** Ro'yxat qatoridan keladi; oynada o'qilmaydi (qisman sotish `items` bo'yicha hisoblaydi). */
  region?: { name?: string | null } | null;
  created_at?: string | null;
  product_quantity?: number | null;
  items?: ActionOrderItem[] | null;
  sell_requires_media?: boolean;
  cancel_requires_media?: boolean;
  /**
   * Almashtirish (lQjt6sKP, `readOrderReplacement`): eski buyurtma id'si va holati. Eski mahsulot hali olinmagan
   * bo'lsa sotish oynasida «Eski mahsulotni oldim» tasdig'i shart (backend usiz 400 qaytaradi).
   */
  replacement_of_order_id?: string | number | null;
  replacement_state?: string | null;
  old_item_collected_at?: string | null;
  /**
   * Serverdagi kutilayotgan qo'shimcha xarajat so'rovi (GykuOz8f) — xom qiymat, `null` ham (so'rov yo'q). Oyna
   * «allaqachon yuborilgan» ogohlantirishini shundan oladi (`getActivePendingApproval`); maydon umuman bo'lmasa
   * (skaner javobi) — shu qurilmadagi ishora.
   */
  pending_extra_cost_approval?: unknown;
  /**
   * Hamkor (tashqi) buyurtma id'si. Bor bo'lsa backend qo'shimcha xarajatni kechiktirilgan rejimda yozmaydi (eski
   * replay yo'li: 202, buyurtma `waiting` da qoladi) — oynadagi ogohlantirish shunga qarab (`isExtraCostReplayOrder`).
   */
  external_id?: string | null;
  /**
   * Posilka joyi (BE #1106, qaytarish oynasidagi «Posilka hozir qayerda?» — `readRollbackParcelHolder`). Ro'yxat
   * qatorlarida to'liq yozuv keladi; tafsilotda `buildActionOrder` o'tkazadi. Xom qiymat — o'quvchi tekshiradi.
   */
  holder_type?: unknown;
  holder_branch_id?: unknown;
  holder_courier_id?: unknown;
  branch_id?: unknown;
  courier_id?: unknown;
  branch?: unknown;
  courier?: unknown;
};

/** Xarajat market tasdig'idan o'tadimi. Pochta qoplasa — yo'q (market puli ketmaydi). Maydon kelmasa — ha. */
export const isExtraCostApprovalRequired = (market: ActionOrder["market"]): boolean =>
  market?.extra_cost_paid_by_post !== true && market?.extra_cost_requires_approval !== false;

/** Faqat raqamlar (pul maydoni qiymati) → son; bo'sh — 0. */
export const toAmount = (digits: string) => Number(digits) || 0;

/** Yetkazish turi yorlig'i kaliti (`orders` ns): «Uygacha» / «Markazgacha»; noma'lum — `null`. */
export const getDeliveryLabelKey = (whereDeliver: unknown): string | null => {
  const value = typeof whereDeliver === "string" ? whereDeliver.trim() : "";
  if (value === "address") return "deliveryToHome";
  if (value === "center") return "deliveryToCenter";
  return null;
};

/** Mijoz ismining bosh harflari (avatar): «Laylo Hasanova» → «LH». */
export const getInitials = (name?: string | null) =>
  (name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "—";

export type OrderActionKind = "sell" | "partly_sell" | "cancel" | "rollback";

const DONE_TITLE_KEYS: Record<OrderActionKind, string> = {
  sell: "orderSoldTitle",
  partly_sell: "orderPartlySoldTitle",
  cancel: "orderCancelledTitle",
  rollback: "orderRestoredTitle",
};

/**
 * Amal bajarildi — qisqa xabar (`tizim-feedback` 01: sarlavha — nima bo'ldi, izoh — qaysi
 * buyurtma). Market tasdig'iga tushgan amal bu yerga kelmaydi: u oynada «Market tasdig'i
 * kutilmoqda» bo'lib qoladi.
 */
export const notifyOrderActionDone = (
  kind: OrderActionKind,
  order: { id: string; customer?: { name?: string | null } | null } | null | undefined,
) => {
  if (!order) return;
  const name = order.customer?.name?.trim();
  notify.success(i18n.t(`orders:${DONE_TITLE_KEYS[kind]}`), {
    description: name
      ? i18n.t("orders:orderActionDoneDescription", { id: orderNumberFromId(order.id), name })
      : i18n.t("orders:orderNumberShort", { id: orderNumberFromId(order.id) }),
  });
};

/**
 * Muvaffaqiyatli qaytarish javobidagi hisob-kitob izohlari (BE #738 superadmin daftar teskarisi va D1 kuryer krediti):
 * `"Order WAITING holatiga qaytarildi. Kuryer filialga topshirgan N so'm …. Filialga N so'm …"` — birinchi (texnik)
 * gapdan keyingilari. Izoh yo'q yoki shakl boshqacha — `null`.
 */
export const getRollbackResultNotes = (response: unknown): string | null => {
  const message = (response as { message?: unknown } | null | undefined)?.message;
  if (typeof message !== "string") return null;
  const match = /^Order \S+ holatiga qaytarildi\.\s*(.+)$/s.exec(message.trim());
  const notes = match?.[1]?.trim();
  return notes ? notes : null;
};

/**
 * Qaytarish bajarildi — sarlavha maqsad holat bilan («Buyurtma «Kutilmoqda» holatiga qaytarildi»; oynadagi «… holatiga
 * qaytariladi» jumlasi bilan bir xil), izoh — server hisob-kitob izohi (kuryer / filial krediti, market qarzi) yoki
 * qaysi buyurtma.
 */
export const notifyRollbackDone = (
  order: { id: string; customer?: { name?: string | null } | null } | null | undefined,
  target: RollbackTarget,
  response?: unknown,
) => {
  if (!order) return;
  const status = i18n.t(ORDER_STATUS_REGISTRY[ROLLBACK_TARGET_STATUS[target]].labelKey, { ns: ORDER_STATUS_NS });
  const notes = getRollbackResultNotes(response);
  const name = order.customer?.name?.trim();
  const reference = name
    ? i18n.t("orders:orderActionDoneDescription", { id: orderNumberFromId(order.id), name })
    : i18n.t("orders:orderNumberShort", { id: orderNumberFromId(order.id) });
  notify.success(i18n.t("orders:orderRolledBackTitle", { status }), {
    description: notes ? `${reference}. ${notes}` : reference,
    ...(notes ? { duration: 10_000 } : {}),
  });
};
