/**
 * MIJOZGA KO'RINADIGAN BUYURTMA RAQAMI (rwAy8Qyk). Backend har buyurtma javobida (`enrichOrders`) `order_number`
 * beradi — «EL-» + (id + 100000), masalan id 81 → «EL-100081». Yorliq va chekda shu raqam chiqadi
 * (`features/print-receipts`), shuning uchun ro'yxat va tafsilot ham shuni ko'rsatadi — yorliqdagi raqamni qator bilan
 * moslab bo'ladi. Ichki `id` havolalarda (`/orders/edit/:id`) va API'da qoladi.
 *
 * `order_number` yo'q yoki bo'sh (eski / boyitilmagan javob) — zaxira ichki `id`.
 */

type OrderNumberSource = { id: string | number; order_number?: unknown } | null | undefined;

/** «EL-100081» (oldidagi «#» / «№» olib tashlanadi); zaxira — `id`. Nusxalashda shu matn ketadi. */
export const orderNumberOf = (order: OrderNumberSource, fallbackId?: string | number): string => {
  const raw = order?.order_number;
  const value = typeof raw === "string" ? raw.trim().replace(/^[#№]\s*/u, "") : "";
  if (value) return value;
  return String(order?.id ?? fallbackId ?? "");
};

/** Ekrandagi ko'rinishi: «№EL-100081» (zaxira «№81»). */
export const formatOrderRef = (order: OrderNumberSource, fallbackId?: string | number): string =>
  `№${orderNumberOf(order, fallbackId)}`;

/** Backend `formatOrderNumber`: «EL-» + (id + 100000) — deterministik, id'dan hosil qilinadi (migratsiyasiz). */
const ORDER_NUMBER_OFFSET = 100_000;
const ORDER_NUMBER_SEARCH = /^[#№]?\s*EL[-\s]?(\d{6,15})$/iu;

/**
 * Ichki id'dan ko'rinadigan raqam («81» → «EL-100081») — javobda faqat id bo'lgan bog'liq buyurtma uchun (masalan
 * qisman sotuvning asosiy buyurtmasi, `parent_order_id`). Butun musbat son bo'lmasa — id o'zi (o'zgarishsiz).
 */
export const orderNumberFromId = (id: string | number): string => {
  const numeric = typeof id === "number" ? id : /^\d+$/u.test(id.trim()) ? Number(id.trim()) : Number.NaN;
  return Number.isSafeInteger(numeric) && numeric > 0 ? `EL-${numeric + ORDER_NUMBER_OFFSET}` : String(id).trim();
};

/** Ko'rinadigan raqam («EL-100081», «#EL-100081», «№EL-100081», «el 100081») bo'lsa — uning ichki id'si, aks holda `null`. */
export const orderIdFromSearch = (search: string): string | null => {
  const match = ORDER_NUMBER_SEARCH.exec(search.trim());
  if (!match) return null;
  const id = Number(match[1]) - ORDER_NUMBER_OFFSET;
  return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
};

/**
 * Ro'yxat qidiruvi (`search`) matni. Ega qarori (2026-10-25): «EL-…» bilan — FAQAT buyurtma ID bo'yicha, «EL-» siz —
 * ID va mijozning ikkala telefoni bo'yicha. Qoidani backend bajaradi (FoCaUF10: «EL-N» → id = N − 100000, mijoz
 * qidiruvisiz), shuning uchun ko'rinadigan raqam kanonik «EL-N» ko'rinishida (oldidagi «#» / «№» va bo'shliqsiz)
 * o'zgarmay yuboriladi. Boshqa matn o'zgarmaydi.
 */
export const toOrderSearchTerm = (search: string): string => {
  const match = ORDER_NUMBER_SEARCH.exec(search.trim());
  return match && orderIdFromSearch(search) ? `EL-${match[1]}` : search;
};

/** Ko'rinadigan raqam shakli (6–8 xona, 0 bilan boshlanmaydi) — backend `VISIBLE_ORDER_NUMBER_DIGITS` bilan bir xil. */
const VISIBLE_ORDER_NUMBER_DIGITS = /^[1-9]\d{5,7}$/u;

/**
 * «Raqam bo'yicha aniq» qadaladigan buyurtma id'si (ega 2026-12-19: «EL-» yozish shart emas). Foydalanuvchi faqat
 * ko'rinadigan raqamni ko'radi (yorliq, chek, ro'yxat), shuning uchun «100653» — EL-100653, ya'ni id 653 (ilgari ichki
 * id 100653 deb olinardi — prod'da u BOSHQA buyurtma, EL-200653). «EL-…» — o'sha raqam; ko'rinadigan raqam shaklida
 * bo'lmagan sof raqam («653») — ichki id. Aks holda `null`.
 */
export const exactOrderIdFromSearch = (search: string): string | null => {
  const text = search.trim();
  const fromEl = orderIdFromSearch(text);
  if (fromEl) return fromEl;
  if (!/^\d{1,12}$/u.test(text)) return null;
  if (VISIBLE_ORDER_NUMBER_DIGITS.test(text)) {
    const id = Number(text) - ORDER_NUMBER_OFFSET;
    if (id > 0) return String(id);
  }
  return text;
};
