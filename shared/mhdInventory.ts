export interface MhdMatches {
  sourceCompanyId: number;
  performance?: Record<number, MhdPerformance>;
  // Source stock item → selected company → stock item. Absence means no match.
  items: Record<number, Record<number, number | "conflict">>;
}

export interface MhdPerformance {
  low: number | null;
  high: number | null;
  average: number | null;
  sold: number;
  stock: number;
  gross: number;
  revenue: number;
  first: string | null;
}
