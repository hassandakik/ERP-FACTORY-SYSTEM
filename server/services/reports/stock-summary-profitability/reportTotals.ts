import type Decimal from "decimal.js";
import type {
  StockFlow,
  StockReportCategory,
  StockReportGroup,
  StockReportLocation,
  StockReportTotals,
} from "@shared/stockSummaryProfitability";
import { MoneyDecimal, sumMoney } from "../../../lib/money";
import { addSales, sumByUnit, totalSales } from "./profitabilityMath";
import type { CompanyReportData, ReportAmount, ReportDirection, ReportLine, ReportPlace, ReportRow } from "./reportRow";

export function bucketBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const buckets = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const bucket = buckets.get(id);
    if (bucket) bucket.push(row);
    else buckets.set(id, [row]);
  }
  return buckets;
}

export function addAmounts(amounts: readonly ReportAmount[]): ReportAmount {
  return {
    quantity: sumMoney(amounts.map((amount) => amount.quantity)),
    value: sumMoney(amounts.map((amount) => amount.value)),
  };
}

const placeKey = (place: ReportPlace) => `${place.locationId ?? ""}:${place.itemKind}:${place.itemId}:${place.uom}`;

/**
 * Bales of one product can be saved with different or blank category names.
 * The product is one row, so it takes one group for the whole report: the name
 * most of its entries carry. Otherwise its movements and its row would stand
 * in different groups.
 */
export function oneGroupPerItem<T extends { place: ReportPlace }>(entries: readonly T[]): T[] {
  const places = new Map<string, ReportPlace>();
  for (const [key, own] of bucketBy(entries, (entry) => placeKey(entry.place))) {
    const named = own.filter((entry) => groupKey(entry.place));
    const groups = [...bucketBy(named.length ? named : own, (entry) => groupKey(entry.place)).values()];
    groups.sort((a, b) => b.length - a.length || groupKey(a[0].place).localeCompare(groupKey(b[0].place)));
    places.set(key, groups[0][0].place);
  }
  return entries.map((entry) => ({ ...entry, place: places.get(placeKey(entry.place)) ?? entry.place }));
}

/**
 * One row per item, unit and location. Closing is the opening balance rolled
 * forward through every line; it is compared with the balance the stock ledger
 * gives for that day elsewhere, and never replaced by it.
 */
export function reportRows(companyId: number, data: Pick<CompanyReportData, "opening" | "lines">): ReportRow[] {
  const seen = new Set<string>();
  for (const line of data.lines) {
    if (seen.has(`${line.direction}:${line.sourceKey}`)) throw new Error("STOCK_REPORT_DUPLICATE_LINE");
    seen.add(`${line.direction}:${line.sourceKey}`);
  }
  const opening = bucketBy(data.opening, (entry) => placeKey(entry.place));
  const lines = bucketBy(data.lines, (line) => placeKey(line.place));
  return [...new Set([...opening.keys(), ...lines.keys()])].map((key) => {
    const own = lines.get(key) ?? [];
    const of = (direction: ReportDirection) => addAmounts(own.filter((line) => line.direction === direction));
    const start = addAmounts((opening.get(key) ?? []).map((entry) => entry.amount));
    const inwards = of("inwards");
    const outwards = of("outwards");
    const internalIn = of("internalIn");
    const internalOut = of("internalOut");
    const adjustments = of("adjustments");
    const roll = (field: keyof ReportAmount) =>
      start[field]
        .plus(inwards[field])
        .plus(internalIn[field])
        .minus(outwards[field])
        .minus(internalOut[field])
        .plus(adjustments[field]);
    return {
      companyId,
      place: opening.get(key)?.[0].place ?? own[0].place,
      opening: start,
      inwards,
      outwards,
      internalIn,
      internalOut,
      adjustments,
      closing: { quantity: roll("quantity"), value: roll("value") },
      sales: addSales(own.flatMap((line) => line.sales ?? [])),
    };
  });
}

type AmountField = ReportDirection | "opening" | "closing";

const flow = (rows: readonly ReportRow[], fields: readonly AmountField[]): StockFlow =>
  amountFlow(rows.flatMap((row) => fields.map((field) => ({ uom: row.place.uom, ...row[field] }))));

