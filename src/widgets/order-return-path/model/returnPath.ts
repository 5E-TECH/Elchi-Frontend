import {
  cleanBranchLabel,
  isWarehouseReturn,
  normalizeOrderStatus,
  readCancelHandoverInfo,
  readFulfillmentSource,
  resolveCancelReturnPlace,
  resolveCancelReturnStage,
  type CancelHandoverInfo,
  type CancelReturnStage,
  type TrackingEvent,
} from "../../../entities/order";

/**
 * «QAYTARISH YO'LI» — bekor qilingan posilkaning zanjiri (taklif §3.3, maketlar
 * `superadmin-orders-detail-cancelled`, `manager-orders-detail-cancelled`, `market-orders-detail-cancelled`).
 *
 * Manba — `GET orders/:id/tracking` (holat hodisalari + custody hodisalari, backend bitta ro'yxatda beradi):
 *   1. «Bekor qilindi»  — `to_status: cancelled` (kuryer / menejer; sabab — `return_reason`);
 *   2. «Jo'natildi»      — `to_status: cancelled (sent)`; maqsad — shu vaqtdagi custody hodisasining
 *                          `new_value.holder_*` (backend filial yorlig'i), pochta № — keyingi qabulning
 *                          `metadata.canceled_post_id`;
 *   3. «Qabul qilindi»   — `action: cancelled_post_received`; joy — `metadata.destination_branch`
 *                          (HQ'da — `received_by_hq`); filial → HQ zanjirida 2–3 qadam ikki marta;
 *      HQ qabul qilmay jo'natgan filialga qaytarsa — `action: cancelled_post_returned` («Jo'natildi» qadami:
 *      HQ → `metadata.to_branch_name`, pochta № — `metadata.return_post_id`), so'ng filial qabuli;
 *      qabul qiluvchi olmasa (ega 2026-12-20) — `action: cancelled_post_unreceived` («Qabul qilinmadi»): buyurtma
 *      jo'natuvchining bekorlariga qaytadi (`metadata.canceled_post_id`, `by_hq`, `by_branch_name`);
 *      «Universal qabul» (pochtasiz, filialdan yoki kuryerdan skaner) — `action: cancelled_hq_scan_received`, joy HQ;
 *   4. «Marketga topshirildi» — `to_status: returned_to_market`; usul — `readCancelHandoverInfo`;
 *      ombor buyurtmasida (6kHnNH9j) o'rniga «Omborga qaytdi» — `action: warehouse_returned` (zanjir shu bilan yopiladi).
 * Yopilmagan zanjirda oxirida «kutilmoqda» qadami (bosqichdan: jo'natish / qabul / topshirish).
 *
 * Sof funksiya: taxmin yo'q — yo'q nom `null` qoladi va UI uni chizmaydi.
 */

/** `warehouse` — 6kHnNH9j: ombor buyurtmasi omborga qaytdi (`action: warehouse_returned`, «Omborga qaytdi»). */
export type ReturnPathStepKind = "cancelled" | "sent" | "received" | "unreceived" | "handed" | "warehouse";

export interface ReturnPathStep {
  id: string;
  kind: ReturnPathStepKind;
  /** Hodisa vaqti (backend ISO `+05:00`). */
  at: string;
  actor: string | null;
  /** Aktyor roli (`courier`, `registrator`, `manager` …) — `tracking.roleValue.*`. */
  role: string | null;
  /** «Bekor qilindi»: tuman; «Qabul qilindi» / «Qabul qilinmadi» / «Marketga topshirildi»: joy; «Jo'natildi»: qayerdan. */
  place: string | null;
  /** «Jo'natildi»: qayerga. */
  to: string | null;
  postId: string | null;
  /** «Bekor qilindi»: sabab (kod yoki matn). */
  reason: string | null;
  /** «Marketga topshirildi»: market nomi va usul. */
  market: string | null;
  handover: CancelHandoverInfo | null;
}

export type ReturnPathPendingKind = "send" | "receive" | "handover";

