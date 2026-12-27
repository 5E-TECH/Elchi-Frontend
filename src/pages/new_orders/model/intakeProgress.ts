/**
 * wTu14ux7 — «Qabul va yaratish» kunlik hisobi: bugun nechta buyurtma bor va nechtasi qabul qilingan
 * (`GET orders/intake-progress`, backend 2026-12-01).
 *
 * Shartnoma: `{ data: { business_day, day_start, day_end, totals: { total, received, waiting },
 * markets: [{ market_id, total, received, waiting, market: { name, phone_number } | null }] } }`.
 *  - `waiting` — hozirgi «Marketlar» ro'yxati (`orders/markets/new`, sanadan qat'i nazar);
 *  - `received` — joriy ISH KUNIDA (`day_change_time`) «Yangi» → «Qabul qilingan» bo'lganlar (keyin sotilgan yoki
 *    bekor qilingani ham); kun almashganda 0 dan;
 *  - `?start_day=&end_day=` (rW9GHdyU) — `received` va `received_amount` shu ish kunlaridan; `waiting` — baribir hozirgi;
 *  - `total` = `waiting` + `received`. Doira ro'yxat bilan bir xil (rol bo'yicha backend kesadi).
 *
 * Javob tanilmasa `null` — sahifa hisobsiz (eski ko'rinish) chiziladi, yolg'on «0» chiqmaydi.
 */
export type IntakeProgressCounts = { total: number; received: number; waiting: number };

export type IntakeProgressMarket = IntakeProgressCounts & {
  market_id: string;
  name: string;
  phone_number: string;
  /** rW9GHdyU — qabul qilinganlar summasi (`total_price` yig'indisi). */
  received_amount: number;
};

export type IntakeProgress = {
  /** Joriy ish kuni (`YYYY-MM-DD`), backend bermasa `null`. */
  businessDay: string | null;
  totals: IntakeProgressCounts;
  markets: IntakeProgressMarket[];
};

const toCount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : null;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const readCounts = (value: unknown): IntakeProgressCounts | null => {
  const source = asRecord(value);
  if (!source) return null;
  const received = toCount(source.received);
  const waiting = toCount(source.waiting);
  if (received === null || waiting === null) return null;
  // `total` bo'lmasa yoki mos kelmasa — ta'rif bo'yicha yig'indi (ikki son bir-biriga zid ko'rinmasin).
  return { total: received + waiting, received, waiting };
};

/** `{ data: {...} }` yoki to'g'ridan-to'g'ri obyekt; `totals` siz javob — `null`. */
export const extractIntakeProgress = (response: unknown): IntakeProgress | null => {
  const root = asRecord(response);
  const data = asRecord(root?.data) && asRecord(asRecord(root?.data)?.totals) ? asRecord(root?.data) : root;
  const totals = readCounts(data?.totals);
  if (!data || !totals) return null;
  const markets = (Array.isArray(data.markets) ? data.markets : [])
    .map((item): IntakeProgressMarket | null => {
      const row = asRecord(item);
      const counts = readCounts(row);
      const market = asRecord(row?.market);
      const marketId = String(row?.market_id ?? market?.id ?? "").trim();
      if (!row || !counts || !marketId) return null;
      return {
        ...counts,
        market_id: marketId,
        name: typeof market?.name === "string" && market.name.trim() ? market.name.trim() : "—",
        phone_number: typeof market?.phone_number === "string" ? market.phone_number : "",
        received_amount: Number(row.received_amount) || 0,
      };
    })
    .filter((row): row is IntakeProgressMarket => row !== null);
  return {
    businessDay: typeof data.business_day === "string" && data.business_day ? data.business_day : null,
    totals,
    markets,
  };
};

/** Bitta market hisobi; javobda yo'q bo'lsa — bugun hech narsa yo'q (0/0). Hisob noma'lum bo'lsa `null`. */
export const intakeProgressForMarket = (
  progress: IntakeProgress | null,
  marketId: string | number | null | undefined,
): IntakeProgressCounts | null => {
  if (!progress) return null;
  const id = String(marketId ?? "").trim();
  const row = progress.markets.find((market) => market.market_id === id);
  return row ? { total: row.total, received: row.received, waiting: row.waiting } : { total: 0, received: 0, waiting: 0 };
};

/** Market nomi hisobdan (rW9GHdyU): hammasi qabul qilingan marketda kutayotgan buyurtma yo'q — nom shu yerdan. */
export const intakeMarketName = (progress: IntakeProgress | null, marketId: string): string | null => {
  const name = progress?.markets.find((market) => market.market_id === marketId)?.name;
  return name && name !== "—" ? name : null;
};

/**
 * Market sahifasi sarlavhasi: server hisobini sahifadagi kutayotganlar soniga moslaydi. Qabul (tugma yoki skan)
 * buyurtmani ro'yxatdan darhol olib tashlaydi, hisob esa biroz keyin yangilanadi — shu oraliqda kamaygan
 * kutayotganlar qabul qilingan deb sanaladi; yangi buyurtma qo'shilsa jami o'sadi. Natija: `waiting` = sahifadagi
 * son, `total` = `received` + `waiting`.
 */
export const liveMarketProgress = (
  counts: IntakeProgressCounts | null,
  pendingOnPage: number,
): IntakeProgressCounts | null => {
  if (!counts) return null;
  const waiting = Math.max(0, Math.trunc(pendingOnPage));
  const received = counts.received + Math.max(0, counts.waiting - waiting);
  return { total: received + waiting, received, waiting };
};
