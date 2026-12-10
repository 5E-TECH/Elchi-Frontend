import { api } from "../../../shared/api/instance";
import { API_ENDPOINTS } from "../../../shared/api";
import i18n from "../../../i18n";
import type { PaginatedResponse } from "../../../shared/types/pagination";
import type {
  Branch,
  BranchParams,
  BranchType,
  Employee,
  SentBatchBranchParams,
  SentBatchBranchRow,
} from "../model/types";
import { extractPaginationMeta } from "../../../shared/lib/paginationMeta";
import { getErrorStatus } from "../../../shared/lib/errorKind";

const normalizeBranchType = (value: unknown): BranchType | undefined => {
  const normalized = String(value ?? "").toUpperCase();

  if (normalized === "HQ") return "HQ";
  if (normalized === "PICKUP") return "PICKUP";
  if (normalized === "REGIONAL" || normalized === "REGION") return "REGIONAL";
  if (normalized === "HYBRID") return "HYBRID";

  return undefined;
};

/** «Market pulini tasdiqlash muddati»: butun soat (0..720) yoki `null` (bo'sh — backend sukuti 48). */
const toSaleConfirmHours = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const hours = Number(value);
  return Number.isInteger(hours) && hours >= 0 ? hours : null;
};

const hasManagerInCollection = (value: unknown) =>
  Array.isArray(value) &&
  value.some((entry) => {
    const item = entry as Record<string, any>;
    const user = (item.user ?? item.user_data ?? item.employee ?? item) as Record<string, any>;
    return String(item.role ?? item.position ?? user.role ?? "").toLowerCase() === "manager";
  });

const getManagerFromBranch = (item: Record<string, any>) => {
  const manager = item.manager ?? item.branch_manager ?? item.responsible_manager ?? null;
  if (!manager || typeof manager !== "object") return null;

  const record = manager as Record<string, any>;
  const id = record.id ?? record.user_id;
  if (!id) return null;

  return {
    id: String(id),
    name: record.name ?? record.full_name ?? record.fullName,
    fullName: record.fullName ?? record.full_name ?? record.name,
  };
};

const getManagerIdFromBranch = (item: Record<string, any>, manager: { id: string } | null) => {
  const id =
    item.manager_id ??
    item.managerId ??
    item.branch_manager_id ??
    item.branchManagerId ??
    item.responsible_manager_id ??
    manager?.id;

  return id ? String(id) : "";
};

const hasBranchManager = (
  item: Record<string, any>,
  manager: { id: string } | null,
  managerId: string,
) => {
  if (typeof item.has_manager === "boolean") return item.has_manager;
  if (typeof item.hasManager === "boolean") return item.hasManager;
  if (typeof item.manager_exists === "boolean") return item.manager_exists;
  if (typeof item.has_branch_manager === "boolean") return item.has_branch_manager;
  if (manager || managerId) return true;

  return hasManagerInCollection(item.employees) || hasManagerInCollection(item.users);
};

const normalizeBranch = (value: unknown): Branch => {
  const item = value as Branch & Record<string, any>;
  const parent = item.parent ?? item.parent_branch ?? null;
  const type = item.type ?? item.branch_type;
  const manager = getManagerFromBranch(item);
  const managerId = getManagerIdFromBranch(item, manager);

  return {
    id: String(item.id),
    name: item.name ?? i18n.t("branches:fallback.unknownBranch"),
    manager_id: managerId,
    manager,
    has_manager: hasBranchManager(item, manager, managerId),
    parent_id: item.parent_id ? String(item.parent_id) : parent?.id ? String(parent.id) : "",
    parent: parent
      ? {
          id: String(parent.id ?? ""),
          name: parent.name ?? "—",
        }
      : null,
    type: normalizeBranchType(type),
    level: Number(item.level ?? 0),
    code: item.code ?? "",
    phone_number: item.phone_number ?? item.phone ?? "",
    region: {
      id: String(item.region?.id ?? ""),
      name: item.region?.name ?? "—",
    },
    district: {
      id: String(item.district?.id ?? ""),
      name: item.district?.name ?? "—",
    },
    address: item.address ?? "—",
    status: item.status === "inactive" ? "inactive" : "active",
    // Backend 2026-10-16 dan beri ikkalasini beradi; `?? 0` — maydonsiz eski javob uchun.
    employees_count: Number(item.employees_count ?? 0),
    // Sana bo'lmasa bo'sh qoladi (UI «—» chizadi). Bugungi sana bilan to'ldirilmaydi: aks holda har filial
    // «bugun yaratilgan» bo'lib ko'rinadi (cI5gqN90). `created_at` — backenddagi `createdAt` ning aliasi.
    created_at: item.created_at ?? item.createdAt ?? "",
    olinishi_kerak: Number(item.olinishi_kerak ?? 0),
    berilishi_kerak: Number(item.berilishi_kerak ?? 0),
    kassadagi_summa: Number(item.kassadagi_summa ?? 0),
    hq_qarzi: Number(item.hq_qarzi ?? 0),
    cashbox_debt_enabled: item.cashbox_debt_enabled === true,
    sale_confirm_hours: toSaleConfirmHours(item.sale_confirm_hours),
  };
};

