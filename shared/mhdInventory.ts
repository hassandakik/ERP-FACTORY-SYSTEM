export type MhdFactoryLink = { productId: number; quantity: number } | "conflict";

export interface MhdMatches {
  beirutStockLinks?: Record<number, Record<number, MhdFactoryLink>>;
  beirutStock?: Record<number, number | "conflict">;
  sourceCodes?: Record<number, string[]>;
  sourceCompanyId: number;
  performance?: Record<number, MhdPerformance>;
  // Source stock item → selected company → stock item. Absence means no match.
  items: Record<number, Record<number, number | "conflict">>;
}

export interface MhdPerformance {
  low: number | null;
  high: number | null;
  average: number | null;
  minSellingPrice?: number | null;
  maxSellingPrice?: number | null;
  sold: number;
  otw?: number | null;
  stock: number;
  gross: number;
  revenue: number;
  first: string | null;
}
