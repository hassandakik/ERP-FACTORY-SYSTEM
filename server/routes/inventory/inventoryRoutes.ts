import type { Express } from "express";

import { registerInventoryMovementRoutes } from "../inventory-movement";
import { registerInventoryListRoutes } from "./inventoryListRoutes";
import { registerInventoryQuickAdjustRoutes } from "./inventoryQuickAdjustRoutes";

export function registerInventoryRoutes(app: Express) {
  registerInventoryListRoutes(app);
  registerInventoryQuickAdjustRoutes(app);
  registerInventoryMovementRoutes(app);
}