const normalizeEmployee = (value: unknown): Employee => {
  const item = value as Record<string, any>;
  const user = (item.user ?? item.user_data ?? item.employee ?? {}) as Record<string, any>;

  return {
    id: String(item.id ?? item.user_id ?? user.id ?? ""),
    user: {
      id: String(user.id ?? item.user_id ?? ""),
      fullName:
        user.fullName ??
        user.full_name ??
        user.name ??
        item.fullName ??
        item.full_name ??
        item.name ??
        i18n.t("branches:fallback.unknown"),
      phone:
        user.phone ??
        user.phone_number ??
        item.phone ??
        item.phone_number ??
        "—",
    },
    position: item.position ?? item.role ?? user.role ?? i18n.t("branches:fallback.employee"),
    joined_at: item.joined_at ?? item.created_at ?? item.createdAt ?? "",
  };
};

const normalizeSentBatchBranchRow = (value: unknown): SentBatchBranchRow => {
  const item = value as Record<string, any>;
  const branch = item.branch ?? item.source_branch ?? item.destination_branch ?? item;

  return {
    branch_id: String(branch?.id ?? item.branch_id ?? item.source_branch_id ?? ""),
    name: branch?.name ?? item.branch_name ?? "—",
    phone_number: branch?.phone_number ?? branch?.phone ?? item.phone_number ?? "—",
    batches_count: Number(
      item.sent_batches_count ?? item.batches_count ?? item.batch_count ?? item.count ?? 0,
    ),
    total_price_sum: Number(
      item.sent_total_price ?? item.total_price_sum ?? item.total_price ?? item.sum ?? 0,
    ),
  };
};

/** `{ statusCode, message, data: [...] }` / `{ data: { items } }` / `{ items }` → massiv. */
export const extractArray = <T,>(value: unknown): T[] => {
  const response = value as { data?: T[] | { items?: T[] }; items?: T[] };
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray((response?.data as { items?: T[] } | undefined)?.items)) {
    return (response.data as { items: T[] }).items;
  }
  if (Array.isArray(response?.items)) return response.items;
  return [];
};

const BRANCH_CHILD_KEYS = ["children", "child_branches", "branches"] as const;

const getBranchChildren = (branch: Record<string, any>) => {
  for (const key of BRANCH_CHILD_KEYS) {
    if (Array.isArray(branch[key])) {
      return branch[key] as Record<string, any>[];
    }
  }

  return [];
};

const flattenBranchItems = (
  items: Record<string, any>[],
  parent?: Record<string, any>,
): Record<string, any>[] =>
  items.flatMap((item) => {
    const parentId = parent?.id;
    const parentName = parent?.name;
    const parentLevel = Number(parent?.level ?? 0);
    const branchWithParent =
      parentId && !item.parent_id && !item.parent?.id && !item.parent_branch?.id
        ? {
            ...item,
            parent_id: parentId,
            parent: { id: parentId, name: parentName ?? "—" },
            level: item.level ?? parentLevel + 1,
          }
        : item;
    const children = getBranchChildren(item);

    return [
      branchWithParent,
      ...flattenBranchItems(children, branchWithParent),
    ];
  });

export const normalizeBranchList = (value: unknown, params?: BranchParams): PaginatedResponse<Branch> => {
  const list = flattenBranchItems(extractArray<Record<string, any>>(value));
  // Backend: `data: { items, meta: { page, limit, total, totalPages } }` — jami `meta` da.
  // Ilgari `meta` o'qilmasdi va jami JORIY sahifa uzunligiga tushib qolardi (12 > 13-filial yo'qolardi).
  const meta = extractPaginationMeta(value);

  return {
    data: list.map(normalizeBranch),
    total: meta.total ?? list.length,
    page: meta.page ?? params?.page ?? 1,
    limit: meta.limit ?? params?.limit ?? 10,
  };
};

export const getBranches = async (params: BranchParams): Promise<PaginatedResponse<Branch>> => {
  const response = await api.get(API_ENDPOINTS.BRANCHES.BASE, { params });
  return normalizeBranchList(response.data, params);
};

export interface DispatchDestinationParams {
  region_id?: string;
}

/**
 * `region` obyekti kelmasa ham (`null`) `region_id` saqlanadi — pochta
 * oynasidagi viloyat filtri `branch.region.id` ga tayanadi.
 */
const withRegionIdFallback = (value: Record<string, unknown>) =>
  value && !value.region && value.region_id != null
    ? { ...value, region: { id: value.region_id } }
    : value;

