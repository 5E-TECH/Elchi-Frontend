import { parseUzbekPhone } from "../../../shared/lib/formatPhone";
import { digitsContain, PHONE_MATCH_MIN_DIGITS, searchDigitKeys } from "../../../shared/lib/searchMatch";

/**
 * QIDIRUV NATIJASIDA QAYSI TELEFON KO'RSATILADI (ega 2026-12-19): buyurtma mijozning QO'SHIMCHA raqami (yoki
 * buyurtmaning o'z `extra_number` i — chekda shu chiqadi) bo'yicha topilgan bo'lsa, natijada o'sha raqam ko'rinsin
 * va belgilansin — aks holda foydalanuvchi asosiy raqamni ko'rib, nega shu buyurtma chiqqanini tushunmaydi.
 *
 * Qoida backend qidiruvi bilan bir xil (raqamlar bo'yicha, 4+ raqam): asosiy telefon mos kelsa — u; mos kelmasa va
 * qo'shimcha raqamlardan biri mos kelsa — o'sha (`extra: true`); aks holda asosiy telefon (ism / raqam bo'yicha
 * topilgan).
 */
export type OrderSearchPhoneSource = {
  extra_number?: string | null;
  customer?: { phone_number?: string | null; extra_number?: string | null } | null;
};

export type OrderSearchPhone = { phone: string | null; extra: boolean };

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

export const orderSearchPhone = (order: OrderSearchPhoneSource, query: string): OrderSearchPhone => {
  const primary = text(order.customer?.phone_number);
  const hasKey = searchDigitKeys(query).some((key) => key.length >= PHONE_MATCH_MIN_DIGITS);
  if (!hasKey || (primary && digitsContain(primary, query))) return { phone: primary, extra: false };
  // Buyurtmaning o'z raqami birinchi (chekdagi), keyin mijoz yozuvidagisi.
  for (const candidate of [text(order.extra_number), text(order.customer?.extra_number)]) {
    if (candidate && digitsContain(candidate, query)) return { phone: candidate, extra: true };
  }
  return { phone: primary, extra: false };
};

/**
 * QO'NG'IROQ UCHUN RAQAMLAR (ega 2026-12-19: «mijozda 2 ta nomer bo'lsa qaysiga tel qilishni so'rasin — kuryer yoki
 * menejer istaganiga tel qiladi, bittasi ko'tarmasa ikkinchisiga»). Tartib: asosiy telefon, buyurtmaning o'z
 * qo'shimcha raqami (chekda shu chiqadi), mijoz yozuvidagi qo'shimcha raqam. Bir xil raqam (yozilishi boshqacha —
 * «+998 90…» / «90…» — bo'lsa ham) bir marta.
 */
export type CustomerPhoneSource = {
  extra_number?: unknown;
  customer?: { phone_number?: unknown; extra_number?: unknown } | null;
};

export type CustomerCallPhone = { phone: string; extra: boolean };

const phoneKey = (phone: string): string => parseUzbekPhone(phone) ?? phone.replace(/\D/g, "");

export const customerCallPhones = (order: CustomerPhoneSource): CustomerCallPhone[] => {
  const seen = new Set<string>();
  const phones: CustomerCallPhone[] = [];
  const add = (value: unknown, extra: boolean) => {
    const phone = text(value);
    if (!phone) return;
    const key = phoneKey(phone);
    if (!key || seen.has(key)) return;
    seen.add(key);
    phones.push({ phone, extra });
  };
  add(order.customer?.phone_number, false);
  add(order.extra_number, true);
  add(order.customer?.extra_number, true);
  return phones;
};
