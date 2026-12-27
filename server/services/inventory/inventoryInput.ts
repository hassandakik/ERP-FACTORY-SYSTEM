import { InventoryRouteError } from "./inventoryErrors";
import { parseMoneyInput } from "../../lib/money";

export interface InventoryListFilters {
  page: number;
  pageSize: number;
  search?: string;
  locationId?: number;
  stockGroupId?: number;
  profile?: string;
}

export interface QuickAdjustmentInput {
  stockItemId: number;
  locationId: number;
  quantity: number;
  type: "add" | "subtract";
}

export interface InventoryAuditActor {
  userId: string;
  username: string;
}

export function parseQuickAdjustmentInput(input: unknown): QuickAdjustmentInput {
  const body = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const { stockItemId, locationId, quantity, type } = body;
  if (!stockItemId || !locationId || !quantity || !type) {
    throw new InventoryRouteError(400, "Missing required fields: stockItemId, locationId, quantity, type");
  }

  const parsedStockItemId = Number(stockItemId);
  const parsedLocationId = Number(locationId);
  const parsedQuantity = parseMoneyInput(String(quantity))?.toNumber() ?? NaN;
  if (!Number.isInteger(parsedStockItemId) || parsedStockItemId <= 0) {
    throw new InventoryRouteError(400, "Invalid stock item ID");
  }
  if (!Number.isInteger(parsedLocationId) || parsedLocationId <= 0) {
    throw new InventoryRouteError(400, "Invalid location ID");
  }
  if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
    throw new InventoryRouteError(400, "Quantity must be a positive number");
  }
  if (type !== "add" && type !== "subtract") {
    throw new InventoryRouteError(400, "Type must be 'add' or 'subtract'");
  }

  return {
    stockItemId: parsedStockItemId,
    locationId: parsedLocationId,
    quantity: parsedQuantity,
    type,
  };
}
