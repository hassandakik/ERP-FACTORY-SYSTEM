import type { Request } from "express";
import { InventoryRouteError } from "../../services/inventory/inventoryErrors";
import { getSessionUserId } from "../../lib/requestContext";
import type { InventoryListFilters, InventoryAuditActor } from "../../services/inventory/inventoryInput";

export function getActiveInventoryCompanyId(req: Request): number {
  const companyId = Number(req.session?.currentCompanyId);
  if (!Number.isInteger(companyId) || companyId <= 0) {
    throw new InventoryRouteError(400, "No company selected");
  }
  return companyId;
}

export function parseInventoryListFilters(req: Request): InventoryListFilters {
  const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
  const pageSize = Math.min(250, Math.max(1, Number.parseInt(String(req.query.pageSize || "100"), 10) || 100));
  const search = typeof req.query.search === "string" && req.query.search.trim() ? req.query.search.trim() : undefined;
  const locationId = req.query.locationId ? Number.parseInt(String(req.query.locationId), 10) : undefined;
  const stockGroupId =
    req.query.stockGroupId && req.query.stockGroupId !== "all"
      ? Number.parseInt(String(req.query.stockGroupId), 10)
      : undefined;
  const profile = typeof req.query.profile === "string" ? req.query.profile : undefined;
  return { page, pageSize, search, locationId, stockGroupId, profile };
}

export function getInventoryAuditActor(req: Request): InventoryAuditActor {
  return {
    userId: getSessionUserId(req),
    username: req.session.username || "unknown",
  };
}
