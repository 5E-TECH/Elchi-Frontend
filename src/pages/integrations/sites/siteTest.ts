import {
  readPath,
  toSitePreview,
  unwrapSiteOrders,
  type SiteFieldMapping,
  type SiteOrderPreview,
} from "../../new_orders/sites/model/siteOrder";

/**
 * «ULANISHNI TEKSHIRISH» — 3 qadamli sinov mantig'i (sof funksiyalar, oyna `SiteTestDialog` shundan o'qiydi).
 *
 *   1. Kirish   — `POST integrations/:id/healthcheck` (kalit / login ishlayaptimi);
 *   2. QR       — `POST integrations/:slug/search-by-qr`: haqiqiy QR bo'yicha buyurtma va Elchi uni qanday o'qidi;
 *   3. Status   — `POST integrations/:id/status-test` («Kutilmoqda» — buyurtmani yopmaydigan xavfsiz status).
 */

export type StepState = "idle" | "running" | "ok" | "fail" | "skip";

/** Majburiy maydonlar — backend qabulda ularsiz buyurtma yaratmaydi (id — status shu bilan qaytadi). */
export const QR_REQUIRED: ReadonlyArray<keyof SiteFieldMapping> = [
  "id_field",
  "phone_field",
  "district_code_field",
  "total_price_field",
];

const isBlank = (value: unknown) =>
  value === undefined || value === null || (typeof value === "string" && !value.trim());

export type QrCheck =
  | { state: "notFound" }
  | {
      state: "found";
      preview: SiteOrderPreview;
      /** Javobda topilmagan majburiy maydonlar (xarita kaliti). */
      missing: Array<keyof SiteFieldMapping>;
      /** Javobdagi buyurtmalar soni (odatda 1). */
      count: number;
    };

/**
 * Sayt javobini Elchi qanday o'qishini ko'rsatadi — skan sahifasi bilan AYNI qoida (`unwrapSiteOrders`,
 * `toSitePreview`): sinovda ko'rgan narsa qabulda ham shunday bo'ladi.
 */
export const readQrCheck = (payload: unknown, mapping: SiteFieldMapping, qr: string): QrCheck => {
  const orders = unwrapSiteOrders(payload, mapping);
  if (!orders.length) return { state: "notFound" };
  const raw = orders[0];
  return {
    state: "found",
    preview: toSitePreview(raw, mapping, qr),
    missing: QR_REQUIRED.filter((key) => isBlank(readPath(raw, mapping[key]))),
    count: orders.length,
  };
};

/** QR qadami natijasi: buyurtma topildi va majburiy maydonlar to'liq — o'tdi. */
export const qrStepState = (check: QrCheck | null): StepState => {
  if (!check) return "idle";
  return check.state === "found" && check.missing.length === 0 ? "ok" : "fail";
};

/**
 * Oyna pastki tugmasi: status yuborish yoqilgan, lekin 3-qadam yiqilgan — sayt status yuborish O'CHIQ holda
 * saqlanadi (navbatda xato yig'ilmasin); aks holda oddiy «Saqlash».
 */
export type TestOutcome = "save" | "save-sync-off";

export const testOutcome = (input: { syncEnabled: boolean; statusStep: StepState }): TestOutcome =>
  input.syncEnabled && input.statusStep === "fail" ? "save-sync-off" : "save";

/** Mahsulotlar qatori: «Futbolka × 2, Shapka × 1». */
export const itemsLine = (items: SiteOrderPreview["items"]): string =>
  items.map((item) => `${item.name} × ${item.quantity}`).join(", ");
