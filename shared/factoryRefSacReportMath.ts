import { decimalUnits, formatDecimalUnits } from "./factoryRefSacDecimal";

export type RefSacStockMeasure = {
  masterCount: number;
  openMasterCount: number;
  originalKg: string;
  remainingKg: string;
  availableCount: number;
  availableKg: string;
  soldCount: number;
  soldKg: string;
  voidedCount: number;
  physicalKg: string;
  availableSellingUsd: string | null;
  nonUsdAvailableCount: number;
};
export type RefSacStockRow = RefSacStockMeasure & {
  productId: number;
  productName: string;
  articleCode: string;
  locationId: number;
  locationName: string;
};
export type RefSacSaleRow = {
  saleId: number;
  saleNumber: string;
  date: string;
  locationName: string;
  customerName: string;
  paymentType: string;
  status: string;
  sackCount: number;
  kg: string;
  refSacRevenueUsd: string | null;
  wholeSaleUsd: string | null;
  wholeLineTotalUsd: string | null;
  daybookUsd: string | null;
  voucherRevenueUsd: string | null;
  receiptNumber: string | null;
  reconciliation: "matched" | "reversed" | "review" | "hidden";
};
export type RefSacSalesSummary = {
  completedCount: number;
  completedKg: string;
  completedRevenueUsd: string | null;
  reversedCount: number;
  reversedKg: string;
  reversedRevenueUsd: string | null;
  reviewSaleCount: number | null;
};
export type RefSacStockReport = {
  companyId: number;
  locationId: number | null;
  priceVisible: boolean;
  stock: RefSacStockRow[];
  totals: RefSacStockMeasure;
  sales: RefSacSaleRow[];
  salesSummary: RefSacSalesSummary | null;
  salesExcludedByContainer: boolean;
};
export type RefSacNetPositionDisclosure =
  | { basis: "current"; remainingKg: string; availableKg: string; physicalKg: string; availableCount: number; availableSellingUsd: string; nonUsdAvailableCount: number; includedSellingUsd: string }
  | { basis: "historical-unavailable" };

export function signedReportUnits(value: string, scale: number): bigint {
  return value.startsWith("-") ? -decimalUnits(value.slice(1), scale) : decimalUnits(value, scale);
}

/** Validate the weight conservation equation before returning a financial report. */
export function assertRefSacWeightConservation(row: RefSacStockMeasure): void {
  const original = decimalUnits(row.originalKg, 3);
  const remaining = decimalUnits(row.remainingKg, 3);
  const available = decimalUnits(row.availableKg, 3);
  const sold = decimalUnits(row.soldKg, 3);
  if (original !== remaining + available + sold || decimalUnits(row.physicalKg, 3) !== remaining + available) {
    throw new Error("Independent REF SAC stock weight does not reconcile.");
  }
}

/** Sum exact fixed-scale amounts; never use a selling price as a cost. */
export function summarizeRefSacStock(rows: readonly RefSacStockMeasure[], priceVisible: boolean): RefSacStockMeasure {
  rows.forEach(assertRefSacWeightConservation);
  const sumCount = (key: "masterCount" | "openMasterCount" | "availableCount" | "soldCount" | "voidedCount" | "nonUsdAvailableCount") =>
    rows.reduce((total, row) => total + row[key], 0);
  const sumKg = (key: "originalKg" | "remainingKg" | "availableKg" | "soldKg" | "physicalKg") =>
    formatDecimalUnits(rows.reduce((total, row) => total + decimalUnits(row[key], 3), 0n), 3);
  return {
    masterCount: sumCount("masterCount"), openMasterCount: sumCount("openMasterCount"),
    originalKg: sumKg("originalKg"), remainingKg: sumKg("remainingKg"),
    availableCount: sumCount("availableCount"), availableKg: sumKg("availableKg"),
    soldCount: sumCount("soldCount"), soldKg: sumKg("soldKg"), voidedCount: sumCount("voidedCount"),
    physicalKg: sumKg("physicalKg"), nonUsdAvailableCount: sumCount("nonUsdAvailableCount"),
    availableSellingUsd: priceVisible ? formatDecimalUnits(rows.reduce((total, row) =>
      total + decimalUnits(row.availableSellingUsd ?? "0", 2), 0n), 2) : null,
  };
}

export function summarizeRefSacSales(rows: readonly RefSacSaleRow[], priceVisible: boolean): RefSacSalesSummary {
  const group = (status: string) => {
    const selected = rows.filter((r) => r.status === status);
    return {
      count: selected.reduce((total, r) => total + r.sackCount, 0),
      kg: formatDecimalUnits(selected.reduce((total, r) => total + decimalUnits(r.kg, 3), 0n), 3),
      usd: priceVisible ? formatDecimalUnits(selected.reduce((total, r) =>
        total + signedReportUnits(r.refSacRevenueUsd ?? "0", 2), 0n), 2) : null,
    };
  };
  const complete = group("COMPLETED"), reversed = group("VOIDED");
  return { completedCount: complete.count, completedKg: complete.kg, completedRevenueUsd: complete.usd,
    reversedCount: reversed.count, reversedKg: reversed.kg, reversedRevenueUsd: reversed.usd,
    reviewSaleCount: priceVisible ? rows.filter((r) => r.reconciliation === "review").length : null };
}

/** Sale-level receipt and stock evidence, distinct from the selected REF SAC
 * line revenue. These checks never change a sale, voucher or stock row. */
export type RefSacSaleEvidence = Omit<RefSacSaleRow, "reconciliation"> & {
  lineMatches: boolean;
  stockMatches: boolean;
  daybookCount: number;
  voucherCount: number;
  voucherBalanced: boolean;
  receiptCurrency: string | null;
  saleCurrency: string;
  customerBalancesMatch: boolean;
};

export function classifyRefSacSaleEvidence(row: RefSacSaleEvidence): RefSacSaleRow["reconciliation"] {
  const same = (a: string | null, b: string | null) =>
    a !== null && b !== null && signedReportUnits(a, 2) === signedReportUnits(b, 2);
  if (row.saleCurrency !== "USD" || !row.lineMatches || !row.stockMatches || !row.customerBalancesMatch) return "review";
  if (row.status === "VOIDED") return row.daybookCount === 0 && row.voucherCount === 0 ? "reversed" : "review";
  if (row.status !== "COMPLETED" || row.daybookCount !== 1 || !same(row.daybookUsd, row.wholeSaleUsd)) return "review";
  if (row.wholeSaleUsd === null || signedReportUnits(row.wholeSaleUsd, 2) < 0n) return "review";
  if (same(row.wholeSaleUsd, "0")) return row.voucherCount === 0 ? "matched" : "review";
  return row.voucherCount === 1 && row.receiptCurrency === "USD" && row.voucherBalanced &&
    same(row.voucherRevenueUsd, row.wholeSaleUsd) ? "matched" : "review";
}

export function describeCurrentRefSacValuation(
  row: RefSacStockMeasure,
  mode: "cost" | "selling"
): RefSacNetPositionDisclosure | null {
  assertRefSacWeightConservation(row);
  if (!row.masterCount) return null;
  const usd = row.availableSellingUsd ?? "0.00";
  return {
    basis: "current", remainingKg: row.remainingKg, availableKg: row.availableKg, physicalKg: row.physicalKg,
    availableCount: row.availableCount, availableSellingUsd: usd, nonUsdAvailableCount: row.nonUsdAvailableCount,
    includedSellingUsd: mode === "selling" ? usd : "0.00",
  };
}
