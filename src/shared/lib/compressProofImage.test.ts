import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrepareImageError, type PreparedImage } from "./downscaleImage";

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
  PROOF_COMPRESS_TIMEOUT_MS,
  PROOF_MAX_DIM,
  PROOF_QUALITY_STEPS,
  PROOF_TARGET_BYTES,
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
});
