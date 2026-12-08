/**
 * QO'LDA DAFTAR YOZUVI (GtAoqHlk) — manba turlari va payload.
 * ⚠️ Payload AYNAN `{ amount, source_type, comment }` (gateway DTO
 * `forbidNonWhitelisted`); summa ishorali — kirim +, chiqim −.
 *
 * Ega 2026-12-07: «Maosh» chipi endi daftar yozuvi EMAS — superadmin tanlagan xodimga BANK orqali maosh to'lovi
 * (`POST finance/salaries/pay`, `entities/salary`). Backend qo'lda `source_type: "salary"` yozuvini 400 bilan rad
 * etadi: `buildManualEntryPayload` faqat `LedgerEntrySource` qabul qiladi va «salary» ni hech qachon yubormaydi.
 */

/** Oynadagi chiplar — maket tartibida (`superadmin-balance-entry-dialog`). «Maosh» — faqat superadmin. */
export const MANUAL_ENTRY_SOURCES = ["manual_expense", "manual_income", "bills", "salary", "correction"] as const;
export type ManualEntrySource = (typeof MANUAL_ENTRY_SOURCES)[number];

/** «Maosh» chipi — bank orqali maosh to'lovi (daftar yozuvi emas). */
export const SALARY_SOURCE = "salary" satisfies ManualEntrySource;

/** Daftarga (`POST finance/financial-balance/entries`) yoziladigan manbalar — «Maosh»siz. */
export type LedgerEntrySource = Exclude<ManualEntrySource, typeof SALARY_SOURCE>;

export const isLedgerEntrySource = (source: ManualEntrySource): source is LedgerEntrySource =>
  source !== SALARY_SOURCE;

/** Rol bo'yicha chiplar: «Maosh» (bank to'lovi) faqat superadmin'da — backend `method: "bank"` ni faqat unga ochadi. */
export const manualEntrySourcesFor = (role: string | null | undefined): readonly ManualEntrySource[] =>
  role === "superadmin" ? MANUAL_ENTRY_SOURCES : MANUAL_ENTRY_SOURCES.filter(isLedgerEntrySource);

/** Chip matnlari — maket (`superadmin-balance-entry-dialog`): «Tuzatish», «(rollback)» siz. */
export const SOURCE_LABEL_KEYS: Record<ManualEntrySource, string> = {
  manual_expense: "v2Balance.sources.manual_expense",
  manual_income: "v2Balance.sources.manual_income",
  bills: "v2Balance.sources.bills",
  salary: "v2Balance.sources.salary",
  correction: "v2Balance.sources.correction",
};

/** Tuzatishdan boshqa turlarning ishorasi qat'iy (maosh to'lovi — chiqim, «Balansga ta'siri» uchun). */
export const FIXED_DIRECTION: Partial<Record<ManualEntrySource, 1 | -1>> = {
  manual_income: 1,
  manual_expense: -1,
  bills: -1,
  salary: -1,
};

export const MIN_COMMENT_LENGTH = 3;
export const MAX_AMOUNT = 10_000_000_000;

export const newEntryKey = () =>
  typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export const buildManualEntryPayload = (
  source: LedgerEntrySource,
  amount: number,
  direction: 1 | -1,
  comment: string,
) => {
  // Tip himoyasidan tashqari (JS chaqiruvi) ham: maosh daftarga qo'lda yozilmaydi.
  if (!isLedgerEntrySource(source)) throw new Error("salary is paid via finance/salaries/pay, not the ledger");
  return {
    amount: Math.abs(amount) * (FIXED_DIRECTION[source] ?? direction),
    source_type: source,
    comment: comment.trim(),
  };
};
