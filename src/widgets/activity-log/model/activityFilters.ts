import { humanizeAction, type ActivityActionsCatalog, type ActivityLogParams } from "../../../entities/activity-log";
import type { SelectOption } from "../../../shared/ui/primitives";

/** Faoliyat jurnali filtrlari (maket `superadmin-activity-logs-list`). */
export type ActivityLogFilterValues = {
  search: string;
  /** Ega 2026-12-07: «Buyurtma ID yoki telefon» — shu buyurtma(lar)ga bog'liq hamma yozuvlar (`order_ref`). */
  orderRef: string;
  service: string;
  action: string;
  entityType: string;
  userId: string;
  dateFrom: string;
  dateTo: string;
};

export const EMPTY_ACTIVITY_FILTERS: ActivityLogFilterValues = {
  search: "",
  orderRef: "",
  service: "",
  action: "",
  entityType: "",
  userId: "",
  dateFrom: "",
  dateTo: "",
};

/** Filtr → URL kaliti (backend nomlari bilan bir xil). `order_ref` — buyurtma sahifasidan havola (ega 2026-12-07). */
export const ACTIVITY_FILTER_PARAMS: Record<keyof ActivityLogFilterValues, string> = {
  search: "search",
  orderRef: "order_ref",
  service: "service",
  action: "action",
  entityType: "entity_type",
  userId: "user_id",
  dateFrom: "from",
  dateTo: "to",
};
const FILTER_KEYS = Object.keys(EMPTY_ACTIVITY_FILTERS) as (keyof ActivityLogFilterValues)[];
const MAX_TEXT = 100;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** URL → filtrlar; buzuq sana e'tiborsiz. */
export const readActivityFilters = (params: URLSearchParams): ActivityLogFilterValues => {
  const next = { ...EMPTY_ACTIVITY_FILTERS };
  FILTER_KEYS.forEach((key) => {
    const raw = (params.get(ACTIVITY_FILTER_PARAMS[key]) ?? "").trim().slice(0, MAX_TEXT);
    const isDate = key === "dateFrom" || key === "dateTo";
    if (!isDate || (ISO_DAY.test(raw) && !Number.isNaN(Date.parse(raw)))) next[key] = raw;
  });
  return next;
};

/** O'zgargan filtrlarni URL'ga yozadi (bo'sh qiymat — kalitsiz). */
export const writeActivityFilters = (params: URLSearchParams, patch: Partial<ActivityLogFilterValues>) => {
  FILTER_KEYS.forEach((key) => {
    const value = patch[key];
    if (value === undefined) return;
    if (value.trim()) params.set(ACTIVITY_FILTER_PARAMS[key], value.trim());
    else params.delete(ACTIVITY_FILTER_PARAMS[key]);
  });
};

export type SheetValues = Pick<ActivityLogFilterValues, "service" | "action" | "entityType" | "userId">;

export const countSheetFilters = (values: SheetValues) =>
  [values.service, values.action, values.entityType.trim(), values.userId.trim()].filter(Boolean).length;

export const hasActivityFilters = (values: ActivityLogFilterValues) =>
  Boolean(
    values.search.trim() || values.orderRef.trim() || countSheetFilters(values) || values.dateFrom || values.dateTo,
  );

/** `YYYY-MM-DD` (mahalliy kun) → kun boshi / oxiri ISO (avvalgi `dayjs().startOf/endOf("day")` bilan bir xil). */
const dayBoundary = (day: string, end: boolean): string | undefined => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return undefined;
  const [, y, m, d] = match.map(Number);
  const date = end ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d, 0, 0, 0, 0);
  return date.toISOString();
};

/**
 * So'rov parametrlari: bo'sh qiymat yuborilmaydi, matn chetlari kesiladi, `from` — kun boshi, `to` — kun oxiri.
 * `entityTypeParam` — «Buyurtma» → `Order` (`useActivityLabels`).
 */
export const buildActivityLogParams = (
  filters: ActivityLogFilterValues,
  page: number,
  limit: number,
  entityTypeParam: (input: string) => string = (input) => input.trim(),
): ActivityLogParams => {
  const next: ActivityLogParams = { page, limit };
  const search = filters.search.trim();
  if (search) next.search = search;
  const orderRef = filters.orderRef.trim();
  if (orderRef) next.order_ref = orderRef;
  if (filters.service) next.service = filters.service;
  if (filters.action) next.action = filters.action;
  if (filters.entityType.trim()) next.entity_type = entityTypeParam(filters.entityType);
  if (filters.userId.trim()) next.user_id = filters.userId.trim();
  const from = dayBoundary(filters.dateFrom, false);
  const to = dayBoundary(filters.dateTo, true);
  if (from) next.from = from;
  if (to) next.to = to;
  return next;
};

export type ActionOptionLabels = {
  /** Tarjima qilingan fe'l yorlig'i (ru/en); `undefined` — reyestr yorlig'i. */
  action?: (action: string) => string | undefined;
  /** Guruh nomi (kategoriya kaliti + backend nomi → tarjima). */
  category?: (key: string | null, fallback: string | null) => string | undefined;
};

/** «Amal» variantlari: «Barchasi» + kategoriya guruhlari (`categories` tartibida). */
export const buildActionOptions = (
  catalog: ActivityActionsCatalog | undefined,
  allLabel: string,
  labels: ActionOptionLabels = {},
): SelectOption[] => {
  const all: SelectOption = { value: "", label: allLabel };
  if (!catalog) return [all];
  const { registry, categories, actions } = catalog;
  const verbLabel = (action: string, backendLabel?: string) =>
    labels.action?.(action) || backendLabel || humanizeAction(action) || action;
  if (!registry.length) {
    return [all, ...actions.map((action) => ({ value: action, label: verbLabel(action) }))];
  }
  const order = new Map(categories.map((category, index) => [category.key, index]));
  const groupOf = (category: string | null, categoryLabel: string | null) => {
    const fallback = categories.find((item) => item.key === category)?.label ?? categoryLabel ?? null;
    return labels.category ? labels.category(category, fallback) : (fallback ?? undefined);
  };
  const seen = new Set<string>();
  const known = registry
    .filter((item) => {
      if (seen.has(item.action)) return false;
      seen.add(item.action);
      return true;
    })
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const left = order.get(a.item.category ?? "") ?? Number.MAX_SAFE_INTEGER;
      const right = order.get(b.item.category ?? "") ?? Number.MAX_SAFE_INTEGER;
      return left - right || a.index - b.index;
    })
    .map(({ item }) => ({
      value: item.action,
      label: verbLabel(item.action, item.label),
      group: groupOf(item.category, item.categoryLabel),
      searchText: item.action,
    }));
  // Reyestrda yo'q, lekin ro'yxatda bor fe'l (yangi backend fe'li) — oxirida, guruhsiz.
  const rest = actions
    .filter((action) => !seen.has(action))
    .map((action) => ({ value: action, label: verbLabel(action), searchText: action }));
  return [all, ...known, ...rest];
};
