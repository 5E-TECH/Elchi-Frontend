/**
 * QAYTARISHDA «POSILKA HOZIR QAYERDA?» (BE #1106, `parcel_place`, 2026-12-26 EL-110850 hodisasi).
 *
 * Rollback `holder_*` ni o'zgartirmaydi: to'langan buyurtma «Bekor» ga qaytarilganda u oxirgi joyida (masalan,
 * sotgan filialda) qoladi, posilka esa aslida Bosh ofisda bo'lishi mumkin — u holda buyurtma HQ'ning «Marketga
 * topshirish» ro'yxatiga chiqmaydi (u faqat `holder_type = HQ` ni oladi). Shuning uchun «Bekor qilindi» ga
 * qaytarishda superadmin posilka joyini AYTADI:
 *   - `current` — joyi o'zgarmaydi (filialda / kuryerda, avvalgidek);
 *   - `hq` — posilka Bosh ofisda: buyurtma «Tezkor qabul» dagidek HQ'ga o'tadi va darhol marketga topshirish
 *     ro'yxatiga chiqadi (pulga tegmaydi).
 *
 * BE qoidasi: `hq` ni faqat superadmin tanlaydi (menejer / kuryer — 400 `SUPERADMIN_ONLY`: xodim posilkani o'z
 * qo'lidan «yozib» HQ'ga chiqara olmaydi, u faqat skan bilan qabulda ko'chadi), faqat `target_status = cancelled`
 * da. Shuning uchun savol faqat superadminga va faqat «Bekor qilish» tanlanganda chiqadi; posilka allaqachon
 * HQ'da bo'lsa — savol ma'nosiz, chiqmaydi.
 */
export const ROLLBACK_PARCEL_PLACES = ["current", "hq"] as const;
export type RollbackParcelPlace = (typeof ROLLBACK_PARCEL_PLACES)[number];

export type RollbackParcelHolderType = "HQ" | "BRANCH" | "COURIER" | "MARKET";

/** Posilkaning hozirgi joyi (buyurtma yozuvidan) — savoldagi «Filialda — …» / «Kuryerda — …» varianti uchun. */
export type RollbackParcelHolder = {
  type: RollbackParcelHolderType | null;
  branchId: string | null;
  courierId: string | null;
  /** Javobning o'zida kelgan nom (`branch` / `courier` obyekti shu id bilan bo'lsa). */
  branchName: string | null;
  courierName: string | null;
};

const HOLDER_TYPES: readonly RollbackParcelHolderType[] = ["HQ", "BRANCH", "COURIER", "MARKET"];

const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

/** `'0'` — tayinlanmagan kuryer sentineli (backend `normalizeCourierId`), id emas. */
const idOf = (value: unknown) => {
  const id = text(value);
  return id && id !== "0" ? id : null;
};

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** Obyekt shu id'ga tegishli bo'lsa — uning nomi (boshqa filial / kuryer nomini yolg'on ko'rsatmaslik uchun). */
const nameIfSame = (value: unknown, id: string | null) => {
  const item = record(value);
  if (!item || !id) return null;
  const itemId = idOf(item.id);
  if (itemId && itemId !== id) return null;
  return text(item.name) || null;
};

export const readRollbackParcelHolder = (order: unknown): RollbackParcelHolder => {
  const row = record(order) ?? {};
  const rawType = text(row.holder_type ?? row.holderType).toUpperCase();
  const type = (HOLDER_TYPES as readonly string[]).includes(rawType) ? (rawType as RollbackParcelHolderType) : null;
  const branchId = idOf(row.holder_branch_id ?? row.holderBranchId) ?? (type === "BRANCH" ? idOf(row.branch_id) : null);
  const courierId =
    idOf(row.holder_courier_id ?? row.holderCourierId) ?? (type === "COURIER" ? idOf(row.courier_id) : null);
  return {
    type,
    branchId,
    courierId,
    branchName: nameIfSame(row.holder_branch, branchId) ?? nameIfSame(row.branch, branchId),
    courierName: nameIfSame(row.holder_courier, courierId) ?? nameIfSame(row.courier, courierId),
  };
};

/**
 * Savol chiqadimi: superadmin, maqsad «Bekor qilindi» va posilka hali Bosh ofisda emas. Joyi noma'lum (eski yozuv,
 * maydon kelmagan) bo'lsa ham chiqadi — «hozirgi joyida» varianti nomsiz.
 */
export const needsRollbackParcelPlace = (params: {
  askParcelPlace: boolean;
  target: string;
  holder: RollbackParcelHolder;
}) => params.askParcelPlace && params.target === "cancelled" && params.holder.type !== "HQ";
