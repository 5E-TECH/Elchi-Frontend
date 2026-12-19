import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_SOURCE_BYTES, PrepareImageError, type PreparedImage } from "./downscaleImage";

/**
 * Sekin internet rejasi 5-qadam (2026-12-19) — isbot surati yuklashdan oldin siqiladi; siqish hech qachon amalni
 * to'smaydi (xato, osilish, foydasiz natija — asl fayl). Haqiqiy kodlash brauzerda tekshirilgan (PR).
 */
const prepareImage = vi.hoisted(() => vi.fn());
vi.mock("./downscaleImage", async (original) => ({
  ...(await original<typeof import("./downscaleImage")>()),
  prepareImage,
}));

import {
  compressProofImage,
  addProofFiles,
  isProofFileTooLarge,
  PROOF_COMPRESS_TIMEOUT_MS,
  PROOF_HEAVY_COMPRESS_TIMEOUT_MS,
  PROOF_MAX_PHOTO_MB,
  PROOF_MAX_DIM,
  PROOF_QUALITY_STEPS,
  PROOF_TARGET_BYTES,
  ProofImageTooHeavyError,
} from "./compressProofImage";

const MB = 1024 * 1024;
const file = (name: string, type: string, size: number) => {
  const f = new File(["asl"], name, { type, lastModified: 1_700_000_000_000 });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
const prepared = (bytes: number): PreparedImage => ({
  media_type: "image/jpeg",
  data_base64: btoa("siqilgan"),
  preview: "",
  name: "IMG_1.jpg",
  bytes,
});

beforeEach(() => {
  prepareImage.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("compressProofImage", () => {
  it("⭐ 6 MB telefon surati → 1600 px, ~450 KB maqsadli JPEG fayl", async () => {
    prepareImage.mockResolvedValue(prepared(380 * 1024));
    const photo = file("IMG_1.JPG", "image/jpeg", 6 * MB);
    const result = await compressProofImage(photo);

    expect(prepareImage).toHaveBeenCalledWith(photo, {
      maxDim: PROOF_MAX_DIM,
      maxBytes: PROOF_TARGET_BYTES,
      qualities: PROOF_QUALITY_STEPS,
      allowOverLimit: true,
    });
    expect(result).toMatchObject({ name: "IMG_1.jpg", type: "image/jpeg", lastModified: photo.lastModified });
    expect(result.size).toBe("siqilgan".length);
  });

  it("kichik JPEG / PNG — tegilmaydi (dekodlash ham yo'q)", async () => {
    const small = file("chek.png", "image/png", PROOF_TARGET_BYTES);
    expect(await compressProofImage(small)).toBe(small);
    expect(prepareImage).not.toHaveBeenCalled();
  });

  it("kichik WebP — server qabul qilmaydi, JPEG bo'lib ketadi (hajmi katta bo'lsa ham)", async () => {
    prepareImage.mockResolvedValue(prepared(200 * 1024));
    expect((await compressProofImage(file("rasm.webp", "image/webp", 90 * 1024))).type).toBe("image/jpeg");
  });

  it("natija asl fayldan katta — asl fayl", async () => {
    prepareImage.mockResolvedValue(prepared(700 * 1024));
    const photo = file("a.jpg", "image/jpeg", 600 * 1024);
    expect(await compressProofImage(photo)).toBe(photo);
  });

  it.each([
    ["video.mp4", "video/mp4"],
    ["hujjat.pdf", "application/pdf"],
  ])("%s — o'zgarmaydi", async (name, type) => {
    prepareImage.mockRejectedValue(new PrepareImageError("unsupported"));
    const other = file(name, type, 8 * MB);
    expect(await compressProofImage(other)).toBe(other);
  });

  it("siqish yiqilsa yoki osilib qolsa — asl fayl ketadi", async () => {
    const photo = file("buzuq.jpg", "image/jpeg", 5 * MB);
    prepareImage.mockRejectedValueOnce(new PrepareImageError("decode_failed"));
    expect(await compressProofImage(photo)).toBe(photo);

    vi.useFakeTimers();
    prepareImage.mockReturnValueOnce(new Promise(() => undefined));
    const pending = compressProofImage(photo);
    await vi.advanceTimersByTimeAsync(PROOF_COMPRESS_TIMEOUT_MS);
    expect(await pending).toBe(photo);
  });

  it("⭐ 10 MB dan katta surat siqiladi; siqilmasa yuborilmaydi (server asl holda olmaydi) — aniq xato", async () => {
    const photo = file("IMG_200MP.jpg", "image/jpeg", 24 * MB);
    prepareImage.mockResolvedValueOnce(prepared(430 * 1024));
    expect((await compressProofImage(photo)).name).toBe("IMG_1.jpg");

    prepareImage.mockRejectedValueOnce(new PrepareImageError("decode_failed"));
    await expect(compressProofImage(photo)).rejects.toBeInstanceOf(ProofImageTooHeavyError);
  });

  it("katta suratga sekin telefonda ko'proq vaqt beriladi, osilib qolsa — baribir tugaydi", async () => {
    vi.useFakeTimers();
    prepareImage.mockReturnValueOnce(new Promise(() => undefined));
    const settled = vi.fn();
    const pending = compressProofImage(file("IMG.jpg", "image/jpeg", 24 * MB)).catch(settled);
    await vi.advanceTimersByTimeAsync(PROOF_COMPRESS_TIMEOUT_MS);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(PROOF_HEAVY_COMPRESS_TIMEOUT_MS - PROOF_COMPRESS_TIMEOUT_MS);
    await pending;
    expect(settled).toHaveBeenCalledWith(expect.any(ProofImageTooHeavyError));
  });
});

describe("hajm chegarasi — surat 30 MB, video 80 MB, qolgani 10 MB", () => {
  it("siqish chegarasi bilan bir xil", () => expect(PROOF_MAX_PHOTO_MB * MB).toBe(MAX_SOURCE_BYTES));

  it.each([
    ["IMG.jpg", "image/jpeg", 30, false],
    ["IMG.jpg", "image/jpeg", 30.1, true],
    ["IMG.heic", "", 20, false],
    ["video.mp4", "video/mp4", 80, false],
    ["video.mp4", "video/mp4", 81, true],
    ["hujjat.pdf", "application/pdf", 12, true],
    ["rasm.gif", "image/gif", 12, true],
  ])("%s (%s) %d MB — rad: %s", (name, type, size, tooLarge) => {
    expect(isProofFileTooLarge(file(name, type, size * MB))).toBe(tooLarge);
  });
});

describe("addProofFiles — 5 ta, jami 120 MB", () => {
  const photo = (index: number, sizeMb = 1) => file(`IMG_${index}.jpg`, "image/jpeg", sizeMb * MB);
  const names = (files: readonly File[]) => files.map((item) => item.name);

  it("qo'shadi; o'sha fayl ikkinchi marta tanlansa — takrorlanmaydi", () => {
    const first = photo(1);
    const { files, problem } = addProofFiles([first], [first, photo(2)]);
    expect(names(files)).toEqual(["IMG_1.jpg", "IMG_2.jpg"]);
    expect(problem).toBeNull();
  });

  it("beshtadan ortig'i — sababi bilan tashlanadi", () => {
    const { files, problem } = addProofFiles([photo(1)], [2, 3, 4, 5, 6, 7].map((index) => photo(index)));
    expect(names(files)).toEqual([1, 2, 3, 4, 5].map((index) => `IMG_${index}.jpg`));
    expect(problem).toEqual({ kind: "count" });
  });

  it("katta fayl tashlanadi, qolganlari qo'shiladi", () => {
    const { files, problem } = addProofFiles([], [file("katta.mp4", "video/mp4", 90 * MB), photo(1)]);
    expect(names(files)).toEqual(["IMG_1.jpg"]);
    expect(problem).toEqual({ kind: "fileSize", limitMb: 80 });
  });

  it("jami 120 MB dan oshsa — sig'magani tashlanadi", () => {
    const { files, problem } = addProofFiles(
      [file("1.mp4", "video/mp4", 80 * MB)],
      [file("2.mp4", "video/mp4", 50 * MB), file("3.mp4", "video/mp4", 40 * MB)],
    );
    expect(names(files)).toEqual(["1.mp4", "3.mp4"]);
    expect(problem).toEqual({ kind: "totalSize" });
  });
});