export interface ReturnPathPending {
  kind: ReturnPathPendingKind;
  place: string | null;
  days: number | null;
  /** Filialdagi posilka: market olib ketishi YOKI HQ'ga jo'natilishi kutiladi. */
  atBranch: boolean;
}

export interface ReturnPath {
  stage: CancelReturnStage;
  steps: ReturnPathStep[];
  pending: ReturnPathPending | null;
  closed: boolean;
  /** 6kHnNH9j: zanjir ombor bilan yopildi (posilka omborga qaytdi, marketga emas). */
  closedToWarehouse?: boolean;
  /** Posilka hozir turgan joy (marketga «olib ketishingiz mumkin» matni uchun). */
  currentPlace: string | null;
  /** Buyurtma marketining nomi («Nur Elektronika olib ketishi kutilmoqda»). */
  market: string | null;
  /** Aniqlangan HQ nomi (zaxira tarjima emas) — tarix jumlalari ham shu nomni aytsin. */
  hqName: string | null;
  /**
   * Ombor e2e G bloki (2026-12-18): ombor buyurtmasi (`fulfillment_source: WAREHOUSE`) — marketga topshirilmaydi,
   * omborga qaytadi (`hq` — Markaziy ombor: filialdan bosh ofisga jo'natiladi). Oddiy buyurtmada — `null`.
   */
  warehouse?: { name: string | null; hq: boolean } | null;
}

/** HQ nomi noma'lum va tarjima (`hqFallback`) berilmagan bo'lsa — «HQ». UI har doim tarjimani beradi. */
export const HQ_FALLBACK = "HQ";

type Raw = Record<string, unknown>;

const asRecord = (value: unknown): Raw =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};

const text = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

const key = (value: unknown) =>
  text(value)
    .toLowerCase()
    .replace(/[()]/g, "")
    .replace(/[\s-]+/g, "_");

const timeOf = (event: TrackingEvent) => {
  const raw = asRecord(event);
  const ms = Number(raw.created_at_ms);
  if (Number.isFinite(ms) && ms > 0) return ms;
  const parsed = Date.parse(event.created_at);
  return Number.isFinite(parsed) ? parsed : 0;
};

const isCustodyEvent = (event: TrackingEvent) =>
  key(asRecord(event).event_type) === "custody" ||
  ["custody_change", "custody_changed"].includes(key(event.action));

const toStatusOf = (event: TrackingEvent) =>
  normalizeOrderStatus(event.new_value?.status ?? event.to_status);
const fromStatusOf = (event: TrackingEvent) =>
  normalizeOrderStatus(event.old_value?.status ?? event.from_status);

const isReceiveEvent = (event: TrackingEvent) => {
  const action = key(event.action);
  const note = key(event.note ?? event.description);
  return (
    action === "cancelled_post_received" ||
    action === "canceled_post_received" ||
    // Universal qabul: bosh ofis pochtasiz, skaner bilan oldi (`metadata.received_by_hq: true`).
    action === "cancelled_hq_scan_received" ||
    note.includes("canceled_order_received") ||
    note.includes("cancelled_order_received")
  );
};

/** HQ rad etilgan pochtadagi buyurtmani jo'natgan filialga qaytardi (holat o'zgarmaydi — `cancelled (sent)`). */
const isReturnToBranchEvent = (event: TrackingEvent) =>
  ["cancelled_post_returned", "canceled_post_returned"].includes(key(event.action));

/** Bekor pochtada qabul qilinmadi — jo'natuvchiga qaytdi (`cancelled (sent)` → `cancelled`). */
const isUnreceivedEvent = (event: TrackingEvent) => key(event.action) === "cancelled_post_unreceived";

const isSendEvent = (event: TrackingEvent) =>
  !isReceiveEvent(event) &&
  !isUnreceivedEvent(event) &&
  (toStatusOf(event) === "cancelled (sent)" || key(event.action) === "cancelled_sent");

