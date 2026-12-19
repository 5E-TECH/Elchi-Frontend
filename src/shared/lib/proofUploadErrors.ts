/** Urinishlar tugadi: internet uzildi yoki server javob bermadi. Yuborilgan bo'laklar serverda — davom etadi. */
export class ProofUploadInterruptedError extends Error {
  constructor() {
    super("Proof upload interrupted");
    this.name = "ProofUploadInterruptedError";
  }
}

/** Foydalanuvchi «To'xtatish» ni bosdi. */
export class ProofUploadCancelledError extends Error {
  constructor() {
    super("Proof upload cancelled");
    this.name = "ProofUploadCancelledError";
  }
}
