// Extracted from ./location-imports.ts
import type { Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { storage } from "../../storage";
import { privilegedConcurrencyLimit, privilegedRequestBudget } from "../../middleware/privilegedEndpointSecurity";
import { z } from "zod";
import { emptyQuery, stringParam, type RequestSchemas } from "../../lib/validateRequest";
import {
  assertNoInventoryCutoverTx,
  sendInventoryCutoverRefusal,
} from "../../services/accounting/perpetualInventory/cutoverRefusal";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export const locationImportBudget = privilegedRequestBudget({
  maxBodyBytes: 1024 * 1024,
  maxCollectionItems: 2_000,
});
export function importSummary(results: {
  created: unknown[];
  updated: unknown[];
  skipped: unknown[];
  errors: unknown[];
}) {
  return `Import completed: ${results.created.length} created, ${results.updated.length} updated, ${results.skipped.length} skipped, ${results.errors.length} errors`;
}

export const locationImportConcurrency = privilegedConcurrencyLimit({ scope: "location-import" });

// The handlers keep their own "Invalid location ID" check on the parsed :locationId.
const locationParams = z.strictObject({ locationId: stringParam });
const amount = z.union([z.number(), z.string()]);

// updateCostPricesByBarcode reports an unparseable cost price per row.
export const importCostPricesInput = {
  params: locationParams,
  query: emptyQuery,
  body: z.strictObject({ updates: z.array(z.strictObject({ barcode: z.string(), costPrice: amount })) }),
} satisfies RequestSchemas;

// planLocationImport answers an unknown importKind with its own refusal.
export const importInventoryInput = {
  params: locationParams,
  query: emptyQuery,
  body: z.strictObject({
    importKind: z.string().optional(),
    items: z.array(
      z.strictObject({
        // A row without a barcode is reported in results.errors, not refused.
        Item_barcode: z.string().optional(),
        stockGroupCode: z.string().optional(),
        quantity: amount,
        rate: amount.optional(),
        value: amount.optional(),
        code: z.union([z.string(), z.number()]).optional(),
      })
    ),
  }),
} satisfies RequestSchemas;

/** Update cost prices by barcode for a location. */
export async function handleImportCostPrices(req: Request, res: Response) {
  try {
    const locationId = parseInt(req.params.locationId);
    if (isNaN(locationId)) {
      return res.status(400).json(apiError("INVALID_LOCATION_ID"));
    }

    if (!req.session.currentCompanyId) {
      return sendNoCompanySelected(res);
    }

    const location = await storage.getLocationById(locationId);
    if (!location) {
      return res.status(404).json({ message: "Location not found" });
    }

    if (location.companyId !== req.session.currentCompanyId) {
      return res.status(403).json({
        message: "Access denied: Location belongs to a different company",
      });
    }

    const { updates } = req.body;
    if (!Array.isArray(updates)) {
      return res.status(400).json({ message: "Updates must be an array" });
    }

    // Wave 11: the import overwrites stock values with no journal, so it is
    // refused once the company's perpetual-inventory cut-over is applied.
    await assertNoInventoryCutoverTx(db, req.session.currentCompanyId, "cost-price-import");
    const result = await storage.updateCostPricesByBarcode(locationId, req.session.currentCompanyId, updates, {
      userId: String(req.session.userId ?? "unknown"),
      username: req.session.username || String(req.session.userId ?? "unknown"),
    });
    res.json(result);
  } catch (error: unknown) {
    if (sendInventoryCutoverRefusal(res, error)) return;
    logger.error("Error updating cost prices:", { error: error });
    sendHttpError(res, error);
  }
}
