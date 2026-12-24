export interface OrderItem {
    // Katalogdan tanlangan mahsulot id'si, YOKI erkin-matnli ("maxsus")
    // mahsulot uchun null — bunda nomi `product_name` da keladi (#1).
    product_id: string | null;
    product_name?: string;
    quantity: number;
}

export type DeliveryType = "center" | "address";

/** onXzDc5n: `GET /orders?courier_hold=` — kuryerda turgan vaqt oralig'i (backend `COURIER_HOLD_FILTERS`). */
export type CourierHoldFilter = "any" | "near_48" | "over_48" | "over_72";
/**
 * Ega 2026-12-18 (BE #973 / #980): `GET /orders?cash_handover=` va `GET /orders/courier/orders?cash_handover=` —
 * «Pul holati»: `open` topshirilmagan, `partial` qisman (yoki oldindan topshirilgan puldan yopiladi), `handed`
 * topshirilgan. Ro'yxatdagi `handover` belgisi rangi bilan aynan.
 */
export type CashHandoverFilter = "open" | "partial" | "handed";

/**
 * 6kHnNH9j: buyurtma qayerdan ketadi — `HQ` (odatiy oqim: HQ qabuli, pochta) yoki `WAREHOUSE` (viloyat filiali
 * omboridan, HQ va pochtasiz — darhol filialda «qabul qilingan»).
 */
export type OrderFulfillmentSource = "HQ" | "WAREHOUSE";

/** Yaratishda manba: `auto` (sukut — ombor yetsa ombordan, aks holda HQ), `hq` — har doim HQ. */
export type OrderFulfillmentChoice = "auto" | "hq";

/** Buyurtma ombori (ro'yxat va tafsilot javobida; HQ buyurtmasida `null`). */
export interface OrderWarehouseRef {
    id: string;
    name: string;
    branch_id?: string | null;
}

export type OrderStatus =
    | "created"
    | "new"
    | "received"
    | "on the road"
    | "waiting"
    | "waiting_customer"
    | "sold"
    | "cancelled"
    | "cancelled (sent)"
    | "returned_to_market"
    | "paid"
    | "partly_paid"
    | "closed"
    /** Bekor qilingan posilka marketga topshirildi (terminal; «Marketga topshirildi», neytral). */
    | "returned_to_market";

/**
 * Ro'yxat filtri / tab holati: 13 API holati + virtual «Omborga qaytdi» (BE #936 — `status=returned_to_warehouse`,
 * ichkarida `returned_to_market`; ega 2026-12-16 «faqat ekranda»). Buyurtma yozuvining `status` i hech qachon bunday
 * bo'lmaydi — u `display_status` da.
 */
export type OrderListStatus = OrderStatus | "returned_to_warehouse";

export interface OrderCustomer {
    id: string;
    name: string;
    phone_number: string;
    extra_number?: string;
    district_id?: string;
    address?: string;
}

export type OrderCancelReturnStage = "courier" | "in_transit" | "branch" | "hq" | "market";
export type OrderCancelHandoverMethod = "qr" | "manual" | "no_qr" | "pin" | "admin";

/** BG1 `cancel_return` (backend `GET /orders`, `/orders/:id`, `markets/:id/cancelled` …). */
export interface OrderCancelReturn {
    stage: OrderCancelReturnStage;
    place_type: "COURIER" | "BRANCH" | "HQ" | null;
    place_id: string | number | null;
    /** Kuryerda — kuryer ismi; filial/HQ — nomi; `in_transit` — MAQSAD; `market` — qayerda topshirilgan. */
    place_name: string | null;
    /** Filial/HQ: shu joyda qachondan beri («N kun» shundan). */
    received_at: string | null;
    /** `in_transit`: jo'natilgan payt. */
    sent_at: string | null;
    /** `market`: topshirilgan payt va usul. */
    handed_over_at: string | null;
    handover_method: OrderCancelHandoverMethod | null;
}

/**
 * BE #738 (ega qarorlari D1–D4): joriy foydalanuvchi buyurtmani qaytara oladimi — `POST /orders/rollback/:id` bilan AYNI
 * qaror. `GET /orders`, `GET /orders/:id`, kuryer ro'yxatlarida. O'qish — `readRollbackEligibility`
 * (`entities/orders/rollbackEligibility`).
 */
export interface OrderRollbackEligibility {
    allowed: boolean;
    /** Rad etish kodi (`SUPERADMIN_ONLY`, `PARCEL_NOT_IN_BRANCH` …); ruxsat bo'lsa `null`. */
    code: string | null;
    /** Rad etish sababi (o'zbekcha, endpoint 400/403 matni bilan bir xil); ruxsat bo'lsa `null`. */
    message: string | null;
}

