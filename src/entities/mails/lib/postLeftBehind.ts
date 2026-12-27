/**
 * BOSH OFIS POCHTASINI JO'NATISH — TANLOV VA QOLDIQ (Trello ZQ5cb1KC, 1-bosqich, ega 2026-12-26).
 *
 * Backend `libs/common/src/logistics/hq-dispatch-selection.ts` bilan bir xil: har tanlangan buyurtma qanday
 * tanlangani (`scanned_order_ids` — QR skan, `manual_order_ids` — EL raqami qo'lda), skansiz tanlov faqat superadminga
 * (`unscanned_reason` bilan), pochtada tanlanmay qolgan HAR BIRI sabab bilan (`left_behind`). Buzilsa server butun
 * so'rovni rad etadi — hech narsa jo'natilmaydi.
 */

/**
 * Qoldirish sabablari. ⚠️ Ro'yxat egadan hali YAKUNIY tasdiqlanmagan (2026-12-26) — o'zgarsa shu yerda, matnlari
 * `locales/{uz,ru,en}/mails.json` → `detailPage.dispatchCheck.reasons` da (va backenddagi ro'yxatda).
 */
export const POST_LEFT_BEHIND_REASONS = ["not_found", "damaged", "next_bag", "other"] as const;
export type PostLeftBehindReason = (typeof POST_LEFT_BEHIND_REASONS)[number];

/** «Boshqa» izohi va superadmin sababining eng qisqa uzunligi (backend bilan bir xil). */
export const POST_DISPATCH_REASON_MIN_LENGTH = 3;
export const POST_DISPATCH_REASON_MAX_LENGTH = 500;

export const isPostLeftBehindReason = (value: unknown): value is PostLeftBehindReason =>
  typeof value === "string" && (POST_LEFT_BEHIND_REASONS as readonly string[]).includes(value);

/** Tanlov / qoldiq qoidasi buzilganda server javobidagi `data.reason` (hammasida `details.order_ids`). */
export const HQ_DISPATCH_SELECTION_REJECTIONS: ReadonlySet<string> = new Set([
  "unscanned_selection_forbidden",
  "unscanned_reason_required",
  "left_behind_reason_required",
  "post_orders_changed",
]);

/** Jo'natish so'rovidagi tanlov ma'lumoti (Bosh ofis jo'natishi). */
export interface HqDispatchSelection {
  scannedOrderIds: string[];
  manualOrderIds: string[];
  /** Skansiz tanlanganlar sababi (faqat superadmin). */
  unscannedReason?: string | null;
  /** Pochtada qoladiganlar — sabab bilan. Qoldiq yo'q bo'lsa `null`. */
  leftBehind?: { orderIds: string[]; reason: PostLeftBehindReason; note?: string | null } | null;
}

/** So'rov tanasi (snake_case). */
export const toHqDispatchSelectionBody = (selection: HqDispatchSelection | null | undefined) =>
  selection
    ? {
        scanned_order_ids: selection.scannedOrderIds,
        manual_order_ids: selection.manualOrderIds,
        ...(selection.unscannedReason ? { unscanned_reason: selection.unscannedReason } : {}),
        ...(selection.leftBehind
          ? {
              left_behind: {
                order_ids: selection.leftBehind.orderIds,
                reason: selection.leftBehind.reason,
                ...(selection.leftBehind.note ? { note: selection.leftBehind.note } : {}),
              },
            }
          : {}),
      }
    : {};

/**
 * `GET post/orders/:id` (Bosh ofis «Yangi» pochtasi): jo'natishda sabab bilan qoldirilgan buyurtma. Buyurtma keyin
 * jo'natilsa (holati o'zgaradi) — kelmaydi.
 */
export interface PostLeftBehindInfo {
  order_id: string;
  reason: PostLeftBehindReason | null;
  reason_label?: string | null;
  note?: string | null;
  /** Shu qoldiq davridagi birinchi qoldirilgan vaqt — «N kundan beri». */
  first_left_at: string;
  last_left_at?: string | null;
  times?: number | null;
  left_by?: string | null;
  post_id?: string | null;
}
