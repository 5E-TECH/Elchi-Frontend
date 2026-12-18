// Ilova skrinshoti — HAQIQIY ilova route'larini ko'rish uchun (odam ham, Claude ham: PNG'ni Read qiladi).
// Haqiqiy akkaunt va backend KERAK EMAS: Vite shu jarayon ichida ishga tushadi, API so'rovlari brauzerda
// ushlanib bo'sh (lekin to'g'ri shakldagi) JSON bilan javob beriladi, sessiya soxta token bilan ochiladi.
//
//   npm run app:shot -- /ops/ui-kit                                   (6 PNG: desktop/tablet/phone × light/dark)
//   npm run app:shot -- "/ops/ui-kit?section=buttons" --device phone --theme dark
//   npm run app:shot -- /orders /mails --role manager --lang ru
//   npm run app:shot -- /ops/ui-kit --device phone --split 1200      (uzun sahifa: + -1.png, -2.png … bo'laklar)
//   npm run app:shot -- / /orders --role manager --branch-type REGIONAL  (menejer/kuryer/registrator menyusi filial turiga bog'liq)
//
// Bayroqlar: --device desktop|tablet|phone · --theme light|dark · --role superadmin|admin|manager|registrator|market|courier|logist|market_operator|investor
//            (sukut superadmin) · --lang uz|ru|en (sukut uz) · --split <px>
//            · --branch-type HQ|REGIONAL|HYBRID|PICKUP — profildagi filial turi (`menuConfig.tsx` →
//              `getUserBranchType`). Sukut: manager HYBRID (maketdagi to'liq menyu), registrator HQ, courier REGIONAL;
//              boshqa rollarda filial yo'q. `--branch-type none` — filial turi aniqlanmagan holat (menejer ogohlantirishi).
//            · --wait <css-selektor> (shu element chiqquncha kutadi; sukut: <main> ichida kontent)
//            · --width <px> — qurilma oynasining kengligi (masalan 375 telefon, 1024 kichik desktop); balandlik va
//              sensorli rejim `--device` dan qoladi. Fayl nomiga `-w<px>` qo'shiladi.
//            · --sessions locked — `GET auth/sessions` yangi qurilma cheklovi bilan (`can_revoke_others: false`,
//              48 soat): profil «Sessiyalar» kartasida ogohlantirish va o'chirilgan chiqarish amallari. Nomga `-sessions-locked`.
//            · --click <Playwright selektori> (takrorlanadi, tartib bilan) — sahifa tayyor bo'lgach bosiladi (oyna /
//              tab ochish): `--click 'role=button[name="Barchasini tanlash"]' --click 'text=HQ kuryeriga'`. Bosishdan
//              keyin surat faqat oyna balandligida (dialog ko'rinishi), sahifa cho'zilmaydi. --tag <nom> — fayl nomiga
//              qo'shiladi (bir route'ning bir nechta holati: `mails-74-courier--desktop-light.png`).
//            · --fill '<Playwright selektori>::<qiymat>' (takrorlanadi) — maydonga yozish, `--click` lar bilan bitta
//              ketma-ketlikda (masalan formani o'zgartirib, keyin «Saqlash» → tasdiq oynasi):
//              `--fill 'role=textbox[name="Narxni yaxlitlash"]::1000' --click 'role=button[name="Qoidalarni saqlash"]'`.
// Natija: design/shots/app/<route>--<qurilma>-<mavzu>.png (rol/til sukutdan farq qilsa nomga qo'shiladi:
// <route>-<rol>[-<filial turi>]-<til>--…; filial turi faqat sukutdan farq qilsa). design/shots git'ga kirmaydi.
// Har shot uchun JSON hisobot:
//   finalPath        — yo'naltirishdan keyingi yo'l (/403 yoki /login bo'lsa — guard o'tkazmadi)
//   overflowX        — documentElement.scrollWidth − innerWidth (0 bo'lishi kerak)
//   contentOverflowX — <main> ichidagi gorizontal toshish (qobiq h-dvh, kontent <main> ichida aylanadi)
//   smallTargets     — faqat telefonda: 44px dan kichik ko'rinadigan bosiladigan elementlar (jami va <main> ichida + namuna)
//   tinyText         — 12px dan kichik matnli elementlar (jami va <main> ichida)
//   consoleErrors    — konsol xatolari va ushlanmagan istisnolar
// Qobiq (yon menyu, yuqori panel, pastki menyu) 2-bosqichda v2 ga o'tkaziladi; sahifaning o'zi uchun `…InMain` sonlariga qarang.
// Rasm olishdan oldin yuqori chiziq (`[data-route-progress]`, bo'lim yuklanishi) yo'qolishi kutiladi.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DESIGN = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(DESIGN, '..');
const OUT_DIR = join(DESIGN, 'shots', 'app');

const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 768, height: 1024 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const THEMES = ['light', 'dark'];
// Yangi rollar (ROL-0): logist, market_operator, investor — qobiq, 403 va pastki menyuni ko'rish uchun.
const ROLES = ['superadmin', 'admin', 'manager', 'registrator', 'market', 'courier', 'logist', 'market_operator', 'investor'];
const LANGS = ['uz', 'ru', 'en'];
const BRANCH_TYPES = ['HQ', 'REGIONAL', 'HYBRID', 'PICKUP'];
/** Rol → sukut filial turi (maketdagi persona menyusi: menejer — to'liq, registrator — «Toshkent HQ»). */
const DEFAULT_BRANCH_TYPE = { manager: 'HYBRID', registrator: 'HQ', courier: 'REGIONAL' };
/** API yo'qligini bildiruvchi soxta manzil — hech qachon tarmoqqa chiqmaydi, brauzerda ushlanadi. */
const MOCK_API = 'http://api.app-shot.test';

// ───────────── argumentlar ─────────────
const args = process.argv.slice(2);
const FLAGS = ['--device', '--theme', '--role', '--lang', '--split', '--wait', '--branch-type', '--width', '--sessions', '--click', '--fill', '--tag'];
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const fail = (message) => { console.error(message); process.exit(1); };
const device = opt('--device');
const theme = opt('--theme');
const role = opt('--role') ?? 'superadmin';
const lang = opt('--lang') ?? 'uz';
const split = Number(opt('--split')) || 0;
const waitFor = opt('--wait');
const branchTypeArg = opt('--branch-type');
const widthArg = opt('--width');
const sessionsArg = opt('--sessions');
const tagArg = opt('--tag');
/** `--click` / `--fill` amallari (takrorlanadi) — yozilgan tartibda. */
const clicks = args.flatMap((a, i) => {
  const value = args[i + 1];
  if (!value) return [];
  if (a === '--click') return [{ selector: value }];
  if (a !== '--fill') return [];
  const at = value.lastIndexOf('::');
  return at > 0 ? [{ selector: value.slice(0, at), fill: value.slice(at + 2) }] : [];
});
const width = widthArg ? Number(widthArg) : 0;
const branchType = branchTypeArg === 'none' ? null : (branchTypeArg ?? DEFAULT_BRANCH_TYPE[role] ?? null);
const routes = args.filter((a, i) => !a.startsWith('--') && !FLAGS.includes(args[i - 1]));
if (!routes.length) fail("Route bering, masalan: npm run app:shot -- /ops/ui-kit [--device phone] [--theme dark]");
if (device && !DEVICES[device]) fail(`--device: ${Object.keys(DEVICES).join(' | ')}`);
if (theme && !THEMES.includes(theme)) fail(`--theme: ${THEMES.join(' | ')}`);
if (!ROLES.includes(role)) fail(`--role: ${ROLES.join(' | ')}`);
if (!LANGS.includes(lang)) fail(`--lang: ${LANGS.join(' | ')}`);
if (branchTypeArg && branchTypeArg !== 'none' && !BRANCH_TYPES.includes(branchTypeArg)) fail(`--branch-type: ${BRANCH_TYPES.join(' | ')} | none`);
if (widthArg && !(Number.isInteger(width) && width >= 320 && width <= 3840)) fail('--width: 320…3840 oralig\'idagi butun son (px)');
if (sessionsArg && sessionsArg !== 'locked') fail('--sessions: locked');
if (tagArg && !/^[a-z0-9-]+$/.test(tagArg)) fail('--tag: faqat kichik lotin harf, raqam va «-»');
for (const r of routes) if (!r.startsWith('/')) fail(`Route "/" bilan boshlanadi: ${r}`);

const slugOf = (route) => {
  const base = route.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'home';
  const branchSlug = branchTypeArg && branchType !== (DEFAULT_BRANCH_TYPE[role] ?? null) && (branchType ?? 'none').toLowerCase();
  return [base, tagArg, role !== 'superadmin' && role, branchSlug, lang !== 'uz' && lang, sessionsArg && `sessions-${sessionsArg}`]
    .filter(Boolean)
    .join('-');
};

// ───────────── soxta API ─────────────
// Ro'yxat qaytaradigan endpointlar (`data: []`); qolganlari sahifalangan obyekt.
const ARRAYISH = /(^|\/)(regions?|districts?|markets?|couriers?|branches|categories|tariffs|sato|logists?|sources|partners|statuses|roles)(\/|$|\?)/;
/** Ro'yxat endpointi (`GET orders`) — tanasi `{ data: [], meta }` (sahifa `data.data` ni massiv deb o'qiydi). */
const ARRAY_LIST = /(^|\/)orders$/;
const profile = (themeName) => ({
  statusCode: 200,
  data: {
    id: '1',
    role,
    name: 'Ilova skrinshoti',
    phone_number: '+998900000000',
    status: 'active',
    settings: { appearance: { theme: themeName, themeChosen: true, language: lang } },
    // Filial turi: menejer/registrator menyusi va guardlari shundan (`getUserBranchType` o'qiydigan shakllar).
    ...(branchType
      ? { branch_id: '1', branch_type: branchType, branch: { id: '1', name: 'Namuna filiali', type: branchType, branch_type: branchType } }
      : {}),
    // BE #738 `--tag rollback`: menejerning sotish / bekor (va zaxira qaytarish) huquqi.
    ...(ROLLBACK_SHOT && role === 'manager' ? { can_sell_cancel: true } : {}),
    // MO-2: market operatori — marketi va komissiyasi («Daromadim» → «Stavkam», maket `market_operator-earnings`).
    ...(role === 'market_operator' ? { market_id: '1', commission_type: 'percent', commission_value: '5.00' } : {}),
  },
});
/**
 * Elchi Pochta №1: `GET finance/cashbox/expense-categories` — Ops → «Xarajat kategoriyalari» ro'yxati va «Kassadan
 * xarajat» tanlovi to'ldirilgan ko'rinishda (bo'sh holat emas). Faol kategoriyalar `sort_order` bo'yicha. Seed
 * qatorlari — `is_default: true` (backend migratsiya 214, ega 2026-11-11: «Standart» belgisi, amal tugmalarisiz),
 * oxirgisi — superadmin qo'shgan (`is_default: false`, «Tahrirlash» / «O'chirish» bilan).
 */
const EXPENSE_CATEGORIES = [
  ['Ovqatlanish', 'Xodimlarning ovqati, tushlik', true],
  ["Yoqilg'i", 'Benzin, gaz, dizel', true],
  ['Avtomobil xarajatlari', "Ta'mirlash, moy almashtirish, ehtiyot qismlar", true],
  ['Ijara (arenda)', 'Filial, ombor, ofis ijarasi', true],
  ["Kommunal to'lovlar", 'Elektr, suv, gaz, chiqindi', true],
  ['Internet va aloqa', 'Internet, telefon, SIM-karta', true],
  ['Xodimlar oyligi', 'Oylik, avans, bonus', true],
  ['Qadoqlash materiallari', null, true],
  ['Bank xizmati', 'Komissiya, karta xizmati', false],
];
const expenseCategoriesMock = () => ({
  statusCode: 200,
  message: 'Xarajat kategoriyalari',
  data: {
    items: EXPENSE_CATEGORIES.map(([name, description, isDefault], index) => ({
      id: String(index + 1), name, description, sort_order: index + 1, is_deleted: false, is_default: isDefault,
      created_by: isDefault ? null : '1', updated_by: null, created_at: '2026-10-21T08:00:00.000Z', updated_at: '2026-10-21T08:00:00.000Z',
    })),
  },
});
/**
 * IN-1: investor kabineti (`investors/me/*`) — maketdagi namunaviy qiymatlar (`investor-dashboard-home`), oylar joriy
 * oydan orqaga hisoblanadi: shunda bosh sahifa bo'sh holat emas, to'liq ko'rinishda chiziladi. IN-2: ro'yxatlar
 * (`/investments`, `/profits`) — to'liq to'plam (5 investitsiya, 9 foyda davri), `page` / `limit` / `is_paid` bo'yicha.
 */
