/**
 * inventoryMovementRoutes: LocationImport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireRole, checkPOSLocation } from "../../auth";
import { privilegedMutationRateLimit } from "../../middleware/privilegedEndpointSecurity";
import { findImportedStock, matchStockGroup } from "./locationImportStock";
import { validateRequest } from "../../lib/validateRequest";
import { sendInventoryCutoverRefusal } from "../../services/accounting/perpetualInventory/cutoverRefusal";
import {
  applyPostedLocationImport,
  planLocationImport,
  type PostedImportRow,
} from "../../services/inventory-movement/locationImportJournal";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { offlineEdgeText } from "../../i18n/offlineEdgeMessages";
import {
  importLocationInventoryOnLan,
  lanCanImportInventory,
} from "../../services/inventory/locationImportOfflineCapture";
import {
  handleImportCostPrices,
  importCostPricesInput,
  importInventoryInput,
  importSummary,
  locationImportBudget,
  locationImportConcurrency,
} from "./location-importsHelpers";
import { apiError } from "@shared/i18n/serverMessages";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerLocationImportRoutes(app: Express) {
  // Update cost prices by barcode for a location
  app.post(
    "/api/locations/:locationId/import-cost-prices",
    requireAuth,
    // Phase 19 C (I2): Admin/Owner (Developer passes).
    requireRole("Admin", "Owner"),
    checkPOSLocation,
    privilegedMutationRateLimit,
    locationImportBudget,
    locationImportConcurrency,
    validateRequest(importCostPricesInput),
    (req, res) => handleImportCostPrices(req, res)
  );

  // Bulk import inventory for a location
  app.post(
    "/api/locations/:locationId/import-inventory",
    requireAuth,
    checkPOSLocation,
    privilegedMutationRateLimit,
    locationImportBudget,
    locationImportConcurrency,
    validateRequest(importInventoryInput),
    async (req, res) => {
      try {
        const locationId = parseInt(req.params.locationId);
        if (isNaN(locationId)) {
          return res.status(400).json(apiError("INVALID_LOCATION_ID"));
        }

        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }

        // Validate location exists and belongs to current company
        const location = await storage.getLocationById(locationId);
        if (!location) {
          return res.status(404).json({ message: "Location not found" });
        }

        if (location.companyId !== companyId) {
          return res.status(403).json({
            message: "Access denied: Location belongs to a different company",
          });
        }

        const { items } = req.body;
        if (!Array.isArray(items)) {
          return res.status(400).json({ message: "Items must be an array" });
        }

        // Wave 11: after the perpetual-inventory cut-over the import is posted,
        // so it must be labelled (see locationImportJournal).
        const importPlan = await planLocationImport(db, {
          companyId: companyId,
          importKind: req.body.importKind,
          role: req.user?.role,
        });
        if ("refusal" in importPlan) return res.status(importPlan.refusal.status).json(importPlan.refusal.body);

        // Factory LAN server: each row becomes a recorded quantity change (plan batch 3).
        if (isPhase9LanPrimary()) {
          if (!(await lanCanImportInventory(req, companyId))) {
            return res.status(403).json({
              code: "EDGE_INVENTORY_IMPORT_NEEDS_ADJUST_RIGHT",
              message: offlineEdgeText("inventoryImportNeedsAdjustRight", req.headers["accept-language"]),
            });
          }
          const offline = await importLocationInventoryOnLan(req, {
            companyId: companyId,
            location: { id: location.id, name: location.name },
            items,
          });
          return res.json({ message: importSummary(offline), results: offline });
        }
        const postedRows: PostedImportRow[] = [];

        // Get all stock items and stock groups for code matching
        const allStockItems = await storage.getAllStockItems(companyId);
        const allStockGroups = await storage.getAllStockGroups(companyId);

        const results = {
          created: [] as { code: unknown; itemName: string; quantity: number }[],
          updated: [] as { code: unknown; itemName: string; addedQuantity: number; newQuantity: number }[],
          skipped: [],
          errors: [] as { code?: unknown; reason?: string; error?: string }[],
        };

        // Per-session barcode registry: once a barcode resolves to an item it
        // ALWAYS resolves to that same item for the rest of this import run.
        // This prevents the same barcode from ever mapping to more than one product.
        const barcodeItemMap = new Map();

        const importLocationItems = async () => {
          for (const item of items) {
            try {
              const barcodeKey = item.Item_barcode.trim().toLowerCase();
              let stockItem = await findImportedStock(item, companyId, allStockItems, barcodeItemMap, barcodeKey);
              if (!stockItem) {
                const stockGroupId = matchStockGroup(allStockGroups, item);

                // Require valid stock group - reject if none found
                if (!stockGroupId) {
                  results.errors.push({
                    code: item.Item_barcode,
                    reason: `No matching stock group found for code prefix. Please create stock item "${item.Item_barcode}" manually with a valid stock group first.`,
                  });
                  continue;
                }

                // Create the stock item
                const newStockItem = await storage.createStockItem({
                  companyId: companyId,
                  code: item.Item_barcode,
                  name: item.Item_barcode, // Use Item_barcode as name if not provided
                  uom: "PCS", // Default unit
                  stockGroupId: stockGroupId,
                  active: true,
                });

                stockItem = newStockItem;
                allStockItems.push(newStockItem); // Add to cache for subsequent rows
                barcodeItemMap.set(barcodeKey, newStockItem); // lock barcode in session registry
              }

              const quantity = toMoney(item.quantity).toNumber();
              const rate = toMoney(item.rate).toNumber();
              const value = importedValue(item.value, quantity, rate);

              if (importPlan.posted) {
                // Applied below in one transaction with its journal.
                postedRows.push({ code: item.Item_barcode, stockItem, quantity, rate, value });
                continue;
              }

              // Check if inventory already exists for this item at this location
              const existingInventory = await storage.getLocationInventory(companyId, locationId);
              const existing = existingInventory.find((inv) => inv.stockItemId === stockItem.id);

              if (existing) {
                // Update existing inventory - add to existing quantities
                const newQuantity = toMoney(existing.quantity).plus(quantity).toNumber();
                const newTotalValue = toMoney(existing.totalValue).plus(value).toNumber();
                const newAverageRate = importAverageRate(newQuantity, newTotalValue);

                await storage.updateInventory(
                  locationId,
                  stockItem.id,
                  newQuantity.toString(),
                  newAverageRate.toString(),
                  newTotalValue.toString()
                );

                results.updated.push({
                  code: item.Item_barcode,
                  itemName: stockItem.name,
                  addedQuantity: quantity,
                  newQuantity: newQuantity,
                });
              } else {
                // Create new inventory record
                await storage.updateInventory(
                  locationId,
                  stockItem.id,
                  quantity.toString(),
                  rate.toString(),
                  value.toString()
                );

                results.created.push({
                  code: item.Item_barcode,
                  itemName: stockItem.name,
                  quantity: quantity,
                });
              }
            } catch (error: unknown) {
              results.errors.push({
                code: item.code,
                error: getErrorMessage(error),
              });
            }
          }

          if (importPlan.posted && postedRows.length > 0) {
            const applied = await applyPostedLocationImport({
              companyId: companyId,
              locationId,
              plan: importPlan,
              rows: postedRows,
              actor: { userId: getSessionUserId(req), username: req.session.username || "unknown" },
            });
            results.created.push(...applied.created);
            results.updated.push(...applied.updated);
          }
        };
        await importLocationItems();

        res.json({ message: importSummary(results), results });
      } catch (error: unknown) {
        if (sendInventoryCutoverRefusal(res, error)) return;
        sendHttpError(res, error);
      }
    }
  );
}

function importedValue(value: string | number | undefined, quantity: number, rate: number) {
  return parseMoneyInput(value || (quantity * rate).toString())?.toNumber() ?? NaN;
}

function importAverageRate(quantity: number, total: number) {
  return quantity > 0 ? total / quantity : 0;
}
