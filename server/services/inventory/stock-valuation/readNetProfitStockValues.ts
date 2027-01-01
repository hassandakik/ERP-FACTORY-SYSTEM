import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { sumMoney, toMoney } from "../../../lib/money";
import { companyStockValue } from "./stockValuation";

/** Identical stock valuation basis for the statement and workbook. */
export async function readNetProfitStockValues({
  companyId,
  startDate,
  endDate,
  ledgerStock,
}: {
  companyId: number;
  startDate: Date | null;
  endDate: Date | null;
  ledgerStock: boolean;
}) {
  // Opening and closing stock (wave 11): the one stock valuation
  // (stockValuation.ts, SUM(total_value), negative stock not subtracting).
  // With a period start the opening stock is the valuation as of the day
  // before it (replayed from the stored values), not the stock items'
  // opening master data, which is the opening of all time and says nothing
  // about a later period. Without one (all time) the master data is the
  // only opening there is. The closing stock is the valuation as of the
  // period end (live when the period runs to today or later).
  const isoDate = (date: Date) => date.toISOString().split("T")[0];
  const today = await companyBusinessDate(companyId);
  let openingStockValue = 0;
  if (!ledgerStock) {
    if (startDate) {
      const eve = new Date(startDate.getTime());
      eve.setUTCDate(eve.getUTCDate() - 1);
      openingStockValue = Number(await companyStockValue(db, companyId, isoDate(eve)));
    } else {
      const allStockItems = await storage.getAllStockItems(companyId);
      openingStockValue = sumMoney(allStockItems.map((item) => item.openingValue)).toNumber();
    }
  }
  const closingAsOf = endDate && isoDate(endDate) < today ? isoDate(endDate) : null;
  const closingStockExact = ledgerStock ? toMoney(0) : toMoney(await companyStockValue(db, companyId, closingAsOf));
  const closingStockValue = closingStockExact.toNumber();

  return { openingStockValue, closingStockValue };
}
