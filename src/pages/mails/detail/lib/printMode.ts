import type { MailDetailPost, PostOrder } from "../../../../entities/mails";
import {
  printOrderReceipts,
  printPackageReceipt,
  type ReceiptPackageSource,
  type ReceiptPrintResult,
  type ReceiptRecipientBranchSource,
} from "../../../../features/print-receipts";

/**
 * Pochta tafsilotidagi chop etish usullari (menyu — `ui/printOptions.tsx`), hammasi `features/print-receipts` orqali
 * (HJ5sLHiz, maket `tizim-receipts`, TZ F10):
 *   `browser`      — buyurtma cheklari, termal 100×60, brauzer chop etish oynasi;
 *   `pdf_100x60`   — o'shalar PDF'da (yangi oyna, bloklansa — yuklab olinadi);
 *   `a4`           — A4 varaq, 12 tadan (ofis printeri);
 *   `post_receipt` — pochta cheki (qop uchun, termal 100×60) — buyurtmalar emas, pochtaning o'zi.
 * `PostOrder` chek modeliga to'g'ridan-to'g'ri beriladi: mahsulot nomi yo'q bo'lsa model o'zi «Mahsulot» deydi,
 * `order_number` (BE-1) kelsa «№EL-…», kelmasa «№{id}».
 */
export type PrintMode = "browser" | "pdf_100x60" | "a4" | "post_receipt";
export type OrderPrintMode = Exclude<PrintMode, "post_receipt">;

export const printOrders = (
  mode: OrderPrintMode,
  orders: ReadonlyArray<PostOrder>,
): Promise<ReceiptPrintResult> =>
  printOrderReceipts(orders, {
    sheet: mode === "a4" ? "a4" : "thermal",
    output: mode === "pdf_100x60" ? "pdf" : "browser",
  });

const filledText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;

/**
 * sZxxo98G — filial o'tkazmasining qabul qiluvchisi: filial (nomi, o'z raqami) va faol menejeri (ismi, raqami). Chekda —
 * menejer raqami, yo'q bo'lsa filialniki (ega 2026-12-11, `printReceiptPackage`). Yo'q — `undefined` (qator chiqmaydi).
 */
const recipientBranchOf = (
  branch: MailDetailPost["recipient_branch"],
): ReceiptRecipientBranchSource | undefined =>
  branch
    ? {
        name: filledText(branch.name),
        phone_number: filledText(branch.phone_number),
        manager: branch.manager
          ? {
              name: filledText(branch.manager.name),
              phone_number: filledText(branch.manager.phone_number),
            }
          : null,
      }
    : undefined;

/**
 * Pochta → pochta cheki manbasi (TZ F8): №{post.id}, vaqt, «Qayerdan» — `post.branch` (BE-2, kelmasa qator yo'q),
 * «Qayerga» — pochta viloyati, «Buyurtmalar» — pochtadagi qatorlar soni, kuryer yoki (kuryersiz filial o'tkazmasida)
 * qabul qiluvchi filial menejeri — `post.recipient_branch` (sZxxo98G), QR — `post.qr_code_token`. Summa yo'q (ega
 * 2026-12-11: «umumiy summa kerak emas»).
 */
export const toPostReceiptSource = (input: {
  postId: string;
  post?: MailDetailPost | null;
  orders: ReadonlyArray<PostOrder>;
  /**
   * Buyurtmalar soni qatorlarsiz ma'lum bo'lsa (jo'natish javobidagi `destination_posts[].orders_count`, ega
   * 2026-12-11) — shu son; aks holda `orders.length`.
   */
  ordersCount?: number | null;
  /** Zaxiralar (eski backendda `post` meta'si yo'q): ro'yxat qatoridagi viloyat, sana, kuryer. */
  regionName?: string | null;
  createdAt?: string | null;
  courier?: { name?: string | null; phone_number?: string | null } | null;
}): ReceiptPackageSource => {
  const { post, orders } = input;
  return {
    kind: "post",
    id: post?.id ?? input.postId,
    token: post?.qr_code_token ?? null,
    createdAt: post?.createdAt ?? input.createdAt ?? null,
    from: post?.branch?.name ?? null,
    to:
      post?.region?.name ??
      input.regionName ??
      orders[0]?.district?.region?.name ??
      orders[0]?.region?.name ??
      null,
    ordersCount: input.ordersCount ?? orders.length,
    courier: post?.courier ?? input.courier ?? null,
    recipientBranch: recipientBranchOf(post?.recipient_branch),
  };
};

/**
 * «Pochta cheki» menyu bandi va eski pochtadagi «Chekni qayta chiqarish» (ega qarori 2026-11-15, BeePost kabi):
 * faqat pochta cheki (termal 100×60, brauzer), buyurtma cheklarisiz.
 */
export const printPostReceipt = (source: ReceiptPackageSource): Promise<ReceiptPrintResult> =>
  printPackageReceipt(source, { sheet: "thermal", output: "browser" });
