import type { Express } from "express";
import { registerContainerFreightReadRoutes } from "./containerFreightReadRoutes";
import { installPurchaseOrderEditConcurrencyGuard } from "./purchaseOrderEditConcurrencyGuard";
import { registerContainerFreightWriteRoutes } from "./containerFreightWriteRoutes";
import { registerContainerLineCorrectionRoutes } from "./registerContainerLineCorrectionRoutes";

export function registerContainerFreightRoutes(app: Express) {
  registerContainerFreightReadRoutes(app);
  registerContainerFreightWriteRoutes(app);
  registerContainerLineCorrectionRoutes(app);
  installPurchaseOrderEditConcurrencyGuard(app);
}