const isCancelEvent = (event: TrackingEvent) => {
  if (isReceiveEvent(event) || toStatusOf(event) !== "cancelled") return false;
  const from = fromStatusOf(event);
  return from !== "cancelled" && from !== "cancelled (sent)";
};

/** Bekor oqimidagi holatlar — ulardan tashqariga o'tish eski bekor zanjirini uzadi. */
const CANCEL_FLOW_STATUSES = new Set<string>(["cancelled", "cancelled (sent)", "returned_to_market", "closed"]);

const isWarehouseReturnEvent = (event: TrackingEvent) => key(event.action) === "warehouse_returned";

const isHandoverEvent = (event: TrackingEvent) =>
  readCancelHandoverInfo(event) !== null ||
  (fromStatusOf(event) === "cancelled (sent)" && toStatusOf(event) === "closed");

const isFlowBreak = (event: TrackingEvent) => {
  if (isReceiveEvent(event) || isHandoverEvent(event) || isWarehouseReturnEvent(event)) return false;
  const to = toStatusOf(event);
  return to !== null && !CANCEL_FLOW_STATUSES.has(to);
};

/**
 * Zanjirdagi o'rni — vaqti teng hodisalarni tartiblash uchun: bekor qilindi < jo'natildi < qabul qilindi <
 * omborga qaytdi / marketga topshirildi. Boshqa hodisalar (custody, oddiy holat) — 0: bekor zanjiridan oldin.
 */
const stepRank = (event: TrackingEvent): number => {
  if (isCustodyEvent(event)) return 0;
  if (isCancelEvent(event)) return 1;
  if (isSendEvent(event)) return 2;
  if (isReceiveEvent(event) || isUnreceivedEvent(event)) return 3;
  if (isWarehouseReturnEvent(event) || isHandoverEvent(event)) return 4;
  return 0;
};

const actorOf = (event: TrackingEvent) => {
  const name = text(event.actor?.name) || text(event.actor?.username) || text(event.user_name);
  return name && name.toLowerCase() !== "system" ? name : null;
};

const roleOf = (event: TrackingEvent) => {
  const role = text(event.actor?.role) || text(event.changed_by_role);
  return role && role.toLowerCase() !== "system" ? role.toLowerCase() : null;
};

export interface BuildReturnPathOptions {
  /** HQ filialining nomi («Bosh ofis (Toshkent)»), agar ma'lum bo'lsa. */
  hqName?: string | null;
  /**
   * Nom noma'lum bo'lsa ko'rsatiladigan tarjima («Bosh ofis», «Головной офис»). Foydalanuvchiga «HQ» chiqmasin
   * (ega 2026-12-11); berilmasa — `HQ_FALLBACK`.
   */
  hqFallback?: string | null;
  now?: number;
}

/** Custody yozuvining (`old_value` / `new_value`) joy nomi. */
const holderPlace = (value: unknown, hq: string): string | null => {
  const record = asRecord(value);
  const type = text(record.holder_type).toUpperCase();
  if (type === "HQ") return hq;
  if (type === "BRANCH") return cleanBranchLabel(record.holder_branch);
  return null;
};