/** A rate is only given when everything is counted in one unit. */
export function amountFlow(amounts: readonly (ReportAmount & { uom: string })[]): StockFlow {
  const quantities = sumByUnit(amounts);
  const value = sumMoney(amounts.map((amount) => amount.value));
  const single = quantities.length === 1 ? quantities[0].quantity : null;
  return {
    quantities,
    value: value.toFixed(),
    rate: single === null ? null : value.div(single).toDecimalPlaces(6).toFixed(),
  };
}

/** `perLocation` keeps transfers between selected locations; every other total leaves them out. */
export function totalRows(rows: readonly ReportRow[], perLocation = false): StockReportTotals {
  return {
    opening: flow(rows, ["opening"]),
    inwards: flow(rows, perLocation ? ["inwards", "internalIn"] : ["inwards"]),
    outwards: flow(rows, perLocation ? ["outwards", "internalOut"] : ["outwards"]),
    adjustments: flow(rows, ["adjustments"]),
    closing: flow(rows, ["closing"]),
    sales: totalSales(rows.map((row) => ({ uom: row.place.uom, sales: row.sales }))),
  };
}

const isNothing = (amount: ReportAmount) => amount.quantity.isZero() && amount.value.isZero();
const isAmount = (value: Decimal | null) => value === null || !value.isZero();

/** Items that had no stock, no movement and no sale in the period are not listed. */
export function hasActivity(row: ReportRow): boolean {
  const amounts = [
    row.opening,
    row.inwards,
    row.outwards,
    row.internalIn,
    row.internalOut,
    row.adjustments,
    row.closing,
  ];
  const { soldQuantity, returnedQuantity, grossSales, returns } = row.sales;
  return !amounts.every(isNothing) || [soldQuantity, returnedQuantity, grossSales, returns].some(isAmount);
}

export const itemKey = (companyId: number, place: ReportPlace) => `${companyId}:${place.itemKind}:${place.itemId}`;

/** Companies name their groups the same way ("AJ", "GCC"), so one name is one group across them. */
export const groupKey = (place: Pick<ReportPlace, "groupName">) => place.groupName.trim().toUpperCase();

export function groupReportRows(rows: readonly ReportRow[]): StockReportGroup[] {
  return [...bucketBy(rows, (row) => groupKey(row.place))]
    .map(([key, groupRows]) => ({
      key,
      name: groupRows[0].place.groupName.trim(),
      totals: totalRows(groupRows),
      items: [...bucketBy(groupRows, (row) => itemKey(row.companyId, row.place))]
        .map(([id, itemRows]) => {
          const { itemId, code, name, uom } = itemRows[0].place;
          return { key: id, companyId: itemRows[0].companyId, itemId, code, name, uom, totals: totalRows(itemRows) };
        })
        .sort((a, b) => a.code.localeCompare(b.code) || a.companyId - b.companyId || a.itemId - b.itemId),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function locationTotals(rows: readonly ReportRow[]): StockReportLocation[] {
  return [...bucketBy(rows, (row) => `${row.companyId}:${row.place.locationId ?? ""}`).values()]
    .map((bucket) => ({
      companyId: bucket[0].companyId,
      locationId: bucket[0].place.locationId,
      name: bucket[0].place.locationName,
      totals: totalRows(bucket, true),
    }))
    .sort((a, b) => a.companyId - b.companyId || a.name.localeCompare(b.name));
}

/** What the inwards and the outwards consist of; transfers inside the selection are named apart. */
export function lineCategories(lines: readonly ReportLine[], directions: readonly ReportDirection[]) {
  const chosen = lines.filter((line) => directions.includes(line.direction));
  return [...bucketBy(chosen, (line) => line.category)]
    .map(([category, bucket]): StockReportCategory => ({
      category,
      quantities: sumByUnit(bucket.map((line) => ({ uom: line.place.uom, quantity: line.quantity }))),
      value: addAmounts(bucket).value.toFixed(),
    }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

export const zeroAmount = (): ReportAmount => ({ quantity: new MoneyDecimal(0), value: new MoneyDecimal(0) });
