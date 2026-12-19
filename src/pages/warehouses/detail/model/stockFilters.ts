import type { StockLevel } from "../../../../entities/warehouse";

export type StockFilters = { search: string; marketId: string; level: "" | StockLevel };

/** URL kalitlari: «Tarix» tabi va «Ombordan ketadigan buyurtmalar» bilan to'qnashmasin (ega 2026-12-19). */
export const STOCK_PARAMS = { search: "stock_search", marketId: "stock_market", level: "stock_level" } as const;
export const STOCK_PAGE_PARAMS = { pageParam: "stock_page", limitParam: "stock_limit" } as const;
export const STOCK_LEVELS: readonly StockFilters["level"][] = ["ok", "low", "out"];

/** Joriy filtrlar (Excel eksporti shu filtrlar bilan). */
export const readStockFilters = (params: URLSearchParams): StockFilters => {
  const level = (params.get(STOCK_PARAMS.level) ?? "") as StockFilters["level"];
  return {
    search: params.get(STOCK_PARAMS.search) ?? "",
    marketId: params.get(STOCK_PARAMS.marketId) ?? "",
    level: STOCK_LEVELS.includes(level) ? level : "",
  };
};
