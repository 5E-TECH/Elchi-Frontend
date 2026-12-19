import { getErrorStatus, isNetworkKindError } from "./errorKind";

/**
 * NATIJASI NOMA'LUM AMAL (2026-12-19 hodisasi). Ko'p buyurtmali pochta amalida gateway yoki brauzer kutishni to'xtatadi,
 * server esa ishni davom ettiradi: foydalanuvchi «xato» ko'rib qayta bosardi, ro'yxat esa eski holatda qolardi.
 *
 * Noma'lum deb olinadi: javob umuman kelmadi (tarmoq / vaqt) yoki oraliq qatlam kutishni to'xtatdi — 502 / 504
 * (`data.reason: upstream_timeout`) va Cloudflare 522 / 524. Server o'zi qaytargan xato (400, 403, 409, 500) — natija aniq.
 */
const GATEWAY_GAVE_UP = new Set([502, 504, 522, 524]);

export const isOutcomeUnknown = (error: unknown): boolean => {
  const status = getErrorStatus(error);
  return status === undefined ? isNetworkKindError(error) : GATEWAY_GAVE_UP.has(status);
};

/** Natija noma'lum bo'lsa ro'yxatlar qayta so'raladigan vaqt: server ishni orqada tugatib oladi. */
export const LATE_RESULT_REFRESH_MS = 10_000;

/**
 * Amal tugagach (muvaffaqiyat yoki xato) ro'yxatlarni yangilaydi; natija noma'lum bo'lsa — yana bir marta
 * {@link LATE_RESULT_REFRESH_MS} dan keyin. `onSettled` ichida chaqiriladi.
 */
export const refreshAfterAction = (error: unknown, refresh: () => void): void => {
  refresh();
  if (error && isOutcomeUnknown(error)) setTimeout(refresh, LATE_RESULT_REFRESH_MS);
};
