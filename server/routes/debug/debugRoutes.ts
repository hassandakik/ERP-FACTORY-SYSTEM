import type { Express } from "express";
import { registerFactoryOrderRepairRoutes } from "./factoryOrderRepairRoutes";
import { registerImportCycleDiagnosticRoutes } from "./importCycleDiagnosticRoutes";
import { registerInventoryDebugRoutes } from "./inventoryDebugRoutes";
import { registerOrphanedChargeVoucherRoutes } from "./orphanedChargeVoucherRoutes";
import { registerOffloadActiveVoucherGuard } from "./offloadActiveVoucherGuard";
import { registerOffloadRoutes } from "./offloadRoutes";
import { registerErpSupplierReturnRoutes } from "./erpSupplierReturnRoutes";

export function registerDebugRoutes(app: Express) {
  registerInventoryDebugRoutes(app);
  registerImportCycleDiagnosticRoutes(app);
  registerOrphanedChargeVoucherRoutes(app);
  registerOffloadActiveVoucherGuard(app);
  registerOffloadRoutes(app);
  registerErpSupplierReturnRoutes(app);
  registerFactoryOrderRepairRoutes(app);
}
