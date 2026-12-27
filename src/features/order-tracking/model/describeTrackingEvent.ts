import type { useTranslation } from "react-i18next";
import {
  CircleDot,
  Clock,
  Inbox,
  Mail,
  PackageX,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Store,
  Truck,
  Undo2,
  UserCheck,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import {
  ORDER_STATUS_REGISTRY,
  cleanBranchLabel,
  formatCancelHandoverMethod,
  readCancelHandoverInfo,
  resolveDisplayOrderStatus,
  type TrackingEvent,
} from "../../../entities/order";
import type { User } from "../../../entities/user/model/types";
import { actionLabelMap } from "./actionLabelMap";
import { AUDIT_SENTENCE_KEYS, isAuditOnlyEvent } from "./trackingAudit";

/**
 * TARIX YOZUVINI O'QISH — xom `GET orders/:id/tracking` hodisasidan ko'rinish modeli (sof funksiya).
 *
 * Mantiq avvalgi `TrackingTimelineItem` dagidek (kim bajargani, tizim hodisasida haqiqiy aktyor,
 * marketga qaytarish, pochta/filial/market nomlari, bog'liq va qo'shimcha ma'lumotlar). Dizayn v2
 * (`*-orders-detail` maketlari) uni bitta jumlaga yig'adi: «Ro'yxatchi **Bobur Xolmatov** buyurtmani
 * HQ'da qabul qildi», ostida holat o'tishi va vaqt.
 */

export type TrackingContext = {
  branchName?: string | null;
  postName?: string | null;
  marketName?: string | null;
  branchNamesById?: Record<string, string>;
  marketNamesById?: Record<string, string>;
  /** Ombor e2e G bloki: buyurtma ombori (`warehouse: { id, name }`) — tarixdagi «Ombor: #1» o'rniga nom. */
  warehouseNamesById?: Record<string, string>;
  /**
   * HQ (bosh ofis) filialining nomi («Toshkent HQ»), agar ma'lum bo'lsa — bekor pochtasini HQ qabul qilgan
   * jumlada joy nomi sifatida (backend metadata'da HQ uchun faqat `received_by_hq: true` beradi).
   */
  hqName?: string | null;
};

type T = ReturnType<typeof useTranslation>["t"];

export const humanize = (value?: string | null) => {
  if (!value) return "—";
  return value
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asCleanString = (value: unknown) => {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const text = String(value).trim();
  const looksLikeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(text);
  return text && !looksLikeUuid ? text : "";
};

const asDisplayString = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

export const normalizeKey = (value?: string | null) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replaceAll("(", "")
    .replaceAll(")", "")
    .replaceAll("-", "_")
    .replaceAll(" ", "_");

const readNameByKeys = (source: unknown, keys: readonly string[]) => {
  if (!isRecord(source)) return "";
  for (const key of keys) {
    const value = source[key];
    const directValue = asCleanString(value);
    if (directValue) return directValue;
    if (isRecord(value)) {
      const nestedValue = asCleanString(value.name ?? value.full_name ?? value.fullName ?? value.title);
      if (nestedValue) return nestedValue;
    }
  }
  return "";
};

const getEventSources = (event: TrackingEvent) => [event.metadata, event.new_value, event.old_value, event];

const COURIER_KEYS = ["courier_name", "courierName", "courier", "courier_user_name", "courierUserName"];
const BRANCH_KEYS = [
  "branch_name",
  "branchName",
  "destination_branch_name",
  "destinationBranchName",
  "source_branch_name",
  "sourceBranchName",
  "from_branch_name",
  "fromBranchName",
  "to_branch_name",
  "toBranchName",
];
const POST_KEYS = ["post_name", "postName", "post", "mail_name", "mailName"];
const MARKET_KEYS = ["market_name", "marketName", "market"];

const RELATED_GROUPS = [
  { type: "courier", keys: COURIER_KEYS },
  { type: "branch", keys: BRANCH_KEYS },
  { type: "post", keys: POST_KEYS },
  { type: "market", keys: MARKET_KEYS },
  { type: "user", keys: ["user_name", "userName", "full_name", "fullName", "name"] },
] as const;

const DETAIL_GROUPS = [
  { type: "courier", keys: COURIER_KEYS },
  { type: "branch", keys: BRANCH_KEYS },
  { type: "post", keys: POST_KEYS },
  { type: "market", keys: MARKET_KEYS },
  { type: "phone", keys: ["phone", "phone_number", "phoneNumber", "courier_phone", "courierPhone"] },
] as const;

const getRelatedEntity = (event: TrackingEvent) => {
  for (const source of getEventSources(event)) {
    for (const group of RELATED_GROUPS) {
      const name = readNameByKeys(source, group.keys);
      if (name) return { name, type: group.type };
    }
  }
  return null;
};

const getRelatedDetails = (event: TrackingEvent) => {
  const details: Array<{ type: string; value: string }> = [];
  const seen = new Set<string>();
  for (const source of getEventSources(event)) {
    for (const group of DETAIL_GROUPS) {
      const value = readNameByKeys(source, group.keys);
      const detailKey = `${group.type}:${value.toLowerCase()}`;
      if (value && !seen.has(detailKey)) {
        seen.add(detailKey);
        details.push({ type: group.type, value });
      }
    }
  }
  return details;
};

const ID_NAME_PREFIXES: Record<string, string[]> = {
  branch: ["branch_name", "branchName", "destination_branch_name", "destinationBranchName", "target_branch_name", "targetBranchName"],
  source_branch: ["source_branch_name", "sourceBranchName", "source_branch", "sourceBranch"],
  destination_branch: ["destination_branch_name", "destinationBranchName", "destination_branch", "destinationBranch"],
  target_branch: ["target_branch_name", "targetBranchName", "target_branch", "targetBranch"],
  holder_branch: ["holder_branch_name", "holderBranchName", "holder_branch", "holderBranch"],
  market: ["market_name", "marketName"],
  courier: ["courier_name", "courierName", "courier_user_name", "courierUserName"],
  post: ["post_name", "postName", "post_title", "postTitle", "mail_name", "mailName"],
  customer: ["customer_name", "customerName"],
  district: ["district_name", "districtName"],
  region: ["region_name", "regionName"],
  product: ["product_name", "productName"],
  user: ["user_name", "userName", "full_name", "fullName", "name"],
};

const getIdPrefix = (key: string) =>
  normalizeKey(key)
    .replace(/_?id$/, "")
    .replace(/_?uuid$/, "");

const getNameForIdKey = (event: TrackingEvent, key: string, value: unknown, context?: TrackingContext) => {
  const normalizedKey = normalizeKey(key);
  if (!normalizedKey.endsWith("_id") && !normalizedKey.endsWith("id")) return "";

  if (isRecord(value)) {
    const nestedName = asCleanString(value.name ?? value.full_name ?? value.fullName ?? value.title);
    if (nestedName) return nestedName;
  }

  const prefix = getIdPrefix(key);

  if (prefix.includes("branch")) {
    const id = asDisplayString(value);
    const contextBranchName = id ? context?.branchNamesById?.[id] : "";
    if (contextBranchName) return contextBranchName;
    if (prefix !== "source_branch" && context?.branchName) return context.branchName;
  }

  if (prefix.includes("market")) {
    const id = asDisplayString(value);
    const contextMarketName = id ? context?.marketNamesById?.[id] : "";
    if (contextMarketName) return contextMarketName;
    if (context?.marketName) return context.marketName;
  }

  const nameKeys = ID_NAME_PREFIXES[prefix] ?? [`${prefix}_name`, `${prefix}Name`];
  for (const source of getEventSources(event)) {
    const name = readNameByKeys(source, nameKeys);
    // Filial nomi «Urgut filiali (UR, ID: 12)» yoki olinmagan bo'lsa «branch ID: 12» bo'lib yozilgan — faqat nomi.
    const label = prefix.includes("branch") ? (cleanBranchLabel(name) ?? "") : name;
    if (label) return label;
  }
  return "";
};

/**
 * Jumlaning o'zida aytilgan bekor qaytarish maydonlari — alohida «qo'shimcha ma'lumot» bo'lib takrorlanmaydi
 * (`manual_override: true` / xom «Urgut filiali (UR, ID: 12)» yorlig'i ko'rinmasin). `source_branch` — backend
 * xatosi bilan noto'g'ri manba (BG5), ko'rsatilmaydi.
 */
const SENTENCE_METADATA_KEYS = new Set([
  "manual_override",
  "manual_reason",
  "received_by_hq",
  "destination_branch",
  "source_branch",
  // Bekor buyurtmani marketga topshirish usuli — jumlaning o'zida («QR orqali», «qo'lda tasdiq»), xom «Method: qr» emas.
  "method",
]);

/**
 * vbu7Wr3o: ichki identifikatorlar — «Received By: 101» kabi xom qator chiqmasin. `*_by` (kim qabul qildi / yaratdi)
 * — foydalanuvchi id'si; kim bajargani jumlada aktyor sifatida bor.
 */
const isInternalUserRefKey = (normalizedKey: string) => normalizedKey.endsWith("_by");

/** Saqlovchi / jo'natuvchi turi (`HQ` · `BRANCH` · `COURIER` · `MARKET`) qiymati — o'zbekcha nom (`tracking.holderValue.*`). */
const HOLDER_TYPE_VALUE_KEYS = new Set(["from_holder_type", "to_holder_type", "holder_type", "source_type"]);
/** Rol qiymati («manager») — `tracking.roleValue.*` («Menejer»). */
const ROLE_VALUE_KEYS = new Set(["source_user_role", "changed_by_role", "requester_role"]);

const formatMetadataValue = (t: T, normalizedKey: string, value: string) => {
  // Superadmin QR'siz topshirish sababi (yopiq ro'yxat kodi, 2026-12-08) — «Boshqa sabab», xom «other» emas. Ma'lum
  // kod jumlada ham bor («Superadmin, QR'siz — Boshqa sabab»), shuning uchun `pushDetail` uni takrorlamaydi; noma'lum
  // (eski) kod esa «Sabab: …» qatorida qoladi. Izoh (`admin_comment`) — erkin matn, yorlig'i `tracking.field`.
  if (normalizedKey === "admin_reason") {
    return t(`cancelReturn.adminReason.${normalizeKey(value)}`, { ns: "status", defaultValue: value });
  }
  // Ombor e2e 2026-12-16: `warehouse_returned` metadata'si — `warehouse_kind: HQ | REGIONAL` → «Markaziy ombor» /
  // «Viloyat ombori» (xom «REGIONAL» emas). Noma'lum tur — qator chiqmaydi.
  // Umumiy «HQ» → «Bosh ofis» qoidasidan oldin: bu yerda HQ — Markaziy ombor.
  if (normalizedKey === "warehouse_kind") return t(`tracking.warehouseKind.${normalizeKey(value)}`, { defaultValue: "" });
  if (HOLDER_TYPE_VALUE_KEYS.has(normalizedKey)) {
    return t(`tracking.holderValue.${normalizeKey(value)}`, { defaultValue: "" }) || humanize(value.toLowerCase());
  }
  // Ega 2026-12-11: foydalanuvchiga «HQ» emas, «Bosh ofis». `from_branch: "HQ"` (bekor buyurtma filialga qaytarildi)
  // jumlada allaqachon bor («bosh ofisdan … qaytardi») — alohida xom «HQ» qatori chiqmaydi; boshqa kalitdagi
  // «HQ» belgisi — `tracking.holderValue.hq`.
  if (value.trim().toUpperCase() === "HQ") {
    if (normalizedKey === "from_branch" || normalizedKey === "to_branch") return "";
    return t("tracking.holderValue.hq");
  }
  if (ROLE_VALUE_KEYS.has(normalizedKey)) return getRoleLabel(t, value);
  return value;
};

const getAdditionalDetails = (event: TrackingEvent, t: T, context?: TrackingContext) => {
  const details: Array<{ key: string; label: string; value: string }> = [];
  const seen = new Set<string>();
  // Ega 2026-12-07: «eski → yangi» blokida ko'rinadigan maydonlar bu qatorda takrorlanmaydi; faqat-jurnal amalining
  // old/new qiymatlari — butunlay o'sha blokda.
  const auditFields = new Set((event.audit?.changes ?? []).map((change) => normalizeKey(change?.field)));
  const sources = isAuditOnlyEvent(event) ? [event.metadata] : [event.metadata, event.new_value, event.old_value];

  for (const source of sources) {
    if (!isRecord(source)) continue;

    for (const [key, value] of Object.entries(source)) {
      const normalizedKey = normalizeKey(key);
      if (normalizedKey === "status" || SENTENCE_METADATA_KEYS.has(normalizedKey)) continue;
      if (auditFields.has(normalizedKey)) continue;
      if (isInternalUserRefKey(normalizedKey)) continue;

      const isIdKey = normalizedKey.endsWith("_id") || normalizedKey.endsWith("id");
      const resolvedValue = getNameForIdKey(event, key, value, context);
      if (isIdKey && !resolvedValue) continue;

      const rawValue =
        resolvedValue ||
        (isRecord(value)
          ? asDisplayString(value.name ?? value.full_name ?? value.fullName ?? value.title ?? value.id)
          : asDisplayString(value));
      const shownValue = normalizedKey.includes("branch") ? (cleanBranchLabel(rawValue) ?? "") : rawValue;
      const displayValue = shownValue && !resolvedValue ? formatMetadataValue(t, normalizedKey, shownValue) : shownValue;
      if (!displayValue) continue;

      // Ombor e2e 2026-12-16: yorlig'i tarjima qilinmagan kalit (`tracking.field.*` da yo'q) ko'rsatilmaydi — xom
      // «Warehouse Kind: REGIONAL» kabi inglizcha qator chiqmasin. Yangi foydali kalit — `tracking.field` ga qo'shiladi.
      const fieldKey = normalizeKey(humanize(getIdPrefix(key) || key));
      const label = t(`tracking.field.${fieldKey}`, { defaultValue: "" });
      if (!label) continue;
      const detailKey = `${label}:${displayValue}`;
      if (seen.has(detailKey)) continue;
      seen.add(detailKey);
      details.push({ key: fieldKey, label, value: displayValue });
    }
  }

  return details.slice(0, 6);
};

const getCurrentUserName = (currentUser?: User | null) => currentUser?.name || currentUser?.username || "";

const isCourierReturnToWaitingEvent = (event: TrackingEvent) =>
  normalizeKey(event.old_value?.status ?? event.from_status) === "on_the_road" &&
  normalizeKey(event.new_value?.status ?? event.to_status) === "waiting";

const getCourierActorName = (event: TrackingEvent) => {
  for (const source of getEventSources(event)) {
    const courierName = readNameByKeys(source, COURIER_KEYS);
    if (courierName) return courierName;
  }
  return "";
};

const translateNote = (t: T, note?: string | null) => {
  if (!note) return "";
  const translated = t(`tracking.notes.${normalizeKey(note)}`, { defaultValue: "" });
  return translated || note;
};

const getTrackingName = (event: TrackingEvent, entity: "branch" | "post" | "market") => {
  const keys =
    entity === "branch"
      ? [
          "branch_name",
          "branchName",
          "destination_branch_name",
          "destinationBranchName",
          "target_branch_name",
          "targetBranchName",
          "to_branch_name",
          "toBranchName",
        ]
      : entity === "post"
        ? ["post_name", "postName", "post_title", "postTitle", "mail_name", "mailName"]
        : MARKET_KEYS;

  for (const source of getEventSources(event)) {
    const name = readNameByKeys(source, keys);
    if (name) return name;
  }
  return "";
};

// Backend `initiate-return`: holat o'zgarmaydi (`note`), izoh "Return initiated: <sabab>".
const RETURN_INITIATED_NOTE = /^\s*return initiated:\s*/i;

const getReturnInitiatedReason = (event: TrackingEvent) => {
  const note = String(event.note ?? event.description ?? "");
  return RETURN_INITIATED_NOTE.test(note) ? note.replace(RETURN_INITIATED_NOTE, "").trim() : null;
};

const isBulkCourierAssignEvent = (event: TrackingEvent) => {
  const note = normalizeKey(event.note ?? event.description);
  return normalizeKey(event.action) === "sent" && note.includes("courier") && note.includes("biriktirish");
};

const isCancelledPostCreatedEvent = (event: TrackingEvent) => {
  const action = normalizeKey(event.action);
  const note = normalizeKey(event.note ?? event.description);
  return action === "cancelled_sent" || note === "canceled_post_created" || note === "cancelled_post_created";
};

const isCancelledPostReceivedEvent = (event: TrackingEvent) => {
  const action = normalizeKey(event.action);
  const note = normalizeKey(event.note ?? event.description);
  return (
    action === "canceled_post_received" ||
    action === "cancelled_post_received" ||
    note.includes("canceled_order_received") ||
    note.includes("cancelled_order_received")
  );
};

const isSystemName = (value: unknown) => normalizeKey(String(value ?? "")) === "system";

const isSystemEvent = (event: TrackingEvent) =>
  isSystemName(event.actor?.name ?? event.actor?.username) ||
  isSystemName(event.actor?.role) ||
  normalizeKey(event.changed_by_role) === "system";

/**
 * Aktyor ismi. Tizim hodisasi (`changed_by_role: "system"`) — «Tizim» (D-04): uni kim bajarganini API
 * aytmaydi, shuning uchun ism taxmin qilinmaydi (ilgari joriy foydalanuvchi yoki qo'shni hodisa aktyori
 * yozilardi — boshqa odamga). Yagona istisno — hodisaning o'zida kuryer nomi bo'lsa (kuryer qaytargan).
 */
const getActorName = (event: TrackingEvent, t: T, currentUser?: User | null) => {
  const actorName = asCleanString(event.actor?.name) || asCleanString(event.actor?.username);
  const currentUserName = getCurrentUserName(currentUser);
  const eventUserName = asCleanString(event.user_name);
  const isSystemActor = isSystemEvent(event);

  if (isSystemActor && isCourierReturnToWaitingEvent(event)) {
    const courierName = getCourierActorName(event);
    if (courierName) return courierName;
  }

  if (actorName && !isSystemName(actorName)) return actorName;
  if (eventUserName && !isSystemName(eventUserName)) return eventUserName;
  // Ega 2026-12-08: tracking «tizim» deb yozgan, lekin faoliyat jurnalida so'rov kimdan kelgani bor (IP bilan) —
  // masalan «To'landi» ni Super Admin bosgan. Jurnaldagi ism — taxmin emas, shu amalning o'z qatori.
  const auditUserName = asCleanString(event.audit?.user_name);
  if (auditUserName && !isSystemName(auditUserName)) return auditUserName;
  if (isSystemActor) return t("tracking.roleValue.system");

  const isCurrentUserAction = Boolean(currentUser?.id) && String(event.changed_by) === String(currentUser?.id);
  if (isCurrentUserAction && currentUserName) return currentUserName;

  // Ism yo'q — rol nomi («Menejer»), inglizcha «Manager» emas.
  return getRoleLabel(t, event.changed_by_role) || t("tracking.roleValue.system");
};

const getActorRole = (event: TrackingEvent, currentUser?: User | null) => {
  const actorRole = asCleanString(event.actor?.role);
  const isCurrentUserAction = Boolean(currentUser?.id) && String(event.changed_by) === String(currentUser?.id);
  const isSystemActor = isSystemName(actorRole) || isSystemName(event.changed_by_role);

  if (isSystemActor && isCourierReturnToWaitingEvent(event) && getCourierActorName(event)) return "courier";
  const auditRole = asCleanString(event.audit?.user_role);
  if (isSystemActor && auditRole && !isSystemName(auditRole) && asCleanString(event.audit?.user_name)) return auditRole;

  if (actorRole && !isSystemName(actorRole)) return actorRole;
  if (event.changed_by_role && !isSystemName(event.changed_by_role)) return event.changed_by_role;
  if (isCurrentUserAction && !isSystemActor && currentUser?.role) return currentUser.role;
  return actorRole || event.changed_by_role;
};

const getActorPhone = (event: TrackingEvent, currentUser?: User | null) => {
  const actorPhone = asCleanString(event.actor?.phone_number) || asCleanString(event.actor?.phoneNumber);
  if (actorPhone) return actorPhone;

  if (
    Boolean(currentUser?.id) &&
    String(event.changed_by) === String(currentUser?.id) &&
    !isSystemName(event.actor?.name) &&
    !isSystemName(event.actor?.role)
  ) {
    return asCleanString(currentUser?.phone_number);
  }
  return "";
};

const getRoleLabel = (t: T, role?: string | null) => {
  if (!role) return "";
  const normalizedRole = normalizeKey(role);
  return t(`tracking.roleValue.${normalizedRole}`, { defaultValue: "" }) || humanize(role);
};

/** Matnli izohdagi `branch #12`, `market 7ga`, `post #3` — nomlar bilan. */
const formatNoteWithNames = (note: string, event: TrackingEvent, t: T, actor: string, context?: TrackingContext) => {
  let formattedNote = note;
  const branchName = getTrackingName(event, "branch") || context?.branchName || "";
  const postName = getTrackingName(event, "post") || context?.postName || "";
  const marketName = getTrackingName(event, "market") || context?.marketName || "";

  formattedNote = formattedNote.replace(
    /\bbranch\s*#?(\d+)\b/gi,
    (match, branchId: string) => context?.branchNamesById?.[branchId] || branchName || match.replace(`#${branchId}`, branchId),
  );
  formattedNote = formattedNote.replace(/\bmarket\s*#?(\d+)(ga|da|dan)?\b/gi, (match, marketId: string, suffix = "") => {
    const resolvedMarket = context?.marketNamesById?.[marketId] || marketName;
    return resolvedMarket ? `${resolvedMarket}${suffix}` : match;
  });
  formattedNote = formattedNote.replace(/\bpost\s*#?\d+\b/gi, postName || t("tracking.entity.post"));

  if (branchName && /dispatch qilindi|dispatch|jo'natildi|jonatildi/i.test(formattedNote)) {
    return {
      key: dispatchTemplateKey(branchName),
      params: { actor, post: postName || t("tracking.entity.postInSentence"), branch: branchName },
    };
  }
  return formattedNote;
};

type Template = { key: string; params: Record<string, string> };

/**
 * vbu7Wr3o: nomning o'zida «filial» so'zi bor («TEST Claude Surxondaryo filiali», «Филиал Самарканд») — jumlada
 * «… filiali filialiga» takrorlanmasin: shablon nomni o'zi qo'shimchasiz oladi (`dispatchToNamedBranch`).
 */
const BRANCH_WORD = /(^|[\s(«"])(filial|filiali|филиал[а-яё]*)($|[\s)»".,])/iu;
export const branchNameHasBranchWord = (name: string) => BRANCH_WORD.test(name.trim());

const dispatchTemplateKey = (branch: string) =>
  branchNameHasBranchWord(branch) ? "tracking.dynamic.dispatchToNamedBranch" : "tracking.dynamic.dispatchToBranch";

/**
 * vbu7Wr3o: filial menejeri / kuryer pochtani qabul qildi (`on the road → waiting`, `action: "post_received"`,
 * metadata `{ post_id, branch_name }` yoki `{ post_id, courier_name }`). Eski yozuvlar (`action: "waiting"`,
 * `changed_by: "system"`) — o'zgarmaydi.
 */
export const isPostReceivedEvent = (event: TrackingEvent) => normalizeKey(event.action) === "post_received";

/** 6kHnNH9j: `action: warehouse_returned` — ombor buyurtmasi bekor bo'lib, mahsulot omborga qaytdi. */
export const isWarehouseReturnedEvent = (event: TrackingEvent) => normalizeKey(event.action) === "warehouse_returned";

/**
 * COURIER-SCAN (ega, 2026-11-17): kuryer skani = qabul. `courier_scan_received` — kuryer buyurtmani skan bilan oldi
 * (holat → kutilmoqda, «pochtani qabul qildi» emas; metadata `{ post_id, courier_name }`);
 * `branch_post_received_by_courier_scan` — o'tkazma pochtasidagi buyurtma kuryer skani bilan filialga qabul qilindi
 * (metadata `{ post_id, branch_name, courier_name }`).
 */
export const isCourierScanReceivedEvent = (event: TrackingEvent) =>
  normalizeKey(event.action) === "courier_scan_received";
export const isBranchPostReceivedByCourierScanEvent = (event: TrackingEvent) =>
  normalizeKey(event.action) === "branch_post_received_by_courier_scan";

/**
 * HQ rad etilgan pochtadagi bekor buyurtmani jo'natgan filialga qaytardi (`cancelled_post_returned`, holat
 * o'zgarmaydi — `cancelled (sent)`); metadata `{ post_id, return_post_id, from_branch: "HQ", to_branch_id, to_branch_name }`.
 */
export const isCancelledPostReturnedEvent = (event: TrackingEvent) => {
  const action = normalizeKey(event.action);
  return action === "cancelled_post_returned" || action === "canceled_post_returned";
};

/**
 * Bosh ofis «Universal qabul»da bekor buyurtmani pochtasiz — filialdan yoki (ega 2026-12-21) kuryerdan — skaner
 * bilan oldi (`cancelled_hq_scan_received`, holat o'zgarmaydi — `cancelled`); metadata `{ source_type: "BRANCH" |
 * "COURIER", source_branch, source_courier, received_by_hq: true }`. Oldin tanilmasdi: «buyurtmani bekor qildi»
 * jumlasi va xom «Cancelled Hq Scan Received» belgisi chiqardi (staging, 2026-12-22).
 */
export const isCancelledHqScanReceivedEvent = (event: TrackingEvent) =>
  normalizeKey(event.action) === "cancelled_hq_scan_received";

/**
 * Ega 2026-12-20: bekor pochtada qabul qilinmadi — buyurtma jo'natuvchining bekorlariga qaytdi
 * (`cancelled_post_unreceived`, `cancelled (sent)` → `cancelled`); metadata `{ canceled_post_id, by_hq, by_branch_name,
 * returned_to: "COURIER" | "BRANCH", courier_name, to_branch_name }`.
 */
export const isCancelledPostUnreceivedEvent = (event: TrackingEvent) =>
  normalizeKey(event.action) === "cancelled_post_unreceived";

/**
 * Kuryer jo'natilgan pochtadagi buyurtma kelmaganini bildirdi — qaytarish so'rovi (`courier_return_requested`);
 * metadata `{ post_id }`. Eski yozuvlarda holat o'zgarmaydi (`on the road`); 2026-12-04 dan buyurtma kuryerda
 * «Kutilmoqda» qoladi (`on the road → waiting`, metadata `source`: `not_arrived` — «kelmagan» tugmasi, `post_receive`
 * — pochta qabulida topilmagan). Backend izohi jumlada takrorlanmaydi.
 */
export const isCourierReturnRequestedEvent = (event: TrackingEvent) =>
  normalizeKey(event.action) === "courier_return_requested";

/**
 * 2026-12-04 — kuryerdagi («Kutilmoqda») qaytarish so'rovining natijasi, holat o'zgarmaydi: kuryer topdi
 * (`courier_return_withdrawn`), admin tasdiqladi (`return_request_approved`) yoki rad etdi (`return_request_rejected`).
 */
const RETURN_REQUEST_OUTCOME_TEMPLATES: Record<string, string> = {
  courier_return_withdrawn: "courierReturnWithdrawn",
  return_request_approved: "returnRequestApproved",
  return_request_rejected: "returnRequestRejected",
};
export const returnRequestOutcomeTemplate = (event: TrackingEvent): string | null =>
  RETURN_REQUEST_OUTCOME_TEMPLATES[normalizeKey(event.action)] ?? null;

/** `courier_return_requested` jumlasi: eski (yo'lda qoldi) yoki 2026-12-04 dan (kuryerda «Kutilmoqda» qoldi). */
const courierReturnRequestedTemplate = (event: TrackingEvent): string => {
  const metadata = isRecord(event.metadata) ? event.metadata : {};
  const source = typeof metadata.source === "string" ? metadata.source : null;
  if (normalizeKey(source) === "post_receive") return "courierReturnRequestedFromPost";
  const newStatus = normalizeKey(event.new_value?.status ?? event.to_status);
  return newStatus === "waiting" ? "courierReturnRequestedKept" : "courierReturnRequested";
};

/**
 * Filial menejeri o'z filialiga jo'natilgan o'tkazma pochtasidagi buyurtma kelmaganini bildirdi — qaytarish so'rovi
 * (`branch_return_requested`, holat o'zgarmaydi — `on the road`; ega qarori 2026-11-04). Kuryer yozuvidan alohida
 * yorliq — tarixda kim bildirgani ko'rinsin. Backend izohi jumlada takrorlanmaydi.
 */
export const isBranchReturnRequestedEvent = (event: TrackingEvent) =>
  normalizeKey(event.action) === "branch_return_requested";

const POST_LEFT_BEHIND_REASON_CODES = new Set(["not_found", "damaged", "next_bag", "other"]);

/**
 * ZQ5cb1KC: Bosh ofis jo'natishidagi izlar — holat o'zgarmaydi, xom «Post Left Behind» emas.
 * `post_left_behind` (metadata `{ post_id, reason, reason_label, note }`), `post_unscanned_selected` (superadmin
 * skansiz tanladi, `{ post_id, reason }` — erkin matn), `post_manual_entry` (QR o'qilmadi, EL qo'lda, `{ post_id }`),
 * `post_hq_unscanned_received` (TC8: Bosh ofis qoldirgan buyurtma filial skanerida qabul qilindi, `{ post_id }`).
 */
const getHqDispatchSelectionTemplate = (
  event: TrackingEvent,
  t: T,
  dynamic: (name: string, params?: Record<string, string>) => Template,
): Template | null => {
  const action = normalizeKey(event.action);
  if (
    action !== "post_left_behind" &&
    action !== "post_unscanned_selected" &&
    action !== "post_manual_entry" &&
    action !== "post_hq_unscanned_received"
  ) {
    return null;
  }
  const metadata = isRecord(event.metadata) ? event.metadata : {};
  const postNo = asCleanString(metadata.post_id);
  const pick = (name: string, params: Record<string, string> = {}) =>
    postNo ? dynamic(name, { ...params, postNo }) : dynamic(`${name}Short`, params);

  if (action === "post_manual_entry") return pick("postManualEntry");
  // TC8: Bosh ofis qoldirgan buyurtma filial qabulida skanerlanib olindi — «Bosh ofis skanerlamagan».
  if (action === "post_hq_unscanned_received") return pick("postHqUnscannedReceived");
  if (action === "post_unscanned_selected") {
    return pick("postUnscannedSelected", { reason: asCleanString(metadata.reason) || asCleanString(event.note) || "—" });
  }
  const code = asCleanString(metadata.reason);
  const label = POST_LEFT_BEHIND_REASON_CODES.has(code)
    ? t(`tracking.postLeftBehindReason.${code}`)
    : asCleanString(metadata.reason_label) || asCleanString(event.note) || "—";
  const note = asCleanString(metadata.note);
  return pick("postLeftBehind", { reason: note ? `${label} — ${note}` : label });
};

/**
 * Jumla shabloni (`tracking.dynamic.*`) yoki — mos shablon bo'lmasa — `null` (izoh alohida).
 * Shablonlar `{{actor}}` bilan; sahifa aktyorni qalin va rol nomi bilan chizadi.
 */
const getSentenceTemplate = (
  event: TrackingEvent,
  t: T,
  actor: string,
  context?: TrackingContext,
): Template | null => {
  const oldStatus = normalizeKey(event.old_value?.status ?? event.from_status);
  const newStatus = normalizeKey(event.new_value?.status ?? event.to_status);
  const transition = `${oldStatus}->${newStatus}`;
  const branch = getTrackingName(event, "branch") || context?.branchName || t("tracking.entity.branch");
  // Gap o'rtasida: nomi noma'lum pochta — kichik harf bilan («… pochtani HQ'dan Urgut filialiga jo'natdi», D-05).
  const post = getTrackingName(event, "post") || context?.postName || t("tracking.entity.postInSentence");
  const market = getTrackingName(event, "market") || context?.marketName || t("tracking.entity.market");
  const dynamic = (name: string, params: Record<string, string> = {}): Template => ({
    key: `tracking.dynamic.${name}`,
    params: { actor, ...params },
  });

  // Ega 2026-12-07: faqat jurnalda bor amal (tahrir, operator, qo'shimcha xarajat…) — o'z jumlasi.
  if (isAuditOnlyEvent(event)) {
    const auditKey = AUDIT_SENTENCE_KEYS[String(event.action ?? "")];
    return auditKey ? { key: `tracking.audit.sentence.${auditKey}`, params: { actor } } : null;
  }

  const hqDispatch = getHqDispatchSelectionTemplate(event, t, dynamic);
  if (hqDispatch) return hqDispatch;

  if (isBulkCourierAssignEvent(event)) return dynamic("assignedToCourier");
  // 6kHnNH9j: ombor buyurtmasining omborga qaytishi (`→ returned_to_market`, lekin marketga topshirish emas).
  if (isWarehouseReturnedEvent(event)) return dynamic("warehouseReturnedByActor");
  const returnReason = getReturnInitiatedReason(event);
  if (returnReason !== null) return dynamic("returnInitiated", { reason: returnReason || "—" });
  // Usul hodisadan («QR orqali», «qo'lda tasdiq — sabab», «QR'siz») — endi «QR tasdiq bilan» qotirib yozilmaydi.
  const handover = readCancelHandoverInfo(event);
  if (handover) {
    return dynamic("returnedToMarketByActor", { market, method: formatCancelHandoverMethod(t, handover) ?? "" });
  }
  if (isCancelledPostCreatedEvent(event)) return dynamic("cancelledPostCreated");
  if (isCancelledPostReceivedEvent(event)) {
    const role = normalizeKey(event.actor?.role ?? event.changed_by_role);
    const note = normalizeKey(event.note ?? event.description);
    const metadata = isRecord(event.metadata) ? event.metadata : {};
    // Aniq bayroq ustun: filial registratori o'z filialida qabul qilsa `received_by_hq: false` — joy filial.
    const isHqReceiver =
      typeof metadata.received_by_hq === "boolean"
        ? metadata.received_by_hq
        : ["admin", "superadmin", "registrator"].includes(role) ||
          note.includes("market_handover") ||
          note.includes("received_by_hq");
    // Joy nomi (`metadata.destination_branch`, «Urgut filiali (UR, ID: 12)» → «Urgut filiali»); HQ'da — HQ nomi.
    const place = isHqReceiver
      ? (context?.hqName ?? null)
      : cleanBranchLabel(metadata.destination_branch ?? metadata.destination_branch_name);
    if (place) return dynamic("cancelledPostReceivedAtPlace", { place });
    return dynamic(isHqReceiver ? "cancelledPostReceivedAtHq" : "cancelledPostReceivedAtBranch");
  }
  // HQ bekor buyurtmani jo'natgan filialga qaytardi (holat o'zgarmaydi): metadata `{ to_branch_name }`.
  if (isCancelledPostReturnedEvent(event)) {
    const metadata = isRecord(event.metadata) ? event.metadata : {};
    const to = cleanBranchLabel(metadata.to_branch_name);
    if (!to) return dynamic("cancelledPostReturnedShort");
    return dynamic(
      branchNameHasBranchWord(to) ? "cancelledPostReturnedToNamedBranch" : "cancelledPostReturnedToBranch",
      { branch: to },
    );
  }
  if (isCancelledHqScanReceivedEvent(event)) {
    const metadata = isRecord(event.metadata) ? event.metadata : {};
    const fromCourier = String(metadata.source_type ?? "").toUpperCase() === "COURIER";
    const name = fromCourier ? asCleanString(metadata.source_courier) : cleanBranchLabel(metadata.source_branch);
    return dynamic(fromCourier ? "cancelledHqScanReceivedFromCourier" : "cancelledHqScanReceivedFromBranch", {
      name: name ? ` (${name})` : "",
    });
  }
  if (isCancelledPostUnreceivedEvent(event)) {
    const metadata = isRecord(event.metadata) ? event.metadata : {};
    const toCourier = String(metadata.returned_to ?? "").toUpperCase() === "COURIER";
    const name = toCourier ? asCleanString(metadata.courier_name) : cleanBranchLabel(metadata.to_branch_name);
    const post = asCleanString(metadata.canceled_post_id);
    return dynamic(toCourier ? "cancelledPostUnreceivedToCourier" : "cancelledPostUnreceivedToBranch", {
      name: name ? ` (${name})` : "",
      post: post ? ` №${post}` : "",
    });
  }
  if (isCourierReturnRequestedEvent(event)) return dynamic(courierReturnRequestedTemplate(event));
  if (isBranchReturnRequestedEvent(event)) return dynamic("branchReturnRequested");
  const returnRequestOutcome = returnRequestOutcomeTemplate(event);
  if (returnRequestOutcome) return dynamic(returnRequestOutcome);
  if (isCourierScanReceivedEvent(event)) {
    // Migratsiya 240 eski «Yo'lda» skan qatorlarini tizim nomidan ko'chiradi — «Tizim buyurtmani skan bilan oldi»
    // deyilmasin: tizim faqat holatni o'tkazdi, skanni kuryer qilgan.
    return dynamic(isSystemEvent(event) ? "courierScanReceivedBySystem" : "courierScanReceived");
  }
  if (isBranchPostReceivedByCourierScanEvent(event)) {
    // Faqat yozuvdagi filial nomi (yozuv paytidagi) — buyurtmaning JORIY filiali emas (`postReceivedAtBranch` kabi).
    const receivedAt = getTrackingName(event, "branch");
    return receivedAt
      ? dynamic("branchPostReceivedByCourierScanAt", { branch: receivedAt })
      : dynamic("branchPostReceivedByCourierScan");
  }
  // Jo'natilgan pochta boshqa filialga o'tkazildi (holat o'zgarmaydi): metadata `{ from_branch_name, to_branch_name }`.
  // 2026-11-16: operatori yo'q buyurtmaga keyin operator biriktirildi — holat o'zgarmaydi (sotilganda «sotdi» emas).
  if (normalizeKey(event.action) === "operator_assigned") {
    const operator = typeof event.new_value?.operator === "string" ? event.new_value.operator.trim() : "";
    return operator ? dynamic("operatorAssigned", { operator }) : dynamic("operatorAssignedShort");
  }
  if (normalizeKey(event.action) === "post_branch_reassigned") {
    const metadata = isRecord(event.metadata) ? event.metadata : {};
    const from = cleanBranchLabel(metadata.from_branch_name);
    const to = cleanBranchLabel(metadata.to_branch_name);
    return from && to ? dynamic("postBranchReassigned", { post, from, to }) : dynamic("postBranchReassignedShort", { post });
  }
  if (normalizeKey(event.action) === "created" || (!oldStatus && (newStatus === "new" || newStatus === "created"))) {
    return dynamic("createdByActor");
  }
  if (transition === "new->received") return dynamic("acceptedAtHq");
  // vbu7Wr3o: qabul yozuvi `on_the_road->waiting` umumiy jumlasidan («… kutilmoqda holatiga qaytardi») OLDIN.
  if (isPostReceivedEvent(event)) {
    // Faqat yozuvdagi filial nomi (yozuv paytidagi) — buyurtmaning JORIY filiali (`context.branchName`) emas.
    const receivedAt = getTrackingName(event, "branch");
    return receivedAt ? dynamic("postReceivedAtBranch", { branch: receivedAt }) : dynamic("postReceived");
  }
  if (transition === "received->on_the_road") {
    return { key: dispatchTemplateKey(branch), params: { actor, post, branch } };
  }
  if (transition === "waiting->on_the_road") return dynamic("sentToCourier");
  if (transition === "on_the_road->waiting") return dynamic("returnedToWaiting");
  if (newStatus === "cancelled") return dynamic("cancelledByActor");
  // Ega 2026-12-07: qisman sotuv — «qisman sotdi» (narx o'zgarishi audit blokida).
  if (newStatus === "sold") return dynamic(normalizeKey(event.action) === "partly_sold" ? "partlySoldByActor" : "soldByActor");
  if (oldStatus === "cancelled_sent" && newStatus === "closed") {
    return dynamic("cancelledOrderHandedToMarket", {
      market,
      method: formatCancelHandoverMethod(t, { method: "qr", reason: null }) ?? "",
    });
  }
  return null;
};

/** Yozuv ikonkasi (`.el-stat-icon` doirasi) — maketlardagidek hodisa turiga qarab. */
const getEventIcon = (event: TrackingEvent, templateKey: string | null): LucideIcon => {
  switch (templateKey) {
    case "tracking.dynamic.returnInitiated":
      return Undo2;
    case "tracking.dynamic.cancelledPostReturnedToBranch":
    case "tracking.dynamic.cancelledPostReturnedToNamedBranch":
    case "tracking.dynamic.cancelledPostReturnedShort":
    case "tracking.dynamic.courierReturnRequested":
    case "tracking.dynamic.branchReturnRequested":
      return RotateCcw;
    case "tracking.dynamic.cancelledPostUnreceivedToCourier":
    case "tracking.dynamic.cancelledPostUnreceivedToBranch":
      return PackageX;
    case "tracking.dynamic.returnedToMarketByActor":
    case "tracking.dynamic.cancelledOrderHandedToMarket":
      return Store;
    case "tracking.dynamic.warehouseReturnedByActor":
      return Warehouse;
    case "tracking.dynamic.assignedToCourier":
    case "tracking.dynamic.sentToCourier":
    case "tracking.dynamic.courierScanReceived":
    case "tracking.dynamic.courierScanReceivedBySystem":
      return Truck;
    case "tracking.dynamic.cancelledPostCreated":
      return Send;
    case "tracking.dynamic.cancelledPostReceivedAtHq":
    case "tracking.dynamic.cancelledPostReceivedAtBranch":
    case "tracking.dynamic.cancelledPostReceivedAtPlace":
    case "tracking.dynamic.cancelledHqScanReceivedFromCourier":
    case "tracking.dynamic.cancelledHqScanReceivedFromBranch":
    case "tracking.dynamic.acceptedAtHq":
    case "tracking.dynamic.postReceived":
    case "tracking.dynamic.postReceivedAtBranch":
    case "tracking.dynamic.branchPostReceivedByCourierScan":
    case "tracking.dynamic.branchPostReceivedByCourierScanAt":
      return Inbox;
    case "tracking.dynamic.dispatchToBranch":
    case "tracking.dynamic.dispatchToNamedBranch":
      return Mail;
    case "tracking.dynamic.returnedToWaiting":
      return Clock;
    case "tracking.dynamic.createdByActor":
      return Plus;
    case "tracking.dynamic.operatorAssigned":
    case "tracking.dynamic.operatorAssignedShort":
    case "tracking.audit.sentence.operatorAssigned":
      return UserCheck;
    case "tracking.audit.sentence.updated":
      return Pencil;
    case "tracking.audit.sentence.rollback":
    case "tracking.audit.sentence.returnRequested":
      return Undo2;
    default: {
      const key = resolveDisplayOrderStatus(event.new_value?.status ?? event.to_status);
      return key ? ORDER_STATUS_REGISTRY[key].icon : CircleDot;
    }
  }
};

/** Aktyor o'rnini belgilovchi (jumlani «oldin · aktyor · keyin» ga ajratish uchun). */
const ACTOR_MARK = "\u0001";

export type TrackingDetail = { label: string; value: string; kind?: "phone" };

export interface TrackingEventView {
  /** Amal nomi («Qaytarish so'raldi», «Holat o'zgartirildi») — holat o'zgarmagan yozuvda belgi. */
  actionName: string;
  actor: string;
  /** Aktyor roli («Ro'yxatchi», «Menejer») — jumla boshida. */
  roleLabel: string;
  /** Shablon jumla aktyor atrofida bo'lingan: `before` + rol + **aktyor** + `after`. */
  sentence: { before: string; after: string };
  /** Shablonga tushmagan matnli izoh (`Izoh: …` bloki). */
  note: string;
  details: TrackingDetail[];
  oldStatus: string | null;
  newStatus: string | null;
  icon: LucideIcon;
  /** 6kHnNH9j: omborga qaytish — yangi holat belgisi «Omborga qaytdi» («Marketga topshirildi» emas). */
  warehouseReturn: boolean;
}

export const describeTrackingEvent = (
  event: TrackingEvent,
  t: T,
  currentUser?: User | null,
  context?: TrackingContext,
): TrackingEventView => {
  const actionKey = normalizeKey(event.action);
  const actionLabelKey = event.action ? (actionLabelMap[event.action] ?? actionLabelMap[actionKey]) : undefined;
  const actionName =
    getReturnInitiatedReason(event) !== null
      ? t("tracking.action.returnRequested")
      : isBulkCourierAssignEvent(event)
        ? t("tracking.action.courierAssigned")
        : isCancelledPostCreatedEvent(event)
          ? t("tracking.action.cancelledPostCreated")
          : isCancelledPostReceivedEvent(event)
            ? t("tracking.action.cancelledPostReceived")
            : actionLabelKey
              ? t(actionLabelKey)
              : humanize(event.action);

  const actor = getActorName(event, t, currentUser);
  const roleLabel = getRoleLabel(t, getActorRole(event, currentUser));

  let template = getSentenceTemplate(event, t, actor, context);
  // Faqat-jurnal amali: jumla bor bo'lsa — backend matni (o'zbekcha) takrorlanmaydi, izoh — jurnaldagi sabab.
  let note = template && isAuditOnlyEvent(event) ? String(event.audit?.note ?? "").trim() : "";
  if (!template) {
    const formatted = formatNoteWithNames(translateNote(t, event.note || event.description), event, t, actor, context);
    if (typeof formatted === "string") note = formatted;
    else template = formatted;
  }
  // Ega 2026-12-18 (BE #975): qaytarish sababi — jurnal izohi (`audit.note`), holat yozuvining o'zida ham.
  const rollbackReason = event.audit?.actions?.includes("order.rollback") ? String(event.audit.note ?? "").trim() : "";
  if (rollbackReason && !note.includes(rollbackReason)) {
    const reasonNote = t("tracking.rollbackReason", { reason: rollbackReason });
    note = note ? `${note} · ${reasonNote}` : reasonNote;
  }

  const sentence = (() => {
    if (!template) return { before: "", after: "" };
    const text = t(template.key, { ...template.params, actor: ACTOR_MARK });
    const index = text.indexOf(ACTOR_MARK);
    if (index < 0) return { before: "", after: ` — ${text}` };
    return { before: text.slice(0, index), after: text.slice(index + ACTOR_MARK.length) };
  })();
  const sentenceText = `${sentence.before} ${actor} ${sentence.after} ${note}`.toLowerCase();

  // Bog'liq va qo'shimcha ma'lumotlar: jumlada allaqachon bor nom takrorlanmaydi.
  const seen = new Set<string>([normalizeKey(actor)]);
  const details: TrackingDetail[] = [];
  const pushDetail = (detail: TrackingDetail) => {
    const key = normalizeKey(detail.value);
    if (!key || seen.has(key) || sentenceText.includes(detail.value.toLowerCase())) return;
    seen.add(key);
    details.push(detail);
  };

  const actorPhone = getActorPhone(event, currentUser);
  if (actorPhone) pushDetail({ label: t("tracking.entity.phone"), value: actorPhone, kind: "phone" });
  const relatedEntity = getRelatedEntity(event);
  for (const detail of getRelatedDetails(event)) {
    if (normalizeKey(detail.value) === normalizeKey(actor) && detail.type === relatedEntity?.type) continue;
    pushDetail({
      label: t(`tracking.entity.${detail.type}`, { defaultValue: humanize(detail.type) }),
      value: detail.value,
      kind: detail.type === "phone" ? "phone" : undefined,
    });
  }
  for (const detail of getAdditionalDetails(event, t, context)) {
    pushDetail({ label: t(`tracking.field.${detail.key}`, { defaultValue: detail.label }), value: detail.value });
  }

  return {
    actionName,
    actor,
    roleLabel,
    sentence,
    note,
    details,
    oldStatus: event.old_value?.status ?? event.from_status ?? null,
    newStatus: event.new_value?.status ?? event.to_status ?? null,
    icon: getEventIcon(event, template?.key ?? null),
    warehouseReturn: isWarehouseReturnedEvent(event),
  };
};
