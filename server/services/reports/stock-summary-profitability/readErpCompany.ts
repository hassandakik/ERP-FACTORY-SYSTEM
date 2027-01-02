import { and, eq, inArray } from "drizzle-orm";
import { locations, stockGroups, stockItems } from "@shared/schema";
import type { StockReportCheck } from "@shared/stockSummaryProfitability";
import type { DbTransaction } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
import { erpOpening, erpReportLines, type ErpNames } from "./erpReportLines";
import type { ScopedMovement } from "./inwardsMath";
import { readClosingBalanceTx } from "./readClosingBalance";
import { inventoryLedgerCheck, lateEntriesCheck } from "./readErpAccountingBasis";
import { readErpLedgerChecks } from "./readErpLedgerEvidence";
import { compareAmounts, compareRounded, coverageCheck, notApplicable } from "./reportChecks";
import type { CompanyReportData } from "./reportRow";

export interface CompanyPeriod {
  companyId: number;
  startDate: string;
  endDate: string;
  /** Locations the user may see, checked against the company again below. */
  locationIds: number[];
  wholeCompany: boolean;
}

type Closing = Extract<Awaited<ReturnType<typeof readClosingBalanceTx>>, { status: "calculated_unverified" }>;

async function readNames(tx: DbTransaction, companyId: number, itemIds: number[]): Promise<ErpNames> {
  const items = itemIds.length
    ? await tx
        .select({
          id: stockItems.id,
          code: stockItems.code,
          name: stockItems.name,
          uom: stockItems.uom,
          groupName: stockGroups.name,
        })
        .from(stockItems)
        .leftJoin(stockGroups, and(eq(stockGroups.id, stockItems.stockGroupId), eq(stockGroups.companyId, companyId)))
        .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, itemIds)))
    : [];
  const places = await tx
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(eq(locations.companyId, companyId));
  return {
    items: new Map(items.map((item) => [item.id, { ...item, uom: item.uom ?? "", groupName: item.groupName ?? "" }])),
    locations: new Map(places.map((place) => [place.id, place.name])),
  };
}

/**
 * A sale saves its cost from a rate in whole cents, and the stock it took out
 * to the exact cent. One line can therefore differ by half a cent per unit;
 * only a larger gap means the two really disagree.
 */
export function costOfSalesCheck(movements: readonly ScopedMovement[]): StockReportCheck {
  const sold = movements.filter((row) => row.source === "sale" || row.source === "customer-return");
  const documentCost = (row: ScopedMovement) => toMoney(row.commercialCost).times(row.source === "sale" ? 1 : -1);
  const relief = (row: ScopedMovement) => toMoney(row.value).negated();
  const beyondRounding = sold.filter((row) =>
    documentCost(row).minus(relief(row)).abs().gt(toMoney(row.quantity).abs().times("0.005").plus("0.005"))
  ).length;
  return compareRounded("cost-of-sales", sumMoney(sold.map(documentCost)), sumMoney(sold.map(relief)), beyondRounding);
}

/** Goods sold before they were received: their cost is provisional until the receipt is entered. */
export function negativeStockCheck(rows: readonly { quantity: string; carryingValue: string }[]): StockReportCheck {
  const negative = rows.filter((row) => toMoney(row.quantity).lt(0));
  return coverageCheck("negative-stock", negative.length, sumMoney(negative.map((row) => row.carryingValue)));
}

/** Movements that carry no cost. Goods entered without one and taken back out on the same day cancel out. */
export function movedWithoutCost(movements: readonly ScopedMovement[]): number {
  const places = new Map<string, { lines: number; quantity: ReturnType<typeof toMoney> }>();
  for (const row of movements) {
    if (toMoney(row.quantity).isZero() || !toMoney(row.value).isZero()) continue;
    const key = [row.day, row.locationId, row.stockItemId].join(":");
    const place = places.get(key) ?? { lines: 0, quantity: toMoney(0) };
    places.set(key, { lines: place.lines + 1, quantity: place.quantity.plus(row.quantity) });
  }
  return [...places.values()].reduce((count, place) => count + (place.quantity.isZero() ? 0 : place.lines), 0);
}

function stockChecks(closing: Closing): StockReportCheck[] {
  const { rows } = closing;
  const total = (values: string[]) => sumMoney(values.map((value) => toMoney(value)));
  const differs = (field: "quantityDifference" | "valueDifference") =>
    rows.filter((row) => !toMoney(row[field]).isZero()).length;
  const { unitemized } = closing;
  const missing = sumMoney([closing.calculatedTotals.missingCostRows]).toNumber();
  return [
    compareAmounts(
      "stock-quantity",
      total(rows.map((row) => row.calculated.quantity)),
      total(rows.map((row) => row.historicalQuantity)),
      differs("quantityDifference")
    ),
    compareAmounts(
      "stock-value",
      total(rows.map((row) => row.calculated.carryingValue)),
      total(rows.map((row) => row.historicalCarryingValue)),
      differs("valueDifference")
    ),
    unitemized.calculated === null || unitemized.historical === null
      ? notApplicable("unitemized-value")
      : compareAmounts("unitemized-value", toMoney(unitemized.calculated), toMoney(unitemized.historical), 0),
    costOfSalesCheck(closing.rawMovements),
    coverageCheck("cost-coverage", missing + movedWithoutCost(closing.rawMovements)),
    coverageCheck("history-coverage", closing.exclusions.period.otherUnallocatedLines),
    coverageCheck(
      "valuation-anomalies",
      rows.filter((row) => row.calculated.quality.includes("valuation_anomaly")).length,
      toMoney(closing.calculatedTotals.anomalyValue)
    ),
    negativeStockCheck(rows.map((row) => row.calculated)),
  ];
}

/** Lubumbashi, Beira, Kinshasa, Mali, Jnah, Zambia, and supplier partners: stock kept per ERP location. */
export async function readErpCompany(tx: DbTransaction, input: CompanyPeriod): Promise<CompanyReportData> {
  const closing = await readClosingBalanceTx(tx, { ...input, authorizedLocationIds: input.locationIds });
  if (closing.status === "unsupported") throw new Error("STOCK_REPORT_WRONG_COMPANY_SOURCE");
  const scope = { ...input, companyType: closing.companyType };
  const closingValue = sumMoney(closing.rows.map((row) => row.calculated.carryingValue));
  const voucherIds = [...new Set(closing.rawMovements.flatMap((row) => row.voucherId ?? []))];
  const names = await readNames(tx, input.companyId, [...new Set(closing.rows.map((row) => row.stockItemId))]);
  return {
    source: "erp",
    opening: erpOpening(
      closing.rows.flatMap((row) => row.opening ?? []),
      names
    ),
    lines: erpReportLines(closing.rawMovements, names),
    checks: [
      ...stockChecks(closing),
      ...(await readErpLedgerChecks(tx, scope)),
      await inventoryLedgerCheck(tx, scope, closingValue),
      await lateEntriesCheck(tx, scope, voucherIds),
    ],
    warnings: closing.evidenceWarnings,
  };
}
