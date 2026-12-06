import type { TFunction } from "i18next";
import { carrierDocsUrl, carrierPublicBaseUrl } from "./carrierLinks";

/**
 * Kompaniyaga yuboriladigan tayyor matnlar (Telegram / xat) — nusxalash tugmalari uchun. Yo'llar backend hujjati
 * bilan bir xil (`docs/public/CARRIER_API.md` §10, Courier API): `POST /auth/token`, `POST /qrorder/find`,
 * `POST /orderstatus/update { order_id, status }` (12 — yetkazdi, 7 — qaytardi, 1 — yetkazilmoqda).
 */

/** «Natija yuborish» bo'limi — natija kelmayotgan kompaniya dasturchisiga (ogohlantirishdagi tugma). */
export const resultSectionText = (t: TFunction): string =>
  t("carriers.copy.resultSection", { base: carrierPublicBaseUrl(), docs: carrierDocsUrl() });

/** Hujjat oynasidagi «Telegram matni» — kalitsiz. */
export const courierApiTelegramText = (t: TFunction): string =>
  t("carriers.copy.docsMessage", { base: carrierPublicBaseUrl(), docs: carrierDocsUrl() });

/** Kalit oynasidagi «Telegram uchun matn» — manzil, login, parol (kalit), hujjat va 3 qadam bitta xabarda. */
export const keyTelegramText = (
  t: TFunction,
  data: { name: string; login: string; apiKey: string },
): string =>
  t("carriers.copy.keyMessage", {
    name: data.name,
    base: carrierPublicBaseUrl(),
    login: data.login,
    key: data.apiKey,
    docs: carrierDocsUrl(),
  });
