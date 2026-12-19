import { formatMoneyLocalized } from "../../../shared/lib/formatMoney";

// Tarix tabining barcha URL parametrlari shu prefiks bilan boshlanadi.
export const HISTORY_PARAM_PREFIX = "financialBalanceHistory";
/** «Tahlil» va «AI xarajat» davri, tahlil ro'yxatining sahifasi — tablar bitta URL'ni bo'lishadi, kalitlar alohida. */
export const ANALYSIS_PARAMS = { from: "analysis_from", to: "analysis_to", page: "analysis_page" } as const;
export const AI_COST_PARAMS = { from: "ai_from", to: "ai_to" } as const;

export interface FinancialBalanceData {
  currentSituation: number;
  difference: number;
  main: {
    balance: number;
  };
  markets: {
    marketsTotalBalans: number;
    marketsTotalBalance: number;
    items: FinancialBalanceParty[];
  } & FinancialBalanceListMeta;
  couriers: {
    couriersTotalBalanse: number;
    couriersTotalBalance: number;
    items: FinancialBalanceParty[];
  } & FinancialBalanceListMeta;
  /**
   * Holat formulasidagi musbat qism — sotilgan, lekin hali kassaga yetmagan
   * pul (kuryer, filial yoki kargo qo'lida). Backend `chain` bersa
   * `chainReceivable + providerReceivable`, eski javobda `couriersTotalBalanse`.
   */
  receivable: number;
  /**
   * Yo'ldagi pul tarkibi (yangi backend `chain`): kuryer va filial zanjiri hamda kargo qo'lidagi pul.
   * Eski javobda `null` — «Balans tarkibi» bitta «Yo'ldagi pul» qatorini chizadi.
   */
  chain: { chainReceivable: number; providerReceivable: number } | null;
}

/**
 * Ro'yxat sanog'i (IaMK2tf2): backend faqat eng katta kassalarni qaytarishi mumkin — `nonZeroCount` noldan farqli
 * kassalarning HAQIQIY soni, `truncated` — ro'yxat kesilgan (`items` undan kam). Eski javobda — yuklangan qatorlar.
 */
export interface FinancialBalanceListMeta {
  nonZeroCount: number;
  truncated: boolean;
}

type UnknownRecord = Record<string, unknown>;

export interface FinancialBalanceParty {
  id: string;
  name: string;
  location: string;
  balance: number;
}

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toRecord = (value: unknown): UnknownRecord =>
  isRecord(value) ? value : {};

export const toFinancialNumber = (value: unknown): number => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string") {
    const parsed = Number(value.replace(/[^\d.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
};

const pickNumber = (source: UnknownRecord, keys: string[]): number | undefined => {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) {
      return toFinancialNumber(source[key]);
    }
  }

  return undefined;
};

const toArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const pickArray = (source: UnknownRecord, keys: string[]): unknown[] => {
  for (const key of keys) {
    const value = source[key];

    if (Array.isArray(value)) {
      return value;
    }
  }

  return [];
};

const pickText = (source: UnknownRecord, keys: string[]): string => {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }

  return "";
};

const pickRelatedName = (source: UnknownRecord, keys: string[]): string => {
  for (const key of keys) {
    const related = toRecord(source[key]);
    const name = pickText(related, ["name", "full_name", "title"]);

    if (name) {
      return name;
    }
  }

  return "";
};

const uniqueById = (items: FinancialBalanceParty[]): FinancialBalanceParty[] => {
  const seen = new Set<string>();

  return items.filter((item) => {
    if (seen.has(item.id)) {
      return false;
    }

    seen.add(item.id);
    return true;
  });
};

