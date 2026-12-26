// Extracted from ./offloadRoutes.ts to keep that module under the source-size cap.
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import type { Express } from "express";
import { logger } from "../../lib/logger";
import { desc, eq } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireRole } from "../../auth";
import { parseMoneyInput } from "../../lib/money";
import { assertActiveCompanyAccess, sendCompanyAccessError } from "../../security/companyAccessBoundary";
import { containers } from "@shared/schema";
import { registerOffloadOptionalToggle } from "./registerOffloadOptionalToggle";

export function registerOffloadDiagnosticsRoutes(app: Express) {
  registerOffloadOptionalToggle(app);

  // Container Offload Diagnostics - Analyze PO line items for potential issues
  app.get(
    "/api/containers/:id/offload-diagnostics",
    requireAuth,
    requireRole("Admin", "Developer", "Owner"),
    async (req, res) => {
      try {
        const containerId = parseInt(req.params.id);
        if (isNaN(containerId)) {
          return res.status(400).json({ message: "Invalid container ID" });
        }

        const access = await assertActiveCompanyAccess(req);
        const companyId = access.activeCompanyId;

        // Get container
        const container = await storage.getContainerById(containerId);
        if (!container || container.companyId !== companyId) {
          return res.status(404).json({ message: "Container not found" });
        }

        // Get all POs for this container
        const pos = await storage.getPurchaseOrdersByContainer(containerId);

        const { duplicateCheck, lineItemDetails } = compareLineItems(); // stockItemId -> [lineItemIds]
        let totalQuantity = 0;
        let invalidLineItems = 0;
        let blankQuantities = 0;

        for (const po of pos) {
          const lineItems = await storage.getLineItemsByPO(po.id);

          for (const item of lineItems) {
            const issues: string[] = [];
            const quantityParsed = parseMoneyInput(item.quantity)?.toNumber() ?? NaN;

            // Check for issues
            if (!item.stockItemId || item.stockItemId === 0) {
              issues.push("No stock item assigned");
              invalidLineItems++;
            }
            const updateIssues = () => {
              if (isNaN(quantityParsed) || item.quantity === "" || item.quantity === null) {
                issues.push("Blank or invalid quantity");
                blankQuantities++;
              } else if (quantityParsed <= 0) {
                issues.push("Zero or negative quantity");
              } else {
                totalQuantity += quantityParsed;
              }
            };
            updateIssues();
            // Track for duplicate detection
            const updateIds = () => {
              if (item.stockItemId && item.stockItemId !== 0) {
                const key = `${po.id}-${item.stockItemId}`;
                const ids = duplicateCheck.get(key);
                if (ids) ids.push(item.id);
                else duplicateCheck.set(key, [item.id]);
              }
            };
            updateIds();

            // Get stock item details
            let stockItemCode: string | null = null;
            let stockItemName: string | null = null;
            if (item.stockItemId) {
              const stockItem = await storage.getStockItemById(item.stockItemId);
              const applyStock = () => {
                if (stockItem) {
                  stockItemCode = stockItem.code;
                  stockItemName = stockItem.name;
                }
              };
              applyStock();
            }
            const buildLineDetailsEntry = () => ({
              poId: po.id,
              poNumber: po.poNumber || `PO-${po.id}`,
              lineItemId: item.id,
              stockItemId: item.stockItemId,
              stockItemCode,
              stockItemName,
              quantity: item.quantity,
              quantityParsed: parseQuantity(quantityParsed),
              rate: item.rate,
              isValid: issues.length === 0,
              issues,
            });
            lineItemDetails.push(buildLineDetailsEntry());
          }
        }

        // Check for duplicates
        const initializeDiagnostics = () => {
          const duplicates: Array<{ stockItemId: number; poId: number; lineItemIds: number[] }> = [];
          for (const [key, lineItemIds] of Array.from(duplicateCheck.entries())) {
            if (lineItemIds.length > 1) {
              const [poId, stockItemId] = key.split("-").map(Number);
              duplicates.push({ stockItemId, poId, lineItemIds });

              // Mark duplicates in lineItemDetails
              for (const detail of lineItemDetails) {
                if (lineItemIds.includes(detail.lineItemId)) {
                  detail.issues.push(`Duplicate: ${lineItemIds.length} entries for same stock item in same PO`);
                  detail.isValid = false;
                }
              }
            }
          }

          // Check existing inventory for pre-sales
          const inventoryWarnings: Array<{
            stockItemId: number;
            stockItemCode: string;
            currentQty: number;
            incomingQty: number;
            resultQty: number;
          }> = [];

          // Group by stock item
          const stockItemTotals = new Map<number, number>();
          for (const item of lineItemDetails) {
            if (item.stockItemId && item.isValid) {
              stockItemTotals.set(item.stockItemId, (stockItemTotals.get(item.stockItemId) || 0) + item.quantityParsed);
            }
          }
          return { duplicates, inventoryWarnings };
        };
        const { duplicates, inventoryWarnings } = initializeDiagnostics();

        res.json({
          containerId,
          containerNumber: container.containerNumber,
          containerStatus: container.status,
          poCount: pos.length,
          lineItemCount: lineItemDetails.length,
          totalQuantity,
          invalidLineItems,
          blankQuantities,
          duplicateCount: duplicates.length,
          duplicates,
          lineItems: lineItemDetails,
          inventoryWarnings,
          hasIssues: resolveHasIssues(invalidLineItems, blankQuantities, duplicates),
          summary: {
            valid: lineItemDetails.filter((i) => i.isValid).length,
            invalid: lineItemDetails.filter((i) => !i.isValid).length,
          },
        });
      } catch (error: unknown) {
        logger.error("Container offload diagnostics error:", { error: error });
        return sendCompanyAccessError(res, error);
      }
    }
  );

  // Get all containers for diagnostics selection
  app.get("/api/admin/containers-for-diagnostics", requireAuth, requireRole("Admin"), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      const allContainers = await db
        .select({
          id: containers.id,
          containerNumber: containers.containerNumber,
          status: containers.status,
          itemsTotal: containers.itemsTotal,
        })
        .from(containers)
        .where(eq(containers.companyId, companyId))
        .orderBy(desc(containers.id));

      res.json(allContainers);
    } catch (error: unknown) {
      logger.error("Get containers for diagnostics error:", { error: error });
      return sendCompanyAccessError(res, error);
    }
  });
}

function buildLineItemDetails(): {
  poId: number;
  poNumber: string;
  lineItemId: number;
  stockItemId: number | null;
  stockItemCode: string | null;
  stockItemName: string | null;
  quantity: string;
  quantityParsed: number;
  rate: string;
  isValid: boolean;
  issues: string[];
}[] {
  return [];
}

function compareLineItems() {
  const lineItemDetails: Array<{
    poId: number;
    poNumber: string;
    lineItemId: number;
    stockItemId: number | null;
    stockItemCode: string | null;
    stockItemName: string | null;
    quantity: string;
    quantityParsed: number;
    rate: string;
    isValid: boolean;
    issues: string[];
  }> = buildLineItemDetails();

  const duplicateCheck = new Map<string, number[]>();
  return { duplicateCheck, lineItemDetails };
}

function resolveHasIssues(
  invalidLineItems: number,
  blankQuantities: number,
  duplicates: Array<{ stockItemId: number; poId: number; lineItemIds: number[] }>
) {
  return invalidLineItems > 0 || blankQuantities > 0 || duplicates.length > 0;
}

function parseQuantity(quantityParsed: number) {
  return isNaN(quantityParsed) ? 0 : quantityParsed;
}