/**
 * Pochtani filialga jo'natish uchun manzil filiallar —
 * GET /branches/dispatch-destinations (superadmin/admin va HQ registratori).
 *
 * Faqat faol REGIONAL/HYBRID filiallar, har biri `has_manager` va `manager`
 * bilan; pul maydonlari yo'q. GET /branches va GET /managers dan farqli
 * o'laroq HQ registratoriga ham ochiq.
 */
export const getDispatchDestinations = async (
  params: DispatchDestinationParams = {},
): Promise<PaginatedResponse<Branch>> => {
  const regionId = String(params.region_id ?? "").trim();
  const response = await api.get(API_ENDPOINTS.BRANCHES.DISPATCH_DESTINATIONS, {
    params: regionId ? { region_id: regionId } : undefined,
  });
  const payload = response.data as { data?: { total?: number } } | undefined;
  const items = extractArray<Record<string, unknown>>(payload).map(withRegionIdFallback);

  return normalizeBranchList({ data: { items, total: payload?.data?.total ?? items.length } });
};

const asPlainRecord = (value: unknown) =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/**
 * Markaziy ombor (Pa1KaXmj) — HQ filiali: `GET /branches/hq` (SUPERADMIN, ADMIN; `branch.find_hq` ustida, pul
 * maydonlarisiz: `{ id, name, code, type, status, address, region_id, region }`). Javob o'ramli
 * (`{ statusCode, data: {…} }`) yoki o'ramsiz bo'lishi mumkin — ikkalasi o'qiladi.
 * `null` — Markaziy ombor ochib bo'lmaydi, oyna avvalgidek (faqat viloyat filiallari):
 * - 404 — tizimda HQ yo'q (yangi backend);
 * - 400 — eski backend: `/branches/hq` yo'li yo'q, so'rov `GET /branches/:id` ga tushadi va `ParseBigintIdPipe` uni
 *   «id musbat butun son bo'lishi kerak, keldi: hq» bilan rad etadi (yangi endpointda parametr yo'q — 400 bo'lmaydi).
 * Boshqa xato (403, 5xx, tarmoq, vaqt) chaqiruvchiga uzatiladi — oyna «Markaziy ombor filialini yuklab bo'lmadi» +
 * «Qayta urinish» ni ko'rsatadi.
 */
export const getHqBranch = async (): Promise<Branch | null> => {
  try {
    const response = await api.get(API_ENDPOINTS.BRANCHES.HQ);
    const root = asPlainRecord(response.data);
    const item = asPlainRecord(root?.data) ?? root;
    if (!item || item.id === null || item.id === undefined || String(item.id).trim() === "") return null;
    // Endpoint faqat HQ ni qaytaradi — tur kelmasa ham HQ.
    return { ...normalizeBranch(withRegionIdFallback(item)), type: "HQ" };
  } catch (error) {
    const status = getErrorStatus(error);
    if (status === 404 || status === 400) return null;
    throw error;
  }
};

const extractManagerBranchId = (value: unknown): string => {
  const item = value as Record<string, any>;
  const branch = item.branch ?? item.branch_data ?? item.assigned_branch ?? item.manager_branch;
  const branchId =
    item.branch_id ??
    item.branchId ??
    item.branch?.id ??
    item.branch_data?.id ??
    item.assigned_branch?.id ??
    item.manager_branch?.id ??
    (branch && typeof branch === "object" ? (branch as Record<string, any>).id : undefined);

  return branchId ? String(branchId) : "";
};

export const getActiveManagerBranchIds = async (): Promise<Set<string>> => {
  const response = await api.get(API_ENDPOINTS.MANAGERS.BASE, {
    params: { status: "active", page: 1, limit: 1000 },
  });

  return new Set(
    extractArray<Record<string, any>>(response.data)
      .map(extractManagerBranchId)
      .filter(Boolean),
  );
};

export const getBranchById = async (id: string): Promise<Branch> => {
  const response = await api.get(API_ENDPOINTS.BRANCHES.BY_ID(id));
  return normalizeBranch((response.data as { data?: Branch }).data ?? response.data);
};

export const getBranchEmployees = async (id: string): Promise<Employee[]> => {
  const response = await api.get(API_ENDPOINTS.BRANCHES.USERS(id));
  return extractArray<Employee>(response.data).map(normalizeEmployee);
};

export const getBranchesWithSentBatches = async (
  params: SentBatchBranchParams = { side: "source", direction: "FORWARD" },
): Promise<SentBatchBranchRow[]> => {
  const response = await api.get(API_ENDPOINTS.BRANCHES.WITH_SENT_BATCHES, { params });
  const payload = response.data as unknown;
  const payloadObject = payload as Record<string, any>;
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payloadObject?.data?.items)
      ? payloadObject.data.items
      : Array.isArray(payloadObject?.items)
        ? payloadObject.items
        : [];

  return list.map(normalizeSentBatchBranchRow);
};
