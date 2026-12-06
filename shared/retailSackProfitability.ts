/** Monetary measures are USD. Percentages are null when their denominator is zero. */
export type SackProfitMetrics = {
  originalQuantity: number;
  soldQuantity: number;
  remainingQuantity: number;
  lostQuantity: number;
  inTransitQuantity: number;
  originalCost: string;
  salesRevenue: string;
  costOfGoodsSold: string;
  grossProfit: string;
  remainingCost: string;
  lossCost: string;
  sellThroughPct: string | null;
  grossMarginPct: string | null;
};
export type SackProfitRow = SackProfitMetrics & {
  sackId: number;
  sackReference: string;
  sackCode: string;
  supplierId: number;
  supplierName: string;
  baleType: string | null;
  articleCode: string | null;
  importDate: string;
  status: "pending" | "submitted" | "reversed";
};
export type SackProfitItem = SackProfitMetrics & {
  sackId: number;
  rowNumber: number;
  name: string;
  category: string;
  sku: string;
  barcode: string;
  locationId: number;
  locationName: string;
  sellingPrice: string;
};
export type SackProfitGroup = SackProfitMetrics & {
  key: string;
  label: string;
};
export type SackProfitReport = {
  currency: "USD";
  asOf: string;
  summary: SackProfitMetrics;
  rows: SackProfitRow[];
  suppliers: SackProfitGroup[];
  baleTypes: SackProfitGroup[];
  items: SackProfitItem[];
  total: number;
  nextOffset: number | null;
  itemTotal: number;
  nextItemOffset: number | null;
};