export const buildReturnPath = (
  rawEvents: readonly TrackingEvent[],
  order: unknown,
  options: BuildReturnPathOptions = {},
): ReturnPath | null => {
  const stage = resolveCancelReturnStage(order);
  if (!stage) return null;
  const record = asRecord(order);
  const marketName = text(asRecord(record.market).name) || null;
  const district = text(asRecord(record.district).name) || null;
  const reason = text(record.return_reason) || null;

  // hfkhYrGk №5: bitta tranzaksiyada yozilgan hodisalar (masalan ombor filialida qabul + «Omborga qaytdi») bir xil
  // vaqtli — backend ularni teskari tartibda berishi mumkin; teng vaqtda zanjir tartibi (`stepRank`) hal qiladi.
  const events = [...rawEvents].sort((a, b) => timeOf(a) - timeOf(b) || stepRank(a) - stepRank(b));
  const custody = events.filter(isCustodyEvent);
  const status = events.filter((event) => !isCustodyEvent(event));

  /**
   * Zanjir oxirgi bekor qilishdan boshlanadi (qayta tiklanib, yana bekor qilingan bo'lishi mumkin). Bekor
   * qilishdan keyin bekor oqimidan tashqari holatga o'tilgan bo'lsa (tiklangan; `/returns` oqimi:
   * `waiting → returned_to_market`), o'sha eski bekor zanjiri olinmaydi — zanjir oxirgi shunday o'tishdan keyin.
   */
  let lastCancel = -1;
  let lastBreak = -1;
  status.forEach((event, index) => {
    if (isCancelEvent(event)) lastCancel = index;
    else if (isFlowBreak(event)) lastBreak = index;
  });
  const chain = status.slice(lastCancel > lastBreak ? lastCancel : lastBreak + 1);

  /** Jo'natish hodisasiga ENG yaqin custody hodisasi (±60 s). */
  const custodyNear = (event: TrackingEvent) => {
    const at = timeOf(event);
    let best: TrackingEvent | null = null;
    let bestGap = Infinity;
    for (const item of custody) {
      const gap = Math.abs(timeOf(item) - at);
      if (gap <= 60_000 && gap < bestGap) {
        best = item;
        bestGap = gap;
      }
    }
    return best;
  };

  /**
   * HQ nomi: berilgan bo'lsa — u; aks holda posilka HQ'dan o'tib, hozir ham o'sha joyga bog'liq bo'lsa
   * (HQ'dan topshirilgan / HQ'ga ketmoqda) — buyurtmaning `branch` i (bekor oqimida `branch_id` HQ filiali bo'ladi).
   */
  const lastReceive = [...chain].reverse().find(isReceiveEvent);
  const lastReceiveByHq =
    asRecord(lastReceive?.metadata).received_by_hq === true || key(lastReceive?.note).includes("market_handover");
  const lastSendToHq = (() => {
    const send = [...chain].reverse().find(isSendEvent);
    const near = send ? custodyNear(send) : null;
    return text(asRecord(near?.new_value).holder_type).toUpperCase() === "HQ";
  })();
  const branchName = text(asRecord(record.branch).name) || null;
  const hqFromOrder =
    (stage === "market" && lastReceiveByHq) || (stage === "in_transit" && lastSendToHq) ? branchName : null;
  const knownHq = options.hqName?.trim() || hqFromOrder || null;
  const hq = knownHq ?? (options.hqFallback?.trim() || HQ_FALLBACK);

  const steps: ReturnPathStep[] = [];
  let lastPlace: string | null = null;
  const base = (event: TrackingEvent, kind: ReturnPathStepKind): ReturnPathStep => ({
    id: String(event.id),
    kind,
    at: event.created_at,
    actor: actorOf(event),
    role: roleOf(event),
    place: null,
    to: null,
    postId: null,
    reason: null,
    market: null,
    handover: null,
  });

  chain.forEach((event, index) => {
    if (isCancelEvent(event)) {
      steps.push({ ...base(event, "cancelled"), place: district, reason });
      return;
    }
    if (isSendEvent(event)) {
      const near = custodyNear(event);
      // HQ → jo'natgan filial (qaytarish): qayerga — hodisaning o'zidan, custody bo'lmasa ham.
      if (isReturnToBranchEvent(event)) {
        const metadata = asRecord(event.metadata);
        const to = cleanBranchLabel(metadata.to_branch_name) ?? (near ? holderPlace(near.new_value, hq) : null);
        const receipt = chain.slice(index + 1).find(isReceiveEvent);
        const postId =
          text(metadata.return_post_id) ||
          text(asRecord(receipt?.metadata).canceled_post_id) ||
          (!receipt ? text(record.canceled_post_id) : "") ||
          null;
        steps.push({ ...base(event, "sent"), place: hq, to, postId });
        return;
      }
      const to = near ? holderPlace(near.new_value, hq) : null;
      const from = near ? (holderPlace(near.old_value, hq) ?? lastPlace) : lastPlace;
      // Pochta №: keyingi qabul hodisasi (`metadata.canceled_post_id`) yoki — hali yo'lda — buyurtmaning o'zi.
      // HQ qabul qilmay qaytargan bo'lsa — qaytarish hodisasidagi pochta (`metadata.post_id`), qaytarish pochtasi emas.
      const next = chain
        .slice(index + 1)
        .find((item) => isReceiveEvent(item) || isUnreceivedEvent(item) || isReturnToBranchEvent(item));
      const receipt = next && !isReturnToBranchEvent(next) ? next : undefined;
      const receiptMeta = asRecord(receipt?.metadata);
      const postId =
        text(receiptMeta.canceled_post_id) ||
        text(asRecord(receipt?.old_value).canceled_post_id) ||
        (next && !receipt ? text(asRecord(next.metadata).post_id) : "") ||
        (!next ? text(record.canceled_post_id) : "") ||
        null;
      const role = roleOf(event);
      steps.push({ ...base(event, "sent"), place: role === "courier" ? null : from, to, postId });
      return;
    }
    if (isReceiveEvent(event)) {
      const metadata = asRecord(event.metadata);
      const byHq = metadata.received_by_hq === true || key(event.note).includes("market_handover");
      const previousTo = [...steps].reverse().find((step) => step.kind === "sent")?.to ?? null;
      const place = byHq ? hq : (cleanBranchLabel(metadata.destination_branch) ?? previousTo);
      lastPlace = place;
      steps.push({ ...base(event, "received"), place });
      return;
    }
    if (isUnreceivedEvent(event)) {
      const metadata = asRecord(event.metadata);
      const previousTo = [...steps].reverse().find((step) => step.kind === "sent")?.to ?? null;
      const place = metadata.by_hq === true ? hq : (cleanBranchLabel(metadata.by_branch_name) ?? previousTo);
      steps.push({ ...base(event, "unreceived"), place, postId: text(metadata.canceled_post_id) || null });
      return;
    }
    if (isWarehouseReturnEvent(event)) {
      const place = lastPlace ?? (text(asRecord(record.branch).name) || null);
      steps.push({ ...base(event, "warehouse"), place });
      return;
    }
    if (isHandoverEvent(event)) {
      const handover = readCancelHandoverInfo(event) ?? { method: "qr", reason: null };
      const place = lastPlace ?? (text(asRecord(record.branch).name) || null);
      steps.push({ ...base(event, "handed"), place, market: marketName, handover });
    }
  });

  const placeNow = resolveCancelReturnPlace(order, stage, { now: options.now });
  const source = readFulfillmentSource(order);
  const closed = stage === "market";
  const pending: ReturnPathPending | null = (() => {
    switch (stage) {
      case "courier":
        return { kind: "send", place: null, days: placeNow?.days ?? null, atBranch: false };
      case "in_transit":
        return {
          kind: "receive",
          place:
            placeNow?.name ?? [...steps].reverse().find((step) => step.kind === "sent")?.to ?? null,
          days: null,
          atBranch: false,
        };
      case "branch":
        return {
          kind: "handover",
          place: placeNow?.name ?? lastPlace,
          days: placeNow?.days ?? null,
          atBranch: true,
        };
      case "hq":
        return {
          kind: "handover",
          place: placeNow?.name ?? lastPlace ?? hq,
          days: placeNow?.days ?? null,
          atBranch: false,
        };
      default:
        return null;
    }
  })();

  return {
    stage,
    steps,
    pending,
    closed,
    closedToWarehouse: closed && (isWarehouseReturn(order) || steps.some((step) => step.kind === "warehouse")),
    currentPlace: stage === "branch" || stage === "hq" ? (pending?.place ?? null) : null,
    market: marketName,
    hqName: knownHq,
    warehouse: source.fromWarehouse ? { name: source.warehouseName, hq: source.warehouseKind === "HQ" } : null,
  };
};
