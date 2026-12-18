/**
 * SAYT SKANIDA SKANERLASH = QABUL (ega 2026-12-18): «buyurtma scan qilindimi — demak bizga yetib kelgan va uni qabul
 * qilishni bosish shart emas, u allaqachon qo'limizda». Ilgari skan faqat ro'yxatga qo'shardi, so'ng «Qabul qilish»
 * tugmasini bosish kerak edi — u ba'zan esdan chiqib, posilka qabul qilinmay qolardi. Endi har skanerlangan qator
 * o'zi qabulga ketadi («Kiruvchi posilkalar» skani bilan bir xil, ega 2026-12-09: «btn bilan emas»).
 *
 * Qator o'zi ketmaydigan holatlar — operatorning bitta amali kerak, qator ro'yxatda qizil/sariq bo'lib turadi:
 *  - `problem` — telefon, tuman yoki summa xato (ega 2026-11-25: shu yerda tuzatiladi) → «Tuzatish», saqlangach o'zi ketadi;
 *  - `failed` — server rad etdi yoki javob bermadi → «Tuzatish» yoki «Qayta urinish»;
 *  - `possible` — ehtimoliy dublikat (Q2, `siteDuplicate.ts`): operator «Olib tashlash» yoki «Baribir qabul qilish»;
 *  - `closed` — kun tartibi bo'yicha qabul yopiq: qabul ochilgach (sahifa ochiq bo'lsa) o'zi ketadi.
 */
import { siteProblems, type SiteDistrict } from "./siteEdit";
import type { SiteOrderPreview } from "./siteOrder";

export type SiteRowState =
  | "accepted"
  | "already"
  | "sending"
  | "failed"
  | "problem"
  | "possible"
  | "closed"
  | "ready";

export const siteRowState = (
  row: SiteOrderPreview,
  districts: readonly SiteDistrict[] | null,
  receiveClosed: boolean,
): SiteRowState => {
  if (row.stage === "accepted") return row.alreadyReceived ? "already" : "accepted";
  if (row.stage === "sending") return "sending";
  if (row.error) return "failed";
  if (siteProblems(row, districts).length) return "problem";
  if (row.possibleDuplicate && !row.confirmed) return "possible";
  if (receiveClosed) return "closed";
  return "ready";
};

/** Operator amalini kutayotgan qator — «Qabul qilinmagan» soni va qizil/sariq qator. */
export const isWaitingState = (state: SiteRowState) =>
  state === "failed" || state === "problem" || state === "possible" || state === "closed";

/** Ro'yxatdan olib tashlash va tuzatish mumkin — hali buyurtma yaratilmagan (yoki yaratilib, qabul o'tmagan) qator. */
export const isEditableState = (state: SiteRowState) => isWaitingState(state) || state === "ready";
