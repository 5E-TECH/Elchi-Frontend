import { AxiosError, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { getActionErrorMessage } from "./actionError";
import { ProofImageTooHeavyError } from "./compressProofImage";
import { ProofUploadCancelledError, ProofUploadInterruptedError } from "./proofUploadErrors";

const FALLBACK = "Amalni bajarib bo'lmadi";

const httpError = (status: number, data: unknown) =>
  new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    data,
  } as AxiosResponse);

/** fix3 FE-ORD-02 — rad javobining sababi foydalanuvchiga ko'rinadi. */
describe("getActionErrorMessage", () => {
  it("backend xabari ko'rsatiladi", () => {
    expect(
      getActionErrorMessage(
        httpError(400, { message: "Uyga yetkaziladigan buyurtmalarda qo'shimcha xarajat yozish mumkin emas" }),
        FALLBACK,
      ),
    ).toBe("Uyga yetkaziladigan buyurtmalarda qo'shimcha xarajat yozish mumkin emas");
    expect(getActionErrorMessage(httpError(400, { message: ["a", "b"] }), FALLBACK)).toBe("a, b");
  });

  it("xabarsiz javob — fallback (axios'ning inglizcha matni emas)", () => {
    expect(getActionErrorMessage(httpError(500, {}), FALLBACK)).toBe(FALLBACK);
  });

  it("javob kelmagan (tarmoq) — null: global 'Tarmoq xatosi' allaqachon chiqqan", () => {
    expect(getActionErrorMessage(new AxiosError("Network Error", "ERR_NETWORK"), FALLBACK)).toBeNull();
    expect(getActionErrorMessage(new AxiosError("timeout", "ECONNABORTED"), FALLBACK)).toBeNull();
  });

  it("idempotent kuryer amali (retryIdempotent) javobsiz — oynada «natija noma'lum, qayta yuborish xavfsiz»", () => {
    const config = { retryIdempotent: true, headers: {} } as never;
    const expected = i18n.t("common:actionOutcomeUnknown");
    expect(expected).not.toBe("common:actionOutcomeUnknown");
    expect(getActionErrorMessage(new AxiosError("Network Error", "ERR_NETWORK", config), FALLBACK)).toBe(expected);
    expect(getActionErrorMessage(new AxiosError("timeout", "ECONNABORTED", config), FALLBACK)).toBe(expected);
    // Bekor qilingan va server javob bergan — avvalgidek.
    expect(getActionErrorMessage(new AxiosError("canceled", "ERR_CANCELED", config), FALLBACK)).toBe(FALLBACK);
  });

  it("bekor qilingan so'rov va axios bo'lmagan xato — fallback", () => {
    expect(getActionErrorMessage(new AxiosError("canceled", "ERR_CANCELED"), FALLBACK)).toBe(FALLBACK);
    expect(getActionErrorMessage(new Error("Proof file upload did not return a key"), FALLBACK)).toBe(FALLBACK);
  });

  it("katta surat siqilmadi — nima qilish kerakligi yoziladi", () => {
    expect(getActionErrorMessage(new ProofImageTooHeavyError(), FALLBACK)).toMatch(/^Rasm juda katta, uni kichraytirib bo'lmadi/);
    expect(getActionErrorMessage(new ProofUploadInterruptedError(), FALLBACK)).toMatch(/to'xtagan joyidan davom etadi/);
    expect(getActionErrorMessage(new ProofUploadCancelledError(), FALLBACK)).toMatch(/^Yuklash to'xtatildi/);
  });
});
