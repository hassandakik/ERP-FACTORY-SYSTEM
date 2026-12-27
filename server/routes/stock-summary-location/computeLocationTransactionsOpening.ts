// Extracted from ./transactions.ts
import { storage } from "../../storage";
import { calculateHistoricalLocationInventory } from "../../services/helpers/inventoryHistoryHelpers";
import type { Request, Response } from "express";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

function dayBefore(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function computeLocationTransactionsOpening(req: Request, res: Response) {
  const locationId = Number.parseInt(req.params.locationId, 10);
  const stockItemId = Number.parseInt(req.params.stockItemId, 10);
  const companyId = req.session.currentCompanyId;
  const startDate = (req.query.startDate as string) || "";
  const endDate = (req.query.endDate as string) || "";

  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  if (!startDate || !endDate)
    return { done: true as const, value: res.status(400).json({ message: "startDate and endDate are required" }) };

  const stockItem = await storage.getStockItemById(stockItemId);
  if (!stockItem) return { done: true as const, value: res.status(404).json({ message: "Stock item not found" }) };

  const location = await storage.getLocationById(locationId);
  if (!location) return { done: true as const, value: res.status(404).json({ message: "Location not found" }) };

  // Inventory is the source of truth for valuation. Reconstruct the opening
  // from the live inventory ledger instead of re-deriving it from an incomplete
  // subset of vouchers. The old voucher-only opening could become negative even
  // while Location Inventory held a valid positive quantity/value.
  const historicalOpening = await calculateHistoricalLocationInventory(locationId, companyId, dayBefore(startDate));
  const openingRow = historicalOpening.find((row) => row.stockItemId === stockItemId);
  return {
    done: false as const,
    locationId,
    stockItemId,
    companyId,
    startDate,
    endDate,
    stockItem,
    location,
    openingRow,
  };
}
