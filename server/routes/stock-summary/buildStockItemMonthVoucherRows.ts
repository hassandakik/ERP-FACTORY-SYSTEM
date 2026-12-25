// Extracted from ./stockSummaryRoutes.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";
import { storage } from "../../storage";
import { sumMoney, toMoney } from "../../lib/money";
import { ZERO } from "./registerStockItemMonthlySummaryRoutes";
import { loadStockItemMonthOpening } from "./loadStockItemMonthOpening";
import { collectStockItemMonthMovementRows } from "./collectStockItemMonthMovementRows";

/** The current name of each location whose sale line did not save one. */
function saleLocationNamesOf(sales: { locationName: string | null; locationId: number | null }[]) {
  return storage.getLocationNamesByIds(sales.map((sale) => (sale.locationName ? null : sale.locationId)));
}

export async function buildStockItemMonthVoucherRows(req: Request, res: Response) {
  const stockItemMonthOpeningResult = await loadStockItemMonthOpening(req, res);
  if (stockItemMonthOpeningResult.done) return stockItemMonthOpeningResult.value;
  const {
    stockItemId,
    year,
    month,
    companyId,
    stockItem,
    monthStartStr,
    openingQty,
    openingValue,
    opening,
    transactions,
  } = stockItemMonthOpeningResult;

  const stockItemMonthMovementRowsResult = await collectStockItemMonthMovementRows({
    stockItemId,
    companyId,
    year,
    month,
    transactions,
  });
  const { salesData } = stockItemMonthMovementRowsResult;

  // Each sales item for this stock item gets its own row (not grouped)
  // Store selling price separately, use cost for balance calculations
  const saleLocationNames = await saleLocationNamesOf(salesData);
  for (const item of salesData) {
    const locName = item.locationName || (item.locationId && saleLocationNames.get(item.locationId)) || "Cash";
    const qty = toMoney(item.quantity).toNumber();
    const sellingRate = toMoney(item.sellingPrice).toNumber();
    const totalSalesValue = toMoney(item.totalSales).toNumber();

    transactions.push({
      date: item.voucherDate,
      particulars: locName,
      vchType: `POS - ${locName}`,
      voucherId: item.voucherId,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: qty,
      outwardRate: 0, // Will be set to weighted avg cost in running balance loop
      outwardValue: 0, // Will be set to weighted avg cost in running balance loop
      isPOS: true,
      posSellingRate: sellingRate,
      posSellingValue: totalSalesValue,
    });
  }

  // Sort transactions by date
  transactions.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // START running balance from OPENING BALANCE (not zero!)
  let runningQty = openingQty;
  let runningValue = openingValue;

  // Build final transaction list with Opening Balance row first
  const transactionsWithBalance: Array<{
    date: string;
    particulars: string;
    vchType: string;
    voucherId: number;
    inwardQty: number;
    inwardRate: number;
    inwardValue: number;
    outwardQty: number;
    outwardRate: number;
    outwardValue: number;
    closingQty: number;
    closingRate: number;
    closingValue: number;
    isOpeningBalance?: boolean;
  }> = [];

  // Add Opening Balance row (only if there's a prior balance or prior transactions)
  // Per Tally's format: Opening Balance shows values in CLOSING columns only, not Inwards/Outwards
  if (!openingQty.isZero() || !openingValue.isZero()) {
    transactionsWithBalance.push({
      date: monthStartStr,
      particulars: "Opening Balance",
      vchType: "",
      voucherId: 0,
      inwardQty: 0, // Tally shows nothing in Inwards for opening
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      closingQty: opening.qty, // Only Closing columns show values
      closingRate: opening.rate,
      closingValue: opening.value,
      isOpeningBalance: true,
    });
  }

  // Calculate running balance for each transaction
  // Using weighted average cost method: outward items are valued at the current average rate for closing balance
  // POS transactions have SEPARATE posSellingRate/posSellingValue fields for display

  for (const t of transactions) {
    // Calculate current weighted average rate BEFORE processing this transaction
    const resolveCurrentAvgRate = () => (runningQty.gt(0) ? runningValue.div(runningQty) : ZERO);
    const currentAvgRate = resolveCurrentAvgRate();
    const outwardQty = toMoney(t.outwardQty);
    // Update running quantity
    runningQty = runningQty.plus(toMoney(t.inwardQty)).minus(outwardQty);

    // For value:
    // - Inward: add the actual transaction value (brings in inventory at transaction's rate)
    // - Outward: deduct at the CURRENT weighted average rate (not the stored transaction rate)
    // This ensures closing value = closingQty × closingRate (consistency)
    const actualOutwardCost = outwardQty.times(currentAvgRate);
    runningValue = runningValue.plus(toMoney(t.inwardValue)).minus(actualOutwardCost);

    // Weighted average rate after this transaction
    const avgClosingRate = runningQty.gt(0) ? runningValue.div(runningQty) : ZERO;

    // ALL outward transactions use weighted average cost for rate/value
    const displayOutwardRate = outwardQty.isZero() ? 0 : currentAvgRate.toNumber();
    const displayOutwardValue = outwardQty.isZero() ? 0 : actualOutwardCost.toNumber();

    transactionsWithBalance.push({
      ...t,
      outwardRate: displayOutwardRate,
      outwardValue: displayOutwardValue,
      closingQty: runningQty.toNumber(),
      closingRate: avgClosingRate.toNumber(),
      closingValue: runningValue.toNumber(),
    });
  }

  // Calculate totals from processed transactions (all now using cost basis)
  const processedTransactions = transactionsWithBalance.filter((t) => !t.isOpeningBalance);
  const inwardQtyTotal = sumMoney(processedTransactions.map((t) => t.inwardQty));
  const inwardValueTotal = sumMoney(processedTransactions.map((t) => t.inwardValue));
  const outwardQtyTotal = sumMoney(processedTransactions.map((t) => t.outwardQty));
  const outwardValueTotal = sumMoney(processedTransactions.map((t) => t.outwardValue));
  // Closing totals should be the FINAL running balance (same as last row)
  const resolveTotals = () => ({
    inwardQty: inwardQtyTotal.toNumber(),
    inwardRate: inwardQtyTotal.gt(0) ? inwardValueTotal.div(inwardQtyTotal).toNumber() : 0,
    inwardValue: inwardValueTotal.toNumber(),
    outwardQty: outwardQtyTotal.toNumber(),
    outwardRate: outwardQtyTotal.gt(0) ? outwardValueTotal.div(outwardQtyTotal).toNumber() : 0,
    outwardValue: outwardValueTotal.toNumber(),
    closingQty: runningQty.toNumber(),
    closingRate: runningQty.gt(0) ? runningValue.div(runningQty).toNumber() : 0,
    closingValue: runningValue.toNumber(),
  });
  const totals = resolveTotals();
  return { done: false as const, month, opening, stockItem, totals, transactionsWithBalance, year };
}