const pageOf = (rows, query, fallbackLimit) => {
  const limit = Number(query?.get('limit')) || fallbackLimit;
  const page = Number(query?.get('page')) || 1;
  return {
    items: rows.slice((page - 1) * limit, page * limit),
    meta: { page, limit, total: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / limit)) },
  };
};
const investorMock = (path, query) => {
  const now = new Date();
  const key = (back) => {
    const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const paid = [0, 0, 2.4, 3.1, 3.6, 4.4, 5, 5.3, 4.9, 5.6, 0, 0];
  if (path.startsWith('investors/me/dashboard')) {
    const items = Array.from({ length: 12 }, (_, i) => {
      const p = paid[i] * 1_000_000;
      const u = i === 10 ? 6_200_000 : 0;
      return { month: key(11 - i), paid_amount: p, unpaid_amount: u, total_amount: p + u };
    });
    return {
      statusCode: 200,
      data: {
        investor: { id: '7', name: 'Habibulla Nazirov', status: 'active' },
        summary: {
          total_invested: 450_000_000, investments_count: 5, last_invested_at: '2026-08-01T00:00:00+05:00',
          total_paid_profit: 34_300_000, total_unpaid_profit: 6_200_000, total_profit: 40_500_000,
          profit_shares_count: 9, current_percentage: 12.5, last_paid_at: '2026-09-05T10:00:00+05:00',
        },
        monthly: { months: 12, items },
      },
    };
  }
  if (path.startsWith('investors/me/investments')) {
    const rows = [['2026-08-01', 100_000_000], ['2026-06-20', 50_000_000], ['2026-04-12', 100_000_000], ['2026-03-03', 80_000_000], ['2026-01-15', 120_000_000]];
    const from = Date.parse(query?.get('from_date') ?? '') || -Infinity;
    const to = Date.parse(query?.get('to_date') ?? '') || Infinity;
    const all = rows
      .map(([date, amount], i) => ({ id: String(i + 1), amount, invested_at: `${date}T00:00:00+05:00` }))
      .filter((row) => Date.parse(row.invested_at) >= from && Date.parse(row.invested_at) <= to);
    return { statusCode: 200, data: { ...pageOf(all, query, 10), summary: { total_amount: 450_000_000 } } };
  }
  if (path.startsWith('investors/me/profits')) {
    const rows = [
      [9, 30, 6_200_000, null, 12.5], [8, 31, 5_600_000, '2026-09-05', 12.5], [7, 31, 4_900_000, '2026-08-05', 12.5],
      [6, 30, 5_300_000, '2026-07-05', 12.5], [5, 31, 5_000_000, '2026-06-05', 12.5], [4, 30, 4_400_000, '2026-05-05', 12.5],
      [3, 31, 3_600_000, '2026-04-05', 12], [2, 28, 3_100_000, '2026-03-05', 12], [1, 31, 2_400_000, '2026-02-05', 12],
    ];
    const mm = (m) => String(m).padStart(2, '0');
    const isPaid = query?.get('is_paid');
    const all = rows
      .map(([m, last, amount, paidAt, percentage], i) => ({
        id: String(20 - i), amount, percentage,
        period_start: `2026-${mm(m)}-01T00:00:00+05:00`, period_end: `2026-${mm(m)}-${last}T23:59:59+05:00`,
        is_paid: paidAt != null, paid_at: paidAt ? `${paidAt}T10:00:00+05:00` : null,
      }))
      .filter((row) => (isPaid == null ? true : row.is_paid === (isPaid === 'true')));
    return {
      statusCode: 200,
      data: { ...pageOf(all, query, 10), summary: { total_paid_amount: 34_300_000, total_unpaid_amount: 6_200_000 } },
    };
  }
  return null;
};

/**
 * EP-3: `GET auth/sessions` — profil «Sessiyalar» kartasi to'liq ko'rinishda (bo'sh holat emas): shu qurilma
 * (aniq nom, «Birinchi marta»), boshqa kompyuter, nomi aniqlanmagan qurilma va qayta kirishi kerak bo'lgan
 * (`expired`) iPhone. `active_count` — faqat faollar. Vaqtlar «hozir» dan orqaga hisoblanadi (sintetik ma'lumot).
 * `--sessions locked` — shu qurilmadan birinchi kirganiga 18 soat (48 soat to'lmagan): `can_revoke_others: false`,
 * `revoke_available_at` — 30 soatdan keyin (kartada ogohlantirish, chiqarish amallari o'chirilgan).
 */
const sessionsMock = () => {
  const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  const row = (id, device_name, ip, loggedMin, seenMin, { firstMin = loggedMin, ...extra } = {}) => ({
    id, device_name, device_id: null, user_agent: null, ip, logged_in_at: ago(loggedMin),
    first_logged_in_at: ago(firstMin), last_seen_at: ago(seenMin),
    expires_at: ago(-24 * 60), current: false, status: 'active', ...extra,
  });
  return {
    statusCode: 200,
    message: 'success',
    data: {
      active_count: 3,
      ...(sessionsArg === 'locked' ? { can_revoke_others: false, revoke_available_at: ago(-30 * 60) } : {}),
      sessions: [
        sessionsArg === 'locked'
          ? row('s-1', 'Samsung SM-A515F · Android 13 · Chrome 155', '213.230.64.10', 18 * 60, 4, { current: true })
          : row('s-1', 'Samsung SM-A515F · Android 13 · Chrome 155', '213.230.64.10', 26 * 60, 42, { current: true, firstMin: 9 * 24 * 60 }),
        row('s-2', 'Windows 11 · Chrome 154', '84.54.70.12', 2 * 24 * 60 + 95, 7),
        row('s-3', null, null, 5 * 24 * 60, 3 * 24 * 60, { user_agent: 'PostmanRuntime/7.39.0' }),
        row('s-4', 'iPhone · iOS 17 · Safari', '213.230.64.10', 20 * 24 * 60, 12 * 24 * 60, { status: 'expired', firstMin: 40 * 24 * 60 }),
      ],
    },
  };
};

/**
 * NG-C (G085w5Qr): `GET /notifications` — Telegram guruhlari jadvali to'ldirilgan ko'rinishda (bo'sh holat emas), maket
 * `superadmin-notifications-telegram-groups` qatorlari: faol, bot chiqarilgan (`kicked`), qo'lda (`manual`), guruh
 * topilmadi (`chat_not_found`), yuborishda rad (`blocked_on_send`) va sababi noma'lum (`null`) nofaol guruhlar. Market
 * nomi qatordagi `market` obyektidan (`GET /markets` bo'sh). `?market_id` bo'lsa — faqat o'sha market qatorlari
 * (foydalanuvchi tafsilotidagi «Telegram guruhi» kartasi). Vaqtlar «hozir» dan orqaga (sintetik ma'lumot).
 */
const NOTIFICATION_GROUPS = [
  [12, 'Baraka Shop', '-1002184736577', 'cancel', null, 20],
  [12, 'Baraka Shop', '-1002184736519', 'create', null, 25],
  [27, 'Nur Elektronika', '-1001937420815', 'create', 'kicked', 26 * 60],
  [31, 'Chilonzor Market', '-1002066514118', 'cancel', null, 3 * 24 * 60],
  [18, "Ipak Yo'li Savdo", '-1001845530264', 'create', 'manual', 6 * 24 * 60],
  [39, 'Mehr Kosmetika', '-1001772904456', 'create', 'chat_not_found', 9 * 24 * 60],
  [44, 'Sharq Gilamlari', '-1002310078841', 'create', 'blocked_on_send', 12 * 24 * 60],
  [52, 'Bahor Kiyim', '-1002251846630', 'cancel', 'unknown-row', 14 * 24 * 60],
];
const notificationGroupsMock = (query) => {
  const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  const marketId = query?.get('market_id');
  const items = NOTIFICATION_GROUPS.map(([market_id, name, group_id, group_type, reason, minutes], index) => {
    const inactive = reason !== null;
    return {
      id: String(index + 1), market_id: String(market_id), market: { id: market_id, name }, group_id, group_type,
      bot_slug: null, is_active: !inactive,
      // `unknown-row` — migratsiyadan oldingi nofaol qator: sabab va sana `null`.
      inactive_reason: inactive && reason !== 'unknown-row' ? reason : null,
      inactive_at: inactive && reason !== 'unknown-row' ? ago(minutes - 30) : null,
      createdAt: ago(minutes + 7 * 24 * 60),
    };
  }).filter((row) => !marketId || row.market_id === marketId);
  return { statusCode: 200, data: { items, meta: { page: 1, limit: 10, total: items.length, totalPages: 1 } } };
};

/**
 * TG-C (KJNHAlGW): `GET /notifications/me/telegram-groups` — market `/profile` «Telegram guruhi» kartasi maket
 * `market-profile-telegram-status` dagidek: «Yangi buyurtmalar» ulangan (19 kun oldin), «Bekor qilinganlar» — yo'q.
 */
const myTelegramGroupsMock = () => ({
  statusCode: 200,
  data: [
    { group_type: 'create', linked: true, is_active: true, linked_at: new Date(Date.now() - 19 * 86_400_000).toISOString(), inactive_reason: null },
    { group_type: 'cancel', linked: false, is_active: null, linked_at: null, inactive_reason: null },
  ],
});

/**
 * Yetkazish narxi (`/delivery-tariffs`; Ops nusxasi LIuf0DcD da olib tashlandi): joriy tariflar, hisob qoidalari (hajm chegarasi
 * 3 kg — ega misoli), qoidalar tarixi va kalkulyator namunasi (0,8 kg, 50 × 35 × 20 → 7,0 kg ≥ 3 — hajm bo'yicha).
 */
const DELIVERY_TARIFF_ROWS = [
  ['city', 35000, 4000, 1, 1],
  ['center', 40000, 4000, 1, 2],
  ['address', 60000, 5000, 2, 3],
].map(([tariff_id, base_price, extra_per_kg, days_min, days_max], index) => ({
  id: String(index + 1), tariff_id, base_price, extra_per_kg, days_min, days_max,
  valid_from: '2026-10-08T00:00:00+05:00', createdAt: '2026-10-08T09:00:00+05:00', is_current: true, is_scheduled: false,
}));
/**
 * B0ILd7YI: kelajakdagi versiyalar — «Markazgacha» rejalashtirilgan (jadval ostida «Bekor qilish»), «Uygacha»
 * bekor qilingan (tarixda «Bekor qilingan»). Oynani ochish:
 *   npm run app:shot -- /delivery-tariffs --tag cancel --click 'role=button[name=/rejalashtirilgan tarifni bekor qilish/]'
 */
const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString();
const DELIVERY_TARIFF_FUTURE = [
  {
    id: '9', tariff_id: 'center', base_price: 40000, extra_per_kg: 4500, days_min: 1, days_max: 2, valid_from: inDays(7),
    createdAt: inDays(-1), created_by_name: 'Ilova skrinshoti', is_current: false, is_scheduled: true, is_cancelled: false,
  },
  {
    id: '8', tariff_id: 'address', base_price: 65000, extra_per_kg: 5000, days_min: 2, days_max: 3, valid_from: inDays(3),
    createdAt: inDays(-2), created_by_name: 'Ilova skrinshoti', is_active: false, cancelled_at: inDays(-1),
    cancelled_by_name: 'Ilova skrinshoti', is_current: false, is_scheduled: false, is_cancelled: true,
  },
];
const DELIVERY_SETTINGS = {
  id: '2', volumetric_divisor: 5000, volumetric_from_kg: 3, first_kg_included: 1, min_billable_kg: 0.1,
  billable_step_kg: 0.1, round_to: 500, pickup_fee: 20000, pickup_free_from_count: 10, express_multiplier: 1.4,
  min_delivery_price: 15000, extra_cost_limit_amount: null,
};
const deliveryPricingMock = (path) => {
  if (path === 'delivery/tariffs') {
    return {
      statusCode: 200,
      data: {
        current: Object.fromEntries(DELIVERY_TARIFF_ROWS.map((row) => [row.tariff_id, row])),
        versions: [...DELIVERY_TARIFF_FUTURE, ...DELIVERY_TARIFF_ROWS],
      },
    };
  }
  if (path === 'delivery/pricing-settings') return { statusCode: 200, data: DELIVERY_SETTINGS };
  if (path === 'delivery/pricing-settings/history') {
    return {
      statusCode: 200,
      data: {
        versions: [
          { ...DELIVERY_SETTINGS, is_active: true, created_by: '1', created_by_name: 'Ilova skrinshoti', createdAt: '2026-10-25T09:00:00.000Z' },
          { ...DELIVERY_SETTINGS, id: '1', volumetric_from_kg: 0, is_active: false, created_by: null, createdAt: '2026-10-08T04:00:00.000Z' },
        ],
      },
    };
  }
  if (path === 'delivery/quote/by-tariff') {
    const quote = ([tariffId, base, perExtraKg, daysMin, daysMax]) => ({
      tariffId, base, perExtraKg, daysMin, daysMax, actualKg: 0.8, volumetricKg: 7, billableKg: 7, extraKg: 6,
      extra: 6 * perExtraKg, total: base + 6 * perExtraKg, basis: 'volume', volumetricFromKg: 3, volumetricApplied: true,
    });
    return { statusCode: 200, data: { quotes: { city: quote(['city', 35000, 4000, 1, 1]), center: quote(['center', 40000, 4000, 1, 2]), address: quote(['address', 60000, 5000, 2, 3]) } } };
  }
  return null;
};

/**
 * AI moliyaviy yordamchi (`/ai-assistant`, F7PWp6cK): holat (38 / 100), 5 ta suhbat va bitta suhbat (markdown jadval +
 * «Manba»). Suhbatni ko'rish: `npm run app:shot -- "/ai-assistant?conversation=41"`.
 */
const AI_TODAY = (h, m) => {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const AI_CONVERSATIONS = [
  { id: '41', title: 'Oktabr tushumi va kuryer qarzlari', turns: 1, last_message_at: AI_TODAY(14, 12), created_at: AI_TODAY(14, 12), cost_usd: 0.04 },
  { id: '40', title: "Marketlarga to'lanmagan summa", turns: 2, last_message_at: AI_TODAY(9, 4), created_at: AI_TODAY(9, 0), cost_usd: 0.05 },
  { id: '39', title: "Farg'ona filiali smena farqlari", turns: 1, last_message_at: '2026-10-21T06:30:00.000Z', created_at: '2026-10-21T06:30:00.000Z', cost_usd: 0.03 },
  { id: '38', title: 'Sentyabr xarajatlari tahlili', turns: 3, last_message_at: '2026-09-30T12:45:00.000Z', created_at: '2026-09-30T12:40:00.000Z', cost_usd: 0.09 },
  { id: '37', title: "Filiallarning HQ oldidagi qarzi", turns: 1, last_message_at: '2026-09-28T05:02:00.000Z', created_at: '2026-09-28T05:02:00.000Z', cost_usd: 0.02 },
];
const AI_ANSWER = [
  "Oktabr boshidan (01.10–23.10) barcha kassalarga **286,4 mln so'm** tushdi — o'tgan oyning shu kunlaridan 7,2% ko'p. Kuryerlarda hali kassaga topshirilmagan 14,8 mln so'm bor.",
  '',
  "### Eng ko'p qarzi bor 5 kuryer",
  '',
  '| Kuryer | Filial | Topshirilmagan | Qarz |',
  '|---|---|---:|---:|',
  "| Jasur Tursunov | Toshkent HQ | 18 ta | 2 840 000 so'm |",
  "| Sherzod Nazarov | Samarqand filiali | 14 ta | 2 160 000 so'm |",
  "| Aziz Rahimov | Farg'ona filiali | 11 ta | 1 720 000 so'm |",
  '',
  "- Eng katta qarz — Toshkent HQ kuryerlarida.",
  "- Samarqand filialida qarz 3 kundan beri o'smoqda.",
].join('\n');
const aiAssistantMock = (path) => {
  if (path === 'ai/assistant/access/me') {
    return { statusCode: 200, data: { allowed: true, reason: null, feature_enabled: true, daily_limit: 100, used_today: 38, remaining_today: 62, reset_at: '2026-11-11T00:00:00+05:00' } };
  }
  if (path === 'ai/assistant/conversations') {
    return { statusCode: 200, data: { items: AI_CONVERSATIONS, total: AI_CONVERSATIONS.length, limit: 50, offset: 0 } };
  }
  const match = /^ai\/assistant\/conversations\/(\d+)$/.exec(path);
  if (match) {
    const conversation = AI_CONVERSATIONS.find((item) => item.id === match[1]) ?? AI_CONVERSATIONS[0];
    return {
      statusCode: 200,
      data: {
        ...conversation,
        messages: [
          { id: '901', role: 'user', text: "Bu oy kassaga qancha pul tushdi va qaysi kuryerlarda qarz ko'p?", created_at: AI_TODAY(14, 12) },
          {
            id: '905', role: 'assistant', text: AI_ANSWER, created_at: AI_TODAY(14, 12), stop: 'end_turn',
            sources: [
              { tool: 'get_cashbox_history', period: { from: '2026-10-01', to: '2026-10-23' }, records: 1284, truncated: false, ok: true },
              { tool: 'get_courier_debts', period: null, records: 37, truncated: true, ok: true },
            ],
          },
        ],
      },
    };
  }
  return null;
};

/**
 * Tashqi yetkazuvchilar (`/integrations/connections?scope=carrier`, maket `*-carrier-console`): maketdagi uch akkaunt —
 * faol (HQ kuryeri, 2 IP qoida), bog'langan kuryer bloklangan, to'xtatilgan (Farg'ona filiali kuryeri).
 * «Rollback ruxsati» (ichki kalit, sukut o'chiq): faqat Samarqand Ekspress'da yoqiq — ikkala holat ham ko'rinsin.
 * `GET admin/carriers`, `GET users/:id` va kuryer kassasi (faqat shu uch kuryer id), `GET branches/hq` — faqat
 * `/integrations*` route'larida (boshqa ekranlarda HQ avvalgidek umumiy bo'sh javob: masalan ombor yaratish oynasi).
 */
const CARRIER_ACCOUNTS = [
  { id: '3', name: 'FastPost Logistics', courier_user_id: '1055', ip_allowlist: ['203.0.113.10', '198.51.100.0/24'], is_active: true, rollback_enabled: false, createdAt: '2026-11-09T05:15:00.000Z', updatedAt: '2026-11-10T04:40:00.000Z' },
  { id: '2', name: 'Samarqand Ekspress', courier_user_id: '1066', ip_allowlist: null, is_active: true, rollback_enabled: true, createdAt: '2026-11-06T10:40:00.000Z', updatedAt: '2026-11-06T10:40:00.000Z' },
  { id: '1', name: 'Vodiy Kargo', courier_user_id: '1077', ip_allowlist: ['203.0.113.0/24'], is_active: false, rollback_enabled: false, createdAt: '2026-11-03T06:20:00.000Z', updatedAt: '2026-11-03T06:20:00.000Z' },
];
const CARRIER_COURIERS = {
  1055: { name: 'FastPost kuryeri', phone_number: '+998909774040', status: 'active', branch: { id: '1', name: 'Toshkent HQ' }, tariff_home: 30000, tariff_center: 25000 },
  1066: { name: 'Samarqand Ekspress kuryeri', phone_number: '+998972140866', status: 'blocked', branch: { id: '1', name: 'Toshkent HQ' }, tariff_home: 30000, tariff_center: 25000 },
  1077: { name: 'Vodiy Kargo kuryeri', phone_number: '+998913306214', status: 'active', branch: { id: '5', name: "Farg'ona filiali" }, tariff_home: 25000, tariff_center: 20000 },
};
const CARRIER_SHOT = routes.some((route) => route.startsWith('/integrations'));
/**
 * «Yangi tashqi yetkazuvchi» kuryer tanlovi (ega qarori 2026-11-15 — faqat HQ kuryerlari): `GET branches/1/users` —
 * HQ'dagi bog'langan ikki kuryer, bo'sh «Shahar Kargo kuryeri», nofaol kuryer va menejer (filtrlanadi). Farg'ona
 * filiali kuryeri (1077) bu ro'yxatda yo'q.
 */
const HQ_BRANCH_USERS = [
  ...['1055', '1066'].map((id) => ({ id: `bu${id}`, branch_id: '1', user_id: id, role: 'COURIER', user: { id, role: 'courier', ...CARRIER_COURIERS[id] } })),
  { id: 'bu1088', branch_id: '1', user_id: '1088', role: 'COURIER', user: { id: '1088', role: 'courier', name: 'Shahar Kargo kuryeri', phone_number: '+998935551820', status: 'active' } },
  { id: 'bu1099', branch_id: '1', user_id: '1099', role: 'COURIER', user: { id: '1099', role: 'courier', name: 'Bobur Nazarov', phone_number: '+998901112233', status: 'inactive' } },
  { id: 'bu1100', branch_id: '1', user_id: '1100', role: 'MANAGER', user: { id: '1100', role: 'manager', name: 'HQ menejeri', phone_number: '+998901110000', status: 'active' } },
];
/**
 * Carrier sahifasi (2026-12-03, maketlar `*-carrier1-*`): standart status lug'ati, faollik (FastPost — «natija
 * kelmayapti»: 163 skan, 0 natija) va so'rovlar jurnali.
 */
const CARRIER_DEFAULTS = { 12: 'sold', 7: 'cancelled', 1: 'ack', completed: 'sold', delivered: 'sold', sold: 'sold', cancelled: 'cancelled', canceled: 'cancelled', returned: 'rollback', pending: 'ack', waiting: 'ack' };
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const kindRow = (count, errors = 0, last = null) => ({ count_24h: count, count_7d: count * 6, errors_24h: errors, errors_7d: errors * 3, last_request_at: last });
const CARRIER_ACTIVITY = {
  3: { kinds: { token: kindRow(3, 1, ago(330)), qr: kindRow(160, 0, ago(8)), scan: kindRow(3, 0, ago(40)), status: kindRow(0), returns: kindRow(0) }, alert: true },
  2: { kinds: { token: kindRow(2, 0, ago(200)), qr: kindRow(41, 0, ago(25)), scan: kindRow(0), status: kindRow(38, 1, ago(30)), returns: kindRow(2, 0, ago(300)) }, alert: false },
  1: { kinds: {}, alert: false },
};
const CARRIER_REQUESTS = [
  ['1041', 'qr', 'POST', '/qrorder/find', 200, null, '#58410 qabul qilindi', 8],
  ['1040', 'qr', 'POST', '/qrorder/find', 400, 'ORDER_NOT_IN_DELIVERY', "Buyurtma yetkazilmoqda holatida emas", 26],
  ['1039', 'status', 'POST', '/orderstatus/update', 400, 'UNKNOWN_STATUS', "status qiymati noma'lum: delivered_ok", 92],
  ['1038', 'token', 'POST', '/auth/token', 200, null, 'Token berildi (1 soat)', 330],
  ['1037', 'token', 'POST', '/auth/token', 401, 'INVALID_CREDENTIALS', "Parol noto'g'ri", 331],
].map(([id, kind, method, path, status_code, error_code, message, minutes]) => ({ id, kind, method, path, status_code, error_code, message, duration_ms: 120 + Number(id) % 90, createdAt: ago(minutes) }));
/**
 * «Posilkalar» (2026-12-06, BE #843): FastPost kuryeri qo'lida 163 ta faol (41,2 mln) + 4 ta bekor (qaytarilmagan);
 * jadvalda 5 ta namuna. Boshqa akkauntlarda bo'sh.
 */
const CARRIER_PARCELS_SUMMARY = { 3: { active: 163, cancelled_held: 4, total: 167, active_amount: 41200000 }, 2: { active: 0, cancelled_held: 0, total: 0, active_amount: 0 } };
const CARRIER_PARCELS = [
  ['58420', 'on the road', 250000, 250000, 'Karimov Jasur', '+998901234567', 'Toshkent sh.', 'Chilonzor', 'Moda House', 40],
  ['58417', 'waiting', 180000, 130000, 'Yusupova Dilnoza', '+998935554433', 'Toshkent sh.', 'Yunusobod', 'Texno Plus', 95],
  ['58409', 'waiting_customer', 320000, 320000, 'Rasulov Akmal', '+998904122210', 'Toshkent vil.', 'Qibray', 'Baraka Shop', 300],
  ['58398', 'waiting', 145000, 145000, 'Ergashev Bobur', '+998975551820', 'Toshkent sh.', 'Mirobod', 'Moda House', 520],
  ['58371', 'cancelled', 96000, 96000, 'Tursunova Malika', '+998931014408', 'Toshkent sh.', 'Sergeli', 'Nur Elektronika', 1500],
].map(([id, status, total, cod, name, phone, region, district, market, minutes]) => ({
  id, order_number: `EL-1${id}`, status, total_price: total, cod_amount: cod, where_deliver: 'address',
  customer: { name, phone_number: phone }, region: { id: '1', name: region }, district: { id: `d${id}`, name: district },
  market: { id: `m${id}`, name: market }, last_handover_at: ago(minutes), created_at: ago(minutes + 600),
}));
const carrierMock = (path, query) => {
  if (path === 'admin/carriers') return { statusCode: 200, message: 'carrier accounts', data: CARRIER_ACCOUNTS };
  const detail = /^admin\/carriers\/(\d+)$/.exec(path);
  if (detail) {
    const row = CARRIER_ACCOUNTS.find((item) => item.id === detail[1]);
    return row ? { statusCode: 200, data: { ...row, status_map: null, status_map_defaults: CARRIER_DEFAULTS, parcels: CARRIER_PARCELS_SUMMARY[detail[1]] ?? null } } : null;
  }
  const parcels = /^admin\/carriers\/(\d+)\/parcels$/.exec(path);
  if (parcels) {
    const wanted = (query?.get('status') ?? '').split(',').filter(Boolean).map((v) => v.replace(/_/g, ' ').replace('waiting customer', 'waiting_customer'));
    const all = parcels[1] === '3' ? CARRIER_PARCELS : [];
    const items = wanted.length ? all.filter((row) => wanted.includes(row.status)) : all;
    const total = parcels[1] === '3' && !wanted.length ? 167 : items.length;
    return { statusCode: 200, message: 'carrier parcels', data: { items, total, page: 1, limit: Number(query?.get('limit')) || 20, summary: CARRIER_PARCELS_SUMMARY[parcels[1]] ?? null } };
  }
  const activity = /^admin\/carriers\/(\d+)\/activity$/.exec(path);
  if (activity) {
    const data = CARRIER_ACTIVITY[activity[1]] ?? { kinds: {}, alert: false };
    const kinds = Object.fromEntries(['token', 'qr', 'status', 'returns', 'orders', 'cashbox', 'scan', 'payment', 'debt', 'ping', 'other'].map((k) => [k, data.kinds[k] ?? kindRow(0)]));
    const total = Object.values(kinds).reduce((acc, k) => ({ ...acc, count_24h: acc.count_24h + k.count_24h, errors_24h: acc.errors_24h + k.errors_24h, errors_7d: acc.errors_7d + k.errors_7d }), kindRow(0));
    return { statusCode: 200, data: { carrier_id: activity[1], kinds, total, no_result_alert: data.alert, no_result_alert_sent_on: data.alert ? '2026-12-03' : null } };
  }
  if (/^admin\/carriers\/\d+\/requests$/.test(path)) {
    return { statusCode: 200, data: { items: CARRIER_REQUESTS, meta: { page: 1, limit: 50, total: CARRIER_REQUESTS.length, totalPages: 1 } } };
  }
  if (path === 'branches/hq' && CARRIER_SHOT) return { statusCode: 200, data: { id: '1', name: 'Toshkent HQ', type: 'HQ', status: 'active' } };
  if (path === 'branches/1/users' && CARRIER_SHOT) return { statusCode: 200, message: 'Branch users', data: HQ_BRANCH_USERS };
  const user = /^users\/(\d+)$/.exec(path);
  if (user && CARRIER_COURIERS[user[1]]) return { statusCode: 200, data: { id: user[1], role: 'courier', ...CARRIER_COURIERS[user[1]] } };
  const cash = /^finance\/cashbox\/user\/(\d+)$/.exec(path);
  if (cash && CARRIER_COURIERS[cash[1]]) {
    // `GET finance/cashbox/user/:id?cashbox_type=couriers` (superadmin): kassa + C3 maydonlari (`olinishi_kerak`).
    const balance = cash[1] === '1055' ? 2340000 : 0;
    const hq = CARRIER_COURIERS[cash[1]].branch.id === '1';
    return { statusCode: 200, data: { cashbox: { id: `c${cash[1]}`, cashbox_type: 'couriers', balance }, history: [], is_hq_courier: hq, can_receive: hq, olinishi_kerak: hq ? balance : 0, receive_check_failed: false } };
  }
  return null;
};

/**
 * Pochta → HQ kuryeri (ega qarori 2026-11-15): `/mails/<id>` — jo'natilmagan HQ pochtasi (Samarqand, 4 ta «Qabul
 * qilingan» buyurtma), «Pochtani jo'natish» bosilganda — ikki filial (biri menejersiz) va uch HQ kuryeri (tashqi
 * yetkazuvchili, oddiy, to'xtatilgan akkauntli «Barcha viloyatlar»). Oynani ochish: `--click` bilan, masalan
 *   npm run app:shot -- /mails/74 --tag courier --click 'role=button[name="Barchasini tanlash"]' \
 *     --click 'role=button[name=/Pochtani jo.natish/] >> nth=0' --click 'role=radio[name=/HQ kuryeriga/]'
 */
const MAIL_SHOT = routes.some((route) => /^\/mails\/\d+/.test(route));
const MAIL_ORDERS = [
  ['10252', 'Shohruh Aliyev', '+998915402217', 'Baraka Shop', 'Samarqand shahri', 'address', 245000],
  ['10250', 'Feruza Rasulova', '+998932076145', 'Nur Elektronika', 'Urgut tumani', 'center', 410000],
  ['10247', 'Jamshid Karimov', '+998977130452', 'Baraka Shop', "Kattaqo'rg'on tumani", 'address', 316000],
  ['10241', 'Malika Toshpulatova', '+998906622184', 'Mehr Kosmetika', 'Samarqand shahri', 'address', 190000],
];
const mailMock = (path) => {
  if (!MAIL_SHOT) return null;
  const post = /^post\/orders\/(\d+)$/.exec(path);
  if (post) {
    const region = { id: '6', name: 'Samarqand viloyati' };
    const orders = MAIL_ORDERS.map(([id, customer, phone, market, district, where, price], index) => ({
      id, createdAt: '2026-11-15T02:58:00.000Z', updatedAt: '2026-11-15T02:58:00.000Z', market_id: String(31 + index),
      customer_id: `c${id}`, product_quantity: 1, where_deliver: where, total_price: price, to_be_paid: price, paid_amount: 0,
      status: 'received', comment: null, operator: null, post_id: post[1], qr_code_token: `tok-${id}`,
      customer: { id: `c${id}`, name: customer, phone_number: phone }, market: { id: String(31 + index), name: market },
      district: { id: `d${id}`, name: district, region_id: '6', region }, region, items: [],
    }));
    return {
      statusCode: 200,
      data: {
        allOrdersByPostId: orders,
        post: {
          id: post[1], status: 'new', courier_id: null, courier: null, qr_code_token: `post-${post[1]}`,
          order_quantity: orders.length, post_total_price: orders.reduce((sum, o) => sum + o.total_price, 0),
          createdAt: '2026-11-15T03:30:00.000Z', branch_id: '1', region_id: '6', region,
        },
      },
    };
  }
  if (path === 'branches/dispatch-destinations') {
    return {
      statusCode: 200,
      data: {
        items: [
          { id: '21', name: 'Samarqand filiali', type: 'REGIONAL', status: 'active', has_manager: true, phone_number: '+998662331020', region: { id: '6', name: 'Samarqand viloyati' }, region_id: '6' },
          { id: '23', name: 'Urgut filiali', type: 'HYBRID', status: 'active', has_manager: false, phone_number: '+998662450713', region: { id: '6', name: 'Samarqand viloyati' }, region_id: '6' },
        ],
        total: 2,
      },
    };
  }
  const destinations = /^branches\/posts\/(\d+)\/courier-destinations$/.exec(path);
  if (destinations) {
    return {
      statusCode: 200,
      message: 'HQ couriers for post region',
      data: {
        post_id: destinations[1], region_id: '6', is_hq_region: false, carrier_lookup_failed: false,
        couriers: [
          { courier_user_id: '1055', name: 'FastPost kuryeri', phone: '+998909774040', region_match: 'listed', carrier_name: 'FastPost Logistics', carrier_active: true },
          { courier_user_id: '1062', name: 'Jasur Tursunov', phone: '+998904121855', region_match: 'listed', carrier_name: null, carrier_active: null },
          { courier_user_id: '1077', name: 'Vodiy Kargo kuryeri', phone: '+998913306214', region_match: 'all_regions', carrier_name: 'Vodiy Kargo', carrier_active: false },
        ],
      },
    };
  }
  return null;
};

/**
 * Pochta → Qaytarish (u5HTJtqK): `/mails/return` — maketdagi hajm (`superadmin-ops-logistics-approve-dialog`): 3 kuryer
 * (5 + 4 + 2) va kuryersiz 1 ta, holatlar aralash, HQ doirasi. Tasdiq oynasini ochish — `--click` bilan, masalan
 *   npm run app:shot -- /mails/return --device desktop --click 'role=checkbox[name="Barcha so\'rovlarni tanlash"]' \
 *     --click 'role=region[name="Tanlangan so\'rovlar"] >> role=button[name="Tasdiqlash"]'
 * (telefonda «Barcha so'rovlarni tanlash» yo'q — guruh belgilari: `role=checkbox[name="Jasur Tursunov: barchasini tanlash"]`).
 */
const RETURN_SHOT = routes.some((route) => /^\/mails\/return(?:$|[?#])/.test(route));
const RETURN_GROUPS = [
  ['56', 'Jasur Tursunov', '+998901112233', [['10244', 'Aziz Karimov', 'on the road'], ['10241', "Malika Yo'ldosheva", 'waiting'], ['10223', 'Bobur Rahimov', 'on the road'], ['10236', 'Dilnoza Sobirova', 'waiting'], ['10229', 'Sardor Aliyev', 'waiting']]],
  ['57', 'Sherzod Komilov', '+998901112244', [['10250', 'Nodir Ergashev', 'on the road'], ['10247', 'Kamola Yusupova', 'waiting'], ['10218', 'Otabek Nurmatov', 'on the road'], ['10211', 'Shahlo Qodirova', 'waiting']]],
  ['58', 'Bekzod Usmonov', '+998901112255', [['10203', 'Javohir Toshmatov', 'waiting'], ['10206', 'Zarina Mirzayeva', 'on the road']]],
  [null, null, null, [['10198', 'Gulnora Tosheva', 'on the road']]],
];
const returnRequestsMock = (path) => {
  if (!RETURN_SHOT || path !== 'post/return-requests/list') return null;
  const groups = RETURN_GROUPS.map(([courierId, name, phone, orders]) => ({
    courier_id: courierId,
    courier: courierId ? { id: courierId, name, phone_number: phone } : null,
    orders: orders.map(([id, customer, status], index) => ({
      id, status, total_price: 150000 + index * 35000, post_id: '78', qr_code_token: `qr-${id}`,
      ...(courierId ? { holder_courier_id: courierId } : {}), return_requested: true,
      createdAt: '2026-11-17T08:00:00.000Z', updatedAt: '2026-11-17T09:00:00.000Z',
      customer: { id: `c${id}`, name: customer, phone_number: '+998901234567' },
      district: { id: 'd1', name: 'Chilonzor tumani', region: { id: '1', name: 'Toshkent shahri' } },
    })),
  }));
  return { statusCode: 200, message: "Qaytarish so'rovlari", data: { total: 12, scope: { type: 'HQ', branch_id: '1' }, groups } };
};

/**
 * «Xizmat viloyatlari» (ega qarori 2026-11-15): `/all-users/1062` — HQ kuryeri Jasur Tursunov, viloyatlari Samarqand
 * (o'z tarifi bilan) va Qashqadaryo; viloyatlar katalogi `GET region` (faqat shu route'da — boshqa ekranlar bo'sh).
 */
const USER_SHOT = routes.some((route) => /^\/all-users\/\d+/.test(route));
const REGION_CATALOG = [
  ['1', 'Toshkent shahri'], ['2', 'Toshkent viloyati'], ['3', 'Andijon'], ['4', "Farg'ona"], ['5', 'Qashqadaryo'],
  ['6', 'Samarqand'], ['7', 'Surxondaryo'], ['8', 'Navoiy'], ['9', 'Buxoro'], ['10', 'Xorazm'], ['11', 'Namangan'],
  ['12', 'Sirdaryo'], ['13', 'Jizzax'], ['14', "Qoraqalpog'iston"],
].map(([id, name]) => ({ id, name, districts: [] }));
const userMock = (path) => {
  if (!USER_SHOT) return null;
  if (path === 'users/1062') {
    return {
      statusCode: 200,
      data: {
        id: '1062', name: 'Jasur Tursunov', phone_number: '+998904121855', username: 'jasur_hq', role: 'courier',
        status: 'active', salary: 0, payment_day: null, tariff_home: 30000, tariff_center: 25000, can_add_extra_cost: false,
        branch: { id: '1', name: 'Toshkent HQ' }, createdAt: '2026-09-29T09:00:00.000Z', updatedAt: '2026-11-10T09:00:00.000Z',
      },
    };
  }
  if (path === 'couriers/1062/regions') {
    return {
      statusCode: 200,
      message: 'Courier regions',
      data: {
        courier_id: '1062', home_region_id: '1', is_super_courier: true, serves_all_regions: false,
        flat_tariff_home: 30000, flat_tariff_center: 25000,
        regions: [
          { region_id: '5', tariff_home: null, tariff_center: null },
          { region_id: '6', tariff_home: 35000, tariff_center: 28000 },
        ],
      },
    };
  }
  if (path === 'region') return { statusCode: 200, data: REGION_CATALOG };
  // KQINMdeQ: menejer ko'rinishi (`--role manager`) — `/all-users/1101` admin yaratgan kuryer, menejer filialida
  // (`can_manage: true` — «Tahrirlash» va parol SMS), `/all-users/1102` — shu filialdagi boshqa menejer (`false`).
  if (path === 'users/1101' || path === 'users/1102') {
    const manager = path === 'users/1102';
    return {
      statusCode: 200,
      data: {
        id: manager ? '1102' : '1101', name: manager ? 'Aziz Karimov' : 'Sherzod Alimov',
        phone_number: manager ? '+998901112233' : '+998901234567', username: manager ? 'aziz_k' : 'sherzod_k',
        role: manager ? 'manager' : 'courier', status: 'active', salary: 4200000, payment_day: '25',
        tariff_home: manager ? null : 35000, tariff_center: manager ? null : 25000, default_tariff: 'home',
        created_by: '9', can_manage: !manager, branch_id: '1', branch: { id: '1', name: 'Namuna filiali' },
        createdAt: '2026-09-29T09:00:00.000Z', updatedAt: '2026-11-10T09:00:00.000Z',
      },
    };
  }
  // Bot kassir yordamchisi (ega 2026-12-07): `/all-users/1201` — admin, «Telegram kassir yordamchisi» yoqiq, shaxsiy
  // Telegram ulanmagan (kalit ostida eslatma); `/all-users/1202` — superadmin, kalit o'chiq, Telegram ulangan.
  if (path === 'users/1201' || path === 'users/1202') {
    const admin = path === 'users/1201';
    return {
      statusCode: 200,
      data: {
        id: admin ? '1201' : '1202', name: admin ? 'Dilnoza Rahimova' : 'Bobur Sobirov',
        phone_number: admin ? '+998901234455' : '+998935551122', username: admin ? 'dilnoza_admin' : 'bobur_sa',
        role: admin ? 'admin' : 'superadmin', status: 'active', salary: admin ? 6500000 : 0, payment_day: admin ? '5' : null,
        tariff_home: null, tariff_center: null, default_tariff: 'home', can_manage: true,
        bot_cashier_enabled: admin, telegram_linked: !admin,
        createdAt: '2026-09-29T09:00:00.000Z', updatedAt: '2026-12-07T09:00:00.000Z',
      },
    };
  }
  return null;
};

/**
 * F2qp6FtE — market «Operatorlar → To'lovlar» (`/market-operators?view=payments`) va operator «Daromadim» to'ldirilgan
 * ko'rinishda: 3 operator (biri nofaol, biri ortiqcha to'langan), to'lovlar tarixi (faol, bekor qilingan, eski Elchi
 * yozuvi). Elchi kassasiga ta'sir yo'q — faqat hisob yozuvlari.
 */
const OPERATORS = [
  { id: '41', name: 'Madina Xoliqova', status: 'active', commission_type: 'percent', commission_value: 5, earned: 1286500, paid: 1100000, last: '2026-11-15' },
  { id: '42', name: 'Sevara Usmonova', status: 'active', commission_type: 'fixed', commission_value: 3000, earned: 420000, paid: 450000, last: '2026-11-10' },
  { id: '43', name: 'Kamola Rasulova', status: 'inactive', commission_type: 'percent', commission_value: 3.5, earned: 96000, paid: 0, last: null },
];
const OPERATOR_PAYMENTS = [
  { id: '305', operator_id: '41', amount: 300000, paid_at: '2026-11-15', note: 'Noyabr, 1-qism', source: 'market', status: 'active' },
  { id: '304', operator_id: '42', amount: 150000, paid_at: '2026-11-10', note: 'Avans', source: 'market', status: 'active' },
  { id: '303', operator_id: '41', amount: 200000, paid_at: '2026-11-08', note: 'Xato summa', source: 'market', status: 'cancelled', cancel_reason: 'Summa xato kiritildi' },
  { id: '302', operator_id: '42', amount: 300000, paid_at: '2026-11-01', note: 'Oktabr komissiyasi', source: 'market', status: 'active' },
  { id: '301', operator_id: '41', amount: 800000, paid_at: '2026-10-01', note: 'Sentabr', source: 'elchi', status: 'active', affects_cashbox: true },
];
const operatorPaymentView = (row) => ({
  id: row.id,
  operator_id: row.operator_id,
  operator_name: OPERATORS.find((op) => op.id === row.operator_id)?.name ?? null,
  market_id: row.source === 'market' ? '1' : null,
  amount: row.amount,
  paid_at: row.paid_at,
  note: row.note,
  source: row.source,
  affects_cashbox: row.affects_cashbox === true,
  recorded_by_role: row.source === 'market' ? 'market' : null,
  created_at: `${row.paid_at}T09:30:00.000Z`,
  status: row.status,
  cancelled_at: row.status === 'cancelled' ? `${row.paid_at}T12:00:00.000Z` : null,
  cancelled_by_role: row.status === 'cancelled' ? 'market' : null,
  cancel_reason: row.cancel_reason ?? null,
  can_cancel: row.source === 'market' && row.status === 'active',
});
const operatorPaymentsMock = (path, query) => {
  if (role === 'market' && path === 'market-operators') {
    const items = OPERATORS.map((op) => ({
      id: op.id, name: op.name, phone_number: `+99890${op.id}11223`, role: 'market_operator', status: op.status,
      market_id: '1', commission_type: op.commission_type, commission_value: op.commission_value,
      can_view_warehouse_stock: op.id === '41', createdAt: '2026-09-02T09:05:00.000Z',
    }));
    return { statusCode: 200, data: { items, meta: { page: 1, limit: 20, total: items.length, totalPages: 1 } } };
  }
  if (role === 'market' && path === 'finance/operator-payments/balances') {
    const items = OPERATORS.map((op) => ({
      operator_id: op.id, operator_name: op.name, status: op.status, earned: op.earned, paid: op.paid,
      balance: op.earned - op.paid, payments_count: op.paid > 0 ? 2 : 0, last_paid_at: op.last,
    }));
    const sum = (key) => items.reduce((total, item) => total + item[key], 0);
    return { statusCode: 200, data: { items, totals: { earned: sum('earned'), paid: sum('paid'), balance: sum('balance') } } };
  }
  if (role === 'market' && path === 'finance/operator-payments') {
    const operator = query?.get('operator_id');
    const rows = OPERATOR_PAYMENTS.filter((row) => !operator || row.operator_id === operator).map(operatorPaymentView);
    return { statusCode: 200, data: { items: rows, pagination: { total: rows.length, page: 1, limit: 20, totalPages: 1 } } };
  }
  if (role === 'market_operator' && path === 'finance/operators/me/balance') {
    return { statusCode: 200, data: { operator_id: '1', earned: 1286500, paid: 1100000, balance: 186500 } };
  }
  if (role === 'market_operator' && path === 'finance/operators/me/payments') {
    const rows = OPERATOR_PAYMENTS.filter((row) => row.operator_id === '41').map((row) => {
      const view = operatorPaymentView(row);
      return { ...view, createdAt: view.created_at };
    });
    return { statusCode: 200, data: { rows, total: rows.length, limit: 10, offset: 0 } };
  }
  if (role === 'market_operator' && path === 'finance/operators/me/earnings') {
    return { statusCode: 200, data: { rows: [], total: 82, limit: 1, offset: 0 } };
  }
  return null;
};

/**
 * B1te60bD — superadmin/admin market operatori hisobini KO'RADI (faqat o'qish): `/all-users/41` — Madina Xoliqova
 * (Baraka Shop; to'lovlar: market, bekor qilingan, eski Elchi kassasidan va kassasiz Elchi yozuvi; 82 ta daromad —
 * sahifalash), `/all-users/42` — Sevara Usmonova (ortiqcha to'langan, qat'iy stavka). `GET users/:id` va
 * `finance/operators/:id/{balance,payments,earnings}` (backend shakli: entity qatorlari, `createdAt`, `{ rows, total }`).
 */
const ACCOUNT_EXTRA_PAYMENTS = [
  { id: '290', operator_id: '41', amount: 150000, paid_at: '2026-08-20', note: 'Avgust avansi', source: 'elchi', status: 'active', affects_cashbox: false },
];
const ACCOUNT_EARNINGS = {
  41: [
    ['10241', 360000, '2026-11-17T08:52:00.000Z'], ['10238', 500000, '2026-11-17T06:20:00.000Z'],
    ['10233', 240000, '2026-11-16T11:47:00.000Z'], ['10230', 300000, '2026-11-16T07:15:00.000Z'],
    ['10228', 440000, '2026-11-15T14:40:00.000Z'], ['10219', 185000, '2026-11-14T10:05:00.000Z'],
    ['10214', 270000, '2026-11-13T09:30:00.000Z'], ['10209', 320000, '2026-11-12T12:10:00.000Z'],
    ['10205', 150000, '2026-11-11T08:00:00.000Z'], ['10201', 410000, '2026-11-10T13:25:00.000Z'],
  ],
  42: [['10236', 280000, '2026-11-16T09:12:00.000Z'], ['10222', 650000, '2026-11-14T15:30:00.000Z']],
};
const operatorAccountMock = (path) => {
  if (!USER_SHOT) return null;
  const user = /^users\/(41|42)$/.exec(path);
  if (user) {
    const op = OPERATORS.find((item) => item.id === user[1]);
    return {
      statusCode: 200,
      data: {
        id: op.id, name: op.name, phone_number: `+99890${op.id}11223`, username: op.id === '41' ? 'madina_op' : 'sevara_op',
        role: 'market_operator', status: op.status, salary: 0, payment_day: null, market_id: '1',
        market: { id: '1', name: 'Baraka Shop' }, commission_type: op.commission_type, commission_value: op.commission_value,
        createdAt: '2026-09-02T09:05:00.000Z', updatedAt: '2026-11-15T09:30:00.000Z',
      },
    };
  }
  const account = /^finance\/operators\/(41|42)\/(balance|payments|earnings)$/.exec(path);
  if (!account) return null;
  const [, id, kind] = account;
  const op = OPERATORS.find((item) => item.id === id);
  if (kind === 'balance') {
    return { statusCode: 200, message: 'operator balance', data: { operator_id: id, earned: op.earned, paid: op.paid, balance: op.earned - op.paid } };
  }
  if (kind === 'payments') {
    const rows = [...OPERATOR_PAYMENTS, ...ACCOUNT_EXTRA_PAYMENTS]
      .filter((row) => row.operator_id === id)
      .map((row) => {
        const { operator_name: _name, can_cancel: _cancel, created_at: createdAt, ...view } = operatorPaymentView(row);
        return { ...view, createdAt, updatedAt: createdAt, isDeleted: false };
      });
    return { statusCode: 200, message: 'operator payments', data: { rows, total: rows.length, limit: 10, offset: 0 } };
  }
  const rows = ACCOUNT_EARNINGS[id].map(([orderId, total, createdAt], index) => ({
    id: String(9100 - index), operator_id: id, order_id: orderId, market_id: '1',
    amount: op.commission_type === 'percent' ? Math.round((total * op.commission_value) / 100) : op.commission_value,
    commission_type: op.commission_type, commission_value: op.commission_value, order_total_price: total, createdAt,
    updatedAt: createdAt, isDeleted: false,
  }));
  return { statusCode: 200, message: 'operator earnings', data: { rows, total: id === '41' ? 82 : rows.length, limit: 10, offset: 0 } };
};

/**
 * 63HO6cBU (BE PR-C) — menejer «Marketga to'lov»: `GET finance/cashbox/manager/markets` (o'z filiali marketlari, ulush
 * bo'yicha kamayib; Baraka Shop — ulush 4,82 mln, «To'lash mumkin» 1,25 mln; Oila Market — «To'lash mumkin» 0, xira) va
 * `GET finance/cashbox/user/:marketId?cashbox_type=markets` (filial ulushi + `payable`, tarix yo'q). `--tag market-*` —
 * filial smenasi ochiq (`GET finance/shift/current`; aks holda «Marketga to'lov» o'rnida «Smenani ochish»). Oynani ochish:
 *   npm run app:shot -- /payments --role manager --tag market-picker --click 'role=button[name="Marketga to\'lov"]'
 *   npm run app:shot -- "/payments/cash-detail/2?type=market" --role manager --tag market-pay
 */
const MARKET_PAY_SHOT = role === 'manager' && Boolean(tagArg?.startsWith('market'));
const MANAGER_BRANCH_MARKETS = [
  { market_id: '2', name: 'Baraka Shop', status: 'active', branch_share: 4_820_000, payable: 1_250_000 },
  { market_id: '3', name: "Ipak Yo'li Savdo", status: 'active', branch_share: 900_000, payable: 900_000 },
  { market_id: '5', name: 'Grand Moda', status: 'blocked', branch_share: 512_000, payable: 512_000 },
  { market_id: '7', name: 'Oila Market', status: 'active', branch_share: 300_000, payable: 0 },
];
const managerMarketsMock = (path, query) => {
  if (role !== 'manager') return null;
  if (MARKET_PAY_SHOT && path === 'finance/shift/current') {
    return { statusCode: 200, data: { shift: { id: '91', status: 'open', opened_by: '1', opened_at: '2026-11-19T04:00:00.000Z' }, required: true } };
  }
  if (path === 'finance/cashbox/manager/markets') {
    const items = MANAGER_BRANCH_MARKETS;
    return {
      statusCode: 200,
      data: {
        branch_id: '1',
        items,
        total_share: items.reduce((sum, item) => sum + item.branch_share, 0),
        total_payable: items.reduce((sum, item) => sum + item.payable, 0),
        pagination: { total: items.length, page: 1, limit: 100, totalPages: 1 },
      },
    };
  }
  const cash = /^finance\/cashbox\/user\/(\d+)$/.exec(path);
  const market = cash && query?.get('cashbox_type') === 'markets' && MANAGER_BRANCH_MARKETS.find((m) => m.market_id === cash[1]);
  if (!market) return null;
  return {
    statusCode: 200,
    data: {
      cashbox: { id: null, user_id: market.market_id, cashbox_type: 'markets', balance: market.branch_share, balance_cash: market.branch_share, balance_card: 0 },
      branch_id: '1',
      branch_share: market.branch_share,
      payable: market.payable,
      user: { id: market.market_id, name: market.name, status: market.status },
      history: [],
      cashboxHistory: [],
    },
  };
};

/**
 * BE #738 (ega qarorlari D1–D4) — «Qaytarish» faqat server `rollback.allowed` dan. `--tag rollback`: menejer ro'yxatida
 * ruxsat bor (№10302), ruxsat yo'q — `SUPERADMIN_ONLY` (№10301), «Bekor — jo'natilgan» — `PARCEL_NOT_IN_BRANCH`
 * (№10300) va noma'lum — `rollback: null`, zaxira qoida (№10298) qatorlari; `GET orders/:id` — o'sha buyurtma.
 *   npm run app:shot -- /orders /orders/edit/10301 /orders/edit/10302 --role manager --tag rollback
 */
const ROLLBACK_SHOT = Boolean(tagArg?.startsWith('rollback'));
const rollbackShotOrder = (id, name, over = {}) => ({
  id, order_number: `EL-${id}`, qr_code_token: `tok-${id}`, createdAt: '2026-11-19T08:00:00.000Z',
  created_at: '2026-11-19T08:00:00.000Z', status: 'sold', sold_at: '1784557174975', total_price: 96000, to_be_paid: 0,
  paid_amount: 96000, where_deliver: 'address', product_quantity: 1, post_id: '35', holder_type: 'COURIER',
  holder_branch_id: '1', holder_courier_id: '93', courier_id: '93', branch_id: '1', comment: null,
  address: 'Termiz, Mustaqillik 5', market: { id: '37', name: 'Chilonzor Market' },
  customer: { id: `c-${id}`, name, phone_number: '+998998124011' },
  district: { id: '5', name: 'Termiz tumani', region: { name: 'Surxondaryo' } }, region: { name: 'Surxondaryo' },
  items: [], ...over,
});
const ROLLBACK_SHOT_ORDERS = [
  rollbackShotOrder('10302', 'Malika Yusupova', { rollback: { allowed: true, code: null, message: null } }),
  rollbackShotOrder('10301', 'Bekzod Aliyev', {
    rollback: { allowed: false, code: 'SUPERADMIN_ONLY', message: "Buyurtma puli bosh ofisga o'tgan — faqat superadmin qaytara oladi" },
  }),
  rollbackShotOrder('10300', 'Shahnoza Ergasheva', {
    status: 'cancelled', transport_status: 'cancelled (sent)', holder_type: 'HQ',
    rollback: {
      allowed: false, code: 'PARCEL_NOT_IN_BRANCH',
      message: "Posilka filialdan jo'natilgan (bekorlar paketi, pochta, HQ yoki market) — qaytarib bo'lmaydi",
    },
  }),
  rollbackShotOrder('10298', 'Nodira Saidova', { rollback: null }),
  rollbackShotOrder('10297', 'Farrux Yo\'ldoshev', {
    status: 'waiting', sold_at: null, paid_amount: 0, to_be_paid: 96000, holder_type: 'BRANCH', holder_courier_id: null,
    courier_id: null, rollback: { allowed: false, code: 'STATUS_NOT_ROLLBACKABLE', message: 'Rollback mumkin emas (status: waiting)' },
  }),
];
const rollbackShotMock = (path) => {
  if (!ROLLBACK_SHOT) return null;
  if (path === 'orders') {
    const total = ROLLBACK_SHOT_ORDERS.length;
    return { statusCode: 200, data: ROLLBACK_SHOT_ORDERS, meta: { page: 1, limit: 10, total, totalPages: 1 }, total };
  }
  if (path === 'orders/status-counts') {
    return { statusCode: 200, data: { all: 5, waiting: 1, sold: 3, cancelled: 1, by_status: {} } };
  }
  const detail = /^orders\/(\d+)$/.exec(path);
  const order = detail && ROLLBACK_SHOT_ORDERS.find((item) => item.id === detail[1]);
  return order ? { statusCode: 200, data: order } : null;
};

/**
 * «Saytlar» (`/integrations/connections?scope=site`, `/integrations/sites/*`, maketlar `*-integrations-site*`): maketdagi
 * besh sayt (Lidershop — 3 ta yetmagan status, Alion, Inhayat — status yuborish o'chiq, Donoxon, Adosh — tekshirilmagan),
 * 24 soatlik metrika, `GET integrations/7` va «Status yuborish» tabi (`sync-events`). Faqat shu route'lar suratga
 * olinganda — boshqa ekranlar avvalgidek bo'sh javob oladi.
 */
// 2026-12-03 (2–3-bosqich): «Umumiy» tabi va hamkor / yetkazuvchi sahifalari ham saytlar ro'yxatini o'qiydi —
// barcha `/integrations*` route'larida.
const SITES_SHOT = routes.some((route) => route.startsWith('/integrations'));
const SITE_SYNC = (endpoint, method = 'POST') => ({ enabled: true, external_search: { endpoint: '/qrorder/find' }, external_update: { endpoint, method, include_order_id_in_body: method === 'POST' } });
const SHOT_SITES = [
  { id: '7', name: 'Lidershop', slug: 'lidershop', base_url: 'https://api.lidershop.uz', auth_type: 'login', auth_url: 'https://api.lidershop.uz/auth/token', username: 'elchi', market_id: '3949', market: { id: '3949', name: 'Lidershop' }, status_sync_config: SITE_SYNC('/orderstatus/update'), status_mapping: { sold: 'completed', canceled: 'cancelled', rollback: 'returned', waiting: 'pending' }, total_synced_orders: 1180, imported_orders: { total: 1208, today: 31, last_at: new Date(Date.now() - 40 * 60_000).toISOString() } },
  { id: '8', name: 'Alion', slug: 'alion', base_url: 'https://alion.uz/api', auth_type: 'api_key', market_id: '3950', status_sync_config: SITE_SYNC('/orderstatus/update'), total_synced_orders: 205, imported_orders: { total: 214, today: 12, last_at: new Date(Date.now() - 70 * 60_000).toISOString() } },
  { id: '9', name: 'Inhayat', slug: 'inhayat', base_url: 'https://inhayat.uz/api', auth_type: 'api_key', market_id: '3951', status_sync_config: { enabled: false, external_update: { endpoint: '/orders/{id}/status', method: 'PUT' } }, total_synced_orders: 0, imported_orders: { total: 64, today: 2, last_at: new Date(Date.now() - 4 * 3600_000).toISOString() } },
  { id: '10', name: 'Donoxon', slug: 'donoxon', base_url: 'https://api.donoxon.uz', auth_type: 'api_key', market_id: '3952', status_sync_config: SITE_SYNC('/orders/{id}/status', 'PUT'), total_synced_orders: 90, imported_orders: { total: 96, today: 0, last_at: '2026-12-01T13:40:00.000Z' } },
  { id: '11', name: 'Adosh', slug: 'adosh', base_url: 'https://adosh.uz/api', auth_type: 'api_key', market_id: null, is_active: true, status_sync_config: SITE_SYNC('/orderstatus/update'), total_synced_orders: 0, imported_orders: null },
].map((site) => ({ type: 'api', role: 'source', category: 'site', status: 'active', is_active: true, api_url: site.base_url, credentials: { auth_type: site.auth_type }, field_mapping: {}, last_sync_at: null, createdAt: '2026-11-24T06:00:00.000Z', updatedAt: '2026-12-01T06:00:00.000Z', ...site }));
const SHOT_SITE_METRICS = { 7: [90, 87, 3, 0], 8: [44, 41, 0, 3], 10: [5, 5, 0, 0], 20: [48, 46, 2, 0] };
/** 2-xil yetkazuvchi («Biz ularga jo'natamiz») — yetkazuvchi roli integratsiyasi (maketdagi FCargo). */
const SHOT_LDG_MAPPING = {
  CREATED: { status: 'on the road' }, NEW: { status: 'on the road' }, RECEIVED: { status: 'waiting', action: 'receive' },
  IN_TRANSIT: { status: 'waiting', action: 'receive' }, 8: { status: 'waiting', action: 'receive' },
  OUT_FOR_DELIVERY: { status: 'waiting', action: 'receive' }, DELIVERED: { status: 'sold', action: 'sell' },
  RETURNED: { status: 'cancelled (sent)', action: 'return_to_sender' }, CANCELLED: { status: 'cancelled', action: 'cancel' },
};
/**
 * 2-xil yetkazuvchi (2026-12-06, maket `*-carrier2-detail`): LDG shabloni — tayyorlik (6 band), status manzili, bog'langan
 * kuryer, KPI va 2 ta yuborilmagan posilka (`/integrations/connections/integration-20`, `?t=errors|dictionary`).
 */
const SHOT_PUSH_CARRIERS = [
  {
    id: '20', name: 'FCargo (LDG)', slug: 'fcargo', role: 'carrier', category: 'cargo', base_url: 'https://api.fcargo.uz/api/client/v1',
    auth_type: 'api_key', is_active: true, market_id: null, dispatch_template: 'ldg', has_api_key: true, has_webhook_secret: true,
    courier_user_id: '604', webhook_enabled: true, reconcile_enabled: true,
    inbound_webhook_url: 'https://api.elchipochta.uz/webhooks/fcargo', inbound_webhook_path: '/webhooks/fcargo',
    dispatch_config: { template: 'ldg', tenant_domain: 'elchi', sandbox: true, sandbox_api_url: 'https://sandbox.fcargo.uz/api/client/v1', sender: { name: 'Elchi Pochta', phone: '+998712000000', region_soato: '1726', district_soato: '1726269', address: 'Chilonzor 9-kvartal, 12' }, package_defaults: { weight_kg: 1, length_cm: 30, width_cm: 20, height_cm: 10, seats: 1 }, payer_type: 'sender', auto_dispatch: true, auto_retry: true },
    inbound_status_mapping: SHOT_LDG_MAPPING,
    readiness: ['api_key', 'tenant_domain', 'webhook_secret', 'courier_linked', 'sender', 'active'].map((key) => ({ key, ok: true })),
    linked_courier: { id: '604', name: 'FCargo (LDG) kuryeri', tariff_home: 28000, tariff_center: 22000 },
    dispatch_summary: { sent_24h: 48, open: 131, delivered_7d: 212, failed: 2, queued: 0, flow: { days: 30, since: ago(30 * 1440), assigned: 1240, sent: 1238, accepted: 1236, delivered: 1090, cancelled: 98 } },
  },
];
/**
 * CRM ulagichi (2026-12-06, maketlar `*-crm-1..4`, `*-crm-detail`): amoCRM «Mebel savdo» — voronka, maydonlar, tuman
 * tavsiyalari (aniq / taxminiy / topilmadi), 24 soat va «Buyurtma bo'lmagan bitimlar» (`/integrations/crm/42`,
 * `/integrations/crm/42/setup?step=1..4`).
 */
const SHOT_CRM = {
  id: '42', name: 'Mebel savdo · amoCRM', slug: 'mebel-savdo-amocrm', role: 'source', category: 'crm', type: 'api',
  status: 'active', is_active: true, market_id: '3949', market: { id: '3949', name: 'Mebel savdo' },
  base_url: 'https://mebelsavdo.amocrm.ru', api_url: 'https://mebelsavdo.amocrm.ru', total_synced_orders: 0, last_sync_at: null,
  crm_config: {
    provider: 'amocrm', base_url: 'https://mebelsavdo.amocrm.ru', pipeline_id: '7482913', category_id: null, create_stage_id: '61234502',
    field_map: { customer_name: 'contact.name', phone: 'contact.PHONE', address: 'lead.cf.583920', district: 'lead.cf.583921', total_price: 'lead.price', items: 'products' },
    district_value_map: {}, result_stage_map: { sold: '142', canceled: '143', rollback: '61234503', waiting: null }, add_note: true,
    has_token: true, has_webhook_url: false, has_inbound_token: true, has_bitrix_application_token: false,
    webhook_installed: true, webhook_installed_at: '2026-12-06T06:00:00.000Z', ready: true,
  },
};
const SHOT_CRM_PIPELINES = [
  { id: '7482913', name: 'Onlayn savdo', stages: [['61234501', 'Yangi', 10], ['61234502', 'Yetkazishga tayyor', 20], ['61234503', 'Yetkazishda', 30], ['142', 'Yetkazildi', 10000], ['143', 'Qaytdi', 10001]].map(([id, name, sort]) => ({ id, name, sort })) },
  { id: '7482914', name: 'Ulgurji', stages: [{ id: '61234601', name: 'Yangi', sort: 10 }] },
];
const SHOT_CRM_FIELDS = [
  ['contact.name', 'Ism', 'contact'], ['contact.PHONE', 'Telefon', 'contact'], ['lead.cf.583920', 'Yetkazish manzili', 'deal'],
  ['lead.cf.583921', 'Tuman', 'deal'], ['lead.price', 'Byudjet', 'deal'], ['products', 'Mahsulotlar katalogi', 'products'],
].map(([ref, name, entity]) => ({ ref, name, entity, type: ref === 'lead.cf.583921' ? 'select' : 'text', ...(ref === 'lead.cf.583921' ? { enums: [{ id: '1001', value: 'Chilonzor' }, { id: '1002', value: 'Qibrai' }] } : {}) }));
const SHOT_CRM_EVENTS = [
  ['91', '20431', 'Karimov J.', 'phone_missing', "Telefon bo'sh", null, 30],
  ['90', '20418', 'Yusupova D.', 'district_unresolved', "Tuman Elchi'da moslanmagan", "Tuman «Qibray» Elchi'da moslanmagan", 75],
  ['89', '20402', 'Aliyev S.', 'price_invalid', "Summa noto'g'ri yoki 0", null, 160],
].map(([id, dealId, name, reason, text, detail, minutes]) => ({
  id, deal_id: dealId, deal_name: name, deal_url: `https://mebelsavdo.amocrm.ru/leads/detail/${dealId}`, status: 'skipped', reason,
  reason_text: text, detail, meta: reason === 'district_unresolved' ? { district_value: 'Qibray', field_ref: 'lead.cf.583921' } : null,
  order_id: null, stage_id: '61234502', attempts: 1, retryable: false, created_at: ago(minutes), updated_at: ago(minutes),
}));
const ldgCrmMock = (path, query) => {
  if (!SITES_SHOT) return null;
  if (path === 'integrations/20') return { statusCode: 200, data: SHOT_PUSH_CARRIERS[0] };
  // Sinov posilkasi (2026-12-06): LDG sinov serveri qabul qildi — `--click 'role=button[name="Ulanishni tekshirish"]'`.
  if (path === 'integrations/20/dispatch/test' || path === 'integrations/dispatch/test') {
    return {
      statusCode: 200, message: 'sinov posilkasi qabul qilindi',
      data: {
        ok: true, http_status: 201, tracking_number: 'FC-778812', external_ref: '9912', provider_status: 'CREATED',
        response_excerpt: '{"success":true,"data":{"order_id":9912,"tracking_number":"FC-778812","status":"CREATED"}}', error: null,
        template: 'ldg', sandbox: true,
        request: { method: 'POST', url: 'https://sandbox.fcargo.uz/api/client/v1/orders', body: { external_id: 'elchi-test-m4x1', receiver: { name: 'Elchi sinov posilkasi', phone: '+998712000000' }, cod_amount: 0 } },
      },
    };
  }
  // /dispatch kuryer tanlovi — 2-xil yetkazuvchiga bog'langan kuryer (hamma rol).
  if (path === 'integrations/dispatch-carriers') {
    return { statusCode: 200, message: 'dispatch carrier links', data: { items: [{ courier_user_id: '604', integration_id: '20', name: 'FCargo (LDG)', template: 'ldg', auto_dispatch: true }] } };
  }
  if (path === 'integrations/20/shipments') {
    const failed = query?.get('filter') === 'failed';
    const items = failed
      ? [['58501', "LDG: receiver.phone noto'g'ri"], ['58488', 'LDG javob bermadi (15 s)']].map(([order, error], index) => ({
          id: String(index + 1), order_id: order, integration_id: '20', provider_slug: 'fcargo', external_ref: null, tracking_number: null,
          provider_status: null, internal_status: 'on the road', status_changed_at: ago(20 + index * 40), send_attempts: 3, last_error: error,
          order: { id: order, order_number: order },
        }))
      : [];
    return { statusCode: 200, data: { items, pagination: { total: items.length, page: 1, limit: 20 } } };
  }
  if (path === 'integrations/42') return { statusCode: 200, data: SHOT_CRM };
  if (path === 'integrations/42/crm/pipelines') return { statusCode: 200, data: { provider: 'amocrm', pipelines: SHOT_CRM_PIPELINES } };
  if (path === 'integrations/42/crm/fields') return { statusCode: 200, data: { provider: 'amocrm', fields: SHOT_CRM_FIELDS, suggested_field_map: SHOT_CRM.crm_config.field_map, field_map: SHOT_CRM.crm_config.field_map } };
  if (path === 'integrations/42/crm/district-suggestions') {
    const items = [
      { value: 'Chilonzor', enum_id: '1001', district_id: '12', district_name: 'Chilonzor tumani', region_name: 'Toshkent shahri', match: 'exact' },
      { value: 'Qibrai', enum_id: '1002', district_id: '45', district_name: 'Qibray tumani', region_name: 'Toshkent viloyati', match: 'fuzzy' },
    ];
    return { statusCode: 200, data: { field_ref: 'lead.cf.583921', field_name: 'Tuman', is_list: true, items, unresolved_values: [{ value: 'Qibray', enum_id: null, district_id: null, district_name: null, region_name: null, match: null }], total: 2, matched: 2 } };
  }
  if (path === 'integrations/42/crm/summary') return { statusCode: 200, data: { period_hours: 24, deals_received: 27, orders_created: 24, skipped: 3, pending: 0, results_sent: 19, results_failed: 0, provider: 'amocrm', ready: true, webhook_installed: true } };
  if (path === 'integrations/42/crm/deal-events') {
    const status = query?.get('status') ?? 'skipped';
    const items = status === 'skipped' || status === 'all' ? SHOT_CRM_EVENTS : [];
    return { statusCode: 200, data: { items, meta: { page: 1, limit: 20, total: items.length, totalPages: 1 } } };
  }
  if (path === 'markets') return { statusCode: 200, data: [{ id: '3949', name: 'Mebel savdo' }, { id: '3950', name: 'Lidershop' }] };
  return null;
};
const SHOT_SYNC_EVENTS = [
  ['12', '58213', 'LS-99701', 'sold', 'completed', 'permanently_failed', 'HTTP 401: kalit eskirgan', 'Rasulov Akmal', '+998904122210'],
  ['13', '58190', 'LS-99690', 'canceled', 'cancelled', 'permanently_failed', 'HTTP 404: Order not found', 'Tursunova Malika', '+998931014408'],
  ['14', '58102', 'LS-99611', 'waiting', 'pending', 'permanently_failed', 'Javob bermadi (15 s)', 'Ergashev Bobur', '+998975551820'],
  ['15', '58420', 'LS-99812', 'sold', 'completed', 'completed', null, 'Karimov Jasur', '+998901234567'],
  ['16', '58390', 'LS-99790', 'waiting', 'pending', 'pending', null, 'Yusupova Dilnoza', '+998935554433'],
].map(([id, order, ext, action, value, status, error, name, phone], index) => ({
  id, order_id: order, external_order_id: ext, action, new_status: null, external_status: value, status,
  attempts: status === 'pending' ? 1 : status === 'completed' ? 1 : 4, max_attempts: 4, last_error: error,
  synced_at: status === 'completed' ? new Date(Date.now() - 50 * 60_000).toISOString() : null,
  next_retry_at: status === 'pending' ? new Date(Date.now() + 4 * 60_000).toISOString() : null,
  created_at: new Date(Date.now() - (index + 1) * 35 * 60_000).toISOString(),
  order: { id: order, order_number: order, status: 'sold', total_price: 250000, customer_name: name, customer_phone: phone, region_name: null, district_name: null },
}));
/** «Yuborilmagan eski» (2026-12-06, BE #843): Lidershop — 37 ta, ikkitasi «bekor» (sozlamada o'chiq bo'lsa ham ko'rinsin). */
const SHOT_NEVER_SENT = [
  ['58011', 'LS-98840', 'sold', 'completed', 'paid', true, null, 'Nazarova Gulnora', '+998907771122'],
  ['57990', 'LS-98822', 'canceled', 'cancelled', 'cancelled', true, null, 'Qodirov Sardor', '+998935550011'],
  ['57964', 'LS-98801', 'sold', 'completed', 'sold', true, null, 'Ismoilova Zarina', '+998974441100'],
].map(([order, ext, action, value, status, would, skip, name, phone], index) => ({
  id: null, order_id: order, external_order_id: ext, action, new_status: status, external_status: value, status: 'never_sent',
  attempts: 0, max_attempts: 0, last_error: null, synced_at: null, next_retry_at: null,
  created_at: new Date(Date.now() - (index + 3) * 86400_000).toISOString(), would_send: would, skip_reason: skip,
  order: { id: order, order_number: order, status, total_price: 210000, customer_name: name, customer_phone: phone, region_name: null, district_name: null },
}));
/** «Oxirgi olingan buyurtmalar» (2026-12-06, BE #843): `GET integrations/7/orders`. */
const SHOT_SITE_ORDERS = [
  ['58420', 'LS-99812', 'sold', 250000, 'Karimov Jasur', '+998901234567', { action: 'sold', external_status: 'completed', status: 'completed', attempts: 1, last_error: null, synced_at: ago(50) }],
  ['58390', 'LS-99790', 'waiting', 180000, 'Yusupova Dilnoza', '+998935554433', { action: 'waiting', external_status: 'pending', status: 'pending', attempts: 1, last_error: null, synced_at: null }],
  ['58213', 'LS-99701', 'sold', 320000, 'Rasulov Akmal', '+998904122210', { action: 'sold', external_status: 'completed', status: 'permanently_failed', attempts: 4, last_error: 'HTTP 401: kalit eskirgan', synced_at: null }],
  ['58180', 'LS-99688', 'received', 145000, 'Ergashev Bobur', '+998975551820', null],
  ['58102', 'LS-99611', 'waiting', 96000, 'Tursunova Malika', '+998931014408', { action: 'waiting', external_status: 'pending', status: 'completed', attempts: 1, last_error: null, synced_at: ago(400) }],
].map(([order, ext, status, total, name, phone, sync], index) => ({
  order_id: order, order_number: order, external_order_id: ext, status, total_price: total, created_at: ago((index + 1) * 45),
  sync: sync ? { id: `q${order}`, max_attempts: 4, created_at: ago((index + 1) * 40), ...sync } : null,
  order: { id: order, order_number: order, status, total_price: total, customer_name: name, customer_phone: phone, region_name: null, district_name: null },
}));
const sitesMock = (path, query) => {
  if (!SITES_SHOT) return null;
  if (path === 'integrations') {
    const items = [...SHOT_SITES, ...SHOT_PUSH_CARRIERS, SHOT_CRM];
    return { statusCode: 200, data: { items, markets: [], market: null, meta: { page: 1, limit: 100, total: items.length, totalPages: 1 } } };
  }
  if (path === 'integrations/metrics') {
    const connections = [
      ...Object.entries(SHOT_SITE_METRICS).map(([id, [events, delivered, failed, queued]]) => ({ uid: `integration:${id}`, kind: 'integration', id, events, delivered, failed, queued, success_rate: null, avg_ms: null, last_event_at: null })),
      { uid: 'partner:1', kind: 'partner', id: '1', events: 498, delivered: 496, failed: 2, queued: 0, success_rate: 99.6, avg_ms: 210, last_event_at: new Date(Date.now() - 12 * 60_000).toISOString() },
      { uid: 'partner:2', kind: 'partner', id: '2', events: 142, delivered: 142, failed: 0, queued: 0, success_rate: 100, avg_ms: 180, last_event_at: new Date(Date.now() - 5 * 60_000).toISOString() },
    ];
    return { statusCode: 200, data: { window_hours: 24, totals: { events: 827, failed: 7, queued: 3 }, connections } };
  }
  const byId = /^integrations\/(\d+)$/.exec(path);
  if (byId) {
    const site = SHOT_SITES.find((item) => item.id === byId[1]);
    return site ? { statusCode: 200, data: site } : null;
  }
  const events = /^integrations\/(\d+)\/sync-events$/.exec(path);
  if (events) {
    const status = query?.get('status') ?? '';
    const limit = Number(query?.get('limit')) || 20;
    const counts = events[1] === '7' ? { all: 124, delivered: 118, failed: 3, queued: 3, never_sent: 37 } : { all: 0, delivered: 0, failed: 0, queued: 0, never_sent: 0 };
    if (status === 'never_sent') {
      const rows = events[1] === '7' ? SHOT_NEVER_SENT : [];
      return { statusCode: 200, data: { items: rows.slice(0, limit), counts, blocked_reason: null, meta: { page: 1, limit, total: events[1] === '7' ? 37 : 0, totalPages: 2 } } };
    }
    const group = { delivered: ['completed'], failed: ['permanently_failed'], queued: ['pending'] }[status];
    const rows = events[1] === '7' ? SHOT_SYNC_EVENTS.filter((row) => !group || group.includes(row.status)) : [];
    return { statusCode: 200, data: { items: rows.slice(0, limit), counts, meta: { page: 1, limit, total: rows.length, totalPages: 1 } } };
  }
  const siteOrders = /^integrations\/(\d+)\/orders$/.exec(path);
  if (siteOrders) {
    const limit = Number(query?.get('limit')) || 20;
    const rows = siteOrders[1] === '7' ? SHOT_SITE_ORDERS : [];
    return { statusCode: 200, data: { items: rows.slice(0, limit), meta: { page: 1, limit, total: siteOrders[1] === '7' ? 1208 : 0, totalPages: siteOrders[1] === '7' ? Math.ceil(1208 / limit) : 1 } } };
  }
  if (/^integrations\/\d+\/sync\/never-sent\/enqueue$/.test(path)) {
    return { statusCode: 200, message: "35 ta buyurtma navbatga qo'yildi", data: { queued: 35, skipped: { action_off: 2, no_stage: 0, already_queued: 0 }, remaining: 0, limit: 1000 } };
  }
  return null;
};

/**
 * Hamkorlar (2026-12-03, maketlar `*-deliver*`, `*-markets`, `*-market-*`, `*-partner-*`): Beepost — yetkazish xizmati
 * (2 ta yetmagan xabar), Elchi Marketplace — 3 sotuvchi (biri bog'lanmagan), status lug'ati raqamli qiymatlar bilan,
 * hisob-kitob (Beepost — moliya javob bermagan holat, fail-soft).
 */
const SHOT_PARTNERS = [
  { id: '1', name: 'Beepost', kind: 'delivery_service', webhook_url: 'https://api.beepost.uz/elchi/webhook', is_active: true, createdAt: '2026-10-02T05:00:00.000Z', webhooks: { pending: 0, failed: 2, completed: 4120, last_delivered_at: ago(12) }, parcels: { today: 86, in_transit: 412, awaiting_intake: 3 } },
  { id: '2', name: 'Elchi Marketplace', kind: 'marketplace', webhook_url: 'https://market.elchi.uz/webhook', is_active: true, createdAt: '2026-11-01T05:00:00.000Z', webhooks: { pending: 0, failed: 0, completed: 980, last_delivered_at: ago(5) }, parcels: { today: 142, in_transit: 388, awaiting_intake: 4 } },
];
const PARTNER_CATALOG = [
  ['received', 'received', 'Posilka omborimizga keldi'],
  ['on the road', 'on_the_road', "Yo'lda — filiallar orasida"],
  ['waiting', 'waiting', 'Kuryerda — mijozga yetkazilmoqda'],
  ['waiting_customer', 'waiting_customer', 'Mijoz javob bermadi, qayta urinamiz'],
  ['sold', 'sold', 'Mijoz oldi, pul olindi'],
  ['paid', 'paid', "Pul sizga o'tkazildi"],
  ['partly_paid', 'partly_paid', "Qisman to'landi"],
  ['cancelled', 'cancelled', 'Mijoz rad etdi yoki bekor qilindi'],
  ['cancelled (sent)', 'cancelled_sent', "Bekor — pochtaga jo'natildi"],
  ['returned_to_market', 'returned_to_market', 'Posilka egasiga topshirildi'],
].map(([code, key, meaning_uz]) => ({ code, key, meaning_uz }));
const SHOT_SELLERS = [
  { ref_id: '31', external_seller_id: 'seller_1240', seller_name: 'Uy jihozlari', elchi_market_id: '4100', market_status: 'missing', market_name: null, phone_number: null, created_at: ago(200), today: 4, in_transit: 0, awaiting_intake: 4 },
  { ref_id: '30', external_seller_id: 'seller_1182', seller_name: 'Moda House', elchi_market_id: '4101', market_status: 'linked', market_name: 'Moda House (EM)', phone_number: '+998901234567', created_at: ago(9000), today: 21, in_transit: 64, awaiting_intake: 0 },
  { ref_id: '29', external_seller_id: 'seller_1203', seller_name: 'Texno Plus', elchi_market_id: '4102', market_status: 'linked', market_name: 'Texno Plus (EM)', phone_number: '+998935557711', created_at: ago(12000), today: 9, in_transit: 31, awaiting_intake: 0 },
];
const partnersMock = (path) => {
  if (!SITES_SHOT) return null;
  if (path === 'admin/partners') return { statusCode: 200, data: SHOT_PARTNERS };
  const detail = /^admin\/partners\/(\d+)$/.exec(path);
  if (detail) {
    const row = SHOT_PARTNERS.find((item) => item.id === detail[1]);
    if (!row) return null;
    const status_map = row.kind === 'marketplace' ? { received: '1', 'on the road': '2', waiting: '3', waiting_customer: '4', sold: '5', paid: '6', cancelled: '7', returned_to_market: '8' } : {};
    return { statusCode: 200, data: { ...row, has_webhook_secret: true, sandbox_webhook_url: null, sandbox_enabled: false, has_sandbox_secret: false, ip_allowlist: null, status_map, status_map_catalog: PARTNER_CATALOG, created_at: row.createdAt } };
  }
  const markets = /^admin\/partners\/(\d+)\/markets$/.exec(path);
  if (markets) return { statusCode: 200, data: markets[1] === '2' ? SHOT_SELLERS : SHOT_SELLERS.slice(1) };
  const balance = /^admin\/partners\/(\d+)\/balance$/.exec(path);
  if (balance) {
    const ok = balance[1] === '2';
    const rows = (balance[1] === '2' ? SHOT_SELLERS : SHOT_SELLERS.slice(1)).map((m, index) => ({
      ...m, balance: ok ? [0, 3400000, 1950000][index] : null, we_owe: ok ? [0, 3400000, 1950000][index] : null, they_owe: ok ? 0 : null,
      last_payment_at: ok && index ? ago(1500 * index) : null, last_payment_amount: ok && index ? 1250000 : null,
    }));
    return { statusCode: 200, data: { partner_id: balance[1], finance_available: ok, totals: { markets: rows.length, we_owe: ok ? 5350000 : null, they_owe: ok ? 0 : null, net: ok ? 5350000 : null, last_payment_at: ok ? ago(1500) : null }, markets: rows } };
  }
  return null;
};

/**
 * Qo'shimcha xarajat: «Tasdiq bilan / Tasdiqsiz» va yozuvchi sababi (ega 2026-12-17). `--tag extra-cost`:
 * `GET users?role=market` — uch market (tasdiq bilan, tasdiqsiz, xarajat yopiq); market rolida
 * `GET orders/extra-cost-approvals` va `GET orders/extra-costs` — sababli so'rovlar (biri tasdiqsiz darhol yozilgan).
 *   npm run app:shot -- "/all-users?role=market" --tag extra-cost
 *   npm run app:shot -- / "/extra-costs?tab=all" --role market --tag extra-cost
 * `GET notifications/inbox` (+ `/counts`) — market qutisida «Qo'shimcha xarajat yozildi» (4 qatorli matn, `\n`):
 *   npm run app:shot -- /inbox --role market --tag extra-cost-inbox
 */
const EXTRA_COST_SHOT = Boolean(tagArg?.startsWith('extra-cost'));
const EXTRA_COST_MARKETS = [
  ['3101', 'Mehr Kosmetika', '+998941173984', true, true],
  ['3102', 'Baraka Shop', '+998901112244', true, false],
  ['3103', 'Nur Elektronika', '+998935406611', true, false],
  ['3104', 'Chilonzor Market', '+998977120045', false, true],
].map(([id, name, phone, enabled, approval], index) => ({
  id, name, phone_number: phone, role: 'market', status: 'active', telegram_linked: index !== 2,
  extra_cost_enabled: enabled, extra_cost_requires_approval: approval, last_activity_at: ago(15 + index * 90),
  createdAt: `2026-1${index % 2}-0${index + 3}T09:40:00.000Z`,
}));
const extraCostShotRequest = (id, orderId, action, amount, requester, role, comment, over = {}) => ({
  id, order_id: orderId, order_number: `EL-${Number(orderId) + 100000}`, market_id: '3101', requested_by_user_id: requester[0],
  requested_by_role: role, requested_by: { id: requester[0], name: requester[1] }, action, amount, mode: 'deferred',
  status: 'pending', proof_file_keys: [], proof_count: 0, auto_approve_at: ago(-1200), createdAt: ago(40),
  requester_comment: comment, immediate: false, order_status: action === 'cancel' ? 'cancelled' : 'sold',
  customer: { name: 'Sevara Tursunova', phone: '+998905621407' }, market: { id: '3101', name: 'Mehr Kosmetika' },
  items: [{ order_item_id: `i-${id}`, product_id: `p-${id}`, product_name: 'Telefon g\'ilofi', quantity: 1 }],
  ...over,
});
const EXTRA_COST_REQUESTS = [
  extraCostShotRequest('ec-1', '7012', 'sell', 15000, ['604', 'Jasur Tursunov'], 'courier', "Mijoz manzilni o'zgartirdi, ikkinchi marta bordim"),
  extraCostShotRequest('ec-2', '7019', 'cancel', 10000, ['295', 'Dilshod Karimov'], 'manager', 'Mijoz 2 soat kutdirdi, keyin rad etdi'),
  extraCostShotRequest('ec-3', '7005', 'sell', 8000, ['604', 'Jasur Tursunov'], 'courier', "5-qavatga ko'tarib chiqildi", {
    status: 'approved', immediate: true, auto_approve_at: null, decided_at: null, createdAt: ago(300),
  }),
];
const EXTRA_COST_INBOX = [
  {
    id: 'n-1', type: 'order.extra_cost_charged', category: 'order', priority: 'high', is_read: false,
    title: 'Qo\'shimcha xarajat yozildi: buyurtma EL-107005',
    body: "Buyurtma EL-107005 sotildi.\nKuryer Jasur Tursunov 8 000 so'm qo'shimcha xarajat yozdi.\nSabab: 5-qavatga ko'tarib chiqildi\nXarajat balansingizdan yechildi — marketingiz uchun tasdiq talab qilinmaydi.",
    link: '/orders/edit/7005', createdAt: ago(5),
  },
  {
    id: 'n-2', type: 'order.extra_cost_requested', category: 'order', priority: 'high', is_read: false,
    title: 'Qo\'shimcha xarajat tasdig\'i: buyurtma EL-107012',
    body: "Buyurtma EL-107012 sotildi.\nKuryer Jasur Tursunov 15 000 so'm qo'shimcha xarajat so'radi.\nSabab: Mijoz manzilni o'zgartirdi, ikkinchi marta bordim\nTasdiqlang yoki rad eting — 24 soatda javob bo'lmasa avtomatik tasdiqlanadi.",
    link: '/extra-costs?tab=pending', createdAt: ago(40),
  },
  {
    id: 'n-3', type: 'order.sold', category: 'order', priority: 'normal', is_read: true,
    title: 'Buyurtma sotildi', body: 'Buyurtma #EL-107005 sotildi.', link: '/orders/edit/7005', createdAt: ago(6),
  },
].map(({ createdAt, ...row }) => ({ ...row, data: null, read_at: null, created_at: createdAt }));
const extraCostShotMock = (path, query) => {
  if (!EXTRA_COST_SHOT) return null;
  if (path === 'notifications/inbox/counts') {
    const zero = { total: 0, unread: 0 };
    return { statusCode: 200, data: { categories: { order: { total: 3, unread: 2 }, finance: zero, branch: zero, logistics: zero, account: zero, system: zero, marketing: zero }, unread: 2, important_unread: 2 } };
  }
  if (path === 'notifications/inbox') {
    return { statusCode: 200, data: { items: EXTRA_COST_INBOX, unread: 2, meta: { page: 1, limit: 10, total: 3, totalPages: 1 } } };
  }
  if (path === 'users' && query?.get('role') === 'market') {
    const approval = query.get('extra_cost_approval');
    const items = EXTRA_COST_MARKETS.filter((market) =>
      approval ? market.extra_cost_requires_approval === (approval === 'required') : true,
    );
    return { statusCode: 200, data: { items, meta: { page: 1, limit: 10, total: items.length, totalPages: 1, totalMarket: 342, totalEmployees: 944, totalUsers: 1286 } } };
  }
  if (path === 'users') {
    return { statusCode: 200, data: { items: [], meta: { page: 1, limit: 1, total: 1286, totalPages: 1286, totalMarket: 342, totalEmployees: 944, totalUsers: 1286 } } };
  }
  if (path === 'orders/extra-cost-approvals') {
    return { statusCode: 200, message: 'Extra cost approvals', data: EXTRA_COST_REQUESTS.filter((row) => row.status === 'pending') };
  }
  if (path === 'orders/extra-costs') {
    const tab = query?.get('tab') ?? 'all';
    const rows = EXTRA_COST_REQUESTS.filter((row) =>
      tab === 'pending' ? row.status === 'pending' : tab === 'approved' ? row.status === 'approved' : tab === 'cancelled' ? false : true,
    );
    return { statusCode: 200, data: { items: rows, total: rows.length, page: 1, limit: 25, counts: { all: 3, pending: 2, approved: 1, cancelled: 0 } } };
  }
  return null;
};

const mockBody = (path, themeName, query) => {
  if (path.endsWith('auth/my-profile')) return profile(themeName);
  const extraCostShot = extraCostShotMock(path, query);
  if (extraCostShot) return extraCostShot;
  const managerMarkets = managerMarketsMock(path, query);
  if (managerMarkets) return managerMarkets;
  const rollbackShot = rollbackShotMock(path);
  if (rollbackShot) return rollbackShot;
  if (path === 'auth/sessions') return sessionsMock();
  if (role === 'investor' && path.startsWith('investors/me')) return investorMock(path, query) ?? { statusCode: 200, data: {} };
  if (path === 'finance/cashbox/expense-categories') return expenseCategoriesMock();
  const operatorPayments = operatorPaymentsMock(path, query);
  if (operatorPayments) return operatorPayments;
  if (path.startsWith('delivery/')) return deliveryPricingMock(path) ?? { statusCode: 200, data: {} };
  if (path.startsWith('ai/assistant/')) return aiAssistantMock(path) ?? { statusCode: 200, data: {} };
  if (path === 'notifications') return notificationGroupsMock(query);
  if (path === 'notifications/me/telegram-groups') return myTelegramGroupsMock();
  const ldgCrm = ldgCrmMock(path, query);
  if (ldgCrm) return ldgCrm;
  const sites = sitesMock(path, query);
  if (sites) return sites;
  const partners = partnersMock(path);
  if (partners) return partners;
  const carrier = carrierMock(path, query);
  if (carrier) return carrier;
  const returnRequests = returnRequestsMock(path);
  if (returnRequests) return returnRequests;
  const mail = mailMock(path);
  if (mail) return mail;
  const operatorAccount = operatorAccountMock(path);
  if (operatorAccount) return operatorAccount;
  const userDetail = userMock(path);
  if (userDetail) return userDetail;
  if (ARRAYISH.test(path)) return { statusCode: 200, data: [] };
  if (ARRAY_LIST.test(path)) return { statusCode: 200, data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 }, total: 0 };
  return { statusCode: 200, data: { items: [], data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 }, total: 0 } };
};

// ───────────── Vite (shu jarayon ichida) ─────────────
// .env fayllaridagi qiymatdan ustun: ilova haqiqiy backendga emas, soxta manzilga murojaat qiladi.
process.env.VITE_BASE_URL = MOCK_API;
process.env.VITE_USE_POLLING = 'false';
/** Bo'sh port (ishlab turgan `npm run dev` bilan to'qnashmasin). */
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
const server = await createServer({
  root: ROOT,
  logLevel: 'error',
  clearScreen: false,
  server: { host: '127.0.0.1', port: await freePort(), strictPort: false },
});
await server.listen();
const BASE = `http://127.0.0.1:${server.httpServer.address().port}`;

// ───────────── o'lchovlar (brauzerda) ─────────────
/** Ichki skroll konteynerini (qobiq h-dvh, kontent <main> ichida) to'liq ko'rsatish uchun oyna balandligi. */
const fullHeight = () => {
  const main = document.querySelector('main');
  const extra = main ? Math.max(0, main.scrollHeight - main.clientHeight) : 0;
  return Math.max(document.documentElement.scrollHeight, window.innerHeight + extra);
};

const measure = (isPhone) => {
  const main = document.querySelector('main');
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false; // sr-only
    return el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true;
  };
  const describe = (el) => {
    const r = el.getBoundingClientRect();
    const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''} «${name}» ${Math.round(r.width)}×${Math.round(r.height)}`;
  };
  const textEls = [...document.body.querySelectorAll('*')].filter(
    (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && visible(el),
  );
  const tiny = textEls.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12);
  const report = {
    finalPath: location.pathname + location.search,
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    contentOverflowX: main ? Math.max(0, main.scrollWidth - main.clientWidth) : null,
    tinyText: tiny.length,
    tinyTextInMain: main ? tiny.filter((el) => main.contains(el)).length : null,
  };
  // Qobiqdagi (<main> tashqarisidagi) mayda matn — 2-bosqich qobig'i uchun 0 bo'lishi kerak.
  const tinyShell = main ? tiny.filter((el) => !main.contains(el)) : [];
  if (tinyShell.length) report.tinyTextShellSample = tinyShell.slice(0, 8).map(describe);
  if (isPhone) {
    const targets = [
      ...document.querySelectorAll(
        'a[href], button, [role=button], [role=tab], [role=radio], [role=switch], [role=checkbox], input:not([type=hidden]), select, textarea, summary',
      ),
    ].filter(visible);
    const small = targets.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width < 44 || r.height < 44;
    });
    const inMain = main ? small.filter((el) => main.contains(el)) : small;
    report.smallTargets = small.length;
    report.smallTargetsInMain = inMain.length;
    report.smallTargetsSample = inMain.slice(0, 8).map(describe);
    const shellSmall = main ? small.filter((el) => !main.contains(el)) : [];
    if (shellSmall.length) report.smallTargetsShellSample = shellSmall.slice(0, 8).map(describe);
  }
  return report;
};

/** Sahifa tinchlanguncha kutadi (Vite birinchi ochilishda bog'liqliklarni optimallashtirib qayta yuklashi mumkin). */
const settle = async (page, navCount) => {
  for (let i = 0; i < 4; i += 1) {
    const before = navCount();
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await page.waitForTimeout(700);
    if (navCount() === before) return;
  }
};

// ───────────── skrinshotlar ─────────────
mkdirSync(OUT_DIR, { recursive: true });
const browser = await chromium.launch();
const devices = device ? [device] : Object.keys(DEVICES);
const themes = theme ? [theme] : THEMES;
const results = [];
try {
  for (const themeName of themes) {
    for (const deviceName of devices) {
      const base = DEVICES[deviceName];
      const spec = width ? { ...base, viewport: { ...base.viewport, width } } : base;
      const context = await browser.newContext({ ...spec, deviceScaleFactor: 1 });
      await context.route('**/*', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === BASE) return route.continue();
        if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return route.continue();
        const isApi = url.origin === MOCK_API || ['xhr', 'fetch'].includes(request.resourceType());
        if (!isApi) return route.abort();
        const headers = {
          'access-control-allow-origin': BASE,
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
        };
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const body = mockBody(url.pathname.replace(/^\//, ''), themeName, url.searchParams);
        return route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(body) });
      });
      await context.addInitScript(({ themeName, lang, role }) => {
        const far = Date.now() + 86_400_000;
        try {
          if (!location.pathname.startsWith('/login')) {
            sessionStorage.setItem('accessToken', 'e2e.local.token');
            sessionStorage.setItem(
              'authSessionMetadata',
              JSON.stringify({ accessTokenExpiresAt: far, refreshTokenExpiresAt: far, refreshTokenWarnAt: far }),
            );
            sessionStorage.setItem('role', role);
          }
          localStorage.setItem('theme', themeName);
          localStorage.setItem('theme-version', '2');
          localStorage.setItem('app-language', lang);
        } catch {
          /* saqlash yopiq bo'lsa ham sahifa ochiladi */
        }
      }, { themeName, lang, role });

      const page = await context.newPage();
      let navigations = 0;
      page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) navigations += 1; });
      let errors = [];
      page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text().slice(0, 300)); });
      page.on('pageerror', (error) => errors.push(`pageerror: ${String(error.message ?? error).slice(0, 300)}`));

      for (const route of routes) {
        errors = [];
        await page.setViewportSize(spec.viewport);
        await page.goto(BASE + route, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => errors.push(`goto: ${e.message}`));
        await settle(page, () => navigations);
        // Yuklanish ekranini (splash) suratga olmaslik: kontent chiqquncha kutamiz. Kelmasa — ogohlantirish, xato emas.
        const ready = await page
          .waitForFunction(
            (selector) => {
              if (selector) return Boolean(document.querySelector(selector));
              const main = document.querySelector('main');
              return Boolean(main && main.querySelectorAll('*').length > 5 && main.innerText.trim().length > 0);
            },
            waitFor,
            { timeout: 30000 },
          )
          .then(() => true)
          .catch(() => false);
        if (!ready) errors.push(`wait: ${waitFor ?? '<main> kontenti'} 30 s ichida chiqmadi (splash yoki xato sahifasi)`);
        else await page.waitForTimeout(300);
        // `--click` / `--fill`: oyna / tab ochish, maydonga yozish (tartib bilan); topilmasa — hisobotda xato, surat
        // baribir olinadi.
        for (const { selector, fill } of clicks) {
          const target = page.locator(selector).first();
          await (fill === undefined ? target.click({ timeout: 15000 }) : target.fill(fill, { timeout: 15000 }))
            .catch((e) => errors.push(`${fill === undefined ? 'click' : 'fill'} ${selector}: ${String(e.message ?? e).split('\n')[0]}`));
          await page.waitForTimeout(500);
        }
        // Bo'lim yuklanish chizig'i (shell `RouteProgress`) so'nguncha — u suratda qolmasin.
        await page.waitForFunction(() => !document.querySelector('[data-route-progress]'), null, { timeout: 10000 }).catch(() => {});
        const report = await page.evaluate(measure, deviceName === 'phone');
        // Qobiq balandligi oynaga teng (h-dvh): <main> ichidagi kontent to'liq tushishi uchun oynani cho'zamiz.
        const height = Math.min(16000, await page.evaluate(fullHeight));
        // Oyna ochilgan bo'lsa (`--click`) — sahifa cho'zilmaydi: oyna o'z joyida (telefonda pastki varaqa).
        if (height > spec.viewport.height && !clicks.length) {
          await page.setViewportSize({ width: spec.viewport.width, height });
          await page.waitForTimeout(400);
        }
        const file = join(OUT_DIR, `${slugOf(route)}--${deviceName}${width ? `-w${width}` : ''}-${themeName}.png`);
        await page.screenshot({ path: file, fullPage: !clicks.length });
        const tiles = [];
        if (split > 0) {
          const total = await page.evaluate(() => document.documentElement.scrollHeight);
          for (let y = 0, k = 1; y < total; y += split, k += 1) {
            const tile = file.replace(/\.png$/, `-${k}.png`);
            await page.screenshot({ path: tile, fullPage: true, clip: { x: 0, y, width: spec.viewport.width, height: Math.min(split, total - y) } });
            tiles.push(tile.slice(ROOT.length + 1));
          }
        }
        const entry = {
          route,
          role,
          ...(branchType ? { branchType } : {}),
          lang,
          device: deviceName,
          width: spec.viewport.width,
          theme: themeName,
          shot: file.slice(ROOT.length + 1),
          ...(tiles.length ? { tiles } : {}),
          ...report,
          consoleErrors: [...new Set(errors)],
        };
        results.push(entry);
        console.log(JSON.stringify(entry, null, 1));
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
const redirected = results.filter((r) => r.finalPath.split('?')[0] !== r.route.split('?')[0]);
if (redirected.length) {
  console.error(`Diqqat: ${redirected.length} ta shot boshqa sahifaga yo'naltirildi (guard yoki rol): ` +
    [...new Set(redirected.map((r) => `${r.route} → ${r.finalPath}`))].join(', '));
}