export interface OrderListItem {
    id: string;
    /** Mijozga ko'rinadigan raqam («EL-100081», `enrichOrders`; yorliqdagi) — ro'yxatda shu ko'rsatiladi (rwAy8Qyk). */
    order_number?: string | null;
    market_id: string;
    customer_id: string;
    product_quantity: number;
    status: OrderStatus;
    where_deliver: DeliveryType;
    total_price: number;
    to_be_paid: number;
    paid_amount: number;
    district_id: string | null;
    region_id: string | null;
    address: string | null;
    operator: string | null;
    comment: string | null;
    /** Buyurtmaning qo'shimcha raqami (chekda chiqadi) — qidiruv shu bo'yicha ham topadi (BE 2026-12-19). */
    extra_number?: string | null;
    post_id: string | null;
    /** Saqlash (custody) zanjiri — ro'yxat javobida to'liq yozuv bilan keladi. */
    courier_id?: string | null;
    holder_type?: "HQ" | "BRANCH" | "COURIER" | "MARKET" | null;
    holder_branch_id?: string | null;
    holder_courier_id?: string | null;
    /** Bekor posilka qaytarish pochtasida (`cancelled (sent)` yoki uning pochtasi). */
    canceled_post_id?: string | null;
    /** Kuryer ro'yxati: `cancelled` + `transport_status: "cancelled (sent)"` (gateway). */
    transport_status?: string | null;
    /** Oxirgi custody o'tishi (bekor bosqichidagi «N kun» — `cancel_return` yo'q eski javobda zaxira). */
    last_handover_at?: string | null;
    /** Kuryerga biriktirilgan payt — kuryer pochtasi shu so'rovda ochiladi (menejer «Bugungi» zaxira kartasi sanasi). */
    assigned_at?: string | null;
    /**
     * BG1 (vOczoOUE 2-bosqich): backend hisoblagan bekor bosqichi — FE `resolveCancelReturnStage` bilan AYNAN bir
     * xil qoida; qabulgacha bekor — `null`.
     */
    return_stage?: OrderCancelReturnStage | null;
    /** BG1: bekor posilka qayerda — hamma rol (market ham) bir xil ko'radi, pul maydoni yo'q. */
    cancel_return?: OrderCancelReturn | null;
    /** BG2: marketga topshirish (ombor qaytishi emas). */
    market_handover_at?: string | null;
    market_handover_by?: string | null;
    market_handover_method?: OrderCancelHandoverMethod | null;
    market_handover_branch_id?: string | null;
    /** BG7 (vNKGbg5q): marketga «olib keting» xabari (2026-12-20 dan — kunlik jamlanma) birinchi ketgan payt. */
    handover_notified_at?: string | null;
    qr_code_token?: string | null;
    sell_requires_media?: boolean;
    cancel_requires_media?: boolean;
    /**
     * Kuryer sotish / qisman sotish / bekor qilishda biriktirgan DALIL
     * fayllari (MinIO kalitlari, `proof-...`). Maxfiy: ochiq `files/view`
     * ularni bermaydi — imzolangan URL `GET files/:key` (JWT) orqali olinadi.
     */
    proof_files?: string[] | null;
    /**
     * GykuOz8f: serverdagi kutilayotgan qo'shimcha xarajat so'rovi — buyurtma `waiting` da va so'rov hal qilinmagan
     * bo'lsa `{ id, action, amount, created_at, auto_approve_at }`, aks holda `null` (ro'yxatdagi «Tasdiqqa yuborilgan»).
     */
    pending_extra_cost_approval?: {
        id: string;
        action: "sell" | "partly_sell" | "cancel";
        amount: number;
        created_at: string;
        auto_approve_at: string | null;
    } | null;
    /**
     * SPEC v2: buyurtmaning oxirgi qo'shimcha xarajat so'rovi (har holat va rejimda) yoki `null` — holat yonidagi
     * «Xarajat kutilmoqda / tasdiqlangan / rad etildi» belgisi va tafsilotdagi «Qo'shimcha xarajat» qatori.
     * O'qish — `readExtraCostRequest` (`entities/orders/extraCostRequest`).
     */
    extra_cost_request?: {
        id: string;
        status: "pending" | "approved" | "rejected" | "void" | "reversed";
        mode: "replay" | "deferred";
        action: "sell" | "partly_sell" | "cancel";
        amount: number;
        items?: Array<{
            order_item_id?: string | null;
            product_id?: string | null;
            product_name?: string | null;
            quantity?: number | null;
            sold_quantity?: number | null;
            returned_quantity?: number | null;
        }> | null;
        auto_approve_at?: string | null;
        created_at?: string | null;
        decided_at?: string | null;
        reject_reason?: string | null;
        reject_reason_label?: string | null;
        immediate?: boolean;
        auto_approved?: boolean;
    } | null;
    /**
     * Hamkor (tashqi) buyurtma id'si (`orders.external_id`). Bor bo'lsa backend qo'shimcha xarajatni kechiktirilgan
     * rejimda yozmaydi — eski replay yo'li (`isExtraCostReplayOrder`).
     */
    external_id?: string | null;
    /** BE #738: qaytarish ruxsati; `null` — noma'lum (order-service ulgurmadi), yo'q — eski backend. */
    rollback?: OrderRollbackEligibility | null;
    /** HQ marketga qaytarishni boshlagan (`POST orders/:id/initiate-return`). */
    return_requested?: boolean;
    /** Qaytarish sababi (initiate-return `reason`). */
    return_reason?: string | null;
    /** 6kHnNH9j: manba (eski javobda yo'q — HQ). */
    fulfillment_source?: OrderFulfillmentSource | null;
    warehouse?: OrderWarehouseRef | null;
    /**
     * BE #936 (ega 2026-12-16, «faqat ekranda»): ko'rinish holati — `status` bilan bir xil yoki omborga qaytganda
     * `returned_to_warehouse` (ichki `status` — `returned_to_market`). Yorliq — `isWarehouseReturn` / `orderDisplayStatus`.
     */
    display_status?: string | null;
    /** BE #936: mahsulot omborga qaytgan vaqt; `null` — qaytmagan. */
    returned_to_warehouse_at?: string | null;
    /**
     * lQjt6sKP almashtirish (`readOrderReplacement`): yangi buyurtmada — eski buyurtma id'si; eski buyurtmada
     * `is_replacement_return: true`. Holat: `awaiting_old_pickup` → `old_collected` → `old_returned`.
     */
    replacement_of_order_id?: string | null;
    replacement_state?: "awaiting_old_pickup" | "old_collected" | "old_returned" | null;
    is_replacement_return?: boolean;
    old_item_collected_at?: string | null;
    createdAt: string;
    updatedAt: string;
    deleted: boolean;
    items: {
        id: string;
        /**
         * Katalogdagi mahsulot id'si. Hamkor (Partner API) buyurtmalarida
         * BO'SH — mahsulot bizning katalogda yo'q, nomi `product_name` da
         * matn bo'lib keladi.
         */
        product_id: string | null;
        product_name?: string | null;
        order_id: string;
        quantity: number;
        createdAt: string;
        updatedAt: string;
        /** Katalog bog'lanishi yo'q bo'lsa kelmaydi — `product_name`ga qarang. */
        product?: {
            id: string;
            name: string;
            image_url?: string | null;
        } | null;
    }[];
    customer?: {
        id: string;
        name: string;
        phone_number: string;
        extra_number?: string | null;
    };
    market?: {
        id: string;
        name: string;
        phone_number?: string;
        expense_proof_conditions?: string[] | null;
        cancelled_handover_qr_required?: boolean | null;
        /** `false` — tasdiqsiz market: menejer xarajati kuryer chegarasida, tasdiqsiz (2KisY7DL, backend 04e1ad9). */
        extra_cost_requires_approval?: boolean | null;
        /** `false` — market qo'shimcha xarajatni yopgan: sotish/bekor oynalarida maydon yo'q (QoYyRl6S). */
        extra_cost_enabled?: boolean | null;
        /** `true` — qo'shimcha xarajatni Pochta qoplaydi, market tasdig'i so'ralmaydi. */
        extra_cost_paid_by_post?: boolean | null;
    };
    branch?: {
        id: string;
        name: string;
    };
    /** `courier_id` yoki pochta kuryeri (`enrichOrders`): faqat {id, name, phone_number}. */
    courier?: {
        id: string;
        name?: string | null;
        phone_number?: string | null;
    } | null;
    district?: {
        id: string;
        name: string;
        region?: { id: string; name: string };
    };
}

