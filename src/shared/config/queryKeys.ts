export const queryKeys = {
  notifications: {
    all: ["notifications"] as const,
    list: (params: object) => ["notifications", "list", params] as const,
    detail: (id: string) => ["notifications", "detail", id] as const,
    /** Market o'z guruhlari holati (`GET /notifications/me/telegram-groups`, TG-C) — `all` prefiksi ostida. */
    myTelegramGroups: ["notifications", "me-telegram-groups"] as const,
  },
  notificationsInbox: {
    all: ["notifications-inbox"] as const,
    list: (params: object) => ["notifications-inbox", "list", params] as const,
    detail: (id: string) => ["notifications-inbox", "detail", id] as const,
    unreadCount: ["notifications-inbox", "unread-count"] as const,
    // `all` prefiksi ostida — "Barchasini o'qilgan" va har o'qish sanoqlarni ham yangilaydi.
    counts: ["notifications-inbox", "counts"] as const,
  },
  /** O'z bildirishnoma sozlamalari (`GET /notifications/preferences`). */
  notificationPreferences: ["notification-preferences"] as const,
  /**
   * SMS keshining umumiy prefiksi (`entities/sms` `SMS_KEYS` hammasi shu bilan boshlanadi). (2026-12-19 FE-16)
   * Xabar yoki kampaniya SMS bilan yuborilsa — kunlik sarf, xarajat va SMS kampaniyalari yangilansin.
   */
  sms: { all: ["sms"] as const },
  /** Qo'lda yuborilgan xabarlar tarixi (`/notifications/sent`). */
  notificationsSent: {
    all: ["notifications-sent"] as const,
    lists: ["notifications-sent", "list"] as const,
    list: (params: object) => ["notifications-sent", "list", params] as const,
    detail: (dispatchId: string, params: object) =>
      ["notifications-sent", "detail", dispatchId, params] as const,
  },
  /** Auditoriya va bildirishnoma kampaniyalari (KM-2; `/notifications/send` «Auditoriya» rejimi). */
  notificationCampaigns: {
    audience: (target: string) => ["notification-campaigns", "audience", target] as const,
    sample: (target: string) => ["notification-campaigns", "sample", target] as const,
    segments: ["notification-campaigns", "segments"] as const,
    schedulePolicy: (params: object) =>
      ["notification-campaigns", "schedule-policy", params] as const,
    lists: ["notification-campaigns", "list"] as const,
    list: (params: object) => ["notification-campaigns", "list", params] as const,
    detail: (id: string) => ["notification-campaigns", "detail", id] as const,
    report: (id: string) => ["notification-campaigns", "report", id] as const,
    undelivered: (id: string, params: object) =>
      ["notification-campaigns", "undelivered", id, params] as const,
  },
  branches: {
    all: ["branches"] as const,
    list: (params: object) => ["branches", "list", params] as const,
    withSentBatches: (params: object) => ["branches", "with-sent-batches", params] as const,
    detail: (id: string) => ["branches", "detail", id] as const,
    employees: (id: string) => ["branches", id, "employees"] as const,
    /** Filial kassasi Telegram guruhi va hisobot manzili (`GET branches/:id/telegram`). */
    telegram: (id: string) => ["branches", id, "telegram"] as const,
    /**
     * HQ kuryerlari — Carrier API «Yangi tashqi yetkazuvchi» tanlovi (`GET branches/:id/users`, faqat `COURIER`,
     * `CarrierCourier` shaklida). `employees(id)` prefiksi ostida — xodimlar o'zgarsa birga eskiradi, lekin shakli
     * boshqa bo'lgani uchun alohida kalit (bitta kalitda ikki shakl bo'lmasin).
     */
    carrierCouriers: (id: string) => ["branches", id, "employees", "carrier-couriers"] as const,
    /** Filial id → nomi (`GET /branches/dispatch-destinations`, «Qaytarish»dagi filial o'tkazmasi guruhlari). */
    dispatchNames: ["branches", "dispatch-destinations", "names"] as const,
    /** HQ filiali (`GET branches/hq`; SUPERADMIN, ADMIN) — Carrier API kuryerining «HQ'dami» tavsiyasi. */
    hq: ["branches", "hq"] as const,
  },
  /** Carrier API akkauntlari (`GET admin/carriers`) — tashqi yetkazuvchilar konsoli. Kalit HECH QACHON keshlanmaydi. */
  carrierAccounts: {
    all: ["carrier-accounts"] as const,
    /** Bitta akkaunt (`GET admin/carriers/:id` — status lug'ati bilan). */
    detail: (id: string) => ["carrier-accounts", "detail", id] as const,
    /** Faollik (`/activity`) — ro'yxat, umumiy sahifa va akkaunt sahifasi bitta kesh. */
    activity: (id: string) => ["carrier-accounts", "activity", id] as const,
    requests: (id: string, params: object) => ["carrier-accounts", "requests", id, params] as const,
    /** «Posilkalar» tabi (`/parcels`) — holat filtri va sahifa bilan. */
    parcels: (id: string, params: object) => ["carrier-accounts", "parcels", id, params] as const,
  },
  users: {
    all: ["users"] as const,
    list: (params?: object) => ["users", "list", params ?? {}] as const,
  },
  regions: {
    all: ["regions"] as const,
    /**
     * Viloyat → tumanlar ro'yxati (massiv). `["regions"]` ostida boshqa hooklar XOM javobni (`{ data: [...] }`)
     * saqlaydi — bir kalitda ikki shakl bo'lmasin (aks holda «Yangi filial» oynasi `.find` da yiqilardi).
     * `["regions"]` invalidatsiyasi buni ham qamraydi (prefiks).
     */
    options: ["regions", "options"] as const,
  },
  /** Tarif chegaralari (`GET markets/tariff-limits`); `null` — yangi foydalanuvchi formasi. */
  tariffLimits: {
    all: ["tariff-limits"] as const,
    detail: (marketId: string | null) => ["tariff-limits", marketId] as const,
  },
  /** Kuryerning «Xizmat viloyatlari» (`GET couriers/:id/regions`; super-kuryer bayroqlari, viloyatlar va tariflari). */
  courierRegions: {
    all: ["courier-regions"] as const,
    detail: (courierId: string) => ["courier-regions", courierId] as const,
  },
  courierTransfer: {
    all: ["courier-transfer"] as const,
    check: (courierId: string) => ["courier-transfer", "check", courierId] as const,
    destinations: ["courier-transfer", "destinations"] as const,
  },
  /** Kassa xarajati kategoriyalari (`GET finance/cashbox/expense-categories`). */
  expenseCategories: {
    all: ["expense-categories"] as const,
    list: (params: { includeDeleted: boolean }) => ["expense-categories", "list", params] as const,
  },
  activityLogs: {
    all: ["activity-logs"] as const,
    list: (params: object) => ["activity-logs", "list", params] as const,
    actions: ["activity-logs", "actions"] as const,
    entity: (entityType: string, entityId: string) =>
      ["activity-logs", "entity", entityType, entityId] as const,
    user: (userId: string, params: object) => ["activity-logs", "user", userId, params] as const,
  },
  /** Yetkazish narxi (DAqXPeSy): uchala tarif bo'yicha taxmin, formula sozlamalari. */
  deliveryPricing: {
    all: ["delivery-pricing"] as const,
    quoteByTariff: (body: object) => ["delivery-pricing", "quote-by-tariff", body] as const,
    settings: ["delivery-pricing", "settings"] as const,
    settingsHistory: ["delivery-pricing", "settings-history"] as const,
    tariffs: ["delivery-pricing", "tariffs"] as const,
  },
  /**
   * Ombor (yXC91RRx): ro'yxat, tafsilot, qoldiq, harakatlar, market «Ombordagi qoldiq». Har yozish (kirim,
   * inventarizatsiya, chegara, to'xtatish …) butun `all` ni yangilaydi — KPI, jadval va jurnal birga.
   */
  warehouses: {
    all: ["warehouses"] as const,
    list: (params: object) => ["warehouses", "list", params] as const,
    detail: (id: string) => ["warehouses", "detail", id] as const,
    stock: (id: string, params: object) => ["warehouses", "stock", id, params] as const,
    movements: (id: string, params: object) => ["warehouses", "movements", id, params] as const,
    marketStock: (params: object) => ["warehouses", "market-stock", params] as const,
    /** 6kHnNH9j: buyurtma formasidagi manba (`POST /warehouses/resolve-source`, faqat hisoblaydi). */
    resolveSource: (body: object) => ["warehouses", "resolve-source", body] as const,
    /** 6kHnNH9j: katalogdagi «Omborda: N» (`GET /warehouses/availability`). */
    availability: (params: object) => ["warehouses", "availability", params] as const,
    /** XtcEyQjb: filial xodimining o'z filialida ombor bormi (menyu bandi; `GET /warehouses?limit=1`). */
    ownExists: ["warehouses", "own-exists"] as const,
  },
  /** O'z hisobining faol sessiyalari (`GET /auth/sessions`, Elchi Pochta #3). */
  accountSessions: {
    all: ["account-sessions"] as const,
    mine: ["account-sessions", "mine"] as const,
  },
  /**
   * Partiyalar (`GET batches`) — `entities/batch` (`BATCH_KEY`) bilan bitta ildiz: partiya mutatsiyalari `["batches"]` ni
   * yangilaydi, `/returns` ro'yxati ham shu ostida — qabuldan keyin eski qolmaydi (sUjPxTzJ).
   */
  batches: {
    all: ["batches"] as const,
    returns: (branchId: string | null, params: object) =>
      ["batches", "returns", branchId, params] as const,
  },
  /** AI moliyaviy yordamchi (`/ai-assistant`, F7PWp6cK) — o'z holati (limit), suhbatlar ro'yxati va suhbat. */
  aiAssistant: {
    accessMe: ["ai-assistant", "access-me"] as const,
    /** Adminlar ruxsatlari (faqat superadmin, «Kirish huquqi» oynasi). */
    access: ["ai-assistant", "access"] as const,
    conversations: ["ai-assistant", "conversations"] as const,
    conversation: (id: string) => ["ai-assistant", "conversation", id] as const,
  },
  /**
   * AI maslahatchi (`/ai-assistant?tab=alerts`, 60PWUbgC) — bitta ildiz `"ai-advisor"` (`AI_ADVISOR.*`). `overview` —
   * mavjudlik zondi ham (natija ittifoq: `available | unavailable`). Ro'yxatlar va sanoq (`alertCount`) `alertLists`
   * prefiksi ostida — ogohlantirish PATCH'i ikkalasini ham eskirtiradi. `all` ataylab yo'q.
   */
  aiAdvisor: {
    overview: ["ai-advisor", "overview"] as const,
    alertLists: ["ai-advisor", "alerts"] as const,
    alertList: (params: object) => ["ai-advisor", "alerts", params] as const,
    alertCount: (params: object) => ["ai-advisor", "alerts", "count", params] as const,
    /** Tafsilotlar prefiksi — ochiq ogohlantirish oynasini aniqlash uchun (faol so'rov = oyna ochiq, D16). */
    alertDetails: ["ai-advisor", "alert"] as const,
    alert: (id: string) => ["ai-advisor", "alert", id] as const,
    settings: ["ai-advisor", "settings"] as const,
  },
  /**
   * CRM ulagichi (amoCRM / Bitrix24) — ulash ustasi va CRM sahifasi. Hammasi `["integration-crm", id]` prefiksi ostida:
   * sozlama saqlangach (`PATCH /integrations/:id`) bitta invalidatsiya bilan ro'yxatlar va hisoblagichlar yangilanadi.
   */
  integrationCrm: {
    byId: (id: string) => ["integration-crm", id] as const,
    pipelines: (id: string) => ["integration-crm", id, "pipelines"] as const,
    fields: (id: string) => ["integration-crm", id, "fields"] as const,
    districts: (id: string, fieldRef: string) =>
      ["integration-crm", id, "district-suggestions", fieldRef] as const,
    summary: (id: string) => ["integration-crm", id, "summary"] as const,
    dealEvents: (id: string, params: object) =>
      ["integration-crm", id, "deal-events", params] as const,
  },
  /** Joriy foydalanuvchi profili (`GET auth/my-profile`) — yagona kesh: auth bootstrap, `useSettings`, `useGetMyProfile`. */
  myProfile: ["user", "profile"] as const,
} as const;
