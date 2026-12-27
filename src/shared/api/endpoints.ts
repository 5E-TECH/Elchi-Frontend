/**
 * Central API registry — every path here must match a real route in the backend
 * `docs/frontend/openapi.json`. Grouped by OpenAPI domain/tag. Role hints in the
 * group comments come from the guide §11 (role → endpoint matrix); the server
 * enforces access, client gating is UX only.
 *
 * Coverage worked from docs/frontend/COVERAGE_REPORT.md:
 *  - 🔴 stale paths repointed to their real backend route (or removed if dead).
 *  - ❌ missing endpoints added below, by domain.
 * `:p` in the report = a dynamic segment (id/token/key).
 */
export const API_ENDPOINTS = {
  // ── Auth (public login/refresh; rest any-auth) ────────────────────────────
  AUTH: {
    LOGIN: "auth/login",
    REFRESH: "auth/refresh",
    LOGOUT: "auth/logout",
    VALIDATE: "auth/validate", // GET — validate current JWT on app load
    MY_PROFILE: "auth/my-profile", // GET (read) / PATCH (update own profile)
    MY_SETTINGS: "auth/my-settings", // PATCH — update own UI settings/preferences
    TELEGRAM: "auth/telegram", // POST { init_data } — Mini App login, 30-min JWT, no refresh (MWYaqprw)
    // GET (istalgan rol) → { active_count, sessions: [{ id, device_name, device_id, user_agent, ip, logged_in_at,
    // last_seen_at, expires_at, current }] } — FAQAT o'z faol sessiyalari, last_seen_at bo'yicha yangisi tepada,
    // ko'pi bilan 50 ta (Elchi Pochta #3); + can_revoke_others, revoke_available_at (ISO | null) — shu qurilmadan
    // birinchi kirganiga 48 soat to'lmagan sessiya boshqalarni yopa olmaydi (eski backend bermaydi — ruxsat)
    SESSIONS: "auth/sessions",
    // DELETE → { revoked: 1, session_ids: [id] } — o'z boshqa sessiyasini yopish; 400 — joriy sessiya yoki noto'g'ri
    // ID, 404 — topilmadi yoki allaqachon yopilgan, 403 `code: SESSION_TOO_NEW` (+ available_at) — joriy sessiya
    // yangi (48 soat). Yopilgan qurilma keyingi so'rovida 401 oladi (refresh ham rad).
    SESSION_BY_ID: (id: string) => `auth/sessions/${encodeURIComponent(id)}`,
    // POST (tanasiz) → { revoked: n, session_ids } — joriydan boshqa barcha faol sessiyalar (n = 0 bo'lishi mumkin);
    // 400 — joriy sessiya aniqlanmadi (sessiyadan oldingi eski token) → qayta kirish kerak; 403 SESSION_TOO_NEW.
    SESSIONS_REVOKE_OTHERS: "auth/sessions/revoke-others",
  },

  // ── Identity / Users (superadmin/admin/manager) ──────────────────────────
  USERS: {
    BASE: "users",
    BY_ID: (id: string | number) => `users/${id}`,
    STATUS: (id: string | number) => `users/${id}/status`,
    // O'z Telegram'ini botga ulash (har qanday xodim; mijoz/investor — 403).
    MY_TELEGRAM_LINK_CODE: "users/me/telegram/link-code", // POST → { token, purpose, expires_at, deep_link, command } (bir martalik, 10 daqiqa)
    MY_TELEGRAM: "users/me/telegram", // DELETE → { unlinked }
    // Rolni o'zgartirish (FY-2, K3scaE0W; faqat SUPERADMIN): PATCH { role } — faqat admin ⇄ registrator ⇄ manager ⇄
    // logist. 409 — filialga biriktirilgan, 503 — biriktiruv tekshirilmadi yoki logist viloyatlari bo'shatilmadi.
    ROLE: (id: string | number) => `users/${id}/role`,
    // aidsxJ2H — vaqtinchalik parol SMS'i (superadmin; admin — admin/superadmin'dan boshqasi; menejer — HOZIR o'z
    // filialidagi kuryer va ro'yxatchi, KQINMdeQ; o'ziga — 403). POST (tanasiz) →
    // `{ user_id, must_change_password, password_sms }` — YANGI parol + SMS, foydalanuvchi sessiyalari yopiladi;
    // 429 PASSWORD_SMS_COOLDOWN (60 s) / PASSWORD_SMS_DAILY_LIMIT (kuniga 5), `retry_after_seconds`.
    PASSWORD_RESEND_SMS: (id: string | number) => `users/${id}/password/resend-sms`,
    // GET → `{ user_id, must_change_password, password_sms | null }` — oxirgi parol SMS'ining jonli holati.
    PASSWORD_SMS_STATUS: (id: string | number) => `users/${id}/password/sms-status`,
  },
  // Rol katalogi (FY-2, K3scaE0W; superadmin, admin, menejer): GET → { items, changeable_roles }. Yorliqlar faqat
  // o'zbekcha — frontend faqat `changeable_roles` ni oladi, nomlar i18n'dan.
  ROLES: {
    BASE: "roles",
  },
  ADMINS: {
    BASE: "admins", // GET list / POST create
  },
  REGISTRATORS: {
    BASE: "registrators", // GET list / POST create (superadmin)
  },
  MANAGERS: {
    BASE: "managers", // GET list / POST create
  },
  // Operators are not a CRUD user type — no /operators route exists. The role
  // surfaces only via /finance/operators/{id}/* (earnings/payouts). The dead
  // createOperator mutation that posted to /operators was removed.
  MARKETS: {
    BASE: "markets", // GET list / POST create
    TARIFF_LIMITS: "markets/tariff-limits", // GET ?market_id= — tarif chegaralari (superadmin, admin)
    ADD_ORDER: (id: string | number) => `markets/${id}/add-order`, // PATCH
    CANCELLED_HANDOVER_QR: (id: string | number) => `markets/${id}/cancelled-handover-qr`, // PATCH
    // PATCH { extra_cost_enabled?, extra_cost_requires_approval? } — w2bDrE3i, faqat superadmin va admin
    EXTRA_COST: (id: string | number) => `admin/markets/${id}`,
    EXPENSE_PROOF: (id: string | number) => `markets/${id}/expense-proof`, // PATCH proof conditions (guide §5)
    // PATCH { tg_group_show_customer_pii } — Telegram guruhi kartasida mijoz ismi/telefoni (ysBqD9Nx;
    // superadmin, admin, market — faqat o'zinikini)
    TELEGRAM_GROUP_PII: (id: string | number) => `markets/${id}/telegram-group-pii`,
  },
  // Market o'z operatorlari (i76gGjyq; faqat MARKET, faqat o'z operatorlari — JWT `sub`, market_id yuborilmaydi)
  MARKET_OPERATORS: {
    BASE: "market-operators", // GET ?search&status&page&limit → { items, meta } / POST { name, phone_number, password }
    BY_ID: (id: string | number) => `market-operators/${id}`, // DELETE (soft)
    // PATCH { commission_type: percent | fixed | null, commission_value } — PERCENT 0..100, FIXED 0..1 000 000, 2 kasr
    COMMISSION: (id: string | number) => `market-operators/${id}/commission`,
    // XtcEyQjb: PATCH { can_view_warehouse_stock: boolean } — «Ombordagi qoldiqni ko'radi» (begona operator — 404)
    WAREHOUSE_ACCESS: (id: string | number) => `market-operators/${id}/warehouse-access`,
    // Buyurtma yaratishdagi «Operator» tanlovi: GET ?market_id → { items: [{ id, name }] } — faol, o'chirilmagan, nom
    // bo'yicha. SUPERADMIN, ADMIN, REGISTRATOR, MANAGER, BRANCH — `market_id` majburiy; MARKET va MARKET_OPERATOR —
    // o'z marketi (tokendan), boshqa `market_id` — 400.
    SELECTABLE: "market-operators/selectable",
    // 2026-11-20 (MARKET): operator ismi faqat MATN bo'lib qolgan (operator_id siz) eski buyurtmalar — ism bo'yicha
    // guruhlar → { groups: [{ name, key, total_orders, sold_orders, order_ids (≤ 500) }], total_orders }.
    UNLINKED_ORDERS: "market-operators/unlinked-orders",
    // POST { operator_id, order_ids (1–100) } → { assigned, failed, earnings_recorded, results } (har biri
    // `PUT /orders/:id/operator` qoidasi bilan; sotilganiga ulush darhol yoziladi).
    UNLINKED_ORDERS_ASSIGN: "market-operators/unlinked-orders/assign",
  },
  // Logistlar (superadmin/admin; LG-2, dzyVftBx): GET ?search&status&page&limit (limit ≤ 100) → { items, meta } /
  // POST { name, phone_number, password, salary, payment_day? } — filialsiz, viloyatlar alohida (REGIONS.LOGIST_BULK).
  LOGISTS: {
    BASE: "logists",
  },
  // Investor logini (superadmin/admin; vpKijXce): POST { name, phone_number, password_mode, password?,
  // must_change_password? } — shu telefondagi investor yozuvi loginga bog'lanadi (yo'q bo'lsa yaratiladi),
  // javob `data.investor`. GET ?search&status&page&limit — investor rolli loginlar.
  INVESTOR_USERS: {
    BASE: "investor-users",
  },
  COURIERS: {
    BASE: "couriers", // GET list / POST create
    BY_REGION: (regionId: string | number) => `couriers/region/${regionId}`,
    // Kuryerni boshqa filialga o'tkazish (superadmin/admin): avval tekshiruv
    // (pul, qo'ldagi buyurtma, qaytarilmagan pochta), keyin o'tkazish.
    TRANSFER_CHECK: (id: string | number) => `couriers/${id}/transfer-check`, // GET
    BRANCH: (id: string | number) => `couriers/${id}/branch`, // PATCH { branch_id }
    // «Xizmat viloyatlari» (super-kuryer, hEjjuJaT; superadmin/admin): GET — bayroqlar + viloyatlar (tarif bilan);
    // PUT { is_super_courier, serves_all_regions, regions: [{ region_id, tariff_home, tariff_center }] } — to'liq almashtiradi.
    REGIONS: (id: string | number) => `couriers/${id}/regions`,
  },

  // ── Logistics: Regions / Districts (admin/registrator; superadmin delete) ─
  REGIONS: {
    BASE: "region", // GET all / POST create
    STATS_ALL: "region/stats/all",
    STATS_BY_ID: (regionId: string | number) => `region/stats/${regionId}`,
    MY_DISTRICT_STATS: "region/my/district-stats", // GET — kuryer/menejerning o'z viloyati (tumanlar kesimida)
    BY_ID: (regionId: string | number) => `region/${regionId}`, // GET / PATCH update / DELETE
    // Logist biriktirish (superadmin/admin; LG-2, dzyVftBx). POST { logist_id, region_ids } — region_ids dagilar
    // logistga o'tadi, uning qolgan viloyatlaridan u olinadi (bitta tranzaksiya).
    LOGIST_BULK: "region/logist/bulk",
    LOGIST: (regionId: string | number) => `region/${regionId}/logist`, // PATCH { logist_id | null } — bitta viloyat
  },
  DISTRICTS: {
    BASE: "district", // GET all / POST create
    BY_ID: (districtId: string | number) => `district/${districtId}`, // GET / PATCH reassign region / DELETE (admin/superadmin)
    UPDATE_NAME: (districtId: string | number) => `district/name/${districtId}`, // PATCH
    SATO_MATCH_PREVIEW: "district/sato-match/preview", // GET
    SATO_MATCH_APPLY: "district/sato-match/apply", // POST (superadmin)
    SATO_BY_CODE: (satoCode: string | number) => `district/sato/${satoCode}`, // GET
    // GET — viloyatning rasmiy SOATO tumanlari {items: [{name, sato_code, taken_by}]} (admin/superadmin)
    SATO_OFFICIAL: (regionId: string | number) => `district/sato-official/${regionId}`,
    SATO_UPDATE: (id: string | number) => `district/sato/${id}`, // PATCH
    // POST {target_district_id} — tuman boshqasiga qo'shiladi va o'chadi (admin/superadmin; DM-1)
    MERGE: (districtId: string | number) => `district/${districtId}/merge`,
    // GET — tumanga bog'langan tirik {orders, users, branches} (admin/superadmin; Is1zvHN7, DM-2)
    USAGE: (districtId: string | number) => `district/${districtId}/usage`,
    // POST (tana yo'q) — HQ'ning eski viloyat YANGI pochtasidagi tuman buyurtmalari xizmat viloyati pochtasiga
    // (admin/superadmin; PlIPwpQY, BE #617). `REHOME_REQUEST_TIMEOUT_MS` bilan.
    REHOME_OPEN_ORDERS: (districtId: string | number) =>
      `district/${districtId}/rehome-open-orders`,
  },

  // ── Customers — buyurtma yaratishda mijoz taklifi (hiqRNhkI, CS-A) ─────────
  CUSTOMERS: {
    // GET ?phone=<kamida 7 raqam>&market_id= — ko'pi bilan 10 ta. Market rolida `market_id` yuborilmaydi
    // (token); registrator/menejer uchun majburiy; admin uchun — xulosa (`orders_count`) uchun.
    SUGGEST: "customers/suggest",
  },

  // ── Orders (role-dependent; see guide §11) ───────────────────────────────
  ORDERS: {
    BASE: "orders", // GET list (filters) / POST create
    CANCEL_REASON_STATS: "orders/cancel-reasons/stats", // GET ?startDate&endDate&market_id|branch_id — sabablar kesimi
    EXPORT_EXCEL: "orders/export/excel", // GET .xlsx — `GET /orders` filtrlari bilan, bitta so'rov (xWsCAA5N)
    // Bugungi qabul vaqti (2026-11-08; backend 2026-11-09; kontrakt `entities/order-intake/model.ts`):
    // GET (har rol) / PATCH { cutoff_time?, day_change_time? } (FAQAT SUPERADMIN). 404 — frontend funksiyani yashiradi.
    INTAKE_SETTINGS: "orders/intake-settings",
    BY_ID: (id: string | number) => `orders/${id}`, // GET / PATCH update (full incl. items) / DELETE
    FULL: (id: string | number) => `orders/${id}/full`, // PATCH update by id (full fields)
    TRACKING: (id: string | number) => `orders/${id}/tracking`, // GET history timeline
    OPERATOR: (id: string | number) => `orders/${id}/operator`, // PUT — operatori yo'q buyurtmaga operator biriktirish
    SETTLEMENT_STATE: (id: string | number) => `orders/${id}/settlement`, // GET per-order settlement state
    QR_CODE: (token: string | number) => `orders/qr-code/${token}`,
    ASSIGN_COURIER: "orders/assign-to-courier", // POST manager bulk-assign
    SCAN_ASSIGN: "orders/scan-assign", // POST courier scan-assign
    RECEIVE: "orders/receive", // POST market_operator bulk intake
    MARKETS_NEW: "orders/markets/new", // GET markets with NEW orders
    // wTu14ux7 «Qabul va yaratish» kunlik hisobi: GET ?market_id=&start_day=&end_day= →
    // { totals: { total, received, waiting }, markets[] } (kunsiz — bugun)
    INTAKE_PROGRESS: "orders/intake-progress",
    MARKET_NEW: (marketId: string | number) => `orders/markets/${marketId}/new`,
    // rW9GHdyU: marketdan qabul qilinganlar — GET ?start_day=&end_day=&page=&limit= (kunsiz — bugun)
    MARKET_RECEIVED: (marketId: string | number) => `orders/markets/${marketId}/received`,
    MARKETS_CANCELLED: "orders/markets/cancelled", // GET markets with cancelled orders
    // «Bekor qilinganlar → Topshirilgan» (2026-11-10): HQ topshirish partiyalari (1 market QR / PIN sessiyasi = 1 karta).
    MARKETS_CANCELLED_HANDOVERS: "orders/markets/cancelled/handovers", // GET ?search&start_day&end_day&page&limit
    MARKETS_CANCELLED_HANDOVER_BATCH: (batchId: string) =>
      `orders/markets/cancelled/handovers/${encodeURIComponent(batchId)}`, // GET { batch, data, total }
    MARKET_CANCELLED: (marketId: string | number) => `orders/markets/${marketId}/cancelled`,
    MARKET_CANCELLED_QR: (marketId: string | number) => `orders/markets/${marketId}/cancelled/qr`,
    MARKET_CANCELLED_HANDOVER: (marketId: string | number) =>
      `orders/markets/${marketId}/cancelled/handover`,
    BY_MARKET: (marketId: string | number) => `orders/market/${marketId}`, // GET orders by market id
    COURIER_ORDERS: "orders/courier/orders",
    COURIER_ORDER_COUNTS: "orders/courier/orders/counts", // GET kuryer tablari soni { waiting, all, cancelled } (0d11ewk7)
    STATUS_COUNTS: "orders/status-counts", // GET holat tablari sonlari + new_incoming — `GET /orders` filtrlari bilan (GaBIPi3Z)
    // Ega 2026-12-09: market / operator bot buyurtmasini (`created`) tasdiqlaydi yoki bekor qiladi.
    // POST { order_ids: string[] (1..100), decision: "confirm" | "cancel" } → { data: { results: [{ order_id, ok, code? }] } }
    MARKET_CONFIRM: "orders/market-confirm",
    // lQjt6sKP: almashtirish uchun eski (yetkazilgan) buyurtmalar — yaratish formasi. GET ?market_id&customer_id&q&limit
    REPLACEABLE: "orders/replaceable",
    // lQjt6sKP: almashtirishga tanlangan eski buyurtmalar (mahsuloti marketga qaytariladi). GET ?market_id&state&page&limit
    REPLACEMENT_RETURNS: "orders/replacement/returns",
    SELL: (id: string | number) => `orders/sell/${id}`, // POST courier sell (proof per §5)
    PARTLY_SELL: (id: string | number) => `orders/partly-sell/${id}`, // POST
    ROLLBACK: (id: string | number) => `orders/rollback/${id}`, // POST
    CANCEL: (id: string | number) => `orders/cancel/${id}`, // POST courier cancel (proof per §5)
    // «Tezkor amal» — kunni yakunlash: POST { order_ids (1–50), comment? } → { succeeded, failed[{order_id,status_code,message}] }
    BULK_SELL: "orders/bulk/sell",
    BULK_CANCEL: "orders/bulk/cancel", // POST { order_ids, comment?, reason? }
    EXTRA_COST_APPROVALS: "orders/extra-cost-approvals", // GET pending market approvals
    EXTRA_COST_APPROVAL_APPROVE: (id: string | number) =>
      `orders/extra-cost-approvals/${id}/approve`,
    EXTRA_COST_APPROVAL_REJECT: (id: string | number) => `orders/extra-cost-approvals/${id}/reject`,
    // GykuOz8f: «Qo'shimcha xarajatli buyurtmalar» — kuryer / menejer / market / operator (doira tokendan).
    // GET ?tab=all|pending|approved|cancelled&page&limit → { items, total, page, limit, counts }
    EXTRA_COSTS: "orders/extra-costs",
    // onXzDc5n: «Kuryerdagi buyurtmalar» — kuryer bo'yicha jamlama (SA/admin/menejer/kuryer/market, doira tokendan).
    // GET ?market_id&branch_id&region_id&courier_id → { couriers[{ courier_id, total, under_36, near_48, over_48,
    // over_72, oldest_since, oldest_hours, cancelled_held, courier{ id, name, phone_number } }], totals, now, thresholds }
    COURIER_HOLD_SUMMARY: "orders/courier-hold/summary",
    // GykuOz8f: so'rov isboti (rasm/video) baytlari — ro'yxatdagi ko'rinish qoidasi bilan (pending/rad/void ham).
    EXTRA_COST_PROOF: (id: string | number, index: number) =>
      `orders/extra-costs/${id}/proofs/${index}`,
    COULD_NOT_DELIVER: (id: string | number) => `orders/${id}/could-not-deliver`, // POST courier
    INITIATE_RETURN: (id: string | number) => `orders/${id}/initiate-return`, // POST HQ
    MARK_RETURNED_TO_MARKET: (id: string | number) => `orders/${id}/mark-returned-to-market`, // POST branch
    // External orders (market + integrations)
    EXTERNAL: "orders/external", // GET list / POST create external order
    EXTERNAL_RECEIVE: "orders/external/receive", // POST receive provider payload
    // Kiruvchi posilkalarning manbalari — qabul kutayotgan tashqi buyurtmalar
    // manba bo'yicha guruhlangan (soni, summasi, eng eski sanasi).
    EXTERNAL_SOURCES: "orders/external/sources", // GET grouped incoming sources
    // Skanerlangan yorliq tokenlari bilan qabul qilish. `order_ids` EMAS:
    // server skanerlash dalilini O'ZI tekshirishi kerak.
    EXTERNAL_RECEIVE_BY_SCAN: "orders/external/receive-by-scan", // POST
    EXTERNAL_CHECK_DUPLICATES: "orders/external/check-duplicates", // POST — sayt skanida dublikat tekshiruvi
    TELEGRAM_BOT_CREATE: "orders/telegram/bot/create", // POST create order via telegram bot
    // AI bilan buyurtma: matn/rasmdan preview (hech narsa yaratmaydi) va
    // operator tasdiqlagan buyurtmalarni yaratish (har biriga alohida natija).
    AI_PARSE: "orders/ai-parse", // POST multipart: text, market_id, images[]
    AI_CONFIRM: "orders/ai-confirm", // POST { market_id?, orders[] }
    AI_AVAILABILITY: "orders/ai-availability", // GET { enabled, state } — AI tabini ko'rsatish/yashirish
    // GET — AI buyurtma audit izi (faqat superadmin/admin; AI'dan yaratilmagan buyurtma — 404).
    AI_TRACE: (id: string | number) => `orders/${id}/ai-trace`,
  },

  // ── Posts (registrator/courier/branch) ───────────────────────────────────
  POSTS: {
    BASE: "post", // GET list (pagination)
    NEW: "post/new",
    ON_THE_ROAD: "post/on-the-road",
    REJECTED: "post/rejected",
    COURIER_OLD: "post/courier/old-posts",
    COURIER_REJECTED: "post/courier/rejected",
    RETURN_REQUESTS_LIST: "post/return-requests/list",
    RETURN_REQUESTS_APPROVE: "post/return-requests/approve", // POST
    RETURN_REQUESTS_REJECT: "post/return-requests/reject", // POST
    CANCEL: "post/cancel", // POST courier create canceled post
    // GET — `{ count, total_price }`: `POST post/cancel { all: true }` hozir jo'natadiganlari (kuryer, filial menejeri).
    CANCEL_UNSENT_COUNT: "post/cancel/unsent-count",
    // Buyurtmani SHU pochtadan o'chirish (soft-delete), faqat superadmin va NEW pochta (yokjwjXG). 409 — sabab matnda.
    DELETE_ORDERS: "post/delete", // POST { post_id, order_ids, reason }
    CANCEL_RECEIVE: (postId: string | number) => `post/cancel/receive/${postId}`, // POST receive canceled post (admin)
    // «Rad etilgan → Universal qabul» (CY4FfGex): bekor + filialda turgan buyurtmani HQ skan bilan qabul qiladi.
    CANCEL_HQ_RECEIVE: "post/cancel/hq-receive", // POST { qr_token } | { order_id }
    // HQ: rad etilgan pochtadagi TANLANGAN buyurtmalarni jo'natgan filialga qaytarish (POST { order_ids }).
    CANCEL_RETURN: (postId: string | number) => `post/cancel/return/${postId}`,
    CHECK: (id: string | number) => `post/check/${id}`, // POST check post order by qr token
    CHECK_CANCEL: (id: string | number) => `post/check/cancel/${id}`, // POST check canceled post order by qr token
    COURIERS_BY_POST: (id: string | number) => `post/courier/${id}`, // POST get couriers by post id
    SCAN: (id: string | number) => `post/scan/${id}`, // GET post by scanner (was POSTS.QR_CODE)
    RECEIVE_ORDER: (id: string | number) => `post/receive/order/${id}`, // PATCH receive order (courier)
    RECEIVE_SCAN: (id: string | number) => `post/receive/scan/${id}`, // PATCH receive post with scanner (courier)
    ORDERS_BY_POST_ID: (postId: string | number) => `post/orders/${postId}`, // GET ?view=current|all (#618)
    REJECTED_ORDERS_BY_POST_ID: (postId: string | number) => `post/orders/rejected/${postId}`,
    BY_ID: (postId: string | number) => `post/${postId}`, // GET / PATCH send post (superadmin) / DELETE (superadmin)
    RECEIVE: (postId: string | number) => `post/receive/${postId}`, // PATCH receive post (branch/courier)
    // Kuryer / manzil filial menejeri (o'tkazma): jo'natilgan pochtadagi buyurtma kelmadi — qaytarish so'rovi
    // (POST, tanasiz; buyurtma «yo'lda» qoladi).
    ORDER_RETURN_REQUEST: (postId: string | number, orderId: string | number) =>
      `post/${postId}/orders/${orderId}/return-request`,
    // Backend #618: pochtaga kirgan buyurtmalar (ro'yxat va ruxsat doirasi `GET post/orders/:id?view=all` bilan bir xil).
    ORDERS_XLSX: (postId: string | number) => `post/${postId}/orders.xlsx`, // GET Excel (blob, Content-Disposition)
    RECEIPT: (postId: string | number) => `post/${postId}/receipt`, // GET pochta cheki (HTML), ?format=80mm|a4
  },

  // ── Bosh ofis qoldiqlari (Trello ZQ5cb1KC TC7/TC8) ────────────────────────
  HQ_LEFTOVERS: {
    // GET { count, posts_count, oldest_left_at } — superadmin, admin, Bosh ofis registratori.
    SUMMARY: "hq-leftovers/summary",
    // GET — filial skanerida Bosh ofisda qoldirilgan buyurtma (cheklangan javob, 404 hq_leftover_not_found).
    SCAN: (token: string) => `hq-leftovers/scan/${encodeURIComponent(token)}`,
    // POST — filial menejeri «Qabul qilish» (jo'natish + qabul + tarix).
    RECEIVE: (token: string) => `hq-leftovers/scan/${encodeURIComponent(token)}/receive`,
  },

  // ── Transfer batches (branch staff) — guide §8 ───────────────────────────
  BATCHES: {
    BASE: "transfer-batches", // GET list
    BY_ID: (id: string | number) => `transfer-batches/${id}`,
    REMAINING: (id: string | number) => `transfer-batches/${id}/remaining`,
    HISTORY: (id: string | number) => `transfer-batches/${id}/history`, // GET tarix, eng eskisi birinchi (3HKvAyhm)
    SEND: (id: string | number) => `transfer-batches/${id}/send`, // PATCH mark sent (vehicle info)
    RECEIVE: (id: string | number) => `transfer-batches/${id}/receive`,
    RECEIVE_ORDERS: (id: string | number) => `transfer-batches/${id}/receive-orders`,
    CANCEL: (id: string | number) => `transfer-batches/${id}/cancel`, // POST cancel + unassign orders
  },

  // ── Finance (admin/manager/branch/courier — see guide §11) ───────────────
  CASHBOX: {
    PAYMENT_COURIER: "finance/cashbox/payment/courier",
    PAYMENT_BRANCH_TO_MAIN: "finance/cashbox/payment/branch-to-main",
    PAYMENT_MARKET: "finance/cashbox/payment/market",
    MY_CASHBOX: "finance/cashbox/my-cashbox",
    // Ega 2026-12-07 — «Kassa tarkibi»: kuryer kassasi qaysi buyurtmalardan iborat (FIFO, qoplash holati bilan).
    COURIER_BREAKDOWN: "finance/cashbox/courier/breakdown",
    // Ega 2026-12-07 — filial: kuryerlardan olinishi va HQ'ga berilishi kerak, buyurtmalar bo'yicha.
    MANAGER_BREAKDOWN: "finance/cashbox/manager/breakdown",
    MAIN: "finance/cashbox/main", // was stale "cashbox/main"
    SPEND: "finance/cashbox/spend",
    FILL: "finance/cashbox/fill",
    // Elchi Pochta №1 — kassa xarajati kategoriyalari: GET (superadmin, admin, menejer; `include_deleted` — faqat
    // superadmin), POST / PATCH :id / DELETE :id (faqat superadmin, o'chirish — yumshoq). `spend` ixtiyoriy
    // `expense_category_id` oladi, `fill` uni rad etadi (400).
    EXPENSE_CATEGORIES: "finance/cashbox/expense-categories",
    EXPENSE_CATEGORY: (id: string | number) => `finance/cashbox/expense-categories/${id}`,
    // Smena (kfdfYDik): joriy holat — `GET finance/shift/current` (`data.shift` — ochiq smena yoki null,
    // `data.required`); kassa doirasi JWT'dan (SA/admin — MAIN, menejer — o'z filiali). Ro'yxat — `finance/shift`.
    SHIFT_CURRENT: "finance/shift/current",
    SHIFT_HISTORY: "finance/shift",
    SHIFT_OPEN: "finance/shift/open",
    SHIFT_CLOSE: "finance/shift/close",
    // kiZgTybn — smena yopishda har karta qoldig'ini tasdiqlash: sozlamalar (GET — yopuvchi rollar, PATCH — faqat
    // superadmin), qoldiq skrinshoti (multipart `photo`), smena hisoboti (naqd + kartalar + AI holati).
    SHIFT_SETTINGS: "finance/shift/settings",
    SHIFT_ACCOUNT_PHOTO: "finance/shift/account-photo",
    SHIFT_REPORT: (id: string | number) => `finance/shift/${id}/report`,
    /** gWI4gYkw — smena hisobotini qayta yuborish (faqat superadmin, yangi raund). */
    SHIFT_REPORT_RESEND: (id: string | number) => `finance/shift/${id}/report/resend`,
    /**
     * BE-B (ega qarori 2026-11-10) — avtomatik yopilgan ASOSIY kassa smenasiga karta qoldig'i rasmini 24 soat ichida
     * keyin yuklash (faqat superadmin / admin; multipart `photo`, `entered_balance`, `comment?`).
     */
    SHIFT_ACCOUNT_LATE_PHOTO: (shiftId: string | number, cardId: string | number) =>
      `finance/shift/${shiftId}/accounts/${cardId}/late-photo`,
    // Zv3MLn0a — kassa kartalari (jonli qoldiq har karta bo'yicha; superadmin/admin — asosiy, menejer — o'z filiali).
    CARDS: "finance/cashbox/cards",
    // cards1111 — kartalarni boshqarish (yozish — faqat superadmin/admin; menejer — o'qish va ko'chirma). Pul
    // ko'chiradiganlari (`transfer`, `convert`, qoldiqli `delete`) `Idempotency-Key` oladi va smenaga bog'langan.
    CARD: (id: string | number) => `finance/cashbox/cards/${id}`,
    CARD_MAKE_DEFAULT: (id: string | number) => `finance/cashbox/cards/${id}/make-default`,
    CARD_STATUS: (id: string | number) => `finance/cashbox/cards/${id}/status`,
    CARD_DELETE: (id: string | number) => `finance/cashbox/cards/${id}/delete`,
    CARD_LEDGER: (id: string | number) => `finance/cashbox/cards/${id}/ledger`,
    CARD_LEDGER_EXPORT: (id: string | number) => `finance/cashbox/cards/${id}/ledger/export`,
    CARD_TRANSFER: "finance/cashbox/cards/transfer",
    CARD_CONVERT: "finance/cashbox/cards/convert",
    // QlLf33Ma — kassa cheki: sozlamalar (GET — superadmin/admin/menejer, PATCH — faqat superadmin), rasm yuklash
    // (multipart `kind`, `photo` → qoralama `receipt_id`), tafsilot va qayta tahlil.
    RECEIPT_SETTINGS: "finance/receipt-settings",
    RECEIPTS: "finance/receipts",
    RECEIPT: (id: string | number) => `finance/receipts/${id}`,
    RECEIPT_REANALYZE: (id: string | number) => `finance/receipts/${id}/reanalyze`,
  },
  FINANCE: {
    CASHBOX_BASE: "finance/cashbox", // POST create cashbox
    CASHBOX_ALL_INFO: "finance/cashbox/all-info",
    // uzWcMR1C — /payments KPI meta (faqat superadmin/admin): filiallar, HQ kuryerlari, marketlar soni, top-marketlar.
    CASHBOX_PAYMENTS_META: "finance/cashbox/payments-meta",
    CASHBOX_MAIN: "finance/cashbox/main",
    CASHBOX_BALANCE: "finance/cashbox/balance", // PATCH update balance + history
    CASHBOX_FINANCIAL_BALANCE: "finance/cashbox/financial-balanse", // backend spelling
    CASHBOX_BY_USER: (id: string | number) => `finance/cashbox/user/${id}`, // find cashbox(es) by user
    CASHBOX_USER_MAIN: (id: string | number) => `finance/cashbox/user/${id}/main`, // by user with date filters
    MANAGER_PAYABLE_TO_HQ: "finance/cashbox/manager/payable-to-hq",
    MANAGER_SETTLEMENT: "finance/cashbox/manager/settlement",
    // 63HO6cBU (BE PR-C) — faqat MANAGER: o'z filiali marketlari, filial ulushi (`branch_share`) va «To'lash mumkin»
    // (`payable` — to'lov chegarasi). Query: `search`, `page`, `limit` (≤ 100); ulush bo'yicha kamayish tartibida.
    MANAGER_MARKETS: "finance/cashbox/manager/markets",
    // HQ kuryerlari (superadmin/admin "Qabul qilinishi kerak" ro'yxati uchun)
    HQ_COURIERS: "finance/cashbox/hq-couriers",
    HISTORY: "finance/history",
    // qzjTMWPb — kunlik kirim/chiqim va kun boshi/oxiri qoldig'i (rollar va doira `finance/history` bilan bir xil).
    HISTORY_DAILY: "finance/history/daily",
    // «Bugun / Bu hafta / Bu oy» jamlari va shu oy manbalari — server hisobi (filtr va doira `finance/history` bilan bir xil).
    HISTORY_SUMMARY: "finance/history/summary",
    HISTORY_BY_ID: (id: string | number) => `finance/history/${id}`,
    // T6 N2 — to'lovni qaytarish `{ reason }` va summasini tuzatish `{ new_amount, reason }` (faqat SUPERADMIN;
    // `:id` — to'lovning istalgan oyog'i; `Idempotency-Key` MAJBURIY; 201 yangi / 200 `idempotent: true`).
    HISTORY_REVERSE: (id: string | number) => `finance/history/${id}/reverse`,
    HISTORY_CORRECT_AMOUNT: (id: string | number) => `finance/history/${id}/correct-amount`,
    // T6 (2wgTzcG0) — «To'lovlarni tuzatish muddati»: GET/PATCH { window_days } (faqat SUPERADMIN; 1–365, JSON son).
    PAYMENT_CORRECTION_SETTINGS: "finance/payment-corrections/settings",
    HEALTH: "finance/health",
    // Financial ledger
    FINANCIAL_BALANCE_ENTRIES: "finance/financial-balance/entries", // POST manual ledger entry
    FINANCIAL_BALANCE_HISTORY: "finance/financial-balance/history", // GET ledger + current balance
    FINANCIAL_BALANCE_ANALYTICS: "finance/financial-balance/analytics",
    FINANCIAL_BALANCE_TOP_IMPACTS: "finance/financial-balance/top-impacts",
    // qzjTMWPb — kunlik snapshot (KPI delta, 14 kunlik chiziq) va P&L daftari (superadmin/admin).
    FINANCIAL_BALANCE_DAILY: "finance/financial-balance/daily",
    // Tizim P&L (ega 2026-11-28): oylik daromad / xarajat / sof foyda, bo'sh oy — 0 (superadmin/admin).
    FINANCE_PNL: "finance/pnl",
    // Maosh (ega 2026-12-07, Bepost oqimi — `entities/salary`). Eski `POST/PATCH finance/salary` backendda olib
    // tashlandi (hisobni tarixsiz istalgan qiymatga qo'yardi). Javoblar `{ statusCode, message, data }`.
    //   GET ?scope=main|branch&branch_id → { scope, branch_id, rows[], totals } (SUPERADMIN, ADMIN — main;
    //   MANAGER — o'z filiali, branch). Qator: user_id, name, role, salary, payment_day, hired_at, payer, branch,
    //   balance (+ — kompaniya qarz, − — avans), next_payment_date, last_payment.
    SALARIES: "finance/salaries",
    SALARIES_ME: "finance/salaries/me",
    // POST { user_id, amount, method: cash|click|bank, card_id?, comment? } + `Idempotency-Key` (MAJBURIY) →
    // { entry, balance_after, advance, idempotent } (201 yangi / 200 takroriy). bank — faqat SUPERADMIN.
    SALARY_PAY: "finance/salaries/pay",
    // POST { user_id, amount (±), comment } + `Idempotency-Key` — superadmin tuzatishi (pul harakatisiz).
    SALARY_ADJUST: "finance/salaries/adjust",
    // POST { comment } — to'lovni qaytarish (SUPERADMIN).
    SALARY_REVERSE: (entryId: string | number) => `finance/salaries/entries/${entryId}/reverse`,
    // GET ?limit → { user, balance, last_accrued_period, next_payment_date, entries[] }.
    SALARY_ACCOUNT: (userId: string | number) => `finance/salaries/${userId}`,
    // GET → maosh shartlari o'zgarishi tarixi (yangisi tepada).
    SALARY_CHANGES: (userId: string | number) => `finance/salaries/${userId}/changes`,
    // Operators (commission) — read by admins; operator reads own (`OPERATORS_ME_*`)
    // F2qp6FtE — market o'z operatoriga O'ZI to'laydi, Elchi kassasiga ta'sir qilmaydi (faqat MARKET):
    //   GET  ?operator_id&page&limit → { items, pagination } · POST { operator_id, amount, paid_at?, note? }
    //   (`Idempotency-Key` MAJBURIY; 201 yangi / 200 `idempotent: true` / 409 kalit boshqa to'lovda).
    OPERATOR_PAYMENTS: "finance/operator-payments",
    // GET → { items: [{ operator_id, operator_name, status, earned, paid, balance, payments_count, last_paid_at }], totals }
    OPERATOR_PAYMENT_BALANCES: "finance/operator-payments/balances",
    //   2026-11-20: + `orders_total`, `orders_sold`, `orders_pending` (null — order-service javob bermadi); o'chirilgan
    //   operator — `status: "deleted"` (faqat daromadi / to'lovi / yo'ldagi buyurtmasi bo'lsa).
    // GET ?operator_id&page&limit → { items: [{ id, order_id, amount, order_total_price, commission_type,
    //   commission_value, created_at }], pagination } — «Ishlab topdi» qatorlari (o'z operatori, o'chirilgani ham).
    OPERATOR_PAYMENT_EARNINGS: "finance/operator-payments/earnings",
    // 2026-11-20 (MARKET): komissiyasiz qolgan o'tgan sotuvlar — GET ?operator_id (oldindan ko'rish, hech narsa
    // yozilmaydi) / POST { operator_id } (joriy stavka bilan yozish; faqat daftarda qatori yo'q buyurtmalar) →
    // { sold_orders, already_recorded, missing, to_record, amount, commission_type, commission_value, operator_name,
    //   truncated, created?, created_amount? }.
    OPERATOR_MISSING_EARNINGS: "finance/operator-payments/missing-earnings",
    // POST { reason } — yozuvni bekor qilish (qator qoladi; 200; eski Elchi yozuvi — 409).
    OPERATOR_PAYMENT_CANCEL: (id: string | number) => `finance/operator-payments/${id}/cancel`,
    // E6iEOAVs — market operatori O'Z hisobi (operator_id — token): { operator_id, earned, paid, balance }
    OPERATORS_ME_BALANCE: "finance/operators/me/balance",
    // { rows, total, limit, offset } (limit 1–200, sukut 50)
    OPERATORS_ME_PAYMENTS: "finance/operators/me/payments",
    OPERATORS_ME_EARNINGS: "finance/operators/me/earnings",
    // B1te60bD — bitta operator hisobi, faqat o'qish (SUPERADMIN, ADMIN, MANAGER; `operatorId` — operator foydalanuvchi
    // id'si): shakli `OPERATORS_ME_*` bilan AYNI. UI — «Foydalanuvchilar» → operator → «Hisob» (superadmin, admin).
    OPERATOR_BALANCE: (operatorId: string | number) => `finance/operators/${operatorId}/balance`,
    OPERATOR_EARNINGS: (operatorId: string | number) => `finance/operators/${operatorId}/earnings`,
    OPERATOR_PAYOUTS: (operatorId: string | number) => `finance/operators/${operatorId}/payments`,
    // NOTE: operation-type / source-type / cashbox-type are NOT backend routes.
    // Per guide §5 these enums live client-side — add local constant modules when a
    // screen needs them. The dead fetch-hooks that pointed here were removed.
  },
  CASHBOX_HISTORY: {
    BY_ID: (id: string | number) => `finance/history/${id}`, // was stale "cashbox-history/:id"
  },

  // ── Analytics (admin; role-aware dashboard) ──────────────────────────────
  ANALYTICS: {
    DASHBOARD: "analytics/dashboard",
    REVENUE: "analytics/revenue",
    KPI: "analytics/kpi",
    REPORT_COURIERS: "analytics/reports/couriers",
    REPORT_FINANCE: "analytics/reports/finance",
    REPORT_ORDERS: "analytics/reports/orders",
  },

  // ── AI xarajat paneli (Celz3rKJ; faqat SUPERADMIN / ADMIN) — «Balans → AI xarajat» ──
  AI_USAGE: {
    DASHBOARD: "ai-usage/dashboard", // GET ?fromDate&toDate (YYYY-MM-DD, Toshkent; sukut — oxirgi 30 kun)
    AI_ORDERS: "ai-usage/ai-orders", // GET ?fromDate&toDate&limit (1..100)
    MARGIN: "ai-usage/margin", // GET ?fromDate&toDate&marketId — olingan narx va tannarx, market kesimida
  },

  // ── Products / Catalog (xodim boshqaradi; market va operator — faqat o'qiydi, MH-1) ──
  PRODUCTS: {
    BASE: "product", // GET list / POST create
    HEALTH: "product/health",
    MY_PRODUCTS: "product/my-products", // GET (market / market_operator — faqat o'qish)
    BY_ID: (id: string | number) => `product/${id}`, // GET / PATCH (admin/registrator) / DELETE
    BY_MARKET_ID: (id: string | number) => `product/market/${id}`,
  },

  // ── Yetkazish narxi (logistics, DAqXPeSy) — hisoblash xodim + market; tarif va qoidalar — superadmin, admin ──
  DELIVERY_PRICING: {
    // POST { items: [{ weight_kg, length_cm, width_cm, height_cm, volumetric_enabled } | { product_id }], express? }
    // → data.quotes { city, center, address } (faol tarifi yo'q — null); hududsiz (mahsulot formasi, 6FLyjO6j)
    QUOTE_BY_TARIFF: "delivery/quote/by-tariff",
    // GET → data.current { city, center, address } + data.versions (is_current, is_scheduled) · POST yangi versiya
    // { tariff_id, base_price, extra_per_kg, days_min, days_max, valid_from? } — SUPERADMIN, ADMIN (47WFHzlx)
    TARIFFS: "delivery/tariffs",
    // POST (tanasiz) — faqat rejalashtirilgan versiya; takror — 200 `already_cancelled`, kuchga kirgan — 409 (B0ILd7YI)
    TARIFF_CANCEL: (id: string) => `delivery/tariffs/${encodeURIComponent(id)}/cancel`,
    SETTINGS: "delivery/pricing-settings", // GET faol versiya · PATCH qisman (yangi versiya) — SUPERADMIN, ADMIN
    // GET → data.versions (yangisi tepada, is_active, created_by_name) — SUPERADMIN, ADMIN (47WFHzlx)
    SETTINGS_HISTORY: "delivery/pricing-settings/history",
  },

  // ── Integrations (admin/registrator) ─────────────────────────────────────
  INTEGRATIONS: {
    BASE: "integrations", // GET list / POST create
    BY_ID: (id: string | number) => `integrations/${id}`, // GET / PATCH / DELETE
    // Jo'natmalar — chiquvchi ulanishning posilkalari (status, xato, urinish).
    SHIPMENTS_BY_ID: (id: string | number) => `integrations/${id}/shipments`,
    /**
     * KIRUVCHI webhook jurnali — ular bizga yuborgan hodisalar.
     *
     * ⚠️ `SYNC_HISTORY` bilan ARALASHTIRMANG: u CHIQUVCHI yo'l (biz
     * tortib olgan/yuborgan sinxronlar). Bu esa teskari yo'nalish:
     * imzo to'g'rimi, natija nima, xato sababi nima.
     *
     * Tana (`raw_body`) QAYTARILMAYDI — ichida mijoz telefoni va manzili
     * bo'ladi, ro'yxatda esa savol "nima bo'ldi".
     */
    WEBHOOK_LOGS: "integrations/webhook-logs",
    STATUS_CATALOG: "integrations/status-catalog", // GET kanonik posilka/to'lov statuslari (status xaritasi)
    /**
     * ONLAYN TO'LOV tranzaksiyalari.
     *
     * `unapplied_only=true` — buyurtmaga qo'llanmagan to'lovlar.
     * Operatorning birinchi savoli aynan shu: qaysi pul kelib, hech
     * qayerga yozilmadi?
     */
    PAYMENTS: "integrations/payments",
    RECEIVABLES: "integrations/receivables",
    RECEIVABLE_BALANCE: (id: string | number) => `integrations/${id}/receivable-balance`,
    REMITTANCES: (id: string | number) => `integrations/${id}/remittances`, // POST yozish · GET ro'yxat (IS-3)
    // IS-3 (DxdZFdIk): to'lovni bekor qilish — `{ reason, reverse_cashbox? }` (409 — avans ishlatilgan / eski yozuv).
    REMITTANCE_CANCEL: (id: string | number, remittanceId: string | number) =>
      `integrations/${id}/remittances/${remittanceId}/cancel`, // POST
    HEALTHCHECK: (id: string | number) => `integrations/${id}/healthcheck`, // POST
    TEST: (id: string | number) => `integrations/${id}/test`, // POST
    RETRY: (id: string | number) => `integrations/${id}/retry`, // POST — `{ queue_id? }`: bitta yoki barcha yetmagan
    /**
     * SAYT «STATUS YUBORISH» TABI (backend 2026-12-03): navbat hodisalari — `?status=delivered|failed|queued&page&limit`,
     * har qatorda buyurtma xulosasi (`order`), `counts` (barchasi / yetdi / yetmadi / navbatda) va `meta`.
     */
    SYNC_EVENTS: (id: string | number) => `integrations/${id}/sync-events`, // GET
    /** Tanlangan yetmagan statuslarni qayta navbatga qo'yish — `{ queue_ids }` (200 tagacha) → `{ requeued, skipped }`. */
    RETRY_MANY: (id: string | number) => `integrations/${id}/retry-many`, // POST
    /**
     * «YUBORILMAGAN ESKI BUYURTMALAR» (backend 2026-12-06): navbatda yozuvi yo'q yakuniy (sotilgan / bekor) buyurtmalarni
     * navbatga qo'yish — `{ limit? ≤ 1000 }` → `{ queued, skipped { action_off, no_stage, already_queued }, remaining,
     * limit }`; 409 `data.reason`: `inactive | disabled | no_endpoint | busy`. Ro'yxat — `SYNC_EVENTS?status=never_sent`.
     */
    NEVER_SENT_ENQUEUE: (id: string | number) => `integrations/${id}/sync/never-sent/enqueue`, // POST
    /**
     * Saytdan olingan buyurtmalar (eng yangisi birinchi) — `?page&limit&today=true` → `{ items: [{ order_id,
     * order_number, external_order_id, status, total_price, created_at, sync | null, order }], meta }`.
     */
    SITE_ORDERS: (id: string | number) => `integrations/${id}/orders`, // GET
    /**
     * «Ulanishni tekshirish» 3-qadami — saytga bitta haqiqiy status so'rovi, navbatsiz: `{ external_order_id, action? }`
     * (sukut `waiting`) → `{ ok, request: { method, endpoint, body }, error, response }`.
     */
    STATUS_TEST: (id: string | number) => `integrations/${id}/status-test`, // POST
    SYNC: (id: string | number) => `integrations/${id}/sync`, // POST
    SYNC_QUEUE: (id: string | number) => `integrations/${id}/sync/queue`, // POST
    // Status solishtiruvini hoziroq yurgizish (fG48Xv5X): 409 — master o'chiq yoki boshqasi ishlayapti, 400 — status_query yo'q.
    RECONCILE_NOW: (id: string | number) => `integrations/${id}/reconcile-now`, // POST
    SYNC_HISTORY_BY_ID: (id: string | number) => `integrations/${id}/sync-history`,
    SYNC_HISTORY: "integrations/sync/history",
    /**
     * Panel metrikasi — hodisa, yetmagan, navbat, javob vaqti.
     * ⚠️ Backendda `:id` marshrutlaridan OLDIN e'lon qilingan, aks holda
     * "metrics" integratsiya id'si deb o'qilardi.
     */
    METRICS: "integrations/metrics",
    SHIPMENT_BY_ORDER: (orderId: string | number) => `integrations/shipments/${orderId}`,
    DISPATCH: (slug: string | number) => `integrations/${slug}/dispatch`, // POST
    REQUEST: (slug: string | number) => `integrations/${slug}/request`, // POST universal request
    SEARCH_BY_QR: (slug: string | number) => `integrations/${slug}/search-by-qr`, // POST
    /**
     * 2-XIL YETKAZUVCHI (biz ularga jo'natamiz, backend #839): yiqilgan avtomatik jo'natish va bekor so'rovlarini
     * qayta navbatga qo'yish — `{ order_ids? }` → `{ dispatch, cancel }` (ulanish o'chiq — 409).
     */
    SHIPMENTS_RETRY: (id: string | number) => `integrations/${id}/shipments/retry`, // POST
    /** Kiruvchi webhook sekretini yangilash — yangi sekret FAQAT shu javobda (`webhook_secret`, `inbound_webhook_url`). */
    WEBHOOK_SECRET_ROTATE: (id: string | number) => `integrations/${id}/webhook-secret/rotate`, // POST
    /**
     * SINOV POSILKASI (2-xil, faqat `ldg` / `elchi_standard`, `dispatch_config.sandbox` + `sandbox_api_url`; aks holda
     * 400 o'zbekcha matn): `DISPATCH_TEST` — saqlangan ulanish, `DISPATCH_TEST_DRAFT` — yaratish formasi tanasi (hech
     * narsa saqlanmaydi). Javob `{ ok, http_status, tracking_number, external_ref, provider_status, response_excerpt,
     * error, template, sandbox, request { method, url, body } }`; kompaniya rad etsa ham 200 (`ok: false`).
     */
    DISPATCH_TEST: (id: string | number) => `integrations/${id}/dispatch/test`, // POST
    DISPATCH_TEST_DRAFT: "integrations/dispatch/test", // POST
    /** Posilkalar oqimi — `?days=1..365` (sukut 30) → `{ days, since, assigned, sent, accepted, delivered, cancelled }`. */
    DISPATCH_FLOW: (id: string | number) => `integrations/${id}/dispatch-flow`, // GET
    /**
     * Kuryer tanlovi (`/dispatch`) uchun 2-xil yetkazuvchiga bog'langan kuryerlar — SUPERADMIN, ADMIN, MANAGER,
     * REGISTRATOR: `{ items: [{ courier_user_id, integration_id, name, template, auto_dispatch }] }` (faol, sirsiz).
     */
    DISPATCH_CARRIERS: "integrations/dispatch-carriers", // GET
    /**
     * CRM ULAGICHI (amoCRM / Kommo, Bitrix24; backend `crm-gateway.controller.ts`, `docs/public/CRM_GUIDE.md`).
     * `connect-test` — yozuvsiz (CRM rad etsa ham 200: `{ ok: false, error }`); qolganlari `:id` li yozuvni talab qiladi.
     */
    CRM_CONNECT_TEST: "integrations/crm/connect-test", // POST { provider, base_url?, webhook_url?, token?, integration_id? }
    CRM_PIPELINES: (id: string | number) => `integrations/${id}/crm/pipelines`, // GET
    CRM_FIELDS: (id: string | number) => `integrations/${id}/crm/fields`, // GET → { fields, suggested_field_map, field_map }
    CRM_DISTRICT_SUGGESTIONS: (id: string | number) =>
      `integrations/${id}/crm/district-suggestions`, // GET ?field_ref
    CRM_PREVIEW: (id: string | number) => `integrations/${id}/crm/preview`, // POST { deal_id? } — buyurtma YARATILMAYDI
    CRM_INSTALL_WEBHOOK: (id: string | number) => `integrations/${id}/crm/install-webhook`, // POST / DELETE
    CRM_SUMMARY: (id: string | number) => `integrations/${id}/crm/summary`, // GET — 24 soatlik hisoblagichlar
    CRM_DEAL_EVENTS: (id: string | number) => `integrations/${id}/crm/deal-events`, // GET ?status&page&limit
    CRM_DEAL_EVENT_REPROCESS: (id: string | number, eventId: string | number) =>
      `integrations/${id}/crm/deal-events/${eventId}/reprocess`, // POST — 409: buyurtma allaqachon bor
  },

  // ── Investors (admin-managed; investor reads own) ────────────────────────
  INVESTORS: {
    BASE: "investors", // GET list / POST create
    /**
     * IN-1 (vpKijXce): investorning O'ZI — doira faqat JWT'dan (`@Roles(INVESTOR)`), `investor_id` yuborilmaydi.
     * ⚠️ Backendda `investors/:id` dan OLDIN e'lon qilingan (aks holda "me" id deb o'qilardi) — shu tartibda.
     * Xatolar: 403 — profil nofaol, 404 — login investor yozuviga bog'lanmagan, 409 — bir nechta yozuv.
     */
    ME: "investors/me", // GET — profil + yig'indi
    ME_DASHBOARD: "investors/me/dashboard", // GET ?months=1..36 (sukut 12) — KPI + oylik foyda
    ME_INVESTMENTS: "investors/me/investments", // GET ?from_date&to_date&page&limit — invested_at DESC
    ME_PROFITS: "investors/me/profits", // GET ?is_paid&page&limit — period_start DESC
    BY_ID: (id: string | number) => `investors/${id}`, // GET / PATCH / DELETE
    // vpKijXce: superadmin nazorati — javob `ME_DASHBOARD` bilan AYNAN bir xil (backend spec TC7), ?months=1..36.
    DASHBOARD: (investorId: string | number) => `investors/${investorId}/dashboard`,
    // Ega 2026-11-28: ulush sharti — PUT { share_percent, profit_basis: net|gross, effective_from: YYYY-MM-DD }.
    SHARE_TERMS: (investorId: string | number) => `investors/${investorId}/share-terms`,
    // Ega 2026-12-07: investorga to'lov — POST { amount, comment? }, Asosiy kassadan chiqim.
    PAYOUTS: (investorId: string | number) => `investors/${investorId}/payouts`,
    INVESTMENTS: (investorId: string | number) => `investors/${investorId}/investments`,
    PROFITS: (investorId: string | number) => `investors/${investorId}/profits`,
  },
  INVESTMENTS: {
    BASE: "investments", // GET list / POST create
    BY_ID: (id: string | number) => `investments/${id}`, // GET / PATCH / DELETE
  },
  PROFITS: {
    BASE: "profits", // GET list / POST create
    CALCULATE: "profits/calculate", // POST by period + percentage
    MARK_PAID: (id: string | number) => `profits/${id}/mark-paid`, // PATCH
  },

  // ── Notifications (Telegram) ─────────────────────────────────────────────
  NOTIFICATIONS: {
    BASE: "notifications", // GET configs / POST create config
    BY_ID: (id: string | number) => `notifications/${id}`, // GET / PATCH / DELETE
    HEALTH: "notifications/health",
    SEND: "notifications/send", // POST send to telegram group(s)
    // POST { purpose: "market_group", group_type, market_id } → { token, expires_at, deep_link, command } — bir martalik, 10 daqiqa
    TELEGRAM_LINK_CODE: "telegram/link-code",
    // GET o'z marketining guruhlari holati (KJNHAlGW, market va market_operator; market_id faqat tokendan):
    // data — har doim 2 element [{ group_type, linked, is_active, linked_at, inactive_reason }]
    MY_TELEGRAM_GROUPS: "notifications/me/telegram-groups",
    // In-app inbox (current user, per-recipient rows) ──────────────────────
    INBOX: "notifications/inbox", // GET my inbox (is_read/type/category/priority/page/limit)
    INBOX_UNREAD_COUNT: "notifications/inbox/unread-count", // GET my unread count
    INBOX_COUNTS: "notifications/inbox/counts", // GET kategoriya bo'yicha jami/o'qilmagan + muhim o'qilmagan
    INBOX_READ_ALL: "notifications/inbox/read-all", // PATCH mark all read
    INBOX_BY_ID: (id: string | number) => `notifications/inbox/${id}`, // GET / DELETE one
    INBOX_READ: (id: string | number) => `notifications/inbox/${id}/read`, // PATCH read/unread
    // GET / PATCH o'z bildirishnoma sozlamalari: items [{ scope, channel, enabled }] — scope: kategoriya, tur yoki
    // "*" (umumiy kanal kaliti); enabled: null — sukutga qaytish. Dispatch shu yozuvlarni o'qiydi.
    PREFERENCES: "notifications/preferences",
    DISPATCH: "notifications/dispatch", // POST manual dispatch (admin/testing)
    // GET bitta qo'lda yuborish: matn, jonli kanal × holat, yetkazilmaganlar (?page&limit) — id = client_request_id
    SENT_BY_ID: (dispatchId: string) => `notifications/sent/${encodeURIComponent(dispatchId)}`,
    // GET qo'lda yuborilgan xabarlar tarixi (?page&limit&status&created_by) — yangisi birinchi (NS-2, superadmin/admin)
    SENT: "notifications/sent",
    // Auditoriya va kampaniya (KM-2, superadmin/admin) ──────────────────────
    // POST nishon → aniq son, rollar kesimi, kanal bo'yicha yaroqlilar, ?with_sample — 20 ta maskalangan qator
    AUDIENCE_PREVIEW: "notifications/audience/preview",
    AUDIENCE_SEGMENTS: "notifications/audience/segments", // GET saqlangan segmentlar / POST saqlash (409 — nom band)
    AUDIENCE_SEGMENT_BY_ID: (id: string) =>
      `notifications/audience/segments/${encodeURIComponent(id)}`, // DELETE
    CAMPAIGNS: "notifications/campaigns", // GET tarix (?page&limit&state) / POST yaratish (Idempotency-Key) → 202
    CAMPAIGN_SCHEDULE_POLICY: "notifications/campaigns/schedule-policy", // GET tungi taqiq (?scheduled_at&category)
    CAMPAIGN_BY_ID: (id: string) => `notifications/campaigns/${encodeURIComponent(id)}`, // GET progress
    CAMPAIGN_CANCEL: (id: string) => `notifications/campaigns/${encodeURIComponent(id)}/cancel`, // POST (409 — tugagan)
    CAMPAIGN_REPORT: (id: string) => `notifications/campaigns/${encodeURIComponent(id)}/report`, // GET
    CAMPAIGN_UNDELIVERED: (id: string) =>
      `notifications/campaigns/${encodeURIComponent(id)}/undelivered`, // GET
    // GET Excel (faqat superadmin): ≤10 000 — fayl, kattasi — 202 { export_id }
    CAMPAIGN_UNDELIVERED_EXPORT: (id: string) =>
      `notifications/campaigns/${encodeURIComponent(id)}/undelivered/export`,
    CAMPAIGN_EXPORT_BY_ID: (exportId: string) =>
      `notifications/campaigns/exports/${encodeURIComponent(exportId)}`,
    CAMPAIGN_EXPORT_DOWNLOAD: (exportId: string) =>
      `notifications/campaigns/exports/${encodeURIComponent(exportId)}/download`,
    // SMS kampaniyasi hisoboti (H7kpCman) — javob shakli bildirishnoma kampaniyasiniki bilan bir xil (`kind: 'sms'`)
    SMS_CAMPAIGN_REPORT: (id: string) =>
      `notifications/sms/campaigns/${encodeURIComponent(id)}/report`, // GET
    SMS_CAMPAIGN_UNDELIVERED: (id: string) =>
      `notifications/sms/campaigns/${encodeURIComponent(id)}/undelivered`,
    SMS_CAMPAIGN_UNDELIVERED_EXPORT: (id: string) =>
      `notifications/sms/campaigns/${encodeURIComponent(id)}/undelivered/export`, // GET Excel (faqat superadmin)
    // Web Push (current user's device) ─────────────────────────────────────
    PUSH_PUBLIC_KEY: "notifications/push/public-key", // GET VAPID public key
    PUSH_SUBSCRIBE: "notifications/push/subscribe", // POST save / DELETE remove this device
    // SMS (superadmin/admin) ───────────────────────────────────────────────
    SMS_STATUS: "notifications/sms/status",
    SMS_TARIFFS: "notifications/sms/tariffs",
    SMS_REPORT: "notifications/sms/report",
    SMS_ACCOUNTS: "notifications/sms/accounts", // GET list / PUT upsert (superadmin)
    SMS_TEMPLATES: "notifications/sms/templates", // GET list / POST upsert
    SMS_TEMPLATE_BY_ID: (id: string | number) => `notifications/sms/templates/${id}`,
    SMS_TEMPLATE_APPROVE: (id: string | number) => `notifications/sms/templates/${id}/approve`,
    SMS_CAMPAIGNS: "notifications/sms/campaigns", // GET history / POST send (Idempotency-Key)
    // (2026-12-19 BE-10) Yetkazilmagan SMS'lar — ro'yxat (sabab, qidiruv) va bittasini qayta yuborish.
    SMS_UNDELIVERED: "notifications/sms/undelivered",
    SMS_UNDELIVERED_RETRY: (id: string) => `notifications/sms/undelivered/${id}/retry`,
    SMS_CAMPAIGN_PREVIEW: "notifications/sms/campaigns/preview",
    SMS_CAMPAIGN_CANCEL: (id: string | number) => `notifications/sms/campaigns/${id}/cancel`, // POST — faqat `scheduled` (KM-6)
    SMS_CONSENTS: "notifications/sms/consents",
    SMS_CONSENTS_REVOKE: "notifications/sms/consents/revoke",
  },

  // ── Branches (admin full; manager/branch scoped) — guide §8 ──────────────
  BRANCHES: {
    BASE: "branches", // GET list / POST create
    NEW_ORDERS: "branches/new-orders", // branches with NEW orders
    TREE: "branches/tree", // full nested tree
    WITH_SENT_BATCHES: "branches/with-sent-batches",
    TRANSFER_BATCHES: "branches/transfer-batches", // POST create batches from requester branch
    POST_DISPATCH: (postId: string | number) => `branches/posts/${postId}/dispatch`,
    // POST {destination_branch_id} — jo'natilgan, hali qabul qilinmagan pochta boshqa filialga (superadmin/admin)
    POST_REASSIGN: (postId: string | number) => `branches/posts/${postId}/reassign`,
    // Pochta → HQ kuryeri (ega qarori 2026-11-15; superadmin/admin/HQ registratori): GET — pochta viloyatiga xizmat
    // qiladigan faol HQ kuryerlari (`region_match`, tashqi yetkazuvchi belgisi); POST {courier_id, order_ids} —
    // tanlanganlar kuryerning bugungi pochtasiga o'tadi (filialga bormaydi).
    POST_COURIER_DESTINATIONS: (postId: string | number) =>
      `branches/posts/${postId}/courier-destinations`,
    POST_DISPATCH_TO_COURIER: (postId: string | number) =>
      `branches/posts/${postId}/dispatch-to-courier`,
    // Pochta jo'natish oynasi uchun manzil filiallar (superadmin/admin/HQ registratori)
    DISPATCH_DESTINATIONS: "branches/dispatch-destinations",
    // Markaziy ombor (Pa1KaXmj): HQ filiali — «Ombor ochish» oynasi uchun (SUPERADMIN/ADMIN, pul maydonlarisiz;
    // 404 — HQ yo'q, 400 — eski backend: `branches/:id` ga tushadi)
    HQ: "branches/hq",
    BY_ID: (id: string | number) => `branches/${id}`, // GET / PATCH / DELETE
    // Filial kassasi Telegram guruhi: GET holat (`report_target`, `group`, `can_manage`), POST bir martalik havola
    // (`t.me/<bot>?startgroup=…`), PATCH `{ report_target: "group" | "private" }`, DELETE guruhni uzish.
    TELEGRAM: (id: string | number) => `branches/${id}/telegram`,
    TELEGRAM_LINK_CODE: (id: string | number) => `branches/${id}/telegram/link-code`,
    TELEGRAM_REPORT_TARGET: (id: string | number) => `branches/${id}/telegram/report-target`,
    TELEGRAM_GROUP: (id: string | number) => `branches/${id}/telegram/group`,
    DESCENDANTS: (id: string | number) => `branches/${id}/descendants`,
    ANALYTICS_MARKETS: (id: string | number) => `branches/${id}/analytics/markets`,
    RETURN_BATCHES: (id: string | number) => `branches/${id}/return-batches`,
    USERS: (id: string | number) => `branches/${id}/users`, // GET assigned / POST assign
    USER_BY_ID: (branchId: string | number, userId: string | number) =>
      `branches/${branchId}/users/${userId}`, // DELETE remove user from branch
    // Branch config — faqat `branchCoverage.useGetSettingById` (branch-ops) ishlatadi.
    SETTING_BY_ID: (branchId: string | number, key: string | number) =>
      `branches/${branchId}/config/${key}`, // GET / PATCH / DELETE by key
  },

  // ── Scan / QR (any-auth) ─────────────────────────────────────────────────
  SCAN: {
    BY_TOKEN: (token: string | number) => `scan/${token}`, // resolve QR → order/batch/post
    MARKET_CANCELLED: "scan/market-cancelled", // POST { qr_token } yoki { market_id, pin } (zkRab9M2) → topshirish ruxsati
  },

  // ── Telegram scan Mini App (courier; `/tg/scan`, MWYaqprw) ───────────────
  TELEGRAM_SCAN: {
    DONE: "telegram/scan/done", // POST { order_ids } → { accepted, ignored }; bot sends the summary
  },
  // 2crjWf7v — shaxsiy Telegram xabarlari (sukut: to'lov kvitansiyasi) yetkazish hisoboti, FAQAT superadmin:
  // GET ?from&to (ISO yoki YYYY-MM-DD — Toshkent kuni; sukut 30 kun)&type → { totals, skipped_reasons, by_role, days }
  TELEGRAM_REPORTS: {
    DM_DELIVERY: "telegram/dm-delivery",
  },

  // ── Files (MinIO) — guide §10 ────────────────────────────────────────────
  FILES: {
    UPLOAD: "files/upload", // POST multipart/form-data
    UPLOADS: "files/uploads", // POST — katta faylni bo'laklab yuklashni boshlash
    UPLOAD_BY_ID: (id: string) => `files/uploads/${id}`, // GET — qaysi bo'laklar yetib kelgan
    UPLOAD_CHUNK: (id: string, index: number) => `files/uploads/${id}/chunks/${index}`, // POST multipart `chunk`
    UPLOAD_COMPLETE: (id: string) => `files/uploads/${id}/complete`, // POST — yig'ish
    PDF: "files/pdf", // POST generate PDF
    QR: "files/qr", // POST generate QR
    BY_KEY: (key: string) => `files/${key}`, // GET signed URL / DELETE
    // GET faylning o'zi (JWT + egalik tekshiruvi) — maxfiy dalillar uchun; MinIO brauzerga ochiq emas.
    CONTENT: (key: string) => `files/${key}/content`,
  },

  // ── Excel export (binary .xlsx — don't JSON-parse) — guide §10 ───────────
  EXPORT: {
    ORDERS_XLSX: "export/orders.xlsx",
    CASHBOX_HISTORY_XLSX: "export/cashbox-history.xlsx",
    SHIFTS_XLSX: "export/shifts.xlsx",
    FINANCIAL_BALANCE_XLSX: "export/financial-balance.xlsx", // Balans → Tarix filtrlari bilan
    CASHBOX_REPORT_XLSX: "export/cashbox-report.xlsx", // GET: shift_id | from_date, to_date (hech biri — bugun)
    OLD_MAILS_XLSX: "export/old-mails.xlsx", // POST: { title, rows[≤10 000], labels } → .xlsx
  },

  // ── Printer (binary/print) — guide §10 ───────────────────────────────────
  PRINTER: {
    RECEIPT: "printer/receipt", // POST A4 receipt (12/sheet)
    THERMAL_PDF: "printer/thermal-pdf", // POST thermal label PDF 100×60mm
  },

  // ── Search (any-auth) ────────────────────────────────────────────────────
  SEARCH: {
    BASE: "search", // GET global search
    HEALTH: "search/health",
  },

  // ── Health (public/ops) ──────────────────────────────────────────────────
  HEALTH: {
    ROOT: "", // GET / — gateway health via identity service
    LIVENESS: "health",
    READINESS: "health/readiness",
    // BOT-DIAG: Telegram bot nosozligi sababi (faqat SUPERADMIN; konvertsiz `{ status, bot, timestamp }`)
    NOTIFICATION_BOT: "health/notification-bot",
    NOTIFICATION_BOT_RECHECK: "health/notification-bot/recheck", // POST, tanasiz — getMe hozir (≤ 3,5 s)
  },

  // ── AI admin (api-gateway `AiGatewayController`, SUPERADMIN/ADMIN) ───────
  AI: {
    // GET { enabled, key_state, models, model_policy, cap, usage_persist_failures } — kalit QIYMATI yo'q (OS-2)
    STATUS: "ai/status",
  },

  // ── AI moliyaviy yordamchi (api-gateway `AiAssistantGatewayController`, F7PWp6cK; FE — faqat superadmin) ──
  AI_ASSISTANT: {
    // POST {message 1..2000, conversation_id?} → SSE (fetch + ReadableStream, `features/ai-chat`)
    MESSAGES: "ai/assistant/messages",
    // GET ?limit(1..100)&offset → {items, total, limit, offset} — yangisi birinchi
    CONVERSATIONS: "ai/assistant/conversations",
    // GET → {id, title, …, messages[]}; begona/yo'q — 404
    CONVERSATION: (id: string | number) => `ai/assistant/conversations/${id}`,
    // GET → {allowed, reason, feature_enabled, daily_limit, used_today, remaining_today, reset_at}
    ACCESS_ME: "ai/assistant/access/me",
    // FAQAT superadmin: GET → {feature_enabled, default_daily_limit, model, items[{user_id, enabled, daily_limit,
    // effective_daily_limit, updated_by, updated_at}]}; PATCH {user_id, enabled, daily_limit: 0..10000 | null} —
    // faqat ADMIN rolli foydalanuvchiga (boshqa rol — 400, topilmasa — 404).
    ACCESS: "ai/assistant/access",
  },
  // AI maslahatchi — ogohlantirishlar R1–R8 va qoidalar (shartnoma v0.3, backend #644; FAQAT superadmin, admin — 403).
  // Backend hali hamma muhitda yo'q: sahifa `OVERVIEW` ni bir marta so'rab mavjudligini aniqlaydi (404/501 — yo'q).
  AI_ADVISOR: {
    // GET → {alerts{new, open, critical, critical_open, critical_rule_keys[], critical_open_rule_keys[]},
    //        recommendations | null, budget | null, usd_uzs_rate | null, generated_at}
    OVERVIEW: "ai/advisor/overview",
    // GET ?status&severity&rule_key&page&limit → {items, meta{page, limit, total, totalPages}, counts{by_status}}
    ALERTS: "ai/advisor/alerts",
    // GET → tafsilot (⚠️ ochilganda new → seen; prefetch/hover'da so'ralmaydi);
    // PATCH {status: resolved | dismissed, note?} → tafsilot; 400 NOTE_INVALID, 409 ALERT_CLOSED
    ALERT: (id: string | number) => `ai/advisor/alerts/${id}`,
    // POST {} → 202 {explanation_status: pending | ready, poll_after_ms, …}; 429 BUDGET_EXCEEDED {scope, period}, 503, 409
    ALERT_EXPLAIN: (id: string | number) => `ai/advisor/alerts/${id}/explain`,
    // GET → {version, rules{R1..R8}, limits{rules}, telegram, budget, schedule, updated_at, updated_by};
    // PATCH {version, rules} (severity/telegram/budget/schedule — 400) → to'liq sozlamalar; 409 SETTINGS_CONFLICT
    SETTINGS: "ai/advisor/settings",
  },

  // ── Webhooks (public — provider inbound, no JWT) ─────────────────────────
  WEBHOOKS: {
    BY_SLUG: (slug: string | number) => `webhooks/${slug}`, // POST
  },

  // ── Partners (admin) — Partner API hamkorlarini boshqarish ───────────────
  PARTNERS: {
    BASE: "admin/partners", // GET ro'yxat (?kind=delivery_service|marketplace) / POST yaratish (kalit va avto webhook sekreti BIR MARTA)
    BY_ID: (id: string | number) => `admin/partners/${id}`, // GET (sirlarsiz, status_map + status_map_catalog) · PATCH sozlamalar (kind, status_map ham)
    ROTATE_KEY: (id: string | number) => `admin/partners/${id}/rotate-key`, // POST
    STATUS: (id: string | number) => `admin/partners/${id}/status`, // POST faol/o'chiq
    // ⚠️ `:id` marshrutlaridan OLDIN e'lon qilingan — aks holda "webhooks"
    // hamkor id'si deb o'qilardi.
    WEBHOOKS: "admin/partners/webhooks", // GET outbox jurnali
    WEBHOOK_RETRY: (id: string | number) => `admin/partners/webhooks/${id}/retry`, // POST qayta navbatga
    // SINOV webhooki — haqiqiy buyurtmaga tegmaydi. Tanada `url` berilsa
    // saqlangan manzildan ustun turadi (saqlashdan OLDIN sinash uchun).
    WEBHOOK_TEST: (id: string | number) => `admin/partners/${id}/webhook-test`, // POST
    // Hamkordan kelgan posilkalar bog'lanishi (yupqa: status buyurtmada).
    SHIPMENTS: (id: string | number) => `admin/partners/${id}/shipments`, // GET
    // Hamkor sotuvchilari ↔ Elchi marketlari. GET → [{ ref_id, external_seller_id, seller_name, elchi_market_id,
    // market_status: linked|missing|unknown, market_name, … }]; POST { mode: 'link', external_seller_id, elchi_market_id }
    // yoki { mode: 'create', external_seller_id, name, phone, tariff_home?, tariff_center? }.
    MARKETS: (id: string | number) => `admin/partners/${id}/markets`,
    // GET → { finance_available, totals: { markets, we_owe, they_owe, net, last_payment_at }, markets: [...] } (fail-soft).
    BALANCE: (id: string | number) => `admin/partners/${id}/balance`,
  },
  // Carrier API akkauntlari (tashqi yetkazuvchi = bitta kuryer; SUPERADMIN, ADMIN). Javoblar `successRes` o'ramida.
  // GET → [{ id, name, courier_user_id, ip_allowlist | null, is_active, rollback_enabled, createdAt, updatedAt }]
  // (kalitsiz, id DESC). `rollback_enabled` — ichki kalit (ega 2026-11-14, sukut false; kompaniyaga ko'rsatilmaydi).
  // POST { name, courier_id | courier: { name?, phone, tariff_home, tariff_center }, ip_allowlist? } → { …akkaunt,
  // courier_name, api_key } — kalit FAQAT shu javobda; `courier` — yangi HQ kuryeri shu amalda yaratiladi
  // (400 `courier_phone_taken` / `courier_invalid`); 400 (nom / IP / kuryer faol emas yoki kuryer emas),
  // 404 «Kurier topilmadi», 409 kuryer band, 503 identity.
  // O'chirish (DELETE) backendda YO'Q — to'xtatish `STATUS` orqali.
  CARRIERS: {
    BASE: "admin/carriers",
    // GET → akkaunt + `status_map` (saqlangan lug'at yoki null) + `status_map_defaults`;
    // PATCH { name?, ip_allowlist?, rollback_enabled?, status_map? } → akkaunt (kuryer va kalit o'zgarmaydi).
    // `status_map` — butun lug'at { "<ularning qiymati>": "sold|cancelled|rollback|ack" } (≤ 50) yoki null (standart).
    BY_ID: (id: string | number) => `admin/carriers/${id}`,
    ROTATE_KEY: (id: string | number) => `admin/carriers/${id}/rotate-key`, // POST → { id, api_key } (eski kalit darhol o'ladi)
    STATUS: (id: string | number) => `admin/carriers/${id}/status`, // POST { is_active } → { id, is_active }
    // GET ?page&limit&only_errors&kind → { items: [{ id, kind, method, path, status_code, error_code, message, duration_ms, createdAt }], meta }
    // (oxirgi 7 kun, eng yangisi birinchi; shaxsiy ma'lumotsiz). `kind` — token|qr|status|returns|orders|cashbox|scan|payment|debt|ping|other.
    REQUESTS: (id: string | number) => `admin/carriers/${id}/requests`,
    // GET → { kinds: { <kind>: { count_24h, count_7d, errors_24h, errors_7d, last_request_at } }, total, no_result_alert, no_result_alert_sent_on }
    ACTIVITY: (id: string | number) => `admin/carriers/${id}/activity`,
    // «Posilkalar» (2026-12-06) — kompaniya kuryerida hozir turgan posilkalar: GET ?page&limit&status (vergul bilan:
    // on_the_road, waiting, waiting_customer, cancelled) → { items, total, page, limit, summary { active, cancelled_held,
    // total, active_amount } | null }; order-service javob bermasa 503.
    PARCELS: (id: string | number) => `admin/carriers/${id}/parcels`,
  },

  // ── Ombor (vaqtinchalik ombor tizimi; yXC91RRx, backend hY7uacJu / Elchi-Backend#566) ──────────
  // Javoblar o'ramsiz: ro'yxat `{ data, total, page, limit, … }`. Yozish — SUPERADMIN, ADMIN; o'qish — + MANAGER (o'z
  // filiali). Kirim va inventarizatsiya — `Idempotency-Key` MAJBURIY (8–128 `[A-Za-z0-9._:-]`).
  WAREHOUSES: {
    BASE: "warehouses", // GET ?status&region_id&search&page&limit → { data, total, page, limit, counts, summary } · POST ochish
    BY_ID: (id: string | number) => `warehouses/${id}`, // GET (+ movements_count) · PATCH (name, manager_user_id, address, low_stock_default, note)
    PAUSE: (id: string | number) => `warehouses/${id}/pause`, // POST { note? }
    RESUME: (id: string | number) => `warehouses/${id}/resume`, // POST { note? }
    STOCK: (id: string | number) => `warehouses/${id}/stock`, // GET ?market_id&level=ok,low,out&search&page&limit → { data, facets }
    STOCK_THRESHOLD: (id: string | number, productId: string | number) =>
      `warehouses/${id}/stock/${productId}`, // PATCH { low_stock_threshold: number | null }
    // 2026-11-13: mahsulotni ombordan o'chirish (qoldiq 0 bo'lishi shart emas; band bo'lsa — 409 WAREHOUSE_STOCK_RESERVED)
    STOCK_REMOVE: (id: string | number, productId: string | number) =>
      `warehouses/${id}/stock/${productId}`, // DELETE { reason? } → { removed, written_off, movement_id }
    MOVEMENTS: (id: string | number) => `warehouses/${id}/movements`, // GET ?type&product_id&market_id&ref_type&ref_id&from&to&page&limit
    LOOKUP: (id: string | number) => `warehouses/${id}/lookup`, // GET ?code&market_id → { matched_by, data: [{ product, market, stock }] }
    STOCK_IN: (id: string | number) => `warehouses/${id}/stock-in`, // POST { lines: [{ product_id | code, qty }], market_id?, note? }
    INVENTORY: (id: string | number) => `warehouses/${id}/inventory`, // POST { lines: [{ product_id | code, counted }], reason, market_id? }
    EXPORT: (id: string | number) => `warehouses/${id}/export`, // GET ?market_id&level&search → .xlsx
    // «Ombordagi qoldiq» — market (faqat o'zi), market operatori, SUPERADMIN/ADMIN (`market_id` majburiy)
    MARKET_STOCK: "market/warehouse-stock", // GET ?market_id&search&low_only&page&limit
    // Market «Ombordan buyurtma yaratish» kaliti — SUPERADMIN, ADMIN
    MARKET_WAREHOUSE_ORDER: (marketId: string | number) => `markets/${marketId}/warehouse-order`, // PATCH { can_order_from_warehouse }
    // 6kHnNH9j: buyurtma formasi — manba oldindan ko'rinishi (faqat hisoblaydi, band qilmaydi). SUPERADMIN, ADMIN,
    // REGISTRATOR, MARKET (kalit bilan), MARKET_OPERATOR. POST { district_id, region_id?, market_id?, items: [{ product_id,
    // quantity }] } → { source: HQ | WAREHOUSE, reason, warehouse, items: [{ product_id, required, available, enough }], shortages }
    RESOLVE_SOURCE: "warehouses/resolve-source",
    // GET ?district_id&region_id&market_id|product_ids → { region_id, warehouse | null (PAUSED — items []), items:
    // [{ product_id, on_hand, reserved, available }] } — katalogdagi «Omborda: N» (faqat qatori bor mahsulotlar)
    AVAILABILITY: "warehouses/availability",
  },

  // QKCeGZ3N (4-band): ilova xato chegarasi hisoboti — POST { code, message, path, stack?, component_stack?, scope? } → 204
  // (gateway jurnaliga `client_error`, bazaga emas). Har qanday kirgan foydalanuvchi.
  CLIENT_ERRORS: "client-errors",
  // Sekin internet (0-qadam, 2026-12-19): telefonda yig'ilgan uzilishlar to'plami — POST { events: [1..30], dropped? }
  // → 204 (gateway jurnaliga `client_network`, bazaga emas; 6 / daqiqa). Yozuvchi — `shared/api/outageLog.ts`.
  CLIENT_NETWORK: "client-errors/network",

  // ── Activity logs / audit trail (admin) — merged across services ─────────
  ACTIVITY_LOGS: {
    BASE: "activity-logs", // GET audit feed (filters: service/entity/action/user/date/search)
    ACTIONS: "activity-logs/actions", // GET known action verbs (filter dropdown)
    ENTITY: (entityType: string, entityId: string | number) =>
      `activity-logs/entity/${entityType}/${entityId}`, // GET full history of one entity
    USER: (userId: string | number) => `activity-logs/user/${userId}`, // GET everything a user did
  },
} as const;
