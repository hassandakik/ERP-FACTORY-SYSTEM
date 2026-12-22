import type { Request, Response } from "express";
import { storage } from "../../storage";
import { requiresExplicitImportCurrency } from "../import/poImportCurrency";
// The AI draft takes its currency from the sheet and defaults to USD. For
// a USD-base / ZMW-display company the reviewer must confirm USD or ZMW
// explicitly, so Kwacha prices can never be booked as dollars by default.
export async function validatePurchaseImport(req: Request, res: Response, companyId: number) {
  const { poNumber, containerNumber, currency, supplierId, lines } = req.body;
  if (requiresExplicitImportCurrency(await storage.getCompanyById(companyId))) {
    const confirmedCurrency = String(currency || "").toUpperCase();
    if (req.body.currencyConfirmed !== true || (confirmedCurrency !== "USD" && confirmedCurrency !== "ZMW")) {
      return {
        value: res.status(409).json({
          code: "PO_IMPORT_CURRENCY_UNCONFIRMED",
          message: "Confirm whether this purchase is in USD or Kwacha (ZMW) before importing it for this company.",
        }),
      };
    }
  }

  if (!poNumber) return { value: res.status(400).json({ message: "PO number is required" }) };
  if (!containerNumber) return { value: res.status(400).json({ message: "Container number is required" }) };
  if (!supplierId) return { value: res.status(400).json({ message: "Supplier is required" }) };
  if (!lines?.length) return { value: res.status(400).json({ message: "At least one line item is required" }) };
  return null;
}
