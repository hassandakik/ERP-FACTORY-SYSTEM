/**
 * stockSummaryLocationRoutes: LocationStockTransaction endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth } from "../../auth";
import { calculateHistoricalLocationInventory } from "../../services/helpers/inventoryHistoryHelpers";
import { computeLocationTransactionsOpening } from "./computeLocationTransactionsOpening";
import { collectLocationTransferAdjustmentRows, finite } from "./collectLocationTransferAdjustmentRows";
import { collectLocationSaleNoteOffloadRows } from "./collectLocationSaleNoteOffloadRows";

export function registerLocationStockTransactionRoutes(app: Express) {
  // Location transactions for a date range (used by "Show all months" feature)
  app.get("/api/locations/:locationId/stock-items/:stockItemId/transactions", requireAuth, async (req, res) => {
    try {
      const locationTransactionsOpeningResult = await computeLocationTransactionsOpening(req, res);
      if (locationTransactionsOpeningResult.done) return locationTransactionsOpeningResult.value;
      const { locationId, stockItemId, companyId, startDate, endDate, stockItem, location, openingRow } =
        locationTransactionsOpeningResult;
      const openingQty = finite(openingRow?.quantity);
      const openingValue = Math.max(finite(openingRow?.totalValue), 0);
      const storedOpeningRate = Math.max(finite(openingRow?.averageRate), 0);
      const resolveOpeningRate = () =>
        openingQty > 0 && openingValue > 0 ? openingValue / openingQty : storedOpeningRate;
      const openingRate = resolveOpeningRate();
      const locationTransferAdjustmentRowsResult = await collectLocationTransferAdjustmentRows({
        stockItemId,
        companyId,
        startDate,
        endDate,
        locationId,
      });
      const { txns } = locationTransferAdjustmentRowsResult;

      await collectLocationSaleNoteOffloadRows({
        stockItemId,
        companyId,
        locationId,
        startDate,
        endDate,
        txns,
      });

      // Sort by date (inward before outward on same date)
      txns.sort((a, b) => {
        const d = new Date(a.date).getTime() - new Date(b.date).getTime();
        if (d !== 0) return d;
        if (a.inwardQty > 0 && b.outwardQty > 0) return -1;
        if (a.outwardQty > 0 && b.inwardQty > 0) return 1;
        return 0;
      });

      let runQty = openingQty;
      let runValue = openingQty > 0 ? openingValue : 0;
      let rateMemory = openingRate;
      const out: TxOut[] = [];
      appendOpeningBalance(runQty, runValue, rateMemory, out, startDate);
      // Follow the same asset-value boundary as Inventory: total value is never
      // allowed to become negative. average rate is non-negative cost memory.
      for (const t of txns) {
        const resolveCurrentRate = () => (runQty > 0 && runValue > 0 ? runValue / runQty : rateMemory);
        const currentRate = resolveCurrentRate();
        const storedOutwardValue = Math.max(t.outwardValue, 0);
        const resolveCalculatedOutwardValue = () => (t.outwardQty > 0 ? t.outwardQty * Math.max(currentRate, 0) : 0);
        const calculatedOutwardValue = resolveCalculatedOutwardValue();
        const resolveOutwardValue = () => (storedOutwardValue > 0 ? storedOutwardValue : calculatedOutwardValue);
        const outwardValue = resolveOutwardValue();
        const resolveOutwardRate = () => (t.outwardQty > 0 ? outwardValue / t.outwardQty : 0);
        const outwardRate = resolveOutwardRate();
        const nextQty = runQty + t.inwardQty - t.outwardQty;
        const unboundedValue = runValue + Math.max(t.inwardValue, 0) - outwardValue;
        const resolveNextValue = () => (nextQty > 0 ? Math.max(unboundedValue, 0) : 0);
        const nextValue = resolveNextValue();
        runQty = nextQty;
        runValue = nextValue;
        if (runQty > 0 && runValue > 0) rateMemory = runValue / runQty;
        else if (t.inwardRate > 0) rateMemory = Math.max(t.inwardRate, 0);
        else if (outwardRate > 0) rateMemory = Math.max(outwardRate, 0);
        const resolveClosingRate = () => (runQty > 0 && runValue > 0 ? runValue / runQty : Math.max(rateMemory, 0));
        const closingRate = resolveClosingRate();
        out.push({
          ...t,
          outwardRate,
          outwardValue,
          closingQty: runQty,
          closingRate,
          closingValue: runValue,
        });
      }
      // Re-anchor the period close to the exact Inventory snapshot. This is what
      // the Inventory page uses, so both the Closing KPI and the last Closing
      // columns now agree with Inventory instead of exposing voucher drift.
      const historicalClosing = await calculateHistoricalLocationInventory(locationId, companyId, endDate);
      const closingRow = historicalClosing.find((row) => row.stockItemId === stockItemId);
      const authoritativeClosingQty = finite(closingRow?.quantity);
      const authoritativeClosingValue = Math.max(finite(closingRow?.totalValue), 0);
      const storedClosingRate = Math.max(finite(closingRow?.averageRate), 0);
      const totals = calculateMovementTotals(
        authoritativeClosingQty,
        authoritativeClosingValue,
        storedClosingRate,
        out
      );

      res.json({ stockItem, location, startDate, endDate, transactions: out, totals });
    } catch (error: unknown) {
      logger.error("Location stock item transactions range error:", { error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function calculateMovementTotals(
  authoritativeClosingQty: number,
  authoritativeClosingValue: number,
  storedClosingRate: number,
  out: TxOut[]
) {
  const authoritativeClosingRate =
    authoritativeClosingQty > 0 && authoritativeClosingValue > 0
      ? authoritativeClosingValue / authoritativeClosingQty
      : storedClosingRate;

  if (out.length > 0) {
    const lastTx = out[out.length - 1];
    lastTx.closingQty = authoritativeClosingQty;
    lastTx.closingValue = authoritativeClosingValue;
    lastTx.closingRate = authoritativeClosingRate;
  }

  const nonOpening = out.filter((t) => !t.isOpeningBalance);
  const totals = {
    inwardQty: nonOpening.reduce((s, t) => s + t.inwardQty, 0),
    inwardValue: nonOpening.reduce((s, t) => s + t.inwardValue, 0),
    outwardQty: nonOpening.reduce((s, t) => s + t.outwardQty, 0),
    outwardValue: nonOpening.reduce((s, t) => s + t.outwardValue, 0),
    closingQty: authoritativeClosingQty,
    closingRate: authoritativeClosingRate,
    closingValue: authoritativeClosingValue,
    inwardRate: 0,
    outwardRate: 0,
  };
  totals.inwardRate = totals.inwardQty > 0 ? totals.inwardValue / totals.inwardQty : 0;
  totals.outwardRate = totals.outwardQty > 0 ? totals.outwardValue / totals.outwardQty : 0;
  return totals;
}

function appendOpeningBalance(runQty: number, runValue: number, rateMemory: number, out: TxOut[], startDate: string) {
  if (runQty !== 0 || runValue > 0 || rateMemory > 0) {
    out.push({
      date: startDate,
      particulars: "Opening Balance",
      vchType: "",
      voucherId: 0,
      inwardQty: runQty,
      inwardRate: rateMemory,
      inwardValue: runValue,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      closingQty: runQty,
      closingRate: rateMemory,
      closingValue: runValue,
      isOpeningBalance: true,
    });
  }
}

type TxRaw = {
  date: string;
  particulars: string;
  vchType: string;
  voucherId: number;
  poId?: number;
  inwardQty: number;
  inwardRate: number;
  inwardValue: number;
  outwardQty: number;
  outwardRate: number;
  outwardValue: number;
  isPOS?: boolean;
  posSellingRate?: number;
  posSellingValue?: number;
};

type TxOut = TxRaw & {
  closingQty: number;
  closingRate: number;
  closingValue: number;
  isOpeningBalance?: boolean;
};
