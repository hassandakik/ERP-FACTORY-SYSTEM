import type { Express } from "express";
import { registerSupplierCrudRoutes } from "./crud";
import { registerSupplierFxRoutes } from "./fx";
import { registerSupplierBalanceRoutes } from "./balance";
import { registerSupplierStatementRoutes } from "./supplierStatementRoutes";
import { registerSupplierBrokerRoutes } from "./broker";
import { registerFactoryFxDiagnosticRoutes } from "./fxDiagnosticRoutes";

export function registerFactorySuppliersRoutes(app: Express) {
  registerSupplierCrudRoutes(app);
  registerSupplierFxRoutes(app);
  registerSupplierBalanceRoutes(app);
  registerSupplierStatementRoutes(app);
  registerSupplierBrokerRoutes(app);
  registerFactoryFxDiagnosticRoutes(app);
}
