import { z } from "zod";
import { decimalUnits, formatDecimalUnits } from "./factoryRefSacContracts";

const id = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().int().max(2147483647));
export const refSacReportFilters = z.strictObject({
  expectedCompanyId: id,
  locationId: id.optional(),
  categoryId: z.union([z.literal("0").transform(() => 0), id]).optional(),
  customerId: id.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  search: z.string().trim().max(120).optional(),
  container: z.string().trim().max(100).optional(),
  includeSellPrice: z.enum(["0", "1"]).optional(),
}).refine((v) => !v.from || !v.to || v.from <= v.to, "Invalid sales date range");

export type RefSacReportFilters = z.infer<typeof refSacReportFilters>;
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

/** Sum exact fixed-scale amounts; never use a selling price as a cost. */
export function summarizeRefSacStock(rows: readonly RefSacStockMeasure[], priceVisible: boolean): RefSacStockMeasure {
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
        total + decimalUnits(r.refSacRevenueUsd ?? "0", 2), 0n), 2) : null,
    };
  };
  const complete = group("COMPLETED"), reversed = group("VOIDED");
  return { completedCount: complete.count, completedKg: complete.kg, completedRevenueUsd: complete.usd,
    reversedCount: reversed.count, reversedKg: reversed.kg, reversedRevenueUsd: reversed.usd,
    reviewSaleCount: priceVisible ? rows.filter((r) => r.reconciliation === "review").length : null };
}
