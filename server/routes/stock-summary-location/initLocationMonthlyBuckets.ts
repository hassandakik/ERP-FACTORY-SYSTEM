// Extracted from ./monthly-summary.ts
import { storage } from "../../storage";
import { MoneyDecimal } from "../../lib/money";
import type { Request, Response } from "express";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export async function initLocationMonthlyBuckets(req: Request, res: Response) {
  const locationId = parseInt(req.params.locationId);
  const stockItemId = parseInt(req.params.stockItemId);
  const year =
    parseInt(req.query.year as string) ||
    (req.query.startDate ? new Date(req.query.startDate as string).getFullYear() : new Date().getFullYear());
  const companyId = req.session.currentCompanyId;

  if (!companyId) {
    return { done: true as const, value: sendNoCompanySelected(res) };
  }

  // Get the stock item and location info
  const stockItem = await storage.getStockItemById(stockItemId);
  if (!stockItem || stockItem.companyId !== companyId) {
    return { done: true as const, value: res.status(404).json({ message: "Stock item not found" }) };
  }

  const location = await storage.getLocationById(locationId);
  if (!location || location.companyId !== companyId) {
    return { done: true as const, value: res.status(404).json({ message: "Location not found" }) };
  }

  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  // Initialize monthly buckets
  // Quantities and values stay exact and become numbers only in the response.
  const ZERO = new MoneyDecimal(0);
  return { done: false as const, locationId, stockItemId, year, companyId, stockItem, location, monthNames, ZERO };
}