export interface OrderListResponse {
    data: OrderListItem[];
    total: number;
    page: number;
    limit: number;
    /** Qidiruvga 1000 tadan ortiq mijoz mos keldi — natija to'liq emas. */
    search_truncated?: boolean;
}

export interface OrderListParams {
    page?: number;
    limit?: number;
    status?: OrderListStatus | OrderListStatus[] | "";
    market_id?: string;
    branch_id?: string;
    customer_id?: string;
    region_id?: string;
    district_id?: string;
    courier_id?: string;
    courier_ids?: string[];
    where_deliver?: DeliveryType | "";
    search?: string;
    start_day?: string;
    end_day?: string;
    fetch_all?: boolean | string;
    sort_by?: "created_at" | "total_price" | "status";
    sort_dir?: "asc" | "desc";
    /** 6kHnNH9j: `WAREHOUSE` — faqat ombordan ketganlar, `HQ` — odatiy oqim. */
    fulfillment_source?: OrderFulfillmentSource;
    /**
     * BG4 (LFNLeSpu): bekor bosqichi bo'yicha server filtri — `courier,in_transit,branch,hq,market` (vergul, OR);
     * ta'rif qatordagi `return_stage` bilan bir xil. Berilsa `status` yuborilmaydi (`market` — `returned_to_market`).
     */
    cancel_stage?: OrderCancelReturnStage;
    /**
     * onXzDc5n: kuryerda turgan vaqt (`last_handover_at` dan, holder COURIER, holat yo'lda / kutilmoqda / mijoz
     * kutilmoqda): `near_48` 36–48 soat, `over_48` 48–72, `over_72` 72+, `any` — kuryerdagi hammasi. Berilsa va
     * saralash yo'q bo'lsa — eng eskisi birinchi. Registrator / operator / market operatori / logist — 403.
     * `none` (E01, ombor kartasi «Qaytgan» chipi) — teskarisi: ochiq (yo'lda / kutilmoqda / mijoz kutilmoqda), lekin
     * kuryer qo'lida EMAS (filialga qaytgan, «kelmagan» tasdiqlangan). Buyurtmalar ro'yxati filtrida yo'q.
     */
    courier_hold?: CourierHoldFilter | "none";
    /**
     * «Limitdan oshganlar» (ega 2026-12-23): bizdagi (kuryer, filial, HQ) ochiq buyurtma hozirgi joyida shu soatdan
     * ko'p turgan (`last_handover_at`). Berilsa va saralash yo'q bo'lsa — eng uzoq turgani birinchi.
     */
    overdue?: 24 | 48 | 72;
    /** `overdue` bilan: qayerda turgani (bo'sh — hammasi). */
    holder?: "COURIER" | "BRANCH" | "HQ";
    /** «Pul holati» (BE #973): kuryer — o'z bo'g'ini, menejer / filial / superadmin — eng ilg'or bo'g'in. */
    cash_handover?: CashHandoverFilter;
}

