import { replyToPermissionContextError } from "../../lib/permissionContextReply";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { NextFunction, Request, Response } from "express";

import { checkPOSLocation, requireAuth } from "../../auth";
import { db } from "../../db";
import { hydrateSessionNamedPermissions } from "../../services/security/namedPermissionService";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { requireErpFinancialReportAccess } from "../../services/security/filterReportReadAccess";
import { storage } from "../../storage";
import { canonicalId } from "../../lib/canonicalId";

const POS_INVENTORY_COST_PERMISSION = "inventory.cost.view";

const INVENTORY_COST_KEYS = new Set([
  "averageRate",
  "totalValue",
  "costPrice",
  "totalCost",
  "inventoryCost",
  "rate",
  "value",
  "openingRate",
  "openingValue",
  "inwardRate",
  "inwardValue",
  "outwardRate",
  "outwardValue",
  "closingRate",
  "closingValue",
  "openingStockValue",
  "openingStockRate",
  "purchasePrice",
  "productionPrice",
  "lastPurchasePrice",
  "avgRate",
  "unitCost",
  "unitRate",
]);

function redactInventoryCost(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactInventoryCost);
  if (!value || typeof value !== "object") return value;

  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    // The valuation reconciliation can encode costs in several nested deltas;
    // do not expose it in a quantity-only response.
    if (key === "reconciliation") {
      output[key] = null;
      continue;
    }
    if (key === "stockItem" && child && typeof child === "object") {
      const item = child as Record<string, unknown>;
      output[key] = Object.fromEntries(
        ["id", "companyId", "name", "code", "stockGroupId", "unit", "unitOfMeasure"]
          .filter((k) => k in item)
          .map((k) => [k, item[k]])
      );
      continue;
    }
    if (key === "location" && child && typeof child === "object") {
      const loc = child as Record<string, unknown>;
      output[key] = Object.fromEntries(
        ["id", "companyId", "name", "code"].filter((k) => k in loc).map((k) => [k, loc[k]])
      );
      continue;
    }
    output[key] = INVENTORY_COST_KEYS.has(key) ? 0 : redactInventoryCost(child);
  }
  return output;
}

function matchesHistoryScope(
  req: Request,
  context: Awaited<ReturnType<typeof getActiveCompanyPermissionContext>>,
  locationId: number
) {
  if (context.companyId !== req.session.currentCompanyId) return false;
  const pos = hasRolePermission(context.role, "pos.terminal");
  if (pos !== hasRolePermission(req.user?.role, "pos.terminal")) return false;
  // checkPOSLocation verified the requested shop against user_locations for POS.
  // The role's default shop need not be the one selected in inventory.
  return pos || context.assignedLocationId === null || context.assignedLocationId === locationId;
}

async function enforcePosInventoryCostBoundary(req: Request, res: Response, next: NextFunction) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const context = await getActiveCompanyPermissionContext(req);
    const locationId = canonicalId(req.params.locationId);
    const stockItemId = canonicalId(req.params.stockItemId);
    if (locationId === null || stockItemId === null)
      return res.status(400).json({ message: "Invalid location or stock item" });
    if (!matchesHistoryScope(req, context, locationId))
      return res.status(403).json({ message: "Location is outside your assigned scope" });
    const [location, item] = await Promise.all([
      storage.getLocationById(locationId),
      storage.getStockItemById(stockItemId),
    ]);
    if (location?.companyId !== context.companyId || item?.companyId !== context.companyId)
      return res.status(404).json({ message: "Stock item or location not found" });
    if (!hasRolePermission(context.role, "pos.terminal")) {
      if (!(await requireErpFinancialReportAccess(req, res, "stock"))) return;
      return next();
    }
  } catch (error) {
    if (replyToPermissionContextError(res, error)) return;
    return res.status(503).json({ message: "Inventory history authorization is unavailable" });
  }

  let canViewCost = false;
  try {
    const permissions = await hydrateSessionNamedPermissions(db, req.session);
    canViewCost = permissions.includes(POS_INVENTORY_COST_PERMISSION);
  } catch {
    // Sensitive values fail closed if the permission store cannot be read.
  }

  if (canViewCost) return next();

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    const redacted = redactInventoryCost(body);
    return originalJson(
      redacted && typeof redacted === "object" && !Array.isArray(redacted)
        ? { ...redacted, costVisible: false }
        : redacted
    );
  }) as Response["json"];
  return next();
}

/**
 * Shared boundary for every location-scoped stock-item history endpoint.
 * Authentication is intentionally repeated by the concrete routes: this layer
 * exists to guarantee POS location scope and cost redaction before any handler
 * can return stock-history data.
 */
export const posInventoryHistoryGuards = [requireAuth, checkPOSLocation, enforcePosInventoryCostBoundary] as const;
