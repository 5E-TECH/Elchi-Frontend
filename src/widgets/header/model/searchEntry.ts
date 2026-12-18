import type { GlobalSearchItem } from "../../../features/search/api/useGlobalSearch";
import { orderDisplayStatus, orderNumberOf, orderSearchPhone } from "../../../entities/order";
import type { OrderListItem } from "../../../entities/order/types/order";
import { formatPhone } from "../../../shared/lib/formatPhone";
import { splitByMatches } from "../../../shared/lib/searchMatch";

/**
 * Global qidiruv natijasini ko'rinishga tayyorlash: qaysi guruh (maket: «Buyurtmalar», «Foydalanuvchilar»),
 * qayerga olib boradi va qaysi qo'shimcha belgilar bor (buyurtma holati, foydalanuvchi roli).
 *
 * O'tish yo'llari avvalgidek (header'ning eski xulqi): foydalanuvchi → `/all-users/:id`,
 * buyurtma → `/orders/edit/:id`; boshqa turdagi natija hech qayerga olib bormaydi (faqat ro'yxat yopiladi).
 */

export type SearchEntryKind = "orders" | "users" | "other";

export type SearchEntry = {
  /** Ro'yxatdagi kalit (`item.id`). */
  key: string;
  kind: SearchEntryKind;
  /** `null` — o'tish yo'q. */
  href: string | null;
  /** Backend sarlavhasi; buyurtmada «Order #123» bo'lsa `orderId` alohida beriladi (matn locale'dan). */
  title: string;
  orderId: string | null;
  subtitle: string | null;
  /** Buyurtma holati (`metadata.status`) — bo'lsa holat belgisi chiziladi. */
  status: string | null;
  /** Foydalanuvchi roli (`metadata.role` yoki `type`). */
  role: string | null;
  /** Foydalanuvchi telefoni (`metadata.phone_number`); buyurtmada — ko'rsatiladigan (mos kelgan) mijoz raqami. */
  phone: string | null;
  /** Buyurtma: mijoz ismi (pastki qatorda alohida — belgilash va «Qo'shimcha raqam» yorlig'i uchun). */
  customerName?: string | null;
  /**
   * Buyurtma qo'shimcha raqami bo'yicha topildi (ega 2026-12-19) — `phone` o'sha raqam, yonida «Qo'shimcha raqam»
   * yorlig'i: aks holda foydalanuvchi asosiy raqamni ko'rib, nega shu buyurtma chiqqanini tushunmaydi.
   */
  phoneIsExtra?: boolean;
  item: GlobalSearchItem;
};

/** Eski header'dagi ro'yxat aynan (identity manbasidan kelgan har natija ham foydalanuvchi). */
const USER_TYPES = new Set(["manager", "courier", "admin", "registrator", "market", "operator", "user"]);

const text = (value: unknown): string | null => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

const ORDER_TITLE = /^order\s*#\s*(.+)$/i;

export const toSearchEntry = (item: GlobalSearchItem): SearchEntry => {
  const sourceId = item.sourceId ?? text(item.raw.sourceId) ?? "";
  const type = (item.type ?? "").toLowerCase();
  const source = (item.source ?? "").toLowerCase();
  const metadata = item.metadata ?? {};

  const isUser = source === "identity" || USER_TYPES.has(type);
  const isOrder = !isUser && (source === "orders" || source === "order" || type === "order");

  if (isUser) {
    return {
      key: item.id,
      kind: "users",
      href: sourceId ? `/all-users/${sourceId}` : null,
      title: item.title,
      orderId: null,
      subtitle: item.subtitle ?? null,
      status: null,
      role: text(metadata.role) ?? (type || null),
      phone: text(metadata.phone_number),
      item,
    };
  }

  if (isOrder) {
    const orderId = sourceId || text(item.raw.order_id) || text(item.raw.id) || "";
    const titleId = ORDER_TITLE.exec(item.title)?.[1]?.trim() ?? null;
    return {
      key: item.id,
      kind: "orders",
      href: orderId ? `/orders/edit/${orderId}` : null,
      title: item.title,
      orderId: titleId,
      subtitle: item.subtitle ?? null,
      // «Omborga qaytdi» (BE #936): indeks `display_status` bersa — o'sha.
      status: text(orderDisplayStatus(metadata)),
      role: null,
      phone: null,
      item,
    };
  }

  return {
    key: item.id,
    kind: "other",
    href: null,
    title: item.title,
    orderId: null,
    subtitle: item.subtitle ?? item.type ?? item.source ?? null,
    status: null,
    role: null,
    phone: null,
    item,
  };
};

/**
 * Rol ro'yxatidan (`GET /orders?search=`, `useOrderSearch`) kelgan buyurtma: sarlavha — ko'rinadigan raqam
 * («Buyurtma №EL-100081», yorliqdagi), ostida mijoz ismi va telefoni, yonida holat. Ochish — `/orders/edit/:id`.
 * Qo'shimcha raqam bo'yicha topilsa (`query`) — asosiy raqam o'rniga o'sha raqam (`phoneIsExtra`).
 */
export const orderToSearchEntry = (order: OrderListItem, query = ""): SearchEntry => {
  const id = String(order.id);
  const number = orderNumberOf(order);
  const customer = order.customer;
  const name = text(customer?.name);
  const matched = orderSearchPhone(order, query);
  const phone = matched.phone ? formatPhone(matched.phone) : null;
  const subtitle = [name, phone].filter(Boolean).join(" · ");
  return {
    key: `order:${id}`,
    kind: "orders",
    href: `/orders/edit/${id}`,
    title: number,
    orderId: number,
    subtitle: subtitle || null,
    status: text(orderDisplayStatus(order)),
    role: null,
    phone,
    customerName: name,
    phoneIsExtra: matched.extra,
    item: {
      id: `order:${id}`,
      sourceId: id,
      title: number,
      source: "order",
      type: "order",
      raw: order as unknown as Record<string, unknown>,
    },
  };
};

export const SEARCH_GROUP_ORDER: readonly SearchEntryKind[] = ["orders", "users", "other"];

export type SearchGroup = { kind: SearchEntryKind; entries: SearchEntry[] };

/** Natijalarni maketdagi tartibda guruhlaydi (buyurtmalar → foydalanuvchilar → boshqa); bo'sh guruh tushib qoladi. */
export const groupSearchEntries = (entries: readonly SearchEntry[]): SearchGroup[] =>
  SEARCH_GROUP_ORDER.map((kind) => ({ kind, entries: entries.filter((entry) => entry.kind === kind) })).filter(
    (group) => group.entries.length > 0,
  );

/**
 * Matndagi qidiruv so'zi bo'laklari (ajratib ko'rsatish uchun), katta-kichik harf farqsiz; telefon / buyurtma raqami
 * formatdan qat'i nazar raqamlari bo'yicha (2026-12-19, `shared/lib/searchMatch`).
 */
export const splitByQuery = (value: string, query: string): { text: string; match: boolean }[] => {
  const parts = splitByMatches(value, query);
  return parts.length ? parts : [{ text: value, match: false }];
};
