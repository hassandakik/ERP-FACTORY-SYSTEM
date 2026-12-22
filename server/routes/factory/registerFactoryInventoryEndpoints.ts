// Extracted from ./factoryRoutes.ts
import type { Express } from "express";
import { registerFactoryStockRoutes } from "./stock";
import { registerFactorySuppliersRoutes } from "./suppliers/factorySuppliersRoutes";
import { registerFactoryBilingualCatalogRoutes } from "./bilingual-catalog/factoryBilingualCatalogRoutes";
import { registerFactoryBilingualSnapshotRoutes } from "./bilingual-snapshot/factoryBilingualSnapshotRoutes";
import { registerFactoryFrenchTranslationRoutes } from "./french-translation/factoryFrenchTranslationRoutes";
import { registerFactoryProductsRoutes } from "./products";
import { registerFactoryContainersRoutes } from "./containers";
import { registerFactoryBalesRoutes } from "./bales";
import { registerFactoryMasterBaleRoutes } from "./master-bale/masterBaleRoutes";
import { registerFactoryCustomersRoutes } from "./customers-core";
import { registerFactoryContainerReadAccessRoutes } from "./factoryContainerReadAccessRoutes";
import { registerFactoryDocsUsersRoutes } from "./docs-users";
import { registerFactoryEmployeesPosRoutes } from "./factoryEmployeesPosRoutes";
import { registerFactoryTransporterRoutes } from "./transporter/factoryTransporterRoutes";
import { registerFactoryStockAllocationV2Routes } from "./stock-allocation-v2/factoryStockAllocationV2Routes";
import { registerFactoryStockAllocationV5Routes } from "./stock-allocation-v5";
import { registerFactoryShippingContainerRoutes } from "./shipping-containers";
import { registerFactoryContainerTrackingRoutes } from "./factoryContainerTrackingRoutes";

export function registerFactoryInventoryEndpoints(app: Express) {
  registerFactoryStockRoutes(app);
  registerFactorySuppliersRoutes(app);
  registerFactoryBilingualSnapshotRoutes(app);
  registerFactoryBilingualCatalogRoutes(app);
  registerFactoryFrenchTranslationRoutes(app);
  registerFactoryProductsRoutes(app);
  registerFactoryContainerTrackingRoutes(app);
  registerFactoryContainersRoutes(app);
  registerFactoryBalesRoutes(app);
  registerFactoryMasterBaleRoutes(app);
  registerFactoryCustomersRoutes(app);
  registerFactoryContainerReadAccessRoutes(app);
  registerFactoryDocsUsersRoutes(app);
  registerFactoryEmployeesPosRoutes(app);
  registerFactoryTransporterRoutes(app);
  registerFactoryStockAllocationV2Routes(app);
  registerFactoryStockAllocationV5Routes(app);
  registerFactoryShippingContainerRoutes(app);
}
