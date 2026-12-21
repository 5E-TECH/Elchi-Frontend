import { Bell, Building2, Server, ShoppingBag, Truck, User, Wallet, type LucideIcon } from "lucide-react";
import type { NotificationCategory } from "../model/types";

/** Kategoriya ikonkasi — qo'ng'iroqcha, quti qatori va tafsilot bir xil (`design/icon-registry.json`). */
export const NOTIFICATION_CATEGORY_ICON: Record<NotificationCategory, LucideIcon> = {
  order: ShoppingBag,
  finance: Wallet,
  branch: Building2,
  logistics: Truck,
  account: User,
  system: Server,
  marketing: Bell,
};

export const notificationCategoryIcon = (category: NotificationCategory | null | undefined): LucideIcon =>
  (category && NOTIFICATION_CATEGORY_ICON[category]) || Bell;