export interface ExternalOrderItem {
    id: string;
    external_id?: string | null;
    order_number?: string | null;
    status?: string | null;
    total_price?: number | null;
    amount?: number | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    created_at?: string | null;
    store_name?: string | null;
    shop_name?: string | null;
    integration_name?: string | null;
    marketplace_name?: string | null;
    products_count?: number | null;
    items_count?: number | null;
    items?: Array<{
        id?: string;
        name?: string | null;
        product_name?: string | null;
        quantity?: number | null;
    }>;
}

export interface PaginatedMeta {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface ExternalOrdersResponse {
    statusCode?: number;
    message?: string;
    data?: {
        items?: ExternalOrderItem[];
        meta?: PaginatedMeta;
        pagination?: PaginatedMeta;
    };
}

export interface ExternalOrdersParams {
    page?: number;
    limit?: number;
    status?: string;
    from_date?: string;
    to_date?: string;
    search?: string;
}

// Mijoz ma'lumotlari (nested object)
export interface CustomerPayload {
    name: string;
    phone_number: string;   // +998XXXXXXXXX formati
    district_id: string;
    extra_number?: string;  // XX-XXX-XX-XX formati (ixtiyoriy)
    address?: string;       // ixtiyoriy
}

export interface CreateOrderRequest {
    market_id?: string;
    /**
     * Taklifdan tanlangan va o'zgartirilmagan mavjud mijoz (`GET customers/suggest`, hiqRNhkI). Backend uni
     * qabul qilsa `customer` e'tiborsiz — identity'dagi mijoz kartasi ustidan yozilmaydi; doiradan tashqari
     * bo'lsa `customer` obyekti bo'yicha avvalgidek aniqlanadi.
     */
    customer_id?: string;
    customer: CustomerPayload;
    items: OrderItem[];
    address?: string;       // ixtiyoriy
    district_id: string;
    region_id: string;
    status?: string;
    total_price: number;
    comment?: string;
    operator?: string;
    /**
     * Ro'yxatdan tanlangan market operatori (raqamli id). Backend buyurtma marketining faol operatori ekanini
     * tekshiradi (aks holda 400), `operator` ni uning ismi bilan yozadi; komissiya shu operatorga.
     */
    operator_id?: string;
    where_deliver: DeliveryType;
    paid_amount?: number;
    post_id?: string;
    qr_code_token?: string;
    sell_requires_media?: boolean;
    cancel_requires_media?: boolean;
    /** 6kHnNH9j: manba tanlovi (yuborilmasa — `auto`). Faqat manba bloki ko'rinadigan rollarda yuboriladi. */
    fulfillment?: OrderFulfillmentChoice;
    /**
     * lQjt6sKP: almashtirish — shu buyurtma o'rniga yuboriladigan ESKI (yetkazilgan) buyurtma ID si
     * (`GET orders/replaceable`). Faqat qo'lda yaratish formasidan; tanlanmasa yuborilmaydi.
     */
    replaced_order_id?: string;
}
