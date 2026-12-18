/**
 * SAYT SKANIDA DUBLIKAT (2026-12-17, ega shikoyati): qabul qilingan posilka qayta skanerlansa ekran «qo'shildi»
 * derdi — takror faqat ochiq ro'yxat ichida ushlanardi. Endi har skanda backend tekshiruvi
 * (`POST orders/external/check-duplicates`) chaqiriladi; bu fayl — uning javobini o'qish va qaror (sof funksiyalar).
 *
 * Ega qarorlari:
 *  - Q1: qabul qilingan buyurtma QR'i — ro'yxatga QO'SHILMAYDI;
 *  - Q2: shu mijoz (telefon) + shu mahsulot — «Ehtimoliy dublikat» ogohlantirishi, operator «Olib tashlash» bilan
 *    chiqaradi (bazada: yangi / qabul qilingan / yo'lda, oxirgi 7 kun; ro'yxatda — shu ochiq ro'yxat). Skanerlash =
 *    qabul (2026-12-18, `siteAccept.ts`) bo'lgach bunday qator o'zi qabulga KETMAYDI — operator «Olib tashlash» yoki
 *    «Baribir qabul qilish» ni tanlaydi;
 *  - Q3: bekor qilingan / qaytgan buyurtma QR'i — ogohlantiriladi va qatorga QO'SHILMAYDI. Bu qat'iy qoida (ega,
 *    2026-12-17): «har bir buyurtma boshdan oxirigacha yo olib berilishi yoki marketga qaytarilishi kerak» — eski QR
 *    arxivlanmaydi, shu QR bilan yangi buyurtma ochilmaydi.
 */
import type { SiteOrderPreview } from "./siteOrder";

export type SiteDuplicateVerdict = "ok" | "pending" | "received" | "cancelled" | "qr_taken";

export type SiteDuplicateMatch = {
  id: string;
  orderNumber: string;
  status: string;
  createdAt: string | null;
  receivedAt: string | null;
  receivedBy: string | null;
};

export type SitePhoneMatch = {
  id: string;
  orderNumber: string;
  status: string;
  createdAt: string | null;
  items: Array<{ name: string; quantity: number }>;
  sameProducts: boolean;
};

export type SiteDuplicateCheck = {
  key: string;
  verdict: SiteDuplicateVerdict;
  match: SiteDuplicateMatch | null;
  phoneMatches: SitePhoneMatch[];
};

const VERDICTS: readonly SiteDuplicateVerdict[] = ["ok", "pending", "received", "cancelled", "qr_taken"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const str = (value: unknown): string =>
  typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";

const orderNumberOf = (raw: Record<string, unknown>): string => str(raw.order_number) || `#${str(raw.id)}`;

const readMatch = (raw: unknown): SiteDuplicateMatch | null => {
  if (!isRecord(raw) || !str(raw.id)) return null;
  return {
    id: str(raw.id),
    orderNumber: orderNumberOf(raw),
    status: str(raw.status),
    createdAt: str(raw.created_at) || null,
    receivedAt: str(raw.received_at) || null,
    receivedBy: str(raw.received_by) || null,
  };
};

const readPhoneMatch = (raw: unknown): SitePhoneMatch | null => {
  if (!isRecord(raw) || !str(raw.id)) return null;
  const items = Array.isArray(raw.items)
    ? raw.items.flatMap((item) =>
        isRecord(item) && str(item.name) ? [{ name: str(item.name), quantity: Number(item.quantity) || 0 }] : [],
      )
    : [];
  return {
    id: str(raw.id),
    orderNumber: orderNumberOf(raw),
    status: str(raw.status),
    createdAt: str(raw.created_at) || null,
    items,
    sameProducts: raw.same_products === true,
  };
};

/** Backend javobi (`successRes` qobig'i bilan yoki usiz) → kalit bo'yicha tekshiruvlar. Noma'lum hukm — `ok`. */
export const parseSiteDuplicateChecks = (payload: unknown): Map<string, SiteDuplicateCheck> => {
  const out = new Map<string, SiteDuplicateCheck>();
  const body = isRecord(payload) && isRecord(payload.data) ? payload.data : payload;
  const items = isRecord(body) && Array.isArray(body.items) ? body.items : [];
  for (const raw of items) {
    if (!isRecord(raw) || !str(raw.key)) continue;
    const verdict = VERDICTS.includes(raw.verdict as SiteDuplicateVerdict) ? (raw.verdict as SiteDuplicateVerdict) : "ok";
    out.set(str(raw.key), {
      key: str(raw.key),
      verdict,
      match: readMatch(raw.match),
      phoneMatches: Array.isArray(raw.phone_matches)
        ? raw.phone_matches.flatMap((item) => {
            const match = readPhoneMatch(item);
            return match ? [match] : [];
          })
        : [],
    });
  }
  return out;
};

/** Telefonning milliy 9 raqami (`+998 90 111-22-33`, `0901112233`, `901112233` — bir xil); qisqasi — `null`. */
export const phoneKey = (phone: string): string | null => {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : null;
};

const productKey = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();

/** Ochiq ro'yxatda shu mijoz (telefon) va kamida bitta bir xil mahsulotli boshqa qator. */
export const findListDuplicate = (
  preview: SiteOrderPreview,
  rows: readonly SiteOrderPreview[],
): SiteOrderPreview | null => {
  const phone = phoneKey(preview.phone);
  if (!phone) return null;
  const names = new Set(preview.items.map((item) => productKey(item.name)).filter(Boolean));
  if (!names.size) return null;
  return (
    rows.find(
      (row) =>
        row.key !== preview.key &&
        phoneKey(row.phone) === phone &&
        row.items.some((item) => names.has(productKey(item.name))),
    ) ?? null
  );
};

/**
 * Skan natijasi bo'yicha qaror:
 *  - `block` — qatorga qo'shilmaydi (`reason` — qaysi xabar);
 *  - `add` — qo'shiladi; `pending` — bu buyurtma avval yaratilgan, qabul kutilmoqda; `possible` — ehtimoliy dublikat.
 */
export type SiteScanDecision =
  | { kind: "block"; reason: "received" | "cancelled" | "qr_taken"; match: SiteDuplicateMatch | null }
  | { kind: "add"; pending: SiteDuplicateMatch | null; possible: SitePhoneMatch | null };

export const decideSiteScan = (check: SiteDuplicateCheck | null | undefined): SiteScanDecision => {
  if (!check) return { kind: "add", pending: null, possible: null };
  if (check.verdict === "received" || check.verdict === "cancelled" || check.verdict === "qr_taken") {
    return { kind: "block", reason: check.verdict, match: check.match };
  }
  if (check.verdict === "pending") return { kind: "add", pending: check.match, possible: null };
  return { kind: "add", pending: null, possible: check.phoneMatches.find((match) => match.sameProducts) ?? null };
};
