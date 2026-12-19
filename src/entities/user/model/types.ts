export interface User {
    id: string;
    username: string;
    name: string;
    phone_number: string;
    branch_id?: string | null;
    role:
        | "superadmin"
        | "admin"
        | "manager"
        | "registrator"
        | "courier"
        | "client"
        | "market"
        | "marketing"
        | "operator"
        | "customer"
        | "logist"
        | "market_operator"
        | "investor"
        | "branch";
    status: "active" | "inactive" | "blocked";
    createdAt: string;
    updatedAt: string;
    add_order?: boolean;
    cancelled_handover_qr_required?: boolean;
    settings?: Record<string, unknown> | null;
    /** MO-2: market operatorining marketi (`my-profile` → `market_id`) — bosh sahifada o'z marketi qatorini belgilash uchun. */
    market_id?: string | number | null;
    /** N13 (x6IO746K): market operatori marketi `{ id, name, add_order }` (`my-profile`); boshqa rollarda yo'q. */
    market?: { id: string | number; name: string; add_order?: boolean } | null;
    /** XtcEyQjb: market operatori «Ombordagi qoldiq» ni ko'radimi (`my-profile`; market yoqadi, sukut `false`). */
    can_view_warehouse_stock?: boolean;
    /** 6kHnNH9j: market «Ombordan buyurtma yaratish» kaliti (`my-profile`; superadmin/admin yoqadi, sukut `false`). */
    can_order_from_warehouse?: boolean;
}

/**
 * Yangi tab / PWA ochilishida cookie bilan sessiyani tiklash sekin yoki vaqtincha yiqildi (sekin internet,
 * 2026-11-07) — yuklanish ekrani o'rniga «Internet sekin — qayta urinilmoqda» ekrani (`auth/SessionRestoreScreen`).
 */
export type SessionRestoreState = {
    /** `slow` — 1-urinish 15 s dan oshdi (so'rov davom etadi); `waiting` — yiqildi, keyingisi kutilmoqda; `retrying` — qayta urinish ketmoqda. */
    phase: "slow" | "waiting" | "retrying";
    /** `network` — javob kelmadi / vaqt tugadi; `server` — 429 / 5xx. */
    reason: "network" | "server";
};

export interface UserState {
    user: User | null;
    isAuthenticated: boolean;
    accessToken: string | null;
    loading: boolean;
    isAppInitializing: boolean;
    error: string | null;
    /** Ixtiyoriy — mavjud test fixture'lari (`UserState` literal) o'zgarmasin. */
    sessionRestore?: SessionRestoreState | null;
}

export interface IdentityUser {
    id: string;
    fullName: string;
    username: string;
    phone?: string;
    role?: User["role"];
    status?: User["status"];
    /**
     * `GET /users` qatori filiali (gateway `attachUserBranches`, kGIjOciz): biriktirilmagan — `null`. Filial «Xodim
     * qo'shish» oynasi faqat filialsizlarni ko'rsatadi (boshqa filialdagini backend 409 bilan rad etadi).
     */
    branch_id?: string | number | null;
    /** Telegram botdagi kassir yordamchisi (`GET /users` qatori; faqat admin/superadmin). Eski backend — maydon yo'q. */
    bot_cashier_enabled?: boolean;
    /** Shaxsiy Telegram botga ulanganmi (`GET /users` qatori). */
    telegram_linked?: boolean;
}
