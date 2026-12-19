import { isAcceptedImage, prepareImage } from "./downscaleImage";

/**
 * ISBOT RASMINI SIQISH (2026-12-19, sekin internet rejasi 5-qadam). Kuryer sotish / bekor qilishda biriktirgan surat
 * (telefon kamerasi — 3–12 MB) asl holida ketardi: 64–128 kbit/s liniyada 120 s ichida atigi 0,9–1,8 MB sig'adi, ya'ni
 * amal «Server javob bermadi» bilan tugardi. Endi yuklashdan oldin uzun tomoni `PROOF_MAX_DIM` gacha kichraytirilib
 * JPEG qilinadi (~300–450 KB) — yuz, matn va chek raqamlari o'qiladi.
 *
 *  - video, PDF va boshqa fayl — o'zgarmaydi; kichik JPEG / PNG (≤ `PROOF_TARGET_BYTES`) ham;
 *  - HEIC / WebP (server qabul qilmaydi) brauzer ocha olsa JPEG bo'lib ketadi;
 *  - siqib bo'lmadi (buzuq fayl, xotira yetmadi), `PROOF_COMPRESS_TIMEOUT_MS` da tugamadi yoki natija asl fayldan katta —
 *    ASL fayl ketadi: siqish amalni to'smaydi.
 *
 * Katta surat (2026-12-19): 10 MB dan katta rasm (yangi telefonlarda 50–200 MP) ilgari tanlashning o'zida rad etilardi,
 * holbuki siqilsa u ham ~450 KB bo'ladi. Endi 30 MB gacha qabul qilinadi. Server asl holda 10 MB dan kattasini olmaydi,
 * shuning uchun bunday surat siqilmasa yuborilmaydi — `ProofImageTooHeavyError` (oynada aniq sabab).
 */
export const PROOF_MAX_DIM = 1600;
/** Maqsad hajm (taqiq emas): sifat shungacha, lekin `PROOF_QUALITY_STEPS` oxiridan past tushirilmaydi. */
export const PROOF_TARGET_BYTES = 450 * 1024;
export const PROOF_QUALITY_STEPS = [0.82, 0.74, 0.66] as const;
export const PROOF_COMPRESS_TIMEOUT_MS = 15_000;
/** Asl holida ketolmaydigan surat uchun: sekin telefonda 100+ MP ni ochish uzoqroq, taslim bo'lish esa — rad. */
export const PROOF_HEAVY_COMPRESS_TIMEOUT_MS = 45_000;

const MB = 1024 * 1024;
/** Server chegarasi (rasm) — asl holida ketadigan har qanday fayl uchun. */
export const PROOF_MAX_FILE_MB = 10;
/** Yuborishdan oldin siqiladigan surat uchun (`downscaleImage.ts` → `MAX_SOURCE_BYTES` bilan bir xil). */
export const PROOF_MAX_PHOTO_MB = 30;
/** Video bo'laklab yuklanadi va serverda siqiladi (`entities/orders/proofUpload.ts`). */
export const PROOF_MAX_VIDEO_MB = 80;
/** Bitta amalga (ega, 2026-12-20: «BeePost'dagidek»). */
export const PROOF_MAX_FILES = 5;
export const PROOF_MAX_TOTAL_MB = 120;

const isVideo = (file: File) => file.type.startsWith("video/");

/** Shu fayl uchun hajm chegarasi (MB): surat — 30, video — 80, qolgani — 10. */
export const proofSizeLimitMb = (file: File) =>
  isVideo(file) ? PROOF_MAX_VIDEO_MB : isAcceptedImage(file) ? PROOF_MAX_PHOTO_MB : PROOF_MAX_FILE_MB;
export const isProofFileTooLarge = (file: File) => file.size > proofSizeLimitMb(file) * MB;

export type ProofPickProblem =
  | { kind: "fileSize"; limitMb: number }
  | { kind: "totalSize" }
  | { kind: "count" };

const isSameFile = (a: File, b: File) =>
  a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/**
 * Tanlangan fayllarni ro'yxatga qo'shadi. Sig'maganlari tashlanadi (qolganlari qo'shiladi) va birinchi sabab qaytadi;
 * ikkinchi marta tanlangan o'sha fayl jimgina o'tkaziladi.
 */
export const addProofFiles = (
  current: readonly File[],
  picked: readonly File[],
): { files: File[]; problem: ProofPickProblem | null } => {
  const files = [...current];
  let problem: ProofPickProblem | null = null;
  for (const file of picked) {
    if (files.some((item) => isSameFile(item, file))) continue;
    const total = files.reduce((sum, item) => sum + item.size, file.size);
    const issue: ProofPickProblem | null = isProofFileTooLarge(file)
      ? { kind: "fileSize", limitMb: proofSizeLimitMb(file) }
      : files.length >= PROOF_MAX_FILES
        ? { kind: "count" }
        : total > PROOF_MAX_TOTAL_MB * MB
          ? { kind: "totalSize" }
          : null;
    if (issue) problem ??= issue;
    else files.push(file);
  }
  return { files, problem };
};

/** 10 MB dan katta surat siqilmadi (buzuq, xotira yetmadi, HEIC ochilmadi) — asl holida server ham olmaydi. */
export class ProofImageTooHeavyError extends Error {
  constructor() {
    super("Proof photo could not be compressed below the server limit");
    this.name = "ProofImageTooHeavyError";
  }
}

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

/**
 * Yuklashga tayyor isbot: siqilgan JPEG yoki (siqish kerak emas / bo'lmadi) asl fayl. Rad etiladigan yagona holat —
 * 10 MB dan katta surat siqilmadi (`ProofImageTooHeavyError`).
 */
export const compressProofImage = async (file: File): Promise<File> => {
  if (SERVER_IMAGE_TYPES.includes(file.type) && file.size <= PROOF_TARGET_BYTES) return file;
  const heavy = isAcceptedImage(file) && file.size > PROOF_MAX_FILE_MB * MB;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const original = new Promise<File>((resolve) => {
    timer = setTimeout(() => resolve(file), heavy ? PROOF_HEAVY_COMPRESS_TIMEOUT_MS : PROOF_COMPRESS_TIMEOUT_MS);
  });
  let result = file;
  try {
    result = await Promise.race([compress(file), original]);
  } catch {
    // Asl fayl — pastda: og'ir surat bo'lsa yuborilmaydi.
  } finally {
    clearTimeout(timer);
  }
  if (heavy && result === file) throw new ProofImageTooHeavyError();
  return result;
};
