import { readBackendRejection } from "../../../../shared/lib/backendReason";

export const LEFT_VIEWER_TARGETS = ["HQ", "BRANCH", "COURIER", "MARKET"] as const;
type LeftViewerTarget = (typeof LEFT_VIEWER_TARGETS)[number];

export type OrderLeftViewer = {
  /** Qayerga ketdi: Bosh ofis, boshqa filial, kuryer, market. */
  toType: LeftViewerTarget;
  branchName: string | null;
  courierName: string | null;
  /** Ketgan lahza (ISO). */
  at: string | null;
  /** Kim topshirdi / qabul qildi. */
  byName: string | null;
  /** Buyurtma hozir kimda (keyin yana o'tgan bo'lishi mumkin). */
  currentHolderType: LeftViewerTarget | null;
};

const textOf = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const targetOf = (value: unknown): LeftViewerTarget | null =>
  LEFT_VIEWER_TARGETS.find((target) => target === value) ?? null;

/**
 * «Bu buyurtma endi sizda emas» (ega 2026-12-22): backend 403 ni sabab bilan qaytaradi
 * (`data.reason: order_left_viewer`, `data.details`). Boshqa 403 — `null` (oddiy «ruxsat yo'q»).
 */
export const readOrderLeftViewer = (error: unknown): OrderLeftViewer | null => {
  const rejection = readBackendRejection(error);
  if (rejection.status !== 403 || rejection.reason !== "order_left_viewer") return null;
  const toType = targetOf(rejection.details.to_type);
  if (!toType) return null;
  return {
    toType,
    branchName: textOf(rejection.details.to_branch_name),
    courierName: textOf(rejection.details.to_courier_name),
    at: textOf(rejection.details.at),
    byName: textOf(rejection.details.by_name),
    currentHolderType: targetOf(rejection.details.current_holder_type),
  };
};