const normalizePartyItems = (items: unknown[], mode: "market" | "courier"): FinancialBalanceParty[] =>
  uniqueById(
    items.map((item, index) => {
      const row = toRecord(item);
      const user = toRecord(row.user);
      const market = toRecord(row.market);
      const region = toRecord(user.region ?? row.region);
      const district = toRecord(user.district ?? row.district);
      const name =
        pickText(user, ["name", "full_name", "phone_number", "phone"]) ||
        pickText(market, ["name", "title"]) ||
        pickText(row, ["name", "title", "phone_number", "phone"]) ||
        `#${index + 1}`;
      const location =
        pickText(region, ["name", "title"]) ||
        pickText(district, ["name", "title"]) ||
        pickRelatedName(row, ["region", "district"]) ||
        "";
      const rawBalance = toFinancialNumber(
        row.balance ?? row.amount ?? row.totalBalance ?? row.totalBalans ?? row.total_balance,
      );
      // IaMK2tf2: backend kassaning IMZOLI balansini beradi — market uchun musbat = biz marketga qarzmiz (maketda
      // «−4 820 000 so'm»), manfiy = market oldindan to'lagan / bizga qarzdor. Ishora teskari olinadi, majburan
      // manfiy qilinmaydi (`-Math.abs` oldindan to'lagan marketni ham qarz qilib ko'rsatardi).
      const balance = mode === "market" ? (rawBalance === 0 ? 0 : -rawBalance) : rawBalance;

      return {
        id: String(row.id ?? user.id ?? market.id ?? index),
        name,
        location,
        balance,
      };
    }),
  ).filter((item) => item.name);

const pickListMeta = (source: UnknownRecord, loaded: number): FinancialBalanceListMeta => {
  const count = pickNumber(source, ["nonZeroCount", "non_zero_count"]);
  return {
    // Sanoq yuklangan qatorlardan kam bo'lolmaydi (noto'g'ri javobda ham ro'yxat bilan zid emas).
    nonZeroCount: Math.max(loaded, count ?? loaded),
    truncated: source.truncated === true,
  };
};

const pickPartyItems = (
  source: unknown,
  payload: UnknownRecord,
  nestedKeys: string[],
  rootKeys: string[],
): unknown[] => {
  if (Array.isArray(source)) {
    return source.concat(rootKeys.flatMap((key) => toArray(payload[key])));
  }

  const record = toRecord(source);

  return pickArray(record, nestedKeys).concat(rootKeys.flatMap((key) => toArray(payload[key])));
};

export const normalizeFinancialBalance = (response: unknown): FinancialBalanceData | null => {
  const responseRecord = toRecord(response);
  const payload = toRecord(responseRecord.data ?? responseRecord);
  const main = toRecord(payload.main ?? payload.cashbox ?? payload.mainCashbox);
  const mainCashbox = toRecord(main.cashbox);
  const markets = toRecord(payload.markets ?? payload.market);
  const couriers = toRecord(payload.couriers ?? payload.courier);
  const marketItems = normalizePartyItems(
    pickPartyItems(
      payload.markets ?? payload.market,
      payload,
      [
        "allMarketCashboxes",
        "marketCashboxes",
        "marketBalances",
        "marketBalanses",
        "items",
        "data",
        "list",
      ],
      ["allMarketCashboxes", "marketCashboxes"],
    ),
    "market",
  );
  const courierItems = normalizePartyItems(
    pickPartyItems(
      payload.couriers ?? payload.courier,
      payload,
      [
        "allCourierCashboxes",
        "courierCashboxes",
        "courierBalances",
        "courierBalanses",
        "items",
        "data",
        "list",
      ],
      ["allCourierCashboxes", "courierCashboxes"],
    ),
    "courier",
  );

  const cashBalanceValue =
    pickNumber(main, ["balance", "totalBalance", "total_balans", "totalBalanceUz"]) ??
    pickNumber(mainCashbox, ["balance", "totalBalance"]) ??
    pickNumber(payload, ["cashboxBalance", "mainBalance", "mainCashboxTotal"]);

  const marketsBalanceValue =
    pickNumber(markets, [
      "marketsTotalBalans",
      "marketsTotalBalance",
      "marketsTotalBalanse",
      "totalBalance",
      "totalBalans",
      "balance",
      "amount",
    ]) ??
    pickNumber(payload, ["marketsTotalBalans", "marketsTotalBalance", "marketCashboxTotal"]);

  const couriersBalanceValue =
    pickNumber(couriers, [
      "couriersTotalBalanse",
      "couriersTotalBalance",
      "couriersTotalBalans",
      "totalBalance",
      "totalBalans",
      "balance",
      "amount",
    ]) ??
    pickNumber(payload, ["couriersTotalBalanse", "couriersTotalBalance", "courierCashboxTotal"]);

  const totalValue = pickNumber(payload, [
    "currentSituation",
    "current_situation",
    "difference",
    "totalBalance",
    "totalBalans",
    "balance",
  ]);

  if (
    cashBalanceValue === undefined &&
    marketsBalanceValue === undefined &&
    couriersBalanceValue === undefined &&
    totalValue === undefined
  ) {
    return null;
  }

  const chain = toRecord(payload.chain);
  const chainReceivable = pickNumber(chain, ["chainReceivable", "chain_receivable"]);
  const providerReceivable = pickNumber(chain, ["providerReceivable", "provider_receivable"]) ?? 0;

  const cashBalance = cashBalanceValue ?? 0;
  const marketsBalance =
    marketsBalanceValue ?? marketItems.reduce((sum, item) => sum + item.balance, 0);
  const couriersBalance =
    couriersBalanceValue ?? courierItems.reduce((sum, item) => sum + item.balance, 0);
  // Yangi backend (m2DAhYid): holat = kassa + zanjirdagi pul + kargo qarzi − market qarzi.
  // Kuryer kassalari yig'indisi faqat ma'lumot — u zanjir ichida, ikkinchi marta qo'shilmaydi.
  const receivable = chainReceivable !== undefined ? chainReceivable + providerReceivable : couriersBalance;
  const computedTotal = cashBalance + marketsBalance + receivable;
  const total = totalValue ?? computedTotal;

  return {
    currentSituation: total,
    difference: total,
    main: {
      balance: cashBalance,
    },
    markets: {
      marketsTotalBalans: marketsBalance,
      marketsTotalBalance: marketsBalance,
      items: marketItems,
      ...pickListMeta(markets, marketItems.length),
    },
    couriers: {
      couriersTotalBalanse: couriersBalance,
      couriersTotalBalance: couriersBalance,
      items: courierItems,
      ...pickListMeta(couriers, courierItems.length),
    },
    receivable,
    chain: chainReceivable !== undefined ? { chainReceivable, providerReceivable } : null,
  };
};

