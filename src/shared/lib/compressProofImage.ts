import { prepareImage } from "./downscaleImage";

/**
 * ISBOT RASMINI SIQISH (2026-12-19, sekin internet rejasi 5-qadam). Kuryer sotish / bekor qilishda biriktirgan surat
 * (telefon kamerasi — 3–10 MB) asl holida ketardi: 64–128 kbit/s liniyada 120 s ichida atigi 0,9–1,8 MB sig'adi, ya'ni
 * amal «Server javob bermadi» bilan tugardi. Endi yuklashdan oldin uzun tomoni `PROOF_MAX_DIM` gacha kichraytirilib
 * JPEG qilinadi (~300–450 KB) — yuz, matn va chek raqamlari o'qiladi.
 *
 *  - video, PDF va boshqa fayl — o'zgarmaydi; kichik JPEG / PNG (≤ `PROOF_TARGET_BYTES`) ham;
 *  - HEIC / WebP (server qabul qilmaydi) brauzer ocha olsa JPEG bo'lib ketadi;
 *  - siqib bo'lmadi (buzuq fayl, xotira yetmadi), `PROOF_COMPRESS_TIMEOUT_MS` da tugamadi yoki natija asl fayldan katta —
 *    ASL fayl ketadi: siqish hech qachon amalni to'smaydi.
 */
export const PROOF_MAX_DIM = 1600;
/** Maqsad hajm (taqiq emas): sifat shungacha, lekin `PROOF_QUALITY_STEPS` oxiridan past tushirilmaydi. */
export const PROOF_TARGET_BYTES = 450 * 1024;
export const PROOF_QUALITY_STEPS = [0.82, 0.74, 0.66] as const;
export const PROOF_COMPRESS_TIMEOUT_MS = 15_000;

/** Server qabul qiladigan rasm turlari — faqat shular asl holida ketishi mumkin. */
const SERVER_IMAGE_TYPES = ["image/jpeg", "image/png"];

const toFile = (base64: string, name: string, type: string, lastModified: number) =>
  new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], name, { type, lastModified });

const compress = async (file: File): Promise<File> => {
  const prepared = await prepareImage(file, {
    maxDim: PROOF_MAX_DIM,
    maxBytes: PROOF_TARGET_BYTES,
    qualities: PROOF_QUALITY_STEPS,
    allowOverLimit: true,
  });
  if (prepared.bytes >= file.size && SERVER_IMAGE_TYPES.includes(file.type)) return file;
  return toFile(prepared.data_base64, prepared.name, prepared.media_type, file.lastModified);
};

/** Yuklashga tayyor isbot: siqilgan JPEG yoki (siqish kerak emas / bo'lmadi) asl fayl. Hech qachon rad etilmaydi. */
export const compressProofImage = async (file: File): Promise<File> => {
  if (SERVER_IMAGE_TYPES.includes(file.type) && file.size <= PROOF_TARGET_BYTES) return file;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const original = new Promise<File>((resolve) => {
    timer = setTimeout(() => resolve(file), PROOF_COMPRESS_TIMEOUT_MS);
  });
  try {
    return await Promise.race([compress(file), original]);
  } catch {
    return file;
  } finally {
    clearTimeout(timer);
  }
};
