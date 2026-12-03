/**
 * Tanlash ro'yxatlari (marketlar, kuryerlar, menejerlar, xodimlar, filiallar) uchun «to'liq ro'yxat» limiti.
 *
 * Backend (`LOOKUP_LIST_MAX_LIMIT`, identity `normalizeQuery` va branch-service) shu qiymatgacha bir sahifada
 * qaytaradi — ilgari 100 bilan kesardi, shuning uchun qidiruvli tanlash oynasida 101-market (masalan «To'lovlar →
 * Berilishi kerak») qidirilsa ham chiqmasdi. Ro'yxat ichida qidiruv qiladigan joy shu limit bilan so'rashi kerak;
 * juda katta ro'yxatlar (buyurtmalar, pochtalar, mijozlar) — server qidiruvi (`search`) va sahifalash bilan.
 */
export const FULL_LIST_LIMIT = 10_000;

/**
 * To'liq tanlash ro'yxatlari (marketlar, kuryerlar, menejerlar, filiallar, foydalanuvchilar — `limit:
 * FULL_LIST_LIMIT`) keshi muddati. Ular kam o'zgaradi, lekin har sahifa / oyna ochilganda chaqiriladi: sukut (30 s)
 * bilan har ochilishda qayta yuklanardi (prod Worker loglari, 2026-12-03: `markets?…limit=10000` ~540, `couriers`
 * ~350, `branches` ~140 so'rov / kun; filiallar ro'yxati median 563 ms). O'zgartiruvchi amallar (yaratish, tahrir,
 * o'chirish) shu ro'yxatlarni o'zi eskirtiradi (`invalidateQueries`), shuning uchun yangi yozuv darhol ko'rinadi;
 * bu muddat faqat BOSHQA foydalanuvchi o'zgartirgan holatga taalluqli.
 */
export const REFERENCE_LIST_STALE_MS = 5 * 60_000;

/**
 * `useQuery` ga qo'shiladigan kesh sozlamasi: so'rov to'liq ro'yxat bo'lsa (`limit >= FULL_LIST_LIMIT`) —
 * `staleTime: REFERENCE_LIST_STALE_MS`, aks holda bo'sh obyekt (sahifalangan boshqaruv ro'yxatlari sukutdagidek
 * yangilanadi). ⚠️ Bo'sh obyekt — `staleTime: undefined` emas: u QueryClient sukutini (30 s) 0 ga almashtirardi.
 */
export const referenceListQueryOptions = (params?: unknown): { staleTime?: number } => {
  const limit = Number((params as { limit?: unknown } | null | undefined)?.limit);
  return Number.isFinite(limit) && limit >= FULL_LIST_LIMIT ? { staleTime: REFERENCE_LIST_STALE_MS } : {};
};
