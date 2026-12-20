/** Backend `formatOrderNumber`: «EL-» + (id + 100000) — deterministik, id'dan hosil qilinadi (migratsiyasiz). */
export const ORDER_NUMBER_OFFSET = 100_000;

/**
 * Ichki id'dan ko'rinadigan raqam («81» → «EL-100081») — javobda faqat id bo'lgan buyurtma uchun (bog'liq buyurtma,
 * xato ro'yxatlari, skan xabarlari). Butun musbat son bo'lmasa (masalan raqamning o'zi kelgan) — o'zgarishsiz.
 */
export const orderNumberFromId = (id: string | number): string => {
  const numeric = typeof id === "number" ? id : /^\d+$/u.test(id.trim()) ? Number(id.trim()) : Number.NaN;
  return Number.isSafeInteger(numeric) && numeric > 0 ? `EL-${numeric + ORDER_NUMBER_OFFSET}` : String(id).trim();
};

/**
 * Ekrandagi ko'rinishi: «№EL-100081» — yorliq va chekdagi raqam bilan bir xil. Ichki «№81» ko'rsatilmaydi: xodim
 * qo'lidagi posilkani ekrandagi qator bilan raqamidan topadi.
 */
export const formatOrderIdRef = (id: string | number): string => `№${orderNumberFromId(id)}`;