export const extractFinancialLedgerItems = (response: unknown): unknown[] => {
  const responseRecord = toRecord(response);
  const body = responseRecord.data ?? response;

  if (Array.isArray(body)) {
    return body;
  }

  const payload = toRecord(body);
  const directItems = pickArray(payload, [
    "items",
    "data",
    "list",
    "entries",
    "transactions",
    "topImpacts",
    "top_impacts",
    "impacts",
    "history",
    "ledger",
  ]);

  if (directItems.length) {
    return directItems;
  }

  for (const key of ["history", "ledger", "records", "result"]) {
    const nested = toRecord(payload[key]);
    const nestedItems = pickArray(nested, [
      "items",
      "data",
      "list",
      "entries",
      "transactions",
      "topImpacts",
      "top_impacts",
      "impacts",
    ]);

    if (nestedItems.length) {
      return nestedItems;
    }
  }

  return [];
};

export const extractFinancialLedgerPagination = (response: unknown): Record<string, unknown> | undefined => {
  const responseRecord = toRecord(response);
  const payload = toRecord(responseRecord.data ?? responseRecord);

  for (const source of [
    payload,
    toRecord(payload.history),
    toRecord(payload.ledger),
    toRecord(payload.records),
    toRecord(payload.result),
  ]) {
    const pagination = toRecord(source.pagination ?? source.meta);

    if (Object.keys(pagination).length) {
      return pagination;
    }
  }

  return undefined;
};

/**
 * Pul summasi (4AZ2xRRX): butun so'mga yaxlitlanadi, mingliklar BO'SHLIQ bilan (uz/ru), valyutasiz.
 * Dizayn v2: ichi `formatMoneyLocalized(value, { withCurrency: false })` — manfiy son haqiqiy minus
 * `−` (U+2212) bilan, `Intl.NumberFormat` ishlatilmaydi (Chrome'da "uz" ICU yo'q — formatMoney.ts).
 * NaN, bo'sh va harfli qiymat — "0".
 */
export const formatFinancialAmount = (value: unknown): string => {
  const num = typeof value === "number" ? value : Number(value);
  return formatMoneyLocalized(Number.isFinite(num) ? num : 0, { withCurrency: false });
};

/**
 * Moliyaviy daftarning JORIY qoldig'i (GtAoqHlk) — davr filtridan qat'i
 * nazar. Javobda bo'lmasa `null`: karta ko'rsatilmaydi (0 deb yolg'on
 * ko'rsatilmaydi).
 */
export const readCurrentBalance = (response: unknown): number | null => {
  const root = response && typeof response === "object" ? (response as Record<string, unknown>) : {};
  const data = root.data;
  const payload = (data && typeof data === "object" ? data : root) as Record<string, unknown>;
  const raw = payload.currentBalance ?? payload.current_balance;
  if (raw === undefined || raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};
